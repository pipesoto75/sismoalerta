"""Notificaciones push: cifrado (vector del RFC 8291), firma VAPID, suscripciones y envío, contra AWS simulado."""
import importlib, json, os, sys
import boto3
from moto import mock_aws

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "infra", "lambdas"))

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature


def test_cifrado_igual_al_vector_del_rfc_8291():
    import webpush as w
    emisor = ec.derive_private_key(int.from_bytes(w.desb64u("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), "big"), ec.SECP256R1())
    out = w.cifrar(b"When I grow up, I want to be a watermelon",
                   "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
                   "BTBZMqHH6r4Tts7J_aSIgg", sal=w.desb64u("DGv6ra1nlYgDCS1FRnbzlw"), clave_emisor=emisor)
    assert w.b64u(out) == ("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6Tlz"
                           "AC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN")


def test_firma_vapid_valida():
    import webpush as w
    k = ec.generate_private_key(ec.SECP256R1())
    a = w.autorizacion("https://fcm.googleapis.com/fcm/send/abc", k, "mailto:x@y.co", ahora=1_800_000_000)
    t, kk = a.removeprefix("vapid t=").split(", k=")
    cab, datos, firma = t.split(".")
    assert json.loads(w.desb64u(datos)) == {"aud": "https://fcm.googleapis.com", "exp": 1_800_043_200, "sub": "mailto:x@y.co"}
    raw = w.desb64u(firma)
    pub = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), w.desb64u(kk))
    pub.verify(encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big")),
               f"{cab}.{datos}".encode(), ec.ECDSA(hashes.SHA256()))       # lanza si la firma no es válida


def _entorno():
    os.environ.update(AWS_DEFAULT_REGION="us-east-2", SUSCRIPCIONES="sus", PARAM_VAPID="/sismoalerta/vapid_privada")
    boto3.client("dynamodb").create_table(TableName="sus", KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
                                          AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}], BillingMode="PAY_PER_REQUEST")
    pem = ec.generate_private_key(ec.SECP256R1()).private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                                                serialization.NoEncryption()).decode()
    boto3.client("ssm").put_parameter(Name="/sismoalerta/vapid_privada", Value=pem, Type="SecureString")


