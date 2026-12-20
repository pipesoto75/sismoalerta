import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRecordado } from "../lib/recordar";
import { Link } from "react-router-dom";
import { useSismo } from "../hooks/SismoAlerta";
import { useMapaVivo } from "../hooks/useMapaVivo";
import { colorIntensidad, grado, mmiDesdePga } from "../lib/intensidad";
import { ciudadMasCercana } from "../lib/ubicacion";
import { CIUDADES } from "../lib/tipos";
import { cobertura } from "../lib/cobertura";
import { Icon } from "../components/Icon";
import { MapaMonitor } from "../components/MapaMonitor";
import { Hoja, useEsMovil, type Posicion as PosHoja } from "../components/Hoja";
const VisorEstacion = lazy(() => import("../components/VisorEstacion").then((m) => ({ default: m.VisorEstacion })));
import { fmt, nombreLugar } from "../components/ui";
import { fechaCol, horaCol } from "../lib/repeticion";
import diezago from "../data/diezago.json";
import { catalogoUsgs } from "../lib/catalogoUsgs";
import type { SismoCatalogo } from "../lib/catalogoSgc";
import { LIMITES } from "../lib/lugares";
import { distanciaGrados, KM_POR_GRADO } from "../lib/tiempos";

/** Sismos de M 4,5 o más en todo el mundo en los últimos 7 días (USGS), para ver la actividad del planeta en el mapa.
 *  Solo se muestran: el simulador sigue limitado a Colombia y sus alrededores, donde están las estaciones. */
function useSismosMundo() {
  const [sismos, setSismos] = useState<SismoCatalogo[]>([]);
  useEffect(() => {
    let ctl = new AbortController();
    const leer = () => { ctl.abort(); ctl = new AbortController(); catalogoUsgs(7, 4.5, ctl.signal, true).then(setSismos).catch(() => { /* sin red: se queda lo que había */ }); };
    leer();
    const x = setInterval(leer, 5 * 60_000);
    return () => { clearInterval(x); ctl.abort(); };
  }, []);
  return sismos;
}
const haceTxt = (s: number) => (s < 3600 ? `hace ${Math.max(1, Math.round(s / 60))} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} d`);

