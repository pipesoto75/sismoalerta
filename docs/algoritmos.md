# Algoritmos

## 1. Detección de la onda P (por estación)

Código: [`sismoalerta/detector.py`](../sismoalerta/detector.py)

1. **Conversión a velocidad.** Cada estación se convierte a velocidad (m/s) quitando la respuesta del instrumento.
   Sismómetros (HH, BH, EH, SH) y acelerógrafos (HN, EN) quedan en la misma unidad.
2. **Filtro pasabanda de 1 a 10 Hz** (Butterworth de orden 4).
3. **STA/LTA recursivo** con ventana corta de 0,5 s y larga de 10 s:

   $$\mathrm{STA}_n = c_s\,x_n^2 + (1-c_s)\,\mathrm{STA}_{n-1}, \qquad c_s = \frac{1}{0{,}5\,f_s}$$

   y lo mismo para el LTA con $c_l = 1/(10 f_s)$. La detección se dispara cuando STA/LTA supera 4 y se rearma
   cuando baja de 1,5.
4. **Pd**: desplazamiento máximo en los primeros 3 s de la onda P (velocidad → pasa altos de 0,075 Hz → integración
   → pasa altos).

**Con estado.** Filtros, STA, LTA e integración continúan exactamente donde terminó el paquete anterior. Una prueba
verifica que procesar la señal completa o en paquetes irregulares da resultados idénticos.

**Calentamiento.** Al arrancar, o tras un hueco de datos, la estación no puede disparar durante 30 s, hasta que el LTA
se estabiliza.

## 2. Asociación y defensas contra falsas alarmas

Código: [`sismoalerta/asociador.py`](../sismoalerta/asociador.py)

Una sola estación nunca genera una alerta. Un sismo se declara solo si pasa **todas** estas pruebas:

| Defensa | Regla | Por qué |
|---|---|---|
| Semilla local | Las detecciones iniciales están a menos de 250 km entre sí | Un sismo lo registran primero las estaciones cercanas |
| Mínimo de estaciones | Al menos 5 | Con 4 detecciones siempre hay un punto que las "explica": hay 4 incógnitas |
| Ajuste | RMS de residuos menor de 1 s | Los tiempos deben ser físicamente coherentes |
| **Vecinas silenciosas** | Al menos 60 % de las estaciones activas a las que la P ya debió llegar tienen una detección a ±2 s del tiempo teórico | La defensa más fuerte: el ruido casi nunca cae en esa ventana |
| Magnitudes coherentes | Dispersión de magnitudes por estación menor de 0,7 | El ruido da magnitudes incoherentes |

Además:

- **Onda S y coda.** Una estación ya asociada no aporta detecciones a otro sismo durante 120 s.
- **Varios sismos a la vez.** Una falsa alarma no puede bloquear la detección del sismo real.
- **Cancelación.** Si después de declarado un sismo sus vecinas siguen sin disparar, el sistema lo retira, como hace
  ShakeAlert.

## 3. Localización

Búsqueda en malla en dos pasos alrededor de la primera estación que detectó:

1. Malla gruesa de 0,25° en ±3,5° y 6 profundidades (5–150 km).
2. Malla fina de 0,05° en ±0,5° alrededor del mejor punto y profundidades vecinas.

Para cada punto, el tiempo de origen es la mediana de (tiempo observado − tiempo teórico de la P) y se elige el punto de
menor RMS. Los tiempos de viaje vienen de IASP91, precalculados con ObsPy TauP en
[`tabla_iasp91.npz`](../sismoalerta/tabla_iasp91.npz). Una localización tarda unos milisegundos.

## 4. Magnitud

Relación de Wu y Zhao (2006) entre Pd, magnitud y distancia hipocentral R:

$$\log_{10} P_d\,[\mathrm{cm}] = -3{,}463 + 0{,}729\,M - 1{,}374\,\log_{10} R\,[\mathrm{km}]$$

La magnitud del sismo es la mediana de las magnitudes por estación y se actualiza cada segundo.

## Limitaciones

- **Saturación de la magnitud temprana.** En sismos de magnitud 7 o mayor, los primeros 3 s de la onda P no reflejan
  todo el tamaño de la ruptura. Con el sismo del 10 de agosto (M 7,4) el sistema estimó 6,2–6,5. Los sistemas reales
  complementan con métodos de ruptura finita o GNSS.
- **Modelo de velocidades 1D (IASP91).** No representa la estructura de los Andes; un modelo regional mejoraría la
  localización.
- **Profundidades discretas** (5, 15, 30, 60, 100 y 150 km).
- **Parámetros ajustados con un solo sismo real.** Hacen falta más eventos, incluidos sismos pequeños y periodos largos
  de ruido, para medir la tasa real de falsas alarmas.

## Referencias

- Allen, R. M., y Melgar, D. (2019). Earthquake early warning: Advances, scientific challenges, and societal needs.
  *Annual Review of Earth and Planetary Sciences*, 47, 361–388.
- Kennett, B. L. N., y Engdahl, E. R. (1991). Traveltimes for global earthquake location and phase identification.
  *Geophysical Journal International*, 105(2), 429–465.
- Wu, Y.-M., y Zhao, L. (2006). Magnitude estimation using the first three seconds P-wave amplitude in earthquake early
  warning. *Geophysical Research Letters*, 33, L16312.
- Krischer, L., et al. (2015). ObsPy: a bridge for seismology into the scientific Python ecosystem.
  *Computational Science & Discovery*, 8(1), 014003.
