# Arquitectura

![Arquitectura](img/arquitectura.png)

## Ruta crítica

La ruta crítica es el camino que recorre la información desde la estación hasta el aviso. Todo lo que no está en ella
(archivo, catálogo, análisis posterior) corre en paralelo y no puede retrasar la alerta.

```mermaid
flowchart LR
    E[Estaciones<br/>SeedLink] --> I[Ingesta<br/>ECS Fargate]
    I --> K[Kinesis<br/>Data Streams]
    K --> D[Detector con estado<br/>ECS Fargate]
    D --> EB[EventBridge<br/>SismoDetectado]
    EB --> WS[API Gateway<br/>WebSocket]
    EB --> IOT[IoT Core<br/>sirena]
    WS --> APP[App en Amplify]
    I -. archivo por hora .-> S3[(S3)]
    D -. catálogo .-> DDB[(DynamoDB)]
```

## Componentes

| Componente | Servicio | Por qué |
|---|---|---|
| Ingesta | ECS on Fargate (ARM) | SeedLink es una conexión TCP permanente; un contenedor de larga duración es la herramienta correcta. Graviton reduce el costo cerca de un 20 %. |
| Streaming | Kinesis Data Streams | Conserva el orden por estación (clave de partición = código de la estación) y permite varios lectores del mismo flujo. |
| Detección y asociación | ECS on Fargate (ARM) | El STA/LTA y los filtros necesitan los últimos 10–30 s de señal de cada estación. Ese estado vive en memoria. |
| Eventos | EventBridge | Desacopla quién detecta de quién avisa: agregar un canal no toca la ruta crítica. |
| Catálogo | DynamoDB | Registro de cada versión de cada sismo para auditoría, mapa y análisis. |
| Alerta web | API Gateway WebSocket + Lambda | Empuja la alerta a navegadores conectados en décimas de segundo. |
| Alerta física | IoT Core (MQTT) | Sirena con Raspberry Pi; QoS 1 con confirmación del dispositivo. |
| Frontend | Amplify Hosting | Despliegue continuo desde GitHub. |
| Archivo | S3 | La ingesta escribe un miniSEED por estación y por hora. |

## Decisiones y alternativas descartadas

### Detección en Fargate, no en Lambda

La primera versión proponía Lambda con una ventana de agrupación de 0,5 s desde Kinesis. Tenía dos problemas:

1. La ventana de agrupación de Lambda (`MaximumBatchingWindowInSeconds`) solo acepta segundos enteros.
2. Lambda no conserva estado entre ejecuciones. Guardar y recuperar el estado del filtro y del STA/LTA de cada estación
   en cada lote agregaría latencia y puntos de falla.

El detector es un proceso de larga duración que lee Kinesis directamente (lectura estándar, unos 200 ms). Si se agregan
más consumidores, *enhanced fan-out* da a cada uno su propia conexión con unos 70 ms, con cargo por hora y por GB.

### Asociación en memoria, DynamoDB solo como registro

La asociación necesita las detecciones de los últimos segundos; tenerlas en la memoria del mismo proceso evita saltos de
red en la ruta crítica. DynamoDB guarda el catálogo. El TTL de DynamoDB se usa solo como limpieza: los ítems vencidos se
borran en segundo plano, normalmente en días, así que ninguna lógica depende de él.

### Archivo directo a S3, sin Firehose

Firehose cobra cada registro redondeado a múltiplos de 5 KB, y un segundo de señal de una estación pesa unos 450 bytes.
Para 100 estaciones serían unos 39 USD al mes. La ingesta ya tiene los datos en memoria y escribe un archivo por estación
y por hora: unas 72 000 escrituras al mes, menos de 1 USD.

### Canales de alerta según el público

| | WebSocket | MQTT (IoT Core) | Notificación push |
|---|---|---|---|
| Latencia | Décimas de segundo | Décimas de segundo | Sin garantía |
| Con la app cerrada | No llega | No aplica | Sí llega |
| Uso | Demo y paneles | Sirenas y pantallas | Público masivo, con advertencia |

Mantener un millón de conexiones WebSocket abiertas costaría más de 12 000 USD al mes. Para alertas masivas que deben
llegar en segundos, la solución adecuada es la difusión celular (*cell broadcast*) de los operadores, que depende de las
autoridades.

## Alcance de la demo frente a la arquitectura objetivo

| Prioridad | Servicios |
|---|---|
| Esenciales | ECS Fargate, ECR, Kinesis, DynamoDB, EventBridge, API Gateway WebSocket, Lambda, Amplify |
| Si hay tiempo | IoT Core (sirena), tablero de CloudWatch |
| Arquitectura objetivo | Firehose, Athena, Step Functions, Bedrock, SNS, Cognito, WAF, X-Ray, Location Service |