/** Monitor en vivo: barra lateral con el estado y el mapa con las 137 estaciones según la intensidad que registran. */
export default function Monitor() {
  const s = useSismo();
  const vivo = useMapaVivo();
  const enCurso = !!s.escenario || (!!s.alerta && s.alerta.fase !== "cancelada");
  const etiquetas = s.alerta && s.alerta.fase !== "cancelada"
    ? Object.fromEntries(CIUDADES.map((c) => { const x = s.segundosS(s.alerta!, c); return [c, x === null ? "" : x <= 0 ? "llegó" : `${Math.ceil(x)} s`]; }))
    : {};
  const sacudidas = s.alerta ? CIUDADES.filter((c) => (s.segundosS(s.alerta!, c) ?? 1) <= 0) : [];
  const [sis, setSis] = useState<string | null>(null);
  // segundo del sismo en curso (repetición o simulación), para que el sismograma avance con él
  const tSis = !s.simulando || !s.escenario ? null
    : s.escenario.repeticion ? Math.round(vivo.t * 4) / 4 : Math.round((s.ahora - s.escenario.origen) * 4) / 4;

  const movil = useEsMovil();
  const [hoja, setHoja] = useRecordado<PosHoja>("monitor.hoja", "baja");
  const mundo = useSismosMundo();
  const [elegido, setElegido] = useRecordado<string | null>("monitor.elegido", null);
  const sel = s.escenario ? null : mundo.find((q) => q.id === elegido) ?? null;
  // durante una repetición o simulación no se muestran, para no confundirlos con el sismo en curso
  const sismosMapa = useMemo(() => (s.escenario ? [] : mundo.map((q) => ({ ...q,
    titulo: `M ${fmt(q.mag)} · ${q.lugar || "sin lugar"} · ${fmt(q.prof, 0)} km de profundidad · ${haceTxt(Date.now() / 1000 - q.t)} (USGS)` }))), [mundo, s.escenario]);

  const paneles = (<>
    <Estado enCurso={enCurso} t={vivo.t} />
    <SuLugar />
    <PanelPga key={s.escenario?.id ?? "vivo"} mmi={vivo.mmi} pga={vivo.pga} />
    <MasIntensas mmi={vivo.mmi} pga={vivo.pga} onElegir={setSis} />
    <Registro />
    <div className="grid grid-cols-2 gap-2 p-4">
      {s.simulacroPanel ? (<>
        <p className="col-span-2 rounded-md border border-magma/40 bg-magma/10 px-3 py-2 text-[13.5px] text-hueso/80">Simulacro enviado desde el panel de la charla. Solo el panel lo puede detener.</p>
        <button type="button" onClick={s.silenciar} className="btn-o col-span-2"><Icon nombre="volumen" className="h-4 w-4" />Silenciar la sirena</button>
      </>) : s.simulando ? (
        <button type="button" onClick={s.detenerSimulacion} className="btn-o col-span-2"><Icon nombre="pausa" className="h-4 w-4" />{s.escenario?.repeticion ? "Detener la repetición" : "Detener simulación"}</button>
      ) : (<>
        <button type="button" onClick={() => { if (!s.alertasActivas) s.activarAlertas(); s.repetir(20); setHoja("baja"); }} className="btn-o col-span-2"><Icon nombre="historial" className="h-4 w-4" />Repetir el 10 de agosto aquí</button>
        <button type="button" onClick={() => { if (!s.alertasActivas) s.activarAlertas(); s.simular(); }} className="btn-o"><Icon nombre="sirena" className="h-4 w-4" />Probar alerta</button>
        <Link to="/simulador" className="btn-o"><Icon nombre="mapa" className="h-4 w-4" />Simulador</Link>
      </>)}
    </div>
  </>);

  const mapa = (margen: number) => (
    <MapaMonitor className="h-full w-full" intensidades={vivo.mmi} pgas={vivo.pga} frentes={vivo.frentes}
      epicentro={vivo.epicentro} epicentroReal={vivo.epicentroReal} usuario={s.ubicacion} margenInferior={margen} enLinea={vivo.enLinea}
      ciudadDestacada={s.prefs.ciudad} etiquetasCiudad={etiquetas} ciudadesSacudidas={sacudidas} convenciones="compactas" rotularPga
      seguir={vivo.epicentroReal ?? vivo.epicentro ?? null} seguirId={s.escenario?.id ?? (s.alerta && s.alerta.fase !== "cancelada" ? s.alerta.id : null)}
      onSismograma={setSis} titulo="Monitor en vivo de las estaciones sismológicas de Colombia" mundial recordarVista="monitor" sismos={sismosMapa}
      sismoElegido={sel?.id ?? null} onSismo={setElegido}>
      {sel && <FichaSismo q={sel} ahora={s.ahora} usuario={s.ubicacion} onCerrar={() => setElegido(null)} />}
    </MapaMonitor>
  );
  const visor = sis && (
    <div className="fixed inset-0 z-[55] border-borde lg:absolute lg:inset-x-0 lg:bottom-0 lg:top-auto lg:z-20 lg:h-[min(470px,70%)] lg:border-t">
      <Suspense fallback={<div className="flex h-full items-center justify-center bg-noche text-[14px] text-hueso/50">Cargando el sismograma…</div>}>
        <VisorEstacion id={sis} t={tSis} escenario={s.simulando ? s.escenario : null} onCerrar={() => setSis(null)} />
      </Suspense>
    </div>
  );

  if (movil) {
    // celular: el mapa ocupa toda la pantalla y el estado va en una hoja que se arrastra desde abajo
    return (
      <section className="relative h-[calc(100dvh-56px-56px-env(safe-area-inset-bottom)-var(--franja,0px))] overflow-hidden">
        <div className="absolute inset-0">{mapa(140)}</div>
        <Hoja posicion={hoja} onPosicion={setHoja} resumen={<ResumenMovil enCurso={enCurso} t={vivo.t} pga={vivo.pga} mmi={vivo.mmi} />}>
          {paneles}
        </Hoja>
        {visor}
      </section>
    );
  }

  return (
    <section className="flex h-[calc(100dvh-56px-var(--franja,0px))] flex-row">
      <aside className="delgado w-[360px] shrink-0 overflow-y-auto border-r border-borde">{paneles}</aside>
      <div className="relative h-full flex-1">
        {mapa(0)}
        {visor}
      </div>
    </section>
  );
}

