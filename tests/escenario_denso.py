"""Red densa sintética con ruido impulsivo, parecida a la red real (137 estaciones)."""
import numpy as np
from obspy import Trace
from sismoalerta import sintetico as S

def escenario(n=137, semilla=11, bursts_por_min=0.4, dur=360.0, M=7.0):
    rng = np.random.default_rng(semilla)
    lat = rng.uniform(-1, 12, n); lon = rng.uniform(-79, -70, n)
    est = {f"SY.D{i:03d}": (float(lat[i]), float(lon[i])) for i in range(n)}
    est["SY.PAL"] = (4.86 + 0.03, -76.26 + 0.03)
    for i in range(12):   # densidad alta en el Eje Cafetero / Valle, como la red real
        est[f"SY.E{i:02d}"] = (float(4.86 + rng.uniform(-1, 1)), float(-76.0 + rng.uniform(-1, 1.2)))
    T0 = 1786365268.828 - 120; sis = (T0 + 120, 4.86, -76.26, 116.0, M)
    sen = {}
    for i, (k, v) in enumerate(est.items()):
        ruido = 2e-7 * rng.uniform(0.5, 20)
        x = S.senal(v, sis, T0, dur, ruido=ruido, semilla=i)
        nb = rng.poisson(bursts_por_min * dur / 60)
        for _ in range(nb):     # ruido cultural: golpes, vehículos, maquinaria
            t = rng.uniform(5, dur - 5); j = int(t * 100); L = int(rng.uniform(50, 400))
            x[j:j + L] += ruido * rng.uniform(8, 40) * rng.normal(0, 1, L)
        tr = Trace(x); tr.stats.sampling_rate = 100.0; tr.taper(0.05); sen[k] = tr.data
    return est, sen, T0, sis
