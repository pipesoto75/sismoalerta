# Historial de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones según [SemVer](https://semver.org/lang/es/).

## Sin publicar

- **Magnitud mínima para avisar (M 4,0).** El detector en vivo hacía sonar la alerta y enviaba notificaciones con
  cualquier detección de 5 estaciones, aunque estimara M 1,8. Ahora las de menos de M 4,0 solo se registran. Si una
  versión posterior supera el mínimo, la alerta sale en ese momento.

## Versión 1.0.0 (21 de diciembre)

Reúne todo lo de abajo y, además:

- **Mapa del mundo completo**, que da la vuelta al deslizar, con los sismos de M 4,5+ de los últimos 7 días y su ficha.
- **Mapa táctil:** se mueve con un dedo, sin redibujar durante el gesto. Los símbolos conservan su tamaño al pellizcar.
- **Vuelo suave** al sismo elegido; al cerrarlo, el mapa se queda donde estaba.
- **Catálogo combinado SGC + USGS** sin eventos repetidos. Si una fuente falla, el nombre lo indica.
- **USGS mundial más rápido**, con sus resúmenes ya preparados en vez de una consulta a la medida.
- **Coordenadas del SGC** corregidas en los sismos lejanos, que salían con latitud y longitud invertidas.
- **La repetición del 10 de agosto** usa los registros hasta +235 s; antes se cortaba a los 90 s.
- **Filtros, selección y vista del mapa** se conservan al cambiar de pestaña.
- **Celular:** margen para deslizar en la página del 10 de agosto y pie de página visible sobre la barra de pestañas.
- **README** y documentación actualizados.

## Ganarle segundos al sismo (19 de diciembre)

Presupuesto de latencia completo y resultados en `docs/latencia.md`.

- **Ingesta:** reenvía el registro miniSEED tal cual, sin decodificarlo ni volver a codificarlo, y envía a Kinesis en
  lotes desde otro hilo. La lectura de SeedLink ya no espera a AWS, así que no se atrasa en un sismo fuerte. Cada
  minuto deja en el registro la latencia de cada estación.
- **Detector:** tras un hueco corto, la estación vuelve a vigilar en 5 s y no en 30 s. Los paquetes repetidos o
  desordenados ya no se procesan dos veces. EventBridge y DynamoDB no frenan el ciclo.
- **Difusión:** conexiones HTTPS reutilizadas (128), lista de teléfonos refrescada en segundo plano y conexiones cerradas
  descartadas. La Lambda de respaldo también reutiliza sus conexiones.
- **Monitor:** aviso de cobertura limitada, con cifras calculadas: cuántas estaciones públicas hay, cuántas son del SGC
  y si alguna está en el Eje Cafetero. Además muestra el retraso por tramos: hasta llegar a AWS y dentro de AWS.
- **Web:** la pantalla de alerta ya no usa librería de animación (paquete inicial: 263 KB → 207 KB comprimido).
  Cabeceras de seguridad (CSP, HSTS, anti-iframe, Permissions-Policy) y caché de un año para los archivos con hash.

## Sismogramas simulados y monitor en vivo tras desplegar (19 de diciembre)

- **Sismogramas sintéticos en las simulaciones.** Al simular un sismo, cada estación tiene su sismograma calculado
  para ese sismo (método estocástico: fuente de Brune según la magnitud, atenuación con la distancia, tiempos P y S
  IASP91 y amplitud de la misma ecuación de la alerta). La traza tiene ruido de fondo desde el primer segundo y avanza
  con la simulación; se ven la P, la S y la coda.
- **Repetición del 10 de agosto:** los registros reales se prolongan con su propio ruido de fondo, así todas las trazas
  están vivas desde el inicio; las estaciones sin registro de ese día muestran el sintético de ese sismo.
- **Monitor en «0 estaciones» después de desplegar:** cada despliegue devolvía la ingesta a 0. `desplegar.sh` ahora la
  vuelve a encender si el modo era «vivo» (`scripts/aplicar_vivo_desplegar.py` lo agrega).

## Versión 1.0.0-rc.2 (17 de diciembre)

