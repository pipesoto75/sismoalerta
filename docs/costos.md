# Costos

Precios de lista de AWS en us-east-1 consultados en diciembre de 2026. Sin capa gratuita, créditos, impuestos ni
transferencia de datos a internet. Confirmar con la [AWS Pricing Calculator](https://calculator.aws) antes de desplegar.

![Costo por escenario](img/fig_costos_escenarios.png)

| Componente (USD/mes) | Prototipo (20 est.) | Piloto (100 est.) | Nacional (150 est.) |
|---|--:|--:|--:|
| Ingesta (Fargate ARM) | 7,2 | 14,4 | 28,8 |
| Streaming (Kinesis) | 11,7 | 14,6 | 27,4 |
| Archivo (S3, primer mes) | 0,6 | 3,1 | 4,6 |
| Detección y asociación (Fargate ARM) | 14,4 | 28,8 | 57,7 |
| Catálogo y eventos (DynamoDB, EventBridge) | 0,1 | 0,4 | 0,6 |
| Distribución de la alerta | 0,1 | 21,0 | 139,5 |
| Frontend y mapas | 5,0 | 25,0 | 25,0 |
| Observabilidad (CloudWatch) | 4,6 | 8,6 | 8,6 |
| **Total** | **43,7** | **115,9** | **292,2** |

## Supuestos de consumo

| Parámetro | Valor |
|---|---|
| Canales por estación | 3, a 100 muestras por segundo |
| Compresión Steim2 | ≈ 1,5 bytes por muestra |
| Volumen | ≈ 39 MB por estación y día |
| Detecciones (incluye ruido) | 200 por estación y día |

## Optimizaciones

**Canal de distribución.** Con un millón de usuarios: WebSocket permanente ≈ 12 150 USD/mes, MQTT ≈ 4 700 USD/mes,
push ≈ 30 USD/mes (sin garantía de latencia).

![Distribución](img/fig_costo_distribucion.png)

**Archivo sin Firehose.** Firehose redondea cada registro a 5 KB; el archivo directo a S3 cuesta menos de 1 USD/mes.

![Archivo](img/fig_firehose.png)

**Ciclo de vida de S3.** Mover a Glacier Instant Retrieval los datos con más de 30 días reduce el almacenamiento un 79 %
a los 24 meses.

![S3](img/fig_s3.png)
