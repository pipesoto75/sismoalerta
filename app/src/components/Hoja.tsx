import { useEffect, useRef, useState, type ReactNode } from "react";

/** true en pantallas de celular y tableta vertical (menos de 1024 px de ancho). */
export function useEsMovil() {
  const consulta = "(max-width: 1023px)";
  const [movil, setMovil] = useState(() => typeof window !== "undefined" && window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const cambio = () => setMovil(m.matches);
    m.addEventListener("change", cambio);
    return () => m.removeEventListener("change", cambio);
  }, []);
  return movil;
}

export type Posicion = "baja" | "media" | "alta";

/**
 * Hoja inferior para el celular, como en las apps de mapas: el mapa ocupa toda la pantalla y la hoja se arrastra
 * (o se toca la manija) entre tres alturas. Abajo queda siempre a la vista el `resumen`.
 */
export function Hoja({ resumen, children, posicion, onPosicion, baja = 132 }: {
  resumen: ReactNode; children: ReactNode; posicion: Posicion; onPosicion: (p: Posicion) => void; baja?: number;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState(600);
  const [arrastre, setArrastre] = useState<number | null>(null);
  const inicio = useRef<{ y: number; h: number; t: number; capturado: boolean } | null>(null);

  useEffect(() => {
    const el = caja.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAlto(e.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const alturas: Record<Posicion, number> = { baja, media: Math.round(alto * 0.52), alta: Math.round(alto * 0.92) };
  const h = arrastre ?? alturas[posicion];

  const empezar = (e: React.PointerEvent) => {
    inicio.current = { y: e.clientY, h, t: performance.now(), capturado: false };
  };
  const mover = (e: React.PointerEvent) => {
    if (!inicio.current) return;
    // se captura el puntero solo cuando de verdad arrastra: así los botones del resumen siguen funcionando
    if (!inicio.current.capturado) {
      if (Math.abs(inicio.current.y - e.clientY) < 6) return;
      inicio.current.capturado = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    const n = inicio.current.h + (inicio.current.y - e.clientY);
    setArrastre(Math.max(baja - 20, Math.min(alto * 0.95, n)));
  };
  const soltar = (e: React.PointerEvent) => {
    const i = inicio.current;
    inicio.current = null;
    if (!i) return;
    const dy = i.y - e.clientY, dt = performance.now() - i.t;
    setArrastre(null);
    if (!i.capturado) { // fue un toque, no un arrastre: solo la manija cambia de altura
      if ((e.target as HTMLElement).closest("[data-manija]")) onPosicion(posicion === "baja" ? "media" : posicion === "media" ? "alta" : "baja");
      return;
    }
    const final = i.h + dy, vel = dy / Math.max(dt, 1); // px/ms; un gesto rápido salta en esa dirección
    const orden: Posicion[] = ["baja", "media", "alta"];
    let p = orden.reduce((a, b) => (Math.abs(alturas[b] - final) < Math.abs(alturas[a] - final) ? b : a));
    if (Math.abs(vel) > 0.5) {
      const k = orden.indexOf(posicion) + (vel > 0 ? 1 : -1);
      p = orden[Math.max(0, Math.min(2, k))];
    }
    onPosicion(p);
  };

  return (
    <div ref={caja} className="absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-xl border-t border-borde bg-noche shadow-[0_-8px_24px_rgba(0,0,0,.35)]"
      style={{ height: h, transition: arrastre === null ? "height .22s cubic-bezier(.2,.8,.2,1)" : "none" }}>
      <div className="shrink-0 touch-none select-none" onPointerDown={empezar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
        <button type="button" data-manija className="flex w-full justify-center pb-1 pt-2.5" aria-label={posicion === "alta" ? "Bajar el panel" : "Subir el panel"}>
          <span className="h-1.5 w-11 rounded-full bg-hueso/30" />
        </button>
        {resumen}
      </div>
      <div className={`delgado min-h-0 flex-1 overscroll-contain ${posicion === "baja" && arrastre === null ? "invisible overflow-hidden" : "overflow-y-auto"}`}>{children}</div>
    </div>
  );
}
