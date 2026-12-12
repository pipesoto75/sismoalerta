"""Descarga las señales reales del sismo del 10 de agosto de 2026 de TODAS las fuentes públicas.

Fuentes (en este orden; si una estación está en varias, se usa la primera):
  1. Servicio Geológico Colombiano (FDSN del SGC)
  2. EarthScope (antes IRIS)
  3. Raspberry Shake (red ciudadana AM). Crédito obligatorio: "Data powered by Raspberry Shake".
Sensores: sismómetros (HH, BH, EH, SH) y acelerógrafos (HN, EN). Se elige 1 canal vertical por estación.

Todo se convierte a VELOCIDAD (m/s) quitando la respuesta del instrumento, se pasa a 100 Hz y se guarda
en nm/s como enteros (sensibilidad = 1e9 cuentas por m/s). Así sismómetros y acelerógrafos se tratan igual.

Uso: python scripts/descargar_10ago.py
"""
import argparse, json, os, sys
import numpy as np
from obspy import UTCDateTime, Stream
from obspy.clients.fdsn import Client
from obspy.geodetics import locations2degrees
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from sismoalerta import estaciones as E

FUENTES = [("SGC", "http://sismo.sgc.gov.co:8080"),
           ("EarthScope", "https://service.earthscope.org"),
           ("RaspberryShake", "https://data.raspberryshake.org")]
PRIORIDAD = ["HHZ", "BHZ", "EHZ", "SHZ", "HNZ", "ENZ"]
CAJA = dict(minlatitude=-6, maxlatitude=15, minlongitude=-84, maxlongitude=-65)
NM = 1e9

ap = argparse.ArgumentParser()
ap.add_argument("--evento", default="us6000tjl2")
ap.add_argument("--antes", type=float, default=120); ap.add_argument("--despues", type=float, default=240)
ap.add_argument("--salida", default="datos/10ago")
ap.add_argument("--max-dist", type=float, default=12.0, help="grados máximos desde el epicentro")
a = ap.parse_args()
os.makedirs(a.salida, exist_ok=True)
for f in os.listdir(a.salida):
    if f.endswith(".mseed"): os.remove(os.path.join(a.salida, f))

ev = Client("USGS").get_events(eventid=a.evento)[0]
o = ev.preferred_origin() or ev.origins[0]
mag = (ev.preferred_magnitude() or ev.magnitudes[0]).mag
meta = dict(id=a.evento, origen=float(o.time.timestamp), lat=o.latitude, lon=o.longitude,
            prof_km=o.depth / 1000.0, magnitud=mag, fuente_hipocentro="USGS")
print("Evento:", meta)
json.dump(meta, open(os.path.join(a.salida, "evento.json"), "w"), indent=1)
t0, t1 = o.time - a.antes, o.time + a.despues
PAD = 60.0   # margen extra: la corrección de respuesta aplica una rampa en los extremos, que luego se recorta

coords, sens, origen_est, resumen = {}, {}, {}, []
for nombre, url in FUENTES:
    print(f"\n== {nombre} ==")
    try:
        cli = Client(url, timeout=120)
        inv = cli.get_stations(channel=",".join(PRIORIDAD), starttime=t0, endtime=t1, level="response", **CAJA)
    except Exception as e:
        print("  no respondió:", str(e).splitlines()[0]); continue
    pedidos, canales = [], {}
    for net in inv:
        for sta in net:
            key = f"{net.code}.{sta.code}"
            if key in coords:
                continue
            if locations2degrees(o.latitude, o.longitude, sta.latitude, sta.longitude) > a.max_dist:
                continue
            for ch in sta:
                if ch.code in PRIORIDAD:
                    pedidos.append((net.code, sta.code, ch.location_code, ch.code, t0 - PAD, t1 + PAD))
                    canales.setdefault(key, []).append((PRIORIDAD.index(ch.code), ch, sta))
    print(f"  {len(canales)} estaciones nuevas en la zona; pidiendo {len(pedidos)} canales...")
    st = Stream()
    for i in range(0, len(pedidos), 50):            # de a 50 para no saturar el servicio
        try:
            st += cli.get_waveforms_bulk(pedidos[i:i + 50])
        except Exception as e:
            print("  lote sin datos:", str(e).splitlines()[0])
    for key, lista in canales.items():
        for _, ch, sta in sorted(lista, key=lambda x: x[0]):
            net, code = key.split(".")
            sel = st.select(network=net, station=code, location=ch.location_code, channel=ch.code).copy()
            if not len(sel):
                continue
            try:
                sel.merge(method=1)
                tr = sel[0]
                datos = np.ma.getmaskarray(tr.data) if np.ma.isMaskedArray(tr.data) else np.zeros(tr.stats.npts, bool)
                # cobertura del sismo: al menos 90 % de datos entre -30 s y +150 s del origen
                i0 = int((o.time - 30 - tr.stats.starttime) * tr.stats.sampling_rate)
                i1 = int((o.time + 150 - tr.stats.starttime) * tr.stats.sampling_rate)
                if i0 < 0 or i1 > tr.stats.npts or datos[i0:i1].mean() > 0.10:
                    continue
                tr.data = np.ma.filled(tr.data.astype(float), 0.0) if np.ma.isMaskedArray(tr.data) else tr.data.astype(float)
                tr.detrend("demean")
                tr.remove_response(inventory=inv, output="VEL", pre_filt=(0.05, 0.1, 30, 40), water_level=60)
                if tr.stats.sampling_rate != 100.0:
                    tr.interpolate(100.0) if tr.stats.sampling_rate < 100 else tr.resample(100.0)
                tr.trim(t0, t1, pad=True, fill_value=0.0)
                # control de calidad antes del sismo: descarta picos o señal muerta
                pre = tr.data[: int((a.antes - 15) * 100)]
                dif = np.abs(np.diff(pre)); med = np.median(dif)
                if med == 0 or dif.max() / med > 300:
                    print(f"  descartada por mala calidad: {key} {ch.code}"); continue
                tr.data = np.clip(np.round(tr.data * NM), -2**31 + 1, 2**31 - 1).astype(np.int32)
                tr.stats.channel = ch.code
                tr.write(os.path.join(a.salida, f"{key}.mseed"), format="MSEED", encoding="STEIM2")
                coords[key] = (sta.latitude, sta.longitude); sens[key] = NM; origen_est[key] = nombre
                dist = locations2degrees(o.latitude, o.longitude, sta.latitude, sta.longitude) * 111.19
                resumen.append((key, ch.code, nombre, round(dist)))
                print(f"  ok {key:<12} {ch.code}  {dist:6.0f} km")
                break
            except Exception as e:
                print(f"  error en {key} {ch.code}: {str(e).splitlines()[0]}")
    print(f"  total acumulado: {len(coords)} estaciones")

E.guardar(os.path.join(a.salida, "estaciones.csv"), coords, sens)
with open(os.path.join(a.salida, "resumen_estaciones.csv"), "w", encoding="utf-8") as f:
    f.write("id,canal,fuente,distancia_km\n")
    for r in sorted(resumen, key=lambda r: r[3]): f.write(",".join(map(str, r)) + "\n")
fuentes = {n: sum(1 for v in origen_est.values() if v == n) for n, _ in FUENTES}
print(f"\n{len(coords)} estaciones guardadas en {a.salida}: {fuentes}")
cerca = sorted(resumen, key=lambda r: r[3])[:5]
print("Más cercanas al epicentro:", ", ".join(f"{r[0]} ({r[3]} km)" for r in cerca))
if fuentes.get("RaspberryShake"):
    print('Recuerda el crédito en la charla: "Data powered by Raspberry Shake".')
