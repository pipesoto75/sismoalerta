"""Servicio de detección (contenedor de larga duración en ECS Fargate).

Lee todos los shards de Kinesis, mantiene el estado del detector en memoria y, cuando
asocia un sismo, publica en EventBridge y lo registra en DynamoDB.

Variables de entorno: STREAM, BUS (EventBridge), TABLA (DynamoDB), ESTACIONES (CSV), AWS_REGION.
"""
import json, logging, os, time
from decimal import Decimal
import boto3
from . import estaciones as E
from .detector import Detector
from .asociador import Asociador
from .formato import de_miniseed

log = logging.getLogger("detector")
SONDEO_S = 0.2     # GetRecords admite 5 lecturas por segundo y por shard


class Servicio:
    def __init__(self, stream, bus, tabla, ruta_estaciones, region=None, reloj=time.time):
        self.kin = boto3.client("kinesis", region_name=region)
        self.ev = boto3.client("events", region_name=region)
        self.ddb = boto3.resource("dynamodb", region_name=region).Table(tabla) if tabla else None
        self.stream, self.bus, self.reloj = stream, bus, reloj
        coords, self.sens = E.cargar(ruta_estaciones)
        self.det, self.asoc = Detector(coords), Asociador(coords)
        self.iters = {}

    def _iniciar_iteradores(self, tipo="LATEST"):
        for sh in self.kin.list_shards(StreamName=self.stream)["Shards"]:
            self.iters[sh["ShardId"]] = self.kin.get_shard_iterator(
                StreamName=self.stream, ShardId=sh["ShardId"], ShardIteratorType=tipo)["ShardIterator"]

    def procesar_registro(self, datos: bytes):
        nuevas = []
        for id_est, cha, t0, fs, cuentas in de_miniseed(datos):
            if not cha.endswith("Z") or id_est not in self.sens:
                continue
            nuevas += self.det.procesar(id_est, t0, fs, cuentas / self.sens[id_est])
        return nuevas

    def ciclo(self):
        nuevas = []
        for sh, it in list(self.iters.items()):
            r = self.kin.get_records(ShardIterator=it, Limit=1000)
            self.iters[sh] = r["NextShardIterator"]
            for rec in r["Records"]:
                nuevas += self.procesar_registro(rec["Data"])
        ahora = self.reloj()
        activas = [k for k, e in self.det.estado.items() if e.t_fin is not None and ahora - e.t_fin < 15]
        cambios = self.asoc.agregar(nuevas, ahora, activas=activas)
        for s in cambios:
            self.publicar(s.a_dict(), ahora)
        return cambios[-1] if cambios else None

    def publicar(self, sismo, ahora):
        sismo = dict(sismo, latencia_desde_origen_s=round(ahora - sismo["origen"], 2), oficial=False,
                     aviso="Prototipo académico. La información oficial es la del SGC y la UNGRD.")
        self.ev.put_events(Entries=[dict(Source="sismoalerta.detector", DetailType="SismoDetectado",
                                         Detail=json.dumps(sismo), EventBusName=self.bus)])
        if self.ddb is not None:
            item = json.loads(json.dumps(sismo), parse_float=Decimal)
            item["pk"], item["sk"] = sismo["id"], f"v{sismo['version']:04d}"
            self.ddb.put_item(Item=item)
        # métrica en formato EMF: CloudWatch la convierte en métrica sin llamadas extra
        print(json.dumps({"_aws": {"Timestamp": int(ahora * 1000), "CloudWatchMetrics": [{
            "Namespace": "SismoAlerta", "Dimensions": [[]],
            "Metrics": [{"Name": "LatenciaAlertaS", "Unit": "Seconds"}]}]},
            "LatenciaAlertaS": sismo["latencia_desde_origen_s"], "id": sismo["id"], "version": sismo["version"]}))
        log.warning("SISMO %s v%d M%s %.2f,%.2f", sismo["id"], sismo["version"], sismo["magnitud"], sismo["lat"], sismo["lon"])

    def correr(self, tipo="LATEST"):
        self._iniciar_iteradores(tipo)
        while True:
            t = time.time(); self.ciclo()
            time.sleep(max(0.0, SONDEO_S - (time.time() - t)))


def main():
    logging.basicConfig(level=logging.INFO)
    Servicio(os.environ["STREAM"], os.environ.get("BUS", "default"), os.environ.get("TABLA"),
             os.environ.get("ESTACIONES", "datos/estaciones.csv")).correr()


if __name__ == "__main__":
    main()
