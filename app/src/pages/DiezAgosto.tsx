import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import diezago from "../data/diezago.json";
import sismogramas from "../data/sismogramas.json";
import { agregarVersion, alertaPrincipal, estadoInicial } from "../lib/alerta";
import { mensajesSimulados, type VersionGrabada } from "../lib/simulacion";
import { distanciaGrados, radioFrente, tiempoS } from "../lib/tiempos";
import { CIUDADES, type Ciudad, type Lugar } from "../lib/tipos";
import { useSismo } from "../hooks/SismoAlerta";
import { Icon } from "../components/Icon";
import { Mapa } from "../components/Mapa";
import { Aparecer, Encabezado, Tarjeta, fmt } from "../components/ui";

const EV = diezago.evento;
const VERS = diezago.versiones as VersionGrabada[];
const MSGS = mensajesSimulados(VERS, 0, "10ago");
const PICKS = diezago.detecciones as { est: string; t: number; pd_cm: number }[];
const S_REAL = diezago.s_real as Record<Ciudad, number>;
const T_MIN = -5, T_MAX = 75;
const PRIMERA = VERS[0];
const CONFIRMA = VERS.find((v) => !v.preliminar)!;

const HITOS = [
  { t: 0, txt: `El sismo empieza a ${Math.round(EV.prof_km)} km de profundidad bajo Risaralda`, tipo: "origen" },
  { t: PICKS[0].t, txt: `La onda P llega a la estación ${PICKS[0].est}, casi encima del epicentro`, tipo: "p" },
  { t: PRIMERA.t, txt: "SismoAlerta envía la alerta preliminar con una sola estación", tipo: "alerta" },
  { t: CONFIRMA.t, txt: `La red confirma con ${CONFIRMA.n} estaciones`, tipo: "alerta" },
  ...CIUDADES.map((c) => ({ t: S_REAL[c], txt: `La onda S llega a ${c}`, tipo: "s" })),
].sort((a, b) => a.t - b.t);

