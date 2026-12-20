import estacionesDatos from "../data/estaciones.json";
import ciudadesDatos from "../data/ciudades.json";
import { mmiDesdePga, pgaYoungs } from "./intensidad";
import { distanciaGrados, KM_POR_GRADO, tiempoP, tiempoS } from "./tiempos";
import type { VersionGrabada } from "./simulacion";
import type { Ciudad } from "./tipos";

export interface Escenario {
  lat: number;
  lon: number;
  prof: number;     // km
  mag: number;
  nombre?: string;
}

export interface EstacionSimulada {
  id: string; lat: number; lon: number;
  distKm: number; tp: number; ts: number; pga: number; mmi: number; detecta: boolean;
}

export interface CiudadSimulada { nombre: Ciudad; lat: number; lon: number; distKm: number; ts: number; pga: number; mmi: number }

export interface ResultadoEscenario {
  estaciones: EstacionSimulada[];       // ordenadas por llegada de la onda P
  ciudades: CiudadSimulada[];
  versiones: VersionGrabada[];          // alertas que enviaría SismoAlerta, en segundos desde el origen
  primeraAlerta: number | null;
  confirmacion: number | null;
  mmiMax: number;
  pgaMax: number;
  duracionS: number;                    // segundos de sacudida fuerte en el epicentro
}

// Parámetros del modelo de alerta, calibrados con la réplica del 10 de agosto en la nube
export const MODELO = {
  umbralDeteccionCmS2: 3,   // PGA esperado mínimo para que el STA/LTA de una estación dispare
  senalS: 1.0,              // segundo de señal para medir Pd y τc
  latenciaS: 1.0,           // datos + nube + entrega
  minEstaciones: 5,
  margenS: 1.0,
  margenFrac: 0.02,
};

const hipo = (distKm: number, prof: number) => Math.hypot(distKm, prof);

/**
 * Simula un sismo: movimiento esperado en cada estación y ciudad, qué estaciones lo detectan y cuándo, y las
 * versiones de la alerta que enviaría el sistema con la misma lógica que el detector real:
 * - preliminar con una sola estación si el sismo es fuerte (M ≥ 5,8) y la estación está a menos de 60 km;
 * - confirmación de la red con 5 estaciones;
 * - la magnitud empieza subestimada (como pasó el 10 de agosto: 5,3 → 6,2 → …) y converge;
 * - la cuenta regresiva resta 1 s + 2 % del viaje de la onda S, y la preliminar un poco más.
 */
