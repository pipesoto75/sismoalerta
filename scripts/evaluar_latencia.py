"""¿Cuántos segundos de aviso se ganan reduciendo la latencia? Corre la réplica real en varios escenarios.

Uso: python scripts/evaluar_latencia.py --datos datos/10ago

Escenarios (latencia total = empaquetado en la estación + transmisión + nube):
  actual      registros miniSEED de 512 bytes (~3,4 s de señal por registro) + 0,4 s + 0,9 s
  paquete_1s  la estación envía paquetes de 1 s                              + 0,4 s + 0,9 s
  optimo      paquetes de 0,5 s y ruta rápida (detector → WebSocket)         + 0,3 s + 0,5 s
La red del sur de California bajó su latencia de telemetría de 2–6 s a 0,4 s ajustando los registradores
(Stubailo et al., 2021), así que los dos últimos escenarios son alcanzables en una red real.
"""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from obspy import read
from sismoalerta import simulacion, estaciones as E
from sismoalerta.tiempos import distancia_grados, tiempo_s
from sismoalerta.config import CIUDADES

ESC = [("actual (512 B)", 3.4, 0.4, 0.9), ("paquetes de 1 s", 1.0, 0.4, 0.9), ("óptimo (0,5 s + ruta rápida)", 0.5, 0.3, 0.5)]

ap = argparse.ArgumentParser(); ap.add_argument("--datos", default="datos/10ago"); a = ap.parse_args()
meta = json.load(open(os.path.join(a.datos, "evento.json")))
coords, sens = E.cargar(os.path.join(a.datos, "estaciones.csv"))
st = read(os.path.join(a.datos, "*.mseed")); st.merge(method=1, fill_value=0)
t_ini = max(tr.stats.starttime for tr in st); t_fin = min(tr.stats.endtime for tr in st); st.trim(t_ini, t_fin)
sen = {f"{tr.stats.network}.{tr.stats.station}": tr.data.astype(float) / sens[f"{tr.stats.network}.{tr.stats.station}"]
       for tr in st if f"{tr.stats.network}.{tr.stats.station}" in sens and tr.stats.sampling_rate == 100.0}
n = min(len(x) for x in sen.values()); sen = {k: x[:n] for k, x in sen.items()}; coords = {k: coords[k] for k in sen}
print(f"{len(sen)} estaciones reales · sismo {meta.get('id', '')} M{meta['magnitud']}\n")

filas = []
for nombre, emp, tx, nube in ESC:
    paquete = min(1.0, emp)
    hist = simulacion.correr(coords, sen, t_ini.timestamp, fs=100.0, paquete_s=paquete, latencia_s=emp + tx + nube - paquete)
    reales = [h for h in hist if float(distancia_grados(meta["lat"], meta["lon"], h["lat"], h["lon"])) * 111.19 < 100
              and abs(h["origen"] - meta["origen"]) < 20]
    falsas = len({h["id"] for h in hist} - {h["id"] for h in reales})
    if not reales:
        filas.append((nombre, emp + tx + nube, None, falsas, {})); continue
    p = reales[0]
    verdadero = {c: meta["origen"] + float(tiempo_s(meta["prof_km"], float(distancia_grados(meta["lat"], meta["lon"], la, lo))))
                 - p["declarado_en"] for c, (la, lo) in CIUDADES.items()}
    filas.append((nombre, emp + tx + nube, p["declarado_en"] - meta["origen"], falsas, verdadero))
    print(f"  listo: {nombre}")

ciudades = ["Pereira", "Armenia", "Manizales", "Medellín", "Cali", "Bogotá"]
print(f"\n{'Escenario':<30}{'latencia':>9}{'alerta':>9}{'falsas':>8}  " + "".join(f"{c:>10}" for c in ciudades))
for nombre, lat, t, f, av in filas:
    al = f"{t:.1f} s" if t is not None else "—"
    print(f"{nombre:<30}{lat:>8.1f}s{al:>9}{f:>8}  " + "".join(f"{av.get(c, float('nan')):>10.1f}" for c in ciudades))
print("\nCiudades: aviso REAL en segundos = llegada verdadera de la onda S (hipocentro del USGS) - momento de la primera alerta.")