- **Notificaciones push con la app cerrada.** Al activar las alertas (o desde Ajustes) el teléfono pide permiso de
  notificaciones. Cuando hay una alerta, una cancelación o un simulacro de la charla, llega una notificación con
  vibración aunque SismoAlerta esté cerrada (Web Push con VAPID). Backend: tabla `sismoalerta-suscripciones`,
  `POST /suscripcion` y la Lambda `Notificar`, que cifra cada aviso (RFC 8291, verificado con el vector del RFC) con una
  capa de `cryptography` para ARM64. Una notificación por sismo, no por cada versión de la alerta.
- **Avisos de sismos nuevos del SGC.** Un vigía (Lambda cada minuto) revisa el catálogo y notifica cada sismo nuevo en
  Colombia y alrededores con lugar, magnitud, profundidad y hora; la distancia a la persona la calcula su teléfono
  (su ubicación no sale de él). Cada quien elige en Ajustes desde qué magnitud (M 3+, M 4+, M 5+ o ninguno). Tocar el
  aviso abre ese sismo en la pestaña «Sismos».
- **La sirena ya no aparece como música.** Se reproduce con Web Audio en vez de un reproductor, así el teléfono no
  muestra controles multimedia en la barra de notificaciones. Si la app pasa a segundo plano, sigue sonando.
- **Carga del auditorio:** las reconexiones y los reintentos esperan un tiempo al azar, para que 100 teléfonos no
  golpeen la API en el mismo segundo (las cuentas nuevas de AWS tienen 10 ejecuciones simultáneas de Lambda).
- **Interacciones:** fundido cruzado entre páginas y pestañas, la magnitud y el lugar de un sismo «viajan» de la lista
  a la ficha (elemento compartido), las estaciones cercanas al mouse crecen en el mapa (lupa) y, al pasar por una fila,
  las demás se desenfocan. Todo respeta «reducir movimiento».

- **Sismograma en vivo por estación.** En el monitor, «Ver sismograma» muestra los últimos 5 minutos de la señal real
  de la estación (EarthScope, servicio FDSN), actualizados cada 20 s, con filtros y espectrograma. Durante la repetición
  del 10 de agosto se ve el registro de ese día. Las estaciones del SGC sin señal pública muestran un aviso y, si existe,
  su registro del 10 de agosto. Lector de miniSEED propio (Steim 1 y 2) probado contra ObsPy. Nueva ruta `GET /onda`
  como respaldo cuando el navegador no puede pedir los datos directamente.
- **Sonido sin «rearmar».** Quien activó las alertas no tiene que volver a hacerlo: se intenta dejar el sonido listo al
  abrir la página y, si el navegador no lo permite, el primer toque lo arma en silencio. Si llega una alerta antes, la
  pantalla de alerta ofrece «Toque para oír la alarma» y la sirena suena en ese momento.
- **Simulador:** al volver a la pestaña con una simulación en curso, se retoma en el mismo segundo con su botón
  «Detener». La repetición del 10 de agosto también se puede detener desde ahí.
- **Sismos:** la lista vuelve arriba al cambiar un filtro; con el USGS y sin «Solo Colombia» se consultan los sismos de
  todo el mundo; el navegador ya no intenta leer el SGC directamente (lo hace la API).
- **Diseño:** sin animaciones de entrada, contadores animados, tarjetas con brillo, numeración decorativa ni íconos de
  relleno; títulos descriptivos; textos pequeños con más contraste; la pista «dos dedos» va abajo y se oculta sola.
- **Publicación:** títulos por página, imagen para compartir (Open Graph), `robots.txt`, `sitemap.xml`, enlace canónico;
  privacidad actualizada (versión 4).

## Aviso a pantalla completa de la repetición (17 de diciembre)

- Cuando el panel inicia la repetición del 10 de agosto, cada teléfono muestra un aviso a pantalla completa
  («Repetición en curso del 10 de agosto») con cuenta regresiva, sonido de notificación y vibración, y un botón que
  lleva al monitor y deja armado el sonido de la alerta. En el celular, la ficha de estación queda sobre la hoja.

## Detener simulacros desde el panel y prioridad del panel (16 de diciembre, noche)

- Botón «Detener simulación en todos» en el panel: corta en todos los teléfonos el simulacro o la repetición del
  10 de agosto en curso, y también las simulaciones locales de cada persona (alertas, ondas, intensidades y sirena).
