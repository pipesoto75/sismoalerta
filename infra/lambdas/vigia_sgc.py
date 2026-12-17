"""Vigía del catálogo: avisa por notificación push de cada sismo nuevo que publique el SGC en Colombia y alrededores.

Corre cada minuto. Lee el catálogo de la propia API (GET /sismos, el mismo de la pestaña «Sismos»), toma los sismos de
los últimos 30 minutos dentro de la región, y por cada uno que no haya visto antes envía un aviso a los teléfonos cuyo
umbral de magnitud lo alcance (cada persona elige en Ajustes: M 3+, M 4+, M 5+ o ninguno). La distancia a cada persona
la calcula su propio teléfono al mostrar la notificación: su ubicación no sale de ahí.

La primera vez solo marca como vistos los sismos que ya estaban, para no avisar de golpe los de horas atrás.
"""
import json, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta

import notificar          # tabla, clave VAPID y lista de suscripciones
import webpush

API = os.environ.get("API_URL", "").rstrip("/")
VENTANA_S = 30 * 60
REGION = {"lat": (-5, 14), "lon": (-82, -66)}      # la misma del mapa y el simulador
COL = timezone(timedelta(hours=-5))


def en_region(s):
    return REGION["lat"][0] <= s["lat"] <= REGION["lat"][1] and REGION["lon"][0] <= s["lon"] <= REGION["lon"][1]


def marcar(id_: str) -> bool:
    """True solo la primera vez que se ve este sismo."""
    return notificar.primera_vez(f"sgc#{id_}")


def mensaje(s: dict) -> dict:
    mag = f"{s['mag']:.1f}".replace(".", ",")
    lugar = s.get("lugar") or "Colombia"
    hora = datetime.fromtimestamp(s["t"], COL).strftime("%H:%M")
    return {"titulo": f"Sismo M {mag} · {lugar}"[:90],
            "cuerpo": f"{round(s.get('prof') or 0)} km de profundidad · {hora} (hora de Colombia) · Servicio Geológico Colombiano",
            "tag": f"sgc-{s['id']}", "urgente": False, "tipo": "catalogo",
            "lat": s["lat"], "lon": s["lon"], "mag": s["mag"], "prof": s.get("prof"),
            "url": f"/sismos?id={s['id']}"}


def leer_catalogo():
    with urllib.request.urlopen(f"{API}/sismos?dias=1&mmin=2", timeout=20) as r:
        return json.loads(r.read())


def handler(event, context):
    cat = leer_catalogo()
    if not str(cat.get("fuente", "")).startswith("Servicio Geológico Colombiano"):
        return {"nuevos": 0, "motivo": f"fuente {cat.get('fuente')}"}      # solo se avisa con datos del SGC
    ahora = time.time()
    if notificar.primera_vez("sgc#inicio"):
        for s in cat.get("sismos", []):
            marcar(s["id"])
        return {"nuevos": 0, "motivo": "primera vez: se marcaron los sismos existentes"}
    nuevos = [s for s in cat.get("sismos", []) if en_region(s) and ahora - s["t"] < VENTANA_S and marcar(s["id"])]
    if not nuevos:
        return {"nuevos": 0}
    subs = notificar.suscripciones()
    k = notificar.clave()
    enviados = 0
    for s in sorted(nuevos, key=lambda x: x["t"]):
        m = mensaje(s)
        dest = [x for x in subs if float(x.get("sgc", 3)) > 0 and s["mag"] >= float(x.get("sgc", 3))]

        def uno(x):
            codigo = webpush.enviar(x, m, k, notificar.CONTACTO, ttl=1800, tema=m["tag"])
            if codigo in (404, 410):
                notificar.tabla().delete_item(Key={"id": x["id"]})
            return 200 <= codigo < 300
        with ThreadPoolExecutor(max_workers=32) as ex:
            enviados += sum(ex.map(uno, dest))
    print(json.dumps({"nuevos": len(nuevos), "enviados": enviados}))
    return {"nuevos": len(nuevos), "enviados": enviados}
