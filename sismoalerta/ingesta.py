"""Ingesta en vivo (contenedor en ECS Fargate): SeedLink -> Kinesis Data Streams.

Variables de entorno: SEEDLINK (host:puerto), SELECTORES ("CM_PER:HHZ,CM_BAR2:HHZ"), STREAM.
Además archiva cada hora un miniSEED por estación en S3 si se define BUCKET (sin Firehose).

Cómo se ganan segundos aquí (19 de diciembre):
- El registro miniSEED de 512 bytes que llega por SeedLink se reenvía tal cual. Antes se decodificaba con ObsPy y se
  volvía a codificar en Steim2, unos milisegundos por paquete sin ningún beneficio.
- El hilo que lee SeedLink nunca espera a Kinesis: deja cada registro en una cola y otro hilo los envía en lotes con
  PutRecords (hasta 500 por llamada). Antes cada paquete esperaba su propio PutRecord (~20–40 ms). En calma no se
  nota, pero en un sismo fuerte la señal se comprime peor, los paquetes se llenan mucho más rápido y la ingesta se
  atrasaba justo cuando más importa.
- Cada minuto registra la latencia de la fuente por estación (llegada a la ingesta − última muestra del registro):
  es el retraso que ya trae el dato antes de entrar a AWS.
"""
import calendar, io, os, queue, struct, threading, time, logging
from collections import defaultdict
import boto3
from botocore.config import Config
from obspy.clients.seedlink.easyseedlink import EasySeedLinkClient
from obspy.clients.seedlink.slpacket import SLPacket

log = logging.getLogger("ingesta")
LOTE_MAX = 500            # límite de PutRecords
ESPERA_LOTE_S = 0.02      # tras el primer registro se esperan 20 ms por si llegan más (en calma casi nunca)


def cabecera(reg: bytes):
    """(clave 'RED.EST', fin del registro en epoch s) leyendo solo la cabecera fija de 48 bytes del miniSEED 2.
    Devuelve None si el registro no se puede leer: se reenvía igual, el detector lo decodifica con ObsPy."""
    try:
        sta = reg[8:13].decode("ascii").strip(); red = reg[18:20].decode("ascii").strip()
        anio, dia = struct.unpack(">HH", reg[20:24])
        orden = ">"
        if not (1900 <= anio <= 2100 and 1 <= dia <= 366):        # cabecera little-endian
            orden = "<"; anio, dia = struct.unpack("<HH", reg[20:24])
        h, m, s = reg[24], reg[25], reg[26]
        frac, = struct.unpack(orden + "H", reg[28:30])
        n, fac, mult = struct.unpack(orden + "Hhh", reg[30:36])
        if fac > 0 and mult > 0: fs = fac * mult
        elif fac > 0 > mult: fs = -fac / mult
        elif fac < 0 < mult: fs = -mult / fac
        elif fac < 0 and mult < 0: fs = 1 / (fac * mult)
        else: return None
        t0 = calendar.timegm((anio, 1, 1, 0, 0, 0)) + (dia - 1) * 86400 + h * 3600 + m * 60 + s + frac / 1e4
        return f"{red}.{sta}", t0 + max(n - 1, 0) / fs
    except Exception:  # noqa: BLE001
        return None


class Enviador(threading.Thread):
    """Envía a Kinesis en lotes, sin frenar la lectura de SeedLink. Reintenta solo lo que Kinesis rechazó."""

    def __init__(self, kin, stream):
        super().__init__(daemon=True, name="enviador")
        self.kin, self.stream, self.cola = kin, stream, queue.Queue(maxsize=50_000)
        self.enviados = self.fallidos = 0

    def poner(self, clave, datos):
        try:
            self.cola.put_nowait((clave, datos))
        except queue.Full:                      # Kinesis caído por minutos: se descarta lo más viejo, no lo nuevo
            try: self.cola.get_nowait()
            except queue.Empty: pass
            self.cola.put_nowait((clave, datos))

    def run(self):
        pendientes = []
        while True:
            if not pendientes:
                pendientes.append(self.cola.get())
                time.sleep(ESPERA_LOTE_S)
            while len(pendientes) < LOTE_MAX:
                try: pendientes.append(self.cola.get_nowait())
                except queue.Empty: break
            try:
                r = self.kin.put_records(StreamName=self.stream,
                                         Records=[{"Data": d, "PartitionKey": k} for k, d in pendientes])
            except Exception:  # noqa: BLE001 — red o límite: se reintenta el lote completo
                log.exception("put_records"); time.sleep(0.2); continue
            if r.get("FailedRecordCount"):
                quedan = [p for p, x in zip(pendientes, r["Records"]) if "ErrorCode" in x]
                self.enviados += len(pendientes) - len(quedan); self.fallidos += len(quedan)
                pendientes = quedan; time.sleep(0.05)
            else:
                self.enviados += len(pendientes); pendientes = []


