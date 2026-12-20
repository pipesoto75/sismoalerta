import { useEffect, useMemo, useRef, useState } from "react";
import { useRecordado } from "../lib/recordar";
import { transicion } from "../lib/transicion";
import { useSearchParams } from "react-router-dom";
import { useSismo } from "../hooks/SismoAlerta";
import { intensidadEnElTiempo, PRESETS, simularEscenario, type Escenario } from "../lib/escenario";
import { colorIntensidad, grado, mmiDesdePga, pgaYoungs } from "../lib/intensidad";
import { buscarLugar, leerCoordenada, LIMITES, type Lugar } from "../lib/lugares";
import { distanciaGrados, KM_POR_GRADO, radioFrente, tiempoS } from "../lib/tiempos";
import { Icon } from "./Icon";
import { MapaMonitor } from "./MapaMonitor";
import { Hoja, useEsMovil, type Posicion as PosHoja } from "./Hoja";
import { fmt } from "./ui";

export interface PropsSimulador {
  /** En el panel de la charla: envía el simulacro a todos los teléfonos conectados. */
  enviarATodos?: (e: Escenario, versiones: ReturnType<typeof simularEscenario>["versiones"]) => Promise<string>;
  alto?: string;
}

type Punto = { lat: number; lon: number };
type Observador = { tipo: "yo" } | { tipo: "lugar"; nombre: string; lat: number; lon: number };
type Toque = "epicentro" | "observador";

const PROFUNDIDADES = [{ txt: "Superficial", km: 10 }, { txt: "Intermedio", km: 60 }, { txt: "Profundo", km: 150 }];
const MAGNITUDES = [5, 6, 6.5, 7, 7.5, 8];
const tipoFoco = (km: number) => (km < 40 ? "cortical (superficial)" : km < 70 ? "intermedio" : "intraplaca profundo");

