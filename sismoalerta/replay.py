"""Modo réplica: reinyecta en Kinesis las señales del 10 de agosto como si ocurrieran ahora.

Uso: python -m sismoalerta.replay --stream sismoalerta --datos datos/10ago --inicio -30 --velocidad 1
Los tiempos se desplazan para que el origen del sismo quede en (ahora + espera).
"""
import argparse, glob, json, os, time
import boto3
import numpy as np
from obspy import read
from .formato import a_miniseed


def paquetes(st, t_ref, paquete_s):
    """Corta cada traza en paquetes y los ordena por su tiempo final (como llegarían)."""
    out = []
    for tr in st:
        s = tr.stats; k = max(1, int(paquete_s * s.sampling_rate))
        for i in range(0, tr.stats.npts, k):
            t0 = s.starttime.timestamp + i / s.sampling_rate
            out.append((t0 + k / s.sampling_rate - t_ref, s, t0 - t_ref, tr.data[i:i + k]))
    return sorted(out, key=lambda p: p[0])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stream", required=True); ap.add_argument("--datos", default="datos/10ago")
    ap.add_argument("--espera", type=float, default=30.0, help="segundos hasta el origen del sismo")
    ap.add_argument("--paquete", type=float, default=1.0); ap.add_argument("--velocidad", type=float, default=1.0)
    a = ap.parse_args()
    meta = json.load(open(os.path.join(a.datos, "evento.json")))
    st = read(os.path.join(a.datos, "*.mseed"))
    lista = paquetes(st, meta["origen"], a.paquete)
    kin = boto3.client("kinesis")
    origen_nuevo = time.time() + a.espera
    print(f"Origen simulado en {a.espera:.0f} s ({time.strftime('%H:%M:%S', time.localtime(origen_nuevo))}). "
          f"{len(lista)} paquetes de {len(st)} trazas.")
    # agrupa los paquetes que "llegan" en el mismo instante y los envía con PutRecords (hasta 500 por llamada)
    i = 0; enviados = 0
    while i < len(lista):
        t_llegada = lista[i][0]
        lote = []
        while i < len(lista) and lista[i][0] - t_llegada < 0.25:
            _, s, t_rel, x = lista[i]
            datos = a_miniseed(s.network, s.station, s.location, s.channel, origen_nuevo + t_rel, s.sampling_rate, x)
            lote.append({"Data": datos, "PartitionKey": f"{s.network}.{s.station}"})
            i += 1
        objetivo = origen_nuevo + t_llegada / a.velocidad
        time.sleep(max(0.0, objetivo - time.time()))
        for j in range(0, len(lote), 500):
            r = kin.put_records(StreamName=a.stream, Records=lote[j:j + 500])
            enviados += len(lote[j:j + 500]) - r.get("FailedRecordCount", 0)
        seg = t_llegada
        if int(seg) % 10 == 0 and abs(seg - round(seg)) < 0.26:
            print(f"  t = {seg:+6.0f} s desde el origen · {enviados} paquetes enviados")
    print("Réplica terminada.")


if __name__ == "__main__":
    main()
