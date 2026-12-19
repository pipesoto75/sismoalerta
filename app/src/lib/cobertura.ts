import estacionesDatos from "../data/estaciones.json";
import { ESTACIONES_VIVO } from "./vivoSismograma";
import { distanciaGrados } from "./tiempos";

/** Eje Cafetero: se mide desde Pereira; 100 km alcanzan Manizales (~50 km) y Armenia (~35 km). */
export const PEREIRA = { lat: 4.8133, lon: -75.6961 };
export const RADIO_EJE_KM = 100;

export interface Cobertura {
  publicas: number;        // estaciones con datos públicos en tiempo real
  sgc: number;             // de ellas, de la red del SGC (código de red CM)
  ejeCafetero: number;     // a menos de RADIO_EJE_KM de Pereira
  masCercanaKm: number | null;
}

/** Cobertura de las estaciones públicas, calculada con los mismos datos que usa el monitor (no son cifras escritas a mano). */
export function cobertura(
  vivo: Record<string, unknown> = ESTACIONES_VIVO,
  coords: { id: string; lat: number; lon: number }[] = estacionesDatos as { id: string; lat: number; lon: number }[],
): Cobertura {
  const pos = new Map(coords.map((e) => [e.id, e]));
  let sgc = 0, eje = 0, cercana: number | null = null;
  const ids = Object.keys(vivo);
  for (const id of ids) {
    if (id.startsWith("CM.")) sgc++;
    const e = pos.get(id);
    if (!e) continue;
    const km = distanciaGrados(PEREIRA.lat, PEREIRA.lon, e.lat, e.lon) * 111.19;
    if (km < RADIO_EJE_KM) eje++;
    if (cercana === null || km < cercana) cercana = km;
  }
  return { publicas: ids.length, sgc, ejeCafetero: eje, masCercanaKm: cercana === null ? null : Math.round(cercana) };
}
