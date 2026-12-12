# Desarrollo

## Entorno

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
python -m pytest -q
```

La prueba de red densa tarda unos 30 s. Para correr solo las rápidas:

```bash
python -m pytest -q -k "not densa"
```

## Convenciones

- Código, comentarios y documentación en español; nombres de variables en español sin tildes.
- Todo cambio en el detector o el asociador viene con una prueba que falle antes del cambio.
- Los parámetros ajustables viven en `sismoalerta/config.py`, no dispersos en el código.
- Los datos sintéticos se marcan siempre como sintéticos (redes `SY`), para que nunca se confundan con datos reales.

## Flujo de trabajo

1. Crear una rama: `git switch -c mejora/descripcion`.
2. Hacer el cambio con su prueba.
3. `python -m pytest -q` y, si cambia el detector o el asociador, `python scripts/demo_local.py --datos datos/10ago`.
4. Anotar el cambio en `CHANGELOG.md`.
5. Abrir un *pull request*; la integración continua corre las pruebas.

## Tabla de tiempos de viaje

`sismoalerta/tabla_iasp91.npz` se genera con ObsPy TauP. Si se borra, se recalcula sola (≈ 1 minuto).
