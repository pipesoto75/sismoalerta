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
