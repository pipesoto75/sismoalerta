/**
 * Repetición del 10 de agosto en el monitor: los registros reales de cada estación (intensidad y PGA cada 0,5 s, desde
 * 65 s antes del sismo) se cargan aparte, solo cuando hacen falta, y se leen según el segundo del sismo.
 */
export interface DatosRepeticion { t0: number; dt: number; ids: string[]; mmi: number[][]; pga: number[][] }

let datos: DatosRepeticion | null = null;
let promesa: Promise<DatosRepeticion> | null = null;

export function cargarRepeticion(): Promise<DatosRepeticion> {
  if (datos) return Promise.resolve(datos);
  promesa ??= import("../data/repeticion.json").then((m) => (datos = m.default as DatosRepeticion));
  return promesa;
}
export const repeticionCargada = () => datos;

/** Intensidad (1–10) y PGA (gal) de cada estación en el segundo `t` del sismo (negativo: antes del origen). */
export function registrosEn(d: DatosRepeticion, t: number) {
  const i = Math.floor((t - d.t0) / d.dt);
  const mmi: Record<string, number> = {}, pga: Record<string, number> = {};
  if (i < 0 || i >= d.mmi[0].length) return { mmi, pga };
  d.ids.forEach((id, k) => {
    const m = d.mmi[k][i];
    if (m < 0) return;
    // como el detector en vivo: se reporta el pico de los últimos 1,5 s (3 ventanas)
    let mm = m, pp = d.pga[k][i];
    for (let j = Math.max(0, i - 2); j < i; j++) { mm = Math.max(mm, d.mmi[k][j]); pp = Math.max(pp, d.pga[k][j]); }
    mmi[id] = Math.max(1, mm / 10);
    pga[id] = pp / 10;
  });
  return { mmi, pga };
}

const FMT_HORA = new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "America/Bogota" });
const FMT_FECHA = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });
/** Hora y fecha de Colombia de un instante unix. */
export const horaCol = (unix: number) => FMT_HORA.format(new Date(unix * 1000));
export const fechaCol = (unix: number) => FMT_FECHA.format(new Date(unix * 1000)).replace(".", "");
