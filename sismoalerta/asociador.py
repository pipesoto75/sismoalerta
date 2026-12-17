"""Asociación de detecciones, localización en malla y magnitud a partir de Pd."""
import time
from dataclasses import dataclass, field
import numpy as np
from . import config as C
from .tiempos import tabla_p, distancia_grados, tiempo_s, tiempo_p

_D, _Z, _TP = tabla_p()
from .tiempos import _TS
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
    preliminar: bool = False
    cuenta_fija: dict | None = None
    piso_s: dict | None = None      # llegadas S (ya con margen) heredadas de la alerta preliminar, ciudades cercanas
    prof_posibles: list = field(default_factory=list)
    detecciones: list = field(default_factory=list, repr=False)

    def cuenta_regresiva(self, ahora: float | None = None):
        """Segundos hasta la onda S en cada ciudad, con un margen de seguridad de 1 s + 2 × RMS.
        (Se probó usar la profundidad más desfavorable: con datos reales la cuenta quedaba inútil, siempre negativa.)"""
        ahora = self.declarado_en if ahora is None else ahora
        if self.cuenta_fija is not None:                 # alerta preliminar: calculada al crearla
            return {c: round(float(t - ahora), 1) for c, t in self.cuenta_fija.items()}
        # Región de confianza: todos los hipocentros (malla de ±0,75° y las 6 profundidades) que explican las llegadas
        # P casi tan bien como el mejor (RMS ≤ mejor + CUENTA_DELTA_RMS_S), cada uno con su propio tiempo de origen;
        # para cada ciudad se toma la onda S MÁS TEMPRANA de la región. Con pocas estaciones la región es grande y la
        # cuenta es prudente; con muchas se encoge sola. (En la nube, con 8 estaciones, usar solo la mejor solución
        # prometió 13,2 s en Pereira cuando quedaban 9,6; con 6 estaciones y 31 km de error, 4 s de más en Medellín.)
        llegadas = self._llegadas_s()
        out = {}
        for c, t in llegadas.items():
            # margen fijo + 2 % del viaje de la S (error del modelo IASP91 y del epicentro, que crece con la distancia)
            v = t - C.MARGEN_CUENTA_S - C.MARGEN_CUENTA_FRAC * (t - self.origen)
            if self.piso_s and c in self.piso_s:
                v = max(v, self.piso_s[c])
            out[c] = round(float(v - ahora), 1)
        return out

    def _llegadas_s(self):
        clave = (len(self.detecciones), round(self.lat, 4), round(self.lon, 4))
        if getattr(self, "_cache_s", (None,))[0] == clave:
            return self._cache_s[1]
        if len(self.detecciones) < 3:
            llegadas = {c: self.origen + float(tiempo_s(self.prof, float(distancia_grados(self.lat, self.lon, la, lo))))
                        for c, (la, lo) in C.CIUDADES.items()}
        else:
            llegadas = llegadas_s_region(self.detecciones, self.lat, self.lon)
        self._cache_s = (clave, llegadas)
        return llegadas

    def a_dict(self):
        return dict(id=self.id, version=self.version, origen=self.origen, lat=round(self.lat, 3),
                    lon=round(self.lon, 3), prof_km=None if self.prof != self.prof else self.prof, prof_posibles_km=self.prof_posibles, rms_s=round(self.rms, 2),
                    magnitud=None if self.magnitud is None else round(self.magnitud, 1), cancelado=self.cancelado,
                    preliminar=self.preliminar,
                    n_estaciones=len(self.estaciones), estaciones=self.estaciones[:5], declarado_en=self.declarado_en,
                    segundos_hasta_onda_s=self.cuenta_regresiva())


