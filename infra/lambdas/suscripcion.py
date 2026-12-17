"""Suscripciones a las notificaciones push (POST /suscripcion, público, sin clave).

Cuerpo: la suscripción del navegador ({"endpoint", "keys": {"p256dh", "auth"}}, y opcional "sgc": magnitud mínima de
los avisos de sismos del catálogo del SGC, 0 = ninguno, 3 por defecto), o {"baja": true, "endpoint"} para borrarla. Solo se guarda lo necesario para enviar el aviso (la dirección del servicio de push y sus claves), sin nombre
ni ubicación, y se borra sola a los 60 días.
"""
import hashlib, json, os, re, time, urllib.parse
import boto3

TABLA = os.environ.get("SUSCRIPCIONES", "")
_tabla = None
# servicios de push de los navegadores (Chrome/Android, Firefox, Safari/iPhone, Edge)
SERVICIOS = ("fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com")
B64U = re.compile(r"[A-Za-z0-9_-]+")


def tabla():
    global _tabla
    _tabla = _tabla or boto3.resource("dynamodb").Table(TABLA)
    return _tabla


def resp(codigo, cuerpo):
    return {"statusCode": codigo, "headers": {"content-type": "application/json", "cache-control": "no-store"},
            "body": json.dumps(cuerpo, ensure_ascii=False)}


def clave(endpoint: str) -> str:
    return "sus#" + hashlib.sha256(endpoint.encode()).hexdigest()[:40]


def validar(c: dict) -> dict:
    ep = c.get("endpoint")
    if not isinstance(ep, str) or len(ep) > 800:
        raise ValueError("endpoint")
    u = urllib.parse.urlsplit(ep)
    if u.scheme != "https" or not u.hostname or not any(u.hostname == s or u.hostname.endswith("." + s) for s in SERVICIOS):
        raise ValueError("servicio de push no reconocido")
    if c.get("baja") is True:
        return {"endpoint": ep, "baja": True}
    k = c.get("keys") or {}
    p, a = k.get("p256dh"), k.get("auth")
    if not (isinstance(p, str) and B64U.fullmatch(p) and 80 <= len(p) <= 100):
        raise ValueError("p256dh")
    if not (isinstance(a, str) and B64U.fullmatch(a) and 16 <= len(a) <= 32):
        raise ValueError("auth")
    sgc = c.get("sgc", 3)
    if not isinstance(sgc, (int, float)) or isinstance(sgc, bool) or not (sgc == 0 or 2 <= sgc <= 7):
        raise ValueError("sgc")
    from decimal import Decimal
    return {"endpoint": ep, "p256dh": p, "auth": a, "sgc": Decimal(str(round(float(sgc), 1)))}


def handler(event, context):
    cuerpo = event.get("body") or ""
    if event.get("isBase64Encoded"):
        import base64
        cuerpo = base64.b64decode(cuerpo).decode("utf-8", "replace")
    if len(cuerpo) > 4000:
        return resp(413, {"error": "demasiado grande"})
    try:
        s = validar(json.loads(cuerpo or "{}"))
    except (ValueError, json.JSONDecodeError) as e:
        return resp(400, {"error": f"suscripción inválida: {e}"})
    if s.get("baja"):
        tabla().delete_item(Key={"id": clave(s["endpoint"])})
        return resp(200, {"ok": True, "baja": True})
    ahora = int(time.time())
    tabla().put_item(Item={"id": clave(s["endpoint"]), "tipo": "sus", **s, "creada": ahora, "ttl": ahora + 60 * 86400})
    return resp(200, {"ok": True})
