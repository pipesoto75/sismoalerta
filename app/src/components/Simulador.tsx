import { useEffect, useMemo, useRef, useState } from "react";
import { useSismo } from "../hooks/SismoAlerta";
import { intensidadEnElTiempo, PRESETS, simularEscenario, type Escenario } from "../lib/escenario";
import { colorIntensidad, grado, mmiDesdePga, pgaYoungs } from "../lib/intensidad";
import { distanciaGrados, KM_POR_GRADO, radioFrente, tiempoS } from "../lib/tiempos";
import { Icon } from "./Icon";
import { MapaMonitor } from "./MapaMonitor";
import { fmt } from "./ui";

export interface PropsSimulador {
  /** En el panel de la charla: envía el simulacro a todos los teléfonos conectados. */
  enviarATodos?: (e: Escenario, versiones: ReturnType<typeof simularEscenario>["versiones"]) => Promise<string>;
  alto?: string;
}

/** Simulador de sismos: elija epicentro, profundidad y magnitud; vea intensidades, tiempos y la alerta. */
export function Simulador({ enviarATodos, alto = "lg:h-[calc(100dvh-56px-var(--franja,0px))]" }: PropsSimulador) {
  const s = useSismo();
  const [esc, setEsc] = useState<Escenario>({ ...PRESETS[0] });
  const [t, setT] = useState<number | null>(null);         // null: vista de intensidades máximas
  const [jugando, setJugando] = useState(false);
  const [envio, setEnvio] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [abierto, setAbierto] = useState(true);
  const r = useMemo(() => simularEscenario(esc), [esc]);
  const fin = Math.min(140, Math.max(...r.ciudades.map((c) => c.ts)) + 20);

  const ultimo = useRef<number | null>(null);
  useEffect(() => {
    if (!jugando) return;
    let id = 0;
    const paso = (ms: number) => {
      if (ultimo.current !== null) setT((x) => {
        const n = (x ?? -2) + (ms - ultimo.current!) / 1000;
        if (n >= fin) { setJugando(false); return null; }
        return n;
      });
      ultimo.current = ms;
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => { cancelAnimationFrame(id); ultimo.current = null; };
  }, [jugando, fin]);

  const mmi: Record<string, number> = {}, pga: Record<string, number> = {};
  for (const e of r.estaciones) {
    const m = t === null ? e.mmi : intensidadEnElTiempo(e, t, r.duracionS);
    if (m > 1.05) { mmi[e.id] = m; pga[e.id] = e.pga; }
  }
  const frentes = t !== null && t > 0 ? { centro: esc, p: radioFrente("P", esc.prof, t), s: radioFrente("S", esc.prof, t) } : null;
  const primera = r.versiones[0];
  const usuario = s.ubicacion;
  const filaUsuario = usuario ? (() => {
    const d = distanciaGrados(esc.lat, esc.lon, usuario.lat, usuario.lon);
    const p = pgaYoungs(esc.mag, Math.hypot(d * KM_POR_GRADO, esc.prof), esc.prof);
    return { nombre: "Su ubicación", distKm: d * KM_POR_GRADO, ts: tiempoS(esc.prof, d), pga: p, mmi: mmiDesdePga(p) };
  })() : null;
  const filas = [...(filaUsuario ? [filaUsuario] : []), ...[...r.ciudades].sort((a, b) => a.ts - b.ts)];
  const etiquetas = Object.fromEntries(r.ciudades.map((c) => [c.nombre, grado(c.mmi).romano]));

  const mover = (p: { lat: number; lon: number }) => { setEsc((e) => ({ ...e, lat: p.lat, lon: p.lon, nombre: "Personalizado" })); setT(null); setJugando(false); };

  const enviar = async () => {
    if (!enviarATodos) return;
    if (!confirmar) { setConfirmar(true); setTimeout(() => setConfirmar(false), 4000); return; }
    setConfirmar(false);
    setEnvio("Enviando…");
    try { setEnvio(await enviarATodos(esc, r.versiones)); } catch { setEnvio("No se pudo enviar."); }
  };

  return (
    <section className={`relative flex flex-col lg:flex-row ${alto}`}>
      <MapaMonitor className="h-[58vh] shrink-0 lg:h-full lg:flex-1" intensidades={mmi} pgas={pga} frentes={frentes}
        epicentro={esc} usuario={usuario} etiquetasCiudad={t === null ? etiquetas : {}} onElegir={mover}
        titulo="Mapa del simulador: toque para mover el epicentro" rotularPga convenciones>
        <div className="pointer-events-none absolute left-3 top-3 rounded-md border border-borde bg-noche/90 px-3 py-1.5 text-[13px]">
          {t === null ? <>Intensidad máxima esperada · <span className="text-hueso/60">toque el mapa para mover el epicentro</span></>
            : <span className="dato">t = {t >= 0 ? "+" : ""}{fmt(t)} s</span>}
        </div>
      </MapaMonitor>

      <aside className="delgado flex-1 overflow-y-auto border-t border-borde bg-noche pb-28 lg:w-[400px] lg:flex-none lg:border-l lg:border-t-0 lg:pb-6">
        <div className="space-y-5 p-4">
          <div>
            <div className="flex items-center justify-between">
              <p className="eyebrow">Simulador de sismos</p>
              <button type="button" className="text-[13px] text-hueso/50 lg:hidden" onClick={() => setAbierto((a) => !a)}>{abierto ? "Ocultar controles" : "Mostrar controles"}</button>
            </div>
            <h1 className="mt-1 text-[24px] leading-tight">{esc.nombre ?? "Personalizado"}</h1>
            <p className="mt-1 font-mono text-[13px] text-hueso/50">{esc.lat.toFixed(3)}, {esc.lon.toFixed(3)}</p>
          </div>

          {abierto && (<>
            <div className="delgado -mx-4 flex gap-2 overflow-x-auto px-4">
              {PRESETS.map((p) => (
                <button key={p.nombre} type="button" onClick={() => { setEsc({ ...p }); setT(null); setJugando(false); }}
                  className={`shrink-0 rounded-md border px-3 py-2 text-left transition ${esc.nombre === p.nombre ? "border-hueso/40 bg-hueso/[0.06]" : "border-borde hover:border-hueso/25"}`}>
                  <span className="block text-[13.5px] font-semibold">{p.nombre}</span>
                  <span className="block font-mono text-[12px] text-hueso/50">M{fmt(p.mag)} · {p.prof} km</span>
                </button>
              ))}
            </div>

            <Deslizador etiqueta="Magnitud" valor={esc.mag} min={4} max={8.5} paso={0.1} texto={`M ${fmt(esc.mag)}`}
              onCambio={(v) => { setEsc((e) => ({ ...e, mag: v })); setT(null); }} />
            <Deslizador etiqueta="Profundidad" valor={esc.prof} min={5} max={200} paso={1} texto={`${esc.prof} km`}
              onCambio={(v) => { setEsc((e) => ({ ...e, prof: v })); setT(null); }} />
          </>)}

          <div className="grid grid-cols-2 gap-2">
            <Cifra k="Intensidad máxima" v={grado(r.mmiMax).romano} color={colorIntensidad(r.mmiMax)} sub={grado(r.mmiMax).nombre} />
            <Cifra k="PGA máxima" v={`${fmt(r.pgaMax, 0)}`} sub="cm/s² en roca" />
            <Cifra k="Estaciones que lo sienten" v={String(r.estaciones.filter((e) => e.detecta).length)} sub={`de ${r.estaciones.length}`} />
            <Cifra k="Primera alerta" v={primera ? `${fmt(primera.t)} s` : "–"} sub={primera ? (primera.preliminar ? "preliminar, 1 estación" : `red, ${primera.n} estaciones`) : "muy débil para alertar"} />
          </div>

          <div className="flex flex-col gap-2">
            <button type="button" className="btn" onClick={() => { setT(-2); setJugando(true); }} disabled={jugando}>
              <Icon nombre="play" className="h-4 w-4" />{jugando ? "Reproduciendo…" : "Reproducir en el mapa"}
            </button>
            <button type="button" className="btn-o" disabled={!primera}
              onClick={() => { if (!s.alertasActivas) s.activarAlertas(); s.simular({ ...esc, versiones: r.versiones }); }}>
              <Icon nombre="sirena" className="h-4 w-4" />Simular la alerta en este dispositivo
            </button>
            {enviarATodos && (
              <button type="button" className={confirmar ? "btn" : "btn-alerta"} onClick={enviar} disabled={!primera}>
                <Icon nombre="señal" className="h-4 w-4" />{confirmar ? "¿Seguro? Toque otra vez" : "Enviar a todos los teléfonos"}
              </button>
            )}
            {envio && <p className="text-center font-mono text-[13px] text-hueso/60">{envio}</p>}
          </div>

          <div>
            <p className="label">Ciudades</p>
            <table className="mt-2 w-full text-[13.5px]">
              <thead><tr className="text-left text-[12px] font-medium text-hueso/45">
                <th className="py-1.5 font-normal">Lugar</th><th className="font-normal">Int.</th><th className="font-normal">PGA</th><th className="font-normal">Onda S</th><th className="text-right font-normal">Aviso</th>
              </tr></thead>
              <tbody className="divide-y divide-hueso/[0.06]">
                {filas.map((c) => {
                  const aviso = primera ? c.ts - primera.t : null;
                  return (
                    <tr key={c.nombre}>
                      <td className={`py-2 ${c.nombre === "Su ubicación" ? "text-onda" : ""}`}>{c.nombre}<span className="block font-mono text-[11.5px] text-hueso/40">{fmt(c.distKm, 0)} km</span></td>
                      <td><span className="rounded px-1.5 py-0.5 font-mono text-[12px] font-bold text-noche" style={{ background: colorIntensidad(c.mmi) }}>{grado(c.mmi).romano}</span></td>
                      <td className="font-mono">{fmt(c.pga, 0)}</td>
                      <td className="font-mono">{fmt(c.ts)} s</td>
                      <td className={`text-right font-mono font-semibold ${aviso !== null && aviso > 0 ? "text-magma" : "text-hueso/40"}`}>{aviso === null ? "–" : aviso > 0 ? `${fmt(aviso)} s` : "zona ciega"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-[12.5px] leading-snug text-hueso/45">«Aviso»: segundos entre la primera alerta y la onda S. «Zona ciega»: la onda S llega antes que la alerta.</p>
          </div>

          <div>
            <p className="label">Estaciones más cercanas</p>
            <ul className="mt-2 divide-y divide-hueso/[0.06] text-[13.5px]">
              {[...r.estaciones].sort((a, b) => a.distKm - b.distKm).slice(0, 10).map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-2">
                  <span className="flex h-6 w-8 items-center justify-center rounded font-mono text-[12px] font-bold text-noche" style={{ background: colorIntensidad(e.mmi) }}>{grado(e.mmi).romano}</span>
                  <span className="flex-1 font-mono">{e.id}<span className="block text-[11.5px] text-hueso/40">{fmt(e.distKm, 0)} km · P {fmt(e.tp)} s · S {fmt(e.ts)} s</span></span>
                  <span className="font-mono text-hueso/70">{fmt(e.pga, 1)}<span className="text-[11px] text-hueso/40"> cm/s²</span></span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-[12.5px] leading-snug text-hueso/45">
            Movimiento del suelo en roca con el modelo de Youngs et al. (1997) e intensidad con Worden et al. (2012). Los suelos
            blandos pueden amplificarlo. La alerta sigue la lógica del detector real (preliminar con una estación si M ≥ 5,8 y
            la estación está a menos de 60 km; confirmación con 5 estaciones) y la cuenta resta 1 s + 2 % del viaje de la onda S.
          </p>
        </div>
      </aside>
    </section>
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
