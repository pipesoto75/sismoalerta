/**
 * Sismogramas del 10 de agosto: carga del índice y de cada traza (binario Int16 escalado, generado por
 * scripts/sismogramas_app.py), filtros IIR y espectrograma (STFT con ventana de Hann).
 */
export interface MetaEstacion { canal: string; tipo: string; escala: number; dist_km: number; p_teo: number; s_teo: number; pick: number | null }
export interface IndiceSismogramas { t0: number; fs: number; n: number; origen_unix: number; est: Record<string, MetaEstacion> }
export interface Traza { id: string; t0: number; fs: number; y: Float32Array }
export type Filtro = "crudo" | "altos" | "banda";

const BASE = `${import.meta.env.BASE_URL}sismogramas/`;
let indice: Promise<IndiceSismogramas> | null = null;
const trazas = new Map<string, Promise<Traza>>();

export function cargarIndice() {
  indice ??= fetch(`${BASE}indice.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  indice.catch(() => { indice = null; });
  return indice;
}

export function cargarTraza(id: string): Promise<Traza> {
  if (!/^[A-Z0-9]{1,4}\.[A-Z0-9]{1,6}$/.test(id)) return Promise.reject(new Error("id"));
  let p = trazas.get(id);
  if (!p) {
    p = Promise.all([cargarIndice(), fetch(`${BASE}${id}.bin`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })])
      .then(([ix, buf]) => {
        const m = ix.est[id];
        if (!m) throw new Error("sin estación");
        const crudo = new Int16Array(buf), y = new Float32Array(crudo.length);
        for (let i = 0; i < crudo.length; i++) y[i] = crudo[i] * m.escala;
        return { id, t0: ix.t0, fs: ix.fs, y };
      });
    p.catch(() => trazas.delete(id));
    trazas.set(id, p);
  }
  return p;
}

/** Biquad de Butterworth (RBJ), ida y vuelta para no desplazar la fase. */
export function biquad(x: Float32Array, fs: number, f: number, tipo: "lp" | "hp"): Float32Array {
  const w = (2 * Math.PI * f) / fs, cw = Math.cos(w), al = Math.sin(w) / Math.SQRT2;
  const b0 = tipo === "lp" ? (1 - cw) / 2 : (1 + cw) / 2, b1 = tipo === "lp" ? 1 - cw : -(1 + cw), b2 = b0;
  const a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
  const pasada = (s: Float32Array) => {
    const o = new Float32Array(s.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < s.length; i++) {
      const y = (b0 * s[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1; x1 = s[i]; y2 = y1; y1 = y; o[i] = y;
    }
    return o;
  };
  return pasada(pasada(x).reverse()).reverse();
}

export function filtrar(y: Float32Array, fs: number, f: Filtro): Float32Array {
  if (f === "crudo") return y;
  const h = biquad(y, fs, 1, "hp");
  return f === "altos" ? h : biquad(h, fs, 10, "lp");
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

// mapa de color del espectrograma: del fondo del mapa al amarillo, pasando por violeta y rojo
const PALETA = [[11, 13, 16], [36, 30, 78], [120, 32, 104], [210, 52, 60], [240, 130, 40], [248, 222, 110]];
function color(v: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, v)) * (PALETA.length - 1), i = Math.min(PALETA.length - 2, Math.floor(x)), f = x - i;
  const a = PALETA[i], b = PALETA[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** Espectrograma en dB: ventana de 2,56 s, paso de 0,25 s, de 0 a 20 Hz. Devuelve un canvas listo para dibujar. */
export function espectrograma(y: Float32Array, fs: number, t0 = -120) {
  const N = 128, paso = Math.round(fs / 4), fmax = 20;
  const nb = Math.round((fmax / (fs / 2)) * (N / 2));
  const cols = Math.max(1, Math.floor((y.length - N) / paso));
  const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const db = new Float32Array(cols * nb);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let c = 0; c < cols; c++) {
    let media = 0;
    for (let i = 0; i < N; i++) media += y[c * paso + i];
    media /= N;
    for (let i = 0; i < N; i++) { re[i] = (y[c * paso + i] - media) * hann[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < nb; k++) db[c * nb + k] = 10 * Math.log10(re[k + 1] ** 2 + im[k + 1] ** 2 + 1e-9);
  }
  const ord = Float32Array.from(db).sort();
  const lo = ord[Math.floor(ord.length * 0.2)], hi = ord[ord.length - 1];
  const lienzo = document.createElement("canvas");
  lienzo.width = cols; lienzo.height = nb;
  const ctx = lienzo.getContext("2d")!;
  const img = ctx.createImageData(cols, nb);
  for (let c = 0; c < cols; c++) for (let k = 0; k < nb; k++) {
    const [r, g, b] = color((db[c * nb + k] - lo) / (hi - lo || 1));
    const p = ((nb - 1 - k) * cols + c) * 4;
    img.data[p] = r; img.data[p + 1] = g; img.data[p + 2] = b; img.data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // cada columna representa el centro de su ventana
  return { imagen: lienzo, t0: t0 + N / 2 / fs, t1: t0 + (N / 2 + cols * paso) / fs, fmax };
}
