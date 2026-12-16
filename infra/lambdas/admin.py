"""API del panel de la charla (HTTP API). Requiere la cabecera x-clave-admin.

GET  /admin/estado  -> teléfonos conectados y lo que reportan, más el último sismo del catálogo
POST /admin/prueba  -> envía una alerta de PRUEBA a todos los teléfonos (igual que scripts/alerta_prueba.py)
"""
import hmac, json, os, time
from decimal import Decimal
import boto3

ddb = boto3.resource("dynamodb")
conexiones = ddb.Table(os.environ["CONEXIONES"])
eventos = boto3.client("events")
CLAVE = os.environ.get("CLAVE_ADMIN", "")


def _json(o):
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    raise TypeError


def resp(codigo, cuerpo):
    return {"statusCode": codigo, "headers": {"content-type": "application/json", "cache-control": "no-store"},
            "body": json.dumps(cuerpo, default=_json, ensure_ascii=False)}


def handler(event, context):
    clave = (event.get("headers") or {}).get("x-clave-admin", "")
    if not CLAVE or not hmac.compare_digest(clave.encode(), CLAVE.encode()):
        time.sleep(0.5)                       # frena intentos de adivinar la clave
        return resp(401, {"error": "Clave incorrecta"})
    ruta = event.get("rawPath", "")
    metodo = event.get("requestContext", {}).get("http", {}).get("method", "GET")

    if ruta.endswith("/estado") and metodo == "GET":
        items, kw = [], {}
        while True:
            r = conexiones.scan(**kw)
            items += r["Items"]
            if "LastEvaluatedKey" not in r:
                break
            kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]
        ahora = int(time.time())
        vivos = [i for i in items if int(i.get("expira", 0)) > ahora]
        for i in vivos:
            i["id"] = i["id"][-6:]             # el id completo permitiría escribirle a esa conexión
        return resp(200, {"ahora": ahora, "conexiones": vivos})

    if ruta.endswith("/prueba") and metodo == "POST":
        t = time.time()
        detalle = {"id": f"prueba-{int(t)}", "version": 1, "origen": t - 20, "lat": 4.96, "lon": -76.28,
                   "prof_km": 100, "magnitud": 6.2, "n_estaciones": 12, "rms_s": 0.4, "declarado_en": t,
                   "segundos_hasta_onda_s": {"Pereira": 9.0, "Armenia": 10.5, "Manizales": 11.5, "Medellín": 25.0,
                                             "Cali": 26.0, "Bogotá": 41.0},
                   "cancelado": False, "preliminar": False, "oficial": False, "prueba": True,
                   "estaciones": [], "aviso": "PRUEBA. Prototipo académico."}
        r = eventos.put_events(Entries=[dict(Source="sismoalerta.prueba", DetailType="SismoDetectado",
                                             Detail=json.dumps(detalle), EventBusName=os.environ["BUS"])])
        return resp(200 if r["FailedEntryCount"] == 0 else 502, {"enviada": r["FailedEntryCount"] == 0, "id": detalle["id"]})

    return resp(404, {"error": "Ruta desconocida"})
