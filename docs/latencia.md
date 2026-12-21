# ¿Dónde se pierden los segundos? Presupuesto de latencia de SismoAlerta

Revisión del 19 de diciembre de 2026. Cada segundo que tarda el dato es un segundo menos de aviso.

## El camino del dato

| Tramo | Qué pasa | Tiempo típico | ¿Se puede bajar desde AWS? |
|---|---|---|---|
| 1. Estación → servidor público | El registrador llena un registro miniSEED de 512 bytes antes de enviarlo. Con señal tranquila, la compresión mete muchas muestras en cada registro y tarda más en llenarse. | 2–30 s | **No.** Depende del registrador y de la ruta SGC → EarthScope. |
| 2. EarthScope → ingesta (SeedLink) | El registro viaja por TCP hasta Fargate. | < 0,5 s | Poco. |
| 3. Ingesta → Kinesis | `PutRecords` en lotes, sin recodificar. | 20–50 ms | Ya optimizado. |
| 4. Kinesis → detector | Sondeo cada 200 ms (límite de 5 lecturas por segundo por shard). | ~0,2 s | Con *enhanced fan-out* bajaría a ~70 ms, pero cuesta unos 11 USD al mes más. |
| 5. Detección y asociación | Filtro, STA/LTA, Pd, τc y localización en malla. | < 0,25 s por ciclo | Ya acotado (presupuesto de 0,25 s). |
| 6. Detector → teléfonos | Ruta directa por WebSocket (sin EventBridge ni Lambda). | 0,1–0,5 s según cuántos teléfonos | Ya optimizado. |

El monitor ahora muestra el retraso **por tramos**: «hasta llegar a AWS» (tramos 1–2) y «dentro de AWS» (tramos 3–4). En vivo casi todo el retraso está antes de AWS.

## Lo que cuesta cada segundo: réplica del 10 de agosto (M 7,4)

Se usó la red completa del SGC de ese día (137 estaciones reales). La tabla da los segundos de aviso antes de la onda S
(`scripts/evaluar_latencia.py`). Un valor negativo significa que la alerta llega después que la onda S.

| Retraso de los datos | Primera alerta | Pereira | Armenia | Manizales | Medellín | Cali | Bogotá |
|---|---|---|---|---|---|---|---|
| 1,3 s (paquetes de 0,5 s y ruta rápida) | 15,3 s | **13,4** | 14,8 | 16,6 | 32,1 | 29,8 | 46,8 |
| 2,3 s (paquetes de 1 s) | 16,3 s | **12,4** | 13,8 | 15,6 | 31,1 | 28,8 | 45,8 |
| 4,7 s (registros de 512 B por acceso directo) | 18,7 s | **10,0** | 11,4 | 13,2 | 28,7 | 26,4 | 43,4 |
| 14,7 s (estaciones públicas lentas) | 28,7 s | **0** | 1,4 | 3,2 | 18,7 | 16,4 | 33,4 |
| 30,7 s (caso extremo) | 44,7 s | **−16** | −14,6 | −12,8 | 2,7 | 0,4 | 17,4 |

En ningún escenario hubo falsas alarmas.

**Medición en vivo (19 de diciembre de 2026):** el retraso de la fuente de las estaciones públicas tuvo una mediana de
**6,6 s**; las más rápidas, 1,3–1,5 s, y las más lentas, 16–20 s.

Cada segundo de retraso es casi exactamente un segundo menos de aviso. Con 14,7 s de retraso, Pereira se queda sin aviso
aun con la red completa. Además, hoy solo unas pocas estaciones del SGC son públicas y ninguna está en el Eje
Cafetero. Por eso el acceso directo a la red del SGC, que se pidió por derecho de petición, es lo que más segundos gana.
Ninguna optimización en la nube lo reemplaza.

## Cambios del 19 de diciembre

1. **Ingesta sin recodificar y en lotes asíncronos.**
   - Antes, cada registro se decodificaba y se volvía a codificar con ObsPy (0,44 ms de CPU por registro). Ahora se reenvía tal cual (0,003 ms).
   - Antes, el hilo que lee SeedLink esperaba cada `PutRecord` (~20–40 ms de red). En un sismo fuerte la señal se comprime peor, los registros se llenan varias veces más rápido y la ingesta se habría atrasado justo cuando más importa. Ahora un hilo aparte envía con `PutRecords` en lotes y la lectura nunca espera.
2. **Huecos cortos.**
   - Antes, un hueco de más de 1 s en la señal dejaba la estación ciega 30 s, mientras se estabilizaba el LTA.
   - Ahora, si el hueco dura menos de 60 s, se conserva el nivel de ruido y la estación vuelve a vigilar en 5 s.
   - En las pruebas, una estación con un hueco de 3 s quince segundos antes de la onda P la detecta a tiempo. Con el reinicio en frío se perdía. Los huecos en ruido no provocan disparos.
3. **Paquetes repetidos o desordenados.**
   - `PutRecords` no garantiza el orden cuando reintenta un envío.
   - El detector ahora ordena cada lote por estación y tiempo, y descarta muestras repetidas o solapadas. Antes, un registro repetido se procesaba como si fuera señal nueva.
4. **La alerta no espera al catálogo.** EventBridge y DynamoDB se escriben en un hilo aparte, en orden. El ciclo sigue leyendo Kinesis y la siguiente versión de la alerta no queda detrás de esas llamadas.
5. **Difusión.**
   - Se reutilizan hasta 128 conexiones HTTPS; el valor por defecto de botocore guarda 10. Medido en local con TLS, 300 teléfonos pasan de 0,54 s a 0,44 s.
   - La lista de conexiones se refresca en segundo plano, así la alerta nunca espera un scan de DynamoDB.
   - Las conexiones cerradas se descartan.
6. **Medición por tramos.**
   - El latido lleva la mediana de la latencia de la fuente y de la nube, calculada con la hora de llegada a Kinesis.
   - La ingesta registra cada minuto la latencia de cada estación (`LATENCIA_FUENTE` en CloudWatch Logs).
7. **Web.**
   - La pantalla de alerta ya no depende de una librería de animación: el paquete inicial pasa de 263 KB a 207 KB comprimido.
   - Se agregaron cabeceras de seguridad (CSP, HSTS, `frame-ancestors`) y caché de un año para los archivos con hash.

## Referencias

- Stubailo, I., et al. (2021). Latency of waveform data delivery from the Southern California Seismic Network during the 2019 Ridgecrest earthquake sequence and its effect on ShakeAlert. *Seismological Research Letters*. https://doi.org/10.1785/0220200211
- Stubailo, I., et al. (2016). Data delivery latency improvements… Southern California Seismic Network Earthquake Early Warning System, AGU Fall Meeting S23A-2761: la latencia bajó de 2–6 s a 0,4 s ajustando los registradores.
- EarthScope DMC, *Latency Measurements*: https://ds.iris.edu/ds/nodes/dmc/data/latency/
- Laporte, M., et al. (2024). Seismic Data Compression and Telemetry Bandwidth Considerations for Earthquake Early Warning, EGU24-12248.
- Kanamori, H. (2005). Real-time seismology and earthquake damage mitigation. *Annual Review of Earth and Planetary Sciences*, 33: base de Pd y τc.
- Amazon Kinesis Data Streams, *enhanced fan-out* y retraso de propagación: https://docs.aws.amazon.com/streams/latest/dev/enhanced-consumers.html
- Amazon Kinesis Data Streams, `PutRecords` (no garantiza el orden): https://docs.aws.amazon.com/kinesis/latest/APIReference/API_PutRecords.html
