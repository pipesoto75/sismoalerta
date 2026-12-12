"""Codificación de las señales que viajan por Kinesis: registros miniSEED de 512 bytes."""
import io
import numpy as np
from obspy import Stream, Trace, UTCDateTime, read


def a_miniseed(red, est, loc, cha, t0, fs, cuentas) -> bytes:
    tr = Trace(np.asarray(cuentas, dtype=np.int32))
    tr.stats.update(dict(network=red, station=est, location=loc, channel=cha,
                         starttime=UTCDateTime(t0), sampling_rate=fs))
    buf = io.BytesIO()
    Stream([tr]).write(buf, format="MSEED", reclen=512, encoding="STEIM2")
    return buf.getvalue()


def de_miniseed(datos: bytes):
    """Devuelve una lista de (id 'RED.EST', canal, t0, fs, muestras en cuentas)."""
    out = []
    for tr in read(io.BytesIO(datos), format="MSEED"):
        s = tr.stats
        out.append((f"{s.network}.{s.station}", s.channel, float(s.starttime.timestamp),
                    float(s.sampling_rate), tr.data.astype(float)))
    return out


def clave(id_est):
    return id_est   # partición por estación: conserva el orden de cada estación
