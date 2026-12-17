/**
 * Lector mínimo de miniSEED (versión 2), el formato en que las redes sismológicas entregan las formas de onda.
 * Entiende los registros de enteros de 16 y 32 bits, flotantes, y las compresiones Steim 1 y Steim 2 (las que usan casi
 * todas las estaciones en tiempo real). No necesita dependencias.
 */

export interface RegistroMseed {
  red: string; estacion: string; ubicacion: string; canal: string;
  inicio: number;          // segundos Unix (UTC) de la primera muestra
  fs: number;              // muestras por segundo
  muestras: Int32Array | Float32Array | Float64Array;
}

export interface TrazaContinua { inicio: number; fs: number; y: Float32Array; canal: string; huecos: number }

const texto = (v: DataView, o: number, n: number) => {
  let s = "";
  for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(o + i));
  return s.trim();
};

/** Frecuencia de muestreo a partir del factor y el multiplicador del encabezado fijo (norma SEED). */
function frecuencia(factor: number, mult: number) {
  if (factor === 0 || mult === 0) return 0;
  const f = factor > 0 ? factor : -1 / factor;
  return mult > 0 ? f * mult : f / -mult;
}

/** Descomprime los marcos Steim (siempre en orden de bytes «big endian»). */
function steim(v: DataView, ini: number, fin: number, n: number, version: 1 | 2): Int32Array {
  const dif: number[] = [];
  let x0 = 0;
  for (let marco = ini, k = 0; marco + 64 <= fin && dif.length < n + 1; marco += 64, k++) {
    const control = v.getUint32(marco, false);
    for (let w = 1; w < 16; w++) {
      const c = (control >>> (30 - 2 * w)) & 3;
      const o = marco + 4 * w;
      if (k === 0 && w === 1) { x0 = v.getInt32(o, false); continue; }   // constante de integración inicial
      if (k === 0 && w === 2) continue;                                   // constante final (solo para verificar)
      if (c === 0) continue;
      if (c === 1) { for (let b = 0; b < 4; b++) dif.push(v.getInt8(o + b)); continue; }
      const p = v.getUint32(o, false);
      if (version === 1) {
        if (c === 2) { dif.push(v.getInt16(o, false), v.getInt16(o + 2, false)); }
        else dif.push(v.getInt32(o, false));
        continue;
      }
      const dnib = p >>> 30;
      const sacar = (bits: number, cuantos: number) => {
        for (let i = cuantos - 1; i >= 0; i--) {
          let x = (p >>> (i * bits)) & ((1 << bits) - 1);
          if (x & (1 << (bits - 1))) x -= 1 << bits;          // signo
          dif.push(x);
        }
      };
      if (c === 2) { if (dnib === 1) sacar(30, 1); else if (dnib === 2) sacar(15, 2); else if (dnib === 3) sacar(10, 3); }
      else { if (dnib === 0) sacar(6, 5); else if (dnib === 1) sacar(5, 6); else if (dnib === 2) sacar(4, 7); }
    }
  }
  const out = new Int32Array(n);
  if (!n) return out;
  out[0] = x0;
  for (let i = 1; i < n; i++) out[i] = out[i - 1] + (dif[i] ?? 0);   // la primera diferencia se descarta
  return out;
}

/** Lee todos los registros de un bloque miniSEED. Los registros con un formato que no entiende se saltan. */
export function leerMiniseed(buf: ArrayBuffer): RegistroMseed[] {
  const v = new DataView(buf);
  const out: RegistroMseed[] = [];
  let o = 0;
  while (o + 64 <= buf.byteLength) {
    // orden de bytes: el año debe ser razonable
    const le = (() => { const y = v.getUint16(o + 20, false); return !(y >= 1900 && y <= 2100); })();
    const u16 = (p: number) => v.getUint16(o + p, le), i16 = (p: number) => v.getInt16(o + p, le);
    const n = u16(30), inicioDatos = u16(44);
    let bl = u16(46), largo = 512, codif = -1, ordenDatos = le, fsReal = 0;
    for (let guard = 0; bl && bl + 4 <= buf.byteLength - o && guard < 8; guard++) {
      const tipo = u16(bl), sig = u16(bl + 2);
      if (tipo === 1000) {
        codif = v.getUint8(o + bl + 4);
        ordenDatos = v.getUint8(o + bl + 5) === 0;
        largo = 2 ** v.getUint8(o + bl + 6);
      } else if (tipo === 100) fsReal = v.getFloat32(o + bl + 4, le);
      bl = sig;
    }
    if (largo < 128 || o + largo > buf.byteLength) break;
    const anio = u16(20), dia = u16(22);
    const inicio = Date.UTC(anio, 0, 1) / 1000 + (dia - 1) * 86400 + v.getUint8(o + 24) * 3600 + v.getUint8(o + 25) * 60
      + v.getUint8(o + 26) + u16(28) / 10000 + ((v.getUint8(o + 36) & 2) ? 0 : v.getInt32(o + 40, le) / 10000);
    const fs = fsReal || frecuencia(i16(32), i16(34));
    const ini = o + inicioDatos, fin = o + largo;
    let muestras: RegistroMseed["muestras"] | null = null;
    try {
      if (codif === 10 || codif === 11) muestras = steim(v, ini, fin, n, codif === 10 ? 1 : 2);
      else if (codif === 1) muestras = Int32Array.from({ length: n }, (_, i) => v.getInt16(ini + 2 * i, ordenDatos));
      else if (codif === 3) muestras = Int32Array.from({ length: n }, (_, i) => v.getInt32(ini + 4 * i, ordenDatos));
      else if (codif === 4) muestras = Float32Array.from({ length: n }, (_, i) => v.getFloat32(ini + 4 * i, ordenDatos));
      else if (codif === 5) muestras = Float64Array.from({ length: n }, (_, i) => v.getFloat64(ini + 8 * i, ordenDatos));
    } catch { muestras = null; }
    if (muestras && n > 0 && fs > 0) {
      out.push({ red: texto(v, o + 18, 2), estacion: texto(v, o + 8, 5), ubicacion: texto(v, o + 13, 2), canal: texto(v, o + 15, 3), inicio, fs, muestras });
    }
    o += largo;
  }
  return out;
}

/**
 * Une los registros de un canal en una sola traza continua. Los huecos se rellenan con el último valor (para que los
 * filtros no se rompan) y se cuentan.
 */
export function unir(registros: RegistroMseed[]): TrazaContinua | null {
  if (!registros.length) return null;
  const canal = registros[0].canal;
  const rs = registros.filter((r) => r.canal === canal && r.ubicacion === registros[0].ubicacion).sort((a, b) => a.inicio - b.inicio);
  const fs = rs[0].fs, t0 = rs[0].inicio;
  const ult = rs[rs.length - 1];
  const total = Math.round((ult.inicio - t0) * fs) + ult.muestras.length;
  if (total <= 0 || total > 5_000_000) return null;
  const y = new Float32Array(total);
  const lleno = new Uint8Array(total);
  for (const r of rs) {
    const k = Math.round((r.inicio - t0) * fs);
    for (let i = 0; i < r.muestras.length && k + i < total; i++) { if (k + i >= 0) { y[k + i] = r.muestras[i]; lleno[k + i] = 1; } }
  }
  let huecos = 0, previo = 0;
  for (let i = 0; i < total; i++) { if (lleno[i]) previo = y[i]; else { y[i] = previo; huecos++; } }
  return { inicio: t0, fs, y, canal, huecos };
}
