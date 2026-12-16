import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useSismo } from "../hooks/SismoAlerta";
import { useMapaVivo } from "../hooks/useMapaVivo";
import { descripcionMagnitud } from "../lib/alerta";
import { sirenaSonando } from "../lib/sonido";
import { CIUDADES, type Alerta, type Lugar } from "../lib/tipos";
import { Icon } from "./Icon";
import { MapaMonitor } from "./MapaMonitor";
import { PASOS_PROTECCION, Pictograma } from "./Pictograma";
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
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[60] overflow-y-auto bg-noche">
          <Contenido a={alerta} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Contenido({ a }: { a: Alerta }) {
  const s = useSismo();
  const vivo = useMapaVivo();
  const reducir = useReducedMotion();
  const seg = s.segundosS(a);
  const inicial = useRef<number | null>(null);
  if (inicial.current === null && seg !== null && seg > 0) inicial.current = seg;
  const [sonando, setSonando] = useState(true);
  useEffect(() => { const id = setInterval(() => setSonando(sirenaSonando()), 500); return () => clearInterval(id); }, []);
  const cancelada = a.fase === "cancelada";
  const llegando = !cancelada && seg !== null && seg <= 0 && seg > -40;
  const paso = !cancelada && seg !== null && seg <= -40;
  const progreso = seg !== null && inicial.current ? Math.max(0, Math.min(1, seg / inicial.current)) : 0;
  const lugares = [...(s.ubicacion ? ["Mi ubicación"] : []), ...CIUDADES] as Lugar[];

  if (cancelada) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center px-6 py-16 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-onda/15"><Icon nombre="check" className="h-8 w-8 text-onda" /></span>
        <h1 id="titulo-alerta" className="h-hero mt-6">Alerta cancelada</h1>
        <p className="muted mt-4 max-w-lg text-[17px]">Las estaciones vecinas no confirmaron la detección: no era un sismo fuerte. Puede seguir con lo que hacía.</p>
        <button type="button" className="btn mt-8" onClick={() => s.minimizar(a.id)}>Cerrar</button>
      </div>
    );
  }

  return (
    <div className={`min-h-full ${llegando && !reducir ? "animate-sacudida" : ""}`}>
      {/* franja superior: lo esencial, legible a dos metros */}
      <div className="relative overflow-hidden bg-rojo">
        {/* la preliminar lleva franjas: aún no la confirma la red */}
        {a.fase === "preliminar" && <div className="pointer-events-none absolute inset-0 opacity-60 [background-image:repeating-linear-gradient(-45deg,rgba(0,0,0,.22)_0_16px,transparent_16px_32px)]" />}
        <div className="relative mx-auto flex max-w-5xl flex-col px-5 pb-8 pt-4 md:pb-10">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-sm bg-black/25 px-2.5 py-1 text-[13px] font-semibold text-white">
                {a.fase === "preliminar" ? "Alerta preliminar · 1 estación" : `Alerta sísmica · ${a.nEstaciones} estaciones`}
              </span>
              {a.prueba && <span className="rounded-sm bg-white px-2.5 py-1 text-[13px] font-bold text-rojo">{a.id.startsWith("repeticion") ? "Repetición · 10 de agosto" : "Simulacro"}</span>}
            </div>
            <div className="flex gap-2">
              {sonando && <button type="button" onClick={s.silenciar} className="flex h-11 items-center gap-2 rounded-md bg-black/25 px-4 text-[14px] font-semibold text-white" aria-label="Silenciar la sirena">
                <Icon nombre="silencio" className="h-5 w-5" /><span className="hidden sm:inline">Silenciar</span></button>}
              <button type="button" onClick={() => s.minimizar(a.id)} className="flex h-11 w-11 items-center justify-center rounded-md bg-black/25 text-white" aria-label="Minimizar la alerta">
                <Icon nombre="cerrar" /></button>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center gap-6 text-center text-white md:flex-row md:items-center md:gap-10 md:text-left">
            {!paso && (
              <div className="relative h-44 w-44 shrink-0 md:h-56 md:w-56" aria-live="assertive">
                <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
                  <circle cx="50" cy="50" r="46" fill="rgba(0,0,0,.18)" stroke="rgba(255,255,255,.2)" strokeWidth="4" />
                  <circle cx="50" cy="50" r="46" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - progreso} />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-[76px] font-semibold leading-none tracking-tight md:text-[96px]">{seg === null ? "–" : Math.max(0, Math.ceil(seg))}</span>
                  <span className="text-[14px] font-medium text-white/80">segundos</span>
                </div>
              </div>
            )}
            <div>
              <h1 id="titulo-alerta" className="text-[clamp(2.2rem,7vw,4rem)] font-bold leading-[1] tracking-[-0.02em]">
                {llegando ? "¡Protéjase ya!" : paso ? "Ya pasó la sacudida fuerte" : "Sismo fuerte"}
              </h1>
              <p className="mt-3 text-[18px] font-medium text-white/90 md:text-[21px]">
                {paso ? "Revise si hay heridos y fugas de gas. Pueden venir réplicas."
                  : llegando ? <>La onda S está llegando a {nombreLugar(s.prefs.ciudad)}.</>
                  : <>La onda S llega a {nombreLugar(s.prefs.ciudad)} en {seg === null ? "–" : Math.max(0, Math.ceil(seg))} s. Agáchese, cúbrase y sujétese.</>}
              </p>
              <p className="mt-2 text-[14px] text-white/70">{descripcionMagnitud(a.magnitud)}{a.magnitud ? ` · M ${fmt(a.magnitud)}` : ""} · la cuenta es prudente: puede llegar un poco después, nunca antes.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-5 px-5 py-6 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <ul className="grid grid-cols-3 gap-2">
            {PASOS_PROTECCION.map((p) => (
              <li key={p.accion} className="flex flex-col items-center rounded-lg border border-borde bg-basalto p-3 text-center">
                <Pictograma accion={p.accion} className="h-16 w-20 sm:h-20 sm:w-24" animado />
                <span className="mt-1 text-[15px] font-semibold">{p.titulo}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {lugares.map((c) => {
              const x = s.segundosS(a, c);
              return (
                <button key={c} type="button" onClick={() => s.cambiarPrefs({ ciudad: c })} aria-pressed={c === s.prefs.ciudad}
                  className={`rounded-md border p-2.5 text-left transition ${c === s.prefs.ciudad ? "border-magma bg-magma/10" : "border-borde hover:border-hueso/25"}`}>
                  <span className={`block text-[12.5px] ${c === "Mi ubicación" ? "text-onda" : "text-hueso/65"}`}>{c}</span>
                  <span className="dato text-[19px]">{x === null ? "–" : x <= 0 ? "llegó" : `${Math.ceil(x)} s`}</span>
                </button>
              );
            })}
          </div>
          {!s.alertasActivas && (
            <button type="button" onClick={s.activarAlertas} className="btn mt-3 w-full"><Icon nombre="volumen" />Activar sonido en este teléfono</button>
          )}
        </div>
        <div className="overflow-hidden rounded-lg border border-borde">
          <MapaMonitor encuadre="eje" className="h-[320px] lg:h-[380px]" intensidades={vivo.mmi} frentes={vivo.frentes}
            epicentro={a.fase === "confirmada" ? a : null} usuario={s.ubicacion} ciudadDestacada={s.prefs.ciudad} controles={false}
            titulo="Mapa del Eje Cafetero con el sismo en curso" />
        </div>
        <p className="text-[12.5px] text-hueso/45 lg:col-span-2">
          Prototipo académico, no oficial. La información oficial es la del Servicio Geológico Colombiano y la UNGRD.
          Alerta {a.id} v{a.version} · llegó {fmt(a.retrasoS, 2)} s después de publicada.
        </p>
      </div>
    </div>
  );
}
