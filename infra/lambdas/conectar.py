import os, time
import boto3

tabla = boto3.resource("dynamodb").Table(os.environ["CONEXIONES"])


def handler(event, context):
    cid = event["requestContext"]["connectionId"]
    ahora = int(time.time())
    tabla.put_item(Item={"id": cid, "desde": ahora, "visto": ahora, "expira": ahora + 3 * 3600})
    return {"statusCode": 200}