- Un simulacro del panel tiene prioridad: mientras dura, nadie puede iniciar ni detener simulaciones en su teléfono
  (solo silenciar la sirena). Si llega uno nuevo del panel, reemplaza lo que cada persona estuviera simulando.

## Dominio sismoalerta.co y respaldo EMSC (16 de diciembre, noche)

- La app queda en https://sismoalerta.co (y www), con el DNS en Route 53 y el certificado administrado por Amplify.
- El SGC no envía cabeceras CORS, así que el navegador tampoco puede leer sus feeds desde otra página. El catálogo cae
  ahora al EMSC (seismicportal.eu, que recibe sismos del SGC y lista sismos más pequeños) antes que al USGS.

## Catálogo del SGC leído desde el navegador (16 de diciembre, noche)

- Desde AWS el SGC responde 403 a sus feeds (bloquea servidores en la nube) y 404 al FDSN de eventos. Ahora la pestaña «Sismos» pide las feeds directamente desde el navegador de cada persona (como la página del SGC); si no puede, usa la API propia (que cae al USGS).
- `src/lib/catalogoSgc.ts` con su prueba; política de privacidad versión 3 (el navegador contacta al SGC; no se envía la ubicación).
- Primera prueba en vivo: 43 estaciones públicas en la región (39 por EarthScope, que son las que lee la ingesta).

## Catálogo con las feeds del SGC y más estaciones en vivo (16 de diciembre, noche)

- La Lambda `sismos` usa primero las feeds GeoJSON públicas del SGC (`archive.sgc.gov.co/feed/v1.0.1/summary/five_days_all.json` y `thirty_days_important.json`), las mismas de su página de sismos. Ojo: el SGC escribe las coordenadas como [lat, lon, prof]; se detecta el orden por los rangos. Después prueba el FDSN del SGC y, al final, el USGS.
- La ficha del sismo muestra municipios cercanos, si está revisado o es automático, reportes de «lo sentí», PGA máximo y el mecanismo focal (pelota de playa) cuando el SGC lo publica. Periodos: 24 h, 5 días (todos) y 30 días (destacados).
- `probar_vivo.py` busca por defecto en una región más amplia (lat −8…16, lon −86…−58): Panamá, Costa Rica, Venezuela, Ecuador, norte del Perú y el Caribe sur. `publicar_web.sh` agrega al mapa las estaciones en vivo que no estaban el 10 de agosto, y la ficha de cada estación dice a qué red pertenece.

## Monitor en vivo con estaciones públicas (16 de diciembre, noche)

- `scripts/probar_vivo.py` encontró 18 estaciones públicas en vivo en EarthScope: 6 del SGC (HEL, LCBC, PRV, RUS, SMAR, URI), 9 de Ecuador, 2 de la red mundial (IU.OTAV, IU.SDV) y Aruba. Ahora también descarga la sensibilidad real de cada canal.
- Servicio nuevo `ingesta` en Fargate (0,25 vCPU, empieza apagado) que lee esas estaciones por SeedLink y las manda al mismo Kinesis del detector. `desplegar.sh` lo crea solo si existe `datos/vivo/estaciones_vivo.csv` y agrega a la tabla del detector las estaciones que no estaban el 10 de agosto.
- `scripts/vivo.sh encender|apagar|estado`: enciende ingesta y detector y pone el modo «vivo» en SSM (`/sismoalerta/modo`). El detector lo lee cada 30 s; en modo vivo la alerta de una sola estación queda apagada (red demasiado rala) y el latido informa el modo.
- App: en vivo, las estaciones que transmiten se ven llenas y las demás huecas; el estado dice «En vivo». Convenciones actualizadas.
- Catálogo: casilla «Solo Colombia» (activa por defecto) y la Lambda informa por qué no respondió el SGC («aviso»).

## Catálogo de sismos del SGC (16 de diciembre, noche)