def _buscar(lats, lons, tobs, glat, glon, iprof, sil=None):
    """sil = (lats, lons, limite): estaciones activas que aún NO detectan. Si en un punto de la malla su onda P
    teórica ya debió llegar antes de `limite`, ese punto se penaliza (localización evolutiva, Satriano et al. 2008)."""
    dist = distancia_grados(glat[:, None], glon[:, None], lats[None, :], lons[None, :])   # (malla, estaciones)
    dsil = None
    if sil is not None and len(sil[0]):
        dsil = distancia_grados(glat[:, None], glon[:, None], sil[0][None, :], sil[1][None, :])
    mejor = None
    for ip in iprof:
        tt = np.interp(dist, _D, _TP[ip])
        res0 = tobs[None, :] - tt
        t0 = np.median(res0, axis=1)
        res = res0 - t0[:, None]
        rms = np.sqrt(np.mean(res ** 2, axis=1))
        costo = rms
        if dsil is not None:
            llegada = t0[:, None] + np.interp(dsil, _D, _TP[ip])
            costo = rms + PENALIZACION_S * np.sum(llegada < sil[2], axis=1)
        i = int(np.argmin(costo))
        if mejor is None or costo[i] < mejor[6]:
            mejor = (float(glat[i]), float(glon[i]), float(_Z[ip]), float(t0[i]), float(rms[i]), res[i], float(costo[i]))
    return mejor


def llegadas_s_region(detecciones, lat0, lon0, radio=0.75, paso=0.05, delta=None):
    """Hora más temprana de la onda S en cada ciudad entre todos los hipocentros compatibles con las llegadas P."""
    delta = C.CUENTA_DELTA_RMS_S if delta is None else delta
    lats = np.array([d.lat for d in detecciones]); lons = np.array([d.lon for d in detecciones])
    tobs = np.array([d.tiempo for d in detecciones])
    glat, glon = _malla(lat0, lon0, radio, paso)
    dist = distancia_grados(glat[:, None], glon[:, None], lats[None, :], lons[None, :])
    ciud = list(C.CIUDADES.items())
    dciu = distancia_grados(glat[:, None], glon[:, None], np.array([v[0] for _, v in ciud])[None, :],
                            np.array([v[1] for _, v in ciud])[None, :])
    rms_todo, s_todo = [], []
    for ip in range(len(_Z)):
        res0 = tobs[None, :] - np.interp(dist, _D, _TP[ip])
        t0 = np.median(res0, axis=1)
        rms_todo.append(np.sqrt(np.mean((res0 - t0[:, None]) ** 2, axis=1)))
        s_todo.append(t0[:, None] + np.interp(dciu, _D, _TS[ip]))
    rms = np.stack(rms_todo); sl = np.stack(s_todo)            # (prof, malla) y (prof, malla, ciudad)
    ok = rms <= rms.min() + delta
    return {c: float(sl[:, :, j][ok].min()) for j, (c, _) in enumerate(ciud)}


def _malla(lat0, lon0, radio, paso):
    la = np.arange(lat0 - radio, lat0 + radio + 1e-9, paso); lo = np.arange(lon0 - radio, lon0 + radio + 1e-9, paso)
    g = np.meshgrid(la, lo, indexing="ij")
    return g[0].ravel(), g[1].ravel()


PENALIZACION_S = 1.0


