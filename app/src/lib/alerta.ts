import type { Alerta, Ciudad, FaseAlerta, Lugar, MensajeSismo } from "./tipos";
import { llegadaEnPunto, type Posicion } from "./ubicacion";

/** Tiempo que una alerta sigue en pantalla después de que la onda S pasó por todas las ciudades. */
export const VIDA_ALERTA_S = 180;
/** Tiempo que se muestra una cancelación antes de volver a la calma. */
export const VIDA_CANCELADA_S = 20;

export interface EstadoAlertas {
  alertas: Record<string, Alerta>;
  vistos: string[];               // id:version ya procesados (el mismo mensaje llega por dos rutas)
}

export const estadoInicial: EstadoAlertas = { alertas: {}, vistos: [] };

const fase = (m: MensajeSismo): FaseAlerta => (m.cancelado ? "cancelada" : m.preliminar ? "preliminar" : "confirmada");

/**
 * Incorpora una versión de un sismo. `ahora` es la hora del servidor estimada en este navegador.
 * Reglas:
 * - id:version repetido (ruta directa + respaldo) se ignora.
 * - Una versión más vieja que la que ya se mostró se ignora (pueden llegar desordenadas).
 * - La hora de llegada de la onda S de cada ciudad solo se adelanta: la cuenta regresiva nunca sube.
 *   Una versión nueva con más estaciones puede ser menos prudente, pero si ya se le dijo a la gente
 *   "8 s", decirle luego "10 s" hace que alguien espere de más.
 */
export function agregarVersion(e: EstadoAlertas, m: MensajeSismo, ahora: number, usuario?: Posicion | null): EstadoAlertas {
  const clave = `${m.id}:${m.version}`;
  if (e.vistos.includes(clave)) return e;
  const vistos = [...e.vistos, clave].slice(-500);
  const previa = e.alertas[m.id];
  if (previa && m.version <= previa.version) return { ...e, vistos };

  const llegadaS: Partial<Record<Lugar, number>> = { ...(previa?.llegadaS ?? {}) };
  const fijar = (l: Lugar, t: number) => { llegadaS[l] = llegadaS[l] === undefined ? t : Math.min(llegadaS[l] as number, t); };
  for (const [c, seg] of Object.entries(m.segundos_hasta_onda_s) as [Ciudad, number][]) fijar(c, m.declarado_en + seg);
  if (usuario) {
    const t = llegadaEnPunto(m, usuario);
    if (t !== null) fijar("Mi ubicación", t);
  }
  const f = fase(m);
  const alerta: Alerta = {
    id: m.id,
    version: m.version,
    fase: f,
    prueba: !!m.prueba,
    origen: m.origen,
    lat: m.lat,
    lon: m.lon,
    profKm: m.prof_km,
    magnitud: m.magnitud ?? previa?.magnitud ?? null,
    nEstaciones: m.n_estaciones,
    estaciones: m.estaciones,
    llegadaS,
    recibidaEn: previa?.recibidaEn ?? ahora,
    actualizadaEn: ahora,
    retrasoS: previa?.retrasoS ?? Math.max(0, ahora - m.declarado_en),
    ruta: previa?.ruta ?? m.ruta,
    historial: [...(previa?.historial ?? []), { version: m.version, fase: f, magnitud: m.magnitud, n: m.n_estaciones, en: ahora }].slice(-200),
  };
  return { vistos, alertas: { ...e.alertas, [m.id]: alerta } };
}

/** Quita alertas viejas: canceladas hace más de 20 s, o cuya onda S ya pasó hace más de 3 minutos. */
export function limpiar(e: EstadoAlertas, ahora: number): EstadoAlertas {
  const alertas: Record<string, Alerta> = {};
  let cambio = false;
  for (const a of Object.values(e.alertas)) {
    const ultimaS = Math.max(a.origen, ...Object.values(a.llegadaS).map(Number));
    const viva = a.fase === "cancelada" ? ahora - a.actualizadaEn < VIDA_CANCELADA_S : ahora - ultimaS < VIDA_ALERTA_S;
    if (viva) alertas[a.id] = a;
    else cambio = true;
  }
  return cambio ? { ...e, alertas } : e;
}

/** La alerta que manda en pantalla: la más reciente que no está cancelada; si no hay, la cancelada más reciente. */
export function alertaPrincipal(e: EstadoAlertas): Alerta | null {
  const todas = Object.values(e.alertas).sort((a, b) => b.recibidaEn - a.recibidaEn);
  return todas.find((a) => a.fase !== "cancelada") ?? todas[0] ?? null;
}

/** Segundos que faltan para la onda S en la ciudad (negativo: ya llegó). */
export function segundosParaS(a: Alerta, ciudad: Lugar, ahora: number): number | null {
  const t = a.llegadaS[ciudad];
  return t === undefined ? null : t - ahora;
}

/** Intensidad esperada en palabras, a partir de magnitud y distancia (aproximación prudente, sin decimales). */
export function descripcionMagnitud(m: number | null): string {
  if (m === null) return "Magnitud en cálculo";
  if (m >= 7) return "Sismo muy fuerte";
  if (m >= 6) return "Sismo fuerte";
  if (m >= 5) return "Sismo moderado";
  return "Sismo leve";
}

/**
 * Borra los simulacros y simulaciones anteriores (no las alertas reales) para que un evento nuevo empiece limpio:
 * sin «llegó» ni cuentas viejas en el mapa.
 */
export function sinSimulacros(e: EstadoAlertas): EstadoAlertas {
  const quedan = Object.fromEntries(Object.entries(e.alertas).filter(([, a]) => !a.prueba));
  return Object.keys(quedan).length === Object.keys(e.alertas).length ? e : { alertas: quedan, vistos: e.vistos };
}
