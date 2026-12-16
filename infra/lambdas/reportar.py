"""Ruta WebSocket "reporte": cada teléfono cuenta cómo está (para el panel de la charla).

El cliente envía {"action": "reporte", ...}. Se guarda SOLO en el registro de su propia conexión, que DynamoDB
borra a las 3 horas (TTL). La ubicación se guarda en una rejilla de ~5 km (se redondea aquí aunque llegue más precisa) y solo si la persona la comparte.
"""
import json, os, time
from decimal import Decimal
import boto3

tabla = boto3.resource("dynamodb").Table(os.environ["CONEXIONES"])
CIUDADES = {"Pereira", "Armenia", "Manizales", "Cali", "Medellín", "Bogotá", "Mi ubicación"}
FASES = {"preliminar", "confirmada", "cancelada"}


def _num(x, lo, hi, dec=2):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or x != x or not lo <= x <= hi:
        return None
    return Decimal(str(round(float(x), dec)))


def _rejilla(x, lo, hi, paso=0.05):
    """La ubicación se guarda en una rejilla de 0,05° (≈ 5 km), aunque el teléfono la mande más precisa."""
    v = _num(x, lo, hi, 6)
    return None if v is None else Decimal(str(round(round(float(v) / paso) * paso, 2)))


def _txt(x, n):
    return x[:n] if isinstance(x, str) and x else None


def limpiar(c: dict) -> dict:
    """Valida y recorta todo lo que manda el teléfono: nunca se guarda un campo que no esté aquí."""
    r = {
        "ciudad": c.get("ciudad") if c.get("ciudad") in CIUDADES else None,
        "dispositivo": c.get("dispositivo") if c.get("dispositivo") in {"movil", "tableta", "escritorio"} else None,
        "navegador": _txt(c.get("navegador"), 20),
        "sonido": c.get("sonido") is True,
        "lat": _rejilla(c.get("lat"), -5, 14), "lon": _rejilla(c.get("lon"), -82, -66),
    }
    if r["lat"] is None or r["lon"] is None:         # ubicación: las dos coordenadas o ninguna
        r["lat"] = r["lon"] = None
    a = c.get("alerta")
    if isinstance(a, dict) and isinstance(a.get("id"), str):
        r["alerta"] = {k: v for k, v in {
            "id": _txt(a.get("id"), 60), "version": _num(a.get("version"), 0, 10000, 0),
            "fase": a.get("fase") if a.get("fase") in FASES else None,
            "retraso_s": _num(a.get("retraso_s"), 0, 600), "segundos": _num(a.get("segundos"), -600, 600, 1),
            "prueba": a.get("prueba") is True}.items() if v is not None}
    return {k: v for k, v in r.items() if v is not None}


def handler(event, context):
    cid = event["requestContext"]["connectionId"]
    cuerpo = event.get("body") or ""
    if len(cuerpo) > 4000:
        return {"statusCode": 413}
    try:
        datos = limpiar(json.loads(cuerpo))
    except (ValueError, TypeError, AttributeError):
        return {"statusCode": 400}
    datos["visto"] = int(time.time())
    if "lat" not in datos:                 # dejó de compartir la ubicación: se borra
        quitar = " REMOVE lat, lon"
    else:
        quitar = ""
    nombres = {f"#{k}": k for k in datos}
    valores = {f":{k}": v for k, v in datos.items()}
    try:
        tabla.update_item(Key={"id": cid}, ConditionExpression="attribute_exists(id)",
                          UpdateExpression="SET " + ", ".join(f"#{k} = :{k}" for k in datos) + quitar,
                          ExpressionAttributeNames=nombres, ExpressionAttributeValues=valores)
    except tabla.meta.client.exceptions.ConditionalCheckFailedException:
        return {"statusCode": 410}
    return {"statusCode": 200}
