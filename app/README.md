# SismoAlerta · app web

La cara pública de SismoAlerta: recibe las alertas del detector por WebSocket y las muestra con cuenta regresiva,
sirena, vibración y voz. React 19 + TypeScript + Vite + Tailwind + Framer Motion, sin servicios externos en tiempo de
ejecución (fuentes y mapa incluidos).

## Páginas

| Ruta | Qué hace |
|---|---|
| `/` | Monitor en vivo: mapa de Colombia con las 137 estaciones encendidas según su intensidad |
| `/simulador` | Simulador de sismos: epicentro, magnitud, profundidad; intensidades, tiempos y alerta |
| `/10-de-agosto` | Reconstrucción animada del M7,4 con datos reales: frentes de onda P y S, estaciones que disparan, sismogramas y aviso por ciudad |
| `/como-funciona` | Arquitectura en AWS, presupuesto de tiempo, algoritmos, defensas contra falsas alarmas, costos |
| `/que-hacer` | Agáchese, cúbrase y sujétese; casos especiales; después del sismo; mochila de emergencia |
| `/ajustes` | Ciudad, sonido, vibración, voz, prueba de alerta, estado de la conexión |
| `/charla` | Pantalla para proyectar: QR grande para que el público abra la app |
| `/admin` | Panel del presentador (con clave): público en vivo y simulacros que llegan a todos los teléfonos |
| `/privacidad` | Política de privacidad |

## Desarrollo

```bash
cd app
npm install
npm run dev          # http://localhost:5173
npm test             # pruebas de la lógica (Vitest)
npm run build        # tsc + build en dist/
```

`VITE_WS_URL` cambia el WebSocket (por defecto, el de la demo). Los datos de `src/data/` se generan con
`python scripts/datos_app.py --datos datos/10ago` (desde la raíz) y `node scripts/mapa.mjs` (desde `app/`).

## Publicar en AWS Amplify

```bash
bash scripts/publicar_web.sh     # desde la raíz del repositorio
```

Lee la URL del WebSocket de `salidas-aws.json`, construye, prueba y sube un zip a Amplify Hosting. La primera vez crea
la app (guarda su id en `salidas-web.json`). Al final imprime la URL pública.

## Panel de la charla

`bash scripts/desplegar.sh` genera una clave (archivo `.clave-admin`, fuera de git) y crea la API del panel
(`UrlApi` en `salidas-aws.json`). Abra `/admin`, escriba la clave y verá cada teléfono conectado en vivo. Los teléfonos
solo envían tipo de dispositivo, navegador, lugar, sonido, la alerta recibida y, si la persona lo activa, su ubicación
redondeada a ~1 km. Todo se borra a las 3 horas.

## Decisiones de diseño

- **Paleta cerrada de 5 colores**: noche `#07090D`, basalto `#131B24`, onda `#2EC4B6` (calma, onda P), magma `#FF5533`
  (acción y alerta, onda S), hueso `#F2EEE6`. La alerta preliminar se distingue con franjas, no con otro color.
- **La cuenta regresiva nunca sube**: si una versión nueva da más tiempo, se mantiene la hora más temprana.
- **Los mensajes no se creen a ciegas**: tamaño máximo, tipos y rangos verificados; lo inválido se ignora.
- **Reloj del servidor**: la cuenta usa la hora del detector (mediana de los latidos), no la del teléfono.
- **Una alerta, dos rutas**: el duplicado (directa + respaldo) se descarta por `id:versión`.

## Sonido de la alerta

`public/sonidos/alerta-sismica.mp3` es la alerta sísmica del Sistema de Alerta Sísmica Mexicano (SASMEX), aportada por
el autor para la demostración académica. Sus derechos pertenecen a sus titulares; antes de un uso público fuera de la
charla conviene pedir autorización o reemplazarla por un sonido propio (la app trae una sirena sintetizada de respaldo).
