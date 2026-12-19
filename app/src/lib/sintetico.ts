/**
 * Sismogramas sintéticos para los sismos simulados (y para las estaciones sin registro del 10 de agosto).
 *
 * Método estocástico simplificado (Boore 2003): ruido blanco con el espectro de una fuente de Brune (frecuencia de
 * esquina según la magnitud, caída de esfuerzos 50 bar), atenuado con la distancia, y modulado por una envolvente
 * con la duración de la ruptura más la del trayecto. Las ondas P y S llegan con los tiempos IASP91 de la app, y el
 * pico de la S se ajusta a la velocidad que predice la misma ecuación de atenuación de la alerta (Youngs 1997).
 * Antes de la P hay ruido sísmico de fondo (microsismos y ruido cultural), así la traza está «viva» desde el inicio.
 * Es una aproximación para visualizar, no un registro.
 */
import { biquad, type MetaEstacion, type Traza } from "./sismogramas";
import { pgaYoungs } from "./intensidad";
import { KM_POR_GRADO, distanciaGrados, tiempoP, tiempoS } from "./tiempos";

export interface FuenteSintetica { lat: number; lon: number; prof: number; mag: number }

/** Generador pseudoaleatorio con semilla (la misma estación y el mismo sismo dan siempre la misma traza). */
function semilla(texto: string) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => { const r = Math.sqrt(-2 * Math.log(u() + 1e-12)); return r * Math.cos(2 * Math.PI * u()); };
}

const blanco = (n: number, g: () => number) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = g(); return x; };
const rms = (x: Float32Array) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / Math.max(1, x.length)) || 1; };

/** Frecuencia de esquina de Brune (Hz) para una caída de esfuerzos de 50 bar. */
export function esquina(mag: number) {
  const m0 = 10 ** (1.5 * mag + 16.1);                // dina·cm
  return 4.9e6 * 3.5 * Math.cbrt(50 / m0);
}

/** Envolvente de una fase: sube como t², alcanza el pico en `tm` y decae exponencialmente durante la coda. */
function envolvente(tau: number, tm: number, coda: number) {
  if (tau <= 0) return 0;
  if (tau <= tm) { const r = tau / tm; return r * r * Math.exp(2 * (1 - r)) * 0.999 + 0.001 * r; }
  return Math.exp(-(tau - tm) / coda);
}

export interface Sintetico { traza: Traza; meta: MetaEstacion; pgvUmS: number }

/**
 * Componente vertical (velocidad, µm/s) de la estación `id` para el sismo `f`, desde `desde` hasta `hasta` segundos
 * respecto al origen.
 */
