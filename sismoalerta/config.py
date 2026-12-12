"""Parámetros del detector, del asociador y ciudades de la cuenta regresiva."""
FS_OBJETIVO = 100.0          # Hz
BANDA = (1.0, 10.0)          # filtro pasabanda para la detección (Hz)
STA_S, LTA_S = 0.5, 10.0     # ventanas del STA/LTA recursivo (s)
UMBRAL_ON, UMBRAL_OFF = 4.0, 1.5
CALENTAMIENTO_S = 30.0       # al arrancar (o tras un hueco) no se detecta hasta que el LTA se estabiliza
PD_VENTANA_S = 3.0           # ventana para medir Pd tras la onda P
BLOQUEO_S = 15.0             # tras una detección, la estación no vuelve a disparar durante este tiempo
MIN_ESTACIONES = 5           # con 4 detecciones siempre hay un punto que las "explica" (4 incógnitas)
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