export default function DiezAgosto() {
  const { prefs, cambiarPrefs, ubicacion } = useSismo();
  const reducir = useReducedMotion();
  const [t, setT] = useState(T_MIN);
  const [jugando, setJugando] = useState(false);
  const [vel, setVel] = useState(1);
  const [encuadre, setEncuadre] = useState<"eje" | "colombia">("eje");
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

  const disparadas = useMemo(() => Object.fromEntries(PICKS.filter((p) => p.t <= t).map((p) => [p.est, t - p.t])), [t]);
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
          <h1 className="h-hero mt-4 max-w-4xl">10 de agosto de 2026, {EV.hora_local.slice(0, 5)}.</h1>
          <p className="muted mt-5 max-w-3xl text-[18px]">
            Magnitud {fmt(EV.magnitud)}, epicentro bajo Risaralda, a {Math.round(EV.prof_km)} km de profundidad (USGS). Esta es la
            señal de las 137 estaciones procesada por SismoAlerta al ritmo de la nube: cinco ciclos por segundo y un segundo de
            latencia. Toque reproducir.
          </p>
        </Aparecer>
      </section>

      <section className="container-x grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Mapa y controles */}
        <div className="card overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hueso/10 px-4 py-3">
            <div className="flex items-center gap-2" role="group" aria-label="Encuadre del mapa">
              {(["eje", "colombia"] as const).map((e) => (
                <button key={e} type="button" onClick={() => setEncuadre(e)} aria-pressed={encuadre === e}
                  className={`rounded-md px-3 py-2 text-[14px] font-medium transition ${encuadre === e ? "bg-hueso text-noche" : "text-hueso/70 hover:text-hueso"}`}>
                  {e === "eje" ? "Eje Cafetero" : "Colombia"}
                </button>
              ))}
            </div>
            <span className="dato text-[22px]" aria-live="off">t = {t >= 0 ? "+" : ""}{fmt(t)} s</span>
          </div>
          <div className="relative">
            <Mapa encuadre={encuadre} epicentro={alerta && alerta.fase === "confirmada" ? alerta : null} epicentroReal={t >= 0 ? EV : null}
              frentes={frentes} disparadas={disparadas} ciudad={ciudad} sacudidas={sacudidas} usuario={ubicacion}
              titulo="Mapa animado del sismo del 10 de agosto: estaciones que detectan y frentes de onda P y S" />
            <div className="pointer-events-none absolute left-3 top-3 hidden flex-col gap-1.5 rounded-md bg-noche/80 p-2.5 text-[13px] backdrop-blur sm:flex">
              <span className="flex items-center gap-2"><span className="h-0 w-5 border-t-2 border-dashed border-onda" />Onda P (aviso)</span>
              <span className="flex items-center gap-2"><span className="h-0 w-5 border-t-2 border-magma" />Onda S (sacude)</span>
              <span className="flex items-center gap-2"><svg viewBox="-6 -6 12 12" className="h-3 w-3"><path d="M0 -5 L4.5 3 L-4.5 3Z" fill="#2EC4B6" /></svg>Estación que detectó</span>
              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full border border-dashed border-hueso" />Epicentro USGS</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-hueso/10 px-4 py-2 text-[13px] text-hueso/75 sm:hidden">
            <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-onda" />Onda P</span>
            <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-magma" />Onda S</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-hueso" />Epicentro USGS</span>
          </div>
          <div className="border-t border-hueso/10 p-4">
            <label htmlFor="tiempo" className="sr-only">Segundos desde el origen</label>
            <input id="tiempo" type="range" min={T_MIN} max={T_MAX} step={0.1} value={t}
              onChange={(e) => { setJugando(false); setT(Number(e.target.value)); }}
              className="w-full accent-[#FF5533]" />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className="btn min-w-[132px]" onClick={alternar}>
                <Icon nombre={jugando ? "pausa" : "play"} className="h-4 w-4" />{jugando ? "Pausar" : t >= T_MAX ? "Repetir" : "Reproducir"}
              </button>
              <button type="button" className="btn-o px-3" onClick={() => { setJugando(false); setT(T_MIN); }} aria-label="Volver al inicio">
                <Icon nombre="reinicio" />
              </button>
              <div className="ml-auto flex items-center gap-1" role="group" aria-label="Velocidad">
                {[0.5, 1, 2].map((v) => (
                  <button key={v} type="button" onClick={() => setVel(v)} aria-pressed={vel === v}
                    className={`min-h-[44px] rounded-md px-3 font-mono text-[14px] ${vel === v ? "bg-basalto text-hueso ring-1 ring-hueso/25" : "text-hueso/60"}`}>
                    {String(v).replace(".", ",")}×
                  </button>
                ))}
              </div>
            </div>
            {reducir && <p className="mt-2 text-[13px] text-hueso/55">Movimiento reducido activado: use la barra para avanzar.</p>}
          </div>
        </div>

        {/* Panel lateral */}
        <div className="space-y-5">
          <div className={`card ${alerta?.fase === "preliminar" ? "franjas border-magma/50" : alerta ? "border-magma/60" : ""}`}>
            <p className="label">Lo que ve un teléfono en {ciudad === "Mi ubicación" ? "su ubicación" : ciudad}</p>
            {alerta ? (
              <>
                <p className="mt-2 font-semibold text-magma">{alerta.fase === "preliminar" ? "Alerta preliminar · 1 estación" : `Alerta sísmica · ${alerta.nEstaciones} estaciones${alerta.magnitud ? ` · M ${fmt(alerta.magnitud)}` : ""}`}</p>
                <div className="mt-3 flex items-end gap-6">
                  <div>
                    <span className="dato text-[56px] leading-none">{mostrado === null ? "–" : Math.max(0, Math.ceil(mostrado))}</span>
                    <span className="label ml-2">s mostrados</span>
                  </div>
                  <div className="pb-1">
                    <span className="dato text-[28px] text-onda">{real > 0 ? fmt(real) : "0"}</span>
                    <span className="label ml-2">s reales</span>
                  </div>
                </div>
                <p className="muted mt-3 text-[14px]">La cuenta mostrada es prudente: siempre igual o menor que el tiempo real hasta la onda S.</p>
              </>
            ) : (
              <p className="muted mt-3 text-[15px]">{t < 0 ? "Todo en calma. Las estaciones transmiten ruido de fondo." : "El sismo empezó, pero ninguna estación lo ha sentido todavía: la onda P viaja hacia arriba."}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {([...(ubicacion ? ["Mi ubicación"] : []), ...CIUDADES] as Lugar[]).map((c) => (
                <button key={c} type="button" onClick={() => cambiarPrefs({ ciudad: c })} aria-pressed={c === ciudad}
                  className={`rounded-full border px-3 py-1.5 text-[13px] transition ${c === ciudad ? "border-magma text-hueso" : "border-hueso/15 text-hueso/60 hover:text-hueso"}`}>
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <p className="label">Segundo a segundo</p>
            <ol className="mt-3 space-y-1">
              {HITOS.map((h) => {
                const pasado = h.t <= t, actual = h === hitoActual;
                return (
                  <li key={h.txt}>
                    <button type="button" onClick={() => { setJugando(false); setT(Math.max(T_MIN, h.t)); }}
                      className={`flex w-full items-start gap-3 rounded-md px-2 py-2 text-left text-[14px] transition hover:bg-hueso/5 ${actual ? "bg-hueso/5" : ""}`}>
                      <span className={`dato w-14 shrink-0 text-right ${pasado ? (h.tipo === "s" ? "text-magma" : h.tipo === "p" ? "text-onda" : "text-hueso") : "text-hueso/35"}`}>
                        {fmt(h.t)} s
                      </span>
                      <span className={pasado ? "text-hueso" : "text-hueso/45"}>{h.txt}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>

      <Sismogramas t={t} />
      <Comparacion />
    </>
  );
}

function Sismogramas({ t }: { t: number }) {
  const W = 1000, H = 64;
  return (
    <section className="container-x pt-16">
      <Encabezado eyebrow="La señal que vio el detector" titulo="Sismogramas de las estaciones más cercanas">
        Velocidad del suelo, normalizada por estación. La línea vertical marca el instante de la reconstrucción y el triángulo,
        el momento en que el detector reconoció la onda P (STA/LTA).
      </Encabezado>
      <div className="card mt-8 space-y-4">
        {sismogramas.map((s) => {
          const x = (tt: number) => ((tt - s.t0) / (s.min.length * s.dt)) * W;
          let d = "";
          s.max.forEach((v, i) => { d += `${i ? "L" : "M"}${(i / s.max.length * W).toFixed(1)} ${(H / 2 - v * H * 0.46).toFixed(1)}`; });
          for (let i = s.min.length - 1; i >= 0; i--) d += `L${(i / s.min.length * W).toFixed(1)} ${(H / 2 - s.min[i] * H * 0.46).toFixed(1)}`;
          return (
            <div key={s.est} className="grid items-center gap-3 sm:grid-cols-[150px_1fr]">
              <div>
                <p className="font-mono text-[14px] font-semibold">{s.est}</p>
                <p className="text-[13px] text-hueso/55">{fmt(s.dist_km, 0)} km del epicentro · máx {fmt(s.max_cm_s, 2)} cm/s</p>
              </div>
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-16 w-full" role="img" aria-label={`Sismograma de ${s.est}`}>
                <line x1={x(0)} x2={x(0)} y1={0} y2={H} stroke="#F2EEE6" strokeOpacity=".2" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
                <path d={d + "Z"} fill="#F2EEE6" fillOpacity=".75" />
                {s.pick !== null && <path d={`M${x(s.pick)} ${H - 2} l-7 -10 h14 Z`} fill="#2EC4B6" />}
                <rect x={x(t)} width={Math.max(0, W - x(t))} height={H} fill="#07090D" fillOpacity=".55" />
                <line x1={x(t)} x2={x(t)} y1={0} y2={H} stroke="#FF5533" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
          );
        })}
        <div className="flex justify-between pl-0 font-mono text-[13px] text-hueso/45 sm:pl-[162px]">
          <span>−20 s</span><span>origen</span><span>+20 s</span><span>+45 s</span><span>+70 s</span>
        </div>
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
