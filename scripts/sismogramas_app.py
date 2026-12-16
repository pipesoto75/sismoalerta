"""Exporta el sismograma completo de cada estación del 10 de agosto para el visor de la app (app/public/sismogramas/).

python scripts/sismogramas_app.py --datos datos/10ago

Por estación, un archivo binario <ID>.bin con la componente vertical en cuentas del digitalizador (Int16 escalado,
little-endian) de -120 a +180 s del origen, a 50 muestras por segundo (filtro antialias y diezmado ×2, sin media ni
tendencia). indice.json lleva el canal, el tipo de instrumento, la escala, la distancia al epicentro y las llegadas.
Las amplitudes NO se corrigen por la respuesta del instrumento: el catálogo de sensibilidades usado es nominal.
"""
import argparse, json, os, sys
import numpy as np
from obspy import read
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from sismoalerta import estaciones as E
from sismoalerta.tiempos import distancia_grados, tiempo_p, tiempo_s

ap = argparse.ArgumentParser(); ap.add_argument("--datos", required=True)
ap.add_argument("--salida", default=os.path.join(os.path.dirname(__file__), "..", "app", "public", "sismogramas"))
a = ap.parse_args(); os.makedirs(a.salida, exist_ok=True)

T0, T1, FS = -120.0, 180.0, 50.0
TIPO = {"HH": "Sismómetro de banda ancha", "BH": "Sismómetro de banda ancha", "EH": "Sismómetro de período corto",
        "HN": "Acelerógrafo"}
meta = json.load(open(os.path.join(a.datos, "evento.json")))
coords, _ = E.cargar(os.path.join(a.datos, "estaciones.csv"))
picks = {}
ruta_dz = os.path.join(os.path.dirname(__file__), "..", "app", "src", "data", "diezago.json")
if os.path.exists(ruta_dz):
    picks = {d["est"]: d["t"] for d in json.load(open(ruta_dz))["detecciones"]}
origen = meta["origen"]
from obspy import UTCDateTime
indice = {"t0": T0, "fs": FS, "n": int((T1 - T0) * FS), "origen_unix": origen, "est": {}}
st = read(os.path.join(a.datos, "*.mseed")); st.merge(method=1, fill_value=0)
for tr in st:
    k = f"{tr.stats.network}.{tr.stats.station}"
    if k not in coords:
        continue
    tr = tr.copy(); tr.detrend("demean"); tr.detrend("linear"); tr.taper(0.02)
    tr.filter("lowpass", freq=20.0, corners=4, zerophase=True)
    tr.resample(FS, no_filter=True) if tr.stats.sampling_rate != 100 else tr.decimate(int(tr.stats.sampling_rate / FS), no_filter=True)
    tr.trim(UTCDateTime(origen + T0), UTCDateTime(origen + T1), pad=True, fill_value=0)
    x = tr.data.astype(float)[: indice["n"]]
    if x.size < indice["n"]:
        x = np.pad(x, (0, indice["n"] - x.size))
    esc = float(np.abs(x).max()) / 32000 or 1.0
    (np.round(x / esc).astype("<i2")).tofile(os.path.join(a.salida, f"{k}.bin"))
    la, lo = coords[k]; dg = float(distancia_grados(meta["lat"], meta["lon"], la, lo))
    indice["est"][k] = {"canal": tr.stats.channel, "tipo": TIPO.get(tr.stats.channel[:2], "Sensor sísmico"),
                        "escala": esc, "dist_km": round(dg * 111.19, 1),
                        "p_teo": round(float(tiempo_p(meta["prof_km"], dg)), 2), "s_teo": round(float(tiempo_s(meta["prof_km"], dg)), 2),
                        "pick": picks.get(k)}
with open(os.path.join(a.salida, "indice.json"), "w", encoding="utf-8") as f:
    json.dump(indice, f, ensure_ascii=False, separators=(",", ":"))
tam = sum(os.path.getsize(os.path.join(a.salida, n)) for n in os.listdir(a.salida))
print(f"{len(indice['est'])} sismogramas, {tam / 1e6:.1f} MB en {a.salida}")