export function simularEscenario(e: Escenario): ResultadoEscenario {
  const estaciones: EstacionSimulada[] = estacionesDatos.map((s) => {
    const d = distanciaGrados(e.lat, e.lon, s.lat, s.lon);
    const distKm = d * KM_POR_GRADO;
    const pga = pgaYoungs(e.mag, hipo(distKm, e.prof), e.prof);
    return { id: s.id, lat: s.lat, lon: s.lon, distKm, tp: tiempoP(e.prof, d), ts: tiempoS(e.prof, d), pga, mmi: mmiDesdePga(pga),
      detecta: pga >= MODELO.umbralDeteccionCmS2 };
  }).sort((a, b) => a.tp - b.tp);

  const ciudades: CiudadSimulada[] = ciudadesDatos.map((c) => {
    const d = distanciaGrados(e.lat, e.lon, c.lat, c.lon);
    const distKm = d * KM_POR_GRADO;
    const pga = pgaYoungs(e.mag, hipo(distKm, e.prof), e.prof);
    return { nombre: c.nombre as Ciudad, lat: c.lat, lon: c.lon, distKm, ts: tiempoS(e.prof, d), pga, mmi: mmiDesdePga(pga) };
  });

  const det = estaciones.filter((s) => s.detecta);
  const versiones: VersionGrabada[] = [];
  const cuenta = (t: number, extra = 0) =>
    Object.fromEntries(ciudades.map((c) => [c.nombre, +(c.ts - t - MODELO.margenS - MODELO.margenFrac * c.ts - extra).toFixed(1)])) as Partial<Record<Ciudad, number>>;

  let primeraAlerta: number | null = null, confirmacion: number | null = null;
  if (det.length && e.mag >= 5.8 && det[0].distKm <= 60) {
    const t = det[0].tp + MODELO.senalS + MODELO.latenciaS;
    primeraAlerta = t;
    versiones.push({ v: 1, t: +t.toFixed(2), preliminar: true, lat: det[0].lat, lon: det[0].lon, prof: null, mag: null, n: 1,
      cuenta: cuenta(t, 1 + 0.01 * 30) });
  }
  if (det.length >= MODELO.minEstaciones) {
    const t0 = Math.max(det[MODELO.minEstaciones - 1].tp + MODELO.senalS, det[0].tp + 3) + MODELO.latenciaS;
    confirmacion = t0;
    primeraAlerta ??= t0;
    const fin = Math.min(t0 + 30, det[det.length - 1].tp + 2);
    for (let t = t0, k = versiones.length + 1; t <= Math.max(fin, t0); t += 1, k++) {
      const n = det.filter((s) => s.tp + MODELO.senalS + MODELO.latenciaS <= t).length;
      // epicentro: se acerca al real a medida que entran estaciones (error ~ 40 km con 5, ~ 5 km con 20)
      const err = 0.35 / Math.max(1, n / 5);
      const mag = +(e.mag - 0.9 * Math.exp(-(t - t0) / 3.5)).toFixed(1);
      versiones.push({ v: k, t: +t.toFixed(2), preliminar: false, lat: +(e.lat + err * 0.6).toFixed(3), lon: +(e.lon - err * 0.4).toFixed(3),
        prof: e.prof, mag, n, cuenta: cuenta(t) });
      if (n >= det.length && t > t0 + 6) break;
    }
  }
  const pgaMax = Math.max(...estaciones.map((s) => s.pga), ...ciudades.map((c) => c.pga));
  return {
    estaciones, ciudades, versiones, primeraAlerta, confirmacion,
    mmiMax: mmiDesdePga(pgaYoungs(e.mag, e.prof, e.prof)),
    pgaMax,
    duracionS: Math.max(4, 4 + 3 * (e.mag - 5)),
  };
}

/** Intensidad que muestra una estación en el instante t (s desde el origen): calma, onda P (más suave), onda S y coda. */
export function intensidadEnElTiempo(s: { tp: number; ts: number; mmi: number }, t: number, duracion: number): number {
  if (t < s.tp) return 1;
  const pico = s.mmi;
  const enP = Math.max(1, pico - 1.6);
  if (t < s.ts) return 1 + (enP - 1) * Math.min(1, (t - s.tp) / 1.5);
  if (t < s.ts + duracion) return pico;
  return Math.max(1, pico - (pico - 1) * Math.min(1, (t - s.ts - duracion) / (duracion * 2.5)));
}

export const PRESETS: (Escenario & { nombre: string; nota: string })[] = [
  { nombre: "10 de agosto de 2026", lat: 4.8601, lon: -76.2558, prof: 116, mag: 7.4, nota: "Intraplaca, San José del Palmar (Chocó)" },
  { nombre: "Armenia, 1999", lat: 4.461, lon: -75.724, prof: 17, mag: 6.2, nota: "Superficial, bajo el Quindío" },
  { nombre: "Murindó, 1992", lat: 6.81, lon: -76.84, prof: 15, mag: 7.1, nota: "Superficial, Atrato medio" },
  { nombre: "Quetame, 2008", lat: 4.33, lon: -73.86, prof: 10, mag: 5.9, nota: "Falla Servitá, cerca de Bogotá" },
  { nombre: "Nido de Bucaramanga", lat: 6.81, lon: -73.12, prof: 150, mag: 5.8, nota: "El foco profundo más activo del país" },
];