/** Lo que se ve con la hoja abajo: el estado en una línea y, si hay alerta, la cuenta regresiva grande. */
function ResumenMovil({ enCurso, t, pga, mmi }: { enCurso: boolean; t: number; pga: Record<string, number>; mmi: Record<string, number> }) {
  const s = useSismo();
  const a = s.alerta && s.alerta.fase !== "cancelada" ? s.alerta : null;
  const seg = a ? s.segundosS(a) : null;
  const top = Object.entries(pga).filter(([k]) => (mmi[k] ?? 0) >= 2).sort((x, y) => y[1] - x[1])[0];
  const rep = s.escenario?.repeticion;
  return (
    <div className="flex items-center gap-3 px-4 pb-3">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${enCurso ? "bg-magma" : s.conexion === "conectado" ? "bg-[#4DB37A]" : "bg-hueso/30"}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-semibold leading-tight">
          {rep ? `Repetición · ${horaCol(diezago.evento.origen_unix + t)}` : a ? (a.fase === "preliminar" ? "Alerta preliminar" : `Sismo M ${a.magnitud ? fmt(a.magnitud) : "–"}`)
            : enCurso ? "Sismo en curso" : s.conexion === "conectado" ? (s.modo === "vivo" ? "En vivo · sin sismos relevantes" : "Sin actividad sísmica relevante") : "Reconectando…"}
        </p>
        <p className="truncate text-[13px] text-hueso/55">
          {top ? <>PGA máx. <span className="font-mono text-hueso/80">{fmt(top[1], top[1] >= 100 ? 0 : 1)} gal</span> en {top[0]}</>
            : `${s.estaciones ?? "–"} estaciones${s.modo === "vivo" ? " · cobertura limitada" : ""} · ${nombreLugar(s.prefs.ciudad)}`}
        </p>
      </div>
      {seg !== null && (
        <div className="text-right">
          <p className="dato text-[30px] leading-none text-magma">{seg <= 0 ? "0" : Math.ceil(seg)}</p>
          <p className="text-[11px] text-hueso/55">s onda S</p>
        </div>
      )}
    </div>
  );
}

function Repeticion({ t }: { t: number }) {
  const s = useSismo();
  const hora = diezago.evento.origen_unix + t;
  const a = s.alerta && s.alerta.fase !== "cancelada" ? s.alerta : null;
  return (
    <div className="seccion bg-magma/[0.08]">
      <p className="titulo-seccion"><span>Repetición con datos reales</span><span className="normal-case tracking-normal text-magma">{s.escenario?.fuente === "panel" ? "Desde el panel" : "En este dispositivo"}</span></p>
      <p className="mt-2 text-[14px] text-hueso/60">{fechaCol(hora)} · hora de Colombia</p>
      <p className="dato mt-0.5 text-[44px] leading-none tracking-tight">{horaCol(hora)}</p>
      <p className="mt-2 text-[14px] text-hueso/75">
        {t < 0 ? <>Las 137 estaciones transmiten lo que registraron esa mañana. El sismo empezará en <span className="dato text-hueso">{Math.ceil(-t)}</span> s.</>
          : !a ? <>El sismo ya empezó (t = <span className="dato">+{fmt(t, 0)} s</span>). Las ondas viajan hacia las estaciones; el detector todavía no decide.</>
          : <>{a.fase === "preliminar" ? "Alerta preliminar" : `Alerta confirmada · M ${a.magnitud ? fmt(a.magnitud) : "–"}`} con {a.nEstaciones} {a.nEstaciones === 1 ? "estación" : "estaciones"}, primera alerta {fmt(a.recibidaEn - (s.escenario?.origen ?? a.recibidaEn), 1)} s después del origen.</>}
      </p>
      {s.simulacroPanel
        ? <p className="mt-3 text-[13px] text-hueso/55">Solo el panel de la charla puede detenerla.</p>
        : <button type="button" onClick={s.detenerSimulacion} className="mt-3 text-[13px] text-hueso/55 underline underline-offset-4 hover:text-hueso">Detener la repetición</button>}
    </div>
  );
}

