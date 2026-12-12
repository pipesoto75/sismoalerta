# Presupuesto de latencia

Cada segundo de latencia es un segundo menos de aviso en todas las ciudades.

![Presupuesto de latencia](img/fig_latencia.png)

| Etapa | Tiempo objetivo |
|---|---:|
| Llenado del registro miniSEED de 512 bytes en la estación | 3,41 s |
| Transmisión de la estación a la nube | 0,40 s |
| Ingesta a Kinesis | 0,10 s |
| Lectura de Kinesis por el detector | 0,20 s |
| STA/LTA | 0,05 s |
| Asociación en memoria | 0,05 s |
| Localización y magnitud | 0,10 s |
| EventBridge a los clientes | 0,40 s |
| **Total** | **4,71 s** |

## El hallazgo: la mayor demora no está en la nube

Un registro miniSEED de 512 bytes con compresión Steim2 (≈ 1,5 bytes por muestra) a 100 muestras por segundo tarda unos
3,4 s en llenarse antes de poder enviarse. Todo lo que ocurre dentro de AWS suma unos 0,9 s.

Si las estaciones que alimentan la alerta enviaran paquetes de 1 s, la latencia total bajaría a unos 2,3 s y cada ciudad
ganaría unos 2,4 s de aviso.

## Medición en producción

El servicio de detección publica la métrica `LatenciaAlertaS` en formato EMF de CloudWatch: tiempo entre el origen del
sismo y la publicación de cada versión de la alerta.
