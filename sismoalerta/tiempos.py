"""Tablas de tiempos de viaje P y S (IASP91) precalculadas con ObsPy TauP."""
import math, os
import numpy as np

_RUTA = os.path.join(os.path.dirname(__file__), "tabla_iasp91.npz")
DIST = np.round(np.arange(0.0, 20.0001, 0.05), 3)       # grados
PROF = np.array([5, 15, 30, 60, 100, 150], dtype=float)   # km


def _construir():
    from obspy.taup import TauPyModel
    m = TauPyModel("iasp91")
    tp = np.full((PROF.size, DIST.size), np.nan)
    ts = np.full_like(tp, np.nan)
    for i, z in enumerate(PROF):
        for j, d in enumerate(DIST):
            arr = m.get_travel_times(z, max(d, 0.001), phase_list=["p", "P"])
            if arr: tp[i, j] = min(a.time for a in arr)
            arr = m.get_travel_times(z, max(d, 0.001), phase_list=["s", "S"])
            if arr: ts[i, j] = min(a.time for a in arr)
    np.savez_compressed(_RUTA, dist=DIST, prof=PROF, tp=tp, ts=ts)


def cargar():
    if not os.path.exists(_RUTA):
        _construir()
    z = np.load(_RUTA)
    return z["dist"], z["prof"], z["tp"], z["ts"]


_D, _Z, _TP, _TS = cargar()


_PASO = float(_D[1] - _D[0])
_TPL, _TSL = _TP.tolist(), _TS.tolist()     # listas de Python: la interpolación escalar es ~20 veces más rápida


def _indice_prof(prof):
    return int(np.argmin(np.abs(_Z - prof)))


def _interp_escalar(fila, d):
    x = d / _PASO
    j = int(x)
    if j >= len(fila) - 1:
        return fila[-1]
    if j < 0:
        return fila[0]
    f = x - j
    return fila[j] + f * (fila[j + 1] - fila[j])


def _interp(tabla, prof, dist_grados):
    i = _indice_prof(prof)
    if isinstance(dist_grados, (float, int)):
        return _interp_escalar((_TPL if tabla is _TP else _TSL)[i], float(dist_grados))
    return np.interp(dist_grados, _D, tabla[i])


def tiempo_p(prof, dist_grados):
    return _interp(_TP, prof, dist_grados)


def tiempo_s(prof, dist_grados):
    return _interp(_TS, prof, dist_grados)


def tabla_p():
    return _D, _Z, _TP


def distancia_grados(lat1, lon1, lat2, lon2):
    """Distancia angular (gran círculo), vectorizada. Con escalares usa `math` (el asociador la llama
    cientos de miles de veces por sismo y con NumPy cada llamada escalar costaba ~8 µs)."""
    if all(isinstance(v, (float, int)) for v in (lat1, lon1, lat2, lon2)):
        la1, lo1, la2, lo2 = math.radians(lat1), math.radians(lon1), math.radians(lat2), math.radians(lon2)
        a = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
        return math.degrees(2 * math.asin(math.sqrt(min(max(a, 0.0), 1.0))))
    la1, lo1, la2, lo2 = map(np.radians, (lat1, lon1, lat2, lon2))
    a = np.sin((la2 - la1) / 2) ** 2 + np.cos(la1) * np.cos(la2) * np.sin((lo2 - lo1) / 2) ** 2
    return np.degrees(2 * np.arcsin(np.sqrt(np.clip(a, 0, 1))))
