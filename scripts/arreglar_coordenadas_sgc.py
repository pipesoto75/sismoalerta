#!/usr/bin/env python3
"""Corrige en infra/lambdas/sismos.py el orden latitud/longitud de los sismos del SGC (versión 2).

El SGC escribe [lat, lon, prof]. La regla vieja adivinaba el orden suponiendo que la longitud es menor que -50
(Colombia), y fallaba con los sismos lejanos que también publica el SGC:
  - Japón [27, 142]: quedaba con «latitud» 142 (lo arregló la versión 1 de este script).
  - Islas Sandwich del Sur [-57, -25]: los dos valores caben como latitud y quedaba en Paraguay (-25, -57).
Regla nueva: se respeta el orden del SGC, salvo que el primer valor no pueda ser latitud (más de 90°) o que el par
solo tenga sentido como [lon, lat] dentro de Colombia. Idempotente: se puede correr varias veces.
"""
import pathlib, re, sys

ruta = pathlib.Path(__file__).resolve().parent.parent / "infra" / "lambdas" / "sismos.py"
texto = ruta.read_text(encoding="utf-8")
MARCA = "orden del SGC: [lat, lon] (v2)"
NUEVA = ("lat, lon = (b, a) if (abs(a) > 90 or (abs(b) <= 90 and -82 <= a <= -66 and -5 <= b <= 14)) else (a, b)"
         f"  # {MARCA}")
if MARCA in texto:
    print("sismos.py ya tenía la corrección v2; no se cambió nada.")
    sys.exit(0)
patron = re.compile(r"^(\s*)lat, lon = .*$", re.M)
lineas = [m for m in patron.finditer(texto) if "b < -50" in m.group(0) or "solo puede ser la longitud" in m.group(0)]
if len(lineas) != 1:
    print("No encontré la línea de la regla en sismos.py (o hay más de una); no se cambió nada. Revísala a mano.")
    sys.exit(1)
m = lineas[0]
ruta.write_text(texto[:m.start()] + m.group(1) + NUEVA + texto[m.end():], encoding="utf-8")
print("Listo: sismos.py corregido (v2). Despliega con: bash scripts/desplegar.sh")
