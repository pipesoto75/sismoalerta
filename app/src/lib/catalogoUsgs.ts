import type { SismoCatalogo } from "./catalogoSgc";

/**
 * Catálogo del USGS leído directo desde el navegador. El servicio FDSN del USGS es público y permite CORS, así que no
 * necesita pasar por la Lambda (que, dentro de la VPC, no tiene salida a internet).
 */
export const URL_USGS = "https://earthquake.usgs.gov/fdsnws/event/1/query";
const CAJA = { minlatitude: -5, maxlatitude: 14, minlongitude: -82, maxlongitude: -66 };

export function leerUsgs(f: unknown): SismoCatalogo | null {
  if (!f || typeof f !== "object") return null;
  const o = f as { id?: unknown; properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } };
  const p = o.properties ?? {};
  const g = Array.isArray(o.geometry?.coordinates) ? (o.geometry!.coordinates as unknown[]).map(Number) : [];
  const mag = Number(p.mag), t = Number(p.time);
  if (g.length < 3 || !g.every(Number.isFinite) || !Number.isFinite(mag) || !Number.isFinite(t)) return null;
  return {                                              // GeoJSON estándar: [lon, lat, prof]
    id: String(o.id ?? "").slice(0, 40), t: t / 1000, lat: +g[1].toFixed(3), lon: +g[0].toFixed(3), prof: +g[2].toFixed(1),
    mag: +mag.toFixed(1), tipoMag: String(p.magType ?? "").slice(0, 6), lugar: String(p.place ?? "").slice(0, 80),
  };
}

/**
 * Resúmenes del USGS para todo el planeta: archivos fijos servidos por su CDN, comprimidos y en caché. Responden en
 * menos de un segundo, mientras que la consulta FDSN de todo el mundo puede tardar más de 10 s (y en datos móviles
 * se cortaba por el plazo, dejando la lista de hace horas). Se elige el más pequeño que cubra los días y la magnitud.
 */
export const URL_RESUMEN_USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/";
export function resumenUsgs(dias: number, mmin: number): string {
  const periodo = dias <= 1 ? "day" : dias <= 7 ? "week" : "month";
  // el resumen de un mes con M 1+ pesa decenas de MB: para 30 días el mínimo es M 2,5
  const m = mmin >= 4.5 ? "4.5" : mmin >= 2.5 || periodo === "month" ? "2.5" : "1.0";
  return `${URL_RESUMEN_USGS}${m}_${periodo}.geojson`;
}

/** `mundial`: todo el planeta (sin la caja de Colombia), para cuando se desmarca «Solo Colombia». */
export async function catalogoUsgs(dias: number, mmin: number, senal?: AbortSignal, mundial = false): Promise<SismoCatalogo[]> {
  if (mundial) {
    try {
      const r = await fetch(resumenUsgs(dias, mmin), { signal: senal });
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as { features?: unknown[] };
      const desde = Date.now() / 1000 - dias * 86400;
      return (d.features ?? []).map(leerUsgs).filter((x): x is SismoCatalogo => !!x && x.t >= desde && x.mag >= mmin)
        .sort((a, b) => b.t - a.t).slice(0, 1000);
    } catch (e) {
      if (senal?.aborted) throw e;      // si se acabó el plazo no se intenta la consulta lenta
      /* si el resumen falla, la consulta FDSN de siempre */
    }
  }
  const inicio = new Date(Date.now() - dias * 86400_000).toISOString().slice(0, 19);
  const q = new URLSearchParams({ ...(mundial ? {} : Object.fromEntries(Object.entries(CAJA).map(([k, v]) => [k, String(v)]))),
    starttime: inicio, minmagnitude: String(mmin), format: "geojson", orderby: "time", limit: "1000" });
  const r = await fetch(`${URL_USGS}?${q}`, { signal: senal });
  if (!r.ok) throw new Error(String(r.status));
  const d = (await r.json()) as { features?: unknown[] };
  return (d.features ?? []).map(leerUsgs).filter((x): x is SismoCatalogo => !!x).sort((a, b) => b.t - a.t);
}
