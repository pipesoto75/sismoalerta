"""Ingesta en vivo (contenedor en ECS Fargate): SeedLink -> Kinesis Data Streams.

Variables de entorno: SEEDLINK (host:puerto), SELECTORES ("CM_PER:HHZ,CM_BAR2:HHZ"), STREAM.
Además archiva cada hora un miniSEED por estación en S3 si se define BUCKET (sin Firehose).
"""
import io, os, time, logging
from collections import defaultdict
import boto3
from obspy import Stream
from obspy.clients.seedlink.easyseedlink import EasySeedLinkClient
from .formato import a_miniseed

log = logging.getLogger("ingesta")


class Ingesta(EasySeedLinkClient):
    def __init__(self, servidor, stream, bucket=None):
        super().__init__(servidor, autoconnect=False)
        self.conn.timeout = 30          # obspy 1.5 lo deja en None y la conexión falla ("float < NoneType")
        self.connect()
        self.kin = boto3.client("kinesis"); self.s3 = boto3.client("s3") if bucket else None
        self.stream, self.bucket = stream, bucket
        self.archivo = defaultdict(Stream); self.hora = int(time.time() // 3600)

    def on_data(self, tr):
        s = tr.stats; key = f"{s.network}.{s.station}"
        datos = a_miniseed(s.network, s.station, s.location, s.channel, s.starttime.timestamp, s.sampling_rate, tr.data)
        self.kin.put_record(StreamName=self.stream, Data=datos, PartitionKey=key)
        if self.s3:
            self.archivo[key] += tr
            h = int(time.time() // 3600)
            if h != self.hora:
                self._archivar(); self.hora = h

    def _archivar(self):
        for key, st in self.archivo.items():
            st.merge(method=1); buf = io.BytesIO(); st.write(buf, format="MSEED")
            t = st[0].stats.starttime
            self.s3.put_object(Bucket=self.bucket, Key=f"archivo/{t.strftime('%Y/%m/%d/%H')}/{key}.mseed", Body=buf.getvalue())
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
