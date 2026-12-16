"""Modo réplica: reinyecta en Kinesis las señales del 10 de agosto como si ocurrieran ahora.

Uso: python -m sismoalerta.replay --stream sismoalerta --datos datos/10ago --inicio -30 --velocidad 1
Los tiempos se desplazan para que el origen del sismo quede en (ahora + espera).
"""
import argparse, glob, json, os, threading, time
from concurrent.futures import ThreadPoolExecutor
import boto3
from botocore.config import Config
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
    ap.add_argument("--espera", type=float, default=60.0, help="segundos hasta el origen del sismo (mínimo 40)")
    ap.add_argument("--paquete", type=float, default=1.0); ap.add_argument("--velocidad", type=float, default=1.0)
    a = ap.parse_args()
    meta = json.load(open(os.path.join(a.datos, "evento.json")))
    st = read(os.path.join(a.datos, "*.mseed"))
    lista = paquetes(st, meta["origen"], a.paquete)
    # solo se envía desde "espera" segundos antes del origen: así todo llega en tiempo real y no se manda de golpe
    # señal vieja (con horas del pasado), que confundía al detector y causó una falsa alarma en la primera réplica
    lista = [p for p in lista if p[0] >= -a.espera]
    if a.espera < 40:
        print("Aviso: con --espera menor de 40 s el detector no alcanza a calentarse (necesita 30 s de señal).")
    # Envío en paralelo: antes cada PutRecords esperaba la respuesta antes de seguir, y con una red lenta
    # (ida y vuelta Colombia-Ohio de 0,3 s o más) la réplica se atrasaba ~1 s por cada segundo de señal.
    kin = boto3.client("kinesis", config=Config(max_pool_connections=32, retries={"max_attempts": 3, "mode": "adaptive"}))
    pool = ThreadPoolExecutor(max_workers=16)
    estado = {"enviados": 0, "fallidos": 0, "atraso": 0.0}
    candado = threading.Lock()

    def enviar(registros, objetivo):
        for intento in range(5):                       # reintenta solo los registros que Kinesis rechazó
            r = kin.put_records(StreamName=a.stream, Records=registros)
            malos = [reg for reg, res in zip(registros, r["Records"]) if "ErrorCode" in res]
            with candado:
                estado["enviados"] += len(registros) - len(malos)
                estado["atraso"] = max(estado["atraso"], time.time() - objetivo)
            if not malos:
                return
            registros = malos; time.sleep(0.1 * (intento + 1))
        with candado:
            estado["fallidos"] += len(registros)

    origen_nuevo = time.time() + a.espera
    print(f"Origen simulado en {a.espera:.0f} s ({time.strftime('%H:%M:%S', time.localtime(origen_nuevo))}). "
          f"{len(lista)} paquetes de {len(st)} trazas.")
    # agrupa los paquetes que "llegan" en el mismo instante (ventanas de 0,25 s) y los manda sin esperar respuesta
    i = 0; ultimo_reporte = -1e9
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
            pool.submit(enviar, lote[j:j + 500], objetivo)
        if t_llegada - ultimo_reporte >= 10:
            ultimo_reporte = t_llegada
            with candado:
                e = dict(estado); estado["atraso"] = 0.0
            aviso = "  <-- la red no da abasto" if e["atraso"] > 2 else ""
            print(f"  t = {t_llegada:+6.0f} s desde el origen · {e['enviados']} enviados · "
                  f"atraso máx. del envío {e['atraso']:.2f} s · fallidos {e['fallidos']}{aviso}", flush=True)
    pool.shutdown(wait=True)
    print("Réplica terminada.")


if __name__ == "__main__":
    main()
