# Despliegue en AWS

> Región de la demo: **us-east-2 (Ohio)**.

## 1. Cuenta y seguridad

1. Activar MFA en el usuario raíz y no usarlo para el trabajo diario.
2. En **Billing → Budgets**: una alerta *Zero spend* y un presupuesto mensual de 30 USD con aviso al 80 %.
3. En **IAM Identity Center**: un usuario con permiso de administrador para el desarrollo.
4. Región: **us-east-2 (Ohio)**.

## 2. Herramientas locales

```bash
# AWS CLI v2
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
aws login --profile sismoalerta --region us-east-2

# Node.js 22 y AWS CDK
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
nvm install 22 && npm install -g aws-cdk

# Docker
sudo apt install -y docker.io && sudo usermod -aG docker $USER
```

## 3. Infraestructura (CDK)

Código en [`infra/`](../infra). Despliegue completo con un comando:

```bash
source .envrc                     # perfil sismoalerta, región us-east-2
bash scripts/desplegar.sh         # cdk bootstrap + cdk deploy (≈ 10 min la primera vez)
```

| Recurso | Configuración |
|---|---|
| Kinesis Data Streams | `sismoalerta`, 1 shard aprovisionado, retención 24 h |
| ECS Fargate | Servicios `detector` (1 vCPU, 2 GB) e `ingesta` (0,25 vCPU, 0,5 GB, apagada por defecto), x86_64, en subred pública, sin NAT Gateway |
| DynamoDB | `sismoalerta-sismos`, `sismoalerta-conexiones` (WebSocket) y `sismoalerta-suscripciones` (Web Push), bajo demanda |
| EventBridge | Bus `sismoalerta`, regla `SismoDetectado` → Lambda de difusión |
| API Gateway WebSocket | Etapa `demo`; Lambdas de conexión, desconexión y difusión (ARM) |

La URL del WebSocket queda en `salidas-aws.json` (`UrlWebSocket`).

## Probar

```bash
python scripts/alerta_prueba.py   # alerta de prueba sin sismo
```

Abre `web/prueba.html` en el navegador, pega la URL del WebSocket y conecta antes de enviar la prueba.

## 4. Variables de entorno de los servicios

| Servicio | Variable | Ejemplo |
|---|---|---|
| Detector | `STREAM` | `sismoalerta` |
| | `BUS` | `sismoalerta` |
| | `TABLA` | `sismos` |
| | `ESTACIONES` | `datos/estaciones.csv` |
| Ingesta | `SEEDLINK` | `host:18000` |
| | `SELECTORES` | `CM_PAL:HHZ,CM_HEL:HHZ` |
| | `STREAM`, `BUCKET` | |

## 5. Modo réplica

```bash
python -m sismoalerta.replay --stream sismoalerta --datos datos/10ago --espera 30
# ver lo que detecta: consola de AWS → ECS → sismoalerta → detector → Registros
```

Reinyecta los registros del 10 de agosto en Kinesis desplazados en el tiempo: el origen del sismo ocurre 30 s después de
ejecutar el comando.

## 6. Apagar para no pagar

Fuera de los ensayos, apagar el detector:

```bash
aws ecs update-service --cluster sismoalerta --service detector --desired-count 0   # apagar
aws ecs update-service --cluster sismoalerta --service detector --desired-count 1   # prender
```

Si no se va a usar en días: `cd infra && cdk destroy`. El archivo en S3 y el catálogo en DynamoDB se pueden conservar.
