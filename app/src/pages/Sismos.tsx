import { useEffect, useMemo, useRef, useState } from "react";
import { useRecordado } from "../lib/recordar";
import { Link } from "react-router-dom";
import { URL_API, useSismo } from "../hooks/SismoAlerta";
import { MapaMonitor, colorProfundidad, RANGOS_PROFUNDIDAD } from "../components/MapaMonitor";
import { Hoja, useEsMovil, type Posicion as PosHoja } from "../components/Hoja";
import { Icon } from "../components/Icon";
import { fmt } from "../components/ui";
import { distanciaGrados, KM_POR_GRADO } from "../lib/tiempos";
import type { SismoCatalogo } from "../lib/catalogoSgc";
import { catalogoUsgs } from "../lib/catalogoUsgs";
import { arreglarLista, mezclarCatalogos, origenCorto, type SismoMezcla } from "../lib/mezcla";
import { LIMITES } from "../lib/lugares";
import { transicion } from "../lib/transicion";

import { geoContains } from "d3-geo";
import type { Feature } from "geojson";
import paises from "../data/paises.json";

const COLOMBIA = (paises as unknown as { features: Feature[] }).features.find((f) => (f.properties as { nombre: string }).nombre === "Colombia")!;
/** En Colombia (o frente a sus costas: el catálogo lo nombra con un municipio colombiano). */
const enColombia = (q: { lat: number; lon: number; lugar: string }) => /colombia/i.test(q.lugar) || geoContains(COLOMBIA, [q.lon, q.lat]);

type Sismo = SismoCatalogo;
interface Catalogo { fuente: string; actualizado: number; dias: number; mmin: number; sismos: Sismo[] }

// el SGC publica todos los sismos de los últimos 5 días y los destacados de los últimos 30
const PERIODOS = [{ dias: 1, txt: "24 h" }, { dias: 5, txt: "5 días" }, { dias: 30, txt: "30 días" }];
const MAGS = [2, 3, 4, 5];
/** El SGC publica todos los sismos de los últimos 5 días, pero para 30 días solo los destacados (M 4 o más). */
const MAG_30_DIAS = 4;
const FECHA = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Bogota" });

function hace(seg: number) {
  if (seg < 90) return "hace un momento";
  if (seg < 3600) return `hace ${Math.round(seg / 60)} min`;
  if (seg < 86400) return `hace ${Math.round(seg / 3600)} h`;
  const d = Math.round(seg / 86400);
  return `hace ${d} ${d === 1 ? "día" : "días"}`;
}

