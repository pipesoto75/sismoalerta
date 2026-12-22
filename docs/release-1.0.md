Primera versión estable de SismoAlerta, presentada el 21 de diciembre de 2026 en la charla «30 segundos: construyendo en AWS la alerta sísmica que Pereira necesitaba» del AWS Student Builder Group UTP.

**App:** https://sismoalerta.co

> **Prototipo académico. No es un sistema oficial de alertas** ni reemplaza la información del Servicio Geológico Colombiano y la UNGRD. Puede fallar, llegar tarde o dar falsas alarmas.

### Resultado
Con los registros reales de 137 estaciones del sismo de M 7,4 del 10 de agosto de 2026, reproducidos como si llegaran en tiempo real:
- Primera alerta **16,0 s** después del origen.
- **12,7 s** de aviso en Pereira antes de la onda S.
- **0** falsas alarmas durante la réplica.

### Qué incluye
- **Alerta temprana** con cuenta regresiva para su ciudad o ubicación, sirena, vibración y voz.
- **Monitor en vivo** con estaciones públicas, aceleración del suelo, latencia por tramos, aviso de cobertura y sismograma por estación.
- **Mapa del mundo completo** con los sismos de M 4,5+ de los últimos 7 días.
- **Catálogo de sismos** del SGC, del USGS o los dos combinados sin repetir eventos.
- **Repetición del 10 de agosto** con los registros reales completos (casi 4 minutos).
- **Simulador** de sismos con alerta sincronizada.
- **Notificaciones push** con la app cerrada.
- **Panel** para lanzar y detener simulacros en todos los teléfonos.

### Arquitectura
Kinesis · ECS Fargate (ingesta y detector) · EventBridge · API Gateway WebSocket y HTTP · Lambda · DynamoDB · EC2 · Amplify · Route 53. Infraestructura con AWS CDK (Python), salvo la EC2, el dominio y la app de Amplify.

### Limitaciones conocidas
- Validado a fondo con un solo sismo grande; falta medirlo con cientos de sismos y semanas de ruido.
- De las 39 estaciones públicas configuradas, 6 son del SGC y ninguna está a menos de 150 km de Pereira. Se solicitó acceso al resto por derecho de petición.
- El 19 de diciembre emitió en vivo una alerta de M 2,5 que canceló sola segundos después. No se ha confirmado la causa.
- Subestima la magnitud de los sismos muy grandes (6,5 frente a 7,4).
- Hay un solo detector, sin redundancia.
- En iPhone, las notificaciones requieren instalar la app en la pantalla de inicio.
