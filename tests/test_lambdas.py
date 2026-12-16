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
    assert item["ciudad"] == "Pereira" and float(item["lat"]) == 4.8 and float(item["lon"]) == -75.7 and "telefono" not in item and "nombre" not in item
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


@mock_aws
def test_simulacro_valida_y_programa_el_origen():
    _tablas()
    admin = importlib.reload(importlib.import_module("admin"))
    v = {"v": 1, "t": 12.5, "preliminar": True, "lat": 4.9, "lon": -76.3, "prof": None, "mag": None, "n": 1,
         "cuenta": {"Pereira": 9.1, "Narnia": 3}}
    cuerpo = {"lat": 4.86, "lon": -76.26, "prof": 116, "mag": 7.4, "nombre": "Prueba", "versiones": [v], "extra": "x"}
    ev = {"rawPath": "/admin/simulacro", "requestContext": {"http": {"method": "POST"}}, "headers": {"x-clave-admin": "secreta"},
          "body": json.dumps(cuerpo)}
    t = time.time()
    r = json.loads(admin.handler(ev, None)["body"])
    assert r["enviado"] is True and r["id"].startswith("simulacro-") and 1.5 < r["origen"] - t < 3
    d = admin.validar_simulacro(cuerpo)
    assert "extra" not in d and d["versiones"][0]["cuenta"] == {"Pereira": 9.1}
    cuerpo["mag"] = 15
    ev["body"] = json.dumps(cuerpo)
    assert admin.handler(ev, None)["statusCode"] == 400


@mock_aws
def test_repeticion_del_10_de_agosto():
    _tablas()
    admin = importlib.reload(importlib.import_module("admin"))
    t = time.time()
    d = admin.validar_simulacro({"repeticion": "10ago", "antes": 60})
    assert d["repeticion"] == "10ago" and d["versiones"] == [] and d["mag"] == 7.4 and d["id"].startswith("repeticion-")
    assert 61 < d["origen"] - t < 63
    for malo in ({"repeticion": "otro"}, {"repeticion": "10ago", "antes": 5000}):
        try:
            admin.validar_simulacro(malo); assert False
        except ValueError:
            pass