/** Simulador de sismos: elija un sismo histórico o arme uno propio (epicentro, profundidad, magnitud) y vea el efecto. */
export function Simulador({ enviarATodos, alto = "lg:h-[calc(100dvh-56px-var(--franja,0px))]" }: PropsSimulador) {
  const s = useSismo();
  // /simulador?lat=..&lon=..&prof=..&mag=..&nombre=.. abre ese sismo (lo usa la pestaña «Sismos»)
  const [params] = useSearchParams();
  const desdeUrl = (() => {
    const lat = Number(params.get("lat")), lon = Number(params.get("lon")), prof = Number(params.get("prof")), mag = Number(params.get("mag"));
    if (![lat, lon, prof, mag].every(Number.isFinite) || lat < LIMITES.lat[0] || lat > LIMITES.lat[1] || lon < LIMITES.lon[0] || lon > LIMITES.lon[1]) return null;
    return { lat, lon, prof: Math.round(Math.min(300, Math.max(1, prof))), mag: Math.min(9, Math.max(3, mag)), nombre: (params.get("nombre") ?? "Sismo del catálogo").slice(0, 60) };
  })();
  const [modo, setModo] = useRecordado<"historico" | "propio">("sim.modo", desdeUrl ? "propio" : "historico", !!desdeUrl);
  const [esc, setEsc] = useRecordado<Escenario>("sim.escenario", desdeUrl ?? { ...PRESETS[0] }, !!desdeUrl);
  const [obs, setObs] = useRecordado<Observador>("sim.observador", { tipo: "yo" });
  const [toque, setToque] = useRecordado<Toque>("sim.toque", "epicentro");
  const [t, setT] = useState<number | null>(null);         // null: vista de intensidades máximas
  const [jugando, setJugando] = useState(false);
  const [conAlerta, setConAlerta] = useRecordado("sim.conAlerta", true);
  const movil = useEsMovil();
  const [hoja, setHoja] = useRecordado<PosHoja>("sim.hoja", "media");
  const hojaAlto: Record<PosHoja, number> = { baja: enviarATodos ? 236 : 186, media: 0, alta: 0 };
  const [envio, setEnvio] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const r = useMemo(() => simularEscenario(esc), [esc]);
  const fin = Math.min(140, Math.max(...r.ciudades.map((c) => c.ts)) + 20);

  // el reloj de la animación es el reloj de pared (no se atrasa si el navegador frena los cuadros) y arranca en el
  // mismo instante que la alerta simulada: t = 0 es el origen del sismo, 2 s después del toque
  const inicio = useRef(0);
  useEffect(() => {
    if (!jugando) return;
    let id = 0;
    const paso = () => {
      const n = (performance.now() - inicio.current) / 1000 - 2;
      if (n >= fin) { setJugando(false); setT(null); return; }
      setT(n);
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [jugando, fin]);
  useEffect(() => { if (!confirmar) return; const x = setTimeout(() => setConfirmar(false), 4000); return () => clearTimeout(x); }, [confirmar]);

  // Si la persona sale del simulador (p. ej. al monitor) y vuelve, la simulación sigue corriendo en el resto de la app:
  // se retoma aquí en el mismo segundo, con su botón «Detener». Cuando la app la termina o la detiene, se para aquí.
  const conAlertaEnCurso = useRef(false);
  const retomada = useRef(false);
  useEffect(() => {
    if (retomada.current) return;
    retomada.current = true;
    const e = s.escenario;
    if (!s.simulando || !e || e.fuente !== "local" || e.repeticion) return;
    setEsc({ lat: e.lat, lon: e.lon, prof: e.prof, mag: e.mag, nombre: e.nombre });
    setModo("propio");
    inicio.current = performance.now() - (s.ahora - e.origen + 2) * 1000;
    conAlertaEnCurso.current = true;
    setJugando(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (conAlertaEnCurso.current && !s.simulando) { conAlertaEnCurso.current = false; setJugando(false); setT(null); }
  }, [s.simulando]);

  const mmi: Record<string, number> = {}, pga: Record<string, number> = {};
  for (const e of r.estaciones) {
    const m = t === null ? e.mmi : intensidadEnElTiempo(e, t, r.duracionS);
    if (m > 1.05) { mmi[e.id] = m; pga[e.id] = e.pga; }
  }
  const frentes = t !== null && t > 0 ? { centro: esc, p: radioFrente("P", esc.prof, t), s: radioFrente("S", esc.prof, t) } : null;
  const primera = r.versiones[0];

  // el punto para el que se calcula «qué pasaría aquí»
  const punto: (Punto & { nombre: string }) | null = obs.tipo === "lugar" ? obs : s.ubicacion ? { ...s.ubicacion, nombre: "Su ubicación" } : null;
  const enPunto = punto ? (() => {
    const d = distanciaGrados(esc.lat, esc.lon, punto.lat, punto.lon);
    const p = pgaYoungs(esc.mag, Math.hypot(d * KM_POR_GRADO, esc.prof), esc.prof);
    const ts = tiempoS(esc.prof, d);
    return { nombre: punto.nombre, distKm: d * KM_POR_GRADO, ts, pga: p, mmi: mmiDesdePga(p), aviso: primera ? ts - primera.t : null };
  })() : null;
  const filas = [...r.ciudades].sort((a, b) => a.ts - b.ts);
  const etiquetas = Object.fromEntries(r.ciudades.map((c) => [c.nombre, grado(c.mmi).romano]));

  const cambiar = (c: Partial<Escenario>, nombre?: string) => {
    setEsc((e) => ({ ...e, ...c, nombre: nombre ?? (c.lat !== undefined || c.lon !== undefined ? "Sismo personalizado" : e.nombre) }));
    setT(null); setJugando(false); setEnvio("");
  };
  const elegirEnMapa = (p: Punto) => {
    if (toque === "observador") { setObs({ tipo: "lugar", nombre: "Punto elegido en el mapa", ...p }); setToque("epicentro"); return; }
    if (modo === "historico") setModo("propio");
    cambiar(p);
  };
  // Reproducir: las ondas salen en el mapa y, al mismo tiempo, este teléfono recibe la alerta en el segundo en que el
  // detector la emitiría (preliminar, confirmación, cuenta regresiva y sirena), como en un sismo real.
  const reproducir = () => {
    inicio.current = performance.now();
    setT(-2); setJugando(true); setHoja("baja");
    conAlertaEnCurso.current = false;
    if (conAlerta && primera) {
      if (!s.alertasActivas) s.activarAlertas();
      conAlertaEnCurso.current = s.simular({ ...esc, versiones: r.versiones }, 2);
    }
  };
  const detener = () => {
    conAlertaEnCurso.current = false;
    setJugando(false); setT(null);
    if (s.escenario?.fuente === "local") s.detenerSimulacion();
  };
  // la repetición del 10 de agosto (lanzada desde el monitor o la pestaña «10 ago») también se puede detener aquí
  const repeticionEnCurso = s.simulando && !!s.escenario?.repeticion;

  const enviar = async () => {
    if (!enviarATodos) return;
    if (!confirmar) { setConfirmar(true); return; }
    setConfirmar(false);
    setEnvio("Enviando…");
    try { setEnvio(await enviarATodos(esc, r.versiones)); } catch { setEnvio("No se pudo enviar."); }
  };

  const mapa = (margen: number) => (
        <MapaMonitor className="h-full w-full" recordarVista="simulador" intensidades={mmi} pgas={pga} frentes={frentes}
          epicentro={esc} usuario={punto} etiquetaUsuario={obs.tipo === "yo" ? "Usted" : "Su punto"} ciudadDestacada={obs.tipo === "lugar" ? obs.nombre : undefined}
          etiquetasCiudad={t === null ? etiquetas : {}} onElegir={elegirEnMapa}
          titulo="Mapa del simulador: toque para poner el epicentro" rotularPga convenciones margenInferior={margen}
          seguir={jugando ? esc : null} seguirId={jugando ? `sim-${esc.lat}-${esc.lon}` : null}>
          <div className="pointer-events-none absolute left-3 top-3 hidden rounded-md border border-borde bg-noche/90 px-3 py-1.5 text-[13px] sm:block">
            {t !== null ? <span className="dato">t = {t >= 0 ? "+" : ""}{fmt(t)} s</span>
              : toque === "observador" ? <span className="text-onda">Toque el mapa para poner su punto</span>
              : <>Intensidad máxima esperada · <span className="text-hueso/60">toque el mapa para mover el epicentro</span></>}
          </div>
          {t !== null && <div className="pointer-events-none absolute left-3 top-11 rounded-md border border-borde bg-noche/90 px-2.5 py-1 sm:hidden"><span className="dato text-[14px]">t = {t >= 0 ? "+" : ""}{fmt(t)} s</span></div>}
        </MapaMonitor>
  );
  const encabezado = (
          <div>
            <p className="eyebrow">Simulador de sismos</p>
            <h1 className="mt-1 text-[22px] leading-tight">{esc.nombre ?? "Sismo personalizado"}</h1>
            <p className="mt-1 font-mono text-[13px] text-hueso/55">
              {Math.abs(esc.lat).toFixed(3)}° {esc.lat >= 0 ? "N" : "S"} · {Math.abs(esc.lon).toFixed(3)}° O · {esc.prof} km · M {fmt(esc.mag)}
            </p>
          </div>
  );
  const acciones = (
          <div>
            {repeticionEnCurso && (
              <div className="mb-3 flex items-center gap-3 rounded-md border border-magma/50 bg-magma/[0.08] px-3 py-2.5">
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-magma" />
                <p className="min-w-0 flex-1 text-[13.5px] leading-snug">Repetición del 10 de agosto en curso{s.simulacroPanel ? " (desde el panel)" : ""}</p>
                {!s.simulacroPanel && <button type="button" onClick={s.detenerSimulacion} className="shrink-0 text-[13px] font-semibold text-magma underline underline-offset-4">Detener</button>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn col-span-2 min-h-[48px] px-3 text-[15px]" onClick={jugando ? detener : reproducir}>
                <Icon nombre={jugando ? "pausa" : "play"} className="h-4 w-4" />{jugando ? "Detener" : conAlerta && primera ? "Simular el sismo con alerta" : "Reproducir las ondas"}
              </button>
              <label className="col-span-2 flex items-center justify-center gap-2 text-[13px] text-hueso/70">
                <input type="checkbox" checked={conAlerta} onChange={(e) => setConAlerta(e.target.checked)} className="h-4 w-4 accent-[#E5392B]" disabled={!primera} />
                Que suene la alerta en este teléfono
              </label>
              {enviarATodos && (
                <button type="button" className={`col-span-2 min-h-[44px] ${confirmar ? "btn" : "btn-alerta"}`} onClick={enviar} disabled={!primera}>
                  <Icon nombre="señal" className="h-4 w-4" />{confirmar ? "¿Seguro? Toque otra vez" : "Enviar a todos los teléfonos"}
                </button>
              )}
            </div>
            {envio && <p className="mt-2 text-center text-[13px] text-hueso/65">{envio}</p>}
            {s.simulacroPanel && !enviarATodos && <p className="mt-2 text-center text-[12.5px] text-magma">Hay un simulacro del panel en curso: puede ver las ondas, pero la alerta de este teléfono es la del panel.</p>}
            {!primera && <p className="mt-2 text-center text-[12.5px] text-hueso/50">Con estos datos no habría alerta: el sismo es muy débil o está lejos de las estaciones.</p>}
          </div>
  );
  const detalle = (<>

          <div className="grid grid-cols-2 rounded-md border border-borde p-0.5" role="tablist" aria-label="Tipo de sismo">
            {([["historico", "Sismos históricos"], ["propio", "Crear un sismo"]] as const).map(([k, txt]) => (
              <button key={k} type="button" role="tab" aria-selected={modo === k} onClick={() => transicion(() => setModo(k))}
                className={`min-h-[40px] rounded-[5px] text-[14px] font-medium ${modo === k ? "bg-hueso text-noche" : "text-hueso/65"}`}>{txt}</button>
            ))}
          </div>

          {modo === "historico" ? (
            <ul className="foco-lista space-y-1.5">
              {PRESETS.map((p) => (
                <li key={p.nombre}>
                  <button type="button" onClick={() => cambiar({ lat: p.lat, lon: p.lon, prof: p.prof, mag: p.mag }, p.nombre)} aria-pressed={esc.nombre === p.nombre}
                    className={`flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left ${esc.nombre === p.nombre ? "border-magma bg-magma/[0.06]" : "border-borde hover:border-hueso/25"}`}>
                    <span><span className="block text-[14.5px] font-semibold">{p.nombre}</span><span className="block text-[12.5px] text-hueso/55">{p.nota}</span></span>
                    <span className="shrink-0 text-right font-mono text-[12.5px] text-hueso/60">M {fmt(p.mag)}<span className="block">{p.prof} km</span></span>
                  </button>
                </li>
              ))}
              <li><p className="pt-1 text-[12.5px] text-hueso/50">¿Quiere otro? Toque el mapa o use «Crear un sismo».</p></li>
            </ul>
          ) : (
            <Personalizado esc={esc} cambiar={cambiar} ubicacion={s.ubicacion} />
          )}

          <Observador obs={obs} setObs={setObs} hayUbicacion={!!s.ubicacion} toque={toque} setToque={setToque} />

          {enPunto && (
            <div className="rounded-md border border-borde">
              <p className="border-b border-borde px-3 py-2 text-[13px] text-hueso/60">En <span className="font-medium text-hueso">{enPunto.nombre}</span> · a {fmt(enPunto.distKm, 0)} km del epicentro</p>
              <div className="grid grid-cols-3 divide-x divide-borde text-center">
                <div className="py-2.5"><p className="text-[11.5px] text-hueso/50">Intensidad</p><p className="dato text-[22px]" style={{ color: colorIntensidad(enPunto.mmi) }}>{grado(enPunto.mmi).romano}</p><p className="text-[11.5px] text-hueso/50">{grado(enPunto.mmi).nombre}</p></div>
                <div className="py-2.5"><p className="text-[11.5px] text-hueso/50">PGA</p><p className="dato text-[22px]">{fmt(enPunto.pga, enPunto.pga >= 100 ? 0 : 1)}</p><p className="text-[11.5px] text-hueso/50">cm/s²</p></div>
                <div className="py-2.5"><p className="text-[11.5px] text-hueso/50">Aviso</p>
                  <p className={`dato text-[22px] ${enPunto.aviso !== null && enPunto.aviso > 0 ? "text-magma" : "text-hueso/55"}`}>{enPunto.aviso === null ? "–" : enPunto.aviso > 0 ? `${fmt(enPunto.aviso, 0)} s` : "0 s"}</p>
                  <p className="text-[11.5px] text-hueso/50">{enPunto.aviso === null ? "sin alerta" : enPunto.aviso > 0 ? "antes de la onda S" : "zona ciega"}</p></div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Cifra k="Intensidad máxima" v={grado(r.mmiMax).romano} color={colorIntensidad(r.mmiMax)} sub={grado(r.mmiMax).nombre} />
            <Cifra k="PGA máxima" v={`${fmt(r.pgaMax, 0)}`} sub="cm/s² en roca" />
            <Cifra k="Estaciones que lo sienten" v={String(r.estaciones.filter((e) => e.detecta).length)} sub={`de ${r.estaciones.length}`} />
            <Cifra k="Primera alerta" v={primera ? `${fmt(primera.t)} s` : "–"} sub={primera ? (primera.preliminar ? "preliminar, 1 estación" : `red, ${primera.n} estaciones`) : "muy débil para alertar"} />
          </div>

          <div>
            <p className="label">Ciudades</p>
            <table className="mt-2 w-full text-[13.5px]">
              <thead><tr className="text-left text-[12px] font-medium text-hueso/55">
                <th className="py-1.5 font-normal">Lugar</th><th className="font-normal">Int.</th><th className="font-normal">PGA</th><th className="font-normal">Onda S</th><th className="text-right font-normal">Aviso</th>
              </tr></thead>
              <tbody className="divide-y divide-hueso/[0.06]">
                {filas.map((c) => {
                  const aviso = primera ? c.ts - primera.t : null;
                  return (
                    <tr key={c.nombre}>
                      <td className="py-2">{c.nombre}<span className="block font-mono text-[11.5px] text-hueso/55">{fmt(c.distKm, 0)} km</span></td>
                      <td><span className="rounded px-1.5 py-0.5 font-mono text-[12px] font-bold text-noche" style={{ background: colorIntensidad(c.mmi) }}>{grado(c.mmi).romano}</span></td>
                      <td className="font-mono">{fmt(c.pga, 0)}</td>
                      <td className="font-mono">{fmt(c.ts)} s</td>
                      <td className={`text-right font-mono font-semibold ${aviso !== null && aviso > 0 ? "text-magma" : "text-hueso/55"}`}>{aviso === null ? "–" : aviso > 0 ? `${fmt(aviso)} s` : "zona ciega"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-[12.5px] leading-snug text-hueso/55">«Aviso»: segundos entre la primera alerta y la onda S. «Zona ciega»: la onda S llega antes que la alerta.</p>
          </div>

          <div>
            <p className="label">Estaciones más cercanas</p>
            <ul className="mt-2 divide-y divide-hueso/[0.06] text-[13.5px]">
              {[...r.estaciones].sort((a, b) => a.distKm - b.distKm).slice(0, 10).map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-2">
                  <span className="flex h-6 w-8 items-center justify-center rounded font-mono text-[12px] font-bold text-noche" style={{ background: colorIntensidad(e.mmi) }}>{grado(e.mmi).romano}</span>
                  <span className="flex-1 font-mono">{e.id}<span className="block text-[11.5px] text-hueso/55">{fmt(e.distKm, 0)} km · P {fmt(e.tp)} s · S {fmt(e.ts)} s</span></span>
                  <span className="font-mono text-hueso/70">{fmt(e.pga, 1)}<span className="text-[11px] text-hueso/55"> cm/s²</span></span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-[12.5px] leading-snug text-hueso/55">
            Movimiento del suelo en roca con el modelo de Youngs et al. (1997) e intensidad con Worden et al. (2012). Los suelos
            blandos pueden amplificarlo. La alerta sigue la lógica del detector real (preliminar con una estación si M ≥ 5,8 y
            la estación está a menos de 60 km; confirmación con 5 estaciones) y la cuenta resta 1 s + 2 % del viaje de la onda S.
            Es una estimación educativa, no un pronóstico.
          </p>
  </>);

  if (movil) {
    // celular: el mapa a pantalla completa y todo lo demás en una hoja que se arrastra; abajo, siempre a mano,
    // el sismo elegido y el botón para simularlo
    return (
      <section className="relative h-[calc(100dvh-56px-56px-env(safe-area-inset-bottom)-var(--franja,0px))] overflow-hidden">
        <div className="absolute inset-0">{mapa(hojaAlto.baja)}</div>
        <Hoja posicion={hoja} onPosicion={setHoja} baja={hojaAlto.baja} resumen={
          <div className="space-y-3 px-4 pb-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate text-[16px] font-semibold">{esc.nombre ?? "Sismo personalizado"}</p>
              <p className="shrink-0 font-mono text-[12.5px] text-hueso/60">M {fmt(esc.mag)} · {esc.prof} km</p>
            </div>
            {acciones}
          </div>
        }>
          <div className="space-y-5 p-4 pb-8">{detalle}</div>
        </Hoja>
      </section>
    );
  }

  return (
    <section className={`relative flex flex-row ${alto}`}>
      <div className="h-full flex-1">{mapa(0)}</div>
      <aside className="delgado w-[420px] flex-none overflow-y-auto border-l border-borde bg-noche">
        <div className="space-y-5 p-4 pb-6">
          {encabezado}
          {acciones}
          {detalle}
        </div>
      </aside>
    </section>
  );
}

/** Crear un sismo: buscar un lugar, escribir coordenadas, usar la propia ubicación; magnitud y profundidad. */
function Personalizado({ esc, cambiar, ubicacion }: { esc: Escenario; cambiar: (c: Partial<Escenario>, nombre?: string) => void; ubicacion: Punto | null }) {
  const [q, setQ] = useState("");
  const res = useMemo(() => buscarLugar(q), [q]);
  const elegir = (l: Lugar) => { cambiar({ lat: l.lat, lon: l.lon }, `Sismo en ${l.nombre}`); setQ(""); };
  return (
    <div className="space-y-5">
      <div>
        <p className="label">Epicentro</p>
        <div className="relative mt-2">
          <label htmlFor="buscar-lugar" className="sr-only">Buscar un municipio o lugar</label>
          <input id="buscar-lugar" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" maxLength={40}
            placeholder="Buscar municipio o lugar (ej. Apía, Quibdó)…"
            onKeyDown={(e) => { if (e.key === "Enter" && res[0]) { e.preventDefault(); elegir(res[0]); } }}
            className="w-full rounded-md border border-borde bg-basalto px-3 py-2.5 text-[15px] outline-none placeholder:text-hueso/35 focus:border-hueso/40" />
          {res.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-borde bg-basalto shadow-lg">
              {res.map((l) => (
                <li key={l.nombre}><button type="button" onClick={() => elegir(l)} className="flex w-full items-baseline justify-between gap-2 px-3 py-2.5 text-left hover:bg-hueso/[0.06]">
                  <span className="text-[14.5px]">{l.nombre}</span><span className="text-[12.5px] text-hueso/50">{l.depto}</span></button></li>
              ))}
            </ul>
          )}
          {q && !res.length && <p className="mt-1.5 text-[12.5px] text-hueso/50">No está en la lista. Toque el mapa o escriba las coordenadas.</p>}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <CampoCoord eje="lat" valor={esc.lat} onCambio={(v) => cambiar({ lat: v })} />
          <CampoCoord eje="lon" valor={esc.lon} onCambio={(v) => cambiar({ lon: v })} />
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-[13px]">
          {ubicacion && <button type="button" onClick={() => cambiar({ lat: +ubicacion.lat.toFixed(3), lon: +ubicacion.lon.toFixed(3) }, "Sismo bajo su ubicación")} className="rounded-md border border-borde px-2.5 py-1.5 text-hueso/75 hover:text-hueso">Bajo mi ubicación</button>}
          <span className="self-center text-hueso/55">o toque el mapa</span>
        </div>
      </div>

      <div>
        <Deslizador etiqueta="Magnitud" valor={esc.mag} min={4} max={8.8} paso={0.1} texto={`M ${fmt(esc.mag)}`} onCambio={(v) => cambiar({ mag: v })} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {MAGNITUDES.map((m) => <Chip key={m} activo={esc.mag === m} onClick={() => cambiar({ mag: m })}>M {fmt(m)}</Chip>)}
        </div>
      </div>
      <div>
        <Deslizador etiqueta="Profundidad" valor={esc.prof} min={LIMITES.prof[0]} max={200} paso={1} texto={`${esc.prof} km`} onCambio={(v) => cambiar({ prof: v })} />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {PROFUNDIDADES.map((p) => <Chip key={p.km} activo={esc.prof === p.km} onClick={() => cambiar({ prof: p.km })}>{p.txt} · {p.km} km</Chip>)}
        </div>
        <p className="mt-1.5 text-[12.5px] text-hueso/50">Foco {tipoFoco(esc.prof)}.</p>
      </div>
    </div>
  );
}

function CampoCoord({ eje, valor, onCambio }: { eje: "lat" | "lon"; valor: number; onCambio: (v: number) => void }) {
  const [txt, setTxt] = useState(valor.toFixed(3));
  const [error, setError] = useState(false);
  useEffect(() => { setTxt(valor.toFixed(3)); setError(false); }, [valor]);
  const aplicar = () => {
    const v = leerCoordenada(txt, eje);
    if (v === null) { setError(true); return; }
    setError(false);
    if (Math.abs(v - valor) > 1e-6) onCambio(+v.toFixed(4));
  };
  const id = `coord-${eje}`;
  return (
    <div>
      <label htmlFor={id} className="text-[12px] text-hueso/55">{eje === "lat" ? "Latitud (N +)" : "Longitud (O −)"}</label>
      <input id={id} inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={aplicar}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aplicar(); } }} aria-invalid={error}
        className={`mt-1 w-full rounded-md border bg-basalto px-3 py-2 font-mono text-[15px] outline-none ${error ? "border-magma" : "border-borde focus:border-hueso/40"}`} />
      {error && <p className="mt-1 text-[12px] text-magma">{eje === "lat" ? "Entre −5 y 14" : "Entre −82 y −66"}</p>}
    </div>
  );
}

/** Para qué punto se calcula la intensidad y el aviso: usted, un municipio o un punto del mapa. */
function Observador({ obs, setObs, hayUbicacion, toque, setToque }: { obs: Observador; setObs: (o: Observador) => void; hayUbicacion: boolean; toque: Toque; setToque: (t: Toque) => void }) {
  const [q, setQ] = useState("");
  const res = useMemo(() => buscarLugar(q, 5), [q]);
  return (
    <div>
      <p className="label">¿Qué pasaría en…?</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Chip activo={obs.tipo === "yo"} onClick={() => setObs({ tipo: "yo" })} disabled={!hayUbicacion}>{hayUbicacion ? "Mi ubicación" : "Mi ubicación (sin permiso)"}</Chip>
        <Chip activo={toque === "observador"} onClick={() => setToque(toque === "observador" ? "epicentro" : "observador")}>{toque === "observador" ? "Toque el mapa…" : "Elegir en el mapa"}</Chip>
        {obs.tipo === "lugar" && <Chip activo onClick={() => undefined}>{obs.nombre}</Chip>}
      </div>
      <div className="relative mt-2">
        <label htmlFor="buscar-punto" className="sr-only">Buscar el lugar donde estaría usted</label>
        <input id="buscar-punto" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" maxLength={40} placeholder="…o busque un municipio"
          className="w-full rounded-md border border-borde bg-basalto px-3 py-2 text-[14.5px] outline-none placeholder:text-hueso/35 focus:border-hueso/40" />
        {res.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-borde bg-basalto shadow-lg">
            {res.map((l) => (
              <li key={l.nombre}><button type="button" onClick={() => { setObs({ tipo: "lugar", nombre: l.nombre, lat: l.lat, lon: l.lon }); setQ(""); }}
                className="flex w-full items-baseline justify-between gap-2 px-3 py-2.5 text-left hover:bg-hueso/[0.06]">
                <span className="text-[14.5px]">{l.nombre}</span><span className="text-[12.5px] text-hueso/50">{l.depto}</span></button></li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-1.5 text-[12px] text-hueso/55">Este punto solo se usa aquí, en su pantalla; no se envía a ninguna parte.</p>
    </div>
  );
}

function Chip({ activo, onClick, children, disabled }: { activo: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={activo}
      className={`min-h-[34px] rounded-md border px-2.5 text-[13px] disabled:opacity-40 ${activo ? "border-hueso/50 bg-hueso/[0.08] text-hueso" : "border-borde text-hueso/65 hover:text-hueso"}`}>{children}</button>
  );
}

function Deslizador({ etiqueta, valor, min, max, paso, texto, onCambio }: { etiqueta: string; valor: number; min: number; max: number; paso: number; texto: string; onCambio: (v: number) => void }) {
  const id = `d-${etiqueta}`;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="label">{etiqueta}</label>
        <span className="dato text-[18px]">{texto}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={paso} value={valor} onChange={(e) => onCambio(Number(e.target.value))} className="control mt-2" />
    </div>
  );
}

function Cifra({ k, v, sub, color }: { k: string; v: string; sub?: string; color?: string }) {
  return (
    <div className="rounded-md border border-borde bg-hueso/[0.03] p-3">
      <p className="text-[12px] text-hueso/50">{k}</p>
      <p className="dato mt-1 text-[24px] leading-none" style={color ? { color } : undefined}>{v}</p>
      {sub && <p className="mt-1 text-[12px] text-hueso/50">{sub}</p>}
    </div>
  );
}