/** Sismos recientes en Colombia según el catálogo del Servicio Geológico Colombiano (o del EMSC / USGS si el SGC no responde). */
export default function Sismos() {
  const s = useSismo();
  const movil = useEsMovil();
  const [dias, setDias] = useRecordado("sismos.dias", 5);
  const [mmin, setMmin] = useRecordado("sismos.mmin", 2);
  const [cat, setCat] = useState<Catalogo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  // /sismos?id=… (desde la notificación de un sismo nuevo) abre ese sismo
  const idUrl = new URLSearchParams(location.search).get("id")?.slice(0, 40) ?? null;
  const [elegido, setElegido] = useRecordado<string | null>("sismos.elegido", idUrl, !!idUrl);
  const [hoja, setHoja] = useRecordado<PosHoja>("sismos.hoja", "media");
  const [soloColombia, setSoloColombia] = useRecordado("sismos.soloColombia", true);
  /** «auto»: SGC si responde, si no EMSC y luego USGS. «usgs»: solo el catálogo del USGS (se filtra a Colombia).
   *  «mixto»: el SGC para Colombia y el USGS para el resto, sin repetir los sismos que salen en los dos. */
  const [fuente, setFuente] = useRecordado<"auto" | "usgs" | "mixto">("sismos.fuente", "auto");

  // el USGS sin «Solo Colombia» se consulta para todo el planeta
  const mundial = fuente !== "auto" && !soloColombia;

  // al cambiar cualquier filtro, la lista vuelve al principio (si no, queda un espacio vacío donde estaba el scroll)
  const inicioLista = useRef<HTMLDivElement>(null);
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    let el = inicioLista.current?.parentElement ?? null;
    while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
    el?.scrollTo({ top: 0, behavior: "smooth" });
  }, [dias, mmin, fuente, soloColombia]);

  useEffect(() => {
    let vivo = true;
    const clave = `sismoalerta.catalogo.${fuente}${mundial ? ".mundo" : ""}.${dias}.${mmin}`;
    let guardado: Catalogo | null = null;
    try { const c = JSON.parse(localStorage.getItem(clave) ?? "null"); if (c?.sismos) guardado = { ...c, sismos: arreglarLista(c.sismos) }; } catch { /* nada guardado */ }
    setCat(guardado);                       // al cambiar de fuente no se queda mostrando la lista de la otra
    // al volver a la app el celular tarda unos segundos en recuperar la conexión: antes de mostrar un error se
    // reintenta pronto (3 s y 10 s), y al volver a la pestaña o recuperar internet se consulta de inmediato
    let fallos = 0, enCurso = false;
    let reintento: ReturnType<typeof setTimeout> | undefined;
    const fallo = (msg: string) => {
      if (!vivo) return;
      fallos++;
      if (fallos <= 2) { clearTimeout(reintento); reintento = setTimeout(() => void traer(), (fallos === 1 ? 3000 : 10000) * (0.6 + 0.8 * Math.random())); }
      else setError(msg);
    };
    const traer = async () => {
      if (enCurso || !vivo) return;
      enCurso = true;
      try { await traerUnaVez(); } finally { enCurso = false; }
    };
    const traerUnaVez = async () => {
      setCargando(true);
      const guardar = (d0: Catalogo) => {
        fallos = 0;
        const d = { ...d0, sismos: arreglarLista(d0.sismos) };
        setCat(d); setError(null);
        try { localStorage.setItem(clave, JSON.stringify(d)); } catch { /* lleno o privado */ }
      };
      const usgs = async (nombre: string) => {
        const ctl = new AbortController();
        const plazo = setTimeout(() => ctl.abort(), 25000);
        const sismos = await catalogoUsgs(dias, mmin, ctl.signal, mundial).finally(() => clearTimeout(plazo));
        if (vivo) guardar({ fuente: nombre, actualizado: Date.now() / 1000, dias, mmin, sismos });
      };
      const sgcApi = async (): Promise<Catalogo> => {
        if (!URL_API) throw new Error("sin API");
        const ctl = new AbortController();
        const plazo = setTimeout(() => ctl.abort(), 20000);
        const r = await fetch(`${URL_API.replace(/\/$/, "")}/sismos?dias=${dias}&mmin=${mmin}&fuente=auto`, { signal: ctl.signal })
          .finally(() => clearTimeout(plazo));
        if (!r.ok) throw new Error(String(r.status));
        return (await r.json()) as Catalogo;
      };
      // SGC + USGS: los dos a la vez; si uno falla, se muestra el otro
      if (fuente === "mixto") {
        const ctl = new AbortController();
        const plazo = setTimeout(() => ctl.abort(), 25000);
        const [a, b] = await Promise.allSettled([sgcApi(), catalogoUsgs(dias, mmin, ctl.signal, mundial).finally(() => clearTimeout(plazo))]);
        if (!vivo) return;
        try {
          if (a.status === "rejected" && b.status === "rejected") throw new Error("sin datos");
          const sgc = a.status === "fulfilled" ? a.value : null, us = b.status === "fulfilled" ? b.value : [];
          // si una de las dos fuentes falla, el nombre lo dice (antes decía «SGC + USGS» aunque el USGS no hubiera llegado)
          const nombre = sgc && b.status === "fulfilled" ? `${origenCorto(sgc.fuente)} + USGS`
            : sgc ? `${origenCorto(sgc.fuente)} (el USGS no respondió)` : "USGS (el SGC no respondió)";
          guardar({ fuente: nombre, actualizado: Date.now() / 1000, dias, mmin,
            sismos: mezclarCatalogos(arreglarLista(sgc?.sismos ?? []), sgc ? origenCorto(sgc.fuente) : "SGC", us) });
        } catch { fallo("No se pudo consultar el catálogo. Se muestra lo último guardado, si hay."); }
        finally { setCargando(false); }
        return;
      }
      // USGS: directo desde el navegador (no depende de la API propia)
      if (fuente === "usgs") {
        try { await usgs(mundial ? "USGS (todo el mundo)" : "USGS"); }
        catch { fallo("El USGS no respondió. Se muestra lo último guardado, si hay."); }
        finally { if (vivo) setCargando(false); }
        return;
      }
      // 2) la API de SismoAlerta (SGC); si falla, el USGS directo como respaldo
      try {
        if (!URL_API) throw new Error("sin API");
        const ctl = new AbortController();
        const plazo = setTimeout(() => ctl.abort(), 20000);
        const r = await fetch(`${URL_API.replace(/\/$/, "")}/sismos?dias=${dias}&mmin=${mmin}&fuente=${fuente}`, { signal: ctl.signal })
          .finally(() => clearTimeout(plazo));
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as Catalogo;
        if (!vivo) return;
        guardar(d);
      } catch {
        try { await usgs("USGS (respaldo: el SGC no respondió)"); }
        catch { fallo("No se pudo consultar el catálogo. Se muestra lo último guardado, si hay."); }
      } finally {
        if (vivo) setCargando(false);
      }
    };
    void traer();
    const id = setInterval(() => void traer(), 60_000);
    const alVolver = () => { if (document.visibilityState === "visible") { fallos = 0; void traer(); } };
    const enLinea = () => { fallos = 0; void traer(); };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", enLinea);
    return () => {
      vivo = false; clearInterval(id); clearTimeout(reintento);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", enLinea);
    };
  }, [dias, mmin, fuente, mundial]);

  /** Dentro de la región que cubren el mapa, las estaciones y el simulador (Colombia y alrededores). */
  const enRegion = (q: { lat: number; lon: number }) =>
    q.lat >= LIMITES.lat[0] && q.lat <= LIMITES.lat[1] && q.lon >= LIMITES.lon[0] && q.lon <= LIMITES.lon[1];
  const lista = useMemo(() => (cat?.sismos ?? []).filter((q) => !soloColombia || enColombia(q)), [cat, soloColombia]);
  const sel = lista.find((x) => x.id === elegido) ?? null;
  // la magnitud y el nombre del sismo «viajan» de la fila de la lista a la ficha (elemento compartido)
  const elegirDesdeLista = (id: string, fila: HTMLElement) => {
    // (si ya hay una ficha abierta, ella tiene esos nombres: entonces solo hay fundido, para no repetir nombres)
    const mag = elegido ? null : fila.querySelector<HTMLElement>("[data-vt=mag]");
    const lugar = elegido ? null : fila.querySelector<HTMLElement>("[data-vt=lugar]");
    if (mag) mag.style.viewTransitionName = "sismo-mag";
    if (lugar) lugar.style.viewTransitionName = "sismo-lugar";
    transicion(() => {
      if (mag) mag.style.viewTransitionName = "";
      if (lugar) lugar.style.viewTransitionName = "";
      setElegido(id);
      if (movil) setHoja("baja");
    });
  };
  // los sismos lejanos (México, China…) también salen en el mapa del mundo, pero no se pueden simular: las estaciones
  // y el simulador solo cubren Colombia y sus alrededores
  const enMapa = lista;
  const selLejano = !!sel && !enRegion(sel);
  const stats = useMemo(() => {
    if (!lista.length) return null;
    const max = lista.reduce((a, b) => (b.mag > a.mag ? b : a));
    const sup = lista.filter((x) => x.prof < 70).length;
    return { n: lista.length, max, sup, ultimo: lista[0] };
  }, [lista]);
  const distUsuario = (q: Sismo) => (s.ubicacion ? distanciaGrados(s.ubicacion.lat, s.ubicacion.lon, q.lat, q.lon) * KM_POR_GRADO : null);

  const filtros = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex overflow-hidden rounded-md border border-borde" role="group" aria-label="Periodo">
        {PERIODOS.map((p) => {
          const bloqueado = p.dias > 5 && mmin < MAG_30_DIAS;
          return (
            <button key={p.dias} type="button" onClick={() => setDias(p.dias)} aria-pressed={dias === p.dias} disabled={bloqueado}
              title={bloqueado ? `30 días solo para M ${MAG_30_DIAS}+` : undefined}
              className={`min-h-[36px] px-3 text-[13.5px] ${dias === p.dias ? "bg-hueso text-noche" : bloqueado ? "cursor-not-allowed text-hueso/25" : "text-hueso/65"}`}>{p.txt}</button>
          );
        })}
      </div>
      <div className="flex overflow-hidden rounded-md border border-borde" role="group" aria-label="Magnitud mínima">
        {MAGS.map((m) => (
          <button key={m} type="button" onClick={() => { setMmin(m); if (m < MAG_30_DIAS && dias > 5) setDias(5); }} aria-pressed={mmin === m}
            className={`min-h-[36px] px-2.5 font-mono text-[13px] ${mmin === m ? "bg-hueso text-noche" : "text-hueso/65"}`}>M{m}+</button>
        ))}
      </div>
      <div className="flex overflow-hidden rounded-md border border-borde" role="group" aria-label="Fuente del catálogo">
        {([["auto", "SGC"], ["usgs", "USGS"], ["mixto", "SGC + USGS"]] as const).map(([k, txt]) => (
          <button key={k} type="button" aria-pressed={fuente === k}
            onClick={() => { setFuente(k); setElegido(null); if (k === "usgs") setSoloColombia(true); }}
            className={`min-h-[36px] px-3 text-[13.5px] ${fuente === k ? "bg-hueso text-noche" : "text-hueso/65"}`}>{txt}</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[13px] text-hueso/70">
        <input type="checkbox" checked={soloColombia} onChange={(e) => setSoloColombia(e.target.checked)} className="h-4 w-4 accent-[#E5392B]" />Solo Colombia
      </label>
    </div>
  );

  const resumen = (
    <div className="space-y-3 px-4 pb-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[16px] font-semibold">{soloColombia ? "Sismos en Colombia" : "Sismos recientes"}</p>
        <p className="text-[12.5px] text-hueso/55">{cargando ? "Actualizando…" : stats ? `${stats.n} sismos` : ""}</p>
      </div>
      {filtros}
    </div>
  );

  const ficha = sel && (
    <div className="absolute inset-x-3 top-3 z-20 rounded-md border border-borde bg-noche/95 p-3 shadow-lg sm:left-3 sm:right-auto sm:w-[380px]">
      <div className="flex items-start gap-3">
        <span style={{ viewTransitionName: "sismo-mag" }}><Magnitud m={sel.mag} prof={sel.prof} grande /></span>
        <div className="min-w-0 flex-1">
          <p className="w-fit text-[15px] font-semibold leading-snug" style={{ viewTransitionName: "sismo-lugar" }}>{sel.lugar || "Sin nombre de lugar"}</p>
          <p className="text-[13px] text-hueso/60">{FECHA.format(new Date(sel.t * 1000))} · {hace(s.ahora - sel.t)}</p>
        </div>
        <button type="button" onClick={() => setElegido(null)} className="text-hueso/50 hover:text-hueso" aria-label="Cerrar">✕</button>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
        <div><dt className="text-hueso/50">Profundidad</dt><dd className="font-mono">{fmt(sel.prof, 0)} km</dd></div>
        <div><dt className="text-hueso/50">Magnitud</dt><dd className="font-mono">{fmt(sel.mag)} {sel.tipoMag}</dd></div>
        <div><dt className="text-hueso/50">{distUsuario(sel) !== null ? "De usted" : "Posición"}</dt>
          <dd className="font-mono">{distUsuario(sel) !== null ? `${fmt(distUsuario(sel)!, 0)} km` : `${sel.lat.toFixed(2)}, ${sel.lon.toFixed(2)}`}</dd></div>
      </dl>
      {(sel.municipios || sel.estado || sel.agencia || sel.sentido || sel.pgaMax !== undefined || sel.mecanismo) && (
        <div className="mt-3 flex gap-3 border-t border-borde pt-3 text-[13px]">
          <div className="min-w-0 flex-1 space-y-1">
            {sel.municipios && <p><span className="text-hueso/50">Municipios cercanos: </span>{sel.municipios}</p>}
            {sel.estado && <p><span className="text-hueso/50">Estado: </span>{/manual|review/i.test(sel.estado) ? "revisado por un sismólogo del SGC" : "automático (puede cambiar)"}</p>}
            {sel.agencia && <p><span className="text-hueso/50">Calculado por: </span>{/^SGC/i.test(sel.agencia) ? "Servicio Geológico Colombiano (vía EMSC)" : sel.agencia}</p>}
            {sel.sentido !== undefined && <p><span className="text-hueso/50">Reportes de «lo sentí»: </span><span className="font-mono">{sel.sentido}</span></p>}
            {sel.pgaMax !== undefined && <p><span className="text-hueso/50">PGA máximo registrado: </span><span className="font-mono">{fmt(sel.pgaMax, 1)} gal</span></p>}
          </div>
          {sel.mecanismo && (
            <figure className="shrink-0 text-center">
              <img src={sel.mecanismo} alt="Mecanismo focal (pelota de playa) calculado por el SGC" className="h-16 w-16 rounded-full bg-white p-0.5" loading="lazy" referrerPolicy="no-referrer"
                onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }} />
              <figcaption className="mt-1 text-[11px] text-hueso/55">Mecanismo focal</figcaption>
            </figure>
          )}
        </div>
      )}
      {selLejano ? (
        <p className="mt-3 rounded-md border border-borde bg-hueso/[0.04] px-3 py-2 text-[13px] leading-snug text-hueso/70">
          Este sismo ocurrió lejos de Colombia: se muestra en el mapa, pero no se puede simular, porque las estaciones y el
          simulador solo cubren Colombia y sus alrededores.
        </p>
      ) : (
      <Link to={`/simulador?lat=${sel.lat}&lon=${sel.lon}&prof=${sel.prof}&mag=${sel.mag}&nombre=${encodeURIComponent(`M ${fmt(sel.mag)} · ${sel.lugar || "catálogo SGC"}`.slice(0, 60))}`}
        className="btn-o mt-3 w-full"><Icon nombre="mapa" className="h-4 w-4" />Simular este sismo y su alerta</Link>
      )}
    </div>
  );

  const detalle = (
    <div ref={inicioLista} className="space-y-4 p-4">
      {error && <p className="rounded-md border border-magma/40 bg-magma/[0.06] px-3 py-2 text-[13px] text-hueso/80">{error}</p>}
      {stats && (
        <div className="grid grid-cols-3 gap-2">
          <Cifra k="Sismos" v={String(stats.n)} sub={`M ${mmin}+ · ${PERIODOS.find((p) => p.dias === dias)?.txt}${dias > 5 && cat?.fuente === "Servicio Geológico Colombiano" ? " (destacados)" : ""}`} />
          <Cifra k="El mayor" v={`M ${fmt(stats.max.mag)}`} sub={stats.max.lugar.split(",")[0] || "–"} />
          <Cifra k="Superficiales" v={`${Math.round((100 * stats.sup) / stats.n)} %`} sub="menos de 70 km" />
        </div>
      )}
      <ul className="foco-lista divide-y divide-borde/70">
        {lista.map((q) => (
          <li key={q.id}>
            <button type="button" onClick={(ev) => elegirDesdeLista(q.id, ev.currentTarget)} aria-pressed={q.id === elegido}
              className={`flex w-full items-center gap-3 py-2.5 text-left ${q.id === elegido ? "bg-hueso/[0.05]" : "hover:bg-hueso/[0.03]"}`}>
              <span data-vt="mag"><Magnitud m={q.mag} prof={q.prof} /></span>
              <span className="min-w-0 flex-1">
                <span data-vt="lugar" className="block w-fit max-w-full truncate text-[14.5px]">{q.lugar || "Sin nombre de lugar"}</span>
                <span className="block text-[12.5px] text-hueso/50">{hace(s.ahora - q.t)} · {fmt(q.prof, 0)} km de profundidad{!enRegion(q) && " · lejos de Colombia"}
                  {fuente === "mixto" && (q as SismoMezcla).origen && <span className="ml-1.5 rounded-sm border border-borde px-1 font-mono text-[10.5px] text-hueso/60">{(q as SismoMezcla).origen}</span>}</span>
              </span>
            </button>
          </li>
        ))}
        {!lista.length && !cargando && !error && <li className="py-6 text-center text-[13.5px] text-hueso/50">No hay sismos con estos filtros.</li>}
      </ul>
      <div>
        <p className="label">Profundidad del foco</p>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-hueso/70">
          {RANGOS_PROFUNDIDAD.map((r) => (
            <li key={r.txt} className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full" style={{ background: colorProfundidad(r.km) }} />{r.txt}</li>
          ))}
        </ul>
        <p className="mt-2 text-[12.5px] text-hueso/55">El tamaño del círculo crece con la magnitud.</p>
      </div>
      {cat && (
        <p className="text-[12px] leading-snug text-hueso/55">
          {fuente === "mixto" && <>Se combinan dos catálogos: el del SGC para Colombia y el del USGS para el resto; si un sismo aparece en los dos (menos de 90 s y 150 km de diferencia) se muestra el del SGC. </>}
          {mundial && dias > 7 && mmin < 2.5 && <>Para 30 días en todo el mundo, el USGS publica solo los sismos de M 2,5 o más. </>}
          Fuente: {cat.fuente}{cat.fuente === "Servicio Geológico Colombiano" ? " (feeds públicas de su página de sismos)" : ""}.{dias > 5 && cat.fuente === "Servicio Geológico Colombiano" && " Para más de 5 días el SGC publica solo los sismos destacados."}{!cat.fuente.startsWith("Servicio") && (cat.sismos.some((q) => /^SGC/i.test(q.agencia ?? ""))
            ? ` ${cat.sismos.filter((q) => /^SGC/i.test(q.agencia ?? "")).length} de ${cat.sismos.length} sismos los calculó el SGC y los reenvió al EMSC; los demás son de otras agencias.`
            : ` Las magnitudes y lugares del ${cat.fuente.split(" ")[0]} pueden diferir de los del SGC.`)} Localizaciones y magnitudes preliminares: pueden cambiar cuando el SGC las revisa. Se actualiza cada minuto
          (última consulta {hace(s.ahora - cat.actualizado)}). La información oficial es la que publica el Servicio Geológico Colombiano.
        </p>
      )}
    </div>
  );

  const mapa = (margen: number) => (
    <MapaMonitor className="h-full w-full" sinEstaciones sismos={enMapa} sismoElegido={elegido} onSismo={(id) => { setElegido(id); if (movil) setHoja("media"); }}
      usuario={s.ubicacion} margenInferior={margen} seguir={sel} seguirId={elegido} volverAlSoltar={false} titulo="Mapa de los sismos recientes" mundial recordarVista="sismos" />
  );

  if (movil) {
    return (
      <section className="relative h-[calc(100dvh-56px-56px-env(safe-area-inset-bottom)-var(--franja,0px))] overflow-hidden">
        <div className="absolute inset-0">{mapa(150)}{ficha}</div>
        <Hoja posicion={hoja} onPosicion={setHoja} baja={150} resumen={resumen}>{detalle}</Hoja>
      </section>
    );
  }
  return (
    <section className="flex h-[calc(100dvh-56px-var(--franja,0px))]">
      <aside className="delgado w-[420px] shrink-0 overflow-y-auto border-r border-borde">
        <div className="space-y-3 border-b border-borde p-4">
          <p className="eyebrow">Catálogo</p>
          <h1 className="text-[22px] leading-tight">{soloColombia ? "Sismos recientes en Colombia" : "Sismos recientes"}</h1>
          {filtros}
        </div>
        {detalle}
      </aside>
      <div className="relative flex-1">{mapa(0)}{ficha}</div>
    </section>
  );
}

function Magnitud({ m, prof, grande = false }: { m: number; prof: number; grande?: boolean }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-md font-mono font-semibold text-[#0B0D10] ${grande ? "h-12 w-14 text-[19px]" : "h-9 w-11 text-[15px]"}`}
      style={{ background: colorProfundidad(prof) }} title={`Magnitud ${fmt(m)} · ${fmt(prof, 0)} km`}>{fmt(m)}</span>
  );
}

function Cifra({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="rounded-md border border-borde p-2.5">
      <p className="text-[11.5px] text-hueso/50">{k}</p>
      <p className="dato mt-0.5 text-[19px] leading-tight">{v}</p>
      {sub && <p className="truncate text-[11.5px] text-hueso/55">{sub}</p>}
    </div>
  );
}
