"""Pruebas de las optimizaciones de latencia del 19 de diciembre: ingesta sin recodificar y en lotes, paquetes repetidos,
huecos cortos, difusión con muchas conexiones en paralelo."""
import threading, time
import numpy as np
from sismoalerta import sintetico as S
from sismoalerta.detector import Detector
from sismoalerta.formato import a_miniseed, de_miniseed
from sismoalerta.ingesta import Enviador, cabecera

T0 = 1_786_000_000.0
EST = {"SY.S00": (4.8, -75.7)}
SISMO = (T0 + 100.0, 4.9, -75.8, 30.0, 5.5)


def _detecciones(paquetes):
    d = Detector(EST); salida = []
    for t0, x in paquetes:
        salida += d.procesar("SY.S00", t0, 100.0, x)
    return sorted({round(a.tiempo, 2) for a in salida})


def test_paquetes_repetidos_o_solapados_no_cambian_nada():
    x = S.senal(EST["SY.S00"], SISMO, T0, 160.0)
    normal = [(T0 + i / 100, x[i:i + 200]) for i in range(0, x.size, 200)]
    con_repetidos = []
    for i, p in enumerate(normal):
        con_repetidos.append(p)
        if i % 3 == 0:
            con_repetidos.append(p)                                  # el mismo registro dos veces
        if i % 5 == 0 and i:
            j = i * 200 - 50; con_repetidos.append((T0 + j / 100, x[j:j + 100]))   # se solapa con lo ya procesado
    assert _detecciones(normal) == _detecciones(con_repetidos) != []


def test_hueco_corto_la_estacion_vuelve_en_segundos():
    """Un hueco de 3 s a los 85 s: con el reinicio en frío (30 s) la onda P de los 100 s se perdía."""
    x = S.senal(EST["SY.S00"], SISMO, T0, 160.0)
    corte, vuelta = 8500, 8800
    paquetes = [(T0 + i / 100, x[i:min(i + 100, corte)]) for i in range(0, corte, 100)]
    paquetes += [(T0 + i / 100, x[i:i + 100]) for i in range(vuelta, x.size, 100)]
    det = _detecciones(paquetes)
    assert det and abs(det[0] - _detecciones([(T0, x)])[0]) < 0.05


def test_huecos_cortos_en_ruido_no_disparan():
    rng = np.random.default_rng(4)
    for semilla in range(5):
        x = S.senal(EST["SY.S00"], None, T0, 300.0, semilla=semilla)
        paquetes, i = [], 0
        while i < x.size:
            paquetes.append((T0 + i / 100, x[i:i + 100])); i += 100
            if rng.random() < 0.03:
                i += int(rng.uniform(150, 2000))                     # huecos de 1,5 a 20 s
        assert _detecciones(paquetes) == []


def test_cabecera_igual_a_obspy():
    rng = np.random.default_rng(1)
    datos = a_miniseed("CM", "PER", "00", "HHZ", T0 + 0.25, 100.0, rng.normal(0, 2000, 1500).astype(int))
    for i in range(0, len(datos), 512):
        reg = datos[i:i + 512]
        clave, fin = cabecera(reg)
        k, _, t0, fs, x = de_miniseed(reg)[0]
        assert clave == k and abs(fin - (t0 + (len(x) - 1) / fs)) < 1e-6


class KinesisFalso:
    def __init__(self, fallar_primero=0):
        self.lotes, self.fallar = [], fallar_primero

    def put_records(self, StreamName, Records):
        self.lotes.append([r["PartitionKey"] for r in Records])
        if self.fallar:
            self.fallar -= 1
            return {"FailedRecordCount": 1, "Records": [{"ErrorCode": "x"}] + [{"SequenceNumber": "1"}] * (len(Records) - 1)}
        return {"FailedRecordCount": 0, "Records": [{"SequenceNumber": "1"}] * len(Records)}


def test_enviador_agrupa_y_reintenta_solo_lo_fallido():
    kin = KinesisFalso(fallar_primero=1); env = Enviador(kin, "s")
    for i in range(30):
        env.poner(f"CM.E{i}", b"x")
    env.start()
    for _ in range(100):
        if env.enviados == 30: break
        time.sleep(0.02)
    assert env.enviados == 30
    assert len(kin.lotes[0]) == 30 and kin.lotes[1] == ["CM.E0"]    # un lote y luego solo el rechazado


def test_lectura_de_seedlink_no_espera_a_kinesis():
    class Lento(KinesisFalso):
        def put_records(self, **kw):
            time.sleep(0.05); return super().put_records(**kw)
    env = Enviador(Lento(), "s"); env.start()
    t = time.time()
    for i in range(200):
        env.poner("CM.X", b"x")
    assert time.time() - t < 0.05                                    # 200 × PutRecord síncrono serían ~10 s


def test_difusion_en_paralelo_con_muchas_conexiones(monkeypatch, tmp_path):
    """300 conexiones con 30 ms por envío: salen en paralelo (no una tras otra, que serían 9 s) y la cerrada se descarta."""
    import os, boto3
    from moto import mock_aws
    from sismoalerta import estaciones as E
    from sismoalerta.servicio_detector import Servicio
    with mock_aws():
        os.environ["AWS_DEFAULT_REGION"] = "us-east-1"
        boto3.client("kinesis").create_stream(StreamName="sa", ShardCount=1)
        ruta = tmp_path / "e.csv"; E.guardar(ruta, EST, {"SY.S00": 1e9})
        srv = Servicio("sa", "default", None, str(ruta), region="us-east-1")
    activos, maximo, lock = [0], [0], threading.Lock()

    class WS:
        class exceptions:
            class GoneException(Exception): pass

        def post_to_connection(self, ConnectionId, Data):
            with lock:
                activos[0] += 1; maximo[0] = max(maximo[0], activos[0])
            time.sleep(0.03)
            with lock:
                activos[0] -= 1
            if ConnectionId == "c0":
                raise self.exceptions.GoneException()
    srv.ws, srv.conexiones = WS(), object()
    srv._ids, srv._ids_t = [f"c{i}" for i in range(300)], time.time()
    t = time.time(); n = srv._difundir({"tipo": "sismo"}); dur = time.time() - t
    assert n == 299 and dur < 0.3 and maximo[0] >= 64
    assert "c0" not in srv._ids                                      # la conexión cerrada se quita de la lista