function Estado({ enCurso, t }: { enCurso: boolean; t: number }) {
  const s = useSismo();
  const a = s.alerta;
  if (s.escenario?.repeticion) return <Repeticion t={t} />;
  const origen = s.escenario?.fuente === "panel" ? "Simulacro del presentador" : s.escenario ? "Simulación en este dispositivo" : a?.prueba ? "Alerta de prueba" : null;
  return (
    <div className={`seccion ${enCurso ? "bg-magma/[0.08]" : ""}`}>
      <p className="titulo-seccion"><span>Estado de la red</span>{origen && <span className="normal-case tracking-normal text-magma">{origen}</span>}</p>
      <p className="mt-2 text-[22px] font-semibold leading-tight">
        {enCurso ? (a?.fase === "preliminar" ? "Alerta preliminar" : "Sismo en curso") : s.conexion === "conectado" ? (s.modo === "vivo" ? "En vivo · sin sismos relevantes" : "Sin actividad sísmica relevante") : "Reconectando con el detector"}
      </p>
      {enCurso && a ? (
        <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-borde bg-borde text-center">
          {[["Magnitud", a.magnitud ? fmt(a.magnitud) : "≥ 5,8"], ["Estaciones", String(a.nEstaciones)], ["Desde el inicio", t > 0 ? `${fmt(t, 0)} s` : "–"]].map(([k, v]) => (
            <div key={k} className="bg-noche py-2"><dt className="text-[11.5px] text-hueso/50">{k}</dt><dd className="dato text-[18px]">{v}</dd></div>
          ))}
        </dl>
      ) : (
        <dl className="mt-3 grid grid-cols-2 gap-y-1 text-[13.5px]">
          <dt className="text-hueso/55">Estaciones transmitiendo</dt><dd className="dato text-right">{s.estaciones ?? "–"}</dd>
          <dt className="text-hueso/55">Retraso de los datos</dt><dd className="dato text-right">{s.latenciaDatos === null ? "–" : `${fmt(s.latenciaDatos)} s`}</dd>
          {s.latenciaTramos.fuente !== null && <>
            <dt className="pl-3 text-hueso/55">hasta llegar a AWS</dt><dd className="dato text-right text-hueso/70">{fmt(s.latenciaTramos.fuente)} s</dd>
            <dt className="pl-3 text-hueso/55">dentro de AWS</dt><dd className="dato text-right text-hueso/70">{s.latenciaTramos.nube === null ? "–" : `${fmt(s.latenciaTramos.nube, 2)} s`}</dd>
          </>}
          <dt className="text-hueso/55">Conexión</dt><dd className="text-right">{s.conexion === "conectado" ? "En línea" : "Reintentando"}</dd>
        </dl>
      )}
      {!enCurso && s.conexion === "conectado" && (s.modo === "vivo" ? <AvisoCobertura latencia={s.latenciaTramos.fuente ?? s.latenciaDatos} /> : (
        <p className="mt-3 text-[12.5px] leading-snug text-hueso/55">
          Modo demostración: el detector está listo para réplicas. Las 137 estaciones del mapa son las que registraron el 10 de agosto.
        </p>
      ))}
    </div>
  );
}

