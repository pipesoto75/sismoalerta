import { useEffect, useMemo, useRef, useState } from "react";
import { geoCircle, geoGraticule, geoMercator, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Polygon } from "geojson";
import paises from "../data/paises.json";
import estaciones from "../data/estaciones.json";
import ciudades from "../data/ciudades.json";
import type { Ciudad, Lugar } from "../lib/tipos";

type Encuadre = "colombia" | "eje";
const CAJAS: Record<Encuadre, { lon: [number, number]; lat: [number, number]; alto: number }> = {
  colombia: { lon: [-80.2, -66.4], lat: [-4.6, 13.2], alto: 1000 },
  eje: { lon: [-77.9, -73.5], lat: [2.8, 7.1], alto: 800 },
};
const ANCHO = 800;
// posición de la etiqueta de cada ciudad (en píxeles de pantalla): Pereira, Manizales y Armenia están muy juntas
const ETIQUETA: Record<string, { dx: number; dy: number; fin?: boolean }> = {
  Pereira: { dx: -9, dy: 4.5, fin: true }, Manizales: { dx: 9, dy: -2 }, Armenia: { dx: 9, dy: 10 },
  Cali: { dx: 9, dy: 4.5 }, "Medellín": { dx: 9, dy: 4.5 }, "Bogotá": { dx: 9, dy: 4.5 },
};

export interface Punto { lat: number; lon: number }

export interface PropsMapa {
  encuadre?: Encuadre;
  /** Epicentro estimado por el sistema (relleno) y el de referencia (contorno). */
  epicentro?: Punto | null;
  epicentroReal?: Punto | null;
  /** Radios en grados de los frentes de onda P y S en superficie. */
  frentes?: { centro: Punto; p: number; s: number } | null;
  /** Estaciones que ya detectaron la onda P: id -> segundos desde que detectaron. */
  disparadas?: Record<string, number>;
  ciudad?: Lugar;
  /** Ubicación del teléfono (punto onda con halo). */
  usuario?: Punto | null;
  /** Puntos adicionales (panel de la charla): teléfonos conectados. */
  puntos?: { lat: number; lon: number; alerta: boolean; id: string }[];
  /** Ciudades a las que ya llegó la onda S. */
  sacudidas?: Ciudad[];
  etiquetarEstaciones?: boolean;
  className?: string;
  titulo?: string;
}