def localizar(detecciones, silenciosas=None, ahora=None):
    """Búsqueda en dos pasos alrededor de la primera estación que detectó: malla gruesa de 0,25° en ±3,5° y fina de
    0,05° en ±0,5°. Con `silenciosas` [(lat, lon), ...] y `ahora`, usa también las estaciones que todavía no detectan.
    Devuelve (lat, lon, prof, origen, rms, residuos, violaciones)."""
    lats = np.array([d.lat for d in detecciones]); lons = np.array([d.lon for d in detecciones])
    tobs = np.array([d.tiempo for d in detecciones]); tref = tobs.min(); tobs = tobs - tref
    sil = None
    k = int(np.argmin(tobs))
    if silenciosas and ahora is not None:
        s = np.array(silenciosas, dtype=float)
        # solo las 25 estaciones silenciosas más cercanas a la primera detección: son las que acotan la zona
        ds = distancia_grados(lats[k], lons[k], s[:, 0], s[:, 1])
        s = s[np.argsort(ds)[:25]]
        sil = (s[:, 0], s[:, 1], ahora - tref - C.MARGEN_LLEGADA_S)
    glat, glon = _malla(lats[k], lons[k], 3.5, 0.25)
    la, lo, z, t0, rms, res, costo = _buscar(lats, lons, tobs, glat, glon, IPROF, sil)
    glat, glon = _malla(la, lo, 0.5, 0.05)
    ipz = int(np.argmin(np.abs(_Z - z)))
    vecinas = sorted({max(ipz - 1, 0), ipz, min(ipz + 1, len(_Z) - 1)})
    la, lo, z, t0, rms, res, costo = _buscar(lats, lons, tobs, glat, glon, vecinas, sil)
    viol = int(round((costo - rms) / PENALIZACION_S)) if sil is not None else 0
    return la, lo, z, t0 + tref, rms, res, viol


