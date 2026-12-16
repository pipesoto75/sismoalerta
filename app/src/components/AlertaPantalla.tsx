import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useSismo } from "../hooks/SismoAlerta";
import { descripcionMagnitud } from "../lib/alerta";
import { radioFrente } from "../lib/tiempos";
import { CIUDADES, type Alerta, type Lugar } from "../lib/tipos";
import { PASOS_PROTECCION, Pictograma } from "./Pictograma";
import { Icon } from "./Icon";
import { Mapa } from "./Mapa";
import { fmt, nombreLugar } from "./ui";

/** Alerta a pantalla completa. Se monta en el Layout: aparece en cualquier página. */
export function AlertaPantalla() {
  const { alerta, minimizada, minimizar } = useSismo();
  const visible = !!alerta && minimizada !== alerta.id;
  useEffect(() => {
    if (!visible) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && alerta && minimizar(alerta.id);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [visible, alerta, minimizar]);
  return (
    <AnimatePresence>
      {visible && alerta && (
        <motion.div key="alerta" role="alertdialog" aria-modal="true" aria-labelledby="titulo-alerta"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
          className="fixed inset-0 z-[60] overflow-y-auto bg-noche/95 backdrop-blur-md">
          <Contenido a={alerta} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Contenido({ a }: { a: Alerta }) {
  const { prefs, ahora, segundosS, minimizar, alertasActivas, activarAlertas, cambiarPrefs, ubicacion } = useSismo();
  const reducir = useReducedMotion();
  const seg = segundosS(a);
  const inicial = useRef<number | null>(null);
  if (inicial.current === null && seg !== null && seg > 0) inicial.current = seg;
  const cancelada = a.fase === "cancelada";
  const llegando = !cancelada && seg !== null && seg <= 0 && seg > -40;
  const paso = !cancelada && seg !== null && seg <= -40;
  const prof = a.profKm ?? 100;
  const t = ahora - a.origen;
  const frentes = a.fase === "confirmada" ? { centro: a, p: radioFrente("P", prof, t), s: radioFrente("S", prof, t) } : null;
  const sacudidas = CIUDADES.filter((c) => (segundosS(a, c) ?? 1) <= 0);
  const progreso = seg !== null && inicial.current ? Math.max(0, Math.min(1, seg / inicial.current)) : 0;

  return (
    <div className={`min-h-full ${a.fase === "preliminar" ? "franjas" : ""} ${llegando && !reducir ? "animate-sacudida" : ""}`}>
      <div className="container-x flex min-h-screen flex-col py-5 md:py-8">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {cancelada ? (
              <span className="tag"><Icon nombre="check" className="h-4 w-4" />Cancelada</span>
            ) : a.fase === "preliminar" ? (
              <span className="tag-magma"><Icon nombre="alerta" className="h-4 w-4" />Preliminar · 1 estación</span>
            ) : (
              <span className="tag-magma"><Icon nombre="escudo" className="h-4 w-4" />Confirmada · {a.nEstaciones} estaciones</span>
            )}
            {a.prueba && <span className="tag">Simulación · no es un sismo real</span>}
          </div>
          <button type="button" onClick={() => minimizar(a.id)} className="btn-o min-h-[44px] px-3 py-2" aria-label="Minimizar la alerta">
            <Icon nombre="cerrar" />
          </button>
        </div>

        {cancelada ? (
          <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
            <Icon nombre="check" className="h-16 w-16 text-onda" />
            <h1 id="titulo-alerta" className="h-hero mt-6">Alerta cancelada</h1>
            <p className="muted mt-4 max-w-xl text-[18px]">
              El sistema revisó las estaciones vecinas y descartó la detección: no era un sismo fuerte. Puede seguir con lo que hacía.
            </p>
          </div>
        ) : (
          <div className="grid flex-1 items-center gap-8 py-6 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="eyebrow">{a.fase === "preliminar" ? "Alerta preliminar · posible sismo fuerte" : "Alerta sísmica"}</p>
              <h1 id="titulo-alerta" className="h-hero mt-3">
                {llegando ? "¡Protéjase ya!" : paso ? "La sacudida fuerte ya pasó" : "Agáchese, cúbrase y sujétese"}
              </h1>

              {!paso && (
                <div className="mt-8 flex items-center gap-6">
                  <div className="relative h-40 w-40 shrink-0 sm:h-52 sm:w-52" aria-live="assertive">
                    <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
                      <circle cx="50" cy="50" r="45" fill="none" stroke="#F2EEE6" strokeOpacity=".1" strokeWidth="5" />
                      <circle cx="50" cy="50" r="45" fill="none" stroke="#FF5533" strokeWidth="5" strokeLinecap="round"
                        pathLength={1} strokeDasharray={1} strokeDashoffset={1 - progreso} />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="dato text-[64px] leading-none sm:text-[84px]">{seg === null ? "–" : Math.max(0, Math.ceil(seg))}</span>
                      <span className="label mt-1">segundos</span>
                    </div>
                  </div>
                  <div>
                    <p className="text-[20px] font-semibold leading-snug sm:text-[24px]">
                      {llegando ? <>La onda S está llegando a <span className="text-magma">{nombreLugar(prefs.ciudad)}</span></> :
                        <>para la onda S en <span className="text-magma">{nombreLugar(prefs.ciudad)}</span></>}
                    </p>
                    <p className="muted mt-2 text-[15px]">
                      {descripcionMagnitud(a.magnitud)}{a.magnitud ? ` · M ${fmt(a.magnitud)}` : ""} · la cuenta es prudente: puede llegar un poco después, nunca antes.
                    </p>
                  </div>
                </div>
              )}
              {paso && (
                <p className="muted mt-6 max-w-xl text-[18px]">
                  Revise si hay heridos, huela por si hay fugas de gas y salga con calma si la estructura está dañada. Pueden venir réplicas.
                </p>
              )}

              <ul className="mt-8 grid grid-cols-3 gap-3">
                {PASOS_PROTECCION.map((p) => (
                  <li key={p.accion} className="flex flex-col items-center rounded-xl border border-hueso/10 bg-noche/60 p-3 text-center">
                    <Pictograma accion={p.accion} className="h-16 w-16 sm:h-20 sm:w-20" animado />
                    <span className="mt-1 text-[16px] font-semibold">{p.titulo}</span>
                    <span className="mt-0.5 hidden text-[13px] leading-snug text-hueso/60 sm:block">{p.texto}</span>
                  </li>
                ))}
              </ul>

              {!alertasActivas && (
                <button type="button" onClick={activarAlertas} className="btn mt-5 w-full sm:w-auto">
                  <Icon nombre="volumen" />Activar sonido en este teléfono
                </button>
              )}
            </div>

            <div className="space-y-4">
              <div className="card overflow-hidden p-0">
                <Mapa encuadre="eje" epicentro={a.fase === "confirmada" ? a : null} frentes={frentes} ciudad={prefs.ciudad} sacudidas={sacudidas} usuario={ubicacion}
                  titulo="Mapa del Eje Cafetero con el epicentro y los frentes de onda" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([...(ubicacion ? ["Mi ubicación"] : []), ...CIUDADES] as Lugar[]).map((c) => {
                  const s = segundosS(a, c);
                  return (
                    <button key={c} type="button" onClick={() => cambiarPrefs({ ciudad: c })}
                      className={`rounded-lg border p-2.5 text-left transition ${c === prefs.ciudad ? "border-magma" : "border-hueso/10 hover:border-hueso/30"}`}
                      aria-pressed={c === prefs.ciudad}>
                      <span className={`block text-[13px] ${c === "Mi ubicación" ? "text-onda" : "text-hueso/70"}`}>{c}</span>
                      <span className="dato text-[20px]">{s === null ? "–" : s <= 0 ? "llegó" : `${Math.ceil(s)} s`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <p className="mt-auto border-t border-hueso/10 pt-4 text-[13px] text-hueso/55">
          Prototipo académico, no oficial. La información oficial es la del Servicio Geológico Colombiano y la UNGRD.
          {!cancelada && ` · Alerta ${a.id} v${a.version} · llegó ${fmt(a.retrasoS, 2)} s después de publicada (ruta ${a.ruta}).`}
        </p>
      </div>
    </div>
  );
}
