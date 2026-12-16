"""Envía una alerta de PRUEBA a EventBridge, sin sismo, para verificar el WebSocket y la app.

Uso: python scripts/alerta_prueba.py
"""
import json, time, boto3

ahora = time.time()
detalle = {"id": f"prueba-{int(ahora)}", "version": 1, "origen": ahora - 20, "lat": 4.96, "lon": -76.28,
           "prof_km": 100, "magnitud": 6.2, "n_estaciones": 12, "rms_s": 0.4, "declarado_en": ahora,
           "segundos_hasta_onda_s": {"Pereira": 7.1, "Armenia": 9.1, "Manizales": 9.9, "Medellín": 23.6,
                                     "Cali": 24.9, "Bogotá": 40.7},
           "cancelado": False, "oficial": False, "prueba": True,
           "aviso": "PRUEBA. Prototipo académico. La información oficial es la del SGC y la UNGRD."}
r = boto3.client("events").put_events(Entries=[dict(Source="sismoalerta.prueba", DetailType="SismoDetectado",
                                                    Detail=json.dumps(detalle), EventBusName="sismoalerta")])
print("Enviada" if r["FailedEntryCount"] == 0 else r)