/** Límite del modo en vivo: casi ninguna estación del SGC es pública y ninguna cubre el Eje Cafetero. Cifras calculadas. */
function AvisoCobertura({ latencia }: { latencia: number | null }) {
  const c = useMemo(() => cobertura(), []);
  if (!c.publicas) return null;
  return (
    <div className="mt-3 rounded-md border border-onda/35 bg-onda/[0.07] p-3 text-[12.5px] leading-snug text-hueso/80" role="note">
      <p className="font-semibold text-onda">Cobertura limitada</p>
      <p className="mt-1">
        Hay {c.publicas} estaciones con señal pública en tiempo real; solo {c.sgc} son de la red del Servicio Geológico Colombiano
        y {c.ejeCafetero === 0 ? <>ninguna está en el Eje Cafetero{c.masCercanaKm !== null && <> (la más cercana a Pereira, a {c.masCercanaKm} km)</>}</>
          : <>{c.ejeCafetero} {c.ejeCafetero === 1 ? "está" : "están"} a menos de 100 km de Pereira</>}.
        {latencia !== null && <> Los datos llegan con unos {fmt(latencia, 0)} s de retraso desde las estaciones.</>}
      </p>
      <p className="mt-1.5 text-hueso/60">
        Con estos datos, una alerta para Pereira llegaría tarde. Con acceso directo a la red del SGC, solicitado mediante un
        derecho de petición, el sistema detectaría con las estaciones cercanas y en pocos segundos.
      </p>
    </div>
  );
}

function SuLugar() {
  const s = useSismo();
  const seg = s.alerta && s.alerta.fase !== "cancelada" ? s.segundosS(s.alerta) : null;
  const cerca = s.ubicacion ? ciudadMasCercana(s.ubicacion) : null;
  return (
    <div className="seccion">
      <p className="titulo-seccion"><span>Su lugar</span><Link to="/ajustes" className="normal-case tracking-normal text-hueso/50 hover:text-hueso">Cambiar</Link></p>
      <p className="mt-2 text-[16px] font-medium">
        {s.prefs.ciudad === "Mi ubicación" && cerca ? <>Su ubicación <span className="text-hueso/50">· a {Math.round(cerca.km)} km de {cerca.ciudad}</span></> : nombreLugar(s.prefs.ciudad)}
      </p>
      {seg !== null ? (
        <p className="mt-2 flex items-baseline gap-2">
          <span className="dato text-[48px] leading-none text-magma">{seg <= 0 ? "0" : Math.ceil(seg)}</span>
          <span className="text-[14px] text-hueso/70">{seg <= 0 ? "la onda S está llegando" : "segundos para la onda S"}</span>
        </p>
      ) : (
        <p className="mt-1 text-[13.5px] text-hueso/55">
          {s.alertasActivas ? "Sonido activo. Deje esta página abierta." : "Toque «Activar alertas» arriba para que este teléfono suene."}
        </p>
      )}
    </div>
  );
}

