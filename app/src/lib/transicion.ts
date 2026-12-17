import { flushSync } from "react-dom";

type ConTransicion = Document & { startViewTransition?: (cb: () => void) => unknown };

/**
 * Cambia la interfaz con una transición nativa del navegador (View Transitions): fundido cruzado entre lo viejo y lo
 * nuevo y, si hay elementos con el mismo `view-transition-name`, el elemento «viaja» de un lugar al otro.
 * Sin soporte o con «reducir movimiento», el cambio es inmediato.
 */
export function transicion(cambio: () => void) {
  const d = document as ConTransicion;
  if (!d.startViewTransition || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { cambio(); return; }
  d.startViewTransition(() => flushSync(cambio));
}
