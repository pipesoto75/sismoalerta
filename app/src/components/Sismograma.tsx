import { useEffect, useMemo, useRef, useState } from "react";
import uPlot, { type AlignedData, type Options } from "uplot";
import "uplot/dist/uPlot.min.css";
import { horaCol } from "../lib/repeticion";
import { cargarIndice, cargarTraza, espectrograma, filtrar, type Filtro, type IndiceSismogramas, type MetaEstacion, type Traza } from "../lib/sismogramas";
import { conRelleno } from "../lib/sintetico";

/** Traza ya calculada (p. ej. sintética de una simulación) en lugar del registro del 10 de agosto. */
export interface FuenteSismograma { traza: Traza; meta: MetaEstacion; origenUnix: number; unidad: string; titulo: string; nota: string }
import { fmt } from "./ui";

const EJE = { stroke: "#9CA1A9", grid: { stroke: "rgba(236,236,232,.06)", width: 1 }, ticks: { stroke: "rgba(236,236,232,.15)", width: 1, size: 4 },
  font: "11px IBM Plex Mono", labelFont: "12px IBM Plex Sans" };
const MARCAS = [
  { clave: "pick", txt: "P detectada", color: "#ECECE8", guion: [] as number[] },
  { clave: "p_teo", txt: "P teórica", color: "#5AA9DC", guion: [5, 4] },
  { clave: "s_teo", txt: "S teórica", color: "#E5392B", guion: [5, 4] },
] as const;

/**
 * Visor de sismograma de una estación (registro real del 10 de agosto): traza completa de la componente vertical con
 * zoom (arrastrar), filtros, llegadas P y S, y espectrograma alineado. Si hay una repetición en curso, la traza crece
 * en tiempo real hasta el segundo `t` y la vista la sigue, como en GlobalQuake.
 */
