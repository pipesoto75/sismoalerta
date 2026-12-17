"""API del panel de la charla (HTTP API). Requiere la cabecera x-clave-admin.

GET  /admin/estado  -> teléfonos conectados y lo que reportan, más el último sismo del catálogo
POST /admin/prueba  -> envía una alerta de PRUEBA a todos los teléfonos (igual que scripts/alerta_prueba.py)
POST /admin/simulacro -> {"abortar": true} detiene en todos los teléfonos el simulacro o la repetición en curso
                         (y las simulaciones locales de cada persona); si no, envía un sismo SIMULADO (epicentro, profundidad, magnitud y sus versiones de alerta); cada
                         teléfono lo reproduce en sincronía con el reloj del servidor: estaciones, ondas y alerta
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

    if ruta.endswith("/simulacro") and metodo == "POST":
        try:
            cuerpo = json.loads(event.get("body") or "{}")
            detalle = validar_simulacro(cuerpo)
        except (ValueError, TypeError, KeyError) as e:
            return resp(400, {"error": f"Simulacro inválido: {e}"})
        r = eventos.put_events(Entries=[dict(Source="sismoalerta.admin", DetailType="Simulacro",
                                             Detail=json.dumps(detalle), EventBusName=os.environ["BUS"])])
        return resp(200 if r["FailedEntryCount"] == 0 else 502, {"enviado": r["FailedEntryCount"] == 0, "id": detalle["id"],
                                                                  "origen": detalle.get("origen")})

    return resp(404, {"error": "Ruta desconocida"})


CIUDADES = {"Pereira", "Armenia", "Manizales", "Cali", "Medellín", "Bogotá"}


def _n(x, lo, hi, nombre):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or x != x or not lo <= x <= hi:
        raise ValueError(nombre)
    return round(float(x), 3)


# repetición del 10 de agosto: cada teléfono ya trae los registros de las estaciones y las versiones de la alerta
# (las del detector con los datos reales); aquí solo se fija a qué hora empieza.
DIEZ_AGOSTO = {"nombre": "10 de agosto de 2026", "lat": 4.8601, "lon": -76.2558, "prof": 116.0, "mag": 7.4}


def validar_simulacro(c: dict) -> dict:
    """Solo pasan los campos conocidos, con rangos razonables. El sismo empieza 2 s después de enviarlo.

    Con {"repeticion": "10ago", "antes": s} se repite el 10 de agosto: el monitor salta a esa mañana `antes` segundos
    antes de las 07:34 (10 a 180 s) y el sismo empieza entonces. Con {"abortar": true} se detiene lo que esté en curso."""
    if c.get("abortar") is not None:
        if c.get("abortar") is not True:
            raise ValueError("abortar")
        return {"id": f"abortar-{int(time.time())}", "abortar": True}
    if c.get("repeticion") is not None:
        if c.get("repeticion") != "10ago":
            raise ValueError("repeticion")
        antes = _n(c.get("antes", 60), 10, 180, "antes")
        t = time.time()
        return {"id": f"repeticion-{int(t)}", "origen": round(t + 2.0 + antes, 3), "repeticion": "10ago",
                "antes": antes, **DIEZ_AGOSTO, "versiones": []}
    vs = c.get("versiones")
    if not isinstance(vs, list) or not 1 <= len(vs) <= 60:
        raise ValueError("versiones")
    versiones = []
    for v in vs:
        cuenta = {k: _n(x, -600, 600, "cuenta") for k, x in (v.get("cuenta") or {}).items() if k in CIUDADES}
        versiones.append({"v": int(_n(v.get("v"), 1, 1000, "v")), "t": _n(v.get("t"), 0, 300, "t"),
                          "preliminar": v.get("preliminar") is True,
                          "lat": _n(v.get("lat"), -5, 14, "lat"), "lon": _n(v.get("lon"), -82, -66, "lon"),
                          "prof": None if v.get("prof") is None else _n(v.get("prof"), 0, 300, "prof"),
                          "mag": None if v.get("mag") is None else _n(v.get("mag"), 1, 10, "mag"),
                          "n": int(_n(v.get("n"), 0, 1000, "n")), "cuenta": cuenta})
    t = time.time()
    nombre = c.get("nombre") if isinstance(c.get("nombre"), str) else "Simulacro"
    return {"id": f"simulacro-{int(t)}", "origen": round(t + 2.0, 3), "nombre": nombre[:60],
            "lat": _n(c.get("lat"), -5, 14, "lat"), "lon": _n(c.get("lon"), -82, -66, "lon"),
            "prof": _n(c.get("prof"), 0, 300, "prof"), "mag": _n(c.get("mag"), 1, 10, "mag"), "versiones": versiones}
