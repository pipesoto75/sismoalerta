import type { SismoCatalogo } from "./catalogoSgc";
import { distanciaGrados, KM_POR_GRADO } from "./tiempos";

export type SismoMezcla = SismoCatalogo & { origen?: string };

/**
 * Une dos catálogos: el del SGC (o su respaldo) manda en Colombia, y el USGS completa el resto. Un mismo sismo suele
 * salir en los dos con hora y lugar un poco distintos: si un sismo del USGS cae a menos de 90 s y 150 km de uno del
 * SGC, se considera el mismo y se queda la versión del SGC, que es la oficial en Colombia.
 */
export function mezclarCatalogos(sgc: SismoCatalogo[], origenSgc: string, usgs: SismoCatalogo[]): SismoMezcla[] {
  const propios: SismoMezcla[] = sgc.map((q) => ({ ...q, origen: origenSgc }));
  const ajenos: SismoMezcla[] = usgs
    .filter((u) => !sgc.some((q) => Math.abs(q.t - u.t) < 90 && distanciaGrados(q.lat, q.lon, u.lat, u.lon) * KM_POR_GRADO < 150))
    .map((u) => ({ ...u, id: `usgs-${u.id}`.slice(0, 40), agencia: u.agencia ?? "USGS", origen: "USGS" }));
  return [...propios, ...ajenos].sort((a, b) => b.t - a.t);
}

/** Nombre corto de la agencia de un catálogo, para la etiqueta de cada sismo. */
export const origenCorto = (fuente: string) => (/^Servicio Geol/i.test(fuente) ? "SGC" : fuente.split(/[\s(]/)[0] || "SGC");

/**
 * Corrige el orden latitud/longitud. El SGC escribe [lat, lon] y la API lo detectaba suponiendo que la longitud es
 * menor que -50 (Colombia): en los sismos de otras partes del mundo que también reporta el SGC (Japón, por ejemplo),
 * quedaban al revés, con una «latitud» de 142°. Una latitud fuera de ±90° solo puede ser una longitud: se invierten.
 * Si ni así tienen sentido, el sismo se descarta.
 */
export function arreglarCoordenadas<T extends { lat: number; lon: number }>(q: T): T | null {
  let { lat, lon } = q;
  if (Math.abs(lat) > 90 && Math.abs(lon) <= 90) [lat, lon] = [lon, lat];
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return lat === q.lat && lon === q.lon ? q : { ...q, lat, lon };
}
export const arreglarLista = <T extends { lat: number; lon: number }>(l: T[]) => l.map(arreglarCoordenadas).filter((x): x is T => !!x);
