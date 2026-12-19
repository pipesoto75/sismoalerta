"""Detector de onda P por estación, en streaming y con estado.

Cada paquete de muestras continúa el filtro, el STA/LTA recursivo y la integración
a desplazamiento donde quedó el paquete anterior: no se reprocesa la señal vieja.
Por eso este detector debe correr en un servicio de larga duración (Fargate), no en Lambda.
"""
from dataclasses import dataclass, field
import numpy as np
from scipy.signal import butter, sosfilt, sosfilt_zi, lfilter
from . import config as C


@dataclass
class Deteccion:
    estacion: str
    lat: float
    lon: float
    tiempo: float              # epoch (s) de la llegada de la onda P
    razon: float               # STA/LTA máximo durante la ventana de Pd (en el disparo apenas supera el umbral)
    pd: float = 0.0            # desplazamiento máximo (m) tras la P, se actualiza
    pd_completo: bool = False  # True cuando ya pasaron PD_VENTANA_S
    t_datos: float = 0.0       # tiempo de la última muestra procesada de esta estación
    tau_c: float = 0.0         # periodo característico de la P (Kanamori, 2005), sobre el primer segundo
    _su2: float = 0.0          # sumas para tau_c: desplazamiento² y velocidad²
    _sv2: float = 0.0


@dataclass
class EstadoEstacion:
    estacion: str
    lat: float
    lon: float
    fs: float
    sos_det: np.ndarray = field(init=False)
    sos_hp: np.ndarray = field(init=False)
    zi_det: np.ndarray = field(init=False)
    zi_hp1: np.ndarray = field(init=False)
    zi_hp2: np.ndarray = field(init=False)
    sta: float = 0.0
    lta: float = 0.0
    n: int = 0                         # muestras procesadas
    disparado: bool = False
    desp_acum: float = 0.0             # integral de la velocidad
    t_fin: float | None = None         # tiempo de la última muestra procesada
    activa: Deteccion | None = None
    pendientes: list = field(default_factory=list)   # detecciones cuyo Pd aún se está midiendo
    pga_pico: float = 0.0              # máximos desde la última lectura (para la intensidad en el mapa)
    pgv_pico: float = 0.0

    def __post_init__(self):
        self.sos_det = butter(4, C.BANDA, btype="bandpass", fs=self.fs, output="sos")
        self.sos_hp = butter(2, 0.075, btype="highpass", fs=self.fs, output="sos")
        self.zi_det = None
        self.zi_hp1 = None
        self.zi_hp2 = None


