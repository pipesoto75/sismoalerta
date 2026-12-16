# Resultados

## Datos del sismo del 10 de agosto de 2026

| | |
|---|---|
| Evento | USGS `us6000tjl2` — M 7,4 |
| Hora de origen | 2026-08-10 12:34:28,8 UTC (07:34:28 hora de Colombia) |
| Hipocentro (USGS) | 4,860° N, 76,256° O, 116 km |
| Estaciones | 137 con registro válido: 124 del SGC (red CM) y 13 de EarthScope (EC, CU, PR, TC) |
| Estación más cercana | CM.PAL, a 6 km del epicentro |
| Ventana | 2 min antes a 4 min después del origen |

Los registros se convierten a velocidad, se pasan a 100 Hz y se procesan en paquetes de 1 s, como en producción. La
simulación agrega 3,8 s de empaquetado y transmisión (llenado del registro miniSEED de 512 bytes y envío) y 0,9 s de
procesamiento en la nube.

## Resultado

```
Sismos declarados: 1  (coinciden con el real: 1, falsas alarmas: 0)

  v  t desde origen     lat      lon  prof    M  est  error km  aviso Pereira
  1           21.7s    4.96   -76.28   100  5.2   12      11.0    7.1 s
  2           22.7s    4.96   -76.28   100  6.2   13      11.0    6.1 s
  3           23.7s    4.96   -76.33   100  6.2   15      13.6    5.5 s
  4           24.7s    4.91   -76.33   100  6.2   19       9.9    4.5 s
 ...
 86          144.7s    4.96   -76.33   100  6.5  114      13.6
```

| Ciudad | Segundos de aviso antes de la onda S |
|---|:-:|
| Pereira | 7,1 |
| Armenia | 9,1 |
| Manizales | 9,9 |
| Medellín | 23,6 |
| Cali | 24,9 |
| Bogotá | 40,7 |

![Aviso por ciudad según la latencia del sistema](img/fig_aviso_ciudades.png)

## Cómo se llegó aquí: lecciones aprendidas

Las pruebas con datos reales fallaron dos veces antes de este resultado. Las dos fallas mejoraron el sistema.

### Intento 1: una falsa alarma 105 s antes del sismo

Para convertir cada registro a velocidad, ObsPy aplica una rampa suave (*taper*) en los extremos. Al terminar la rampa
muchas estaciones "despertaron" al mismo tiempo y el sistema lo interpretó como un sismo. Además, el asociador seguía un
solo sismo a la vez, así que la falsa alarma bloqueó la detección del real.

**Corrección:** calentamiento de 30 s del detector, descarga con margen para recortar la rampa y asociador capaz de seguir
varios sismos.

### Intento 2: 17 falsas alarmas con 137 estaciones

Con muchas estaciones siempre hay alguna que dispara por ruido (vehículos, maquinaria, golpes), y con solo 4 detecciones
siempre existe un punto del mapa que las explica. Las falsas alarmas además se quedaban con detecciones del sismo real, que
salió partido y con 53 km de error.

**Corrección:** mínimo de 5 estaciones, verificación de vecinas silenciosas, coherencia de magnitudes, asignación de la
onda S al sismo que la produjo y cancelación de alertas. Antes de volver a los datos reales se construyó una red sintética
de unas 150 estaciones con ruido impulsivo frecuente: las falsas alarmas pasaron de 3–32 a **0** en tres escenarios, y esa
red quedó como prueba automática (`test_red_densa_con_ruido_impulsivo_sin_falsas_alarmas`).

### Intento 3: datos reales

0 falsas alarmas, primera alerta a los 21,7 s y 7,0 s de aviso real en Pereira.

### Intento 4: alerta preliminar de una estación

El diagnóstico (`scripts/diagnostico_detecciones.py`) mostró que CM.PAL, sobre el epicentro, detectó la onda P a los 13,1 s
con Pd de 0,037 cm y τc de 5,7 s, mientras el ruido y las estaciones lejanas no pasaban de 0,0008 cm. Con una alerta
preliminar de una sola estación (Pd ≥ 0,02 cm, STA/LTA ≥ 10 y τc entre 0,3 y 7 s, tras 1 s completo de señal):

| Escenario | Primera alerta | Aviso REAL en Pereira |
|---|--:|--:|
| Estaciones actuales (4,7 s de latencia) | 18,7 s | **10,0 s** (antes 7,0) |
| Paquetes de 1 s | 16,3 s | 12,4 s |
| Óptimo (1,3 s) | 15,3 s | 13,4 s |

0 falsas alarmas. La falla de instrumento de CM.CTUN3 (Pd 4,6 cm, τc 10 s) quedó descartada por el criterio τc.

## Validación sintética

| Prueba | Qué verifica |
|---|---|
| `test_localiza_y_estima_magnitud` | Sismo M 5,6 fuera de los nodos de la malla: error < 25 km y magnitud ± 0,6 |
| `test_sin_falsas_alarmas_con_ruido_y_golpes` | 5 minutos de ruido con golpes aislados: ninguna alerta |
| `test_estado_entre_paquetes_igual_a_procesar_todo_junto` | El detector con estado da el mismo resultado en paquetes que con la señal completa |
| `test_sin_falsa_alarma_por_rampa_inicial` | La rampa de la corrección de respuesta no genera alertas |
| `test_falsa_alarma_no_bloquea_el_sismo_real` | Un pulso coherente previo no impide detectar el sismo |
| `test_red_densa_con_ruido_impulsivo_sin_falsas_alarmas` | ~150 estaciones con ruido frecuente: 1 sismo real, 0 falsas |
| `test_servicio_publica_sismo` | El servicio lee Kinesis y publica en EventBridge y DynamoDB (AWS simulado con moto) |

## Reproducir

```bash
python scripts/descargar_10ago.py
python scripts/demo_local.py --datos datos/10ago
```

Los resultados pueden variar levemente si los proveedores agregan o corrigen registros.
