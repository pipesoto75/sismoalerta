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

/** `mundial`: todo el planeta (sin la caja de Colombia), para cuando se desmarca «Solo Colombia». */
export async function catalogoUsgs(dias: number, mmin: number, senal?: AbortSignal, mundial = false): Promise<SismoCatalogo[]> {
  const inicio = new Date(Date.now() - dias * 86400_000).toISOString().slice(0, 19);
  const q = new URLSearchParams({ ...(mundial ? {} : Object.fromEntries(Object.entries(CAJA).map(([k, v]) => [k, String(v)]))),
    starttime: inicio, minmagnitude: String(mmin), format: "geojson", orderby: "time", limit: "1000" });
  const r = await fetch(`${URL_USGS}?${q}`, { signal: senal });
  if (!r.ok) throw new Error(String(r.status));
  const d = (await r.json()) as { features?: unknown[] };
  return (d.features ?? []).map(leerUsgs).filter((x): x is SismoCatalogo => !!x).sort((a, b) => b.t - a.t);
}
