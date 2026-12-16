# Optimización del tiempo de aviso

El aviso en una ciudad es el tiempo entre la alerta y la llegada de la onda S. Cada segundo que se recorta en cualquier
etapa es un segundo más de aviso en **todas** las ciudades. Esta página resume qué se hizo, en qué se basa y cuánto se gana.

## Dónde se pierde el tiempo

| Etapa | Antes | Ahora | Cómo |
|---|--:|--:|---|
| Esperar estaciones para alertar | 5 estaciones | 5 estaciones | Alertar con 4 se probó y empeoró con datos reales |
| Empaquetado en la estación | 3,4 s | 3,4 s (configurable) | Depende de la red; ver escenarios |
| Kinesis → detector | 0,2 s | 0,2 s | Lectura cada 200 ms; *enhanced fan-out* bajaría a ~70 ms |
| Detector → navegador | EventBridge + Lambda (0,3–0,6 s, más arranque en frío) | **Directo** (~0,1 s) | Ruta rápida |
| Reloj del celular | Sin corregir | **Corregido** | Latidos con la hora del servidor |

## 1. Localización evolutiva: probada y descartada (por ahora)

Con solo 4 detecciones, el problema de localizar tiene 4 incógnitas (latitud, longitud, profundidad y hora de origen), así
que siempre existe un punto que "explica" cualquier combinación de 4 detecciones, incluso de ruido. Por eso se exigen 5.

Se probó la técnica del sistema japonés y de Satriano, Lomax y Zollo (2008): usar también las estaciones que todavía no han
detectado, para alertar con 4 como EPIC. En la red sintética funcionó (alertas hasta 2 s antes, 0 falsas alarmas). **Con los
datos reales del 10 de agosto empeoró:** varias estaciones cercanas, sobre todo acelerógrafos, no detectaron la onda P débil
de un sismo a 116 km de profundidad. Para "respetar" ese silencio, el sistema primero deformó la ubicación (15 km de
profundidad) y, usado solo como veto, retrasó la alerta 4 s (21,7 → 25,7 s).

**Conclusión:** la técnica exige saber qué estaciones pueden detectar una P débil (sensibilidad y ruido de cada una). Queda
como trabajo futuro con umbrales por estación. La lección: **validar siempre con datos reales**; la simulación no tenía
estaciones poco sensibles.

## Cuenta regresiva

Se muestra con un margen de 1 s + 2 × RMS. Con menos de 8 estaciones, la profundidad y la hora de origen se compensan entre
sí y quedan mal resueltas, así que se usa la profundidad más desfavorable entre las que explican las detecciones casi igual
de bien. Con la red sintética densa, la cuenta mostrada quedó entre 0,6 y 4,8 s por debajo del aviso real: nunca prometió de
más.

## Alerta preliminar de una estación

El techo físico para Pereira con el sismo del 10 de agosto es de **14,8 s**: la onda P tardó 13,9 s en llegar a la estación
más cercana (CM.PAL, sobre el epicentro, porque el sismo fue a 116 km de profundidad) y la onda S llegó a Pereira a los 28,7 s.
Esperar 5 estaciones cuesta varios segundos de ese margen.

La alerta preliminar sigue la idea *onsite* de Kanamori (2005) y Böse et al. (2009): si una estación registra una onda P de
amplitud grande y de baja frecuencia (Pd ≥ 0,02 cm tras 1 s de datos, STA/LTA ≥ 10 y un periodo característico τc entre
0,3 y 7 s), se emite una **alerta preliminar**
sin esperar a la red. El ruido cultural (vehículos, golpes) es de alta frecuencia y casi no produce desplazamiento, así que
no alcanza ese Pd; los picos eléctricos tienen un τc muy corto y los escalones del instrumento uno muy largo. Con el sismo
del 10 de agosto, CM.PAL registró 0,037 cm al primer segundo y τc de 5,7 s (los sismos grandes tienen periodos largos); el ruido y las estaciones lejanas, como mucho 0,0008 cm. Como la ubicación y la profundidad aún son desconocidas, se supone el epicentro bajo la estación y la
cuenta regresiva usa la profundidad que da la llegada más temprana de la onda S, con 2 s de margen.

