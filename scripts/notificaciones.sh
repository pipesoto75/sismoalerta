#!/usr/bin/env bash
# Prepara las notificaciones push (una sola vez; repetirlo no hace daño):
#  1. Claves VAPID: la privada va a SSM (cifrada) y queda en .vapid.pem (no se sube a GitHub); la pública, en
#     .vapid-publica, la usa la app web para suscribirse.
#  2. La capa de la Lambda con «cryptography» para ARM64 (Python 3.12), sin Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_PAGER=""
REGION="${AWS_REGION:-us-east-2}"

if [ ! -f .vapid.pem ]; then
  openssl ecparam -name prime256v1 -genkey -noout -out .vapid.pem
  chmod 600 .vapid.pem
  echo "Claves VAPID nuevas creadas"
fi
openssl ec -in .vapid.pem -pubout -outform DER 2>/dev/null | tail -c 65 | base64 | tr '+/' '-_' | tr -d '=\n' > .vapid-publica
aws ssm put-parameter --region "$REGION" --name /sismoalerta/vapid_privada --type SecureString \
  --value "$(cat .vapid.pem)" --overwrite > /dev/null
echo "Clave pública VAPID: $(cat .vapid-publica)"

rm -rf infra/capa_push && mkdir -p infra/capa_push
python3 -m pip install --quiet --disable-pip-version-check --target infra/capa_push/python \
  --platform manylinux2014_aarch64 --platform manylinux_2_17_aarch64 --platform manylinux_2_28_aarch64 \
  --platform manylinux_2_34_aarch64 --implementation cp --python-version 3.12 --only-binary=:all: cryptography
echo "Capa lista: $(du -sh infra/capa_push | cut -f1)"
