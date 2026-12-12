# Datos

## Fuentes

| Fuente | Servicio | Uso |
|---|---|---|
| Servicio Geológico Colombiano | FDSN `http://sismo.sgc.gov.co:8080` | Red Sismológica Nacional (CM): sismómetros y acelerógrafos |
| EarthScope (antes IRIS) | FDSN `https://service.earthscope.org` | Parte pública de la red CM y redes vecinas (Ecuador, Costa Rica, Puerto Rico, Curazao…) |
| Raspberry Shake | FDSN `https://data.raspberryshake.org` | Sismógrafos ciudadanos (red AM). El servicio no respondió durante la última descarga |
| USGS | FDSN de eventos | Hipocentro, hora de origen y magnitud de referencia |

Si una estación aparece en varias fuentes se usa la primera de la lista.

## Descarga

```bash
python scripts/descargar_10ago.py                       # sismo del 10 de agosto de 2026
python scripts/descargar_10ago.py --evento <id-USGS>    # otro sismo
```

Para cada estación se elige un canal vertical en este orden: HHZ, BHZ, EHZ, SHZ, HNZ, ENZ. Se descartan estaciones con
más del 10 % de datos faltantes entre 30 s antes y 150 s después del origen, o con picos antes del sismo.

## Formato en disco (`datos/10ago/`)

| Archivo | Contenido |
|---|---|
| `RED.ESTACION.mseed` | Velocidad vertical en nm/s, enteros, 100 Hz, miniSEED Steim2 |
| `estaciones.csv` | `id,lat,lon,sensibilidad` (sensibilidad = 1e9 cuentas por m/s) |
| `evento.json` | Origen, hipocentro y magnitud del USGS |
| `resumen_estaciones.csv` | Canal, fuente y distancia al epicentro de cada estación |

## Formato en Kinesis

Cada registro es un miniSEED de 512 bytes (Steim2) con la clave de partición `RED.ESTACION`, para conservar el orden por
estación.

## Licencias y créditos

- Red CM: citar *Servicio Geológico Colombiano (1993), Red Sismológica Nacional de Colombia*, doi:10.7914/SN/CM.
- EarthScope: citar las redes de origen de cada estación.
- Raspberry Shake: incluir *"Data powered by Raspberry Shake"*; su licencia restringe la retransmisión pública en vivo
  sin permiso.
- Los registros no se redistribuyen en este repositorio.
