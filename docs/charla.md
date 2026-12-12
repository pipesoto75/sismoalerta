# Charla "30 segundos"

**Construyendo en AWS la alerta sísmica que Pereira necesitaba**
AWS Student Builder Group UTP · 21 de diciembre de 2026 · 45 minutos (35 + 10 de preguntas) · Nivel 300

## Resumen

El 10 de agosto de 2026, a las 7:34 de la mañana, un sismo de magnitud 7,4 sacudió el occidente de Colombia. La onda más
destructiva tardó unos 30 segundos en llegar a Pereira. En esta charla construimos en AWS un sistema de alerta temprana y
lo probamos con los registros reales de ese día: el público recibe la alerta en su celular y suena una sirena real en el
escenario.

## Agenda

| Min. | Bloque |
|---|---|
| 0–5 | El 10 de agosto y la pregunta: ¿cuántos segundos de aviso habría podido tener Pereira? |
| 5–12 | Cómo funciona la alerta temprana: ondas P y S, zona ciega, SASMEX, ShakeAlert |
| 12–22 | Arquitectura en AWS y decisiones de diseño |
| 22–24 | Latencia, falsas alarmas y límites de la magnitud temprana |
| 24–32 | Demo en vivo: réplica del 10 de agosto, mapa, sirena y alerta en el celular |
| 32–35 | Costos y lecciones |
| 35–45 | Preguntas |

## Lo que se lleva el público

- Cómo diseñar un sistema orientado a eventos de baja latencia en AWS.
- Cómo elegir entre Lambda y contenedores, y entre WebSocket, MQTT y push, con números.
- Cómo validar un sistema con datos reales y por qué las primeras pruebas fallaron.
- Este repositorio.
