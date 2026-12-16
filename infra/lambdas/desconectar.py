import os
import boto3

tabla = boto3.resource("dynamodb").Table(os.environ["CONEXIONES"])


def handler(event, context):
    tabla.delete_item(Key={"id": event["requestContext"]["connectionId"]})
    return {"statusCode": 200}
