<div align="center">

# SismoAlerta

**Prototipo de alerta sísmica temprana en AWS, probado con los registros reales del sismo de magnitud 7,4 del 10 de agosto de 2026 en Colombia.**

### [sismoalerta.co](https://sismoalerta.co)

![Pruebas](https://github.com/pipesoto75/sismoalerta/actions/workflows/pruebas.yml/badge.svg)
![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![React](https://img.shields.io/badge/react-19-61dafb)
![AWS CDK](https://img.shields.io/badge/AWS-CDK-ff9900)
![Licencia](https://img.shields.io/badge/licencia-MIT-green)
![Estado](https://img.shields.io/badge/estado-prototipo%20acad%C3%A9mico-orange)

</div>

![Alerta con cuenta regresiva durante la repetición del 10 de agosto](docs/img/app_alerta.jpg)

> [!WARNING]
> **SismoAlerta no es un sistema oficial de alertas.** Es un proyecto académico y de divulgación: puede fallar, llegar
> tarde o dar falsas alarmas. No dependa de él para protegerse. La información oficial sobre sismos en Colombia es la del
> [Servicio Geológico Colombiano](https://www.sgc.gov.co) y la [UNGRD](https://portal.gestiondelriesgo.gov.co).

**Contenido:** [Por qué existe](#por-qué-existe) · [Resultados](#resultados) · [La app](#la-app) ·
[Cómo funciona](#cómo-funciona) · [Arquitectura](#arquitectura) · [Inicio rápido](#inicio-rápido) ·
[Despliegue](#despliegue-en-aws) · [Limitaciones](#limitaciones) · [Documentación](#documentación)

---

## Por qué existe

El 10 de agosto de 2026, a las 07:34:28, un sismo de magnitud 7,4 con epicentro en San José del Palmar (Chocó) sacudió el
occidente de Colombia. La onda S, la más destructiva, tardó casi **30 segundos** en llegar a Pereira. Una señal por
internet recorre esa distancia en una fracción de segundo.

SismoAlerta responde, con los datos reales de esa mañana, **cuántos segundos de aviso habría podido tener cada ciudad**, y
muestra cómo se construye ese sistema en la nube. Una alerta temprana no predice sismos: detecta uno que ya empezó y avisa
antes de que lleguen las ondas más fuertes.

## Resultados

### Réplica del 10 de agosto

Los registros de **137 estaciones reales** (124 del SGC y 13 de EarthScope) se reproducen segundo a segundo por el mismo
detector que corre en AWS. Es la repetición que muestra la app, con paquetes de 1 s y 1 s de latencia:

| | Resultado |
|---|---|
| Primera alerta (preliminar, 1 estación: CM.PAL) | **16,0 s** después del origen |
| Aviso en Pereira antes de la onda S | **12,7 s** |
| Falsas alarmas durante la réplica | **0** |
| Magnitud estimada al final | 6,5 (la real fue 7,4; ver [limitaciones](#limitaciones)) |

> Esto es lo que **habría pasado** si esos datos hubieran llegado en tiempo real. Ese día no llegaron: hoy la mayoría de
> las estaciones del SGC no son públicas en tiempo real.

### Cada segundo de retraso es un segundo menos de aviso

La misma réplica, cambiando solo el retraso total de los datos. Segundos de aviso antes de la onda S:

| Retraso | Primera alerta | Pereira | Armenia | Manizales | Cali | Medellín | Bogotá |
|---|--:|:-:|:-:|:-:|:-:|:-:|:-:|
| 1,3 s (paquetes de 0,5 s) | 15,3 s | **13,4** | 14,8 | 16,6 | 29,8 | 32,1 | 46,8 |
| 2,3 s (paquetes de 1 s) | 16,3 s | **12,4** | 13,8 | 15,6 | 28,8 | 31,1 | 45,8 |
| 4,7 s (acceso directo, equipos actuales) | 18,7 s | **10,0** | 11,4 | 13,2 | 26,4 | 28,7 | 43,4 |
| 14,7 s | 28,7 s | **0** | 1,4 | 3,2 | 16,4 | 18,7 | 33,4 |
| 30,7 s | 44,7 s | **−16** | −14,6 | −12,8 | 0,4 | 2,7 | 17,4 |

Se reproduce con `python scripts/evaluar_latencia.py`. La cuenta regresiva que ve el público es más corta que el aviso
real, a propósito: prefiere quedarse corta antes que prometer tiempo que no hay.

### Lo que pasa hoy con datos públicos

El 19 de diciembre de 2026 se midió el retraso de las estaciones públicas en vivo: **mediana de 6,6 s**, 1,3 s la más
rápida y entre 16 y 20 s las más lentas. Dentro de AWS el dato tarda décimas de segundo: casi todo el retraso ocurre
antes de llegar a la nube. Detalle por tramos en [docs/latencia.md](docs/latencia.md).

## La app

![Monitor durante la repetición del 10 de agosto](docs/img/app_monitor.jpg)

| Sección | Qué hace |
|---|---|
| **Monitor** | Estaciones en vivo, aceleración del suelo, latencia y cobertura. Sismos de M 4,5+ de todo el mundo en los últimos 7 días (USGS). Sismograma y espectrograma por estación |
| **Alerta** | Pantalla completa con cuenta regresiva para su ciudad o ubicación, sirena, vibración, voz y qué hacer |
| **Sismos** | Catálogo del SGC, del USGS o los dos combinados sin repetir eventos |
| **Simulador** | Cree un sismo o elija uno histórico y vea cómo se propagaría y cuándo llegaría la alerta |
| **10 de agosto** | Reconstrucción segundo a segundo con los registros reales |
| **Notificaciones** | Avisos con la app cerrada y de sismos nuevos del SGC según la magnitud que usted elija |
| **Panel** (`/admin`) | Lanza y detiene simulacros en todos los teléfonos conectados. Requiere clave |

**¿Qué es real y qué es simulado?** El modo en vivo usa señales reales de EarthScope, y la repetición del 10 de agosto usa
los registros reales de ese día. Solo los sismos creados en el simulador usan sismogramas calculados, y la app los marca
como simulados.

**Privacidad.** La ubicación solo se guarda si usted la comparte, redondeada a unos 5 km, y se borra a las 3 horas.

## Cómo funciona

1. **Oír la onda P.** Cada estación pasa por un filtro de 1 a 10 Hz y un STA/LTA recursivo (0,5 s y 10 s, umbral 4), que
   compara la energía reciente con el ruido habitual.
2. **Medirla.** Con los primeros segundos se calculan `Pd` (desplazamiento máximo) y `τc` (periodo característico), que
   permiten estimar la magnitud (Kanamori, 2005).
3. **Avisar con una sola estación, si es muy clara.** Una onda P muy fuerte y con forma de sismo grande produce una alerta
   **preliminar**. Si la red no la confirma en 8 segundos, se cancela.
4. **Confirmar con la red.** Se exigen al menos **5 estaciones**: con 4 siempre existe un punto que las explica, aunque sean
   ruido. El foco se busca en una malla sobre Colombia con tiempos de viaje IASP91.
5. **Descartar falsas alarmas.** Se revisa que las estaciones vecinas también hayan detectado, que las magnitudes sean
   coherentes y que la onda S no se confunda con otro sismo.
6. **Avisar.** Cada teléfono calcula su propia cuenta regresiva según dónde está.

En el modo en vivo la alerta preliminar está desactivada: con pocas estaciones públicas no habría cómo confirmarla. La
explicación completa está en [docs/algoritmos.md](docs/algoritmos.md).

## Arquitectura

```mermaid
flowchart LR
    EST["Estaciones públicas<br/>EarthScope · SeedLink"] --> ING["Ingesta<br/>ECS Fargate"]
    REP["Réplica del 10 de agosto<br/>registros reales"] -.-> KIN
    ING --> KIN["Kinesis<br/>Data Streams"]
    KIN --> DET["Detector<br/>ECS Fargate"]

    DET ==>|"ruta directa"| WS["API Gateway<br/>WebSocket"]
    WS ==> TEL(["Teléfonos y navegadores"])

    DET --> BUS["EventBridge"]
    DET --> DDB[("DynamoDB")]
    BUS --> DIF["Lambda<br/>difusión de respaldo"] --> WS
    BUS --> PUSH["Lambda<br/>Web Push"] --> TEL
    ADM["Panel /admin"] --> BUS

    SGC["Catálogo del SGC"] --> EC2["EC2<br/>cada 30 s"] --> CAT["Lambda<br/>catálogo"]
    CAT --> HTTP["API Gateway<br/>HTTP"] --> TEL
    WEB["Amplify Hosting<br/>+ Route 53"] --> TEL
```

| Capa | Servicio | Por qué |
|---|---|---|
| Ingesta | ECS Fargate (0,25 vCPU) | Cliente SeedLink de larga duración. Reenvía cada registro miniSEED sin recodificarlo |
| Flujo | Kinesis Data Streams (1 shard) | Conserva el orden por estación y permite repetir los datos |
| Detección | ECS Fargate (1 vCPU, 2 GB) | Guarda en memoria el estado de cada estación; una función que se apaga lo perdería |
| Alerta | API Gateway WebSocket | El detector envía directo a cada teléfono, sin pasar por EventBridge ni Lambda |
| Respaldo y canales | EventBridge + Lambda | La misma alerta por una segunda ruta, notificaciones push y simulacros. El teléfono descarta la copia repetida |
| Datos | DynamoDB (3 tablas) | Sismos, conexiones y suscripciones, bajo demanda y con borrado automático |
| Catálogo | EC2 + Lambda | Consulta el catálogo del SGC cada 30 s, con otras fuentes de respaldo |
| Web | Amplify Hosting + Route 53 | App instalable, con cabeceras de seguridad y caché |

Todo está definido con AWS CDK en [`infra/`](infra), **excepto** la instancia EC2 del catálogo, el dominio y la app de
Amplify. Si la EC2 no existe, el catálogo usa sus fuentes de respaldo.

**Costo aproximado:** unos **1,5 USD al día** con el monitor en vivo encendido (solo Fargate; no incluye Kinesis, la EC2
ni el tráfico). Detalle en [docs/costos.md](docs/costos.md).

## Inicio rápido

Requisitos: Python 3.10 o superior y Git. **No necesita cuenta de AWS.**

```bash
git clone https://github.com/pipesoto75/sismoalerta.git
cd sismoalerta
python3 -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt

python -m pytest -q                                    # pruebas del backend (≈ 1 min)
python scripts/demo_local.py                           # demo con un sismo sintético, sin internet
python scripts/descargar_10ago.py                      # descarga los registros reales (≈ 2 min)
python scripts/demo_local.py --datos datos/10ago       # réplica con los datos reales
```

Para la app web (Node.js 22):

```bash
cd app
npm ci
npm test
npm run dev
```

Sin backend, el simulador, la reconstrucción y «Repetir el 10 de agosto aquí» funcionan igual: corren en el navegador.

## Despliegue en AWS

> [!CAUTION]
> Esto crea recursos que **cuestan dinero**. Configure antes una alerta de presupuesto y apague el modo en vivo al terminar.

Requisitos: AWS CLI con un perfil llamado `sismoalerta`, Docker, Node.js y AWS CDK.

```bash
source .venv/bin/activate
export AWS_PROFILE=sismoalerta AWS_REGION=us-east-2

python scripts/descargar_10ago.py      # tabla de estaciones que usa el detector
bash scripts/notificaciones.sh         # una sola vez: claves de Web Push y capa de Lambda
bash scripts/desplegar.sh              # infraestructura (cdk deploy)
bash scripts/publicar_web.sh           # app web en Amplify
```

Operación del monitor en vivo:

```bash
bash scripts/vivo.sh encender          # estaciones públicas en tiempo real
bash scripts/vivo.sh estado
bash scripts/vivo.sh apagar            # apaga la ingesta y el detector
```

La clave del panel se genera en `.clave-admin`, que está en `.gitignore`. Guía completa en
[docs/despliegue-aws.md](docs/despliegue-aws.md).

## Estructura

```
sismoalerta/
├── sismoalerta/        # paquete principal (Python)
│   ├── detector.py            # filtro, STA/LTA, Pd y τc, con estado entre paquetes
│   ├── asociador.py           # asociación, localización, magnitud y defensas contra falsas alarmas
│   ├── servicio_detector.py   # servicio de Fargate: Kinesis → detector → teléfonos
│   ├── ingesta.py             # servicio de Fargate: SeedLink → Kinesis
│   ├── replay.py              # reinyecta el 10 de agosto en Kinesis
│   ├── simulacion.py          # corre el sistema completo en memoria
│   ├── tiempos.py             # tiempos de viaje IASP91
│   └── config.py              # todos los parámetros
├── app/                # app web: React 19, TypeScript, Tailwind y D3
├── infra/              # AWS CDK (Python) y funciones Lambda
├── scripts/            # datos, demos, despliegue y operación
├── tests/              # pruebas unitarias, de red densa y con AWS simulado (moto)
├── docs/               # documentación técnica
└── Dockerfile          # imagen del detector y la ingesta
```

## Estado

| Componente | Estado |
|---|---|
| Detector, localización y magnitud | ✅ Probado con las 137 estaciones del 10 de agosto |
| Infraestructura en AWS (CDK) | ✅ Desplegada |
| Ingesta en vivo por SeedLink | ✅ Funciona con estaciones públicas |
| App web, simulador, catálogo y notificaciones | ✅ En [sismoalerta.co](https://sismoalerta.co) |
| Validación con otros sismos y con días de ruido | 🔲 Pendiente |
| Acceso en tiempo real a la red del SGC | 🔲 Solicitado por derecho de petición |
| Redundancia del detector | 🔲 Pendiente |
| App nativa y sirena física | 🔲 Pendiente |

## Limitaciones

- **Un solo sismo grande.** Está probado a fondo con el del 10 de agosto y con sismos sintéticos. Falta medir su
  comportamiento con cientos de sismos y semanas de ruido.
- **Pocas estaciones públicas.** En vivo hay 39 configuradas, de varios países; 6 son del SGC y ninguna está a menos de
  150 km de Pereira. Con esa cobertura no se puede dar un aviso útil en el Eje Cafetero.
- **Puede dar falsas alarmas en vivo.** El 19 de diciembre de 2026, poco después de un despliegue, emitió una alerta de
  M 2,5 con 5 estaciones y la canceló sola segundos después. No se ha confirmado la causa.
- **Subestima los sismos muy grandes.** Los primeros segundos de onda P no muestran todo el tamaño de la ruptura.
- **Un solo detector.** Si se reinicia, hay uno o dos minutos sin vigilancia.
- **Zona ciega.** En un sismo superficial, cerca del epicentro la onda S llega antes que cualquier alerta.
- **Una página web no garantiza sonar** con la pantalla apagada. En iPhone, las notificaciones exigen instalarla en la
  pantalla de inicio.

## Hacia dónde va

1. **Datos:** acceso directo a la red del SGC, empezando por el Eje Cafetero.
2. **Validación:** cientos de sismos históricos y medición de falsas alarmas.
3. **Piloto silencioso:** detectar sin avisar al público y comparar con el catálogo oficial.
4. **Alianza** con la academia y las entidades responsables.
5. **Difusión** por los canales oficiales.

## Documentación

| Documento | Contenido |
|---|---|
| [Arquitectura](docs/arquitectura.md) | Componentes, decisiones y alternativas descartadas |
| [Algoritmos](docs/algoritmos.md) | Detección, asociación, localización y magnitud |
| [Resultados](docs/resultados.md) | Validación y los intentos que fallaron antes |
| [Latencia](docs/latencia.md) | Dónde se pierden los segundos, tramo por tramo |
| [Optimización](docs/optimizacion.md) | Cómo se ganó tiempo de aviso |
| [Costos](docs/costos.md) | Modelo de consumo por escenario |
| [Datos](docs/datos.md) | Fuentes, formatos y licencias |
| [Despliegue](docs/despliegue-aws.md) | Cuenta, infraestructura y operación |
| [Desarrollo](docs/desarrollo.md) | Pruebas y convenciones |
| [Hoja de ruta](docs/hoja-de-ruta.md) | Próximos pasos |
| [Cambios](CHANGELOG.md) | Historial de versiones |

## Contribuir

Hace falta ayuda con la validación con más sismos, la reducción de falsas alarmas, la app nativa, la accesibilidad y el
diseño. Empiece por [CONTRIBUTING.md](CONTRIBUTING.md). Para reportar una vulnerabilidad, siga [SECURITY.md](SECURITY.md) y no
abra un *issue* público.

## Créditos

- **Red Sismológica Nacional de Colombia**, Servicio Geológico Colombiano (1993). doi:[10.7914/SN/CM](https://doi.org/10.7914/SN/CM).
- **EarthScope Consortium** (antes IRIS) y las redes que publican allí.
- **USGS**: evento `us6000tjl2` y catálogo mundial.
- **EMSC**: catálogo de respaldo.
- **Natural Earth**, por medio de `world-atlas`: mapa del mundo.
- Procesamiento con [ObsPy](https://www.obspy.org). Tiempos de viaje: IASP91 (Kennett y Engdahl, 1991).

Los registros sísmicos completos no se incluyen en el repositorio: se descargan de sus fuentes con
`scripts/descargar_10ago.py`. La app sí incluye versiones reducidas para mostrar la repetición.

## Autor

**Andrés Felipe Soto Valencia**, Ingeniería de Sistemas y Computación, Universidad Tecnológica de Pereira. Miembro del AWS
Student Builder Group UTP · andresfelipe.soto@utp.edu.co

Presentado el 21 de diciembre de 2026 en la charla **«30 segundos: construyendo en AWS la alerta sísmica que Pereira
necesitaba»**. Si usa este trabajo, cítelo con [CITATION.cff](CITATION.cff).

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos sísmicos conservan las licencias y condiciones de sus proveedores.
