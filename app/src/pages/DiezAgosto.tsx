import { useEffect, useMemo, useRef, useState } from "react";
import { useRecordado } from "../lib/recordar";
import { useMenosMovimiento } from "../lib/movimiento";
import diezago from "../data/diezago.json";
import sismogramas from "../data/sismogramas.json";
import { Sismograma } from "../components/Sismograma";
import { agregarVersion, alertaPrincipal, estadoInicial } from "../lib/alerta";
import { mensajesSimulados, type VersionGrabada } from "../lib/simulacion";
import { distanciaGrados, radioFrente, tiempoS } from "../lib/tiempos";
import { CIUDADES, type Ciudad, type Lugar } from "../lib/tipos";
import { useSismo } from "../hooks/SismoAlerta";
import { Icon } from "../components/Icon";
import { MapaMonitor } from "../components/MapaMonitor";
import { colorIntensidad, grado } from "../lib/intensidad";
import { Aparecer, Encabezado, Tarjeta, fmt } from "../components/ui";

const EV = diezago.evento;
// estaciones más cercanas al epicentro, para elegir sismograma
const CERCANAS = [...new Set([...sismogramas.map((x) => x.est), ...diezago.detecciones.slice(0, 8).map((d) => d.est)])].slice(0, 10);
const VERS = diezago.versiones as VersionGrabada[];
const MSGS = mensajesSimulados(VERS, 0, "10ago");
const PICKS = diezago.detecciones as { est: string; t: number; pd_cm: number }[];
const INT = diezago.intensidad as { t0: number; dt: number; ids: string[]; mmi: number[][]; picos: Record<string, { pga: number; mmi: number }> };
/** Intensidad registrada por cada estación en el instante t (datos reales, cada 0,5 s). */
function intensidadesEn(t: number): Record<string, number> {
  const i = Math.floor((t - INT.t0) / INT.dt);
  const out: Record<string, number> = {};
  if (i < 0) return out;
  INT.ids.forEach((id, k) => { const v = INT.mmi[k][Math.min(i, INT.mmi[k].length - 1)] / 10; if (v >= 1.6) out[id] = v; });
  return out;
}
const S_REAL = diezago.s_real as Record<Ciudad, number>;
const T_MIN = -5, T_MAX = 75;
const PRIMERA = VERS[0];
const CONFIRMA = VERS.find((v) => !v.preliminar)!;

const HITOS = [
  { t: 0, txt: `El sismo empieza a ${Math.round(EV.prof_km)} km de profundidad bajo San José del Palmar (Chocó)`, tipo: "origen" },
  { t: PICKS[0].t, txt: `La onda P llega a la estación ${PICKS[0].est}, casi encima del epicentro`, tipo: "p" },
  { t: PRIMERA.t, txt: "SismoAlerta envía la alerta preliminar con una sola estación", tipo: "alerta" },
  { t: CONFIRMA.t, txt: `La red confirma con ${CONFIRMA.n} estaciones`, tipo: "alerta" },
  ...CIUDADES.map((c) => ({ t: S_REAL[c], txt: `La onda S llega a ${c}`, tipo: "s" })),
].sort((a, b) => a.t - b.t);