class Detector:
    """Mantiene el estado de todas las estaciones y devuelve detecciones nuevas o actualizadas."""

    def __init__(self, estaciones: dict):
        # estaciones: {"CM.PER": (lat, lon), ...}
        self.coords = estaciones
        self.estado: dict[str, EstadoEstacion] = {}

    def procesar(self, estacion: str, t0: float, fs: float, datos: np.ndarray):
        """Procesa un paquete de velocidad vertical (m/s) que empieza en t0 (epoch s).

        Devuelve una lista de detecciones nuevas o cuyo Pd cambió."""
        if estacion not in self.coords:
            return []
        e = self.estado.get(estacion)
        if e is None or abs(e.fs - fs) > 1e-6:
            lat, lon = self.coords[estacion]
            e = self.estado[estacion] = EstadoEstacion(estacion, lat, lon, fs)
        x = np.asarray(datos, dtype=float)
        if x.size == 0:
            return []
        if e.t_fin is not None and t0 <= e.t_fin + 0.5 / fs:
            # paquete repetido o que se solapa con lo ya procesado (reintentos de Kinesis): solo se usan las muestras nuevas
            k = int(round((e.t_fin - t0) * fs)) + 1
            if k >= x.size:
                return []
            x, t0 = x[k:], t0 + k / fs
        if e.t_fin is not None and t0 - e.t_fin > 2.0 / fs + 1.0:
            # hueco de más de 1 s en la señal: se reinicia el filtro para no detectar el salto. Si el hueco es corto, se
            # conserva el nivel de ruido (LTA): la estación vuelve a vigilar en REANUDAR_S en vez de los 30 s de un
            # arranque en frío. Con SeedLink los huecos cortos son frecuentes y una estación ciega 30 s en pleno sismo
            # es una estación menos para la alerta.
            hueco = t0 - e.t_fin
            lat, lon = self.coords[estacion]
            nuevo = EstadoEstacion(estacion, lat, lon, fs)
            if hueco < C.HUECO_CORTO_S and e.n >= C.CALENTAMIENTO_S * fs and e.lta > 0:
                nuevo.lta = nuevo.sta = e.lta
                nuevo.n = int((C.CALENTAMIENTO_S - C.REANUDAR_S) * fs)
                nuevo.activa = e.activa                # sigue el bloqueo tras una detección (coda)
            e = self.estado[estacion] = nuevo
        if e.zi_det is None:
            e.zi_det = sosfilt_zi(e.sos_det) * x[0]
            e.zi_hp1 = sosfilt_zi(e.sos_hp) * x[0]
            e.zi_hp2 = sosfilt_zi(e.sos_hp) * 0.0
        y, e.zi_det = sosfilt(e.sos_det, x, zi=e.zi_det)

        # STA/LTA recursivo con estado (misma recursión que obspy.signal.trigger.recursive_sta_lta)
        cs, cl = 1.0 / (C.STA_S * fs), 1.0 / (C.LTA_S * fs)
        y2 = y * y
        sta, zs = lfilter([cs], [1, -(1 - cs)], y2, zi=[(1 - cs) * e.sta])
        lta, zl = lfilter([cl], [1, -(1 - cl)], y2, zi=[(1 - cl) * e.lta])
        e.sta, e.lta = float(sta[-1]), float(lta[-1])
        idx = e.n + np.arange(x.size)
        razon = np.where((idx >= C.CALENTAMIENTO_S * fs) & (lta > 0), sta / np.maximum(lta, 1e-30), 0.0)

        # desplazamiento para Pd: pasa altos -> integración -> pasa altos
        v, e.zi_hp1 = sosfilt(e.sos_hp, x, zi=e.zi_hp1)
        # movimiento del suelo para el mapa de intensidades (después del calentamiento del filtro)
        if e.n >= C.CALENTAMIENTO_S * fs and v.size > 1:
            e.pgv_pico = max(e.pgv_pico, float(np.max(np.abs(v))))
            e.pga_pico = max(e.pga_pico, float(np.max(np.abs(np.diff(v)))) * fs)
        d = e.desp_acum + np.cumsum(v) / fs
        e.desp_acum = float(d[-1])
        d, e.zi_hp2 = sosfilt(e.sos_hp, d, zi=e.zi_hp2)

        t = t0 + np.arange(x.size) / fs
        salida = []
        for k in range(x.size):
            reciente = e.activa is not None and t[k] - e.activa.tiempo < C.BLOQUEO_S
            if not e.disparado and not reciente and razon[k] > C.UMBRAL_ON:
                e.disparado = True
                e.activa = Deteccion(estacion, e.lat, e.lon, float(t[k]), float(razon[k]))
                e.pendientes.append(e.activa)
                salida.append(e.activa)
            elif e.disparado and razon[k] < C.UMBRAL_OFF and (e.activa is None or t[k] >= e.activa.tiempo + C.PD_VENTANA_S):
                e.disparado = False
        for a in list(e.pendientes):
            a.t_datos = float(t[-1])
            m1 = (t >= a.tiempo) & (t <= a.tiempo + C.PRELIM_DATOS_S)
            if m1.any():   # tau_c = 2π · sqrt(Σu² / Σu̇²) con u = desplazamiento, u̇ = velocidad (pasa altos)
                a._su2 += float(np.sum(d[m1] ** 2)); a._sv2 += float(np.sum(v[m1] ** 2))
                if a._sv2 > 0:
                    a.tau_c = float(2 * np.pi * np.sqrt(a._su2 / a._sv2))
            m = (t >= a.tiempo) & (t <= a.tiempo + C.PD_VENTANA_S)
            if m.any():
                nuevo = max(a.pd, float(np.max(np.abs(d[m]))))
                a.razon = max(a.razon, float(np.max(razon[m])))
                if nuevo > a.pd:
                    a.pd = nuevo
                    if a not in salida:
                        salida.append(a)
            if t[-1] >= a.tiempo + C.PD_VENTANA_S:
                a.pd_completo = True
                e.pendientes.remove(a)
        e.n += x.size
        e.t_fin = float(t[-1])
        return salida
