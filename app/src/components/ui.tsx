import { type ReactNode } from "react";
import { useSismo } from "../hooks/SismoAlerta";
import { Icon, type NombreIcono } from "./Icon";

/** Contenedor de una sección. (Antes aparecía con un fundido; se quitó: el contenido se ve de una vez.) */
export function Aparecer({ children, className = "" }: { children: ReactNode; className?: string; retraso?: number }) {
  return <div className={className}>{children}</div>;
}

/** Cifra con formato colombiano. */
export function NumeroAnimado({ valor, decimales = 0, sufijo = "", className = "" }: { valor: number; decimales?: number; sufijo?: string; className?: string }) {
  return (
    <span className={`num ${className}`}>
      {valor.toLocaleString("es-CO", { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}
      {sufijo}
    </span>
  );
}

export function Tarjeta({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function Encabezado({ eyebrow, titulo, children, centrado = false }: { eyebrow?: string; titulo: ReactNode; children?: ReactNode; centrado?: boolean }) {
  return (
    <div className={`max-w-3xl ${centrado ? "mx-auto text-center" : ""}`}>
      {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
      <h2 className="h-section">{titulo}</h2>
      {children && <div className="muted mt-4 text-[17px] leading-relaxed">{children}</div>}
    </div>
  );
}

/** Indicador del estado de la conexión con el detector. */
export function EstadoConexion({ detallado = false }: { detallado?: boolean }) {
  const { conexion, estaciones, latenciaDatos } = useSismo();
  const ok = conexion === "conectado" && !!estaciones;
  const texto =
    conexion === "conectando" ? "Conectando" :
    conexion === "desconectado" ? "Sin conexión" :
    conexion === "sin-latidos" ? "Sin señal del detector" :
    estaciones === null ? "Esperando al detector" :
    estaciones === 0 ? "Detector sin datos" : `${estaciones} estaciones`;
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-hueso/70" role="status" aria-live="polite">
      <span className={`inline-block h-2 w-2 rounded-full ${ok ? "bg-[#4DB37A]" : conexion === "conectando" ? "bg-[#E3C93B]" : "bg-hueso/30"}`} />
      {texto}
      {detallado && ok && latenciaDatos !== null && <span className="text-hueso/55">· datos a {latenciaDatos.toFixed(1)} s</span>}
    </span>
  );
}

export function Interruptor({ activo, onCambio, etiqueta, descripcion, icono }: { activo: boolean; onCambio: (v: boolean) => void; etiqueta: string; descripcion?: string; icono: NombreIcono }) {
  return (
    <button type="button" role="switch" aria-checked={activo} onClick={() => onCambio(!activo)}
      className="flex w-full items-center gap-4 rounded-md border border-borde p-4 text-left transition-colors hover:border-hueso/25">
      <Icon nombre={icono} className={`h-6 w-6 shrink-0 ${activo ? "text-onda" : "text-hueso/55"}`} />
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
