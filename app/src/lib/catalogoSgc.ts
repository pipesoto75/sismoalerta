/**
 * Lectura directa, desde el navegador, de las feeds públicas del SGC (las mismas de su página de sismos).
 * Desde AWS el SGC responde 403 (bloquea servidores en la nube), pero el navegador de cada persona en Colombia sí
 * llega. Si el navegador tampoco puede (sin internet, CORS), la app usa la API propia (que cae al USGS).
 */
export interface SismoCatalogo {
  id: string; t: number; lat: number; lon: number; prof: number; mag: number; tipoMag: string; lugar: string;
  municipios?: string; estado?: string; agencia?: string; sentido?: number; pgaMax?: number; mecanismo?: string;
}

export const FEED_SGC = "https://archive.sgc.gov.co/feed/v1.0.1/summary/";

const texto = (v: unknown, n: number) => (Array.isArray(v) ? v.join(", ") : String(v ?? "")).trim().slice(0, n);

function horaUtc(p: Record<string, unknown>): number | null {
  if (typeof p.time === "number") return p.time / 1000;
  const m = String(p.utcTime ?? "").trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) / 1000;
}

/** Un sismo de la feed. El SGC escribe [lat, lon, prof] (al revés de GeoJSON): el orden se detecta por los rangos. */
export function leerFeature(f: unknown): SismoCatalogo | null {
  if (!f || typeof f !== "object") return null;
  const o = f as { id?: unknown; properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } };
  const p = o.properties ?? {};
  const g = Array.isArray(o.geometry?.coordinates) ? (o.geometry!.coordinates as unknown[]).map(Number) : [];
  const mag = Number(p.mag);
  if (g.length < 2 || !g.slice(0, 2).every(Number.isFinite) || !Number.isFinite(mag)) return null;
  const [lat, lon] = g[0] >= -90 && g[0] <= 90 && g[1] < -50 ? [g[0], g[1]] : [g[1], g[0]];
  const t = horaUtc(p);
  if (t === null || lat < -10 || lat > 20 || lon < -90 || lon > -55) return null;
  const s: SismoCatalogo = {
    id: texto(o.id ?? p.id, 40), t, lat: +lat.toFixed(3), lon: +lon.toFixed(3), prof: Number.isFinite(g[2]) ? +g[2].toFixed(1) : 0,
    mag: +mag.toFixed(1), tipoMag: texto(p.magType, 6), lugar: texto(p.place, 80),
    municipios: texto(p.closerTowns, 160) || undefined, estado: texto(p.status, 12) || undefined,
  };
  if (typeof p.felt === "number" && p.felt > 0) s.sentido = Math.round(p.felt);
  if (typeof p.maxPGA === "number") s.pgaMax = p.maxPGA;
  const bb = String(p.beachBall ?? "");
  try { if (bb && new URL(bb).protocol === "https:" && new URL(bb).hostname.endsWith("sgc.gov.co")) s.mecanismo = bb.slice(0, 200); } catch { /* URL rara */ }
  return s;
}

/** Sismos de los últimos `dias` con magnitud ≥ `mmin`, del más reciente al más antiguo. */
export async function catalogoSgc(dias: number, mmin: number, senal?: AbortSignal): Promise<SismoCatalogo[]> {
  const desde = Date.now() / 1000 - dias * 86400;
  const archivos = ["five_days_all.json", ...(dias > 5 ? ["thirty_days_important.json"] : [])];
  const vistos = new Map<string, SismoCatalogo>();
  for (const a of archivos) {
    const r = await fetch(FEED_SGC + a, { signal: senal, cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as { features?: unknown[] };
    for (const f of d.features ?? []) {
      const s = leerFeature(f);
      if (s && s.t >= desde && s.mag >= mmin) vistos.set(s.id, s);
    }
  }
  return [...vistos.values()].sort((a, b) => b.t - a.t).slice(0, 1000);
}
