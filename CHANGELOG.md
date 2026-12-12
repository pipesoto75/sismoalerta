# Historial de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones según [SemVer](https://semver.org/lang/es/).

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
