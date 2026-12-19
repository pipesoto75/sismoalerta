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
# + las estaciones públicas en vivo que no estaban el 10 de agosto (las encuentra scripts/probar_vivo.py)
if [ -f datos/vivo/estaciones_vivo.csv ]; then
  python3 - <<'PY'
import csv
ruta = "datos/estaciones.csv"
filas = list(csv.DictReader(open(ruta, encoding="utf-8")))
ya = {r["id"] for r in filas}
nuevas = 0
for r in csv.DictReader(open("datos/vivo/estaciones_vivo.csv", encoding="utf-8")):
    k = f"{r['red']}.{r['estacion']}"
    if r["fuente"] == "EarthScope" and k not in ya:
        filas.append({"id": k, "lat": r["lat"], "lon": r["lon"], "sensibilidad": r.get("sensibilidad") or "1e9"}); ya.add(k); nuevas += 1
with open(ruta, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["id", "lat", "lon", "sensibilidad"]); w.writeheader(); w.writerows(filas)
print(f"Estaciones en vivo: {nuevas} nuevas agregadas a la tabla del detector")
PY
fi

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
# si el monitor estaba en vivo, se deja encendido (el despliegue devuelve la ingesta a 0)
if [ "$(aws ssm get-parameter --name /sismoalerta/modo --query Parameter.Value --output text 2>/dev/null)" = "vivo" ]; then
  bash ../scripts/vivo.sh encender
fi
echo; echo "Listo. Datos del despliegue en salidas-aws.json"
echo "Clave del panel /admin: $CLAVE_ADMIN   (guardada en .clave-admin, no la suba a GitHub)"