function MasIntensas({ mmi, pga, onElegir }: { mmi: Record<string, number>; pga: Record<string, number>; onElegir: (id: string) => void }) {
  const top = Object.entries(mmi).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return (
    <div className="seccion">
      <p className="titulo-seccion"><span>Estaciones más intensas</span></p>
      {top.length ? (
        <table className="mt-2 w-full text-[13.5px]">
          <tbody className="foco-lista">
            {top.map(([id, m]) => (
              <tr key={id} onClick={() => onElegir(id)} title="Ver sismograma" className="cursor-pointer border-b border-borde/60 last:border-0 hover:bg-hueso/[0.04]">
                <td className="w-10 py-1.5"><span className="inline-block w-8 rounded-sm py-px text-center font-mono text-[12px] font-semibold text-[#0B0D10]" style={{ background: colorIntensidad(m) }}>{grado(m).romano}</span></td>
                <td className="font-mono">{id}</td>
                <td className="text-right font-mono text-hueso/60">{pga[id] !== undefined ? `${fmt(pga[id], 1)} cm/s²` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-2 text-[13.5px] text-hueso/50">Ninguna estación registra movimiento perceptible (intensidad II o más). Toque una estación del mapa para ver su señal.</p>
      )}
    </div>
  );
}

function Registro() {
  const s = useSismo();
  if (!s.registro.length) return null;
  return (
    <div className="seccion">
      <p className="titulo-seccion"><span>Alertas de esta sesión</span></p>
      <ul className="mt-2 space-y-1.5 text-[13.5px]">
        {s.registro.slice(0, 5).map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-2">
            <span>{a.fase === "cancelada" ? "Cancelada" : a.magnitud ? `M ${fmt(a.magnitud)}` : "Preliminar"}<span className="text-hueso/50"> · {a.nEstaciones} est.{a.prueba ? " · simulacro" : ""}</span></span>
            <span className="font-mono text-hueso/50">{new Date(a.recibidaEn * 1000).toLocaleTimeString("es-CO", { hour12: false, timeZone: "America/Bogota" })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Aceleración del suelo de la red, como el panel de JQuake: PGA máximo (y dónde), PGA promedio de las estaciones que
 * se mueven y su historia de los últimos 2 minutos en escala logarítmica (0,1 a 1.000 gal).
 */
function PanelPga({ mmi, pga }: { mmi: Record<string, number>; pga: Record<string, number> }) {
  const actual = useRef({ mmi, pga });
  actual.current = { mmi, pga };
  const [hist, setHist] = useState<{ max: number; prom: number }[]>([]);
  useEffect(() => {
    const id = setInterval(() => {
      const { mmi: m, pga: p } = actual.current;
      const vals = Object.entries(p).filter(([k]) => (m[k] ?? 0) >= 2).map(([, v]) => v);
      const max = vals.length ? Math.max(...vals) : 0;
      const prom = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      setHist((h) => [...h.slice(-239), { max, prom }]);
    }, 500);
    return () => clearInterval(id);
  }, []);
  const moviendose = Object.entries(pga).filter(([k]) => (mmi[k] ?? 0) >= 2);
  const top = moviendose.sort((a, b) => b[1] - a[1])[0];
  const prom = moviendose.length ? moviendose.reduce((a, [, v]) => a + v, 0) / moviendose.length : 0;
  const fuertes = moviendose.filter(([, v]) => v >= 10).length;
  const W = 320, H = 86, y = (v: number) => H - 4 - ((Math.log10(Math.max(0.1, v)) + 1) / 4) * (H - 16);
  const linea = (campo: "max" | "prom") => hist.map((h, i) => `${i ? "L" : "M"}${((i + 240 - hist.length) / 239 * W).toFixed(1)} ${y(h[campo]).toFixed(1)}`).join("");
  const colorMax = top ? colorIntensidad(mmi[top[0]] ?? mmiDesdePga(top[1])) : "#7A808A";
  return (
    <div className="seccion">
      <p className="titulo-seccion"><span>Aceleración del suelo (PGA)</span><span className="normal-case tracking-normal">gal = cm/s²</span></p>
      <div className="mt-2 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-borde bg-borde">
        <div className="bg-noche px-2.5 py-2">
          <p className="text-[11.5px] text-hueso/50">Máximo</p>
          <p className="dato text-[20px] leading-tight" style={{ color: top ? colorMax : undefined }}>{top ? fmt(top[1], top[1] >= 100 ? 0 : 1) : "–"}</p>
          <p className="truncate font-mono text-[11.5px] text-hueso/55">{top ? top[0] : "en calma"}</p>
        </div>
        <div className="bg-noche px-2.5 py-2">
          <p className="text-[11.5px] text-hueso/50">Promedio</p>
          <p className="dato text-[20px] leading-tight">{moviendose.length ? fmt(prom, prom >= 100 ? 0 : 1) : "–"}</p>
          <p className="text-[11.5px] text-hueso/55">{moviendose.length} estaciones</p>
        </div>
        <div className="bg-noche px-2.5 py-2">
          <p className="text-[11.5px] text-hueso/50">Sobre 10 gal</p>
          <p className="dato text-[20px] leading-tight">{fuertes}</p>
          <p className="text-[11.5px] text-hueso/55">estaciones</p>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-[86px] w-full" role="img" aria-label="PGA máximo y promedio de la red en los últimos dos minutos">
        {[1, 10, 100, 1000].map((g) => (
          <g key={g}>
            <line x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="#ECECE8" strokeOpacity=".08" />
            <text x={W - 2} y={y(g) - 2} textAnchor="end" fontSize={9.5} fill="#ECECE8" fillOpacity=".35" fontFamily="IBM Plex Mono">{g}</text>
          </g>
        ))}
        {hist.length > 1 && <path d={linea("prom")} fill="none" stroke="#5AA9DC" strokeWidth={1.3} />}
        {hist.length > 1 && <path d={linea("max")} fill="none" stroke={colorMax} strokeWidth={1.8} />}
      </svg>
      <div className="mt-1 flex gap-4 text-[11.5px] text-hueso/50">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: colorMax }} />máximo</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-onda" />promedio</span>
        <span className="ml-auto">últimos 2 min</span>
      </div>
    </div>
  );
}

/** Ficha de un sismo del mapa (USGS, todo el mundo): magnitud, lugar, hora, profundidad y si se puede simular. */
function FichaSismo({ q, ahora, usuario, onCerrar }: { q: SismoCatalogo; ahora: number; usuario: { lat: number; lon: number } | null; onCerrar: () => void }) {
  const cerca = q.lat >= LIMITES.lat[0] && q.lat <= LIMITES.lat[1] && q.lon >= LIMITES.lon[0] && q.lon <= LIMITES.lon[1];
  const dist = usuario ? distanciaGrados(usuario.lat, usuario.lon, q.lat, q.lon) * KM_POR_GRADO : null;
  const color = q.prof < 30 ? "#E5392B" : q.prof < 70 ? "#EE9A2E" : q.prof < 150 ? "#E3C93B" : q.prof < 300 ? "#4DB37A" : "#4C7BC4";
  return (
    <div className="absolute inset-x-3 top-3 z-20 rounded-md border border-borde bg-noche/95 p-3 text-[13px] shadow-lg sm:left-3 sm:right-auto sm:w-[360px]"
      onClick={(e) => e.stopPropagation()}>
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md font-mono text-[18px] font-semibold text-[#0B0D10]" style={{ background: color }}>{fmt(q.mag)}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-snug">{q.lugar || "Sin nombre de lugar"}</p>
          <p className="text-hueso/60">{fechaCol(q.t)}, {horaCol(q.t)} (hora de Colombia) · {haceTxt(ahora - q.t)}</p>
        </div>
        <button type="button" onClick={onCerrar} className="text-hueso/50 hover:text-hueso" aria-label="Cerrar">✕</button>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        <div><dt className="text-hueso/50">Magnitud</dt><dd className="font-mono">{fmt(q.mag)} {q.tipoMag}</dd></div>
        <div><dt className="text-hueso/50">Profundidad</dt><dd className="font-mono">{fmt(q.prof, 0)} km</dd></div>
        <div><dt className="text-hueso/50">{dist !== null ? "De usted" : "Posición"}</dt>
          <dd className="font-mono">{dist !== null ? `${fmt(dist, 0)} km` : `${q.lat.toFixed(2)}, ${q.lon.toFixed(2)}`}</dd></div>
      </dl>
      <p className="mt-3 text-[12.5px] text-hueso/55">Fuente: USGS (preliminar, puede cambiar).{" "}
        <a className="underline hover:text-hueso" href={`https://earthquake.usgs.gov/earthquakes/eventpage/${encodeURIComponent(q.id)}`} target="_blank" rel="noreferrer">Ver en el USGS</a></p>
      {cerca ? (
        <Link to={`/simulador?lat=${q.lat}&lon=${q.lon}&prof=${q.prof}&mag=${q.mag}&nombre=${encodeURIComponent(`M ${fmt(q.mag)} · ${q.lugar || "USGS"}`.slice(0, 60))}`}
          className="btn-o mt-3 w-full"><Icon nombre="mapa" className="h-4 w-4" />Simular este sismo y su alerta</Link>
      ) : (
        <p className="mt-3 rounded-md border border-borde bg-hueso/[0.04] px-3 py-2 text-[12.5px] leading-snug text-hueso/65">
          Ocurrió lejos de Colombia: no se puede simular, porque las estaciones y el simulador solo cubren Colombia y sus alrededores.
        </p>
      )}
    </div>
  );
}
