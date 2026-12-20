#!/usr/bin/env python3
"""Corrige en infra/lambdas/sismos.py el orden latitud/longitud de los sismos del SGC.

La regla anterior suponía que la longitud es menor que -50 (Colombia). Los sismos lejanos que también publica el SGC
(Japón, por ejemplo) quedaban al revés, con una «latitud» de 142°. La nueva regla: un valor fuera de ±90° solo puede
ser la longitud; si los dos caben como latitud, se usa la regla de siempre. Idempotente: se puede correr varias veces.
"""
import pathlib, re, sys

ruta = pathlib.Path(__file__).resolve().parent.parent / "infra" / "lambdas" / "sismos.py"
texto = ruta.read_text(encoding="utf-8")
NUEVA = ("    lat, lon = (b, a) if abs(a) > 90 else (a, b) if abs(b) > 90 else "
         "(a, b) if (-90 <= a <= 90 and b < -50) else (b, a)  # fuera de ±90° solo puede ser la longitud")
if "fuera de ±90° solo puede ser la longitud" in texto:
    print("sismos.py ya tenía la corrección; no se cambió nada.")
    sys.exit(0)
patron = re.compile(r"^(\s*)lat, lon = \(a, b\) if \(-90 <= a <= 90 and b < -50\) else \(b, a\)\s*$", re.M)
m = patron.search(texto)
if not m:
    print("No encontré la línea de la regla en sismos.py; no se cambió nada. Revísala a mano.")
    sys.exit(1)
nueva = m.group(1) + NUEVA.lstrip()
ruta.write_text(texto[:m.start()] + nueva + texto[m.end():], encoding="utf-8")
print("Listo: sismos.py corregido. Despliega con: bash scripts/desplegar.sh")
