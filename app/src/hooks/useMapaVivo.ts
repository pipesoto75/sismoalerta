import { useMemo } from "react";
import { useSismo } from "./SismoAlerta";
import { intensidadEnElTiempo, simularEscenario } from "../lib/escenario";
import { radioFrente } from "../lib/tiempos";
import { registrosEn, repeticionCargada } from "../lib/repeticion";

/**
 * Lo que el mapa debe mostrar ahora mismo: intensidades por estación (en vivo del detector, o calculadas si hay un
 * simulacro en curso), frentes de onda y epicentro.
 */
export function useMapaVivo() {
  const { intensidades, escenario, alerta, ahora } = useSismo();
  const sim = useMemo(() => (escenario ? simularEscenario(escenario) : null), [escenario]);

  return useMemo(() => {
    const rep = escenario?.repeticion ? repeticionCargada() : null;
    if (escenario && rep) {
      // repetición del 10 de agosto: lo que registró de verdad cada estación en este segundo
      const t = ahora - escenario.origen;
      const { mmi, pga } = registrosEn(rep, t);
      return {
        mmi, pga, t, sim,
        frentes: t > 0 ? { centro: escenario, p: radioFrente("P", escenario.prof, t), s: radioFrente("S", escenario.prof, t) } : null,
        epicentro: alerta && alerta.fase === "confirmada" ? { lat: alerta.lat, lon: alerta.lon } : null,
        epicentroReal: t > 0 ? escenario : null,
        enLinea: undefined as Set<string> | undefined,
      };
    }
    if (escenario && sim) {
      const t = ahora - escenario.origen;
      const mmi: Record<string, number> = {}, pga: Record<string, number> = {};
      for (const s of sim.estaciones) {
        const m = intensidadEnElTiempo(s, t, sim.duracionS);
        if (m > 1.05) { mmi[s.id] = m; pga[s.id] = s.pga * Math.min(1, (m - 1) / Math.max(0.1, s.mmi - 1)); }
      }
      return {
        mmi, pga, t, sim,
        frentes: t > 0 ? { centro: escenario, p: radioFrente("P", escenario.prof, t), s: radioFrente("S", escenario.prof, t) } : null,
        epicentro: alerta && alerta.fase === "confirmada" ? { lat: alerta.lat, lon: alerta.lon } : null,
        epicentroReal: t > 0 ? escenario : null,
        enLinea: undefined as Set<string> | undefined,
      };
    }
    const vivos = Object.entries(intensidades).filter(([, v]) => Date.now() / 1000 - v.t < 20);
    const real = alerta && alerta.fase === "confirmada" && !alerta.prueba ? alerta : null;
    const t = real ? ahora - real.origen : 0;
    return {
      mmi: Object.fromEntries(vivos.map(([k, v]) => [k, v.mmi])),
      pga: Object.fromEntries(vivos.map(([k, v]) => [k, v.pga])),
      t, sim: null,
      // con datos en vivo, las estaciones que no transmiten se dibujan huecas (no se sabe qué registran)
      enLinea: vivos.length ? new Set(vivos.map(([k]) => k)) : undefined,
      frentes: real ? { centro: real, p: radioFrente("P", real.profKm ?? 100, t), s: radioFrente("S", real.profKm ?? 100, t) } : null,
      epicentro: real ? { lat: real.lat, lon: real.lon } : null,
      epicentroReal: null,
    };
  }, [intensidades, escenario, sim, alerta, ahora]);
}
