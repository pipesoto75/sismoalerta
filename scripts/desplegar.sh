#!/usr/bin/env bash
# Despliega SismoAlerta en AWS. Uso: bash scripts/desplegar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
: "${AWS_PROFILE:=sismoalerta}"; : "${AWS_REGION:=us-east-2}"; export AWS_PROFILE AWS_REGION
echo "Cuenta: $(aws sts get-caller-identity --query Account --output text) · Región: $AWS_REGION"

if [ ! -f datos/10ago/estaciones.csv ]; then
  echo "Falta datos/10ago/estaciones.csv: corre primero python scripts/descargar_10ago.py"; exit 1
fi
cp datos/10ago/estaciones.csv datos/estaciones.csv      # tabla de estaciones que usa el detector en la nube

# clave del panel de la charla (/admin): se genera una vez y se guarda solo en este computador
if [ ! -f .clave-admin ]; then
  python3 -c "import secrets; print(secrets.token_urlsafe(18))" > .clave-admin
  chmod 600 .clave-admin
fi
CLAVE_ADMIN="$(cat .clave-admin)"

pip install -q -r infra/requirements.txt
cd infra
export CDK_DEFAULT_ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
cdk bootstrap "aws://$CDK_DEFAULT_ACCOUNT/$AWS_REGION"
cdk deploy --require-approval never -c claveAdmin="$CLAVE_ADMIN" --outputs-file ../salidas-aws.json
echo; echo "Listo. Datos del despliegue en salidas-aws.json"
echo "Clave del panel /admin: $CLAVE_ADMIN   (guardada en .clave-admin, no la suba a GitHub)"
