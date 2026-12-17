"""Recibe SismoDetectado desde EventBridge y lo envía a todas las conexiones WebSocket abiertas."""
import json, os
from concurrent.futures import ThreadPoolExecutor
import boto3

tabla = boto3.resource("dynamodb").Table(os.environ["CONEXIONES"])
api = boto3.client("apigatewaymanagementapi", endpoint_url=os.environ["ENDPOINT"])


def handler(event, context):
    # un sismo detectado (o de prueba) se difunde como "sismo"; un simulacro del panel, como "simulacro"
    tipo = "simulacro" if event.get("detail-type") == "Simulacro" else "sismo"
    if tipo == "simulacro" and event["detail"].get("abortar") is True:
        tipo = "abortar"                      # el panel detiene el simulacro en curso en todos los teléfonos
    msg = json.dumps({"tipo": tipo, "ruta": "respaldo", **event["detail"]}).encode()
    ids, kw = [], {"ProjectionExpression": "id"}
    while True:
        r = tabla.scan(**kw); ids += [i["id"] for i in r["Items"]]
        if "LastEvaluatedKey" not in r: break
        kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]

    def enviar(cid):
        try:
            api.post_to_connection(ConnectionId=cid, Data=msg); return 1
        except api.exceptions.GoneException:
            tabla.delete_item(Key={"id": cid}); return 0
        except Exception:
            return 0

    with ThreadPoolExecutor(max_workers=32) as ex:
        enviados = sum(ex.map(enviar, ids))
    print(json.dumps({"conexiones": len(ids), "enviados": enviados, "id": event["detail"].get("id")}))
    return {"enviados": enviados}
