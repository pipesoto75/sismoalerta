"""Mide cuánto tarda cada ciclo del detector con el ritmo de la nube, sobre los datos reales.

En Fargate el servicio lee Kinesis cada 0,2 s: en cada ciclo llega ~1/5 de las estaciones y el asociador corre
5 veces por segundo (no 1, como en demo_local). Este script reproduce ese ritmo y reporta el ciclo más lento por
tramo del sismo, las alertas y las falsas alarmas. Si un ciclo tarda más de ~0,5 s aquí, en Fargate (1 vCPU,
más lento que un portátil) el detector se atrasará.

python scripts/perfil_nube.py --datos datos/10ago
"""
import argparse, json, os, sys, time
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from sismoalerta import estaciones as E
from sismoalerta.detector import Detector
from sismoalerta.asociador import Asociador
from sismoalerta.tiempos import distancia_grados, tiempo_s
from sismoalerta.config import CIUDADES

ap = argparse.ArgumentParser()
ap.add_argument("--datos", required=True); ap.add_argument("--perfil", action="store_true", help="imprime cProfile")
ap.add_argument("--orden", type=int, default=None, help="semilla para mezclar qué estaciones llegan en cada ciclo")
ap.add_argument("--latencia", type=float, default=1.0, help="latencia de la nube (s)")
a = ap.parse_args()

from obspy import read
meta = json.load(open(os.path.join(a.datos, "evento.json")))
coords, sens = E.cargar(os.path.join(a.datos, "estaciones.csv"))
st = read(os.path.join(a.datos, "*.mseed")); st.merge(method=1, fill_value=0)
t_ini = max(tr.stats.starttime for tr in st); t_fin = min(tr.stats.endtime for tr in st)
st.trim(t_ini, t_fin); fs = st[0].stats.sampling_rate
sen = {}
for tr in st:
    k = f"{tr.stats.network}.{tr.stats.station}"
    if k in sens and tr.stats.sampling_rate == fs:
        sen[k] = tr.data.astype(float) / sens[k]
n = min(len(x) for x in sen.values()); sen = {k: x[:n] for k, x in sen.items()}
coords = {k: coords[k] for k in sen}
origen = meta["origen"]; t0 = t_ini.timestamp
print(f"{len(sen)} estaciones, {n / fs:.0f} s de señal. Ritmo de la nube: 5 ciclos por segundo.\n")

LATENCIA_NUBE = a.latencia
# onda S verdadera en cada ciudad, con el hipocentro de referencia
S_REAL = {c: origen + float(tiempo_s(meta["prof_km"], float(distancia_grados(meta["lat"], meta["lon"], la, lo))))
          for c, (la, lo) in CIUDADES.items()}
det, asoc = Detector(coords), Asociador(coords)
claves = list(sen)
if a.orden is not None:
    np.random.default_rng(a.orden).shuffle(claves)
grupos = [claves[g::5] for g in range(5)]; k = int(fs)
ciclos, alertas = [], []
if a.perfil:
    import cProfile, pstats; pr = cProfile.Profile(); pr.enable()
for i in range(0, n, k):
    tb = t0 + i / fs
    for g, grupo in enumerate(grupos):
        ini = time.perf_counter()
        nuevas = []
        for e in grupo:
            nuevas += det.procesar(e, tb, fs, sen[e][i:i + k])
        t_datos = tb + 1.0
        for s in asoc.agregar(nuevas, t_datos, activas=claves):
            err = float(distancia_grados(meta["lat"], meta["lon"], s.lat, s.lon)) * 111.19
            emitida = t_datos + LATENCIA_NUBE
            alertas.append((t_datos - origen, s.id, s.version, s.preliminar, s.cancelado, len(s.estaciones), err,
                            s.cuenta_regresiva(emitida), emitida))
        ciclos.append((t_datos - origen, time.perf_counter() - ini))
if a.perfil:
    pr.disable()

c = np.array(ciclos)
print(f"{'tramo (s desde el origen)':<28}{'ciclo máx':>10}{'promedio':>10}")
for lo, hi in [(-1e9, 0), (0, 30), (30, 60), (60, 120), (120, 1e9)]:
    m = (c[:, 0] >= lo) & (c[:, 0] < hi)
    if m.any():
        nombre = f"{'' if lo < -1e8 else int(lo)} .. {'' if hi > 1e8 else int(hi)}"
        print(f"{nombre:<28}{c[m, 1].max():>9.3f}s{c[m, 1].mean():>9.3f}s")
print(f"\nCiclo más lento: {c[:, 1].max():.3f} s a t = {c[c[:, 1].argmax(), 0]:.1f} s. "
      f"Uso total de CPU: {100 * c[:, 1].sum() / (n / fs):.0f} % de un núcleo.")

print("\nAlertas (t desde el origen, en tiempo de datos; en la nube se suma ~1 s de latencia):")
print(f"  {'t':>6}  {'id':<17}{'v':>4} {'tipo':<10} {'est':>4} {'error':>7}   Pereira: real / mostrado")
ids_reales = set(); peor = (1e9, None)
for t, id_, v, pre, canc, ne, err, cuenta, emitida in alertas:
    tipo = "PRELIMINAR" if pre else ("CANCELADA" if canc else "red")
    if err < 150 and not canc:
        ids_reales.add(id_)
    if not canc:
        for c in CIUDADES:
            resto = S_REAL[c] - emitida
            if resto > 0 and resto - cuenta[c] < peor[0]:
                peor = (resto - cuenta[c], f"{c} en la v{v} ({id_}): real {resto:.1f} s, mostrado {cuenta[c]:.1f} s")
    if v <= 4 or canc:
        rp = S_REAL["Pereira"] - emitida
        print(f"  {t:6.1f}  {id_:<17}v{v:<3} {tipo:<10} {ne:>4} {err:5.0f} km   {rp:5.1f} / {cuenta['Pereira']:5.1f} s")
falsas = {x[1] for x in alertas} - ids_reales
print(f"\nFalsas alarmas: {len(falsas)}  {sorted(falsas) if falsas else ''}")
print(f"Cuenta regresiva: margen mínimo (real - mostrado) = {peor[0]:.1f} s  ->  {peor[1]}")
print("  (si es negativo, la cuenta prometió más tiempo del que hubo: hay que corregirlo)")
if a.perfil:
    pstats.Stats(pr).sort_stats("cumulative").print_stats(15)
