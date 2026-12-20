"""Catálogo de sismos recientes de Colombia, para la pestaña «Sismos» de la app (GET /sismos, público, sin clave).

Fuentes, en orden:
  1. Las «feeds» GeoJSON públicas del Servicio Geológico Colombiano (las mismas que usa su página de sismos):
     archive.sgc.gov.co/feed/v1.0.1/summary/five_days_all.json (todos, 5 días) y thirty_days_important.json
     (destacados, 30 días). Se descargan desde la EC2 (simulando navegador cada 30 s) y se sirven por HTTP interno.
  2. El servicio FDSN de eventos del SGC (sismo.sgc.gov.co:8080).
  3. El EMSC (Centro Sismológico Euromediterráneo, seismicportal.eu).
  4. El catálogo del USGS para la misma región.
La respuesta se guarda 60 s en la memoria de la Lambda.

Regla: 30 días solo para M4+ (si piden M2/M3 con más de 5 días, se fuerza a 5 días).
Parámetros: dias (1–31), mmin (0–9) y fuente («auto», «usgs» o «emsc»).
"""
import json, os, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

CAJA = {"minlatitude": -5, "maxlatitude": 14, "minlongitude": -82, "maxlongitude": -66}
SGC = "http://sismo.sgc.gov.co:8080/fdsnws/event/1/query"
FEED = "https://archive.sgc.gov.co/feed/v1.0.1/summary/"
EC2_5D = os.environ.get("EC2_URL", "http://172.31.46.93:8080/sismos.json")
EC2_30D = os.environ.get("EC2_URL_30D", "http://172.31.46.93:8080/sismos_30d.json")
EMSC = "https://www.seismicportal.eu/fdsnws/event/1/query"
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
    q = f"{url}?{urllib.parse.urlencode(params)}" if params else url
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


def _hora_feed(p):
    if isinstance(p.get("time"), (int, float)):
        return p["time"] / 1000
    t = str(p.get("utcTime") or "").strip().replace("T", " ").replace("Z", "")
    for f in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(t, f).replace(tzinfo=timezone.utc).timestamp()
        except ValueError:
            pass
    return None


def _texto(v, n):
    if isinstance(v, list):
        v = ", ".join(str(x) for x in v)
    return str(v or "").strip()[:n]


def feature_sgc(f):
    """Un sismo de la feed del SGC. OJO: el SGC escribe las coordenadas como [lat, lon, prof] (al revés de GeoJSON)."""
    p, g = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or []
    if len(g) < 2 or p.get("mag") is None:
        return None
    a, b = float(g[0]), float(g[1])
    lat, lon = (b, a) if abs(a) > 90 else (a, b) if abs(b) > 90 else (a, b) if (-90 <= a <= 90 and b < -50) else (b, a)  # fuera de ±90° solo puede ser la longitud
    t = _hora_feed(p)
    if t is None:
        return None
    s = {"id": _texto(f.get("id") or p.get("id"), 40), "t": round(t, 1), "lat": round(lat, 3), "lon": round(lon, 3),
         "prof": round(float(g[2]) if len(g) > 2 and g[2] is not None else 0.0, 1), "mag": round(float(p["mag"]), 1),
         "tipoMag": _texto(p.get("magType"), 6), "lugar": _texto(p.get("place"), 80),
         "municipios": _texto(p.get("closerTowns"), 160), "estado": _texto(p.get("status"), 12)}
    if isinstance(p.get("felt"), (int, float)) and p["felt"] > 0:
        s["sentido"] = int(p["felt"])
    if isinstance(p.get("maxPGA"), (int, float)):
        s["pgaMax"] = round(float(p["maxPGA"]), 2)
    bb = str(p.get("beachBall") or "")
    if bb.startswith("https://") and urllib.parse.urlparse(bb).hostname.endswith("sgc.gov.co"):
        s["mecanismo"] = bb[:200]
    return s


