import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import sismogramas from "../data/sismogramas.json";
import diezago from "../data/diezago.json";

/**
 * El sismograma real de la estación más cercana al epicentro (CM.PAL) el 10 de agosto, con los tres momentos que
 * importan: llega la onda P, sale la alerta, llega la onda S a Pereira. Es la idea entera del proyecto en una línea.
 */
const W = 1200;
const traza = sismogramas[0];
const P = traza.pick ?? 13.1;
const ALERTA = diezago.versiones[0].t;
const S = (diezago.s_real as Record<string, number>).Pereira;


function ruta(T0: number, T1: number, Y0: number, A: number, x: (t: number) => number) {
  let arriba = "", abajo = "";
  const n = traza.max.length;
  const pts: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = traza.t0 + i * traza.dt;
    if (t < T0 || t > T1) continue;
    // compresión suave: deja ver el ruido de fondo sin que la onda S se salga del dibujo
    const c = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.62);
    pts.push([x(t), c(traza.max[i]), c(traza.min[i])]);
  }
  pts.forEach(([px, mx], i) => { arriba += `${i ? "L" : "M"}${px.toFixed(1)} ${(Y0 - mx * A).toFixed(1)}`; });
  for (let i = pts.length - 1; i >= 0; i--) abajo += `L${pts[i][0].toFixed(1)} ${(Y0 - pts[i][2] * A).toFixed(1)}`;
  return arriba + abajo + "Z";
}

function useCompacto() {
  const [c, setC] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 640px)");
    const f = () => setC(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return c;
}

export function Cinta() {
  const reducir = useReducedMotion();
  const compacto = useCompacto();
  // en el celular se acerca la ventana de tiempo y se agrandan los textos para que se lean
  const k = compacto ? 2.1 : 1;
  const [T0, T1] = compacto ? [9, 33] : [-6, 40];
  const Y0 = 178 * k, A = 80 * (compacto ? 1.6 : 1), H = 330 * k;
  const x = (t: number) => ((t - T0) / (T1 - T0)) * W;
  const D = useMemo(() => ruta(T0, T1, Y0, A, (t) => ((t - T0) / (T1 - T0)) * W), [T0, T1, Y0, A]);
  const marca = (t: number, texto: string, sub: string, color: string, alto: number, alinear: "start" | "end" = "start") => (
    <g>
      <line x1={x(t)} x2={x(t)} y1={alto} y2={Y0 + A + 4} stroke={color} strokeWidth={1.5 * k} strokeDasharray={color === "#FF5533" ? undefined : "4 4"} />
      <text x={x(t) + (alinear === "start" ? 8 * k : -8 * k)} y={alto + 14 * k} textAnchor={alinear} fontSize={15 * k} fontWeight={600} fill={color}
        fontFamily="JetBrains Mono Variable, monospace">{texto}</text>
      <text x={x(t) + (alinear === "start" ? 8 * k : -8 * k)} y={alto + 32 * k} textAnchor={alinear} fontSize={13 * k} fill="#F2EEE6" fillOpacity=".6"
        fontFamily="Inter Variable, system-ui">{sub}</text>
    </g>
  );
  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img"
        aria-label={`Sismograma real de ${traza.est} el 10 de agosto: la onda P llega a los ${P.toFixed(1)} s, la alerta sale a los ${ALERTA.toFixed(1)} s y la onda S llega a Pereira a los ${S.toFixed(1)} s.`}>
        <defs>
          <clipPath id="cinta-revela">
            <motion.rect x={0} y={0} height={H} initial={{ width: reducir ? W : 0 }} animate={{ width: W }}
              transition={{ duration: reducir ? 0 : 5.5, ease: [0.45, 0, 0.2, 1], delay: 0.4 }} />
          </clipPath>
          <linearGradient id="cinta-color" x1="0" x2="1">
            <stop offset="0" stopColor="#F2EEE6" stopOpacity=".55" />
            <stop offset={(x(P) / W).toFixed(3)} stopColor="#2EC4B6" stopOpacity=".95" />
            <stop offset={(x(S - 2) / W).toFixed(3)} stopColor="#2EC4B6" stopOpacity=".95" />
            <stop offset={(x(S) / W).toFixed(3)} stopColor="#FF5533" />
            <stop offset="1" stopColor="#FF5533" />
          </linearGradient>
        </defs>
        {/* el tramo de aviso */}
        <rect x={x(ALERTA)} y={Y0 - A - 6} width={x(S) - x(ALERTA)} height={2 * A + 10} fill="#FF5533" fillOpacity=".07" />
        <line x1={0} x2={W} y1={Y0} y2={Y0} stroke="#F2EEE6" strokeOpacity=".08" />
        <path d={D} fill="url(#cinta-color)" clipPath="url(#cinta-revela)" />
        {marca(P, `P · ${P.toFixed(1).replace(".", ",")} s`, "la estación la siente", "#2EC4B6", 6 * k)}
        {marca(ALERTA, `ALERTA · ${ALERTA.toFixed(1).replace(".", ",")} s`, "sale a los teléfonos", "#FF5533", 46 * k)}
        {marca(S, `S · ${S.toFixed(1).replace(".", ",")} s`, "llega a Pereira", "#FF5533", 6 * k, "start")}
        {/* corchete del aviso */}
        <path d={`M${x(ALERTA)} ${H - 48 * k} v${8 * k} H${x(S)} v${-8 * k}`} fill="none" stroke="#FF5533" strokeWidth={2 * k} />
        <text x={(x(ALERTA) + x(S)) / 2} y={H - 14 * k} textAnchor="middle" fontSize={16 * k} fontWeight={700} fill="#FF5533"
          fontFamily="JetBrains Mono Variable, monospace">{(S - ALERTA).toFixed(1).replace(".", ",")} s para protegerse</text>
        {[0, 10, 20, 30, 40].filter((t) => t > T0 && t < T1).map((t) => (
          <text key={t} x={x(t)} y={Y0 + A + 22 * k} textAnchor="middle" fontSize={12 * k} fill="#F2EEE6" fillOpacity=".35" fontFamily="JetBrains Mono Variable, monospace">
            {t === 0 ? "origen" : `+${t} s`}
          </text>
        ))}
      </svg>
      <figcaption className="mt-6 font-mono text-[13px] text-hueso/45">
        Sismograma real · estación {traza.est}, a {Math.round(traza.dist_km)} km del epicentro · velocidad del suelo, escala comprimida
      </figcaption>
    </figure>
  );
}
