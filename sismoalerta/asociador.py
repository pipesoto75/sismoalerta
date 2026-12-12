"""Asociación de detecciones, localización en malla y magnitud a partir de Pd."""
from dataclasses import dataclass, field
import numpy as np
from . import config as C
from .tiempos import tabla_p, distancia_grados, tiempo_s, tiempo_p

_D, _Z, _TP = tabla_p()
_lat = np.arange(C.MALLA["lat"][0], C.MALLA["lat"][1] + 1e-9, C.MALLA["paso"])
_lon = np.arange(C.MALLA["lon"][0], C.MALLA["lon"][1] + 1e-9, C.MALLA["paso"])
GLAT, GLON = [a.ravel() for a in np.meshgrid(_lat, _lon, indexing="ij")]
IPROF = [int(np.argmin(np.abs(_Z - z))) for z in C.MALLA["prof"]]


def magnitud_pd(pd_m: float, r_km: float) -> float:
    """Wu y Zhao (2006): log10 Pd[cm] = -3.463 + 0.729 M - 1.374 log10 R[km]."""
    pd_cm = max(pd_m * 100.0, 1e-12)
    return (np.log10(pd_cm) + 3.463 + 1.374 * np.log10(max(r_km, 1.0))) / 0.729


@dataclass
class Sismo:
    id: str
    origen: float
    lat: float
    lon: float
    prof: float
    rms: float
    estaciones: list
    magnitud: float | None = None
    n_mag: int = 0
    declarado_en: float = 0.0       # tiempo (de los datos) en que se declaró o actualizó
    version: int = 1
    cancelado: bool = False
    detecciones: list = field(default_factory=list, repr=False)

    def cuenta_regresiva(self, ahora: float | None = None):
        ahora = self.declarado_en if ahora is None else ahora
        out = {}
        for c, (la, lo) in C.CIUDADES.items():
            d = float(distancia_grados(self.lat, self.lon, la, lo))
            out[c] = round(float(self.origen + float(tiempo_s(self.prof, d)) - ahora), 1)
        return out

    def a_dict(self):
        return dict(id=self.id, version=self.version, origen=self.origen, lat=round(self.lat, 3),
                    lon=round(self.lon, 3), prof_km=self.prof, rms_s=round(self.rms, 2),
                    magnitud=None if self.magnitud is None else round(self.magnitud, 1), cancelado=self.cancelado,
                    n_estaciones=len(self.estaciones), declarado_en=self.declarado_en,
                    segundos_hasta_onda_s=self.cuenta_regresiva())


def _buscar(lats, lons, tobs, glat, glon, iprof):
    dist = distancia_grados(glat[:, None], glon[:, None], lats[None, :], lons[None, :])   # (malla, estaciones)
    mejor = None
    for ip in iprof:
        tt = np.interp(dist, _D, _TP[ip])
        res0 = tobs[None, :] - tt
        t0 = np.median(res0, axis=1)
        res = res0 - t0[:, None]
        rms = np.sqrt(np.mean(res ** 2, axis=1))
        i = int(np.argmin(rms))
        if mejor is None or rms[i] < mejor[4]:
            mejor = (float(glat[i]), float(glon[i]), float(_Z[ip]), float(t0[i]), float(rms[i]), res[i])
    return mejor


def _malla(lat0, lon0, radio, paso):
    la = np.arange(lat0 - radio, lat0 + radio + 1e-9, paso); lo = np.arange(lon0 - radio, lon0 + radio + 1e-9, paso)
    g = np.meshgrid(la, lo, indexing="ij")
    return g[0].ravel(), g[1].ravel()


def localizar(detecciones):
    """Búsqueda en dos pasos alrededor de la primera estación que detectó (el epicentro suele estar cerca):
    malla gruesa de 0,25° en ±3,5° y luego malla fina de 0,05° en ±0,5° alrededor del mejor punto.
    Devuelve (lat, lon, prof, origen, rms, residuos)."""
    lats = np.array([d.lat for d in detecciones]); lons = np.array([d.lon for d in detecciones])
    tobs = np.array([d.tiempo for d in detecciones]); tref = tobs.min(); tobs = tobs - tref
    k = int(np.argmin(tobs))
    glat, glon = _malla(lats[k], lons[k], 3.5, 0.25)
    la, lo, z, t0, rms, res = _buscar(lats, lons, tobs, glat, glon, IPROF)
    glat, glon = _malla(la, lo, 0.5, 0.05)
    ipz = int(np.argmin(np.abs(_Z - z)))
    vecinas = sorted({max(ipz - 1, 0), ipz, min(ipz + 1, len(_Z) - 1)})
    la, lo, z, t0, rms, res = _buscar(lats, lons, tobs, glat, glon, vecinas)
    return la, lo, z, t0 + tref, rms, res


