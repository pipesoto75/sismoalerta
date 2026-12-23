"""Parámetros del detector, del asociador y ciudades de la cuenta regresiva."""
FS_OBJETIVO = 100.0          # Hz
BANDA = (1.0, 10.0)          # filtro pasabanda para la detección (Hz)
STA_S, LTA_S = 0.5, 10.0     # ventanas del STA/LTA recursivo (s)
UMBRAL_ON, UMBRAL_OFF = 4.0, 1.5
CALENTAMIENTO_S = 30.0       # al arrancar (o tras un hueco) no se detecta hasta que el LTA se estabiliza
HUECO_CORTO_S = 60.0         # tras un hueco más corto que esto se conserva el LTA...
REANUDAR_S = 5.0             # ...y la estación vuelve a detectar en 5 s (el filtro se asienta en ~1 s)
PD_VENTANA_S = 3.0           # ventana para medir Pd tras la onda P
BLOQUEO_S = 15.0             # tras una detección, la estación no vuelve a disparar durante este tiempo
MIN_ESTACIONES = 5           # con 4 detecciones siempre hay un punto que las "explica" (4 incógnitas). Se probó
                             # alertar con 4 usando estaciones silenciosas: con datos reales retrasó la alerta 4 s.
RESIDUO_MAX_S = 1.0          # RMS máximo de la localización
VENTANA_ASOC_S = 90.0        # detecciones que pueden pertenecer al mismo sismo
RADIO_SEMILLA_KM = 250.0     # las primeras detecciones de un sismo deben estar cerca entre sí
FRACCION_MIN = 0.6           # de las estaciones activas a las que ya debió llegar la onda P, cuántas deben haber disparado
MARGEN_LLEGADA_S = 2.0       # la onda P "ya debió llegar" si su tiempo teórico es anterior a ahora menos este margen
MALLA = dict(lat=(-4.5, 13.5), lon=(-80.0, -66.0), paso=0.1, prof=(5, 15, 30, 60, 100, 150))

CIUDADES = {
    "Pereira": (4.8133, -75.6961), "Armenia": (4.5339, -75.6811), "Manizales": (5.0703, -75.5138),
    "Cali": (3.4516, -76.5320), "Medellín": (6.2442, -75.5812), "Bogotá": (4.7110, -74.0721),
}
DISPERSION_MAG_MAX = 0.7     # desviación máxima entre las magnitudes de cada estación (el ruido da magnitudes incoherentes)
MARGEN_VECINAS_KM = 60.0     # para contar estaciones silenciosas se mira hasta la más lejana + este margen
RADIO_DENSIDAD_KM = 250.0    # para alertar con solo 4 estaciones debe haber red densa alrededor del epicentro:
MIN_SILENCIOSAS_CERCA = 6    # al menos 6 estaciones activas sin detección a menos de este radio
MAG_MIN_ALERTA = 4.0         # por debajo de esta magnitud estimada el sismo solo se registra: ni sirena ni notificaciones.
                             # Los primeros segundos subestiman (10 de agosto: M 4,8 en la primera confirmación, 7,4 real),
                             # por eso el mínimo es bajo. Si una versión posterior lo supera, la alerta sale en ese momento.
MARGEN_CUENTA_S = 1.0        # margen de seguridad de la cuenta regresiva: 1 s + 2 × RMS
# --- alerta preliminar de una estación (onsite, Kanamori 2005; Böse et al. 2009)
PRELIM_PD_M = 2e-4           # Pd mínimo (m) = 0,02 cm tras 1 s. Sismo del 10 ago: CM.PAL 0,037 cm; ruido y estaciones
                             # lejanas ≤ 0,0008 cm (50 veces menos)
PRELIM_TAUC = (0.3, 7.0)     # τc válido (s): descarta picos eléctricos (muy corto) y escalones o fallas (muy largo).
                             # Sismo del 10 ago: CM.PAL 5,7 s (los sismos grandes tienen τc grande, Kanamori 2005)
PRELIM_RAZON = 10.0          # STA/LTA mínimo de la detección
PRELIM_DATOS_S = 1.0         # segundos de onda P medidos antes de decidir
PRELIM_CONFIRMAR_S = 8.0     # si la red no confirma (≥ 5 estaciones) en este tiempo, la alerta se cancela
PRELIM_RADIO_KM = 150.0      # la confirmación debe localizar el sismo a menos de esta distancia de la estación

# Rendimiento en la nube (lecciones de la réplica del 16 de diciembre en Fargate)
CODA_ESTACION_S = 240.0      # redetecciones de una estación asociada a un sismo durante su coda
CODA_RED_S = 180.0           # con un sismo fuerte (≥15 estaciones): detecciones hasta S teórica + esto son coda
VENTANA_SEMILLA_S = 45.0     # la onda P cruza 250 km en menos de ~40 s: más allá no es el mismo sismo
CAND_MAX = 15                # detecciones más tempranas que se usan para declarar (luego _ampliar suma el resto)
PRESUPUESTO_CICLO_S = 0.25   # tiempo máximo por ciclo buscando sismos nuevos
CUENTA_DELTA_RMS_S = 0.2
MARGEN_CUENTA_FRAC = 0.02    # margen proporcional al tiempo de viaje de la S
PISO_RADIO_KM = 80.0         # ciudades donde la cuenta de la alerta preliminar sirve de piso
