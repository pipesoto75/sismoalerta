import { CIUDADES, type Ciudad, type Mensaje, type MensajeSimulacro, type MensajeSismo } from "./tipos";

const MAX_BYTES = 64_000;

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const numONull = (x: unknown) => (num(x) ? x : null);

/**
 * Lee un mensaje del WebSocket sin confiar en él: tamaño limitado, tipos verificados y rangos razonables.
 * Devuelve null si el mensaje no sirve (la interfaz lo ignora en vez de romperse).
 */
export function leerMensaje(texto: string): Mensaje | null {
  if (typeof texto !== "string" || texto.length > MAX_BYTES) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object") return null;

  if (o.tipo === "latido") {
    if (!num(o.hora_servidor)) return null;
    return {
      tipo: "latido",
      hora_servidor: o.hora_servidor,
      estaciones_activas: num(o.estaciones_activas) ? Math.max(0, Math.round(o.estaciones_activas)) : 0,
      latencia_datos_mediana_s: numONull(o.latencia_datos_mediana_s),
      latencia_fuente_mediana_s: numONull(o.latencia_fuente_mediana_s),
      latencia_nube_mediana_s: numONull(o.latencia_nube_mediana_s),
      ...(o.modo === "vivo" || o.modo === "demo" ? { modo: o.modo } : {}),
    };
  }

  if (o.tipo === "sismo") {
    if (typeof o.id !== "string" || o.id.length > 80 || !num(o.version) || !num(o.origen) || !num(o.declarado_en)) return null;
    if (!num(o.lat) || !num(o.lon) || Math.abs(o.lat) > 90 || Math.abs(o.lon) > 180) return null;
    const cuenta: Partial<Record<Ciudad, number>> = {};
    const s = (o.segundos_hasta_onda_s ?? {}) as Record<string, unknown>;
    for (const c of CIUDADES) if (num(s[c]) && Math.abs(s[c] as number) < 3600) cuenta[c] = s[c] as number;
    const m: MensajeSismo = {
      tipo: "sismo",
      ruta: o.ruta === "respaldo" ? "respaldo" : "directa",
      id: o.id,
      version: Math.round(o.version),
      origen: o.origen,
      lat: o.lat,
      lon: o.lon,
      prof_km: numONull(o.prof_km),
      magnitud: num(o.magnitud) && o.magnitud > 0 && o.magnitud < 10 ? o.magnitud : null,
      cancelado: o.cancelado === true,
      preliminar: o.preliminar === true,
      n_estaciones: num(o.n_estaciones) ? Math.max(0, Math.round(o.n_estaciones)) : 0,
      estaciones: Array.isArray(o.estaciones) ? o.estaciones.filter((e) => typeof e === "string").slice(0, 10) as string[] : [],
      declarado_en: o.declarado_en,
      segundos_hasta_onda_s: cuenta,
      latencia_desde_origen_s: num(o.latencia_desde_origen_s) ? o.latencia_desde_origen_s : undefined,
      prueba: o.prueba === true || o.id.startsWith("prueba"),
    };
    return m;
  }
  if (o.tipo === "estaciones") {
    if (!num(o.t) || !o.e || typeof o.e !== "object") return null;
    const e: Record<string, { mmi: number; pga: number }> = {};
    let n = 0;
    for (const [k, v] of Object.entries(o.e as Record<string, unknown>)) {
      if (++n > 400 || k.length > 16 || !Array.isArray(v) || !num(v[0])) continue;
      e[k] = { mmi: Math.max(1, Math.min(10, (v[0] as number) / 10)), pga: num(v[1]) ? Math.max(0, v[1] as number) : 0 };
    }
    return { tipo: "estaciones", t: o.t, e };
  }

  if (o.tipo === "abortar") {
    if (typeof o.id !== "string" || o.id.length > 80) return null;
    return { tipo: "abortar", id: o.id };
  }

  if (o.tipo === "simulacro") {
    if (typeof o.id !== "string" || o.id.length > 80 || !num(o.origen) || !num(o.lat) || !num(o.lon) || !num(o.prof) || !num(o.mag)) return null;
    const repeticion = o.repeticion === "10ago" ? "10ago" as const : undefined;
    if (o.repeticion !== undefined && !repeticion) return null;
    if (!Array.isArray(o.versiones) || (!o.versiones.length && !repeticion) || o.versiones.length > 60) return null;
    const versiones: MensajeSimulacro["versiones"] = [];
    for (const v of o.versiones as Record<string, unknown>[]) {
      if (!v || !num(v.v) || !num(v.t) || !num(v.lat) || !num(v.lon) || !num(v.n)) return null;
      const cuenta: Partial<Record<Ciudad, number>> = {};
      const c = (v.cuenta ?? {}) as Record<string, unknown>;
      for (const ci of CIUDADES) if (num(c[ci])) cuenta[ci] = c[ci] as number;
      versiones.push({ v: Math.round(v.v), t: v.t, preliminar: v.preliminar === true, lat: v.lat, lon: v.lon,
        prof: numONull(v.prof), mag: numONull(v.mag), n: Math.round(v.n), cuenta });
    }
    return { tipo: "simulacro", id: o.id, origen: o.origen, nombre: typeof o.nombre === "string" ? o.nombre.slice(0, 60) : "Simulacro",
      lat: o.lat, lon: o.lon, prof: o.prof, mag: o.mag, versiones, ...(repeticion ? { repeticion } : {}) };
  }
  return null;
}
