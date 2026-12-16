import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { useSismo } from "../hooks/SismoAlerta";
import { Icon, type NombreIcono } from "./Icon";

/** Entrada suave de cada sección (fade + 10 px), respetando "reducir movimiento". */
export function Aparecer({ children, className = "", retraso = 0 }: { children: ReactNode; className?: string; retraso?: number }) {
  const reducir = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reducir ? false : { opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.4, delay: retraso, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

/** Número que cuenta hasta su valor cuando aparece en pantalla. */
export function NumeroAnimado({ valor, decimales = 0, sufijo = "", className = "" }: { valor: number; decimales?: number; sufijo?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visto = useInView(ref, { once: true });
  const reducir = useReducedMotion();
  const [v, setV] = useState(reducir ? valor : 0);
  useEffect(() => {
    if (!visto || reducir) return;
    const c = animate(0, valor, { duration: 1.4, ease: [0.2, 0.7, 0.2, 1], onUpdate: setV });
    return () => c.stop();
  }, [visto, valor, reducir]);
  return (
    <span ref={ref} className={`num ${className}`}>
      {v.toLocaleString("es-CO", { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}
      {sufijo}
    </span>
  );
}

/** Tarjeta con resplandor que sigue al cursor. */
export function Tarjeta({ children, className = "" }: { children: ReactNode; className?: string }) {
  const mover = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
  };
  return <div onMouseMove={mover} className={`card card-hover resplandor ${className}`}>{children}</div>;
}

export function Encabezado({ eyebrow, titulo, children, centrado = false }: { eyebrow: string; titulo: ReactNode; children?: ReactNode; centrado?: boolean }) {
  return (
    <Aparecer className={`max-w-3xl ${centrado ? "mx-auto text-center" : ""}`}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="h-section mt-3">{titulo}</h2>
      {children && <div className="muted mt-4 text-[17px] leading-relaxed">{children}</div>}
    </Aparecer>
  );
}

/** Indicador del estado de la conexión con el detector. */
export function EstadoConexion({ detallado = false }: { detallado?: boolean }) {
  const { conexion, estaciones, latenciaDatos } = useSismo();
  const ok = conexion === "conectado" && estaciones !== null;
  const texto =
    conexion === "conectando" ? "Conectando…" :
    conexion === "desconectado" ? "Sin conexión, reintentando" :
    conexion === "sin-latidos" ? "Sin señal del detector" :
    estaciones === null ? "Conectado, esperando latido" :
    estaciones === 0 ? "Detector encendido, sin datos de estaciones" :
    `${estaciones} estaciones en vivo`;
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[13px] ${ok && estaciones ? "border-onda/40 text-onda" : "border-hueso/20 text-hueso/70"}`}
      role="status" aria-live="polite">
      <span className="relative flex h-2.5 w-2.5">
        {ok && !!estaciones && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-onda opacity-60" />}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${ok && estaciones ? "bg-onda" : "border border-hueso/50"}`} />
      </span>
      {texto}
      {detallado && ok && latenciaDatos !== null && <span className="text-hueso/55">· datos a {latenciaDatos.toFixed(1)} s</span>}
    </span>
  );
}

export function Interruptor({ activo, onCambio, etiqueta, descripcion, icono }: { activo: boolean; onCambio: (v: boolean) => void; etiqueta: string; descripcion?: string; icono: NombreIcono }) {
  return (
    <button type="button" role="switch" aria-checked={activo} onClick={() => onCambio(!activo)}
      className="flex w-full items-center gap-4 rounded-lg border border-hueso/10 p-4 text-left transition hover:border-hueso/25">
      <Icon nombre={icono} className={`h-6 w-6 shrink-0 ${activo ? "text-onda" : "text-hueso/45"}`} />
      <span className="flex-1">
        <span className="block font-semibold">{etiqueta}</span>
        {descripcion && <span className="muted block text-[14px]">{descripcion}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full border transition ${activo ? "border-onda bg-onda/25" : "border-hueso/25"}`}>
        <span className={`absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full transition-all ${activo ? "left-6 bg-onda" : "left-1 bg-hueso/50"}`} />
      </span>
    </button>
  );
}

export const fmt = (x: number, d = 1) => x.toLocaleString("es-CO", { minimumFractionDigits: d, maximumFractionDigits: d });

/** "Mi ubicación" se lee mejor como "su ubicación" dentro de una frase. */
export const nombreLugar = (l: string) => (l === "Mi ubicación" ? "su ubicación" : l);
