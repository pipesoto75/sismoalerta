"""Demo sin AWS: corre detector y asociador sobre el sismo del 10 de agosto o sobre uno sintético.

python scripts/demo_local.py                 # sintético (si no hay datos descargados)
python scripts/demo_local.py --datos datos/10ago
"""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from sismoalerta import simulacion, sintetico as S, estaciones as E
from sismoalerta.tiempos import distancia_grados, tiempo_s
from sismoalerta.config import CIUDADES

ap = argparse.ArgumentParser()
ap.add_argument("--datos"); ap.add_argument("--latencia", type=float, default=0.9, help="latencia de nube (s)")
ap.add_argument("--paquete", type=float, default=1.0)
a = ap.parse_args()

if a.datos:
    from obspy import read
    meta = json.load(open(os.path.join(a.datos, "evento.json")))
    coords, sens = E.cargar(os.path.join(a.datos, "estaciones.csv"))
    st = read(os.path.join(a.datos, "*.mseed")); st.merge(method=1, fill_value=0)
    t_ini = max(tr.stats.starttime for tr in st); t_fin = min(tr.stats.endtime for tr in st)
    st.trim(t_ini, t_fin)
    fs = st[0].stats.sampling_rate
    sen = {}
    for tr in st:
        k = f"{tr.stats.network}.{tr.stats.station}"
        if k in sens and tr.stats.sampling_rate == fs:
            sen[k] = tr.data.astype(float) / sens[k]
    n = min(len(x) for x in sen.values()); sen = {k: x[:n] for k, x in sen.items()}
    coords = {k: coords[k] for k in sen}
    real = (meta["origen"], meta["lat"], meta["lon"], meta["prof_km"], meta["magnitud"])
    t0 = t_ini.timestamp
    print(f"Datos reales: {len(sen)} estaciones a {fs:.0f} Hz")
else:
    print("SIN DATOS REALES: usando un sismo SINTÉTICO de prueba (M5,6, 90 km de profundidad).")
    fs = 100.0; t0 = 1_786_000_000.0
    coords = S.red_sintetica(n=20, semilla=3)
    real = (t0 + 40, 4.93, -76.17, 90.0, 5.6)
    sen = {k: S.senal(v, real, t0, 150.0, semilla=i) for i, (k, v) in enumerate(coords.items())}

lat_ingesta = 3.4 + 0.4   # llenado del registro miniSEED + transmisión (fuera de nuestro control)
hist = simulacion.correr(coords, sen, t0, fs=fs, paquete_s=a.paquete, latencia_s=a.latencia + lat_ingesta - a.paquete)
if not hist:
    print("No se declaró ningún sismo."); sys.exit(1)

def err_km(d): return float(distancia_grados(real[1], real[2], d["lat"], d["lon"])) * 111.19

eventos = {}
for d in hist: eventos.setdefault(d["id"], []).append(d)
reales = {k: v for k, v in eventos.items() if err_km(v[-1]) < 100 and abs(v[-1]["origen"] - real[0]) < 20}
falsas = {k: v for k, v in eventos.items() if k not in reales}
canceladas = {k: v for k, v in falsas.items() if v[-1].get("cancelado")}
print(f"\nSismos declarados: {len(eventos)}  (coinciden con el real: {len(reales)}, falsas alarmas: {len(falsas)}, "
      f"de ellas canceladas por el sistema: {len(canceladas)})")
for k, v in falsas.items():
    d = v[0]; c = v[-1]
    extra = f", cancelada a los {c['declarado_en'] - real[0]:.1f} s" if c.get("cancelado") else ""
    print(f"  FALSA ALARMA {k}: t = {d['declarado_en'] - real[0]:.1f} s, {d['lat']:.2f}, {d['lon']:.2f}, {d['n_estaciones']} estaciones {d.get('estaciones', '')}{extra}")
if not reales:
    print("El sismo real no fue declarado."); sys.exit(1)
v = next(iter(reales.values()))
print(f"\n{'v':>3} {'t desde origen':>15} {'lat':>7} {'lon':>8} {'prof':>5} {'M':>4} {'est':>4} {'error km':>9}  cuenta Pereira")
for d in v[:8] + ([v[-1]] if len(v) > 8 else []):
    tipo = " PRELIMINAR (1 estación)" if d.get("preliminar") else ""
    print(f"{d['version']:>3} {d['declarado_en'] - real[0]:>14.1f}s {d['lat']:>7.2f} {d['lon']:>8.2f} {d['prof_km'] if d['prof_km'] is not None else float('nan'):>5.0f} "
          f"{d['magnitud'] if d['magnitud'] else '-':>4} {d['n_estaciones']:>4} {err_km(d):>9.1f}  {d['segundos_hasta_onda_s']['Pereira']:>5.1f} s{tipo}")
t_alerta = v[0]["declarado_en"]
real_s = {c: real[0] + float(tiempo_s(real[3], float(distancia_grados(real[1], real[2], la, lo)))) for c, (la, lo) in CIUDADES.items()}
print("\nPrimera alerta a los %.1f s del origen." % (t_alerta - real[0]))
print(f"{'Ciudad':<11}{'aviso REAL':>11}{'cuenta mostrada':>17}")
for c in CIUDADES:
    print(f"{c:<11}{real_s[c] - t_alerta:>10.1f}s{v[0]['segundos_hasta_onda_s'][c]:>16.1f}s")
print("aviso REAL = llegada verdadera de la onda S (hipocentro de referencia) - momento de la alerta.")
print("cuenta mostrada = lo que vería la gente; es conservadora: nunca debería ser mayor que el aviso real.")
print(f"Magnitud de referencia: {real[4]}")
