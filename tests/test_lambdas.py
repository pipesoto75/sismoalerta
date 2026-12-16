"""Lambdas del panel de la charla, contra AWS simulado (moto)."""
import importlib, json, os, sys, time
import boto3
from moto import mock_aws

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "infra", "lambdas"))


def _tablas():
    os.environ.update(AWS_DEFAULT_REGION="us-east-1", CONEXIONES="con", BUS="sismoalerta", CLAVE_ADMIN="secreta")
    boto3.client("dynamodb").create_table(TableName="con", BillingMode="PAY_PER_REQUEST",
                                          KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
                                          AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}])
    boto3.client("events").create_event_bus(Name="sismoalerta")


@mock_aws
def test_reporte_valida_y_guarda_solo_campos_conocidos():
    _tablas()
    conectar = importlib.reload(importlib.import_module("conectar"))
    reportar = importlib.reload(importlib.import_module("reportar"))
    conectar.handler({"requestContext": {"connectionId": "abc123"}}, None)
    cuerpo = {"action": "reporte", "ciudad": "Pereira", "dispositivo": "movil", "navegador": "Chrome", "sonido": True,
              "lat": 4.8133, "lon": -75.6961, "telefono": "3001234567", "nombre": "no se guarda",
              "alerta": {"id": "sa-1", "version": 2, "fase": "confirmada", "retraso_s": 0.12, "segundos": 8.4, "otro": 1}}
    assert reportar.handler({"requestContext": {"connectionId": "abc123"}, "body": json.dumps(cuerpo)}, None)["statusCode"] == 200
    item = boto3.resource("dynamodb").Table("con").get_item(Key={"id": "abc123"})["Item"]
    assert item["ciudad"] == "Pereira" and float(item["lat"]) == 4.81 and "telefono" not in item and "nombre" not in item
    assert set(item["alerta"]) == {"id", "version", "fase", "retraso_s", "segundos", "prueba"}
    # coordenadas fuera de Colombia, ciudad inventada y JSON roto
    malo = {"ciudad": "Narnia", "lat": 40.7, "lon": -74.0}
    reportar.handler({"requestContext": {"connectionId": "abc123"}, "body": json.dumps(malo)}, None)
    item = boto3.resource("dynamodb").Table("con").get_item(Key={"id": "abc123"})["Item"]
    assert "lat" not in item and item["ciudad"] == "Pereira"
    assert reportar.handler({"requestContext": {"connectionId": "abc123"}, "body": "{roto"}, None)["statusCode"] == 400
    assert reportar.handler({"requestContext": {"connectionId": "abc123"}, "body": "x" * 5000}, None)["statusCode"] == 413
    # una conexión que no existe no crea registros
    assert reportar.handler({"requestContext": {"connectionId": "zzz"}, "body": "{}"}, None)["statusCode"] == 410


@mock_aws
def test_admin_exige_clave_y_lista_conexiones():
    _tablas()
    conectar = importlib.reload(importlib.import_module("conectar"))
    admin = importlib.reload(importlib.import_module("admin"))
    conectar.handler({"requestContext": {"connectionId": "conexion-larga-XYZ123"}}, None)
    ev = {"rawPath": "/admin/estado", "requestContext": {"http": {"method": "GET"}}, "headers": {"x-clave-admin": "mala"}}
    t = time.time()
    assert admin.handler(ev, None)["statusCode"] == 401 and time.time() - t >= 0.4
    ev["headers"]["x-clave-admin"] = "secreta"
    r = admin.handler(ev, None)
    datos = json.loads(r["body"])
    assert r["statusCode"] == 200 and datos["conexiones"][0]["id"] == "XYZ123"
    ev = {"rawPath": "/admin/prueba", "requestContext": {"http": {"method": "POST"}}, "headers": {"x-clave-admin": "secreta"}}
    assert json.loads(admin.handler(ev, None)["body"])["enviada"] is True