export default function DiezAgosto() {
  const { prefs, cambiarPrefs, ubicacion } = useSismo();
  const reducir = useMenosMovimiento();
  const [t, setT] = useRecordado("diezago.t", T_MIN);
  const [sisElegida, setSisElegida] = useRecordado("diezago.estacion", CERCANAS[0]);
  const [jugando, setJugando] = useState(false);
  const [vel, setVel] = useRecordado("diezago.vel", 1);
  const [encuadre, setEncuadre] = useRecordado<"eje" | "colombia">("diezago.encuadre", "colombia");
  const ultimo = useRef<number | null>(null);

  useEffect(() => {
    if (!jugando) return;
    let id = 0;
    const paso = (ms: number) => {
      if (ultimo.current !== null) {
        setT((x) => {
          const n = x + ((ms - ultimo.current!) / 1000) * vel;
          if (n >= T_MAX) { setJugando(false); return T_MAX; }
          return n;
        });
      }
      ultimo.current = ms;
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => { cancelAnimationFrame(id); ultimo.current = null; };
  }, [jugando, vel]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement)) {
        e.preventDefault(); alternar();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const alternar = () => {
    if (t >= T_MAX) setT(T_MIN);
    setJugando((j) => !j);
  };

  const mmiAhora = useMemo(() => intensidadesEn(t), [Math.floor((t - INT.t0) / INT.dt)]);  // eslint-disable-line react-hooks/exhaustive-deps
  const pgaPico = useMemo(() => Object.fromEntries(Object.entries(INT.picos).map(([k, v]) => [k, v.pga])), []);
  const alerta = useMemo(() => {
    let e = estadoInicial;
    for (const { en, msg } of MSGS) if (en <= t) e = agregarVersion(e, msg, en, ubicacion);
    return alertaPrincipal(e);
  }, [t, ubicacion]);
  const frentes = t > 0 ? { centro: EV, p: radioFrente("P", EV.prof_km, t), s: radioFrente("S", EV.prof_km, t) } : null;
  const sacudidas = CIUDADES.filter((c) => S_REAL[c] <= t);
  const ciudad: Lugar = prefs.ciudad === "Mi ubicación" && !ubicacion ? "Pereira" : prefs.ciudad;
  const sReal = ciudad === "Mi ubicación" && ubicacion
    ? tiempoS(EV.prof_km, distanciaGrados(EV.lat, EV.lon, ubicacion.lat, ubicacion.lon)) : S_REAL[ciudad as Ciudad];
  const mostrado = alerta?.llegadaS[ciudad] !== undefined ? (alerta.llegadaS[ciudad] as number) - t : null;
  const real = sReal - t;
  const hitoActual = [...HITOS].reverse().find((h) => h.t <= t);

  return (
    <>
      <section className="container-x pb-8 pt-10 md:pt-14">
        <Aparecer>
          <p className="eyebrow">Reconstrucción con datos reales</p>
          <h1 className="h-hero mt-2 max-w-4xl">10 de agosto de 2026, {EV.hora_local.slice(0, 5)}</h1>
          <p className="muted mt-5 max-w-3xl text-[18px]">
            Magnitud {fmt(EV.magnitud)}, epicentro en San José del Palmar (Chocó), en el límite con Risaralda, a {Math.round(EV.prof_km)} km de profundidad (USGS). Esta es la
            señal de las 137 estaciones procesada por SismoAlerta al ritmo de la nube: cinco ciclos por segundo y un segundo de
            latencia. Toque reproducir.
          </p>
        </Aparecer>
      </section>

      <section className="mx-auto grid max-w-[1600px] gap-4 px-4 lg:h-[calc(100dvh-56px-32px)] lg:grid-cols-[1fr_380px]">
        {/* mapa con las estaciones encendiéndose según la intensidad real que registraron */}
        {/* en el celular el mapa no ocupa toda la pantalla: queda espacio arriba, abajo y a los lados para deslizar la página */}
        <div className="mx-2 flex h-[60dvh] min-h-[360px] flex-col overflow-hidden rounded-lg border border-borde sm:mx-0 lg:h-auto lg:min-h-[520px]">
          <MapaMonitor key={encuadre} encuadre={encuadre} className="relative flex-1" intensidades={mmiAhora} pgas={pgaPico}
            epicentro={alerta && alerta.fase === "confirmada" ? alerta : null} epicentroReal={t >= 0 ? EV : null}
            frentes={frentes} usuario={ubicacion} ciudadDestacada={ciudad} ciudadesSacudidas={sacudidas}
            titulo="Mapa animado del sismo del 10 de agosto: intensidad registrada por cada estación y frentes de onda P y S" rotularPga convenciones
            onSismograma={(id) => { setSisElegida(id); document.getElementById("sismogramas")?.scrollIntoView({ behavior: "smooth" }); }}>
            <div className="absolute left-3 top-3 flex gap-1 rounded-md border border-borde bg-noche/90 p-1" role="group" aria-label="Encuadre del mapa">
              {(["eje", "colombia"] as const).map((e) => (
                <button key={e} type="button" onClick={() => setEncuadre(e)} aria-pressed={encuadre === e}
                  className={`rounded-sm px-3 py-1.5 text-[13.5px] font-medium transition ${encuadre === e ? "bg-hueso text-noche" : "text-hueso/70 hover:text-hueso"}`}>
                  {e === "eje" ? "Eje Cafetero" : "Colombia"}
                </button>
              ))}
            </div>
            <div className="pointer-events-none absolute right-3 top-3 rounded-md border border-borde bg-noche/90 px-3 py-1.5">
              <span className="dato text-[18px]">t = {t >= 0 ? "+" : ""}{fmt(t)} s</span>
            </div>
          </MapaMonitor>
          <div className="border-t border-borde bg-basalto/60 p-3">
            <label htmlFor="tiempo" className="sr-only">Segundos desde el origen</label>
            <input id="tiempo" type="range" min={T_MIN} max={T_MAX} step={0.1} value={t}
              onChange={(e) => { setJugando(false); setT(Number(e.target.value)); }} className="control" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn min-w-[132px]" onClick={alternar}>
                <Icon nombre={jugando ? "pausa" : "play"} className="h-4 w-4" />{jugando ? "Pausar" : t >= T_MAX ? "Repetir" : "Reproducir"}
              </button>
              <button type="button" className="btn-o px-3" onClick={() => { setJugando(false); setT(T_MIN); }} aria-label="Volver al inicio">
                <Icon nombre="reinicio" />
              </button>
              <div className="ml-auto flex items-center gap-1" role="group" aria-label="Velocidad">
                {[0.5, 1, 2].map((v) => (
                  <button key={v} type="button" onClick={() => setVel(v)} aria-pressed={vel === v}
                    className={`min-h-[40px] rounded-sm px-3 font-mono text-[13.5px] ${vel === v ? "bg-hueso/10 text-hueso" : "text-hueso/50"}`}>
                    {String(v).replace(".", ",")}×
                  </button>
                ))}
              </div>
            </div>
            {reducir && <p className="mt-2 text-[13px] text-hueso/50">Movimiento reducido activado: use la barra para avanzar.</p>}
          </div>
        </div>

        <div className="delgado space-y-4 lg:overflow-y-auto">
          <div className={`panel p-4 ${alerta?.fase === "preliminar" ? "franjas border-magma/50" : alerta ? "border-magma/50" : ""}`}>
            <p className="label">Lo que ve un teléfono en {ciudad === "Mi ubicación" ? "su ubicación" : ciudad}</p>
            {alerta ? (
              <>
                <p className="mt-2 font-semibold text-magma">{alerta.fase === "preliminar" ? "Alerta preliminar · 1 estación" : `Alerta sísmica · ${alerta.nEstaciones} estaciones${alerta.magnitud ? ` · M ${fmt(alerta.magnitud)}` : ""}`}</p>
                <div className="mt-3 flex items-end gap-6">
                  <div><span className="dato text-[52px] leading-none">{mostrado === null ? "–" : Math.max(0, Math.ceil(mostrado))}</span><span className="label ml-2">s mostrados</span></div>
                  <div className="pb-1"><span className="dato text-[26px] text-onda">{real > 0 ? fmt(real) : "0"}</span><span className="label ml-2">s reales</span></div>
                </div>
                <p className="muted mt-3 text-[13.5px]">La cuenta mostrada es prudente: siempre igual o menor que el tiempo real hasta la onda S.</p>
              </>
            ) : (
              <p className="muted mt-3 text-[14.5px]">{t < 0 ? "Todo en calma. Las estaciones transmiten ruido de fondo." : "El sismo empezó, pero ninguna estación lo ha sentido todavía: la onda P viaja hacia arriba."}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {([...(ubicacion ? ["Mi ubicación"] : []), ...CIUDADES] as Lugar[]).map((c) => (
                <button key={c} type="button" onClick={() => cambiarPrefs({ ciudad: c })} aria-pressed={c === ciudad}
                  className={`rounded-md border px-3 py-1.5 text-[13px] transition ${c === ciudad ? "border-magma text-hueso" : "border-borde text-hueso/60 hover:text-hueso"}`}>{c}</button>
              ))}
            </div>
          </div>

          <div className="panel p-4">
            <div className="flex items-center justify-between"><p className="label">Más intensas ahora</p><span className="font-mono text-[12px] text-hueso/55">registro real</span></div>
            <ul className="mt-3 space-y-1.5">
              {Object.entries(mmiAhora).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, m]) => (
                <li key={id} className="flex items-center gap-3 text-[14px]">
                  <span className="flex h-7 w-9 items-center justify-center rounded-md font-mono text-[13px] font-bold text-noche" style={{ background: colorIntensidad(m) }}>{grado(m).romano}</span>
                  <span className="flex-1 font-mono">{id}</span>
                  <span className="font-mono text-[12.5px] text-hueso/50">pico {fmt(INT.picos[id]?.pga ?? 0, 0)} cm/s²</span>
                </li>
              ))}
              {!Object.keys(mmiAhora).length && <li className="text-[14px] text-hueso/50">Sin movimiento perceptible.</li>}
            </ul>
          </div>

          <div className="panel p-4">
            <p className="label">Segundo a segundo</p>
            <ol className="mt-2 space-y-0.5">
              {HITOS.map((h) => {
                const pasado = h.t <= t, actual = h === hitoActual;
                return (
                  <li key={h.txt}>
                    <button type="button" onClick={() => { setJugando(false); setT(Math.max(T_MIN, h.t)); }}
                      className={`flex w-full items-start gap-3 rounded-lg px-2 py-1.5 text-left text-[13.5px] transition hover:bg-hueso/5 ${actual ? "bg-hueso/5" : ""}`}>
                      <span className={`dato w-14 shrink-0 text-right ${pasado ? (h.tipo === "s" ? "text-magma" : h.tipo === "p" ? "text-onda" : "text-hueso") : "text-hueso/30"}`}>{fmt(h.t)} s</span>
                      <span className={pasado ? "text-hueso" : "text-hueso/55"}>{h.txt}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>

      <Sismogramas t={t} elegida={sisElegida} onElegir={setSisElegida} />
      <Comparacion />
    </>
  );
}

function Sismogramas({ t, elegida, onElegir }: { t: number; elegida: string; onElegir: (id: string) => void }) {
  return (
    <section id="sismogramas" className="container-x scroll-mt-20 pt-16">
      <Encabezado eyebrow="La señal que vio el detector" titulo="Sismogramas de las estaciones">
        El registro completo de la componente vertical, de dos minutos antes a tres después del origen. Arrastre sobre la
        traza para acercar; la línea amarilla es el instante de la reconstrucción. Elija cualquier estación aquí o tocándola en el mapa.
      </Encabezado>
      <div className="mt-6 flex flex-wrap gap-2">
        {CERCANAS.map((id) => (
          <button key={id} type="button" onClick={() => onElegir(id)} aria-pressed={elegida === id}
            className={`rounded-md border px-3 py-1.5 font-mono text-[13px] ${elegida === id ? "border-magma text-hueso" : "border-borde text-hueso/60 hover:text-hueso"}`}>{id}</button>
        ))}
      </div>
      <div className="mt-4 overflow-hidden rounded-md border border-borde">
        <Sismograma id={elegida} t={t} crecer={false} />
      </div>
    </section>
  );
}

function Comparacion() {
  const filas = CIUDADES.map((c) => ({ c, real: S_REAL[c] - PRIMERA.t, mostrado: PRIMERA.cuenta[c] ?? 0 }));
  const max = Math.max(...filas.map((f) => f.real));
  return (
    <section className="container-x pt-16">
      <Encabezado eyebrow="Segundos que se ganan" titulo="Aviso en cada ciudad con la primera alerta">
        Tiempo entre la alerta preliminar ({fmt(PRIMERA.t)} s después del origen) y la llegada de la onda S. La cuenta mostrada
        resta un margen de seguridad para no prometer nunca más tiempo del que hay.
      </Encabezado>
      <Tarjeta className="mt-8">
        <div className="mb-5 flex flex-wrap gap-4 text-[14px]">
          <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-onda" />Aviso real</span>
          <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-magma" />Cuenta mostrada</span>
        </div>
        <div className="space-y-4">
          {filas.map((f) => (
            <div key={f.c} className="grid items-center gap-3 sm:grid-cols-[110px_1fr]">
              <span className="font-semibold">{f.c}</span>
              <div className="space-y-1.5">
                {([["real", f.real, "bg-onda"], ["mostrado", f.mostrado, "bg-magma"]] as const).map(([k, v, color]) => (
                  <div key={k} className="flex items-center gap-2">
                    <div className="h-3.5 flex-1 overflow-hidden rounded-r-md bg-hueso/5">
                      <div className={`h-full rounded-r-md ${color}`} style={{ width: `${(Math.max(0, v) / max) * 100}%` }} />
                    </div>
                    <span className="dato w-14 text-right text-[14px]">{fmt(v)} s</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="muted mt-6 text-[14px]">
          En Pereira, una persona tiene unos {Math.floor(filas[0].real)} segundos: suficiente para agacharse, cubrirse bajo una mesa
          firme y sujetarse antes de la sacudida fuerte.
        </p>
      </Tarjeta>
    </section>
  );
}
