"""Señales sintéticas para probar el sistema sin datos reales. Todo lo de aquí es simulado."""
import numpy as np
from .tiempos import tiempo_p, tiempo_s, distancia_grados


def pd_teorico(m, r_km):
    return 10 ** (-3.463 + 0.729 * m - 1.374 * np.log10(r_km)) / 100.0   # m


def red_sintetica(lat0=4.8, lon0=-75.8, n=20, radio=2.0, semilla=1):
    """Estaciones ficticias alrededor de un punto (no son coordenadas reales de la red CM)."""
    rng = np.random.default_rng(semilla)
    ang = rng.uniform(0, 2 * np.pi, n); r = radio * np.sqrt(rng.uniform(0.05, 1, n))
    return {f"SY.S{i:02d}": (float(lat0 + r[i] * np.sin(ang[i])), float(lon0 + r[i] * np.cos(ang[i]))) for i in range(n)}


def senal(est, sismo, t_ini, dur, fs=100.0, ruido=2e-7, semilla=0):
    """Velocidad vertical (m/s) con ruido, onda P y onda S. sismo = (origen, lat, lon, prof, M) o None."""
    rng = np.random.default_rng(semilla)
    n = int(dur * fs); t = t_ini + np.arange(n) / fs
    v = rng.normal(0, ruido, n)
    if sismo is not None:
        t0, la, lo, z, m = sismo
        d = float(distancia_grados(la, lo, est[0], est[1])); r = np.hypot(d * 111.19, z)
        tp, ts = t0 + float(tiempo_p(z, d)), t0 + float(tiempo_s(z, d))
        pd = pd_teorico(m, r)
        for tarr, amp, f in ((tp, pd, 1.2), (ts, 4 * pd, 0.8)):
            tau = np.clip(t - tarr, 0, None)
            env = (1 - np.exp(-tau / 0.4)) * np.exp(-tau / 25.0) * (t >= tarr)
            disp = amp * env * np.sin(2 * np.pi * f * tau)
            v += np.gradient(disp, 1 / fs)
    return v