export function sismogramaSintetico(id: string, est: { lat: number; lon: number }, f: FuenteSintetica, desde = -300, hasta = 300, fs = 50): Sintetico {
  const g = semilla(`${id}|${f.lat.toFixed(3)}|${f.lon.toFixed(3)}|${f.prof}|${f.mag}`);
  const n = Math.round((hasta - desde) * fs);
  const dGr = distanciaGrados(f.lat, f.lon, est.lat, est.lon);
  const distKm = dGr * KM_POR_GRADO, hipo = Math.hypot(distKm, f.prof);
  const tP = tiempoP(f.prof, dGr), tS = tiempoS(f.prof, dGr);

  // ruido de fondo: microsismo oceánico (~0,2 Hz) más ruido cultural (1–8 Hz); cada estación con su nivel
  const nivel = 0.04 + 0.12 * Math.abs(g());
  const micro = biquad(biquad(blanco(n, g), fs, 0.08, "hp"), fs, 0.35, "lp");
  const cult = biquad(biquad(blanco(n, g), fs, 1, "hp"), fs, 8, "lp");
  const km = rms(micro), kc = rms(cult);

  // espectro de la fuente y del trayecto
  const fc = esquina(f.mag);
  const fmax = Math.max(2, Math.min(15, 22 / (1 + hipo / 60)));        // la distancia se come las altas frecuencias
  const forma = (x: Float32Array) => biquad(biquad(x, fs, Math.max(0.05, Math.min(fc, fmax / 2)), "hp"), fs, fmax, "lp");
  const ondaP = forma(blanco(n, g)), ondaS = forma(blanco(n, g));
  const kp = rms(ondaP), ks = rms(ondaS);

  // amplitud: PGA de la misma GMPE → velocidad pico en la vertical (≈ 0,6 de la horizontal)
  const pga = pgaYoungs(f.mag, hipo, f.prof);                              // cm/s²
  const fPico = Math.max(0.4, Math.min(6, Math.sqrt(Math.max(fc, 0.05) * fmax)));
  const pgv = (pga / (2 * Math.PI * fPico)) * 0.6 * 1e4;                 // µm/s
  const dur = 1 / Math.max(fc, 0.02) + 0.05 * hipo;                       // ruptura + trayecto (s)
  const tmS = Math.max(0.6, 0.2 * dur), codaS = Math.max(2, 0.6 * dur + 0.015 * hipo);
  const tmP = Math.max(0.3, Math.min(tmS, 0.15 * dur)), codaP = Math.max(1.5, 0.5 * dur);

  const y = new Float32Array(n);
  let picoS = 0;
  for (let i = 0; i < n; i++) {
    const t = desde + i / fs;
    const eS = envolvente(t - tS, tmS, codaS);
    const s = (eS * ondaS[i]) / ks;
    picoS = Math.max(picoS, Math.abs(s));
    y[i] = s;
  }
  const escalaS = picoS > 0 ? pgv / (picoS * 1.0) : 0;
  for (let i = 0; i < n; i++) {
    const t = desde + i / fs;
    const p = (envolvente(t - tP, tmP, codaP) * ondaP[i]) / kp;
    y[i] = y[i] * escalaS + p * pgv * 0.3 / 2.6 + nivel * (0.7 * micro[i] / km + 0.3 * cult[i] / kc);
  }
  const meta: MetaEstacion = { canal: "Z sintético", tipo: "Sismómetro (simulado)", escala: 1, dist_km: distKm, p_teo: tP, s_teo: tS, pick: null };
  return { traza: { id, t0: desde, fs, y }, meta, pgvUmS: pgv };
}

/**
 * Prolonga un registro real con ruido de su propio fondo (tomado de su primer minuto, antes de la P), para que la
 * repetición muestre la traza viva desde el inicio aunque empiece antes que el registro.
 */
export function conRelleno(tr: Traza, desde = -300, hasta = 300): Traza {
  const fs = tr.fs, m = Math.min(tr.y.length, Math.round(60 * fs));
  if (m < fs * 5) return tr;
  let media = 0;
  for (let i = 0; i < m; i++) media += tr.y[i];
  media /= m;
  const fondo = Float32Array.from(tr.y.subarray(0, m), (v) => v - media);
  const antes = Math.max(0, Math.round((tr.t0 - desde) * fs));
  const finReg = tr.t0 + tr.y.length / fs;
  const despues = Math.max(0, Math.round((hasta - finReg) * fs));
  const y = new Float32Array(antes + tr.y.length + despues);
  // antes: copias del fondo, alternando al derecho y al revés para que las uniones sean continuas
  for (let i = 0; i < antes; i++) {
    const k = antes - 1 - i, bloque = Math.floor(k / m), j = k % m;
    y[i] = media + (bloque % 2 === 0 ? fondo[j] : fondo[m - 1 - j]);
  }
  y.set(tr.y, antes);
  const ultimo = tr.y[tr.y.length - 1] - media;
  for (let i = 0; i < despues; i++) {
    const bloque = Math.floor(i / m), j = i % m;
    y[antes + tr.y.length + i] = media + ultimo * Math.exp(-i / fs) + (bloque % 2 === 0 ? fondo[m - 1 - j] : fondo[j]) * Math.min(1, i / fs);
  }
  return { ...tr, t0: tr.t0 - antes / fs, y };
}