Si la red (≥ 5 estaciones) confirma un sismo a menos de 150 km en los 8 s siguientes, la alerta se actualiza con la misma
identidad; si no, se cancela.

## 2. Ruta rápida al navegador

El detector envía la alerta directo a las conexiones WebSocket (`post_to_connection` en paralelo, con la lista de conexiones
en caché de 5 s). EventBridge sigue recibiendo cada alerta para el catálogo y los demás canales, y su Lambda de difusión
queda como respaldo. El navegador recibe la alerta por las dos rutas y descarta la repetida (`id` + `version`).

## 3. Reloj sincronizado

Cada 5 s el detector envía un **latido** con la hora del servidor, el número de estaciones activas y la latencia mediana de
los datos. El navegador calcula la diferencia con su propio reloj, así la cuenta regresiva no depende de que el celular tenga
la hora exacta.

## 4. Robustez

- Un error puntual (red, iterador de Kinesis vencido) no tumba el detector: reintenta y, tras 3 errores seguidos, reinicia la
  lectura; tras 20, termina y ECS lanza una tarea nueva. El despliegue tiene *circuit breaker* con reversión automática.
- Solo cuentan como activas las estaciones con datos en los últimos 15 s, así una estación caída no se toma como "silenciosa".
- Defensas contra falsas alarmas: vecinas silenciosas, coherencia de magnitudes, asignación de la onda S y cancelación
  (ver [algoritmos](algoritmos.md)).

## 5. Lo que más pesa: la latencia de las estaciones

`scripts/evaluar_latencia.py` corre la réplica real del 10 de agosto con tres escenarios de latencia total:

| Escenario | Latencia total |
|---|--:|
| Actual: registros miniSEED de 512 bytes | 4,7 s |
| Estaciones con paquetes de 1 s | 2,3 s |
| Óptimo: paquetes de 0,5 s y ruta rápida | 1,3 s |

```bash
python scripts/evaluar_latencia.py --datos datos/10ago
```

Que esto es alcanzable lo muestra la Red Sísmica del Sur de California, que redujo la latencia de telemetría de sus
estaciones de 2–6 s a 0,4 s ajustando los registradores (Stubailo et al., 2021). Es la recomendación más importante para una
red colombiana de alerta temprana.

## Lo que no se hizo (y por qué)

- **Enhanced fan-out en Kinesis** (~70 ms en vez de ~200 ms): solo vale la pena con varios consumidores; agrega costo fijo.
- **Alerta con una sola estación (on-site, τc–Pd):** útil cerca del epicentro, pero con más falsas alarmas; para Pereira, a
  ~60 km del epicentro, la alerta de red llega antes que la onda S.
- **Notificaciones push para el público:** no garantizan latencia; ver [arquitectura](arquitectura.md).

## Referencias

- Satriano, C., Lomax, A., y Zollo, A. (2008). Real-time evolutionary earthquake location for seismic early warning.
  *Bulletin of the Seismological Society of America*, 98(3), 1482–1494. doi:10.1785/0120060159
- Horiuchi, S., Negishi, H., Abe, K., Kamimura, A., y Fujinawa, Y. (2005). An automatic processing system for broadcasting
  earthquake alarms. *Bulletin of the Seismological Society of America*, 95(2), 708–718.
- Chung, A. I., Henson, I., y Allen, R. M. (2019). Optimizing earthquake early warning performance: ElarmS-3.
  *Seismological Research Letters*, 90(2A), 727–743.
- Kuyuk, H. S., et al. (2014). Designing a network-based earthquake early warning algorithm for California: ElarmS-2.
  *Bulletin of the Seismological Society of America*, 104(1), 162–173.
- Stubailo, I., Alvarez, M., Biasi, G., Bhadha, R., y Hauksson, E. (2021). Latency of waveform data delivery from the
  Southern California Seismic Network during the 2019 Ridgecrest earthquake sequence and its effect on ShakeAlert.
  *Seismological Research Letters*, 92(1), 170–186. doi:10.1785/0220200211
- McBride, S. K., et al. (2023). Latency and geofence testing of wireless emergency alerts intended for the ShakeAlert
  earthquake early warning system. *Safety Science*.
