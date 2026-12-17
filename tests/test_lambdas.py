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
    d = admin.validar_simulacro({"abortar": True, "lat": 999})
    assert d["abortar"] is True and d["id"].startswith("abortar-") and set(d) == {"id", "abortar"}
    for malo in ({"repeticion": "otro"}, {"repeticion": "10ago", "antes": 5000}, {"abortar": "sí"}):
        try:
            admin.validar_simulacro(malo); assert False
        except ValueError:
            pass


def test_catalogo_lee_el_formato_del_sgc_y_cae_al_usgs(monkeypatch):
    import importlib, json as _j
    sis = importlib.reload(importlib.import_module("sismos"))
    texto = ("#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName\n"
             "SGC2026pqrs|2026-08-10T12:34:28.5|4.86|-76.25|116.0|SGC|SGC|SGC|x|Mw|7.4|SGC|San José del Palmar - Chocó, Colombia\n"
             "malo|no-es-fecha|x|y|z|a|b|c|d|e|f|g|h\n")
    def solo_fdsn(url, p, segundos=6):
        if "feed" in url:
            raise TimeoutError
        return texto
    monkeypatch.setattr(sis, "_bajar", solo_fdsn)
    r = sis.handler({"queryStringParameters": {"dias": "500", "mmin": "-3"}}, None)
    d = _j.loads(r["body"])
    assert r["statusCode"] == 200 and d["fuente"] == "Servicio Geológico Colombiano (FDSN)" and d["dias"] == 5 and d["mmin"] == 0   # M<4: máximo 5 días
    assert d["sismos"] == [{"id": "SGC2026pqrs", "t": 1786365268.5, "lat": 4.86, "lon": -76.25, "prof": 116.0, "mag": 7.4,
                            "tipoMag": "Mw", "lugar": "San José del Palmar - Chocó, Colombia"}]

    sis.CACHE.clear()
    def bajar(url, p, segundos=6):
        if "sgc" in url or "seismicportal" in url or url in (sis.EC2_5D, sis.EC2_30D):
            raise TimeoutError
        return _j.dumps({"features": [{"id": "us1", "properties": {"time": 1786365268500, "mag": 7.4, "magType": "mww", "place": "Colombia"},
                                        "geometry": {"coordinates": [-76.26, 4.86, 116.0]}}]})
    monkeypatch.setattr(sis, "_bajar", bajar)
    d = _j.loads(sis.handler({}, None)["body"])
    assert d["fuente"].startswith("USGS") and d["sismos"][0]["mag"] == 7.4

    # con fuente=usgs no se consulta nada más
    sis.CACHE.clear()
    pedidas = []
    def solo_usgs(url, p, segundos=6):
        pedidas.append(url)
        return bajar(url, p, segundos)
    monkeypatch.setattr(sis, "_bajar", solo_usgs)
    d = _j.loads(sis.handler({"queryStringParameters": {"fuente": "usgs"}}, None)["body"])
    assert d["fuente"] == "USGS" and "aviso" not in d and all("usgs" in u for u in pedidas)



def test_catalogo_cae_al_emsc_si_el_sgc_bloquea(monkeypatch):
    import importlib, json as _j
    sis = importlib.reload(importlib.import_module("sismos"))
    emsc = {"type": "FeatureCollection", "features": [
        {"id": "20261216_0000123", "geometry": {"type": "Point", "coordinates": [-75.71, 4.81, -12.0]},
         "properties": {"lat": 4.81, "lon": -75.71, "depth": 12.0, "mag": 3.1, "magtype": "ml", "auth": "SGC",
                        "time": "2026-12-16T03:12:34.5Z", "flynn_region": "CENTRAL COLOMBIA"}},
        {"id": "sin_mag", "geometry": {"coordinates": [-75.0, 4.0, -5.0]}, "properties": {"time": "2026-12-16T01:00:00Z"}}]}
    def bajar(url, p, segundos=6):
        if "sgc" in url:
            raise OSError("HTTP Error 403: Forbidden")
        assert "seismicportal" in url and p["format"] == "json"
        return _j.dumps(emsc)
    monkeypatch.setattr(sis, "_bajar", bajar)
    d = _j.loads(sis.handler({}, None)["body"])
    assert d["fuente"].startswith("EMSC") and len(d["aviso"]) == 2
    assert d["sismos"] == [{"id": "20261216_0000123", "t": 1797390754.5, "lat": 4.81, "lon": -75.71, "prof": 12.0, "mag": 3.1,
                            "tipoMag": "ml", "lugar": "Central Colombia", "agencia": "SGC"}]


def test_catalogo_usa_la_feed_publica_del_sgc(monkeypatch):
    import importlib, json as _j, time as _t
    sis = importlib.reload(importlib.import_module("sismos"))
    ahora = _t.gmtime(_t.time() - 3600)
    utc = _t.strftime("%Y-%m-%d %H:%M", ahora)
    feed = {"type": "FeatureCollection", "features": [
        {"id": "SGC2026a", "geometry": {"coordinates": [4.4185, -76.7934, 36.0]},   # el SGC: [lat, lon, prof]
         "properties": {"mag": 2.5, "magType": "M", "place": "Istmina, Chocó, Colombia", "utcTime": utc, "status": "automatic",
                        "closerTowns": "Sipí (Chocó) 31 km", "felt": 3, "maxPGA": None,
                        "beachBall": "https://xylon.sgc.gov.co/eqevents/x/beachball_small.png"}},
        {"id": "SGC2026b", "geometry": {"coordinates": [-74.98, 3.76, 3.0]},          # por si algún día viene en orden GeoJSON
         "properties": {"mag": 1.0, "magType": "M", "place": "Coyaima, Tolima, Colombia", "utcTime": utc}},
        {"id": "malo", "geometry": {"coordinates": [4.0, -75.0, 5.0]}, "properties": {"mag": 3.0, "utcTime": "ayer",
         "beachBall": "https://evil.example.com/x.png"}}]}
    monkeypatch.setattr(sis, "_bajar", lambda url, p, segundos=6: _j.dumps(feed))
    d = _j.loads(sis.handler({"queryStringParameters": {"dias": "1", "mmin": "0"}}, None)["body"])
    assert d["fuente"] == "Servicio Geológico Colombiano" and "aviso" not in d
    a, b = sorted(d["sismos"], key=lambda x: x["id"])
    assert (a["lat"], a["lon"], a["prof"], a["sentido"], a["estado"]) == (4.418, -76.793, 36.0, 3, "automatic")
    assert a["mecanismo"].startswith("https://xylon.sgc.gov.co/") and a["municipios"].startswith("Sipí")
    assert (b["lat"], b["lon"]) == (3.76, -74.98) and "mecanismo" not in b
