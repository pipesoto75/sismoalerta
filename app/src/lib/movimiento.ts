import { useEffect, useState } from "react";

/** true si la persona pidió reducir el movimiento en su sistema (prefers-reduced-motion). */
export function useMenosMovimiento() {
  const consulta = "(prefers-reduced-motion: reduce)";
  const [reducir, setReducir] = useState(() => typeof matchMedia !== "undefined" && matchMedia(consulta).matches);
  useEffect(() => {
    const m = matchMedia(consulta);
    const cambio = () => setReducir(m.matches);
    m.addEventListener("change", cambio);
    return () => m.removeEventListener("change", cambio);
  }, []);
  return reducir;
}