class Asociador:
    """Asocia detecciones en sismos. Defensas contra falsas alarmas (aprendidas con 137 estaciones reales):

    1. Semilla local: las detecciones iniciales de un sismo deben estar a menos de RADIO_SEMILLA_KM entre sí.
    2. Estaciones silenciosas: de las estaciones activas a las que la onda P ya debió llegar según la
       localización propuesta, al menos FRACCION_MIN deben haber disparado. Con 4 detecciones de ruido
       siempre hay un punto que las "explica", pero las estaciones vecinas que no dispararon lo delatan.
    3. Detecciones explicadas: una vez declarado un sismo, las detecciones de una estación entre su onda P
       y el final de la onda S se asignan a ese sismo y no pueden formar otro (evita sismos fantasma con la onda S).
    4. Varios sismos a la vez: una falsa alarma no bloquea la detección del sismo real.
    """

    def __init__(self, coords: dict | None = None):
        self.coords = coords or {}
        self.detecciones: list = []
        self.sismos: list[Sismo] = []
        self.explicadas: set = set()
        self.descartados: set = set()     # conjuntos de detecciones ya evaluados y rechazados
        self.contador = 0

    @property
    def sismo(self):
        return self.sismos[-1] if self.sismos else None

    def _actualizar_magnitud(self, s: Sismo):
        ms = []
        for d in s.detecciones:
            if d.pd > 0:
                dd = float(distancia_grados(s.lat, s.lon, d.lat, d.lon)) * 111.19
                ms.append(magnitud_pd(d.pd, np.hypot(dd, s.prof)))
        if ms:
            s.magnitud, s.n_mag = float(np.median(ms)), len(ms)

    def agregar(self, nuevas, ahora: float, activas=None):
        """activas: estaciones con datos recientes (para la verificación de estaciones silenciosas)."""
        self.activas = set(activas) if activas is not None else set(self.coords)
        cambios = set()
        for d in nuevas:
            if d not in self.detecciones:
                self.detecciones.append(d)
            cambios.add(id(d))
        self.detecciones = [d for d in self.detecciones if ahora - d.tiempo < 3 * C.VENTANA_ASOC_S]
        self.sismos = [s for s in self.sismos if ahora - s.origen < 300]
        if not cambios:
            return self.revisar_cancelaciones(ahora)
        self._marcar_explicadas()
        salida = []
        salida_c = self.revisar_cancelaciones(ahora)
        for s in self.sismos:
            if s.cancelado:
                continue
            if self._ampliar(s, ahora) or any(id(d) in cambios for d in s.detecciones):
                self._actualizar_magnitud(s); s.version += 1; s.declarado_en = ahora
                salida.append(s)
        self._marcar_explicadas()
        nuevo = self._intentar_declarar(ahora)
        if nuevo is not None:
            salida.append(nuevo)
        return salida_c + salida

    def _usadas(self):
        return {id(d) for s in self.sismos for d in s.detecciones} | self.explicadas

    def _marcar_explicadas(self):
        """Una estación ya asociada a un sismo no puede aportar detecciones nuevas (su onda S, réplicas
        del mismo tren de ondas) a otro sismo durante los 120 s siguientes a su onda P."""
        for s in self.sismos:
            if s.cancelado:
                continue
            ventana = {d.estacion: d.tiempo for d in s.detecciones}
            fuerte = len(s.detecciones) >= 15
            for d in self.detecciones:
                if id(d) in self.explicadas:
                    continue
                t = ventana.get(d.estacion)
                if t is not None and t < d.tiempo <= t + 120.0:
                    self.explicadas.add(id(d)); continue
                if fuerte:
                    # sismo confirmado: cualquier detección entre la P teórica y el final de la coda
                    # en cualquier estación es parte de este sismo (onda S, coda), no un sismo nuevo
                    dd = float(distancia_grados(s.lat, s.lon, d.lat, d.lon))
                    tp = s.origen + float(tiempo_p(s.prof, dd)); ts = s.origen + float(tiempo_s(s.prof, dd))
                    if tp - 3.0 <= d.tiempo <= ts + 60.0 and d.tiempo - tp > 2.0:
                        self.explicadas.add(id(d))

    def _fraccion_disparadas(self, lat, lon, prof, t0, ahora, cand):
        """De las estaciones activas a las que la onda P ya debió llegar, qué fracción tiene una detección
        a menos de 2 s de su tiempo teórico. Las detecciones de ruido casi nunca caen en esa ventana."""
        if not self.coords:
            return 1.0
        porest = {}
        for d in self.detecciones:
            porest.setdefault(d.estacion, []).append(d.tiempo)
        dmax = max(float(distancia_grados(lat, lon, d.lat, d.lon)) for d in cand) + C.MARGEN_VECINAS_KM / 111.19
        esperadas = dispararon = 0
        for est, (la, lo) in self.coords.items():
            if est not in self.activas:
                continue
            dd = float(distancia_grados(lat, lon, la, lo))
            if dd > dmax:
                continue
            tp = t0 + float(tiempo_p(prof, dd))
            if tp <= ahora - C.MARGEN_LLEGADA_S:
                esperadas += 1
                dispararon += any(abs(t - tp) <= 2.0 for t in porest.get(est, ()))
        return 1.0 if esperadas == 0 else dispararon / esperadas

    def _mags(self, lat, lon, prof, dets):
        out = []
        for d in dets:
            if d.pd > 0:
                dd = float(distancia_grados(lat, lon, d.lat, d.lon)) * 111.19
                out.append(magnitud_pd(d.pd, np.hypot(dd, prof)))
        return out

    def _coherente(self, lat, lon, prof, t0, ahora, cand):
        if self._fraccion_disparadas(lat, lon, prof, t0, ahora, cand) < C.FRACCION_MIN:
            return False
        ms = self._mags(lat, lon, prof, cand)
        return len(ms) < 3 or float(np.std(ms)) <= C.DISPERSION_MAG_MAX

    def _intentar_declarar(self, ahora):
        usadas = self._usadas()
        libres = sorted([d for d in self.detecciones if id(d) not in usadas and ahora - d.tiempo < C.VENTANA_ASOC_S],
                        key=lambda d: d.tiempo)
        for semilla in libres:
            cand = {}
            for d in libres:
                if d.tiempo < semilla.tiempo - 1.0:
                    continue
                if float(distancia_grados(semilla.lat, semilla.lon, d.lat, d.lon)) * 111.19 <= C.RADIO_SEMILLA_KM:
                    cand.setdefault(d.estacion, d)
            cand = list(cand.values())
            firma = frozenset(id(d) for d in cand)
            if len(cand) < C.MIN_ESTACIONES or firma in self.descartados:
                continue
            while len(cand) >= C.MIN_ESTACIONES:
                lat, lon, prof, t0, rms, res = localizar(cand)
                if rms <= C.RESIDUO_MAX_S and self._coherente(lat, lon, prof, t0, ahora, cand):
                    self.contador += 1
                    s = Sismo(f"sa-{int(t0)}-{self.contador}", t0, lat, lon, prof, rms,
                              [d.estacion for d in cand], declarado_en=ahora, detecciones=list(cand))
                    self._actualizar_magnitud(s)
                    self.sismos.append(s)
                    return s
                if rms <= C.RESIDUO_MAX_S:
                    # coherente pero con vecinas silenciosas: probablemente ruido. Se reintenta solo
                    # mientras las detecciones sean recientes (todavía pueden llegar más estaciones).
                    if ahora - max(d.tiempo for d in cand) > 10.0:
                        self.descartados.add(firma)
                    break
                cand.pop(int(np.argmax(np.abs(res))))       # descarta la detección menos coherente
            else:
                self.descartados.add(firma)
        return None

    def _ampliar(self, s, ahora):
        usadas = {id(d) for x in self.sismos for d in x.detecciones}
        ip = int(np.argmin(np.abs(_Z - s.prof)))
        nuevas = []
        for d in self.detecciones:
            if id(d) in usadas or d.estacion in s.estaciones or d.tiempo <= s.origen:
                continue
            dd = float(distancia_grados(s.lat, s.lon, d.lat, d.lon))
            if abs(d.tiempo - (s.origen + float(np.interp(dd, _D, _TP[ip])))) < 2.0:
                nuevas.append(d)
        if not nuevas:
            return False
        prueba = s.detecciones + nuevas
        la, lo, z, t0, rms, res = localizar(prueba)
        if rms > C.RESIDUO_MAX_S * 1.5:
            # las nuevas no encajan bien: se aceptan solo las de residuo pequeño con la solución actual
            nuevas = [d for d, r in zip(prueba[len(s.detecciones):], res[len(s.detecciones):]) if abs(r) < 1.0]
            if not nuevas:
                return False
            prueba = s.detecciones + nuevas
            la, lo, z, t0, rms, res = localizar(prueba)
        s.detecciones = prueba; s.estaciones += [d.estacion for d in nuevas]
        s.lat, s.lon, s.prof, s.origen, s.rms = la, lo, z, t0, rms
        return True

    def revisar_cancelaciones(self, ahora):
        """Cancela sismos cuyas estaciones vecinas siguen sin disparar cuando la onda P ya debió llegarles."""
        canceladas = []
        for s in list(self.sismos):
            if ahora - s.declarado_en < 0 or s.cancelado:
                continue
            f = self._fraccion_disparadas(s.lat, s.lon, s.prof, s.origen, ahora, s.detecciones)
            if f < C.FRACCION_MIN * 0.75:
                s.cancelado = True; s.version += 1; s.declarado_en = ahora
                canceladas.append(s)
        return canceladas
