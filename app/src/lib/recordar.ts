import { useCallback, useState, type Dispatch, type SetStateAction } from "react";

/**
 * Estado que sobrevive al cambiar de pestaña (y a recargar la página mientras dure la sesión del navegador): los filtros
 * de Sismos, el sismo elegido, la posición de la hoja, el escenario del simulador… Se guarda en memoria y en
 * sessionStorage, que es de esta pestaña del navegador y se borra al cerrarla.
 */
const memoria = new Map<string, unknown>();
const PREFIJO = "sismoalerta.ui.";

export function leerRecordado<T>(clave: string): T | undefined {
  if (memoria.has(clave)) return memoria.get(clave) as T;
  try {
    const v = sessionStorage.getItem(PREFIJO + clave);
    if (v !== null) { const x = JSON.parse(v) as T; memoria.set(clave, x); return x; }
  } catch { /* privado o lleno */ }
  return undefined;
}
export function guardarRecordado(clave: string, v: unknown) {
  memoria.set(clave, v);
  try { sessionStorage.setItem(PREFIJO + clave, JSON.stringify(v)); } catch { /* privado o lleno */ }
}

/** Como useState, pero recuerda el valor. `forzar`: usar `inicial` aunque haya algo guardado (p. ej. un enlace). */
export function useRecordado<T>(clave: string, inicial: T | (() => T), forzar = false): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => {
    const ini = typeof inicial === "function" ? (inicial as () => T)() : inicial;
    if (forzar) { guardarRecordado(clave, ini); return ini; }
    const g = leerRecordado<T>(clave);
    return g === undefined ? ini : g;
  });
  const set = useCallback<Dispatch<SetStateAction<T>>>((x) => {
    setV((prev) => {
      const nuevo = typeof x === "function" ? (x as (p: T) => T)(prev) : x;
      guardarRecordado(clave, nuevo);
      return nuevo;
    });
  }, [clave]);
  return [v, set];
}
