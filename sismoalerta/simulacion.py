"""Corre detector + asociador sobre señales en memoria, en paquetes, como en producción."""
import numpy as np
from .detector import Detector
from .asociador import Asociador


def correr(estaciones, senales, t_ini, fs=100.0, paquete_s=1.0, latencia_s=0.0, al_alertar=None):
    """senales: {estacion: array}. latencia_s: demora entre el fin de un paquete y su llegada al detector.

    Devuelve la lista de versiones del sismo (dict) con el tiempo en que el sistema las habría emitido."""
    det, asoc = Detector(estaciones), Asociador(estaciones)
    n = len(next(iter(senales.values()))); k = int(paquete_s * fs)
    historial = []
    for i in range(0, n, k):
        t0 = t_ini + i / fs
        ahora = t0 + paquete_s + latencia_s           # cuándo llega el paquete al detector
        nuevas = []
        for est, x in senales.items():
            nuevas += det.procesar(est, t0, fs, x[i:i + k])
        # como en producción: el asociador razona con el tiempo de los datos y la alerta sale con el reloj real
        t_datos = t0 + paquete_s
        for s in asoc.agregar(nuevas, t_datos, activas=senales.keys()):
            d = dict(s.a_dict(), declarado_en=ahora, segundos_hasta_onda_s=s.cuenta_regresiva(ahora))
            historial.append(d)
            if al_alertar: al_alertar(d)
    return historial