- Pestaña nueva **Sismos**: los sismos recientes de Colombia (24 h, 7 o 30 días; M2+ a M5+) en un mapa (círculo por magnitud, color por profundidad) y en una lista. Al tocar uno: lugar, hora, profundidad, magnitud, distancia a usted y «Simular este sismo y su alerta», que abre el simulador con ese epicentro.
- Backend: Lambda `sismos` en `GET /sismos` (pública). Consulta el servicio FDSN de eventos del SGC; si no responde, usa el catálogo del USGS y lo dice. Guarda la respuesta 60 s. Límite de 50 consultas/s para el público y 5/s para las rutas del panel.
- Celular: la barra de abajo queda Monitor · Sismos · Simular · 10 ago · Más (Qué hacer, Cómo funciona, Ajustes, Privacidad).
- `probar_vivo.py`: si un servidor no responde a la consulta de la lista (EarthScope), escucha directamente las estaciones del recuadro y anota cuáles transmiten.

## Celular, alertas recordadas y simulador con alerta (16 de diciembre, noche)

- Cada evento nuevo (simulación, simulacro del panel o repetición del 10 de agosto) empieza limpio: se borran las alertas simuladas anteriores, las intensidades, la sirena y la gráfica de PGA. Ya no queda el «llegó» del sismo anterior en el mapa. Las alertas reales nunca se borran.
- «Activar alertas» se recuerda en el teléfono: al volver, el primer toque en cualquier parte rearma el sonido (el navegador exige un toque por visita). Se puede desactivar en Ajustes.
- Celular: el monitor y el simulador usan el mapa a pantalla completa y una hoja que se arrastra desde abajo (tres alturas), como en las apps de mapas.
- Simulador: «Simular el sismo con alerta» anima las ondas y, en el mismo reloj, hace sonar la alerta en el teléfono en el segundo en que el detector la emitiría. El mapa se acerca al epicentro.
- Sin sacudida de pantalla cuando llega la onda S.
- Ícono de la pestaña nuevo (archivos renombrados a marca*.svg/png para que los navegadores no usen el viejo en caché).
- `scripts/probar_vivo.py`: lista las estaciones de Colombia y alrededores que transmiten en vivo y en abierto (EarthScope, GEOFON, GeoShake) y mide su retraso.

## Simulador personalizado, celular y barrido de errores (16 de diciembre, tarde)

- Simulador con dos modos: **Sismos históricos** y **Crear un sismo**. El epicentro se pone buscando un municipio (sin importar tildes), escribiendo latitud y longitud (acepta coma decimal y longitud sin signo), «bajo mi ubicación» o tocando el mapa. Magnitud y profundidad con deslizador y atajos.
- «¿Qué pasaría en…?»: intensidad, PGA y segundos de aviso para su ubicación, un municipio o un punto del mapa (solo en la pantalla, no se envía).
- Celular: un dedo desplaza la página y dos dedos mueven el mapa (ya no queda atrapado en él); el mapa del simulador queda fijo arriba y los botones Reproducir / Probar alerta fijos abajo; las convenciones empiezan cerradas en pantallas pequeñas.
- Errores corregidos: la cabecera y los elementos fijos dejaban de quedarse arriba al desplazar (`overflow-x-hidden` → `overflow-x-clip`); el monitor volvía a acercarse al epicentro en cada actualización de la alerta (ahora una vez por evento); Escape cierra el sismograma; la cabecera de /charla se desbordaba en el celular.
- Privacidad: la ubicación que sale del teléfono va en una rejilla de ~5 km (antes ~1 km) y el servidor la vuelve a redondear aunque llegue más precisa. Límites de tráfico en el WebSocket (100 mensajes/s) y en la API del panel (5/s).
- Las páginas se cargan por partes: el monitor arranca más rápido en el celular.

## Visor de sismogramas (16 de diciembre, tarde)

- Toque cualquier estación en el mapa («Ver sismograma») o en la lista del monitor: se abre su registro real del 10 de agosto, componente vertical, de −120 a +180 s, dibujado con **uPlot** (zoom arrastrando, doble clic para ver todo).
- Marcas de la onda P detectada, P y S teóricas (IASP91) y el instante actual; filtros sin filtro / > 1 Hz / 1–10 Hz; **espectrograma** alineado (STFT, 0–20 Hz).
- Durante la repetición del 10 de agosto la traza crece en tiempo real y la vista la sigue, como en GlobalQuake.
- La página del 10 de agosto usa el mismo visor en lugar de las envolventes anteriores.
- Datos: `scripts/sismogramas_app.py` → `app/public/sismogramas/` (137 binarios Int16 de ~30 KB y un índice); se descargan solo al abrir cada estación.
- `publicar_web.sh` actualiza las reglas de Amplify para servir `.mp3` y `.bin` (antes la sirena MP3 se habría reescrito a index.html).

