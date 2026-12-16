"""Diagnóstico: qué registró cada estación en los primeros segundos de la onda P del sismo real.

Sirve para ajustar los umbrales de la alerta preliminar (PRELIM_PD_M y PRELIM_RAZON en sismoalerta/config.py).
Uso: python scripts/diagnostico_detecciones.py --datos datos/10ago
"""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from obspy import read
from sismoalerta import estaciones as E, config as C
from sismoalerta.detector import Detector
from sismoalerta.tiempos import distancia_grados, tiempo_p

ap = argparse.ArgumentParser(); ap.add_argument("--datos", default="datos/10ago"); ap.add_argument("--n", type=int, default=15)
a = ap.parse_args()
meta = json.load(open(os.path.join(a.datos, "evento.json")))
coords, sens = E.cargar(os.path.join(a.datos, "estaciones.csv"))
st = read(os.path.join(a.datos, "*.mseed")); st.merge(method=1, fill_value=0)
t0 = meta["origen"]; st.trim(st[0].stats.starttime.__class__(t0 - 115), st[0].stats.starttime.__class__(t0 + 45))
det = Detector(coords); dets = []; instant = {}
fs = 100.0; k = 10                                     # paquetes de 0,1 s para medir con precisión
datos = {f"{tr.stats.network}.{tr.stats.station}": (tr.stats.starttime.timestamp, tr.data.astype(float) / sens[f"{tr.stats.network}.{tr.stats.station}"])
         for tr in st if f"{tr.stats.network}.{tr.stats.station}" in sens and tr.stats.sampling_rate == fs}
canal = {f"{tr.stats.network}.{tr.stats.station}": tr.stats.channel for tr in st}
tini = max(t for t, _ in datos.values())
n = min(len(x) - int(round((tini - ts) * fs)) for ts, x in datos.values())   # ventana común a todas las estaciones
for i in range(0, n, k):
    for est, (ts, x) in datos.items():
        j = i + int(round((tini - ts) * fs))
        trozo = x[j:j + k]
        if len(trozo) == 0:
            continue
        for d in det.procesar(est, tini + i / fs, fs, trozo):
            if d not in dets: dets.append(d)
    tfin = tini + (i + k) / fs
    for d in dets:
        for s in (1.0, 2.0, 3.0):
            if (id(d), s) not in instant and tfin >= d.tiempo + s:
                instant[(id(d), s)] = d.pd
antes = [d for d in dets if d.tiempo - t0 <= 0 and d.pd >= C.PRELIM_PD_M / 4]
print("Detecciones ANTES del sismo con Pd ≥ 1/4 del umbral (posibles falsas alarmas preliminares):")
for d in antes:
    print(f"  {d.estacion:<12}{canal.get(d.estacion, ''):<6} t = {d.tiempo - t0:6.1f} s  STA/LTA {d.razon:5.1f}  Pd {d.pd*100:.4f} cm  τc {d.tau_c:.2f} s")
print()
dets = [d for d in dets if 0 < d.tiempo - t0 < 45]
dets.sort(key=lambda d: d.tiempo)
print(f"Primeras {a.n} detecciones después del origen (umbrales actuales: Pd ≥ {C.PRELIM_PD_M*100:.3f} cm, STA/LTA ≥ {C.PRELIM_RAZON}):\n")
print(f"{'estación':<12}{'canal':<6}{'dist km':>8}{'P teórica':>10}{'detección':>10}{'STA/LTA':>9}{'Pd 1 s cm':>11}{'Pd 2 s cm':>11}{'Pd 3 s cm':>11}{'τc s':>7}")
for d in dets[: a.n]:
    dd = float(distancia_grados(meta["lat"], meta["lon"], d.lat, d.lon))
    tp = float(tiempo_p(meta["prof_km"], dd))
    p = [instant.get((id(d), s), float("nan")) * 100 for s in (1.0, 2.0, 3.0)]
    print(f"{d.estacion:<12}{canal.get(d.estacion, ''):<6}{dd*111.19:>8.0f}{tp:>9.1f}s{d.tiempo - t0:>9.1f}s{d.razon:>9.1f}{p[0]:>11.4f}{p[1]:>11.4f}{p[2]:>11.4f}{d.tau_c:>7.2f}")
