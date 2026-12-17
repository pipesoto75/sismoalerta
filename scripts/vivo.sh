#!/usr/bin/env bash
# Monitor en vivo con las estaciones públicas (EarthScope: parte de la red del SGC, Ecuador, Venezuela, Aruba).
#   bash scripts/vivo.sh encender   # ingesta + detector encendidos, modo "vivo" (sin alerta de una sola estación)
#   bash scripts/vivo.sh apagar     # todo apagado y modo "demo" (para las réplicas del 10 de agosto)
#   bash scripts/vivo.sh estado
# Costo aproximado encendido: detector (1 vCPU, 2 GB) ≈ 1,2 USD/día + ingesta (0,25 vCPU) ≈ 0,3 USD/día.
set -euo pipefail
export AWS_PAGER=""
: "${AWS_PROFILE:=sismoalerta}"; : "${AWS_REGION:=us-east-2}"; export AWS_PROFILE AWS_REGION
servicio() { aws ecs update-service --cluster sismoalerta --service "$1" --desired-count "$2" --query 'service.[serviceName,desiredCount]' --output text; }
case "${1:-estado}" in
  encender)
    aws ssm put-parameter --name /sismoalerta/modo --value vivo --type String --overwrite > /dev/null
    servicio ingesta 1; servicio detector 1
    echo "Encendido. En 1–2 minutos el monitor muestra las estaciones en vivo. Recuerde apagarlo: bash scripts/vivo.sh apagar" ;;
  apagar)
    servicio ingesta 0; servicio detector 0
    aws ssm put-parameter --name /sismoalerta/modo --value demo --type String --overwrite > /dev/null
    echo "Apagado (modo demo)." ;;
  estado)
    echo "Modo: $(aws ssm get-parameter --name /sismoalerta/modo --query Parameter.Value --output text)"
    aws ecs describe-services --cluster sismoalerta --services ingesta detector \
      --query 'services[].[serviceName,desiredCount,runningCount]' --output table ;;
  *) echo "Uso: bash scripts/vivo.sh encender|apagar|estado"; exit 1 ;;
esac