export function Sismograma({ id, t = null, onCerrar, crecer = true, fuente }: { id: string; t?: number | null; onCerrar?: () => void; crecer?: boolean; fuente?: FuenteSismograma }) {
  const [indice, setIndice] = useState<IndiceSismogramas | null>(null);
  const [traza, setTraza] = useState<Traza | null>(null);
  const [error, setError] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("crudo");
  const [seguir, setSeguir] = useState(t !== null && crecer);
  const [verEspectro, setVerEspectro] = useState(true);
  const caja = useRef<HTMLDivElement>(null), cajaE = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null), plotE = useRef<uPlot | null>(null);
  const tRef = useRef(t); tRef.current = t;
  const [ancho, setAncho] = useState(800);

  useEffect(() => {
    let vivo = true;
    setTraza(null); setError(false);
    if (fuente) { setTraza(fuente.traza); return; }
    // en la repetición la traza se prolonga con su propio ruido de fondo: está viva desde el primer segundo
    const relleno = t !== null;
    Promise.all([cargarIndice(), cargarTraza(id)])
      .then(([i, tr]) => { if (vivo) { setIndice(i); setTraza(relleno ? conRelleno(tr) : tr); } })
      .catch(() => vivo && setError(true));
    return () => { vivo = false; };
  }, [id, fuente]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!onCerrar) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);
  useEffect(() => { setSeguir(t !== null && crecer); }, [t !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const meta = fuente?.meta ?? indice?.est[id];
  const origenUnix = fuente?.origenUnix ?? indice?.origen_unix ?? 0;
  const unidad = fuente?.unidad ?? "cuentas";
  const senal = useMemo(() => (traza ? filtrar(traza.y, traza.fs, filtro) : null), [traza, filtro]);
  const espectro = useMemo(() => (senal && traza ? espectrograma(senal, traza.fs, traza.t0) : null), [senal, traza]);
  // en la repetición las cifras solo usan lo registrado hasta ahora (no se adelanta el futuro)
  const hastaS = t !== null && crecer ? Math.floor(t) : null;
  const stats = useMemo(() => {
    if (!senal || !traza) return null;
    const fin = hastaS === null ? senal.length : Math.max(0, Math.min(senal.length, Math.floor((hastaS - traza.t0) * traza.fs)));
    let max = 0, imax = 0;
    for (let i = 0; i < fin; i++) { const v = Math.abs(senal[i]); if (v > max) { max = v; imax = i; } }
    const nr = Math.min(fin, Math.round(60 * traza.fs));
    const ruido = Math.sqrt(senal.slice(0, nr).reduce((a, v) => a + v * v, 0) / Math.max(1, nr)) || 1;
    return { max, tmax: traza.t0 + imax / traza.fs, snr: max / ruido };
  }, [senal, traza, hastaS]);

  // gráfica principal y espectrograma (dos uPlot con el cursor y el zoom sincronizados)
  useEffect(() => {
    if (!traza || !senal || !caja.current || !meta || (!indice && !fuente)) return;
    const xs = Float64Array.from({ length: senal.length }, (_, i) => traza.t0 + i / traza.fs);
    const hora = (v: number) => horaCol(origenUnix + v);
    const sync = uPlot.sync(`sis-${id}`);
    const marcas = (u: uPlot) => {
      const c = u.ctx, { top, height } = u.bbox, dpr = devicePixelRatio;
      c.save();
      const linea = (x: number, color: string, guion: readonly number[], txt?: string) => {
        const px = Math.round(u.valToPos(x, "x", true));
        if (px < u.bbox.left || px > u.bbox.left + u.bbox.width) return;
        c.strokeStyle = color; c.lineWidth = 1.5 * dpr; c.setLineDash(guion.map((g) => g * dpr));
        c.beginPath(); c.moveTo(px, top); c.lineTo(px, top + height); c.stroke();
        if (txt) { c.setLineDash([]); c.fillStyle = color; c.font = `${11 * dpr}px IBM Plex Sans`; c.fillText(txt, px + 4 * dpr, top + 13 * dpr); }
      };
      linea(0, "rgba(236,236,232,.35)", [2, 3], "Origen");
      for (const m of MARCAS) { const v = meta[m.clave]; if (typeof v === "number") linea(v, m.color, m.guion, u === plot.current ? m.txt.split(" ")[0] : undefined); }
      const ahora = tRef.current;
      if (ahora !== null) linea(ahora, "#E3C93B", [], u === plot.current ? "Ahora" : undefined);
      c.restore();
    };
    const datos = (): AlignedData => {
      const ahora = tRef.current;
      if (ahora === null || !crecer) return [xs, senal];
      // en la repetición solo existe lo registrado hasta este segundo
      const n = Math.max(0, Math.min(senal.length, Math.floor((ahora - traza.t0) * traza.fs)));
      const y: (number | null)[] = Array.from(senal.subarray(0, n));
      y.length = senal.length;
      return [xs, y as unknown as number[]];
    };
    const opts: Options = {
      width: ancho, height: 230, padding: [12, 10, 0, 0],
      cursor: { sync: { key: sync.key }, drag: { x: true, y: false }, points: { show: false } },
      legend: { show: false },
      scales: { x: { time: false }, y: { range: (_u, mn, mx) => { const m = Math.max(Math.abs(mn), Math.abs(mx)) * 1.08 || 1; return [-m, m]; } } },
      axes: [
        { ...EJE, values: (_u, v) => v.map(hora), space: 90 },
        { ...EJE, size: 64, values: (_u, v) => v.map((x) => (Math.abs(x) >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : Math.abs(x) >= 1e3 ? `${(x / 1e3).toFixed(0)}k` : Math.abs(x) >= 10 ? x.toFixed(0) : x.toFixed(2))), label: unidad, labelSize: 16 },
      ],
      series: [{}, { stroke: "#ECECE8", width: 1, spanGaps: false }],
      hooks: { draw: [marcas], setScale: [(u, k) => { if (k === "x" && plotE.current && plotE.current !== u) { const { min, max } = u.scales.x; plotE.current.setScale("x", { min: min!, max: max! }); } }] },
    };
    plot.current?.destroy();
    plot.current = new uPlot(opts, datos(), caja.current);
    plot.current.over.addEventListener("dblclick", () => plot.current?.setScale("x", { min: xs[0], max: xs[xs.length - 1] }));

    plotE.current?.destroy(); plotE.current = null;
    if (verEspectro && espectro && cajaE.current) {
      const img = espectro.imagen;
      const optsE: Options = {
        width: ancho, height: 120, padding: [4, 10, 0, 0],
        cursor: { sync: { key: sync.key }, drag: { x: true, y: false }, points: { show: false } },
        legend: { show: false },
        scales: { x: { time: false }, y: { range: [0, espectro.fmax] } },
        axes: [{ ...EJE, show: false }, { ...EJE, size: 64, values: (_u, v) => v.map((x) => `${x} Hz`), splits: () => [0, 5, 10, 15, 20] }],
        series: [{}, { show: false }],
        hooks: {
          draw: [(u) => {
            const { left, top, width, height } = u.bbox;
            const ahora = tRef.current;
            const xmin = u.scales.x.min!, xmax = u.scales.x.max!;
            const fin = ahora === null || !crecer ? espectro.t1 : Math.min(espectro.t1, ahora);
            const a = Math.max(xmin, espectro.t0), b = Math.min(xmax, fin);
            if (b > a) {
              const sx = ((a - espectro.t0) / (espectro.t1 - espectro.t0)) * img.width, sw = ((b - a) / (espectro.t1 - espectro.t0)) * img.width;
              const dx = u.valToPos(a, "x", true), dw = u.valToPos(b, "x", true) - dx;
              u.ctx.imageSmoothingEnabled = true;
              u.ctx.drawImage(img, sx, 0, Math.max(1, sw), img.height, dx, top, dw, height);
            }
            u.ctx.save(); u.ctx.beginPath(); u.ctx.rect(left, top, width, height); u.ctx.clip(); marcas(u); u.ctx.restore();
          }],
          setScale: [(u, k) => { if (k === "x" && plot.current && plot.current !== u) { const { min, max } = u.scales.x; plot.current.setScale("x", { min: min!, max: max! }); } }],
        },
      };
      plotE.current = new uPlot(optsE, [Float64Array.from([xs[0], xs[xs.length - 1]]), [0, 0]], cajaE.current);
    }
    return () => { plot.current?.destroy(); plot.current = null; plotE.current?.destroy(); plotE.current = null; };
  }, [traza, senal, espectro, ancho, verEspectro, id, meta, indice, origenUnix, unidad]); // eslint-disable-line react-hooks/exhaustive-deps

  // repetición en curso: la traza crece y la vista la sigue (60 s hacia atrás)
  useEffect(() => {
    const u = plot.current;
    if (!u || !traza || !senal || t === null) return;
    if (!crecer) { u.redraw(false); plotE.current?.redraw(false); return; }
    const n = Math.max(0, Math.min(senal.length, Math.floor((t - traza.t0) * traza.fs)));
    const y: (number | null)[] = Array.from(senal.subarray(0, n)); y.length = senal.length;
    const xs = u.data[0];
    u.setData([xs, y as unknown as number[]], !seguir);
    if (seguir) u.setScale("x", { min: t - 60, max: t + 6 });
    else u.redraw(false);
    plotE.current?.redraw(false);
  }, [t, seguir, traza, senal]);

  return (
    <div className="flex h-full flex-col bg-noche">
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-borde py-2.5 pl-4 pr-14 sm:pr-4">
        <div className="mr-auto min-w-0">
          <p className="flex items-baseline gap-2"><span className="font-mono text-[15px] font-medium">{id}</span>
            {meta && <span className="truncate text-[13px] text-hueso/55">{meta.canal} · {meta.tipo} · a {fmt(meta.dist_km, 0)} km del epicentro</span>}</p>
          <p className="text-[12px] text-hueso/55">{fuente ? fuente.titulo : "Registro real del 10 de agosto de 2026"} · componente vertical · {traza ? `${traza.fs} muestras/s` : "cargando…"}</p>
        </div>
        <div className="flex items-center gap-1 text-[12.5px]" role="group" aria-label="Filtro">
          {([["crudo", "Sin filtro"], ["altos", "> 1 Hz"], ["banda", "1–10 Hz"]] as const).map(([k, txt]) => (
            <button key={k} type="button" onClick={() => setFiltro(k)} aria-pressed={filtro === k}
              className={`rounded-sm border px-2 py-1 ${filtro === k ? "border-hueso/50 text-hueso" : "border-borde text-hueso/55 hover:text-hueso"}`}>{txt}</button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-[12.5px] text-hueso/70"><input type="checkbox" checked={verEspectro} onChange={(e) => setVerEspectro(e.target.checked)} className="accent-[#E5392B]" />Espectrograma</label>
        {t !== null && crecer && <label className="flex items-center gap-1.5 text-[12.5px] text-hueso/70"><input type="checkbox" checked={seguir} onChange={(e) => setSeguir(e.target.checked)} className="accent-[#E5392B]" />Seguir en vivo</label>}
        {onCerrar && <button type="button" onClick={onCerrar} className="absolute right-3 top-2.5 flex h-9 w-9 items-center justify-center rounded-md border border-borde text-hueso/60 hover:text-hueso sm:static sm:h-8 sm:w-8" aria-label="Cerrar sismograma">✕</button>}
      </div>
      <div className="delgado min-h-0 flex-1 overflow-y-auto px-2 pt-1">
        {error && <p className="p-4 text-[13.5px] text-magma">No se pudo cargar el registro de esta estación.</p>}
        {!traza && !error && <p className="p-4 text-[13.5px] text-hueso/50">Cargando el sismograma…</p>}
        <div ref={caja} className="sismograma" />
        <div ref={cajaE} className={`sismograma ${verEspectro ? "" : "hidden"}`} />
        {meta && stats && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-2 py-2 text-[12.5px] text-hueso/60">
            {MARCAS.map((m) => typeof meta[m.clave] === "number" && (
              <span key={m.clave} className="flex items-center gap-1.5"><span className="inline-block h-3 w-0 border-l-2" style={{ borderColor: m.color, borderLeftStyle: m.guion.length ? "dashed" : "solid" }} />
                {m.txt} <span className="font-mono text-hueso/85">+{fmt(meta[m.clave] as number, 1)} s</span></span>
            ))}
            <span>Pico <span className="font-mono text-hueso/85">{stats.max >= 1e6 ? `${(stats.max / 1e6).toFixed(2)} M` : stats.max >= 1e3 ? `${(stats.max / 1e3).toFixed(1)} k` : fmt(stats.max, stats.max >= 10 ? 0 : 2)} {unidad}</span> a <span className="font-mono text-hueso/85">{stats.tmax >= 0 ? "+" : ""}{fmt(stats.tmax, 1)} s</span></span>
            <span>Señal/ruido <span className="font-mono text-hueso/85">{stats.snr >= 1000 ? "> 1000" : fmt(stats.snr, 0)}</span></span>
            <span className="ml-auto text-hueso/55">Arrastre para acercar · doble clic para ver todo</span>
          </div>
        )}
        <p className="px-2 pb-3 text-[11.5px] text-hueso/55">{fuente ? fuente.nota : <>Amplitud en cuentas del digitalizador, sin corregir por la respuesta del instrumento{meta?.tipo === "Acelerógrafo" ? " (este equipo mide aceleración)" : " (este equipo mide velocidad)"}. Datos: Red Sismológica Nacional de Colombia (SGC).</>}</p>
      </div>
    </div>
  );
}
