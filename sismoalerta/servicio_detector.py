"""Servicio de detección (contenedor de larga duración en ECS Fargate).

Lee todos los shards de Kinesis, mantiene el estado del detector en memoria y, cuando
asocia un sismo, publica en EventBridge y lo registra en DynamoDB.

Variables de entorno: STREAM, BUS (EventBridge), TABLA (DynamoDB), ESTACIONES (CSV), AWS_REGION.
Ruta rápida opcional: CONEXIONES (tabla DynamoDB de conexiones) y WS_ENDPOINT (URL de gestión del WebSocket).
Con ellas, el detector envía la alerta directo a los navegadores, sin pasar por EventBridge ni Lambda
(ahorra ~0,3–0,6 s, incluido el arranque en frío de Lambda). EventBridge sigue recibiendo todo para los demás canales.
"""
import json
import numpy as np, logging, os, time
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import boto3
from . import estaciones as E
from .detector import Detector
from . import intensidad
from .asociador import Asociador
from .formato import de_miniseed

log = logging.getLogger("detector")


def _sin_nan(x):
    """Reemplaza NaN e infinitos por None en todo el mensaje (JSON estricto)."""
    if isinstance(x, float):
        return None if x != x or x in (float("inf"), float("-inf")) else x
    if isinstance(x, dict):
        return {k: _sin_nan(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_sin_nan(v) for v in x]
    return x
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
        self.pool = ThreadPoolExecutor(max_workers=64)
        self.conexiones, self.ws, self._ids, self._ids_t = None, None, [], 0.0
        if os.environ.get("CONEXIONES") and os.environ.get("WS_ENDPOINT"):
            self.conexiones = boto3.resource("dynamodb", region_name=region).Table(os.environ["CONEXIONES"])
            self.ws = boto3.client("apigatewaymanagementapi", endpoint_url=os.environ["WS_ENDPOINT"], region_name=region)
        self.ultimo_latido = 0.0
        # modo de operación: "demo" (réplicas del 10 de agosto) o "vivo" (estaciones públicas por SeedLink). Se lee de
        # SSM cada 30 s, así se cambia sin redesplegar (scripts/vivo.sh)
        self.modo, self._modo_t = "demo", 0.0
        self.ssm = boto3.client("ssm", region_name=region) if os.environ.get("PARAM_MODO") else None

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

    # ---------- ruta rápida al WebSocket
    def _ids_conexiones(self):
        if self.conexiones is None:
            return []
        if time.time() - self._ids_t > 5.0:          # caché de 5 s: no consultar DynamoDB en plena alerta
            ids, kw = [], {"ProjectionExpression": "id"}
            while True:
                r = self.conexiones.scan(**kw); ids += [i["id"] for i in r["Items"]]
                if "LastEvaluatedKey" not in r: break
                kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]
            self._ids, self._ids_t = ids, time.time()
        return self._ids

    def _difundir(self, msg: dict):
        if self.ws is None:
            return 0
        datos = json.dumps(msg).encode()

        def uno(cid):
            try:
                self.ws.post_to_connection(ConnectionId=cid, Data=datos); return 1
            except Exception:
                return 0
        return sum(self.pool.map(uno, self._ids_conexiones()))

    def reloj_datos(self, ahora):
        """Hasta dónde llegan los datos ya procesados: percentil 80 del fin de los paquetes recientes (robusto a una
        estación con la hora adelantada o muy atrasada), nunca más adelante que el reloj."""
        fines = [e.t_fin for e in self.det.estado.values() if e.t_fin is not None and ahora - e.t_fin < 60]
        if not fines:
            return ahora
        return min(ahora, float(np.percentile(fines, 80)))

    def actualizar_modo(self, ahora):
        if self.ssm is None or ahora - self._modo_t < 30:
            return
        self._modo_t = ahora
        try:
            m = self.ssm.get_parameter(Name=os.environ["PARAM_MODO"])["Parameter"]["Value"].strip()
        except Exception:  # noqa: BLE001 — si SSM falla se conserva el modo anterior
            log.exception("modo")
            return
        if m in ("demo", "vivo") and m != self.modo:
            log.warning("MODO %s -> %s", self.modo, m)
            self.modo = m
        self.asoc.preliminar_activa = self.modo != "vivo"

    def latido(self, ahora):
        """Cada 5 s: hora del servidor (para que el cliente corrija su reloj) y salud de la red."""
        if ahora - self.ultimo_latido < 5.0 or self.ws is None:
            return
        self.ultimo_latido = ahora
        lat = [ahora - e.t_fin for e in self.det.estado.values() if e.t_fin is not None and ahora - e.t_fin < 60]
        self.pool.submit(self._difundir, {"tipo": "latido", "hora_servidor": ahora, "estaciones_activas": len(lat), "modo": self.modo,
                                          "latencia_datos_mediana_s": round(float(sorted(lat)[len(lat) // 2]), 2) if lat else None})

    def intensidades(self, ahora, t_datos):
        """Intensidad instrumental de cada estación para el mapa en vivo (como GlobalQuake o JQuake).
        Cada segundo si alguna estación pasa de intensidad 2,5; si no, cada 5 s. Nunca retrasa una alerta:
        se envía por el mismo grupo de hilos, después de las alertas del ciclo."""
        ultimo = getattr(self, "_ultimo_int", 0.0)
        datos, maximo = {}, 1.0
        for k, e in self.det.estado.items():
            if e.t_fin is None or t_datos - e.t_fin > 15:
                continue
            m = intensidad.mmi(e.pga_pico * 100, e.pgv_pico * 100)
            datos[k] = [round(m * 10), round(e.pga_pico * 100, 2)]
            maximo = max(maximo, m)
        if ahora - ultimo < (1.0 if maximo >= 2.5 else 5.0) or self.ws is None:
            return
        self._ultimo_int = ahora
        for e in self.det.estado.values():
            e.pga_pico = e.pgv_pico = 0.0
        self.pool.submit(self._difundir, {"tipo": "estaciones", "t": round(t_datos, 2), "e": datos})

    def ciclo(self):
        t_ini = time.time(); n_reg = 0
        nuevas = []
        for sh, it in list(self.iters.items()):
            r = self.kin.get_records(ShardIterator=it, Limit=1000)
            self.iters[sh] = r["NextShardIterator"]
            for rec in r["Records"]:
                nuevas += self.procesar_registro(rec["Data"]); n_reg += 1
        ahora = self.reloj()
        t_datos = self.reloj_datos(ahora)
        activas = [k for k, e in self.det.estado.items() if e.t_fin is not None and t_datos - e.t_fin < 15]
        # El asociador razona con el tiempo de los DATOS, no con el del reloj: si el detector o la red se atrasan,
        # con el reloj las estaciones "debieron" haber detectado una onda P cuyos datos aún no se procesan, y en la
        # réplica del 16 de diciembre eso canceló el sismo real y descartó la alerta preliminar.
        cambios = self.asoc.agregar(nuevas, t_datos, activas=activas)
        for s in cambios:
            self.publicar(s, ahora)
        self.actualizar_modo(ahora)
        self.latido(ahora)
        try:
            self.intensidades(ahora, t_datos)
        except Exception:
            log.exception("intensidades")
        dur = time.time() - t_ini
        self._stats = getattr(self, "_stats", [0, 0.0, 0.0, time.time()])
        st = self._stats; st[0] += n_reg; st[1] = max(st[1], dur); st[2] += dur
        if time.time() - st[3] > 10:      # cada 10 s: carga del detector, para vigilar que no se atrase
            log.warning("CARGA registros=%d ciclo_max=%.3fs ocupacion=%.0f%%", st[0], st[1], 100 * st[2] / (time.time() - st[3]))
            self._stats = [0, 0.0, 0.0, time.time()]
        for s in cambios:
            log.warning("ALERTA id=%s v%d %s est=%d t_desde_origen=%.1fs", s.id, s.version,
                        "PRELIMINAR" if s.preliminar else ("CANCELADA" if s.cancelado else "red"), len(s.estaciones), ahora - s.origen)
        return cambios[-1] if cambios else None

    def publicar(self, s, ahora):
        """Publica una versión del sismo. Cada canal falla por separado: un error en el catálogo o en EventBridge
        no puede impedir que la alerta llegue a los navegadores (en la réplica del 16 de diciembre, la profundidad
        NaN de la alerta preliminar rompió EventBridge y DynamoDB, y la alerta preliminar se perdió)."""
        # la cuenta regresiva se calcula con el reloj real en el momento de publicar (no con el de los datos)
        sismo = dict(s.a_dict(), declarado_en=ahora, segundos_hasta_onda_s=s.cuenta_regresiva(ahora))
        sismo = dict(sismo, latencia_desde_origen_s=round(ahora - sismo["origen"], 2), oficial=False,
                     aviso="Prototipo académico. La información oficial es la del SGC y la UNGRD.")
        sismo = _sin_nan(sismo)
        cuerpo = json.dumps(sismo, allow_nan=False)        # JSON estricto: los navegadores rechazan NaN
        # 1) ruta rápida: directo a los navegadores, en paralelo con todo lo demás
        self.pool.submit(self._difundir, {"tipo": "sismo", "ruta": "directa", **sismo})
        # 2) EventBridge (otros canales y la Lambda de difusión como respaldo)
        try:
            self.ev.put_events(Entries=[dict(Source="sismoalerta.detector", DetailType="SismoDetectado",
                                             Detail=cuerpo, EventBusName=self.bus)])
        except Exception:
            log.exception("EventBridge falló para %s v%d", sismo["id"], sismo["version"])
        # 3) catálogo en DynamoDB
        if self.ddb is not None:
            try:
                item = json.loads(cuerpo, parse_float=Decimal)
                item["pk"], item["sk"] = sismo["id"], f"v{sismo['version']:04d}"
                self.ddb.put_item(Item=item)
            except Exception:
                log.exception("DynamoDB falló para %s v%d", sismo["id"], sismo["version"])
        # métrica en formato EMF: CloudWatch la convierte en métrica sin llamadas extra
        print(json.dumps({"_aws": {"Timestamp": int(ahora * 1000), "CloudWatchMetrics": [{
            "Namespace": "SismoAlerta", "Dimensions": [[]],
            "Metrics": [{"Name": "LatenciaAlertaS", "Unit": "Seconds"}]}]},
            "LatenciaAlertaS": sismo["latencia_desde_origen_s"], "id": sismo["id"], "version": sismo["version"]}))
        log.warning("SISMO %s v%d M%s %.2f,%.2f", sismo["id"], sismo["version"], sismo["magnitud"], sismo["lat"], sismo["lon"])

    def correr(self, tipo="LATEST"):
        self._iniciar_iteradores(tipo)
        errores = 0
        while True:
            t = time.time()
            try:
                self.ciclo(); errores = 0
            except Exception:
                # robustez: un error puntual (red, iterador vencido) no debe tumbar el detector
                errores += 1
                log.exception("error en el ciclo (%d seguidos)", errores)
                if errores >= 3:
                    self._iniciar_iteradores("LATEST")
                if errores >= 20:
                    raise                      # ECS reinicia la tarea
                time.sleep(min(2.0, 0.2 * errores))
            time.sleep(max(0.0, SONDEO_S - (time.time() - t)))


def main():
    logging.basicConfig(level=logging.INFO)
    Servicio(os.environ["STREAM"], os.environ.get("BUS", "default"), os.environ.get("TABLA"),
             os.environ.get("ESTACIONES", "datos/estaciones.csv")).correr()


if __name__ == "__main__":
    main()
