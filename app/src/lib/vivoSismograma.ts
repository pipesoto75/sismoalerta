import vivoDatos from "../data/vivo.json";
import { leerMiniseed, unir, type TrazaContinua } from "./miniseed";

/** Estaciones con datos públicos en tiempo real (EarthScope): canal vertical y sensibilidad (cuentas por m/s). */
export const ESTACIONES_VIVO = vivoDatos as Record<string, { canal: string; sens: number; sitio: string }>;

/** Servicio FDSN de EarthScope (antes IRIS): entrega formas de onda en miniSEED y permite consultas desde el navegador. */
export const URL_DATASELECT = "https://service.earthscope.org/fdsnws/dataselect/1/query";

export const tieneDatosVivo = (id: string) => id in ESTACIONES_VIVO;

/**
 * Los últimos `segundos` de la componente vertical de una estación. EarthScope publica los datos en tiempo real con un
 * retraso de unos segundos a pocos minutos, según la estación.
 */
export async function traerVivo(id: string, segundos = 300, senal?: AbortSignal): Promise<TrazaContinua | null> {
  const e = ESTACIONES_VIVO[id];
  if (!e) return null;
  const [red, est] = id.split(".");
  const loc = e.canal.length === 5 ? e.canal.slice(0, 2) : "*";
  const cha = e.canal.slice(-3);
  const fin = new Date(), ini = new Date(fin.getTime() - segundos * 1000);
  const iso = (d: Date) => d.toISOString().slice(0, 19);
  const q = new URLSearchParams({ net: red, sta: est, loc, cha, starttime: iso(ini), endtime: iso(fin), nodata: "404" });
  let r: Response;
  if (directoFalla) r = await porApi(red, est, loc, cha, segundos, senal);
  else {
    try {
      r = await fetch(`${URL_DATASELECT}?${q}`, { signal: senal });
    } catch (e) {
      // el navegador no pudo (CORS o red): se usa la API propia, que trae lo mismo del mismo servicio
      if (senal?.aborted) throw e;
      directoFalla = true;
      r = await porApi(red, est, loc, cha, segundos, senal);
    }
  }
  if (r.status === 404 || r.status === 204) return null;
  if (!r.ok) throw new Error(String(r.status));
  return unir(leerMiniseed(await r.arrayBuffer()));
}

let directoFalla = false;
const URL_API: string = import.meta.env.VITE_API_URL || "";
function porApi(net: string, sta: string, loc: string, cha: string, segundos: number, senal?: AbortSignal) {
  if (!URL_API) throw new Error("sin API");
  const q = new URLSearchParams({ net, sta, loc, cha, segundos: String(segundos) });
  return fetch(`${URL_API.replace(/\/$/, "")}/onda?${q}`, { signal: senal });
}
