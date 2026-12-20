"""Genera los datos estáticos de la app web (app/src/data/) a partir de los datos reales del 10 de agosto.

python scripts/datos_app.py --datos datos/10ago

- estaciones.json: las 137 estaciones (id, red, lat, lon)
- tiempos.json: tablas IASP91 de la onda P y S (para dibujar los frentes de onda)
- diezago.json: la reconstrucción del sismo con el ritmo de la nube: detecciones (estación, segundo de la onda P,
  Pd) y cada versión de la alerta con su cuenta regresiva, más la llegada real de la onda S a cada ciudad
- ciudades.json: las ciudades con cuenta regresiva
"""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from sismoalerta import estaciones as E
from sismoalerta.config import CIUDADES
from sismoalerta.detector import Detector
from sismoalerta.asociador import Asociador
from sismoalerta.tiempos import distancia_grados, tiempo_s, _D, _Z, _TP, _TS

ap = argparse.ArgumentParser(); ap.add_argument("--datos", required=True)
ap.add_argument("--salida", default=os.path.join(os.path.dirname(__file__), "..", "app", "src", "data"))
ap.add_argument("--latencia", type=float, default=1.0)
a = ap.parse_args()
os.makedirs(a.salida, exist_ok=True)


def guardar(nombre, obj):
    with open(os.path.join(a.salida, nombre), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  {nombre}: {os.path.getsize(os.path.join(a.salida, nombre)) / 1024:.0f} KB")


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

guardar("estaciones.json", [{"id": k, "red": k.split(".")[0], "lat": round(v[0], 4), "lon": round(v[1], 4)}
                            for k, v in sorted(coords.items())])
guardar("ciudades.json", [{"nombre": c, "lat": la, "lon": lo} for c, (la, lo) in CIUDADES.items()])
guardar("tiempos.json", {"dist": [round(float(x), 3) for x in _D], "prof": [float(z) for z in _Z],
                         "tp": [[round(float(v), 2) for v in fila] for fila in _TP],
                         "ts": [[round(float(v), 2) for v in fila] for fila in _TS]})

# reconstrucción al ritmo de la nube (5 ciclos por segundo, igual que scripts/perfil_nube.py)
det, asoc = Detector(coords), Asociador(coords)
claves = list(sen); grupos = [claves[g::5] for g in range(5)]; k = int(fs)
picks, versiones = {}, []
for i in range(0, n, k):
    tb = t0 + i / fs
    for grupo in grupos:
        nuevas = []
        for e in grupo:
            nuevas += det.procesar(e, tb, fs, sen[e][i:i + k])
        t_datos = tb + 1.0
        for s in asoc.agregar(nuevas, t_datos, activas=claves):
            emitida = t_datos + a.latencia
            if s.cancelado:
                continue
            versiones.append({
                "v": s.version, "t": round(emitida - origen, 2), "preliminar": bool(s.preliminar),
                "lat": round(s.lat, 3), "lon": round(s.lon, 3),
                "prof": None if s.prof != s.prof else float(s.prof),
                "mag": None if s.magnitud is None else round(float(s.magnitud), 1),
                "n": len(s.estaciones), "cuenta": s.cuenta_regresiva(emitida)})
            for d in s.detecciones:
                if d.estacion not in picks or d.tiempo < picks[d.estacion]["t"] + origen:
                    picks[d.estacion] = {"est": d.estacion, "t": round(d.tiempo - origen, 2),
                                         "pd_cm": round(float(d.pd) * 100, 4)}
real_s = {c: round(float(tiempo_s(meta["prof_km"], float(distancia_grados(meta["lat"], meta["lon"], la, lo)))), 2)
          for c, (la, lo) in CIUDADES.items()}
# versiones: hasta 90 s (la animación); se conservan todas las de los primeros 30 s
versiones = [v for v in versiones if v["t"] <= 90]
# intensidad instrumental de cada estación cada 0,5 s (para que el mapa se encienda como en GlobalQuake)
from scipy.signal import butter, sosfiltfilt
from sismoalerta.intensidad import mmi as mmi_de
sos = butter(2, 0.075, btype="highpass", fs=fs, output="sos")
T_I0, T_I1, DT_I = -5.0, 90.0, 0.5
ids_int, series, picos = [], [], {}
for k in sorted(sen):
    v = sosfiltfilt(sos, sen[k])
    i0 = int((origen + T_I0 - t0) * fs)
    paso = int(DT_I * fs)
    fila = []
    for j in range(int((T_I1 - T_I0) / DT_I)):
        ia, ib = i0 + j * paso, i0 + (j + 1) * paso
        seg = v[max(ia, 0):max(ib, 1)]
        if ia < 0 or ib > len(v) or seg.size < 2:
            fila.append(10); continue
        pgv = float(np.abs(seg).max()) * 100; pga = float(np.abs(np.diff(seg)).max()) * fs * 100
        fila.append(int(round(mmi_de(pga, pgv) * 10)))
    ids_int.append(k); series.append(fila)
    seg = v[int((origen - t0) * fs): int((origen + T_I1 - t0) * fs)]
    pga_max = float(np.abs(np.diff(seg)).max()) * fs * 100 if seg.size > 1 else 0.0
    picos[k] = {"pga": round(pga_max, 1), "mmi": round(max(fila) / 10, 1)}
intensidad = {"t0": T_I0, "dt": DT_I, "ids": ids_int, "mmi": series, "picos": picos}

# repeticion.json: los registros de cada estación desde 65 s antes del sismo, para repetir el 10 de agosto en el
# monitor "en tiempo real" (lo dispara el presentador desde el panel). Cada 0,5 s: intensidad ×10 y PGA ×10 (gal);
# -1 donde la estación no tenía datos. Se carga aparte (import dinámico) para no engordar la app.
R0, R1 = -65.0, 235.0   # hasta casi el final de los registros (+240 s): la sacudida sigue después del minuto y medio
rep_mmi, rep_pga = [], []
for k in ids_int:
    v = sosfiltfilt(sos, sen[k]); paso = int(DT_I * fs); i0 = int((origen + R0 - t0) * fs)
    fm, fp = [], []
    for j in range(int((R1 - R0) / DT_I)):
        ia, ib = i0 + j * paso, i0 + (j + 1) * paso
        if ia < 0 or ib > len(v):
            fm.append(-1); fp.append(-1); continue
        seg = v[ia:ib]
        pgv = float(np.abs(seg).max()) * 100; pga = float(np.abs(np.diff(seg)).max()) * fs * 100
        fm.append(int(round(mmi_de(pga, pgv) * 10))); fp.append(int(round(pga * 10)))
    rep_mmi.append(fm); rep_pga.append(fp)

import datetime
hl = datetime.datetime.fromtimestamp(origen, datetime.timezone(datetime.timedelta(hours=-5)))
guardar("diezago.json", {
    "evento": {"fecha": hl.strftime("%Y-%m-%d"), "hora_local": hl.strftime("%H:%M:%S"), "origen_unix": origen, "lat": meta["lat"],
               "lon": meta["lon"], "prof_km": meta["prof_km"], "magnitud": meta["magnitud"],
               "fuente": meta.get("fuente_hipocentro", "USGS")},
    "latencia_nube_s": a.latencia,
    "s_real": real_s,
    "detecciones": sorted(picks.values(), key=lambda p: p["t"]),
    "versiones": versiones,
    "intensidad": intensidad})
guardar("repeticion.json", {"t0": R0, "dt": DT_I, "ids": ids_int, "mmi": rep_mmi, "pga": rep_pga})
# sismograma de las estaciones más cercanas (envolvente min/max cada 0,1 s, normalizada) para la página del 10 de agosto
trazas = []
cercanas = sorted(picks, key=lambda e: float(distancia_grados(meta["lat"], meta["lon"], *coords[e])))
for est in cercanas[:4] + [e for e in ["CM.BAR2"] if e in picks]:
    if est not in sen:
        continue
    x = sen[est]; i0 = int((origen - 20 - t0) * fs); i1 = int((origen + 70 - t0) * fs)
    if i0 < 0 or i1 > len(x):
        continue
    seg = x[i0:i1] - np.median(x[i0:i0 + int(10 * fs)]); paso = int(0.1 * fs)
    b = seg[: len(seg) // paso * paso].reshape(-1, paso)
    mx = float(np.abs(b).max()) or 1.0
    la, lo = coords[est]
    trazas.append({"est": est, "lat": la, "lon": lo, "t0": -20.0, "dt": 0.1,
                   "dist_km": round(float(distancia_grados(meta["lat"], meta["lon"], la, lo)) * 111.19, 1),
                   "max_cm_s": round(mx * 100, 3), "min": [round(float(v) / mx, 3) for v in b.min(1)],
                   "max": [round(float(v) / mx, 3) for v in b.max(1)],
                   "pick": picks.get(est, {}).get("t")})
guardar("sismogramas.json", trazas)
p = versiones[0]
print(f"Primera alerta: v{p['v']} {'PRELIMINAR' if p['preliminar'] else 'red'} a {p['t']} s; "
      f"Pereira real {real_s['Pereira'] - p['t']:.1f} s, mostrado {p['cuenta']['Pereira']} s. {len(picks)} detecciones.")
