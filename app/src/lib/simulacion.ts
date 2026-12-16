import type { Ciudad, MensajeSismo } from "./tipos";

export interface VersionGrabada {
  v: number;
  t: number;              // segundos desde el origen en que salió la versión (con la latencia de la nube)
  preliminar: boolean;
  lat: number;
  lon: number;
  prof: number | null;
  mag: number | null;
  n: number;
  cuenta: Partial<Record<Ciudad, number>>;
}

/**
 * Convierte las versiones grabadas del 10 de agosto en mensajes idénticos a los del detector, con horas
 * desplazadas para que el sismo "ocurra" en `origen`. Así la simulación usa exactamente el mismo camino que
 * una alerta real (validación, cuenta regresiva, sonido).
 */
export function mensajesSimulados(versiones: VersionGrabada[], origen: number, id = "prueba-10ago"): { en: number; msg: MensajeSismo }[] {
  return versiones.map((v) => ({
    en: origen + v.t,
    msg: {
      tipo: "sismo",
      ruta: "directa",
      id,
      version: v.v,
      origen,
      lat: v.lat,
      lon: v.lon,
      prof_km: v.prof,
      magnitud: v.mag,
      cancelado: false,
      preliminar: v.preliminar,
      n_estaciones: v.n,
      estaciones: [],
      declarado_en: origen + v.t,
      segundos_hasta_onda_s: v.cuenta,
      prueba: true,
    },
  }));
}

/** Programa los mensajes con setTimeout; devuelve una función para cancelar la simulación. */
export function reproducir(
  msgs: { en: number; msg: MensajeSismo }[],
  ahora: () => number,
  entregar: (m: MensajeSismo) => void,
): () => void {
  const timers = msgs.map(({ en, msg }) => setTimeout(() => entregar(msg), Math.max(0, (en - ahora()) * 1000)));
  return () => timers.forEach(clearTimeout);
}