def desde_feed_sgc(inicio, mmin):
    t0 = datetime.strptime(inicio, "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
    vistos = {}

    # Elegir el archivo de la EC2 según los días pedidos
    if time.time() - t0 > 5.5 * 86400:
        url_ec2 = EC2_30D
    else:
        url_ec2 = EC2_5D

    respondio, errores = False, []          # True si alguna fuente del SGC entregó un JSON válido (aunque sin sismos)

    # 1) Leer desde la EC2 (ya descargó el feed del SGC simulando navegador)
    try:
        datos = json.loads(_bajar(url_ec2, {}, segundos=6))
        respondio = True
        for f in datos.get("features", []):
            s = feature_sgc(f)
            if s and s["t"] >= t0 and s["mag"] >= mmin:
                vistos[s["id"]] = s
        if vistos:
            return list(vistos.values())
    except Exception as e:
        errores.append(f"EC2: {type(e).__name__}")

    # 2) Respaldo directo a archive.sgc.gov.co
    archivos = ["five_days_all.json"] + (["thirty_days_important.json"] if time.time() - t0 > 5.5 * 86400 else [])
    for a in archivos:
        try:
            datos = json.loads(_bajar(FEED + a, {}, segundos=8))
            respondio = True
            for f in datos.get("features", []):
                s = feature_sgc(f)
                if s and s["t"] >= t0 and s["mag"] >= mmin:
                    vistos[s["id"]] = s
        except Exception as e:
            errores.append(f"{a}: {type(e).__name__}")
    if not respondio:                        # nada respondió: que la Lambda pase al EMSC y luego al USGS
        raise RuntimeError("feed del SGC sin respuesta (" + "; ".join(errores) + ")")
    return list(vistos.values())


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


def _region(v):
    return " ".join(w if w.isdigit() else w.capitalize() for w in str(v or "").split())[:80]


def desde_emsc(inicio, mmin):
    d = json.loads(_bajar(EMSC, {**CAJA, "starttime": inicio, "minmagnitude": mmin, "format": "json", "orderby": "time", "limit": 1000}) or "{}")
    out = []
    for f in d.get("features", []):
        p = f.get("properties") or {}
        g = (f.get("geometry") or {}).get("coordinates") or [None, None, None]
        lat = p.get("lat", g[1] if len(g) > 1 else None)
        lon = p.get("lon", g[0] if g else None)
        prof = p.get("depth", abs(g[2]) if len(g) > 2 and g[2] is not None else 0)
        t = _epoca(str(p.get("time") or ""))
        if None in (lat, lon, t) or p.get("mag") is None:
            continue
        s = {"id": str(f.get("id") or p.get("unid") or "")[:40], "t": round(t, 1), "lat": round(float(lat), 3),
             "lon": round(float(lon), 3), "prof": round(abs(float(prof or 0)), 1), "mag": round(float(p["mag"]), 1),
             "tipoMag": str(p.get("magtype") or "")[:6], "lugar": _region(p.get("flynn_region"))}
        if p.get("auth"):
            s["agencia"] = str(p["auth"]).strip()[:12]
        out.append(s)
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

    # Regla: 30 días solo para M4+
    if mmin < 4.0 and dias > 5:
        dias = 5

    fuente = q.get("fuente") if q.get("fuente") in ("auto", "usgs", "emsc") else "auto"
    clave = (dias, mmin, fuente)
    ahora = time.time()
    if clave in CACHE and ahora - CACHE[clave][0] < 60:
        cuerpo = CACHE[clave][1]
    else:
        inicio = (datetime.now(timezone.utc) - timedelta(days=dias)).strftime("%Y-%m-%dT%H:%M:%S")
        cuerpo, errores = None, []
        fuentes = {"usgs": (("USGS", desde_usgs),), "emsc": (("EMSC", desde_emsc),)}.get(fuente) or (
            ("Servicio Geológico Colombiano", desde_feed_sgc), ("Servicio Geológico Colombiano (FDSN)", desde_sgc),
            ("EMSC (respaldo: el SGC no permite consultas desde la app)", desde_emsc),
            ("USGS (respaldo: el SGC no respondió)", desde_usgs))
        for nombre, fn in fuentes:
            try:
                sismos = fn(inicio, mmin)
                cuerpo = {"fuente": nombre, "actualizado": round(ahora), "dias": dias, "mmin": mmin,
                          "sismos": sorted(sismos, key=lambda s: -s["t"])[:1000]}
                if errores:
                    cuerpo["aviso"] = errores
                break
            except Exception as e:
                errores.append(f"{nombre.split(' (')[0]}: {type(e).__name__} {str(e)[:120]}")
        if cuerpo is None:
            return {"statusCode": 502, "headers": {"content-type": "application/json"},
                    "body": json.dumps({"error": "Ningún catálogo respondió", "detalle": errores}, ensure_ascii=False)}
        CACHE[clave] = (ahora, cuerpo)
    return {"statusCode": 200, "headers": {"content-type": "application/json", "cache-control": "public, max-age=60"},
            "body": json.dumps(cuerpo, ensure_ascii=False)}
