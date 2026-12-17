"""Catálogo de sismos recientes de Colombia, para la pestaña «Sismos» de la app (GET /sismos, público, sin clave).

Fuente principal: el servicio FDSN de eventos del Servicio Geológico Colombiano (Red Sismológica Nacional).
Si no responde, se usa el catálogo del USGS para la misma región y se dice en la respuesta («fuente»).
La respuesta se guarda 60 s en la memoria de la Lambda para no cargar los servidores del SGC.

Parámetros: dias (1–31, por defecto 7) y mmin (0–9, por defecto 2.0).
"""
import json, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

CAJA = {"minlatitude": -5, "maxlatitude": 14, "minlongitude": -82, "maxlongitude": -66}
SGC = "http://sismo.sgc.gov.co:8080/fdsnws/event/1/query"
USGS = "https://earthquake.usgs.gov/fdsnws/event/1/query"
CACHE: dict[tuple, tuple[float, dict]] = {}
AGENTE = {"User-Agent": "SismoAlerta-UTP/1.0 (proyecto académico, AWS Student Builder Group UTP)"}


def _num(v, lo, hi, defecto):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return defecto
    return min(hi, max(lo, x))


def _bajar(url, params, segundos=6):
    q = f"{url}?{urllib.parse.urlencode(params)}"
    with urllib.request.urlopen(urllib.request.Request(q, headers=AGENTE), timeout=segundos) as r:
        if r.status == 204:
            return ""
        return r.read().decode("utf-8", "replace")


def _epoca(texto):
    t = texto.strip().replace("Z", "")
    for f in ("%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(t, f).replace(tzinfo=timezone.utc).timestamp()
        except ValueError:
            pass
    return None


def desde_sgc(inicio, mmin):
    """FDSN formato texto: EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName"""
    txt = _bajar(SGC, {**CAJA, "starttime": inicio, "minmagnitude": mmin, "format": "text", "orderby": "time", "limit": 1000})
    out = []
    for linea in txt.splitlines():
        if not linea or linea.startswith("#"):
            continue
        c = linea.split("|")
        if len(c) < 11:
            continue
        t = _epoca(c[1])
        try:
            lat, lon, prof, mag = float(c[2]), float(c[3]), float(c[4] or 0), float(c[10])
        except ValueError:
            continue
        if t is None:
            continue
        out.append({"id": c[0].strip()[:40], "t": round(t, 1), "lat": round(lat, 3), "lon": round(lon, 3), "prof": round(prof, 1),
                    "mag": round(mag, 1), "tipoMag": c[9].strip()[:6], "lugar": (c[12] if len(c) > 12 else "").strip()[:80]})
    return out


def desde_usgs(inicio, mmin):
    d = json.loads(_bajar(USGS, {**CAJA, "starttime": inicio, "minmagnitude": mmin, "format": "geojson", "orderby": "time", "limit": 1000}))
    out = []
    for f in d.get("features", []):
        p, g = f.get("properties", {}), f.get("geometry", {}).get("coordinates", [None, None, None])
        if None in g[:3] or p.get("mag") is None:
            continue
        out.append({"id": str(f.get("id", ""))[:40], "t": round(p["time"] / 1000, 1), "lat": round(g[1], 3), "lon": round(g[0], 3),
                    "prof": round(g[2], 1), "mag": round(p["mag"], 1), "tipoMag": str(p.get("magType", ""))[:6],
                    "lugar": str(p.get("place", ""))[:80]})
    return out


def handler(event, context):
    q = event.get("queryStringParameters") or {}
    dias = int(_num(q.get("dias"), 1, 31, 7))
    mmin = round(_num(q.get("mmin"), 0, 9, 2.0), 1)
    clave = (dias, mmin)
    ahora = time.time()
    if clave in CACHE and ahora - CACHE[clave][0] < 60:
        cuerpo = CACHE[clave][1]
    else:
        inicio = (datetime.now(timezone.utc) - timedelta(days=dias)).strftime("%Y-%m-%dT%H:%M:%S")
        cuerpo, errores = None, []
        for nombre, fn in (("Servicio Geológico Colombiano", desde_sgc), ("USGS (respaldo: el SGC no respondió)", desde_usgs)):
            try:
                sismos = fn(inicio, mmin)
                cuerpo = {"fuente": nombre, "actualizado": round(ahora), "dias": dias, "mmin": mmin,
                          "sismos": sorted(sismos, key=lambda s: -s["t"])[:1000]}
                break
            except Exception as e:  # noqa: BLE001
                errores.append(f"{nombre}: {type(e).__name__}")
        if cuerpo is None:
            return {"statusCode": 502, "headers": {"content-type": "application/json"},
                    "body": json.dumps({"error": "Ningún catálogo respondió", "detalle": errores}, ensure_ascii=False)}
        CACHE[clave] = (ahora, cuerpo)
    return {"statusCode": 200, "headers": {"content-type": "application/json", "cache-control": "public, max-age=60"},
            "body": json.dumps(cuerpo, ensure_ascii=False)}
