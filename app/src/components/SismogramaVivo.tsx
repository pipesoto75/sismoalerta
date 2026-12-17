import { useEffect, useMemo, useRef, useState } from "react";
import uPlot, { type Options } from "uplot";
import "uplot/dist/uPlot.min.css";
import { horaCol } from "../lib/repeticion";
import { espectrograma, filtrar, type Filtro } from "../lib/sismogramas";
import type { TrazaContinua } from "../lib/miniseed";
import { ESTACIONES_VIVO, traerVivo } from "../lib/vivoSismograma";
import { fmt } from "./ui";

const EJE = { stroke: "#9CA1A9", grid: { stroke: "rgba(236,236,232,.06)", width: 1 }, ticks: { stroke: "rgba(236,236,232,.15)", width: 1, size: 4 },
  font: "11px IBM Plex Mono", labelFont: "12px IBM Plex Sans" };
const VENTANA_S = 300, CADA_S = 20;

/**
 * Sismograma en vivo de una estación pública: los últimos 5 minutos de la componente vertical, traídos de EarthScope
 * desde el navegador y actualizados cada 20 s.
 */
export function SismogramaVivo({ id, onCerrar, onVerRegistro }: { id: string; onCerrar?: () => void; onVerRegistro?: () => void }) {
  const meta = ESTACIONES_VIVO[id];
  const [traza, setTraza] = useState<TrazaContinua | null>(null);
  const [estado, setEstado] = useState<"cargando" | "ok" | "sin-datos" | "error">("cargando");
  const [actualizado, setActualizado] = useState(0);
  const [ahora, setAhora] = useState(Date.now() / 1000);
  const [filtro, setFiltro] = useState<Filtro>("altos");
  const [verEspectro, setVerEspectro] = useState(true);
  const caja = useRef<HTMLDivElement>(null), cajaE = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(800);

  useEffect(() => {
    let vivo = true;
    setTraza(null); setEstado("cargando");
    const traer = async () => {
      const ctl = new AbortController();
      const plazo = setTimeout(() => ctl.abort(), 15000);
      try {
        const tr = await traerVivo(id, VENTANA_S, ctl.signal);
        if (!vivo) return;
        if (tr && tr.y.length > tr.fs * 10) { setTraza(tr); setEstado("ok"); }
        else setEstado((e) => (e === "ok" ? e : "sin-datos"));
        setActualizado(Date.now() / 1000);
      } catch {
        if (vivo) setEstado((e) => (e === "ok" ? e : "error"));
      } finally { clearTimeout(plazo); }
    };
    void traer();
    const t = setInterval(() => void traer(), CADA_S * 1000);
    const reloj = setInterval(() => setAhora(Date.now() / 1000), 1000);
    return () => { vivo = false; clearInterval(t); clearInterval(reloj); };
  }, [id]);
  useEffect(() => {
    if (!onCerrar) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // sin la media y, si se conoce la sensibilidad, en micrómetros por segundo
  const escala = meta?.sens ? 1e6 / meta.sens : 1;
  const unidad = meta?.sens ? "µm/s" : "cuentas";
  const senal = useMemo(() => {
    if (!traza) return null;
    let m = 0;
    for (const v of traza.y) m += v;
    m /= traza.y.length;
    const y = Float32Array.from(traza.y, (v) => (v - m) * escala);
    return filtrar(y, traza.fs, filtro);
  }, [traza, filtro, escala]);
  const espectro = useMemo(() => (senal && traza ? espectrograma(senal, traza.fs, traza.inicio) : null), [senal, traza]);
  const fin = traza ? traza.inicio + traza.y.length / traza.fs : null;
  const retraso = fin ? Math.max(0, ahora - fin) : null;
  const pico = useMemo(() => {
    if (!senal) return null;
    let max = 0;
    for (const v of senal) max = Math.max(max, Math.abs(v));
    return max;
  }, [senal]);

  useEffect(() => {
    if (!traza || !senal || !caja.current) return;
    const xs = Float64Array.from({ length: senal.length }, (_, i) => traza.inicio + i / traza.fs);
    const sync = uPlot.sync(`vivo-${id}`);
    const opts: Options = {
      width: ancho, height: 230, padding: [12, 10, 0, 0],
      cursor: { sync: { key: sync.key }, drag: { x: true, y: false }, points: { show: false } },
      legend: { show: false },
      scales: { x: { time: false }, y: { range: (_u, mn, mx) => { const m = Math.max(Math.abs(mn), Math.abs(mx)) * 1.08 || 1; return [-m, m]; } } },
      axes: [
        { ...EJE, values: (_u, v) => v.map((x) => horaCol(x)), space: 90 },
        { ...EJE, size: 64, values: (_u, v) => v.map((x) => (Math.abs(x) >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : Math.abs(x) >= 1e3 ? `${(x / 1e3).toFixed(0)}k` : Math.abs(x) >= 10 ? x.toFixed(0) : x.toFixed(2))), label: unidad, labelSize: 16 },
      ],
      series: [{}, { stroke: "#ECECE8", width: 1 }],
      hooks: { setScale: [(u, k) => { if (k === "x" && plotE.current && plotE.current !== u) { const { min, max } = u.scales.x; plotE.current.setScale("x", { min: min!, max: max! }); } }] },
    };
    const plot = new uPlot(opts, [xs, senal as unknown as number[]], caja.current);
    plot.over.addEventListener("dblclick", () => plot.setScale("x", { min: xs[0], max: xs[xs.length - 1] }));
    const plotE: { current: uPlot | null } = { current: null };
    if (verEspectro && espectro && cajaE.current) {
      const img = espectro.imagen;
      plotE.current = new uPlot({
        width: ancho, height: 110, padding: [4, 10, 0, 0],
        cursor: { sync: { key: sync.key }, drag: { x: true, y: false }, points: { show: false } },
        legend: { show: false },
        scales: { x: { time: false }, y: { range: [0, espectro.fmax] } },
        axes: [{ ...EJE, show: false }, { ...EJE, size: 64, values: (_u, v) => v.map((x) => `${x} Hz`), splits: () => [0, 5, 10, 15, 20] }],
        series: [{}, { show: false }],
        hooks: {
          draw: [(u) => {
            const { top, height } = u.bbox;
            const a = Math.max(u.scales.x.min!, espectro.t0), b = Math.min(u.scales.x.max!, espectro.t1);
            if (b <= a) return;
            const sx = ((a - espectro.t0) / (espectro.t1 - espectro.t0)) * img.width, sw = ((b - a) / (espectro.t1 - espectro.t0)) * img.width;
            const dx = u.valToPos(a, "x", true), dw = u.valToPos(b, "x", true) - dx;
            u.ctx.drawImage(img, sx, 0, Math.max(1, sw), img.height, dx, top, dw, height);
          }],
          setScale: [(u, k) => { if (k === "x" && plot !== u) { const { min, max } = u.scales.x; plot.setScale("x", { min: min!, max: max! }); } }],
        },
      }, [Float64Array.from([xs[0], xs[xs.length - 1]]), [0, 0]], cajaE.current);
    }
    return () => { plot.destroy(); plotE.current?.destroy(); };
  }, [traza, senal, espectro, ancho, verEspectro, id, unidad]);

  return (
    <div className="flex h-full flex-col bg-noche">
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-borde py-2.5 pl-4 pr-14 sm:pr-4">
        <div className="mr-auto min-w-0">
          <p className="flex items-baseline gap-2">
            <span className="font-mono text-[15px] font-medium">{id}</span>
            {estado === "ok"
              ? <span className="flex items-center gap-1.5 text-[12.5px] text-[#4DB37A]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4DB37A]" />En vivo</span>
              : <span className="flex items-center gap-1.5 text-[12.5px] text-hueso/55"><span className="h-1.5 w-1.5 rounded-full bg-hueso/40" />{estado === "cargando" ? "Conectando" : "Sin señal"}</span>}
            {meta?.sitio && <span className="truncate text-[13px] text-hueso/55">{meta.sitio}</span>}
          </p>
          <p className="text-[12px] text-hueso/55">
            Componente vertical {meta?.canal} · últimos 5 minutos · {traza ? `${traza.fs} muestras/s` : estado === "cargando" ? "conectando…" : "sin datos recientes"}
            {retraso !== null && <> · retraso <span className="font-mono">{retraso < 90 ? `${Math.round(retraso)} s` : `${Math.round(retraso / 60)} min`}</span></>}
          </p>
        </div>
        <div className="flex items-center gap-1 text-[12.5px]" role="group" aria-label="Filtro">
          {([["crudo", "Sin filtro"], ["altos", "> 1 Hz"], ["banda", "1–10 Hz"]] as const).map(([k, txt]) => (
            <button key={k} type="button" onClick={() => setFiltro(k)} aria-pressed={filtro === k}
              className={`rounded-sm border px-2 py-1 ${filtro === k ? "border-hueso/50 text-hueso" : "border-borde text-hueso/55 hover:text-hueso"}`}>{txt}</button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-[12.5px] text-hueso/70"><input type="checkbox" checked={verEspectro} onChange={(e) => setVerEspectro(e.target.checked)} className="accent-[#E5392B]" />Espectrograma</label>
        {onCerrar && <button type="button" onClick={onCerrar} className="absolute right-3 top-2.5 flex h-9 w-9 items-center justify-center rounded-md border border-borde text-hueso/60 hover:text-hueso sm:static sm:h-8 sm:w-8" aria-label="Cerrar sismograma">✕</button>}
      </div>
      <div className="delgado min-h-0 flex-1 overflow-y-auto px-2 pt-1">
        {estado === "cargando" && <p className="p-4 text-[13.5px] text-hueso/50">Conectando con la estación…</p>}
        {estado === "sin-datos" && (
          <p className="p-4 text-[13.5px] text-hueso/70">La estación no ha enviado datos en los últimos 5 minutos. Puede estar en mantenimiento o sin conexión; se vuelve a consultar cada {CADA_S} s.</p>
        )}
        {estado === "error" && (
          <p className="p-4 text-[13.5px] text-hueso/70">No se pudo traer la señal en vivo desde EarthScope. Se vuelve a intentar cada {CADA_S} s.</p>
        )}
        <div ref={caja} className="sismograma" />
        <div ref={cajaE} className={`sismograma ${verEspectro ? "" : "hidden"}`} />
        {traza && pico !== null && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-2 py-2 text-[12.5px] text-hueso/60">
            <span>Pico <span className="font-mono text-hueso/85">{pico >= 1000 ? `${(pico / 1000).toFixed(1)} k` : fmt(pico, pico >= 10 ? 0 : 2)} {unidad}</span></span>
            {traza.huecos > 0 && <span>Huecos <span className="font-mono text-hueso/85">{fmt(traza.huecos / traza.fs, 0)} s</span></span>}
            <span>Actualizado <span className="font-mono text-hueso/85">{horaCol(actualizado)}</span></span>
            <span className="ml-auto text-hueso/55">Arrastre para acercar · doble clic para ver todo</span>
          </div>
        )}
        <p className="px-2 pb-3 text-[11.5px] text-hueso/55">
          Datos públicos en tiempo real de EarthScope (servicio FDSN), sin corregir por la respuesta del instrumento.
          {onVerRegistro && <> <button type="button" onClick={onVerRegistro} className="underline underline-offset-2 hover:text-hueso">Ver el registro de esta estación del 10 de agosto</button>.</>}
        </p>
      </div>
    </div>
  );
}
