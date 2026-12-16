import os, time
import boto3

tabla = boto3.resource("dynamodb").Table(os.environ["CONEXIONES"])


def handler(event, context):
    cid = event["requestContext"]["connectionId"]
    tabla.put_item(Item={"id": cid, "desde": int(time.time()), "expira": int(time.time()) + 3 * 3600})
    return {"statusCode": 200}