SUS = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc123",
       "keys": {"p256dh": "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "auth": "BTBZMqHH6r4Tts7J_aSIgg"}}


@mock_aws
def test_suscribir_validar_y_dar_de_baja():
    _entorno()
    s = importlib.reload(importlib.import_module("suscripcion"))
    assert s.handler({"body": json.dumps(SUS)}, None)["statusCode"] == 200
    malo = {**SUS, "endpoint": "https://evil.example.com/push"}
    assert s.handler({"body": json.dumps(malo)}, None)["statusCode"] == 400
    assert s.handler({"body": json.dumps({**SUS, "keys": {"p256dh": "x", "auth": "y"}})}, None)["statusCode"] == 400
    assert s.handler({"body": "x" * 5000}, None)["statusCode"] == 413
    items = boto3.resource("dynamodb").Table("sus").scan()["Items"]
    assert len(items) == 1 and items[0]["tipo"] == "sus" and "ttl" in items[0]
    assert s.handler({"body": json.dumps({"baja": True, "endpoint": SUS["endpoint"]})}, None)["statusCode"] == 200
    assert boto3.resource("dynamodb").Table("sus").scan()["Items"] == []


@mock_aws
def test_notificar_una_vez_por_sismo_y_borrar_vencidas(monkeypatch):
    _entorno()
    s = importlib.reload(importlib.import_module("suscripcion"))
    s.handler({"body": json.dumps(SUS)}, None)
    s.handler({"body": json.dumps({**SUS, "endpoint": "https://updates.push.services.mozilla.com/wpush/v2/zzz"})}, None)
    n = importlib.reload(importlib.import_module("notificar"))
    enviados = []

    def falso(sus, msg, clave, contacto, ttl=120, tema=""):
        enviados.append((sus["endpoint"], msg["titulo"], tema))
        return 410 if "mozilla" in sus["endpoint"] else 201
    monkeypatch.setattr(n.webpush, "enviar", falso)
    ev = {"detail-type": "SismoDetectado", "detail": {"id": "s1", "version": 1, "magnitud": 6.2, "preliminar": False,
                                                       "cancelado": False, "segundos_hasta_onda_s": {"Pereira": 14.2}}}
    assert n.handler(ev, None) == {"enviados": 1}
    assert enviados[0][1] == "¡Alerta sísmica!" and enviados[0][2] == "sismo-s1"
    # la segunda versión del mismo sismo no vuelve a notificar; la suscripción vencida (410) se borró
    assert n.handler({**ev, "detail": {**ev["detail"], "version": 2}}, None) == {"enviados": 0}
    assert len(boto3.resource("dynamodb").Table("sus").scan(FilterExpression="tipo = :t", ExpressionAttributeValues={":t": "sus"})["Items"]) == 1
    # cancelación: un aviso más con la misma etiqueta
    n.handler({**ev, "detail": {**ev["detail"], "version": 3, "cancelado": True}}, None)
    assert enviados[-1][1] == "Alerta cancelada"
    # simulacro del panel y su detención
    n.handler({"detail-type": "Simulacro", "detail": {"id": "repeticion-1", "repeticion": "10ago", "origen": 1}}, None)
    assert enviados[-1][1].startswith("Simulacro: repetición")
    n.handler({"detail-type": "Simulacro", "detail": {"id": "abortar-1", "abortar": True}}, None)
    assert enviados[-1][1] == "Simulacro detenido"


@mock_aws
def test_vigia_avisa_sismos_nuevos_del_sgc_segun_umbral(monkeypatch):
    import time as _t
    _entorno()
    s = importlib.reload(importlib.import_module("suscripcion"))
    assert s.handler({"body": json.dumps({**SUS, "sgc": 9})}, None)["statusCode"] == 400
    s.handler({"body": json.dumps({**SUS, "sgc": 3})}, None)
    s.handler({"body": json.dumps({**SUS, "endpoint": "https://fcm.googleapis.com/fcm/send/m5", "sgc": 5})}, None)
    s.handler({"body": json.dumps({**SUS, "endpoint": "https://fcm.googleapis.com/fcm/send/nada", "sgc": 0})}, None)
    importlib.reload(importlib.import_module("notificar"))
    v = importlib.reload(importlib.import_module("vigia_sgc"))
    ahora = _t.time()
    cat = {"fuente": "Servicio Geológico Colombiano", "sismos": [
        {"id": "viejo", "t": ahora - 7200, "lat": 4.8, "lon": -75.7, "prof": 10, "mag": 4.0, "lugar": "Pereira - Risaralda, Colombia"}]}
    monkeypatch.setattr(v, "leer_catalogo", lambda: cat)
    enviados = []
    monkeypatch.setattr(v.webpush, "enviar", lambda sus, m, k, c, ttl=120, tema="": enviados.append((sus["endpoint"], m)) or 201)
    assert v.handler({}, None)["nuevos"] == 0                    # primera vez: solo marca
    cat["sismos"] += [
        {"id": "n1", "t": ahora - 60, "lat": 3.7, "lon": -75.5, "prof": 13.2, "mag": 3.4, "lugar": "Chaparral - Tolima, Colombia"},
        {"id": "lejos", "t": ahora - 60, "lat": 35.0, "lon": 104.0, "prof": 10, "mag": 5.4, "lugar": "Dingxi, China"}]
    r = v.handler({}, None)
    assert r == {"nuevos": 1, "enviados": 1}
    ep, m = enviados[0]
    assert ep.endswith("abc123") and m["titulo"] == "Sismo M 3,4 · Chaparral - Tolima, Colombia" and m["lat"] == 3.7
    assert m["cuerpo"].startswith("13 km de profundidad") and m["url"] == "/sismos?id=n1"
    assert v.handler({}, None)["nuevos"] == 0                    # no se repite
    cat["fuente"] = "EMSC (respaldo)"
    cat["sismos"].append({"id": "n2", "t": ahora, "lat": 4, "lon": -75, "prof": 5, "mag": 6, "lugar": "x"})
    assert v.handler({}, None)["nuevos"] == 0                    # sin datos del SGC no se avisa
