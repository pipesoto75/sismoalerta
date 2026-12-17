# SismoAlerta

**Prototipo de alerta sísmica temprana en AWS, validado con los registros reales del sismo de magnitud 7,4 del 10 de agosto de 2026 en Colombia.**

**App:** [sismoalerta.co](https://sismoalerta.co)

![Pruebas](https://github.com/pipesoto75/sismoalerta/actions/workflows/pruebas.yml/badge.svg)
![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![Licencia](https://img.shields.io/badge/licencia-MIT-green)
![Estado](https://img.shields.io/badge/estado-prototipo%20acad%C3%A9mico-orange)

> [!WARNING]
> **SismoAlerta no es un sistema oficial de alertas.** Es un proyecto académico y de divulgación.
> La información oficial sobre sismos en Colombia es la del [Servicio Geológico Colombiano](https://www.sgc.gov.co)
> y la [UNGRD](https://portal.gestiondelriesgo.gov.co).

---

## Por qué existe

El 10 de agosto de 2026, a las 07:34:28, un sismo de magnitud 7,4 a unos 116 km de profundidad sacudió el occidente de
Colombia. La onda S, la más destructiva, tardó unos 30 segundos en llegar a Pereira. La información viaja más rápido que
la sacudida: con las estaciones sismológicas que ya existen, un sistema de alerta temprana habría podido avisar antes.

SismoAlerta responde, con datos reales, **cuántos segundos de aviso habría podido tener cada ciudad** y muestra cómo se
construye ese sistema en la nube.

## Resultado con los datos reales del 10 de agosto

Réplica del sismo con **137 estaciones reales** (124 de la Red Sismológica Nacional del SGC y 13 de EarthScope), incluida
la latencia de empaquetado y transmisión de las estaciones (3,8 s) y la de procesamiento en la nube (0,9 s):

| Métrica | Resultado |
|---|---|
| Alerta preliminar (CM.PAL, 1 estación: Pd y τc) | **18,7 s** después del origen |
| Confirmación de la red | 21,7 s, 12 estaciones, 11 km de error |
| Falsas alarmas | **0** en toda la ventana de 6 minutos |
| Magnitud estimada | 6,2 → 6,5 (real 7,4; ver [limitaciones](docs/algoritmos.md#limitaciones)) |

**Segundos de aviso REAL antes de la onda S** (llegada verdadera de la onda S menos el momento de la alerta):

| Escenario | Latencia | Pereira | Armenia | Manizales | Medellín | Cali | Bogotá |
|---|--:|:-:|:-:|:-:|:-:|:-:|:-:|
| Estaciones actuales | 4,7 s | **10,0** | 11,4 | 13,2 | 28,7 | 26,4 | 43,4 |
| Paquetes de 1 s | 2,3 s | **12,4** | 13,8 | 15,6 | 31,1 | 28,8 | 45,8 |
| Óptimo | 1,3 s | **13,4** | 14,8 | 16,6 | 32,1 | 29,8 | 46,8 |

El techo físico para Pereira es de 14,8 s: la onda P tarda 13,9 s en subir desde 116 km de profundidad hasta la estación
más cercana. La cuenta regresiva que ve el público es conservadora (5,7 s en Pereira frente a 10,0 s reales) para nunca
prometer más tiempo del que hay.

Detalles y la historia de cómo se llegó aquí en [docs/resultados.md](docs/resultados.md) y [docs/optimizacion.md](docs/optimizacion.md).

## Arquitectura

![Arquitectura de SismoAlerta](docs/img/arquitectura.png)

| Capa | Servicio | Función |
|---|---|---|
| Ingesta | ECS on Fargate | Cliente SeedLink de larga duración que recibe las señales de las estaciones |
| Streaming | Kinesis Data Streams | Señales en orden por estación, varios consumidores |
| Detección y asociación | ECS on Fargate | Detector con estado: STA/LTA, localización y magnitud en memoria |
| Eventos | EventBridge | Publica `SismoDetectado` hacia todos los canales |
| Catálogo | DynamoDB | Registro de detecciones y sismos |
| Alerta | API Gateway WebSocket, IoT Core | Navegadores y sirena física (Raspberry Pi) |
| Frontend | Amplify Hosting | Mapa en vivo y cuenta regresiva por ciudad |
| Archivo | S3 | Un miniSEED por estación y por hora |

Decisiones de diseño y alternativas descartadas en [docs/arquitectura.md](docs/arquitectura.md).

## Inicio rápido

Requisitos: Python 3.10 o superior y Git.

```bash
git clone https://github.com/pipesoto75/sismoalerta.git
cd sismoalerta
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt

python -m pytest -q                                    # 8 pruebas
python scripts/demo_local.py                           # demo con un sismo sintético, sin internet ni AWS
python scripts/descargar_10ago.py                      # descarga los registros reales (≈ 2 min)
python scripts/demo_local.py --datos datos/10ago       # réplica con los datos reales
```

## App web

`app/` es la página que el público abre en el teléfono: alerta a pantalla completa con cuenta regresiva, sirena,
vibración y voz, la reconstrucción animada del 10 de agosto y el protocolo de qué hacer. Se publica con
`bash scripts/publicar_web.sh` (ver [app/README.md](app/README.md)).

Las notificaciones push (avisos con la app cerrada) necesitan, una sola vez antes de desplegar,
`bash scripts/notificaciones.sh`: crea las claves VAPID (la privada queda cifrada en SSM) y la capa de la Lambda.

## Estructura

```
sismoalerta/
├── sismoalerta/              # paquete principal
│   ├── detector.py           # filtro, STA/LTA recursivo y Pd, con estado entre paquetes
│   ├── asociador.py          # asociación, localización en malla, magnitud y defensas contra falsas alarmas
│   ├── tiempos.py            # tiempos de viaje IASP91 precalculados
│   ├── servicio_detector.py  # servicio de Fargate: Kinesis → detector → EventBridge y DynamoDB
│   ├── ingesta.py            # servicio de Fargate: SeedLink → Kinesis y archivo en S3
│   ├── replay.py             # reinyecta el 10 de agosto en Kinesis como si ocurriera ahora
│   ├── simulacion.py         # corre el sistema completo en memoria
│   ├── sintetico.py          # sismos y redes sintéticas para pruebas
│   ├── formato.py            # miniSEED de 512 bytes
│   ├── estaciones.py         # tabla de estaciones
│   └── config.py             # parámetros del detector y del asociador
├── scripts/
│   ├── descargar_10ago.py    # registros reales: SGC, EarthScope y Raspberry Shake
│   ├── demo_local.py         # demo sin AWS
│   ├── perfil_nube.py        # el 10 de agosto al ritmo de la nube: ciclos, alertas y cuenta regresiva
│   ├── datos_app.py          # datos de la app web a partir de los registros reales
│   └── publicar_web.sh       # publica la app en AWS Amplify Hosting
├── app/                      # app web (React + Tailwind): alerta en vivo, 10 de agosto, protocolo, modo charla
├── tests/                    # pruebas unitarias, de red densa y con AWS simulado (moto)
├── docs/                     # documentación técnica
└── Dockerfile                # imagen x86_64 para el servicio de Fargate
```

## Documentación

| Documento | Contenido |
|---|---|
| [Arquitectura](docs/arquitectura.md) | Componentes, ruta crítica, decisiones y alternativas descartadas |
| [Algoritmos](docs/algoritmos.md) | Detección, asociación, localización, magnitud y limitaciones |
| [Resultados](docs/resultados.md) | Validación sintética y con el sismo real; lecciones aprendidas |
| [Latencia](docs/latencia.md) | Presupuesto por etapa y su efecto en los segundos de aviso |
| [Optimización](docs/optimizacion.md) | Localización evolutiva, ruta rápida, reloj sincronizado y escenarios de latencia |
| [Costos](docs/costos.md) | Modelo de consumo y costo por escenario |
| [Datos](docs/datos.md) | Fuentes, formatos, licencias y créditos |
| [Despliegue en AWS](docs/despliegue-aws.md) | Cuenta, seguridad, infraestructura y operación |
| [Desarrollo](docs/desarrollo.md) | Pruebas, convenciones y cómo agregar cambios |
| [Hoja de ruta](docs/hoja-de-ruta.md) | Estado del proyecto y próximos pasos |
| [Charla "30 segundos"](docs/charla.md) | Conferencia del AWS Student Builder Group UTP |

## Estado

| Componente | Estado |
|---|---|
| Detector, asociador, localización y magnitud | ✅ Validado con 137 estaciones reales |
| Servicio de detección (Kinesis → EventBridge/DynamoDB) | ✅ Probado con AWS simulado |
| Descarga de registros reales | ✅ Probado (SGC y EarthScope) |
| Ingesta SeedLink y modo réplica en Kinesis | 🟡 Escrito, pendiente de prueba en AWS |
| Infraestructura como código (CDK) y WebSocket | 🟡 Escrita, en despliegue |
| App en Amplify y sirena con IoT Core | 🔲 En construcción |

## Créditos de datos

- **Red Sismológica Nacional de Colombia**, Servicio Geológico Colombiano (1993). doi:[10.7914/SN/CM](https://doi.org/10.7914/SN/CM).
- **EarthScope Consortium** (antes IRIS), servicios FDSN, y las redes que publican allí (EC, CU, PR, TC, entre otras).
- **USGS**, catálogo de eventos (`us6000tjl2`) y ShakeMap.
- **Raspberry Shake**, cuando se usen sus estaciones: *"Data powered by Raspberry Shake"*.
- Procesamiento con [ObsPy](https://www.obspy.org) (Krischer et al., 2015).

Los registros sísmicos no se incluyen en el repositorio: se descargan de sus fuentes con `scripts/descargar_10ago.py`.

## Cómo citar

Si usas este trabajo, cítalo con los datos de [CITATION.cff](CITATION.cff).

## Autor

**Andrés Felipe Soto Valencia** — Ingeniería de Sistemas y Computación, Universidad Tecnológica de Pereira.
Miembro del AWS Student Builder Group UTP. · andresfelipe.soto@utp.edu.co

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos sísmicos conservan las licencias y condiciones de sus proveedores.
