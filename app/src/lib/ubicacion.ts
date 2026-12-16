import ciudades from "../data/ciudades.json";
import { distanciaGrados, tiempoP, tiempoS } from "./tiempos";
import type { Ciudad, Lugar, MensajeSismo } from "./tipos";
export type { Lugar };

export interface Posicion { lat: number; lon: number }
export const MI_UBICACION = "Mi ubicación" as const;

const PROFS = [5, 15, 30, 60, 100, 150];
const COORD: Record<string, Posicion> = Object.fromEntries(ciudades.map((c) => [c.nombre, { lat: c.lat, lon: c.lon }]));

/** Llegada de la onda S según la mejor solución del mensaje (sin márgenes). Sin profundidad (alerta preliminar):
 *  la más temprana entre las profundidades posibles, con el epicentro bajo la estación, como hace el detector. */
export function modeloS(m: Pick<MensajeSismo, "origen" | "lat" | "lon" | "prof_km">, p: Posicion): number {
  const d = distanciaGrados(m.lat, m.lon, p.lat, p.lon);
  if (m.prof_km !== null) return m.origen + tiempoS(m.prof_km, d);
  return Math.min(...PROFS.map((z) => m.origen - tiempoP(z, 0) + tiempoS(z, d)));
}

/**
 * Hora (del servidor) en que llega la onda S a un punto cualquiera, con la misma prudencia que el detector.
 * El detector solo calcula seis ciudades con su región de confianza. Para otro punto se usa la mejor solución y
 * se le aplica la corrección más prudente de las DOS ciudades más cercanas (lo que el detector restó respecto al
 * modelo simple), más un 2 % del viaje de la onda S y 1 s por cada 100 km a la ciudad más cercana. Con las seis
 * ciudades, la cuenta de Pereira castigaba a la gente del Eje con la incertidumbre de Bogotá.
 */
export function llegadaEnPunto(m: MensajeSismo, p: Posicion): number | null {
  const correcciones = Object.entries(m.segundos_hasta_onda_s)
    .filter(([c]) => COORD[c])
    .map(([c, seg]) => ({
      km: distanciaGrados(p.lat, p.lon, COORD[c].lat, COORD[c].lon) * 111.19,
      d: m.declarado_en + (seg as number) - modeloS(m, COORD[c]),
    }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 2);                       // las dos ciudades más cercanas: su incertidumbre es la que se parece a la suya
  if (!correcciones.length) return null;
  const t = modeloS(m, p);
  // margen extra: 2 % del viaje de la S y 1 s por cada 100 km de distancia a la ciudad más cercana
  return t + Math.min(...correcciones.map((c) => c.d)) - 0.02 * Math.max(0, t - m.origen) - correcciones[0].km / 100;
}

export function ciudadMasCercana(p: Posicion): { ciudad: Ciudad; km: number } {
  let mejor = { ciudad: "Pereira" as Ciudad, km: Infinity };
  for (const c of ciudades) {
    const km = distanciaGrados(p.lat, p.lon, c.lat, c.lon) * 111.19;
    if (km < mejor.km) mejor = { ciudad: c.nombre as Ciudad, km };
  }
  return mejor;
}

/** Colombia continental con un margen: fuera de aquí la cuenta no tiene sentido. */
export const dentroDeColombia = (p: Posicion) => p.lat > -4.5 && p.lat < 13.5 && p.lon > -82 && p.lon < -66.5;

/** Redondeo para guardar en el teléfono: 3 decimales ≈ 100 m. */
export const redondear = (p: Posicion, dec: number): Posicion => ({ lat: +p.lat.toFixed(dec), lon: +p.lon.toFixed(dec) });
/** Lo único que sale del teléfono: la posición en una rejilla de 0,05° (≈ 5 km). Basta para el mapa de la charla y no ubica una casa. */
export const PASO_PANEL = 0.05;
export const paraPanel = (p: Posicion): Posicion => ({
  lat: +(Math.round(p.lat / PASO_PANEL) * PASO_PANEL).toFixed(2), lon: +(Math.round(p.lon / PASO_PANEL) * PASO_PANEL).toFixed(2) });
