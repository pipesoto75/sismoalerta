"""¿Qué estaciones de Colombia y alrededores transmiten EN VIVO y en abierto ahora mismo?

    python scripts/probar_vivo.py            # consulta los servidores y escribe datos/vivo/estaciones_vivo.csv
    python scripts/probar_vivo.py --escuchar 90   # escucha más tiempo en EarthScope (por defecto 45 s)

Consulta los servidores SeedLink públicos (sin clave) y cruza la lista con las coordenadas de cada estación
(servicio FDSN de cada centro de datos). Se queda con las que están dentro del recuadro de Colombia y vecinos
(lat −5…14, lon −82…−66) y que tienen componente vertical (HHZ, BHZ, EHZ, HNZ o SHZ).

Fuentes abiertas que se prueban:
  * EarthScope (antes IRIS): rtserve.earthscope.org:18000 — retransmite parte de la red CM del SGC, Ecuador (EC),
    red mundial (IU, II, CU) y otras.
  * GEOFON (GFZ, Alemania): geofon.gfz-potsdam.de:18000 — algunas estaciones del Caribe y Suramérica.
  * GeoShake (red ciudadana): seedlink.geoshake.org:18000.
Raspberry Shake NO tiene un SeedLink central gratuito (su transmisión en tiempo real es un servicio pago), así que
no se incluye. El SeedLink del SGC (sismo.sgc.gov.co:18000) no es público.
"""
import argparse, csv, io, os, sys, time, urllib.request
from collections import defaultdict

CAJA = (-5.0, 14.0, -82.0, -66.0)
VERTICALES = ("HHZ", "BHZ", "EHZ", "HNZ", "SHZ")
SERVIDORES = [
    ("EarthScope", "rtserve.earthscope.org", 18000, "https://service.earthscope.org/fdsnws/station/1/query"),
    ("GEOFON", "geofon.gfz-potsdam.de", 18000, "https://geofon.gfz-potsdam.de/fdsnws/station/1/query"),
    ("GeoShake", "seedlink.geoshake.org", 18000, "https://api.geoshake.org/fdsnws/station/1/query"),
]


def coordenadas(url_fdsn: str) -> dict[tuple[str, str], tuple[float, float, str]]:
    """(red, estación) -> (lat, lon, nombre) de las estaciones activas en el recuadro."""
    q = (f"{url_fdsn}?minlat={CAJA[0]}&maxlat={CAJA[1]}&minlon={CAJA[2]}&maxlon={CAJA[3]}"
         f"&level=station&format=text&endafter={time.strftime('%Y-%m-%d')}")
    try:
        with urllib.request.urlopen(q, timeout=30) as r:
            texto = r.read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        print(f"   (sin lista de estaciones: {e})")
        return {}
    out = {}
    for fila in csv.reader(io.StringIO(texto), delimiter="|"):
        if not fila or fila[0].lstrip().startswith("#") or len(fila) < 6:
            continue
        out[(fila[0].strip(), fila[1].strip())] = (float(fila[2]), float(fila[3]), fila[5].strip())
    return out


def flujos(host: str, puerto: int) -> dict[tuple[str, str], set[str]]:
    """(red, estación) -> canales que el servidor está transmitiendo ahora."""
    from obspy.clients.seedlink.basic_client import Client
    c = Client(host, puerto, timeout=30)
    info = c.get_info(level="channel", cache=False)
    out: dict[tuple[str, str], set[str]] = defaultdict(set)
    for red, est, _loc, cha in info:
        out[(red, est)].add(cha)
    return out


def escuchando(host: str, puerto: int, estaciones, segundos: int) -> dict[tuple[str, str], tuple[set[str], list[float]]]:
    """Para servidores que no responden a la consulta INFO (EarthScope): se pide la componente vertical de cada
    estación del recuadro y se anota cuáles mandan datos en `segundos`, y con qué retraso."""
    import threading
    from obspy.clients.seedlink.easyseedlink import create_client
    llegaron: dict[tuple[str, str], tuple[set[str], list[float]]] = {}

    def llega(tr):
        k = (tr.stats.network, tr.stats.station)
        canales, retrasos = llegaron.setdefault(k, (set(), []))
        canales.add(tr.stats.channel)
        retrasos.append(time.time() - tr.stats.endtime.timestamp)

    cli = create_client(f"{host}:{puerto}", on_data=llega)
    for red, est in estaciones:
        for sel in ("?HZ", "HNZ"):
            try:
                cli.select_stream(red, est, sel)
            except Exception:  # noqa: BLE001
                pass
    hilo = threading.Thread(target=cli.run, daemon=True)
    hilo.start()
    print(f"   escuchando {segundos} s a {len(estaciones)} estaciones del recuadro…")
    time.sleep(segundos)
    try:
        cli.close()
    except Exception:  # noqa: BLE001
        pass
    return llegaron


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--escuchar", type=int, default=45, help="segundos de escucha en servidores sin lista (EarthScope)")
    a = ap.parse_args()
    filas = []
    for nombre, host, puerto, fdsn in SERVIDORES:
        print(f"== {nombre} ({host}:{puerto})")
        coords = coordenadas(fdsn)
        try:
            vivos = flujos(host, puerto)
        except Exception as e:  # noqa: BLE001
            print(f"   la consulta de la lista no funcionó ({type(e).__name__}); pruebo escuchando directamente")
            if not coords:
                print("   sin lista de estaciones del recuadro: no se puede probar")
                continue
            try:
                oidas = escuchando(host, puerto, list(coords), max(30, a.escuchar or 45))
            except Exception as e2:  # noqa: BLE001
                print(f"   no responde: {e2}")
                continue
            vivos = {k: v[0] for k, v in oidas.items()}
            for k, (_c, r) in oidas.items():
                r.sort()
                print(f"   {k[0]}.{k[1]:<8} retraso mediano {r[len(r) // 2]:5.1f} s")
        n = 0
        for (red, est), canales in sorted(vivos.items()):
            if (red, est) not in coords:
                continue
            vert = [c for c in VERTICALES if c in canales]
            if not vert:
                continue
            lat, lon, sitio = coords[(red, est)]
            filas.append({"fuente": nombre, "servidor": f"{host}:{puerto}", "red": red, "estacion": est,
                          "canal": vert[0], "lat": lat, "lon": lon, "sitio": sitio})
            n += 1
        print(f"   {len(vivos)} estaciones transmitiendo en total; {n} en Colombia y alrededores con componente vertical")
    if not filas:
        print("No se encontró ninguna estación (¿sin internet o puertos 18000 bloqueados por la red?).")
        return 1
    os.makedirs("datos/vivo", exist_ok=True)
    with open("datos/vivo/estaciones_vivo.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(filas[0]))
        w.writeheader(); w.writerows(filas)
    print("\nRed  Estación  Canal  Lat      Lon       Fuente      Sitio")
    for x in sorted(filas, key=lambda r: (r["red"] != "CM", r["red"], r["estacion"])):
        print(f"{x['red']:<4} {x['estacion']:<9} {x['canal']:<5}  {x['lat']:>7.3f}  {x['lon']:>8.3f}  {x['fuente']:<10}  {x['sitio'][:40]}")
    por_red = defaultdict(int)
    for x in filas:
        por_red[x["red"]] += 1
    print(f"\nTotal: {len(filas)} estaciones · " + ", ".join(f"{k}: {v}" for k, v in sorted(por_red.items(), key=lambda kv: -kv[1])))
    print("Guardado en datos/vivo/estaciones_vivo.csv")

    return 0


if __name__ == "__main__":
    sys.exit(main())
