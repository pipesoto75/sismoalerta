import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useSismo } from "../hooks/SismoAlerta";
import { ciudadMasCercana } from "../lib/ubicacion";
import { CIUDADES } from "../lib/tipos";
import { Icon } from "./Icon";
import { Interruptor } from "./ui";

/** Hoja de activación: sonido (ya activado con el toque), dónde está la persona y si comparte su punto aproximado. */
export function Activacion() {
  const s = useSismo();
  useEffect(() => {
    if (!s.activacionAbierta) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && s.cerrarActivacion();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [s.activacionAbierta, s]);
  const cerca = s.ubicacion ? ciudadMasCercana(s.ubicacion) : null;
  const msgUbicacion: Record<string, string> = {
    buscando: "Buscando su ubicación…",
    denegada: "El navegador no dio permiso. Puede habilitarlo en la configuración del sitio o elegir una ciudad.",
    fuera: "Su ubicación está fuera de Colombia: elija una ciudad.",
    "no-disponible": "No se pudo obtener la ubicación. Elija una ciudad.",
  };
  return (
    <AnimatePresence>
      {s.activacionAbierta && (
        <motion.div className="fixed inset-0 z-[55] flex items-end justify-center bg-noche/70 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={s.cerrarActivacion}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="titulo-activacion" onClick={(e) => e.stopPropagation()}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ duration: 0.3, ease: "easeOut" }}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-hueso/10 bg-basalto p-6 sm:rounded-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow-onda">Paso a paso</p>
                <h2 id="titulo-activacion" className="mt-2 text-[28px] leading-tight">Prepare este teléfono</h2>
              </div>
              <button type="button" onClick={s.cerrarActivacion} className="btn-o min-h-[44px] px-3 py-2" aria-label="Cerrar"><Icon nombre="cerrar" /></button>
            </div>

            <ol className="mt-6 space-y-6">
              <li className="flex gap-4">
                <Paso n={1} hecho={s.alertasActivas} />
                <div className="flex-1">
                  <p className="font-semibold">Sonido</p>
                  <p className="muted text-[15px]">{s.alertasActivas ? "Activo. Sonará la sirena aunque esté en otra página de SismoAlerta." : "Toque el botón para que el navegador permita el sonido."}</p>
                  {!s.alertasActivas && <button type="button" className="btn mt-3" onClick={s.activarAlertas}><Icon nombre="volumen" />Activar sonido</button>}
                </div>
              </li>
              <li className="flex gap-4">
                <Paso n={2} hecho={!!s.ubicacion || s.prefs.ciudad !== "Mi ubicación"} />
                <div className="flex-1">
                  <p className="font-semibold">¿Dónde está?</p>
                  <p className="muted text-[15px]">Con su ubicación, la cuenta regresiva se calcula para el punto exacto donde está. Se guarda solo en este teléfono.</p>
                  {s.ubicacion && cerca ? (
                    <p className="mt-3 flex items-center gap-2 text-[15px] text-onda">
                      <Icon nombre="ubicacion" className="h-5 w-5" />Ubicación lista · a {Math.round(cerca.km)} km de {cerca.ciudad}
                    </p>
                  ) : (
                    <button type="button" className="btn-onda mt-3" onClick={s.pedirUbicacion} disabled={s.estadoUbicacion === "buscando"}>
                      <Icon nombre="ubicacion" />{s.estadoUbicacion === "buscando" ? "Buscando…" : "Usar mi ubicación"}
                    </button>
                  )}
                  {msgUbicacion[s.estadoUbicacion] && s.estadoUbicacion !== "buscando" && <p className="mt-2 text-[14px] text-magma">{msgUbicacion[s.estadoUbicacion]}</p>}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {CIUDADES.map((c) => (
                      <button key={c} type="button" onClick={() => s.cambiarPrefs({ ciudad: c })} aria-pressed={s.prefs.ciudad === c}
                        className={`rounded-full border px-3 py-1.5 text-[14px] transition ${s.prefs.ciudad === c ? "border-magma text-hueso" : "border-hueso/15 text-hueso/65 hover:text-hueso"}`}>
                        {c}
                      </button>
                    ))}
                    {s.ubicacion && (
                      <button type="button" onClick={() => s.cambiarPrefs({ ciudad: "Mi ubicación" })} aria-pressed={s.prefs.ciudad === "Mi ubicación"}
                        className={`rounded-full border px-3 py-1.5 text-[14px] transition ${s.prefs.ciudad === "Mi ubicación" ? "border-onda text-onda" : "border-hueso/15 text-hueso/65"}`}>
                        Mi ubicación
                      </button>
                    )}
                  </div>
                </div>
              </li>
              <li className="flex gap-4">
                <Paso n={3} hecho={false} opcional />
                <div className="flex-1">
                  <p className="font-semibold">Durante la charla <span className="font-normal text-hueso/50">(opcional)</span></p>
                  <div className="mt-2">
                    <Interruptor icono="mapa" activo={s.prefs.compartir} onCambio={(v) => s.cambiarPrefs({ compartir: v })}
                      etiqueta="Aparecer en el mapa del presentador"
                      descripcion="Un punto aproximado (±1 km), sin nombre ni número. Se borra en 3 horas." />
                  </div>
                  {s.prefs.compartir && !s.ubicacion && <p className="mt-2 text-[14px] text-hueso/60">Primero use su ubicación (paso 2).</p>}
                  <p className="mt-2 text-[13px] text-hueso/50">Detalles en la <Link to="/privacidad" onClick={s.cerrarActivacion} className="underline underline-offset-2 hover:text-magma">política de privacidad</Link>.</p>
                </div>
              </li>
            </ol>
            <button type="button" className="btn mt-8 w-full" onClick={s.cerrarActivacion}><Icon nombre="check" />Listo, deje esta página abierta</button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Paso({ n, hecho, opcional = false }: { n: number; hecho: boolean; opcional?: boolean }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-mono text-[15px] ${hecho ? "border-onda bg-onda text-noche" : opcional ? "border-hueso/20 text-hueso/50" : "border-hueso/40"}`}>
      {hecho ? <Icon nombre="check" className="h-4 w-4" /> : n}
    </span>
  );
}
