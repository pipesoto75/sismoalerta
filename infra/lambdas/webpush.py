"""Web Push mínimo (RFC 8030, 8291 y 8292) sobre la librería `cryptography`.

Cifra el mensaje para el navegador (aes128gcm), firma la autorización VAPID (ES256) y lo entrega al servicio de push
del navegador (Google, Mozilla, Apple…). Así no hace falta ninguna otra dependencia en la Lambda.
"""
import base64, json, os, time, urllib.error, urllib.parse, urllib.request

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


def b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def desb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _hkdf(salt: bytes, ikm: bytes, info: bytes, n: int) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=n, salt=salt, info=info).derive(ikm)


def _publica(clave: ec.EllipticCurvePrivateKey) -> bytes:
    return clave.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def cifrar(mensaje: bytes, p256dh: str, auth: str, *, sal: bytes | None = None,
           clave_emisor: ec.EllipticCurvePrivateKey | None = None, rs: int = 4096) -> bytes:
    """Cuerpo «aes128gcm» (RFC 8291) para la suscripción con claves `p256dh` y `auth` (base64url)."""
    ua = desb64u(p256dh)
    secreto_auth = desb64u(auth)
    clave_emisor = clave_emisor or ec.generate_private_key(ec.SECP256R1())
    sal = sal or os.urandom(16)
    as_pub = _publica(clave_emisor)
    compartido = clave_emisor.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua))
    ikm = _hkdf(secreto_auth, compartido, b"WebPush: info\x00" + ua + as_pub, 32)
    cek = _hkdf(sal, ikm, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = _hkdf(sal, ikm, b"Content-Encoding: nonce\x00", 12)
    cifrado = AESGCM(cek).encrypt(nonce, mensaje + b"\x02", None)
    return sal + rs.to_bytes(4, "big") + bytes([len(as_pub)]) + as_pub + cifrado


def clave_vapid(pem: str) -> ec.EllipticCurvePrivateKey:
    return serialization.load_pem_private_key(pem.encode(), password=None)


def publica_vapid(clave: ec.EllipticCurvePrivateKey) -> str:
    return b64u(_publica(clave))


def autorizacion(endpoint: str, clave: ec.EllipticCurvePrivateKey, contacto: str, ahora: float | None = None) -> str:
    """Encabezado Authorization «vapid» (RFC 8292): un JWT ES256 para el origen del servicio de push."""
    u = urllib.parse.urlsplit(endpoint)
    cab = b64u(json.dumps({"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode())
    exp = int((ahora or time.time()) + 12 * 3600)
    datos = b64u(json.dumps({"aud": f"{u.scheme}://{u.netloc}", "exp": exp, "sub": contacto}, separators=(",", ":")).encode())
    r, s = decode_dss_signature(clave.sign(f"{cab}.{datos}".encode(), ec.ECDSA(hashes.SHA256())))
    firma = b64u(r.to_bytes(32, "big") + s.to_bytes(32, "big"))
    return f"vapid t={cab}.{datos}.{firma}, k={publica_vapid(clave)}"


def enviar(sus: dict, mensaje: dict, clave: ec.EllipticCurvePrivateKey, contacto: str, ttl: int = 120, tema: str = "") -> int:
    """Entrega un mensaje (dict → JSON) a una suscripción {endpoint, p256dh, auth}. Devuelve el código HTTP."""
    cuerpo = cifrar(json.dumps(mensaje, ensure_ascii=False).encode(), sus["p256dh"], sus["auth"])
    cab = {"Authorization": autorizacion(sus["endpoint"], clave, contacto), "TTL": str(ttl), "Urgency": "high",
           "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream"}
    tema = "".join(ch for ch in tema if ch.isalnum() or ch in "-_")[:32]   # Topic: solo base64url, máx. 32
    if tema:
        cab["Topic"] = tema
    req = urllib.request.Request(sus["endpoint"], data=cuerpo, headers=cab, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
