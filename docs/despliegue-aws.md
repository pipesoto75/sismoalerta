# Despliegue en AWS

> Estado: la cuenta y la infraestructura como código están en construcción (diciembre de 2026). Esta guía se completa a
> medida que avanza el despliegue.

## 1. Cuenta y seguridad

1. Activar MFA en el usuario raíz y no usarlo para el trabajo diario.
2. En **Billing → Budgets**: una alerta *Zero spend* y un presupuesto mensual de 30 USD con aviso al 80 %.
3. En **IAM Identity Center**: un usuario con permiso de administrador para el desarrollo.
4. Región: **us-east-1**.

## 2. Herramientas locales

```bash
# AWS CLI v2
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
aws configure sso                     # perfil: sismoalerta, región: us-east-1

# Node.js 22 y AWS CDK
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
nvm install 22 && npm install -g aws-cdk

# Docker
sudo apt install -y docker.io && sudo usermod -aG docker $USER
```

## 3. Infraestructura (CDK) — en construcción

| Recurso | Configuración |
|---|---|
| Kinesis Data Streams | 1 shard aprovisionado, retención 24 h |
| ECR | Imagen ARM de `Dockerfile` |
| ECS Fargate | Servicio de ingesta (0,25 vCPU, 0,5 GB) y de detección (0,5 vCPU, 1 GB) |
| DynamoDB | Tabla `sismos` (`pk`, `sk`), bajo demanda |
| EventBridge | Bus `sismoalerta`, regla `SismoDetectado` |
| API Gateway WebSocket + Lambda | Conexiones y difusión |
| S3 | Archivo con ciclo de vida a Glacier Instant Retrieval a los 30 días |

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
```

Reinyecta los registros del 10 de agosto en Kinesis desplazados en el tiempo: el origen del sismo ocurre 30 s después de
ejecutar el comando.

## 6. Apagar para no pagar

Fuera de los ensayos, poner en 0 las tareas de los servicios de ECS y, si no se va a usar en días, destruir el stack con
`cdk destroy`. El archivo en S3 y el catálogo en DynamoDB se pueden conservar.
