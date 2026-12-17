Primera versión estable de SismoAlerta, presentada en el AWS Student Builder Group UTP (21 de diciembre de 2026).

**App:** https://sismoalerta.co

### Qué incluye
- **Monitor en vivo** con estaciones sismológicas públicas (SeedLink de EarthScope), PGA por estación, epicentro y frentes de onda P y S.
- **Sismograma en vivo** de cada estación pública (últimos 5 minutos, filtros y espectrograma); las estaciones del SGC sin señal pública lo indican.
- **Alerta temprana** con cuenta regresiva por ciudad o por la ubicación del usuario, sirena, vibración y voz.
- **Notificaciones push**: avisan de una alerta, de un simulacro o de cada sismo nuevo del SGC (con lugar, magnitud, profundidad y distancia) aunque la app esté cerrada.
- **Repetición del 10 de agosto de 2026** (M 7,4) con los registros reales de 137 estaciones, lanzada desde el panel para todos los teléfonos a la vez.
- **Simulador** de sismos configurable con alerta sincronizada.
- **Catálogo de sismos** del SGC, con el USGS (Colombia o todo el mundo) como alternativa.
- **Panel de la charla**: teléfonos conectados, simulacros, repetición y botón para detener todo.

### Arquitectura (AWS, us-east-2)
Kinesis · ECS Fargate (ingesta y detector) · EventBridge · API Gateway WebSocket y HTTP · Lambda · DynamoDB · SSM · Amplify · Route 53. Infraestructura como código con AWS CDK (Python).

### Limitaciones conocidas
- Solo 6 estaciones del SGC transmiten en vivo de forma pública; se solicitó acceso al resto mediante derecho de petición.
- En iPhone, las notificaciones requieren instalar la app en la pantalla de inicio.
- Prototipo académico: **no reemplaza las alertas oficiales** del SGC y la UNGRD.
