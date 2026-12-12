# Cómo contribuir

¡Gracias por tu interés! SismoAlerta es un proyecto académico y las contribuciones son bienvenidas.

1. Abre un *issue* describiendo el problema o la mejora antes de empezar algo grande.
2. Sigue el flujo de [docs/desarrollo.md](docs/desarrollo.md): rama, cambio con prueba, `python -m pytest -q`.
3. Si tocas el detector o el asociador, incluye en el *pull request* la salida de
   `python scripts/demo_local.py --datos datos/10ago` antes y después del cambio.
4. Anota el cambio en `CHANGELOG.md`.

## Reglas importantes

- Nunca presentes resultados del sistema como alertas oficiales.
- No subas registros sísmicos al repositorio: se descargan de sus fuentes.
- Respeta las licencias y créditos de los datos (ver [docs/datos.md](docs/datos.md)).
