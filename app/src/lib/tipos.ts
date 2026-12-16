// Formato de los mensajes que envía el detector por el WebSocket (ver sismoalerta/servicio_detector.py).

export type Ciudad = "Pereira" | "Armenia" | "Manizales" | "Cali" | "Medellín" | "Bogotá";
export const CIUDADES: Ciudad[] = ["Pereira", "Armenia", "Manizales", "Cali", "Medellín", "Bogotá"];
/** Donde se muestra la cuenta regresiva: una de las seis ciudades o la ubicación del teléfono. */
export type Lugar = Ciudad | "Mi ubicación";

export interface Latido {
  tipo: "latido";
  hora_servidor: number;          // segundos Unix del servidor
  estaciones_activas: number;
  latencia_datos_mediana_s: number | null;
}

export interface MensajeSismo {
  tipo: "sismo";
  ruta: "directa" | "respaldo";
  id: string;
  version: number;
  origen: number;
  lat: number;
  lon: number;
  prof_km: number | null;
  magnitud: number | null;
  cancelado: boolean;
  preliminar: boolean;
  n_estaciones: number;
  estaciones: string[];
  declarado_en: number;           // hora del servidor al publicar
  segundos_hasta_onda_s: Partial<Record<Ciudad, number>>;
  latencia_desde_origen_s?: number;
  prueba?: boolean;               // alerta de prueba (scripts/alerta_prueba.py) o simulación local
}

export type Mensaje = Latido | MensajeSismo;

export type FaseAlerta = "preliminar" | "confirmada" | "cancelada";

/** Una alerta tal como la ve la interfaz: la última versión más lo necesario para la cuenta regresiva. */
export interface Alerta {
  id: string;
  version: number;
  fase: FaseAlerta;
  prueba: boolean;
  origen: number;
  lat: number;
  lon: number;
  profKm: number | null;
  magnitud: number | null;
  nEstaciones: number;
  estaciones: string[];
  /** Hora (del servidor) en que llega la onda S a cada ciudad. Solo puede adelantarse, nunca atrasarse. */
  llegadaS: Partial<Record<Lugar, number>>;
  recibidaEn: number;             // hora del servidor en que llegó la primera versión
  actualizadaEn: number;          // hora del servidor de la última versión
  retrasoS: number;               // de la publicación a este navegador, en la primera versión
  ruta: "directa" | "respaldo";
  historial: { version: number; fase: FaseAlerta; magnitud: number | null; n: number; en: number }[];
}
