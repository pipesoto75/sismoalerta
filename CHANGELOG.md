# Historial de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones según [SemVer](https://semver.org/lang/es/).

## [0.5.0] — 2026-12-15

### Agregado
- Ruta rápida: el detector envía la alerta directo al WebSocket, con EventBridge y Lambda como respaldo.
- Latidos cada 5 s con la hora del servidor, estaciones activas y latencia de los datos.
- `scripts/evaluar_latencia.py`: aviso REAL por ciudad según la latencia de las estaciones.
- `demo_local.py` compara el aviso real con la cuenta regresiva mostrada.
- Alerta preliminar de una sola estación (onsite): Pd ≥ 0,02 cm tras 1 s, STA/LTA ≥ 10 y τc entre 0,3 y 7 s
  (Kanamori, 2005); la red la confirma o la cancela en 8 s. Umbrales ajustados con el diagnóstico del 10 de agosto.
- `scripts/diagnostico_detecciones.py`: Pd, STA/LTA y τc de las primeras estaciones que detectan.
- Con los datos reales del 10 de agosto, la alerta preliminar con CM.PAL subió el aviso real en Pereira de 7 a ~10–11 s.

### Corregido
- La alerta preliminar se decidía con el reloj (que incluye latencia) y podía salir con menos de 1 s de señal; ahora
  usa los segundos de señal realmente recibidos.
- `docs/optimizacion.md` con referencias.

### Cambiado
- El detector se recupera de errores puntuales sin reiniciarse.
- Cuenta regresiva con margen de seguridad (1 s + 2 × RMS; profundidad desfavorable con menos de 8 estaciones).

### Probado y descartado
- Localización evolutiva para alertar con 4 estaciones: mejoró en simulación, pero con los datos reales del 10 de agosto
  retrasó la alerta 4 s. Detalles en `docs/optimizacion.md`.

## [0.4.0] — 2026-12-15

### Agregado
- Infraestructura como código con AWS CDK (`infra/`): Kinesis, detector en ECS Fargate, DynamoDB, EventBridge y
  API Gateway WebSocket con Lambdas de conexión y difusión.
- `scripts/desplegar.sh`, `scripts/alerta_prueba.py` y `web/prueba.html`.
- Modo réplica con envío por lotes (`PutRecords`).

### Cambiado
- Región de la demo: us-east-2 (Ohio). Imagen de contenedor x86_64.

## [0.3.0] — 2026-12-11

### Agregado
- Defensas contra falsas alarmas: verificación de estaciones vecinas silenciosas, mínimo de 5 estaciones, coherencia de
  magnitudes, asignación de la onda S y coda al sismo que la produjo y cancelación de alertas.
- Asociador capaz de seguir varios sismos a la vez.
- Localización en dos pasos (malla gruesa y fina), unas 25 veces más rápida.
- Escenario de prueba con red densa (~150 estaciones) y ruido impulsivo.
- Documentación completa en `docs/`, integración continua, licencia y forma de citar.

### Corregido
- Falsa alarma causada por la rampa de la corrección de respuesta: calentamiento de 30 s y descarga con margen.
- 17 falsas alarmas con 137 estaciones reales; ahora 0.

### Validado
- Sismo del 10 de agosto de 2026 con 137 estaciones reales: primera alerta a los 21,7 s, 7,1 s de aviso en Pereira.

## [0.2.0] — 2026-12-11

### Agregado
- Descarga de registros reales de SGC, EarthScope y Raspberry Shake, con sismómetros y acelerógrafos convertidos a velocidad.
- Configuración de pytest.

## [0.1.0] — 2026-12-11

### Agregado
- Detector de onda P con estado (filtro, STA/LTA recursivo, Pd).
- Asociador con localización en malla IASP91 y magnitud por Pd.
- Servicio de detección para Fargate, ingesta SeedLink, modo réplica y demo local.
