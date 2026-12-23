"""Prueba del servicio de detección contra AWS simulado con moto (sin cuenta real)."""
import os, json, time
import boto3, numpy as np
from moto import mock_aws
from sismoalerta import sintetico as S, estaciones as E
from sismoalerta.formato import a_miniseed
from sismoalerta.servicio_detector import Servicio

T0 = 1_786_000_000.0


@mock_aws
def test_servicio_publica_sismo(tmp_path):
    os.environ["AWS_DEFAULT_REGION"] = "us-east-1"
    kin = boto3.client("kinesis"); kin.create_stream(StreamName="sa", ShardCount=1)
    ddb = boto3.client("dynamodb")
    ddb.create_table(TableName="sismos", BillingMode="PAY_PER_REQUEST",
                     KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
                     AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}, {"AttributeName": "sk", "AttributeType": "S"}])
    est = S.red_sintetica(n=12, semilla=3)
    sens = {k: 1.5e9 for k in est}      # cuentas por m/s, típico de un sismómetro de banda ancha
    ruta = tmp_path / "est.csv"; E.guardar(ruta, est, sens)
    sismo = (T0 + 40, 4.93, -76.17, 90.0, 5.6)
    srv = Servicio("sa", "default", "sismos", str(ruta), region="us-east-1", reloj=lambda: reloj[0])
    srv._iniciar_iteradores("TRIM_HORIZON")
    sen = {k: S.senal(v, sismo, T0, 120.0, semilla=i) for i, (k, v) in enumerate(est.items())}
    reloj = [T0]; publicado = None
    for i in range(0, 12000, 100):           # paquetes de 1 s
        for k, x in sen.items():
            red, sta = k.split(".")
            kin.put_record(StreamName="sa", PartitionKey=k,
                           Data=a_miniseed(red, sta, "00", "HHZ", T0 + i / 100, 100.0, np.round(x[i:i + 100] * sens[k])))
        reloj[0] = T0 + (i + 100) / 100 + 0.2
        s = srv.ciclo(); srv.vaciar()
        if s and publicado is None:
            publicado = s.a_dict()
    assert publicado is not None
    items = boto3.resource("dynamodb").Table("sismos").scan()["Items"]
    assert items and items[0]["oficial"] is False
    assert abs(float(publicado["lat"]) - 4.93) < 0.3 and abs(float(publicado["lon"]) + 76.17) < 0.3


@mock_aws
def test_publica_alerta_preliminar_sin_nan(tmp_path):
    """La alerta preliminar no tiene profundidad (NaN): debe salir como JSON estricto y guardarse en DynamoDB."""
    from sismoalerta.asociador import Sismo
    os.environ["AWS_DEFAULT_REGION"] = "us-east-1"
    boto3.client("kinesis").create_stream(StreamName="sa", ShardCount=1)
    boto3.client("dynamodb").create_table(
        TableName="sismos", BillingMode="PAY_PER_REQUEST",
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
        AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}, {"AttributeName": "sk", "AttributeType": "S"}])
    est = S.red_sintetica(n=6, semilla=3); ruta = tmp_path / "est.csv"; E.guardar(ruta, est, {k: 1e9 for k in est})
    srv = Servicio("sa", "default", "sismos", str(ruta), region="us-east-1", reloj=lambda: T0 + 20)
    s = Sismo("sa-prueba-1", T0, 4.9, -76.3, float("nan"), 0.0, ["CM.PAL"], declarado_en=T0 + 15,
              preliminar=True, cuenta_fija={"Pereira": T0 + 28.0})
    srv.publicar(s, T0 + 20); srv.vaciar()
    item = boto3.resource("dynamodb").Table("sismos").scan()["Items"][0]
    assert item["preliminar"] is True and item["prof_km"] is None
    assert float(item["segundos_hasta_onda_s"]["Pereira"]) == 8.0


@mock_aws
def test_sismo_pequeno_no_avisa_al_publico(tmp_path):
    """Por debajo de la magnitud mínima solo se registra. Si crece, la alerta sale; su cancelación siempre llega."""
    from sismoalerta.asociador import Sismo
    os.environ["AWS_DEFAULT_REGION"] = "us-east-1"
    boto3.client("kinesis").create_stream(StreamName="sa", ShardCount=1)
    est = S.red_sintetica(n=6, semilla=3); ruta = tmp_path / "est.csv"; E.guardar(ruta, est, {k: 1e9 for k in est})
    srv = Servicio("sa", "default", None, str(ruta), region="us-east-1", reloj=lambda: T0 + 20)
    ws, bus = [], []
    srv._difundir = lambda m: ws.append((m["id"], m["version"]))
    srv.ev = type("Ev", (), {"put_events": lambda self, Entries: bus.append(json.loads(Entries[0]["Detail"])["id"])})()

    def pub(id_, version, mag, **kw):
        srv.publicar(Sismo(id_, T0, 4.9, -76.3, 60.0, 0.3, ["A"] * 5, magnitud=mag, version=version, **kw), T0 + 20)
        srv.vaciar(); srv.difusor.submit(lambda: None).result(); time.sleep(0.05)
    pub("chico", 1, 1.8); pub("chico", 2, 2.5); pub("chico", 3, 2.5, cancelado=True)
    assert ws == [] and bus == []
    pub("crece", 1, 3.4); pub("crece", 2, 4.8); pub("crece", 3, 3.9); pub("crece", 4, 3.9, cancelado=True)
    assert sorted(ws) == [("crece", 2), ("crece", 3), ("crece", 4)] and bus == ["crece"] * 3
