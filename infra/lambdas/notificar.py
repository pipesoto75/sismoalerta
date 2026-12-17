"""Notificaciones push: avisa a los teléfonos suscritos aunque tengan la app cerrada.

La activa la misma regla de EventBridge que la difusión por WebSocket (SismoDetectado y Simulacro). Por cada sismo se
envía UNA notificación (la primera versión) y otra si se cancela; por cada simulacro del panel, una al empezar y otra
si el panel lo detiene. Las suscripciones vencidas (404/410) se borran.
"""
import json, os, time
from concurrent.futures import ThreadPoolExecutor
import boto3

import webpush

TABLA = os.environ.get("SUSCRIPCIONES", "")
PARAM = os.environ.get("PARAM_VAPID", "/sismoalerta/vapid_privada")
CONTACTO = os.environ.get("CONTACTO", "mailto:andresfelipe.soto@utp.edu.co")
_tabla = _clave = None


def tabla():
    global _tabla
    _tabla = _tabla or boto3.resource("dynamodb").Table(TABLA)
    return _tabla


def clave():
    global _clave
    if _clave is None:
        pem = boto3.client("ssm").get_parameter(Name=PARAM, WithDecryption=True)["Parameter"]["Value"]
        _clave = webpush.clave_vapid(pem)
    return _clave


def primera_vez(marca: str) -> bool:
    """True solo la primera vez que se ve esta marca (evita una notificación por cada versión de la alerta)."""
    try:
        tabla().put_item(Item={"id": f"evento#{marca}", "tipo": "evento", "ttl": int(time.time()) + 86400},
                         ConditionExpression="attribute_not_exists(id)")
        return True
    except tabla().meta.client.exceptions.ConditionalCheckFailedException:
        return False


def mensaje(detalle_tipo: str, d: dict) -> dict | None:
    """El aviso que se muestra en el teléfono, o None si este evento no merece una notificación."""
    if detalle_tipo == "Simulacro":
        if d.get("abortar") is True:
            if not primera_vez(d["id"]):
                return None
            return {"titulo": "Simulacro detenido", "cuerpo": "El panel de la charla detuvo la simulación.",
                    "tag": "simulacro", "urgente": False, "simulacro": True}
        if not primera_vez(d.get("id", "")):
            return None
        if d.get("repeticion") == "10ago":
            return {"titulo": "Simulacro: repetición del 10 de agosto",
                    "cuerpo": "El panel de la charla inició la repetición del sismo M 7,4. Abra SismoAlerta para verla.",
                    "tag": "simulacro", "urgente": True, "simulacro": True, "url": "/"}
        return {"titulo": "Simulacro de alerta sísmica", "cuerpo": f"{d.get('nombre') or 'Sismo simulado'}. Abra SismoAlerta.",
                "tag": "simulacro", "urgente": True, "simulacro": True, "url": "/"}
    # SismoDetectado (real o de prueba)
    sid = d.get("id", "")
    prueba = bool(d.get("prueba"))
    if d.get("cancelado"):
        if not primera_vez(f"{sid}#cancelada"):
            return None
        return {"titulo": "Alerta cancelada", "cuerpo": "La red no confirmó un sismo fuerte. No hay peligro.",
                "tag": f"sismo-{sid}", "urgente": False, "simulacro": prueba}
    if not primera_vez(sid):
        return None
    mag = d.get("magnitud")
    seg = (d.get("segundos_hasta_onda_s") or {}).get("Pereira")
    partes = [f"Magnitud {mag:.1f}".replace(".", ",") if isinstance(mag, (int, float)) else "Sismo en curso"]
    if isinstance(seg, (int, float)) and seg > 3:
        partes.append(f"la sacudida llega a Pereira en unos {int(seg)} s")
    titulo = ("Prueba: " if prueba else "") + ("Alerta sísmica preliminar" if d.get("preliminar") else "¡Alerta sísmica!")
    return {"titulo": titulo, "cuerpo": " · ".join(partes) + ". Agáchese, cúbrase y sujétese.",
            "tag": f"sismo-{sid}", "urgente": True, "simulacro": prueba, "url": "/"}


def suscripciones():
    items, kw = [], {"FilterExpression": "tipo = :t", "ExpressionAttributeValues": {":t": "sus"}}
    while True:
        r = tabla().scan(**kw)
        items += r["Items"]
        if "LastEvaluatedKey" not in r:
            return items
        kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]


def handler(event, context):
    m = mensaje(event.get("detail-type", ""), event.get("detail") or {})
    if m is None:
        return {"enviados": 0}
    subs = suscripciones()
    k = clave()

    def uno(s):
        codigo = webpush.enviar(s, m, k, CONTACTO, ttl=120 if m["urgente"] else 600, tema=m["tag"].replace("#", "-"))
        if codigo in (404, 410):
            tabla().delete_item(Key={"id": s["id"]})
        return 200 <= codigo < 300

    with ThreadPoolExecutor(max_workers=32) as ex:
        enviados = sum(ex.map(uno, subs))
    print(json.dumps({"suscripciones": len(subs), "enviados": enviados, "titulo": m["titulo"]}, ensure_ascii=False))
    return {"enviados": enviados}
