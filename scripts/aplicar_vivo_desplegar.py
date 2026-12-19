"""Hace que scripts/desplegar.sh deje el monitor en vivo encendido si estaba encendido. Se puede correr varias veces.

Cada despliegue que cambia la tarea del detector hace que CloudFormation vuelva a poner la ingesta en 0 (así está en
el stack), y el monitor se queda con «0 estaciones». Con esto, si el modo era «vivo», se vuelve a encender solo.
"""
p = "scripts/desplegar.sh"
s = open(p, encoding="utf-8").read()
if "vivo.sh encender" in s:
    print("desplegar.sh ya restaura el modo en vivo.")
    raise SystemExit
lineas = s.splitlines()
i = next((n for n, l in enumerate(lineas) if l.strip().startswith("cdk deploy")), None)
if i is None:
    raise SystemExit("No encontré «cdk deploy» en scripts/desplegar.sh: avísame y lo agrego a mano.")
lineas[i + 1:i + 1] = [
    "# si el monitor estaba en vivo, se deja encendido (el despliegue devuelve la ingesta a 0)",
    'if [ "$(aws ssm get-parameter --name /sismoalerta/modo --query Parameter.Value --output text 2>/dev/null)" = "vivo" ]; then',
    "  bash ../scripts/vivo.sh encender",
    "fi",
]
open(p, "w", encoding="utf-8").write("\n".join(lineas) + "\n")
print("desplegar.sh ahora restaura el modo en vivo después de cada despliegue.")
