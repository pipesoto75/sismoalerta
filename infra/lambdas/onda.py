"""Forma de onda en vivo de una estación pública (GET /onda, público, sin clave).

Respaldo del visor de sismogramas: el navegador pide primero los datos directo al servicio FDSN de EarthScope; si su
navegador no puede (p. ej. por CORS), los pide aquí y esta Lambda los trae del mismo servicio público y los devuelve tal
cual (miniSEED). Solo acepta códigos FDSN válidos y como máximo 10 minutos de datos, y guarda la respuesta 10 s.

Parámetros: net, sta, loc (opcional, por defecto «*»), cha y segundos (30–600, por defecto 300).
"""
import base64, re, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

DATASELECT = "https://service.earthscope.org/fdsnws/dataselect/1/query"
AGENTE = {"User-Agent": "SismoAlerta-UTP/1.0 (proyecto académico, AWS Student Builder Group UTP)"}
CACHE: dict[tuple, tuple[float, bytes]] = {}
PATRONES = {"net": r"[A-Z0-9]{1,2}", "sta": r"[A-Z0-9]{1,5}", "loc": r"(\*|--|[A-Z0-9]{0,2})", "cha": r"[A-Z0-9?]{3}"}


def _resp(codigo, cuerpo=b"", tipo="text/plain; charset=utf-8", b64=False):
    return {"statusCode": codigo, "headers": {"content-type": tipo, "cache-control": "public, max-age=10"},
            "body": base64.b64encode(cuerpo).decode() if b64 else cuerpo.decode("utf-8", "replace"), "isBase64Encoded": b64}


def validar(q):
    p = {k: str(q.get(k) or ("*" if k == "loc" else "")).upper() for k in PATRONES}
    for k, patron in PATRONES.items():
        if not re.fullmatch(patron, p[k]):
            raise ValueError(k)
    try:
        seg = int(float(q.get("segundos") or 300))
    except ValueError:
        raise ValueError("segundos")
    return p, min(600, max(30, seg))


def handler(event, context):
    q = event.get("queryStringParameters") or {}
    try:
        p, seg = validar(q)
    except ValueError as e:
        return _resp(400, f"parámetro inválido: {e}".encode())
    clave = (p["net"], p["sta"], p["loc"], p["cha"], seg)
    ahora = time.time()
    if clave in CACHE and ahora - CACHE[clave][0] < 10:
        return _resp(200, CACHE[clave][1], "application/vnd.fdsn.mseed", b64=True)
    fin = datetime.now(timezone.utc)
    iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%S")
    url = DATASELECT + "?" + urllib.parse.urlencode({**p, "starttime": iso(fin - timedelta(seconds=seg)), "endtime": iso(fin),
                                                     "nodata": "404"})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENTE), timeout=10) as r:
            datos = r.read(8_000_000)
    except urllib.error.HTTPError as e:
        if e.code in (204, 404):
            return _resp(404, b"sin datos")
        return _resp(502, f"EarthScope respondió {e.code}".encode())
    except Exception as e:
        return _resp(502, f"EarthScope no respondió: {type(e).__name__}".encode())
    CACHE[clave] = (ahora, datos)
    return _resp(200, datos, "application/vnd.fdsn.mseed", b64=True)
