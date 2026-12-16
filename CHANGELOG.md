# Historial de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones según [SemVer](https://semver.org/lang/es/).

## [Sin publicar]

### Agregado
- **App web** (`app/`): React + Tailwind con identidad propia (logo, paleta de 5 colores). Alerta en vivo a pantalla
  completa con cuenta regresiva que nunca sube, sirena, vibración y voz; mapa de las 137 estaciones con frentes de onda;
  reconstrucción animada del 10 de agosto con sismogramas reales; arquitectura, protocolo de qué hacer, ajustes y modo
  charla con QR. 15 pruebas de la lógica (Vitest).
- **Ubicación del usuario**: con permiso, la cuenta regresiva se calcula para su punto exacto, con la corrección
  más prudente de las dos ciudades más cercanas, 2 % del viaje de la S y 1 s por cada 100 km. Probado con 6 puntos
  (Pereira, Santa Rosa, Cartago, Ibagué, Pasto, Barranquilla) y todas las versiones: nunca promete de más.
- **Panel de la charla** (`/admin`): teléfonos conectados, sonido, lugar, alerta recibida, retraso, cuenta y mapa de
  quienes compartieron su punto aproximado (±1 km, opcional). Botón de alerta de prueba a todos. Protegido con clave.
- Backend: ruta WebSocket `reporte` (Lambda `reportar`, valida y recorta cada campo) y HTTP API `/admin/estado` y
  `/admin/prueba` (Lambda `admin`, clave en cabecera, comparación en tiempo constante). Los reportes cada 60 s
  mantienen viva la conexión (API Gateway la corta a los 10 min de inactividad).
- Política de privacidad (`/privacidad`), pictogramas propios de agáchese, cúbrase y sujétese, héroe con el
  sismograma real de CM.PAL y hoja de activación paso a paso.
- `scripts/datos_app.py` (datos de la app desde los datos reales) y `scripts/publicar_web.sh` (Amplify Hosting).
- CI: compila y prueba la app.

### Corregido
- App: pantalla en negro en modo desarrollo (un efecto devolvía la promesa de `window.scrollTo`).
- Réplica en la nube: ya no manda de golpe la señal anterior a la ventana de espera (causaba latencias de 50 s y un falso evento).
- Réplica: los PutRecords se envían en paralelo (16 hilos) y se reintentan los registros rechazados. Antes cada
  llamada esperaba la respuesta y, con una red lenta, la réplica se atrasaba ~1 s por segundo de señal.
- `.envrc` activa el entorno virtual; `requirements-dev.txt` incluye `botocore[crt]` para `aws login`.

- Nube: el asociador usaba el reloj de pared. Cuando el detector se atrasaba, las estaciones "debían" haber detectado
  ondas P cuyos datos aún no se procesaban: en la réplica del 16 de diciembre eso canceló el sismo real a los 42 s y
  descartó la alerta preliminar. Ahora razona con el tiempo de los datos (percentil 80 del fin de los paquetes) y la
  cuenta regresiva se calcula con el reloj real al publicar. `simulacion.py` hace lo mismo.
- Nube: ciclos de hasta 18 s durante la coda del M7. El asociador ahora limita los candidatos (15 detecciones más
  tempranas en 45 s), trata como coda las redetecciones hasta 240 s por estación (S + 180 s con sismo fuerte), tiene
  un presupuesto de 0,25 s por ciclo y usa distancias y tiempos de viaje escalares rápidos (caché y `math`).

- La alerta preliminar no llegaba en la nube: su profundidad desconocida (NaN) no es JSON válido; EventBridge la
  rechazaba, el navegador no la podía leer y el ciclo fallaba. Ahora se publica con `prof_km: null`, JSON estricto,
  y cada canal (navegadores, EventBridge, DynamoDB) falla por separado sin tumbar a los demás.
- Con el presupuesto por ciclo agotado, las semillas viejas acaparaban el tiempo y el sismo real se retrasaba
  (37–53 s en el escenario denso); ahora se evalúan primero las más recientes.

- Cuenta regresiva optimista: con pocas estaciones se usaba solo la mejor localización. En la nube, con 8 estaciones,
  prometió 13,2 s en Pereira cuando quedaban 9,6; con los datos reales, con 6 estaciones y 31 km de error, prometió
  4 s de más en Medellín. Ahora la cuenta usa la **región de confianza**: todos los hipocentros (±0,75°, 6
  profundidades) con RMS ≤ mejor + 0,2 s, cada uno con su propio origen, y la onda S más temprana. El margen es
  1 s + 2 % del viaje de la S. En las ciudades a menos de 80 km de la estación de la alerta preliminar, la cuenta de
  la preliminar sirve de piso (así la cuenta no cae de 8,4 s a 1,5 s al confirmar la red). Con los datos reales, al
  ritmo de la nube, con 3 órdenes de llegada y latencias de 1 y 3 s: ninguna versión prometió de más (margen
  mínimo 0,6 s, en Bogotá) y 0 falsas alarmas.
- Sismo fantasma durante la coda (5 estaciones, cancelado a los 12 s): las llegadas P que `_ampliar` no aceptó por
  residuo quedaban libres. Ahora cuentan como parte del sismo fuerte desde su P teórica − 3 s.

### Agregado
- `scripts/perfil_nube.py`: reproduce el ritmo de la nube (5 ciclos por segundo) con los datos reales y mide el ciclo
  más lento, las alertas, las falsas alarmas y si alguna versión de la cuenta regresiva prometió más tiempo del real.

### Cambiado
- Detector en Fargate con 1 vCPU / 2 GB.
- Registros `CARGA` (ocupación del detector cada 10 s) y `ALERTA` (cada alerta con su tiempo desde el origen).
- La réplica informa el atraso del envío cada 10 s.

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