class Ingesta(EasySeedLinkClient):
    def __init__(self, servidor, stream, bucket=None):
        super().__init__(servidor, autoconnect=False)
        self.conn.timeout = 30          # obspy 1.5 lo deja en None y la conexión falla ("float < NoneType")
        self.connect()
        cfg = Config(retries={"max_attempts": 2, "mode": "standard"}, connect_timeout=3, read_timeout=5, tcp_keepalive=True)
        self.enviador = Enviador(boto3.client("kinesis", config=cfg), stream); self.enviador.start()
        self.s3 = boto3.client("s3") if bucket else None
        self.bucket = bucket
        self.archivo = defaultdict(list); self.hora = int(time.time() // 3600)
        self.latencias = defaultdict(list); self._informe = time.time()

    def run(self):
        """Como EasySeedLinkClient.run, pero entrega el registro miniSEED crudo (sin decodificar)."""
        if not len(self.conn.streams):
            raise RuntimeError("No hay estaciones seleccionadas")
        while True:
            p = self.conn.collect()
            if p == SLPacket.SLTERMINATE:
                break
            if p == SLPacket.SLERROR or not isinstance(p, SLPacket):
                continue
            if p.get_type() in (SLPacket.TYPE_SLINF, SLPacket.TYPE_SLINFT):
                continue
            self.on_registro(bytes(p.msrecord))

    def on_registro(self, reg: bytes):
        ahora = time.time()
        cab = cabecera(reg)
        clave = cab[0] if cab else "sin-cabecera"
        self.enviador.poner(clave, reg)
        if cab:
            self.latencias[clave].append(ahora - cab[1])
        if self.s3:
            self.archivo[clave].append(reg)
            h = int(ahora // 3600)
            if h != self.hora:
                self._archivar(); self.hora = h
        if ahora - self._informe > 60:
            self._informe = ahora
            med = sorted((sorted(v)[len(v) // 2], k) for k, v in self.latencias.items() if v)
            if med:
                todas = sorted(x for x, _ in med)
                log.warning("LATENCIA_FUENTE estaciones=%d mediana=%.1fs mejor=%s %.1fs peor=%s %.1fs enviados=%d fallidos=%d cola=%d",
                            len(med), todas[len(todas) // 2], med[0][1], med[0][0], med[-1][1], med[-1][0],
                            self.enviador.enviados, self.enviador.fallidos, self.enviador.cola.qsize())
            self.latencias.clear()

    def _archivar(self):
        from obspy import read
        for clave, regs in self.archivo.items():
            try:
                st = read(io.BytesIO(b"".join(regs)), format="MSEED"); st.merge(method=1)
                buf = io.BytesIO(); st.write(buf, format="MSEED")
                t = st[0].stats.starttime
                self.s3.put_object(Bucket=self.bucket, Key=f"archivo/{t.strftime('%Y/%m/%d/%H')}/{clave}.mseed", Body=buf.getvalue())
            except Exception:  # noqa: BLE001
                log.exception("archivo %s", clave)
        self.archivo.clear()


def main():
    logging.basicConfig(level=logging.INFO)
    c = Ingesta(os.environ["SEEDLINK"], os.environ["STREAM"], os.environ.get("BUCKET"))
    for sel in os.environ["SELECTORES"].split(","):
        net_sta, cha = sel.split(":")
        net, sta = net_sta.split("_", 1)
        c.select_stream(net, sta, cha)
    c.run()


if __name__ == "__main__":
    main()