## Repetición del 10 de agosto en vivo (16 de diciembre, tarde)

- Panel de admin: botón **«Repetir el 10 de agosto en todos»** (empezar 20–120 s antes). Todos los teléfonos y el monitor saltan a la mañana del 10 de agosto: el reloj marca la hora de entonces y las 137 estaciones muestran lo que registraron de verdad (intensidad y PGA cada 0,5 s, desde 65 s antes del sismo).
- La alerta sale cuando la emitió el detector con esos datos (preliminar a los 16 s), con sonido, cuenta regresiva y panel de PGA.
- Nuevo `app/src/data/repeticion.json` (lo genera `scripts/datos_app.py`), que se carga solo cuando hace falta. En el monitor, «Repetir el 10 de agosto aquí» lo hace solo en ese dispositivo.
- `POST /admin/simulacro` acepta `{"repeticion": "10ago", "antes": s}`; prueba nueva en `tests/test_lambdas.py`.

## Rediseño visual y monitor tipo JQuake (16 de diciembre, mediodía)

- Estilo nuevo, plano y sobrio: IBM Plex Sans/Mono, paleta grafito, sin degradados ni vidrio. Logo: pin rojo sólido con sismograma.
- Estaciones dibujadas como triángulos, coloreados por intensidad (Mercalli). Panel de **Convenciones** con todos los símbolos y la escala I–X.
- Epicentro marcado con una **X** (roja: estimado; blanca punteada: referencia USGS). El monitor se acerca solo al epicentro cuando empieza un sismo.
- Rótulos de **PGA** (gal) junto a las estaciones más fuertes, sin solaparse; ficha de estación al tocarla (intensidad, PGA en gal y % g, distancia).
- Panel **Aceleración del suelo**: PGA máximo (y estación), PGA promedio de la red, estaciones sobre 10 gal y gráfica logarítmica de los últimos 2 minutos.
- Mapa con retícula y coordenadas, barra de escala, norte y lectura de coordenadas del cursor.
- Pictogramas de Agáchese / Cúbrase / Sujétese redibujados como figuras humanas (estilo ISO 7010).

## [Sin publicar]

### Rediseño de la app (16 de diciembre, tarde)
- **Interfaz nueva tipo monitor sísmico** (estilo GlobalQuake / JQuake): mapa de Colombia a pantalla completa, con zoom
  y arrastre, donde cada estación brilla según la intensidad que registra (escala de Mercalli I–X, Worden et al. 2012).
  Panel lateral con estado de la red, su lugar y su cuenta regresiva, y las estaciones más intensas.
- **Logo nuevo**: un pin de ubicación con un sismograma (calma, onda P, onda S, coda) dentro.
- **Sirena de la alerta sísmica de México** (MP3) al llegar una alerta, con botón para silenciarla; la sintetizada queda
  como respaldo.
- **Ubicación sin preguntas propias**: se pide al abrir la página y el navegador muestra su permiso. Un aviso explica
  para qué se usa y la política de privacidad lo detalla.
- **Simulador de sismos** (`/simulador`): toque el mapa para el epicentro, elija magnitud y profundidad (o un sismo
  histórico); muestra intensidad y PGA esperados en cada estación y ciudad (Youngs et al. 1997), tiempos de las ondas,
  la alerta que enviaría el sistema y el aviso en cada lugar, y lo reproduce en el mapa o como alerta en el teléfono.
- **Simulacros desde el panel** (`/admin` → «Simular un sismo»): el presentador envía un sismo simulado a todos los
  teléfonos; cada uno lo reproduce sincronizado con el reloj del servidor (estaciones, ondas, alerta y sirena).
- **10 de agosto** con las intensidades reales que registró cada estación cada medio segundo.
- Detector: calcula PGA y PGV por estación y difunde la intensidad (`tipo: "estaciones"`) cada segundo durante un
  sismo y cada 5 s en calma. Lambda `admin`: ruta `POST /admin/simulacro` con validación de cada campo.
- Docker: `app/` y `scripts/` fuera del contexto de la imagen (subía 163 MB).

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