export function Mapa({
  encuadre = "colombia", epicentro, epicentroReal, frentes, disparadas = {}, ciudad, sacudidas = [], usuario, puntos = [],
  className = "", titulo = "Mapa de Colombia con las estaciones sismológicas",
}: PropsMapa) {
  const caja = CAJAS[encuadre];
  const ref = useRef<SVGSVGElement>(null);
  const [k, setK] = useState(1.6);           // unidades del dibujo por píxel en pantalla (para textos legibles)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setK(ANCHO / Math.max(240, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { ruta, proy, fondo, reticula } = useMemo(() => {
    const [x0, x1] = caja.lon, [y0, y1] = caja.lat;
    const marco: Feature<Polygon> = {
      type: "Feature", properties: {},
      geometry: { type: "Polygon", coordinates: [[[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]]] },
    };
    const proy = geoMercator().fitExtent([[0, 0], [ANCHO, caja.alto]], marco);
    const ruta = geoPath(proy);
    const fc = paises as unknown as FeatureCollection;
    const fondo = fc.features.map((f) => ({ nombre: (f.properties as { nombre: string }).nombre, d: ruta(f) ?? "" }));
    const reticula = ruta(geoGraticule().step([2, 2])()) ?? "";
    return { ruta, proy, fondo, reticula };
  }, [caja]);

  const xy = (p: Punto) => proy([p.lon, p.lat]) ?? [0, 0];
  const circulo = (c: Punto, r: number) => (r > 0 ? ruta(geoCircle().center([c.lon, c.lat]).radius(r)()) ?? "" : "");
  const t = (px: number) => px * k;          // tamaño en píxeles de pantalla -> unidades del dibujo

  return (
    <svg ref={ref} viewBox={`0 0 ${ANCHO} ${caja.alto}`} className={`block h-auto w-full select-none ${className}`} role="img" aria-label={titulo}>
      <defs>
        <clipPath id={`marco-${encuadre}`}><rect width={ANCHO} height={caja.alto} /></clipPath>
        <radialGradient id="brillo-s"><stop offset="0%" stopColor="#FF5533" stopOpacity=".0" /><stop offset="100%" stopColor="#FF5533" stopOpacity=".16" /></radialGradient>
      </defs>
      <g clipPath={`url(#marco-${encuadre})`}>
        <path d={reticula} fill="none" stroke="#F2EEE6" strokeOpacity=".05" vectorEffect="non-scaling-stroke" />
        {fondo.map((f) => (
          <path key={f.nombre} d={f.d} fill={f.nombre === "Colombia" ? "#131B24" : "#0D131A"}
            stroke="#F2EEE6" strokeOpacity={f.nombre === "Colombia" ? 0.28 : 0.1} strokeWidth={f.nombre === "Colombia" ? 1.2 : 0.8}
            vectorEffect="non-scaling-stroke" />
        ))}

        {/* frentes de onda: P (onda, punteada) y S (magma, la que sacude) */}
        {frentes && (
          <g>
            <path d={circulo(frentes.centro, frentes.s)} fill="url(#brillo-s)" stroke="#FF5533" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
            <path d={circulo(frentes.centro, frentes.p)} fill="none" stroke="#2EC4B6" strokeWidth={1.6} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
          </g>
        )}

        {/* estaciones */}
        {estaciones.map((e) => {
          const [x, y] = xy(e);
          const d = disparadas[e.id];
          const s = t(d !== undefined ? 6 : 4.2);
          return (
            <g key={e.id} transform={`translate(${x} ${y})`}>
              {d !== undefined && d < 3 && (
                <circle r={t(6)} fill="none" stroke="#2EC4B6" strokeWidth={1.5} vectorEffect="non-scaling-stroke"
                  className="origin-center animate-anillo" style={{ transformBox: "fill-box" }} />
              )}
              <path d={`M0 ${-s} L${s * 0.9} ${s * 0.6} L${-s * 0.9} ${s * 0.6} Z`}
                fill={d !== undefined ? "#2EC4B6" : "#F2EEE6"} fillOpacity={d !== undefined ? 1 : 0.38}>
                <title>{e.id}</title>
              </path>
            </g>
          );
        })}

        {/* ciudades */}
        {ciudades.map((c) => {
          const [x, y] = xy(c);
          const sel = c.nombre === ciudad;
          const sac = sacudidas.includes(c.nombre as Ciudad);
          return (
            <g key={c.nombre} transform={`translate(${x} ${y})`}>
              {sac && <circle r={t(9)} fill="#FF5533" fillOpacity=".25" className="animate-latido" />}
              <circle r={t(sel ? 5.5 : 4)} fill={sac ? "#FF5533" : "#F2EEE6"} stroke="#07090D" strokeWidth={t(1.5)} />
{(encuadre === "eje" || sel || !["Manizales", "Armenia"].includes(c.nombre)) && (
                <text x={t(ETIQUETA[c.nombre]?.dx ?? 9)} y={t(ETIQUETA[c.nombre]?.dy ?? 4.5)} textAnchor={ETIQUETA[c.nombre]?.fin ? "end" : "start"}
                  fontSize={t(sel ? 14 : 12.5)} fontWeight={sel ? 700 : 500}
                  fill="#F2EEE6" fillOpacity={sel ? 1 : 0.75} stroke="#07090D" strokeWidth={t(3)} paintOrder="stroke"
                  fontFamily="Inter Variable, Inter, system-ui">{c.nombre}</text>
              )}
            </g>
          );
        })}

        {/* teléfonos del público (panel) */}
        {puntos.map((p) => {
          const [x, y] = xy(p);
          return <circle key={p.id} cx={x} cy={y} r={t(4)} fill={p.alerta ? "#FF5533" : "#2EC4B6"} fillOpacity=".85" stroke="#07090D" strokeWidth={t(1)} />;
        })}

        {/* ubicación del teléfono */}
        {usuario && (() => {
          const [x, y] = xy(usuario);
          return (
            <g transform={`translate(${x} ${y})`}>
              <circle r={t(14)} fill="#2EC4B6" fillOpacity=".16" />
              <circle r={t(5.5)} fill="#2EC4B6" stroke="#07090D" strokeWidth={t(2)} />
              <text x={t(10)} y={t(-8)} fontSize={t(12.5)} fontWeight={700} fill="#2EC4B6" stroke="#07090D" strokeWidth={t(3)}
                paintOrder="stroke" fontFamily="Inter Variable, Inter, system-ui">Usted</text>
            </g>
          );
        })()}

        {/* epicentros */}
        {epicentroReal && (() => {
          const [x, y] = xy(epicentroReal);
          return <circle cx={x} cy={y} r={t(9)} fill="none" stroke="#F2EEE6" strokeWidth={1.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke"><title>Epicentro de referencia (USGS)</title></circle>;
        })()}
        {epicentro && (() => {
          const [x, y] = xy(epicentro);
          return (
            <g transform={`translate(${x} ${y})`}>
              <circle r={t(10)} fill="none" stroke="#FF5533" strokeWidth={2} vectorEffect="non-scaling-stroke" className="animate-anillo" style={{ transformBox: "fill-box", transformOrigin: "center" }} />
              <path d={estrella(t(9), t(4))} fill="#FF5533" stroke="#07090D" strokeWidth={t(1.2)} />
              <title>Epicentro estimado por SismoAlerta</title>
            </g>
          );
        })()}
      </g>
    </svg>
  );
}

function estrella(R: number, r: number) {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2, rr = i % 2 ? r : R;
    d += `${i ? "L" : "M"}${(Math.cos(a) * rr).toFixed(2)} ${(Math.sin(a) * rr).toFixed(2)}`;
  }
  return d + "Z";
}
