import tablas from "../data/tiempos.json";

// Tablas IASP91 (las mismas del detector): tiempo de viaje de la onda P y S según distancia (grados) y profundidad.
const DIST: number[] = tablas.dist;
const PROF: number[] = tablas.prof;
const TP: number[][] = tablas.tp;
const TS: number[][] = tablas.ts;

export const KM_POR_GRADO = 111.19;

function filaProf(profKm: number): number {
  let mejor = 0;
  for (let i = 1; i < PROF.length; i++) if (Math.abs(PROF[i] - profKm) < Math.abs(PROF[mejor] - profKm)) mejor = i;
  return mejor;
}

function interp(x: number, xs: number[], ys: number[]): number {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  const paso = xs[1] - xs[0];
  const j = Math.floor((x - xs[0]) / paso);
  const f = (x - xs[j]) / paso;
  return ys[j] + f * (ys[j + 1] - ys[j]);
}

export const tiempoP = (profKm: number, distGrados: number) => interp(distGrados, DIST, TP[filaProf(profKm)]);
export const tiempoS = (profKm: number, distGrados: number) => interp(distGrados, DIST, TS[filaProf(profKm)]);

/**
 * Radio (en grados) del frente de onda en superficie `t` segundos después del origen: la distancia a la que
 * la onda acaba de llegar. 0 si todavía no ha llegado a la superficie (sismo profundo).
 */
export function radioFrente(onda: "P" | "S", profKm: number, t: number): number {
  const fila = (onda === "P" ? TP : TS)[filaProf(profKm)];
  if (t <= fila[0]) return 0;
  if (t >= fila[fila.length - 1]) return DIST[DIST.length - 1];
  // la tabla crece con la distancia: búsqueda binaria
  let lo = 0, hi = fila.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (fila[m] <= t) lo = m;
    else hi = m;
  }
  return DIST[lo] + ((t - fila[lo]) / (fila[hi] - fila[lo])) * (DIST[hi] - DIST[lo]);
}

/** Distancia de gran círculo en grados. */
export function distanciaGrados(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return (2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))))) / r;
}
