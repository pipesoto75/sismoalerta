#!/usr/bin/env bash
# Publica la app web (app/) en AWS Amplify Hosting, sin repositorio conectado (despliegue manual con un zip).
# La primera vez crea la app; después solo sube una versión nueva. Uso: bash scripts/publicar_web.sh
set -euo pipefail
cd "$(dirname "$0")/.."
REGION="${AWS_REGION:-us-east-2}"
export AWS_PAGER=""

WS="$(python3 -c "import json;print(json.load(open('salidas-aws.json'))['SismoAlerta']['UrlWebSocket'])" 2>/dev/null || true)"
if [ -z "$WS" ]; then
  echo "No encontré salidas-aws.json: despliegue primero el backend con bash scripts/desplegar.sh"; exit 1
fi
API="$(python3 -c "import json;print(json.load(open('salidas-aws.json'))['SismoAlerta'].get('UrlApi',''))" 2>/dev/null || true)"
echo "WebSocket: $WS"
echo "API del panel: ${API:-(no hay: vuelva a desplegar el backend)}"

# estaciones públicas en vivo que no estaban el 10 de agosto: se agregan al mapa de la app
if [ -f datos/vivo/estaciones_vivo.csv ]; then
  python3 - <<'PY'
import csv, json
ruta = "app/src/data/estaciones.json"
est = json.load(open(ruta, encoding="utf-8")); ya = {e["id"] for e in est}; n = 0
for r in csv.DictReader(open("datos/vivo/estaciones_vivo.csv", encoding="utf-8")):
    k = f"{r['red']}.{r['estacion']}"
    if k not in ya:
        est.append({"id": k, "red": r["red"], "lat": round(float(r["lat"]), 4), "lon": round(float(r["lon"]), 4)}); ya.add(k); n += 1
json.dump(est, open(ruta, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"Mapa: {n} estaciones en vivo nuevas agregadas ({len(est)} en total)")
# canal y sensibilidad de las estaciones con datos públicos en EarthScope: el visor de sismogramas en vivo los pide
# directo desde el navegador al servicio FDSN de EarthScope
vivo = {}
for r in csv.DictReader(open("datos/vivo/estaciones_vivo.csv", encoding="utf-8")):
    if "earthscope" not in (r.get("fuente", "") + r.get("servidor", "")).lower():
        continue
    try:
        sens = float(r.get("sensibilidad") or 0)
    except ValueError:
        sens = 0
    vivo[f"{r['red']}.{r['estacion']}"] = {"canal": r["canal"], "sens": sens, "sitio": (r.get("sitio") or "")[:60]}
json.dump(vivo, open("app/src/data/vivo.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"Sismogramas en vivo: {len(vivo)} estaciones con datos públicos")
PY
fi

echo "== Construyendo la app"
cd app
npm ci --no-audit --no-fund
npm test
VAPID="$(cat ../.vapid-publica 2>/dev/null || true)"
[ -n "$VAPID" ] || echo "Aviso: sin .vapid-publica las notificaciones push quedan apagadas (corra bash scripts/notificaciones.sh)"
VITE_WS_URL="$WS" VITE_API_URL="$API" VITE_VAPID_PUBLICA="$VAPID" npm run build
rm -f web.zip
python3 -c "import shutil; shutil.make_archive('web', 'zip', 'dist')"
cd ..

APP_ID="$(python3 -c "import json;print(json.load(open('salidas-web.json'))['appId'])" 2>/dev/null || true)"
# las rutas de React (/10-de-agosto, /charla...) se sirven con index.html; los archivos (sirena .mp3, sismogramas .bin) no
REGLAS='[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|svg|woff|woff2|ttf|map|json|webmanifest|webp|mp3|bin|xml)$)([^.]+$)/>","target":"/index.html","status":"200"}]'
# Cabeceras de seguridad y de caché (se prueban en local con la misma política antes de cada versión):
# - CSP: la página solo carga código propio y solo se conecta con la API y el WebSocket de AWS, EarthScope y el USGS.
#   Si alguien lograra inyectar HTML, el navegador no ejecutaría scripts ajenos ni enviaría datos a otros sitios.
# - frame-ancestors 'none' / X-Frame-Options: nadie puede meter la app en un iframe para engañar con clics.
# - HSTS: el navegador nunca vuelve a abrir sismoalerta.co por HTTP.
# - /assets/* lleva el hash en el nombre: caché de un año (las visitas siguientes no vuelven a descargar 200 KB).
# - sw.js e index.html sin caché, para que una versión nueva llegue de inmediato.
CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob: data:; connect-src 'self' https://*.execute-api.us-east-2.amazonaws.com wss://*.execute-api.us-east-2.amazonaws.com https://service.earthscope.org https://earthquake.usgs.gov; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests"
CABECERAS="customHeaders:
  - pattern: '**'
    headers:
      - key: 'Content-Security-Policy'
        value: \"$CSP\"
      - key: 'Strict-Transport-Security'
        value: 'max-age=31536000; includeSubDomains'
      - key: 'X-Content-Type-Options'
        value: 'nosniff'
      - key: 'X-Frame-Options'
        value: 'DENY'
      - key: 'Referrer-Policy'
        value: 'strict-origin-when-cross-origin'
      - key: 'Permissions-Policy'
        value: 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()'
  - pattern: 'assets/**'
    headers:
      - key: 'Cache-Control'
        value: 'public, max-age=31536000, immutable'
  - pattern: 'sw.js'
    headers:
      - key: 'Cache-Control'
        value: 'no-cache'
  - pattern: 'index.html'
    headers:
      - key: 'Cache-Control'
        value: 'no-cache'"
if [ -n "$APP_ID" ]; then
  aws amplify update-app --region "$REGION" --app-id "$APP_ID" --custom-rules "$REGLAS" --custom-headers "$CABECERAS" > /dev/null
fi
if [ -z "$APP_ID" ]; then
  echo "== Creando la app en Amplify"
  APP_ID="$(aws amplify create-app --region "$REGION" --name sismoalerta --platform WEB \
    --custom-rules "$REGLAS" --custom-headers "$CABECERAS" --query app.appId --output text)"
  aws amplify create-branch --region "$REGION" --app-id "$APP_ID" --branch-name main --stage PRODUCTION > /dev/null
  echo "{\"appId\": \"$APP_ID\", \"region\": \"$REGION\"}" > salidas-web.json
fi

echo "== Subiendo la versión"
read -r JOB URL_SUBIDA < <(aws amplify create-deployment --region "$REGION" --app-id "$APP_ID" --branch-name main \
  --query '[jobId,zipUploadUrl]' --output text)
curl -sSf -T app/web.zip -H "Content-Type: application/zip" "$URL_SUBIDA"
aws amplify start-deployment --region "$REGION" --app-id "$APP_ID" --branch-name main --job-id "$JOB" > /dev/null

for _ in $(seq 1 60); do
  ESTADO="$(aws amplify get-job --region "$REGION" --app-id "$APP_ID" --branch-name main --job-id "$JOB" --query job.summary.status --output text)"
  case "$ESTADO" in
    SUCCEED) echo; echo "Listo: https://main.$APP_ID.amplifyapp.com"; exit 0 ;;
    FAILED|CANCELLED) echo; echo "El despliegue terminó en $ESTADO. Revise la consola de Amplify."; exit 1 ;;
  esac
  printf "."; sleep 5
done
echo; echo "Sigue en curso. Revise la consola de Amplify (región $REGION)."