def profundidades_posibles(detecciones, lat, lon, margen=None):
    """Profundidades que explican las detecciones casi igual de bien que la mejor (RMS ≤ mejor + margen).
    Con pocas estaciones cercanas la profundidad queda mal resuelta; esto mide esa incertidumbre."""
    lats = np.array([d.lat for d in detecciones]); lons = np.array([d.lon for d in detecciones])
    tobs = np.array([d.tiempo for d in detecciones])
    dist = distancia_grados(lat, lon, lats, lons)
    rms = []
    for ip in range(len(_Z)):
        r = tobs - np.interp(dist, _D, _TP[ip]); r = r - np.median(r)
        rms.append(float(np.sqrt(np.mean(r ** 2))))
    mejor = min(rms)
    if margen is None:   # con pocas estaciones la profundidad está peor resuelta: se acepta un rango más amplio
        margen = 0.15 if len(detecciones) >= 15 else 0.5
    return [float(_Z[i]) for i, x in enumerate(rms) if x <= mejor + margen]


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
        # en modo «vivo» (pocas estaciones públicas) la alerta de UNA estación queda apagada: con una red tan rala un
        # sismo local moderado junto a la estación podría disparar una alerta preliminar falsa
        self.preliminar_activa = True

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
            if s.cancelado or s.preliminar:
                continue
            if self._ampliar(s, ahora) or any(id(d) in cambios for d in s.detecciones):
                self._actualizar_magnitud(s); s.version += 1; s.declarado_en = ahora
                salida.append(s)
        self._marcar_explicadas()
        nuevo = self._intentar_declarar(ahora, cambios)
        if nuevo is not None:
            pre = [s for s in self.sismos if s.preliminar and not s.cancelado and s is not nuevo and
                   float(distancia_grados(s.lat, s.lon, nuevo.lat, nuevo.lon)) * 111.19 < C.PRELIM_RADIO_KM]
            if pre:      # la red confirma la alerta preliminar: misma alerta, nueva versión
                nuevo.id, nuevo.version = pre[0].id, pre[0].version + 1
                # piso de la cuenta en las ciudades cercanas a la estación de la alerta preliminar: con pocas estaciones
                # la región de confianza de la red es grande y la cuenta caería de golpe (de 8,4 s a 1,5 s en Pereira
                # con los datos del 10 de agosto) aunque la preliminar ya acotaba bien la llegada de la S
                d0 = pre[0].detecciones[0]
                nuevo.piso_s = {c: t for c, t in pre[0].cuenta_fija.items()
                                if float(distancia_grados(d0.lat, d0.lon, *C.CIUDADES[c])) * 111.19 <= C.PISO_RADIO_KM}
                self.sismos = [s for s in self.sismos if s is not pre[0]]
            salida.append(nuevo)
        else:
            pre = self._intentar_preliminar(ahora) if self.preliminar_activa else None
            if pre is not None:
                salida.append(pre)
        for s in self.sismos:
            if s.preliminar and not s.cancelado and ahora - s.declarado_en > C.PRELIM_CONFIRMAR_S:
                s.cancelado = True; s.version += 1; s.declarado_en = ahora
                salida.append(s)
        return salida_c + salida

    def _intentar_preliminar(self, ahora):
        """Alerta preliminar de una sola estación: P muy fuerte (Pd grande y de baja frecuencia) en una estación sin
        sismo activo cerca. El epicentro se supone bajo la estación y, como la profundidad es desconocida, la cuenta
        regresiva usa la profundidad que da la llegada MÁS TEMPRANA de la onda S en cada ciudad."""
        for d in self.detecciones:
            # se decide con los segundos de señal REALMENTE recibidos después de la P, no con el reloj (que incluye latencia)
            if (d.pd < C.PRELIM_PD_M or d.razon < C.PRELIM_RAZON or d.t_datos - d.tiempo < C.PRELIM_DATOS_S
                    or not (C.PRELIM_TAUC[0] <= d.tau_c <= C.PRELIM_TAUC[1])
                    or ahora - d.tiempo > C.PRELIM_CONFIRMAR_S or id(d) in self._usadas()
                    or any(d in s.detecciones for s in self.sismos)):
                continue
            if any(float(distancia_grados(s.lat, s.lon, d.lat, d.lon)) * 111.19 < 300 for s in self.sismos if not s.cancelado):
                continue
            cuenta = {}
            for c, (la, lo) in C.CIUDADES.items():
                dc = float(distancia_grados(d.lat, d.lon, la, lo))
                # margen extra de 1 s: el disparo del STA/LTA ocurre un poco después de la llegada real de la P
                cuenta[c] = min(d.tiempo - float(tiempo_p(z, 0.0)) + float(tiempo_s(z, dc)) for z in _Z) - C.MARGEN_CUENTA_S - 1.0 - 0.03 * float(tiempo_s(50.0, dc))
            self.contador += 1
            s = Sismo(f"sa-{int(d.tiempo)}-{self.contador}", d.tiempo, d.lat, d.lon, float("nan"), 0.0, [d.estacion],
                      declarado_en=ahora, detecciones=[d], preliminar=True, cuenta_fija=cuenta)
            s.magnitud = None
            self.sismos.append(s)
            return s
        return None

    def _silenciosas(self, cand):
        """Estaciones activas sin ninguna detección desde 30 s antes de la primera detección candidata."""
        if not self.coords:
            return None
        t_min = min(d.tiempo for d in cand) - 30.0
        con = {d.estacion for d in self.detecciones if d.tiempo >= t_min}
        return [self.coords[e] for e in self.activas if e in self.coords and e not in con]

    def _violaciones(self, lat, lon, prof, t0, ahora, sil, tolerancia=0.4):
        """Veto tolerante con las estaciones silenciosas: algunas estaciones activas no detectan una onda P débil
        (acelerógrafos, ruido alto), así que solo se rechaza si MÁS del 40 % de las silenciosas cercanas a las que la P
        ya debió llegar con 3 s de margen siguen sin detectar (20 % si el candidato tiene 5 detecciones o menos,
        porque las falsas alarmas suelen nacer de pocas detecciones). Con datos reales del 10 de agosto, exigir que TODAS
        detectaran deformaba la localización."""
        if not sil:
            return False
        s = np.array(sil, dtype=float)
        d = distancia_grados(lat, lon, s[:, 0], s[:, 1])
        cerca = d * 111.19 <= C.RADIO_DENSIDAD_KM
        if not cerca.any():
            return False
        llegada = t0 + np.array([float(tiempo_p(prof, x)) for x in d[cerca]])
        debieron = llegada < ahora - 3.0
        return bool(debieron.sum() >= 2 and debieron.mean() > tolerancia)

    def _zona_densa(self, lat, lon, sil):
        if not sil:
            return False
        s = np.array(sil, dtype=float)
        cerca = distancia_grados(lat, lon, s[:, 0], s[:, 1]) * 111.19 <= C.RADIO_DENSIDAD_KM
        return int(cerca.sum()) >= C.MIN_SILENCIOSAS_CERCA

    def _usadas(self):
        # las alertas preliminares no "consumen" su detección: la confirmación de la red debe poder usarla
        return {id(d) for s in self.sismos if not s.preliminar for d in s.detecciones} | self.explicadas

    def _marcar_explicadas(self):
        """Una estación ya asociada a un sismo no puede aportar detecciones nuevas (su onda S, réplicas
        del mismo tren de ondas) a otro sismo durante los CODA_ESTACION_S siguientes a su onda P. En la nube, las
        redetecciones durante la coda de un M7 (minutos) inundaban el asociador y el ciclo llegó a tardar 18 s."""
        for s in self.sismos:
            if s.cancelado or s.preliminar:
                continue
            ventana = {d.estacion: d.tiempo for d in s.detecciones}
            fuerte = len(s.detecciones) >= 15
            for d in self.detecciones:
                if id(d) in self.explicadas:
                    continue
                t = ventana.get(d.estacion)
                if t is not None and t < d.tiempo <= t + C.CODA_ESTACION_S:
                    self.explicadas.add(id(d)); continue
                if fuerte:
                    # sismo confirmado: cualquier detección entre la P teórica y el final de la coda
                    # en cualquier estación es parte de este sismo (onda S, coda), no un sismo nuevo
                    dd = float(distancia_grados(s.lat, s.lon, d.lat, d.lon))
                    tp = s.origen + float(tiempo_p(s.prof, dd)); ts = s.origen + float(tiempo_s(s.prof, dd))
                    # (incluye las P que _ampliar no aceptó por residuo: en la nube, 5 de ellas formaron un sismo
                    # fantasma a los 46 s, cancelado 12 s después; _ampliar no excluye las explicadas, así que
                    # siguen pudiendo sumarse al sismo verdadero)
                    if tp - 3.0 <= d.tiempo <= ts + C.CODA_RED_S:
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
        nombres, la, lo = self._arreglos()
        dd = distancia_grados(lat, lon, la, lo)                       # todas las estaciones de una vez
        tp = t0 + np.interp(dd, _D, _TP[int(np.argmin(np.abs(_Z - prof)))])
        sel = np.nonzero((dd <= dmax) & (tp <= ahora - C.MARGEN_LLEGADA_S))[0]
        esperadas = dispararon = 0
        for i in sel:
            est = nombres[i]
            if est not in self.activas:
                continue
            esperadas += 1
            dispararon += any(abs(t - tp[i]) <= 2.0 for t in porest.get(est, ()))
        return 1.0 if esperadas == 0 else dispararon / esperadas

    def _km(self, a, b):
        """Distancia entre las estaciones de dos detecciones, con caché (las estaciones no se mueven)."""
        cache = self.__dict__.setdefault("_cache_km", {})
        k = (a.estacion, b.estacion)
        v = cache.get(k)
        if v is None:
            v = cache[k] = float(distancia_grados(a.lat, a.lon, b.lat, b.lon)) * 111.19
        return v

    def _arreglos(self):
        if getattr(self, "_arr", None) is None or len(self._arr[0]) != len(self.coords):
            nombres = list(self.coords)
            self._arr = (nombres, np.array([self.coords[k][0] for k in nombres], dtype=float),
                         np.array([self.coords[k][1] for k in nombres], dtype=float))
        return self._arr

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

    def _intentar_declarar(self, ahora, cambios=None):
        """Busca un sismo nuevo entre las detecciones libres. Para que un ciclo nunca tarde más de lo debido
        (en la nube, con la coda del M7, llegó a 18 s y el detector se atrasó): solo se evalúan conjuntos con
        detecciones nuevas, cada conjunto se limita a sus CAND_MAX detecciones más tempranas dentro de
        VENTANA_SEMILLA_S, y hay un presupuesto de tiempo por ciclo; lo que no alcanza se evalúa en el siguiente."""
        usadas = self._usadas()
        libres = sorted([d for d in self.detecciones if id(d) not in usadas and ahora - d.tiempo < C.VENTANA_ASOC_S],
                        key=lambda d: d.tiempo)
        vivos = {id(d) for d in libres}
        pend = getattr(self, "_pendientes", set())
        pend = (pend | set(cambios)) & vivos if cambios is not None else None
        self._pendientes = pend if pend is not None else set()
        limite = time.perf_counter() + C.PRESUPUESTO_CICLO_S
        # las semillas más recientes primero: si el presupuesto no alcanza, lo que queda sin evaluar son detecciones
        # viejas (ruido ya revisado), no el sismo que está empezando. En orden cronológico, con presupuesto corto,
        # el sismo real del escenario denso se declaraba a los 37-53 s en vez de a los 17 s.
        for semilla in reversed(libres):
            if time.perf_counter() > limite:
                return None                         # se sigue en el próximo ciclo con los mismos pendientes
            cand = {}
            for d in libres:
                if d.tiempo < semilla.tiempo - 1.0:
                    continue
                if d.tiempo > semilla.tiempo + C.VENTANA_SEMILLA_S:
                    break
                if self._km(semilla, d) <= C.RADIO_SEMILLA_KM:
                    cand.setdefault(d.estacion, d)
            cand = list(cand.values())[:C.CAND_MAX]
            firma = frozenset(id(d) for d in cand)
            if len(cand) < C.MIN_ESTACIONES or firma in self.descartados:
                continue
            # con el paso del tiempo un candidato solo se vuelve más difícil de aceptar (más estaciones silenciosas
            # "debieron" detectar), así que solo vale la pena evaluar conjuntos que incluyen detecciones nuevas
            if pend is not None and not any(id(d) in pend for d in cand):
                continue
            while len(cand) >= C.MIN_ESTACIONES:
                lat, lon, prof, t0, rms, res, _ = localizar(cand)
                if rms <= C.RESIDUO_MAX_S and self._coherente(lat, lon, prof, t0, ahora, cand):
                    self.contador += 1
                    s = Sismo(f"sa-{int(t0)}-{self.contador}", t0, lat, lon, prof, rms,
                              [d.estacion for d in cand], declarado_en=ahora, detecciones=list(cand))
                    s.prof_posibles = profundidades_posibles(cand, lat, lon)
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
        self._pendientes = set()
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
        la, lo, z, t0, rms, res, _ = localizar(prueba)
        if rms > C.RESIDUO_MAX_S * 1.5:
            # las nuevas no encajan bien: se aceptan solo las de residuo pequeño con la solución actual
            nuevas = [d for d, r in zip(prueba[len(s.detecciones):], res[len(s.detecciones):]) if abs(r) < 1.0]
            if not nuevas:
                return False
            prueba = s.detecciones + nuevas
            la, lo, z, t0, rms, res, _ = localizar(prueba)
        s.detecciones = prueba; s.estaciones += [d.estacion for d in nuevas]
        s.lat, s.lon, s.prof, s.origen, s.rms = la, lo, z, t0, rms
        s.prof_posibles = profundidades_posibles(s.detecciones, la, lo)
        return True

    def revisar_cancelaciones(self, ahora):
        """Cancela sismos cuyas estaciones vecinas siguen sin disparar cuando la onda P ya debió llegarles."""
        canceladas = []
        for s in list(self.sismos):
            if ahora - s.declarado_en < 0 or s.cancelado or s.preliminar:
                continue
            f = self._fraccion_disparadas(s.lat, s.lon, s.prof, s.origen, ahora, s.detecciones)
            if f < C.FRACCION_MIN * 0.75:
                s.cancelado = True; s.version += 1; s.declarado_en = ahora
                canceladas.append(s)
        return canceladas
