import { tieneDatosVivo } from "../lib/vivoSismograma";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { geoCircle, geoMercator, geoPath } from "d3-geo";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { interpolateZoom } from "d3-interpolate";
import { useMenosMovimiento } from "../lib/movimiento";
import { guardarRecordado, leerRecordado } from "../lib/recordar";
import type { Feature, FeatureCollection, Polygon } from "geojson";
import paises from "../data/paises.json";
import { cargarMundo, type Mundo } from "../lib/mundo";
import estacionesDatos from "../data/estaciones.json";
import ciudadesDatos from "../data/ciudades.json";
import { colorIntensidad, ESCALA, grado } from "../lib/intensidad";
import { distanciaGrados, KM_POR_GRADO } from "../lib/tiempos";

export interface Punto { lat: number; lon: number }
type Encuadre = "colombia" | "eje";
const CAJAS: Record<Encuadre, { lon: [number, number]; lat: [number, number] }> = {
  colombia: { lon: [-79.6, -66.8], lat: [-4.3, 12.6] },
  eje: { lon: [-77.4, -74.0], lat: [3.3, 6.5] },
};
// Colores cartográficos: tierra y mar en grafito, fronteras en gris
const C = { mar: "#0B0D10", tierra: "#1C2026", vecino: "#15181C", frontera: "#454B55", texto: "#ECECE8", halo: "#0B0D10", calma: "#7A808A" };
const FUENTE = "IBM Plex Sans, system-ui", MONO = "IBM Plex Mono, monospace";
const ETIQUETA: Record<string, { dx: number; dy: number; fin?: boolean }> = {
  Pereira: { dx: -9, dy: 4, fin: true }, Manizales: { dx: 9, dy: -3 }, Armenia: { dx: 9, dy: 12 },
};
const REDES: Record<string, string> = {
  CM: "Red Sismológica Nacional (SGC)", EC: "Red de Ecuador (IG-EPN)", IU: "Red sismográfica mundial (GSN)", II: "Red sismográfica mundial (GSN)",
  CU: "Red del Caribe (USGS)", PR: "Red de Puerto Rico", OV: "OVSICORI (Costa Rica)", TC: "Red de Costa Rica (UCR)",
  OP: "Red de Panamá (OSOP)", PA: "Red de Panamá", GT: "Red mundial (GTSN)", VE: "FUNVISIS (Venezuela)", PE: "Red del Perú (IGP)",
  TR: "Red del Caribe oriental (SRC)", NA: "Red del Caribe holandés (KNMI)", WI: "Antillas francesas (IPGP)",
};
const ESTACIONES = estacionesDatos as { id: string; red: string; lat: number; lon: number }[];

export interface PropsMapa {
  encuadre?: Encuadre;
  /** Grado de intensidad (1–10) por estación. Las que no aparecen se dibujan en calma. */
  intensidades?: Record<string, number>;
  /** PGA (cm/s²) por estación, para la ficha. */
  pgas?: Record<string, number>;
  frentes?: { centro: Punto; p: number; s: number } | null;
  epicentro?: Punto | null;
  epicentroReal?: Punto | null;
  usuario?: Punto | null;
  etiquetaUsuario?: string;
  puntos?: { id: string; lat: number; lon: number; alerta: boolean }[];
  ciudadDestacada?: string;
  etiquetasCiudad?: Record<string, string>;
  ciudadesSacudidas?: string[];
  /** Si existe, tocar el mapa elige un punto (simulador). Si no, tocar una estación abre su ficha. */
  onElegir?: (p: Punto) => void;
  className?: string;
  titulo?: string;
  children?: ReactNode;
  controles?: boolean;
  convenciones?: boolean | "compactas";
  /** Rotula el PGA (gal) de las estaciones más fuertes; al acercar, de todas las que se mueven. */
  rotularPga?: boolean;
  /** Si llega un epicentro, el mapa se acerca a él (como hace JQuake al empezar un sismo), una vez por evento. */
  seguir?: Punto | null;
  /** Identificador del evento que se sigue: el acercamiento se hace solo cuando cambia (no en cada actualización). */
  seguirId?: string | null;
  /** Si deja de haber algo que seguir, volver a la vista inicial (true) o quedarse donde está (false, catálogo). */
  volverAlSoltar?: boolean;
  /** Si existe, la vista (centro y zoom) se recuerda con esta clave: al volver a la pestaña el mapa sigue donde estaba. */
  recordarVista?: string;
  /** Si existe, la ficha de la estación ofrece abrir su sismograma. */
  onSismograma?: (id: string) => void;
  /** Espacio tapado abajo (p. ej. por la hoja del celular): los controles del mapa suben esa cantidad. */
  margenInferior?: number;
  /** Sismos del catálogo: círculo por magnitud, color por profundidad. */
  sismos?: { id: string; lat: number; lon: number; mag: number; prof: number; titulo?: string }[];
  sismoElegido?: string | null;
  onSismo?: (id: string) => void;
  /** Ocultar las estaciones (p. ej. en el catálogo de sismos). */
  sinEstaciones?: boolean;
  /** Si existe, las estaciones que no están aquí se dibujan huecas: no transmiten en vivo. */
  enLinea?: Set<string>;
  /** Permite alejarse hasta ver el mundo entero (monitor y catálogo). Sin esto, el mapa se queda en la región. */
  mundial?: boolean;
}

/** Color por profundidad del foco, como en los catálogos: superficial cálido, profundo frío. */
export const colorProfundidad = (km: number) =>
  km < 30 ? "#E5392B" : km < 70 ? "#EE9A2E" : km < 150 ? "#E3C93B" : km < 300 ? "#4DB37A" : "#4C7BC4";
export const RANGOS_PROFUNDIDAD = [
  { txt: "0–30 km", km: 10 }, { txt: "30–70 km", km: 50 }, { txt: "70–150 km", km: 100 }, { txt: "150–300 km", km: 200 }, { txt: "> 300 km", km: 400 },
];

export function MapaMonitor({
  encuadre = "colombia", intensidades = {}, pgas = {}, frentes, epicentro, epicentroReal, usuario, etiquetaUsuario = "Usted", puntos = [],
  ciudadDestacada, etiquetasCiudad = {}, ciudadesSacudidas = [], onElegir, className = "", titulo = "Mapa sísmico de Colombia",
  children, controles = true, convenciones = false, rotularPga = false, seguir = null, seguirId = null, onSismograma, margenInferior = 0, sismos = [], sismoElegido = null, onSismo, sinEstaciones = false, enLinea, mundial = false, volverAlSoltar = true, recordarVista,
}: PropsMapa) {
  const menosMovimiento = useMenosMovimiento();
  const animacion = useRef(0);
  const caja = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const zRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [tam, setTam] = useState({ medido: false, w: 800, h: 900 });
  const [zt, setZt] = useState<ZoomTransform>(zoomIdentity);
  const idBase = useId().replace(/:/g, "");
  // vuelta al mundo: si el centro de la vista se sale del mundo por un lado, se corre una vuelta completa (el mapa se
  // dibuja tres veces seguidas, así que el salto no se nota). Lo usa el evento "end" del zoom.
  const vuelta = useRef<(t: ZoomTransform) => void>(() => {});
  const recordar = useRef<(t: ZoomTransform) => void>(() => {});
  // Mientras se arrastra o se pellizca, el mapa se mueve escribiendo la transformación directo en el SVG (sin pasar por
  // React, que redibujaría cientos de elementos en cada cuadro y lo hacía sentir trabado). Al soltar se actualiza el
  // estado, y con él el tamaño de los símbolos y los rótulos de los bordes.
  const vivo = useRef<ZoomTransform>(zoomIdentity);
  const grupo = useRef<SVGGElement>(null);
  const bordes = useRef<SVGGElement>(null);
  const [cursor, setCursor] = useState<Punto | null>(null);
  // lupa: con el mouse, las estaciones cercanas al puntero crecen (más cuanto más cerca), como el dock de un Mac
  const [lupa, setLupa] = useState<[number, number] | null>(null);
  const [ficha, setFicha] = useState<string | null>(null);
  const [verConv, setVerConv] = useState(convenciones === true && !(typeof window !== "undefined" && window.innerWidth < 640));
  const tactil = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const [pista, setPista] = useState(true);
  // mapa del mundo: mientras carga se dibujan los países vecinos que vienen con la app
  const [mundo, setMundo] = useState<{ "50m"?: Mundo; "110m"?: Mundo }>({});
  useEffect(() => { let vivo = true; cargarMundo("50m").then((m) => vivo && setMundo((v) => ({ ...v, "50m": m }))).catch(() => {}); return () => { vivo = false; }; }, []);
  useEffect(() => { const x = setTimeout(() => setPista(false), 5000); return () => clearTimeout(x); }, []);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setTam({ medido: true, w: Math.max(260, e.contentRect.width), h: Math.max(240, e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!svg.current) return;
    // Un dedo (o el mouse) mueve el mapa; dos dedos o la rueda acercan. Para bajar por la página se desliza fuera del mapa.
    let cuadro = 0, kConfirmado = 1;
    const z = zoom<SVGSVGElement, unknown>().scaleExtent([0.7, 16])
      .filter((ev: Event) => {
        if (ev.type.startsWith("touch")) return true;
        const m = ev as MouseEvent;
        return (!m.ctrlKey || ev.type === "wheel") && !m.button;
      })
      .on("start", (ev) => { if (ev.sourceEvent) cancelAnimationFrame(animacion.current); kConfirmado = ev.transform.k; bordes.current?.setAttribute("opacity", "0"); })
      .on("zoom", (ev) => {
        vivo.current = ev.transform;
        // gesto del dedo o el mouse: directo al SVG (fluido). Vuelo o botones: por React, para que el mapa y el tamaño
        // de los símbolos cambien en el mismo cuadro (si no, un círculo podía verse gigante a mitad del vuelo)
        if (!ev.sourceEvent) { setZt(ev.transform); return; }
        grupo.current?.setAttribute("transform", ev.transform.toString());
        // al pellizcar (cambia el zoom) los símbolos se reajustan una vez por cuadro, para que «Usted» y los círculos no
        // crezcan con el mapa; al solo arrastrar no hace falta y el movimiento sigue sin pasar por React
        if (Math.abs(ev.transform.k - kConfirmado) / kConfirmado > 0.03) {
          kConfirmado = ev.transform.k;
          cancelAnimationFrame(cuadro); cuadro = requestAnimationFrame(() => setZt(vivo.current));
        }
        // con la rueda no hay "fin" claro: se confirma en el siguiente cuadro sin movimiento
        if (ev.sourceEvent?.type === "wheel") { cancelAnimationFrame(cuadro); cuadro = requestAnimationFrame(() => setZt(ev.transform)); }
      })
      .on("end", (ev) => { bordes.current?.setAttribute("opacity", "1"); setZt(ev.transform); vuelta.current(ev.transform); recordar.current(ev.transform); });
    zRef.current = z;
    const el = svg.current;
    select(el).call(z).on("dblclick.zoom", null);
    el.style.touchAction = "none";
    return () => { cancelAnimationFrame(cuadro); select(el).on(".zoom", null); };
  }, []);

  const { ruta, proy, kMundo, limites } = useMemo(() => {
    const c = CAJAS[encuadre];
    const marco: Feature<Polygon> = { type: "Feature", properties: {}, geometry: { type: "Polygon",
      coordinates: [[[c.lon[0], c.lat[0]], [c.lon[0], c.lat[1]], [c.lon[1], c.lat[1]], [c.lon[1], c.lat[0]], [c.lon[0], c.lat[0]]]] } };
    const pad = Math.min(tam.w, tam.h) * 0.05;
    const proy = geoMercator().fitExtent([[pad, pad], [tam.w - pad, tam.h - pad - margenInferior]], marco);
    // bordes del mundo en Mercator (hasta ±84°, como los mapas web) y el zoom con el que el mundo cabe en pantalla
    const [x0, y0] = proy([-180, 84]) ?? [0, 0], [x1, y1] = proy([180, -60]) ?? [0, 0];
    const kMundo = Math.min(tam.w / (x1 - x0), (tam.h - margenInferior) / (y1 - y0));
    return { ruta: geoPath(proy), proy, kMundo, limites: [[x0, y0], [x1, y1]] as [[number, number], [number, number]] };
  }, [encuadre, tam, margenInferior]);

  // zoom permitido: en el monitor y el catálogo, hasta ver el mundo entero (sin salirse de él); en el simulador y la
  // reconstrucción, la región, como antes
  useEffect(() => {
    if (!zRef.current) return;
    // sin límite a los lados: el mapa da la vuelta al mundo; arriba y abajo, hasta los polos
    // abajo se deja además el alto de la hoja del celular, para poder subir el sur del continente por encima de ella
    if (mundial) zRef.current.scaleExtent([kMundo, 16]).translateExtent([[-Infinity, limites[0][1]], [Infinity, limites[1][1] + margenInferior / kMundo]]);
    else zRef.current.scaleExtent([0.7, 16]).translateExtent([[-Infinity, -Infinity], [Infinity, Infinity]]);
  }, [mundial, kMundo, limites, margenInferior]);
  const anchoMundo = limites[1][0] - limites[0][0];
  const copias = mundial ? [-anchoMundo, 0, anchoMundo] : [0];
  vuelta.current = (t: ZoomTransform) => {
    if (!mundial || !svg.current || !zRef.current) return;
    const cx = (tam.w / 2 - t.x) / t.k;
    const n = cx < limites[0][0] ? Math.ceil((limites[0][0] - cx) / anchoMundo) : cx > limites[1][0] ? -Math.ceil((cx - limites[1][0]) / anchoMundo) : 0;
    if (n) select(svg.current).call(zRef.current.transform, zoomIdentity.translate(t.x - n * anchoMundo * t.k, t.y).scale(t.k));
  };

  const k = zt.k;
  // lejos (mundo entero) se dibuja la versión liviana del mapa; cerca, la detallada
  const lejos = k < 0.3;
  useEffect(() => {
    if (lejos && !mundo["110m"]) cargarMundo("110m").then((m) => setMundo((v) => ({ ...v, "110m": m }))).catch(() => {});
  }, [lejos, mundo]);
  const capa = (lejos ? mundo["110m"] : undefined) ?? mundo["50m"];
  const fondo = useMemo(() => {
    if (capa) return capa.features.map((f, i) => ({ id: `${f.id ?? i}`, colombia: f.properties.colombia, d: ruta(f) ?? "" }));
    const fc = paises as unknown as FeatureCollection;
    return fc.features.map((f) => { const n = (f.properties as { nombre: string }).nombre; return { id: n, colombia: n === "Colombia", d: ruta(f) ?? "" }; });
  }, [capa, ruta]);

  // retícula: más espaciada cuanto más lejos se ve
  const paso = encuadre === "eje" ? 1 : k >= 0.7 ? 2 : k >= 0.3 ? 10 : 30;
  const { meridianos, paralelos } = useMemo(() => {
    const meridianos: number[] = [], paralelos: number[] = [];
    const [lo0, lo1, la0, la1] = mundial || paso > 2 ? [-180, 180, -80, 80] : [-84, -60, -8, 16];
    // en el mundo entero, 180° E y 180° O son la misma línea: se dibuja una sola vez
    for (let x = Math.ceil(lo0 / paso) * paso; lo1 === 180 ? x < lo1 : x <= lo1; x += paso) meridianos.push(x);
    for (let y = Math.ceil(la0 / paso) * paso; y <= la1; y += paso) paralelos.push(y);
    return { meridianos, paralelos };
  }, [paso, mundial]);

  const seguido = useRef<string | null>(null);
  // vista recordada: centro geográfico y zoom absoluto (independiente del tamaño de la pantalla)
  recordar.current = (t: ZoomTransform) => {
    if (!recordarVista || !tam.medido || !restaurado.current) return;   // no pisar lo guardado antes de restaurarlo
    const c = proy.invert?.(t.invert([tam.w / 2, (tam.h - margenInferior) / 2]));
    if (c && c.every(Number.isFinite)) guardarRecordado(`mapa.${recordarVista}`, { lon: c[0], lat: c[1], k: t.k * proy.scale() });
  };
  const restaurado = useRef(false);
  useEffect(() => {
    if (restaurado.current || !recordarVista || !tam.medido || !svg.current || !zRef.current) return;
    restaurado.current = true;
    const v = leerRecordado<{ lon: number; lat: number; k: number }>(`mapa.${recordarVista}`);
    if (!v || ![v.lon, v.lat, v.k].every(Number.isFinite)) return;
    const [x, y] = proy([v.lon, v.lat]) ?? [tam.w / 2, tam.h / 2];
    const k = v.k / proy.scale();
    cancelAnimationFrame(animacion.current);
    // lo que ya estaba siguiendo (el sismo elegido) no vuelve a volar: el mapa queda donde se dejó
    seguido.current = seguir ? (seguirId ?? `${seguir.lat.toFixed(1)},${seguir.lon.toFixed(1)}`) : null;
    select(svg.current).call(zRef.current.transform, zoomIdentity.translate(tam.w / 2 - x * k, (tam.h - margenInferior) / 2 - y * k).scale(k));
  }, [tam, proy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!tam.medido) return;            // antes de medir el mapa, cualquier vuelo apuntaría mal
    const clave = seguir ? (seguirId ?? `${seguir.lat.toFixed(1)},${seguir.lon.toFixed(1)}`) : null;
    if (clave === seguido.current) return;
    seguido.current = clave;
    if (!seguir) { if (volverAlSoltar) animarA(zoomIdentity); return; }
    if (!Number.isFinite(seguir.lat) || !Number.isFinite(seguir.lon) || Math.abs(seguir.lat) > 85) return;
    const [x, y] = proy([seguir.lon, seguir.lat]) ?? [tam.w / 2, tam.h / 2];
    const kk = encuadre === "eje" ? 1.4 : 3.2;
    animarA(zoomIdentity.translate(tam.w / 2 - x * kk, (tam.h - margenInferior) / 2 - y * kk).scale(kk));
  }, [seguir, seguirId, proy, tam, encuadre]); // eslint-disable-line react-hooks/exhaustive-deps

  const xy = (p: Punto) => proy([p.lon, p.lat]) ?? [0, 0];
  const pantalla = (p: Punto) => zt.apply(xy(p));
  const circulo = (c: Punto, r: number) => (r > 0 ? ruta(geoCircle().center([c.lon, c.lat]).radius(r).precision(2)()) ?? "" : "");
  const z = (f: number) => svg.current && zRef.current && select(svg.current).call(zRef.current.scaleBy, f);
  /**
   * Viaja suavemente a otra vista (alejarse, desplazarse y acercarse, como un vuelo en Google Earth). Cada cuadro se
   * aplica con el zoom normal, así que los símbolos mantienen su tamaño durante todo el viaje.
   */
  function animarA(t1: ZoomTransform) {
    if (!svg.current || !zRef.current) return;
    const el = select(svg.current), zz = zRef.current;
    cancelAnimationFrame(animacion.current);
    if (menosMovimiento) { el.call(zz.transform, t1); return; }
    const t0 = vivo.current, h = tam.h - margenInferior;
    const vista = (t: ZoomTransform) => [(tam.w / 2 - t.x) / t.k, (h / 2 - t.y) / t.k, tam.w / t.k] as [number, number, number];
    if (![t1.x, t1.y, t1.k].every(Number.isFinite) || t1.k <= 0) return;      // nunca viajar a una vista imposible
    const ir = interpolateZoom(vista(t0), vista(t1));
    const dur = Math.min(2600, Math.max(1100, ir.duration * 1.1));
    const ini = performance.now();
    const paso = (ahora: number) => {
      const u = Math.min(1, (ahora - ini) / dur);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;   // suave al salir y al llegar
      const [cx, cy, w] = ir(e), k = tam.w / w;
      el.call(zz.transform, zoomIdentity.translate(tam.w / 2 - cx * k, h / 2 - cy * k).scale(k));
      if (u < 1) animacion.current = requestAnimationFrame(paso);
    };
    animacion.current = requestAnimationFrame(paso);
  }
  useEffect(() => () => cancelAnimationFrame(animacion.current), []);
  const reiniciar = () => animarA(zoomIdentity);
  const verMundo = () => {
    if (!svg.current || !zRef.current) return;
    const [[x0, y0], [x1, y1]] = limites;
    const kk = kMundo;
    animarA(zoomIdentity.translate(tam.w / 2 - ((x0 + x1) / 2) * kk, (tam.h - margenInferior) / 2 - ((y0 + y1) / 2) * kk).scale(kk));
  };
  const aGeo = (cx: number, cy: number): Punto | null => {
    if (!svg.current) return null;
    const r = svg.current.getBoundingClientRect();
    const ll = proy.invert?.(vivo.current.invert([cx - r.left, cy - r.top]));
    return ll ? { lon: ((((ll[0] + 180) % 360) + 360) % 360) - 180, lat: ll[1] } : null;
  };

  // barra de escala: el mayor de 25/50/100/200/400 km que quepa en ~120 px
  const escala = useMemo(() => {
    const c = proy.invert?.([tam.w / 2, tam.h / 2]);
    if (!c) return null;
    const a = proy([c[0], c[1]]), b = proy([c[0] + 1, c[1]]);
    if (!a || !b) return null;
    const pxPorKm = ((b[0] - a[0]) * k) / (KM_POR_GRADO * Math.cos((c[1] * Math.PI) / 180));
    const km = [25, 50, 100, 200, 400, 1000, 2000, 5000].reverse().find((x) => x * pxPorKm <= 130) ?? 25;
    return { km, px: km * pxPorKm };
  }, [proy, tam, k]);

  const est = useMemo(() => [...ESTACIONES].sort((a, b) => (intensidades[a.id] ?? 0) - (intensidades[b.id] ?? 0)), [intensidades]);
  const fichaEst = ficha ? ESTACIONES.find((e) => e.id === ficha) : null;
  const tri = (s: number) => `M0 ${-s} L${s * 0.92} ${s * 0.62} L${-s * 0.92} ${s * 0.62}Z`;

  return (
    <div ref={caja} className={`relative overflow-hidden ${className}`} style={{ background: C.mar }}>
      <svg ref={svg} width={tam.w} height={tam.h} viewBox={`0 0 ${tam.w} ${tam.h}`} role="img" aria-label={titulo}
        className={`block select-none ${onElegir ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
        onPointerMove={(e) => {
          setCursor(aGeo(e.clientX, e.clientY));
          if (e.pointerType === "mouse" && !onElegir && !sinEstaciones) { const r = e.currentTarget.getBoundingClientRect(); setLupa([e.clientX - r.left, e.clientY - r.top]); }
        }}
        onPointerLeave={() => { setCursor(null); setLupa(null); }}
        onClick={(e) => { if (onElegir) { const p = aGeo(e.clientX, e.clientY); if (p) onElegir({ lat: +p.lat.toFixed(3), lon: +p.lon.toFixed(3) }); } else setFicha(null); }}>
        <defs>
          {ESCALA.map((g) => (
            <radialGradient key={g.grado} id={`halo-${g.grado}`}>
              <stop offset="0%" stopColor={g.color} stopOpacity=".55" />
              <stop offset="100%" stopColor={g.color} stopOpacity="0" />
            </radialGradient>
          ))}
        </defs>
        <g ref={grupo} transform={vivo.current.toString()}>
          <g id={idBase}>
            {fondo.map((f) => (
              <path key={f.id} d={f.d} fill={f.colombia ? C.tierra : C.vecino} vectorEffect="non-scaling-stroke"
                stroke={C.frontera} strokeOpacity={f.colombia ? 1 : 0.6} strokeWidth={f.colombia ? 1 : 0.6} strokeLinejoin="round" />
            ))}
            {/* retícula de coordenadas */}
            {meridianos.map((x) => { const a = proy([x, 84]) ?? [0, 0], b = proy([x, -80]) ?? [0, 0];
              return <line key={`m${x}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#ECECE8" strokeOpacity=".05" strokeWidth={1} vectorEffect="non-scaling-stroke" />; })}
            {paralelos.map((y) => { const a = proy([-180, y]) ?? [0, 0], b = proy([180, y]) ?? [0, 0];
              return <line key={`p${y}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#ECECE8" strokeOpacity=".05" strokeWidth={1} vectorEffect="non-scaling-stroke" />; })}
          </g>
          {/* el mundo otra vez a cada lado, para dar la vuelta */}
          {copias.filter((dx) => dx).map((dx) => <use key={dx} href={`#${idBase}`} x={dx} />)}

          {frentes && (
            <g>
              <path d={circulo(frentes.centro, frentes.s)} fill="#E5392B" fillOpacity=".07" stroke="#E5392B" strokeWidth={2.2 / k} />
              <path d={circulo(frentes.centro, frentes.p)} fill="none" stroke="#5AA9DC" strokeWidth={1.5 / k} strokeDasharray={`${7 / k} ${5 / k}`} />
            </g>
          )}

          {!sinEstaciones && est.map((e) => {
            const m = intensidades[e.id];
            if (!m || m < 3) return null;
            const [x, y] = xy(e);
            return <circle key={`h-${e.id}`} cx={x} cy={y} r={(4 + 2.6 * m) / k} fill={`url(#halo-${grado(m).grado})`} />;
          })}
          {!sinEstaciones && est.map((e) => {
            const m = intensidades[e.id];
            const activa = m !== undefined && m >= 1.6;
            const [x, y] = xy(e);
            const s = (activa ? 5.4 + m * 0.4 : 4.8) * (lejos ? 0.6 : 1);
            const cerca = lupa ? Math.hypot(zt.applyX(x) - lupa[0], zt.applyY(y) - lupa[1]) : Infinity;
            const crece = cerca < 120 ? 1 + 0.9 * Math.exp(-((cerca / 38) ** 2)) : 1;
            return (
              <g key={e.id} transform={`translate(${x} ${y}) scale(${crece / k})`} className={onElegir ? "" : "cursor-pointer"} aria-label={`Estación ${e.id}`}
                onClick={(ev) => { if (!onElegir) { ev.stopPropagation(); setFicha(e.id); } }}>
                {enLinea && !enLinea.has(e.id) ? (
                  <path d={tri(s)} fill="none" stroke={C.calma} strokeOpacity={0.45} strokeWidth={1.1} strokeLinejoin="round" />
                ) : (
                  <path d={tri(s)} fill={activa ? colorIntensidad(m) : enLinea ? "#B9BEC6" : C.calma} stroke={ficha === e.id ? "#fff" : C.halo} strokeWidth={ficha === e.id ? 2 : 1.1} strokeLinejoin="round" />
                )}
              </g>
            );
          })}

          {rotularPga && (() => {
            // de mayor a menor PGA; se omite el rótulo que choque con uno ya puesto (en píxeles de pantalla)
            const cand = est.filter((e) => (intensidades[e.id] ?? 0) >= 2 && pgas[e.id] !== undefined).sort((a, b) => pgas[b.id] - pgas[a.id]);
            const puestos: [number, number][] = [];
            const max = (k >= 3 ? 40 : k >= 1.6 ? 12 : 5) * (tam.w < 520 ? 0.5 : 1);
            const out: ReactNode[] = [];
            for (const e of cand) {
              if (out.length >= max) break;
              const [x, y] = xy(e);
              const [sx, sy] = zt.apply([x, y]);
              if (puestos.some(([px, py]) => Math.abs(px - sx) < 38 && Math.abs(py - sy) < 15)) continue;
              puestos.push([sx, sy]);
              const v = pgas[e.id];
              out.push(
                <text key={`g-${e.id}`} transform={`translate(${x} ${y}) scale(${1 / k})`} x={8} y={-7} fontSize={11} fontWeight={500} fontFamily={MONO}
                  fill={C.texto} stroke={C.halo} strokeWidth={3} paintOrder="stroke">{v >= 100 ? v.toFixed(0) : v.toFixed(1)}</text>
              );
            }
            return out;
          })()}

          {copias.flatMap((dx) => sismos.filter((q) => Math.abs(q.lat) <= 85 && Math.abs(q.lon) <= 180).sort((a, b) => (a.id === sismoElegido ? 1 : b.id === sismoElegido ? -1 : b.mag - a.mag)).map((q) => {
            const [x0, y] = xy(q), x = x0 + dx;
            // con el mundo entero a la vista, círculos más pequeños para que no se tapen entre sí
            const r = Math.max(2.5, Math.min(30, 1.6 * Math.pow(1.75, q.mag - 1)) * (lejos ? 0.55 : 1));
            const sel = q.id === sismoElegido;
            return (
              <g key={`${q.id}${dx}`} transform={`translate(${x} ${y}) scale(${1 / k})`} className={onSismo ? "cursor-pointer" : ""}
                onClick={(ev) => { if (onSismo) { ev.stopPropagation(); onSismo(q.id); } }}>
                {q.titulo && <title>{q.titulo}</title>}
                {sel && <circle r={r + 7} fill="none" stroke="#fff" strokeWidth={1.6} />}
                <circle r={Math.max(r, 7)} fill="transparent" />
                <circle r={r} fill={colorProfundidad(q.prof)} fillOpacity={sel ? 0.95 : 0.6} stroke={sel ? "#fff" : "#0B0D10"} strokeWidth={sel ? 1.8 : 0.8} />
              </g>
            );
          }))}

          {puntos.map((p) => {
            const [x, y] = xy(p);
            return <circle key={p.id} cx={x} cy={y} r={4.2 / k} fill={p.alerta ? "#E5392B" : "#5AA9DC"} stroke={C.halo} strokeWidth={1.2 / k} />;
          })}

          {ciudadesDatos.map((c) => {
            const [x, y] = xy(c);
            const sel = c.nombre === ciudadDestacada;
            const sac = ciudadesSacudidas.includes(c.nombre);
            const et = etiquetasCiudad[c.nombre];
            const pos = ETIQUETA[c.nombre] ?? { dx: 9, dy: 4 };
            // de lejos (mundo entero) solo se rotula la ciudad elegida
            const visible = lejos ? sel : encuadre === "eje" || k >= 2.2 || sel || !["Manizales", "Armenia"].includes(c.nombre);
            return (
              <g key={c.nombre} transform={`translate(${x} ${y}) scale(${1 / k})`}>
                <circle r={5} fill={C.halo} stroke={sac ? "#E5392B" : C.texto} strokeWidth={1.6} />
                <circle r={2} fill={sac ? "#E5392B" : C.texto} />
                {visible && (<>
                  <text x={pos.dx} y={pos.dy} textAnchor={pos.fin ? "end" : "start"} fontSize={sel ? 13.5 : 12.5} fontWeight={sel ? 600 : 500}
                    fill={C.texto} stroke={C.halo} strokeWidth={3.5} paintOrder="stroke" fontFamily={FUENTE}>{c.nombre}</text>
                  {et && <text x={pos.dx} y={pos.dy + 14} textAnchor={pos.fin ? "end" : "start"} fontSize={12} fontWeight={500}
                    fill={sac ? "#E5392B" : "#5AA9DC"} stroke={C.halo} strokeWidth={3.5} paintOrder="stroke" fontFamily={MONO}>{et}</text>}
                </>)}
              </g>
            );
          })}

          {usuario && (() => {
            const [x, y] = xy(usuario);
            return (
              <g transform={`translate(${x} ${y}) scale(${1 / k})`}>
                <circle r={14} fill="#5AA9DC" fillOpacity=".14" />
                <circle r={5.5} fill="#5AA9DC" stroke="#fff" strokeWidth={2} />
                <text x={0} y={22} textAnchor="middle" fontSize={12} fontWeight={600} fill="#5AA9DC" stroke={C.halo} strokeWidth={3.5} paintOrder="stroke" fontFamily={FUENTE}>{etiquetaUsuario}</text>
              </g>
            );
          })()}

          {epicentroReal && (() => {
            const [x, y] = xy(epicentroReal);
            return <g transform={`translate(${x} ${y}) scale(${1 / k})`}><Equis relleno={false} /></g>;
          })()}
          {epicentro && (() => {
            const [x, y] = xy(epicentro);
            return (
              <g transform={`translate(${x} ${y}) scale(${1 / k})`}>
                <circle r={16} fill="none" stroke="#E5392B" strokeWidth={1.5} className="animate-anillo" style={{ transformBox: "fill-box", transformOrigin: "center" }} />
                <Equis />
              </g>
            );
          })()}
        </g>

        {/* rótulos de coordenadas en los bordes (fuera del grupo con zoom, para que no escalen) */}
        <g ref={bordes} fontFamily={MONO} fontSize={10.5} fill="#ECECE8" fillOpacity=".38" stroke={C.mar} strokeWidth={3} paintOrder="stroke">
          {copias.flatMap((dx) => meridianos.map((x) => { const q = proy([x, 0]) ?? [0, 0]; const p = zt.apply([q[0] + dx, q[1]]); return p[0] > 30 && p[0] < tam.w - 30 ? <text key={`${x}${dx}`} x={p[0]} y={tam.h - 6} textAnchor="middle">{Math.abs(x) === 180 ? 180 : Math.abs(x)}°{x < 0 && x > -180 ? "O" : x > 0 && x < 180 ? "E" : ""}</text> : null; }))}
          {paralelos.map((y) => { const p = zt.apply(proy([-70, y]) ?? [0, 0]); return p[1] > 20 && p[1] < tam.h - 24 ? <text key={y} x={6} y={p[1] + 3.5} textAnchor="start">{Math.abs(y)}°{y >= 0 ? "N" : "S"}</text> : null; })}
        </g>
      </svg>

      {/* ficha de la estación tocada */}
      {fichaEst && (() => {
        const m = intensidades[fichaEst.id];
        const [x, y] = pantalla(fichaEst);
        const dist = usuario ? distanciaGrados(usuario.lat, usuario.lon, fichaEst.lat, fichaEst.lon) * KM_POR_GRADO : null;
        return (
          <div className="absolute z-30 max-h-[calc(100%-16px)] overflow-y-auto rounded-md border border-borde bg-noche/95 p-3 text-[13px] shadow-lg sm:w-60"
            style={tam.w < 640
              // celular: la ficha va abajo, a todo lo ancho y justo encima de la hoja, para que el botón del sismograma
              // nunca quede tapado ni fuera de la pantalla
              ? { left: 8, right: 8, bottom: margenInferior + 8 }
              : { left: Math.max(8, Math.min(x + 14, tam.w - 250)), top: Math.max(8, Math.min(y - 20, tam.h - margenInferior - 280)) }}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[14px] font-medium">{fichaEst.id}</p>
                <p className="text-hueso/55">{REDES[fichaEst.red] ?? `Red ${fichaEst.red}`}</p>
              </div>
              <button type="button" onClick={() => setFicha(null)} className="text-hueso/50 hover:text-hueso" aria-label="Cerrar ficha">✕</button>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
              <dt className="text-hueso/50">Intensidad</dt>
              <dd className="flex items-center gap-1.5">{m ? <><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colorIntensidad(m) }} />{grado(m).romano} · {grado(m).nombre}</> : "Sin movimiento"}</dd>
              <dt className="text-hueso/50">PGA</dt><dd className="font-mono">{pgas[fichaEst.id] !== undefined ? `${pgas[fichaEst.id].toFixed(1)} gal (${(pgas[fichaEst.id] / 981 * 100).toFixed(1)} % g)` : "–"}</dd>
              <dt className="text-hueso/50">Señal</dt><dd>{tieneDatosVivo(fichaEst.id) ? "Pública en vivo" : "No pública"}</dd>
              <dt className="text-hueso/50">Posición</dt><dd className="font-mono">{fichaEst.lat.toFixed(2)}, {fichaEst.lon.toFixed(2)}</dd>
              {dist !== null && <><dt className="text-hueso/50">De usted</dt><dd className="font-mono">{dist.toFixed(0)} km</dd></>}
            </dl>
            {onSismograma && (
              <button type="button" onClick={() => { onSismograma(fichaEst.id); setFicha(null); }} className="btn-o mt-3 min-h-[34px] w-full py-1.5 text-[13px]">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h4l2-5 3 11 3-14 3 10 2-2h3" /></svg>
                Ver sismograma
              </button>
            )}
          </div>
        );
      })()}

      {/* escala, norte y coordenadas del cursor */}
      <div style={{ bottom: 20 + margenInferior }} className={`pointer-events-none absolute z-10 flex flex-col items-end gap-1 text-[11px] text-hueso/60 ${controles ? "right-14 sm:right-16" : "right-3"}`}>
        {escala && (
          <div className="flex flex-col items-end">
            <span className="font-mono">{escala.km} km</span>
            <span className="h-1.5 border-x border-b border-hueso/60" style={{ width: escala.px }} />
          </div>
        )}
        {cursor && <span className="hidden font-mono sm:block">{Math.abs(cursor.lat).toFixed(3)}° {cursor.lat >= 0 ? "N" : "S"} · {Math.abs(cursor.lon).toFixed(3)}° {cursor.lon < 0 ? "O" : "E"}</span>}
      </div>
      <div style={controles ? { bottom: (mundial ? 172 : 136) + margenInferior } : undefined} className={`pointer-events-none absolute right-3 z-10 flex w-9 flex-col items-center text-hueso/60 ${controles ? "" : "top-3"}`}>
        <svg viewBox="0 0 20 26" className="h-6 w-5"><path d="M10 1 L16 19 L10 15 L4 19Z" fill="currentColor" /></svg>
        <span className="text-[11px] font-semibold">N</span>
      </div>

      {controles && tactil && pista && (
        // abajo y solo unos segundos: arriba tapaba los controles de cada página (pestañas, reloj de la repetición)
        <p className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-noche/90 px-2.5 py-1 text-[12px] text-hueso/70"
          style={{ bottom: margenInferior + 12 }}>
          {onElegir ? "Toque para elegir · arrastre para mover" : "Arrastre para mover · pellizque para acercar"}
        </p>
      )}
      {controles && (
        <div style={{ bottom: 20 + margenInferior }} className="absolute right-3 z-10 flex flex-col overflow-hidden rounded-md border border-borde bg-noche/90">
          <button type="button" onClick={() => z(1.6)} className="flex h-9 w-9 items-center justify-center text-[18px] text-hueso/80 hover:bg-hueso/10" aria-label="Acercar">+</button>
          <button type="button" onClick={() => z(1 / 1.6)} className="flex h-9 w-9 items-center justify-center border-t border-borde text-[18px] text-hueso/80 hover:bg-hueso/10" aria-label="Alejar">−</button>
          <button type="button" onClick={reiniciar} title={mundial ? "Volver a Colombia" : "Ver todo el mapa"} className="flex h-9 w-9 items-center justify-center border-t border-borde text-[12px] font-semibold text-hueso/80 hover:bg-hueso/10" aria-label={mundial ? "Volver a Colombia" : "Ver todo el mapa"}>⤢</button>
          {mundial && (
            <button type="button" onClick={verMundo} title="Ver el mundo entero" className="flex h-9 w-9 items-center justify-center border-t border-borde text-hueso/80 hover:bg-hueso/10" aria-label="Ver el mundo entero">
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.8 3.8 5.8 3.8 9s-1.2 6.2-3.8 9c-2.6-2.8-3.8-5.8-3.8-9S9.4 5.8 12 3Z" /></svg>
            </button>
          )}
        </div>
      )}

      {convenciones && (
        <div style={{ bottom: 20 + margenInferior }} className="absolute left-3 z-10 max-w-[calc(100%-5rem)]">
          {verConv ? <Convenciones onCerrar={() => setVerConv(false)} compactas={convenciones === "compactas"} conFrentes={!!frentes} conUsuario={!!usuario} conSismos={sismos.length > 0 && !sinEstaciones} />
            : <button type="button" onClick={() => setVerConv(true)} className="rounded-md border border-borde bg-noche/90 px-3 py-2 text-[13px] font-medium text-hueso/80 hover:text-hueso">Convenciones</button>}
        </div>
      )}
      {children}
    </div>
  );
}

// epicentro: una X, como en JQuake y GlobalQuake
const EQUIS = "M-8 -8 L8 8 M8 -8 L-8 8";
function Equis({ relleno = true }: { relleno?: boolean }) {
  return (
    <g>
      <path d={EQUIS} stroke="#0B0D10" strokeWidth={7} strokeLinecap="round" />
      <path d={EQUIS} stroke={relleno ? "#E5392B" : "#ECECE8"} strokeWidth={3.6} strokeLinecap="round" strokeDasharray={relleno ? undefined : "3 2.5"} />
    </g>
  );
}

/** Convenciones del mapa: símbolos y escala de intensidad de Mercalli modificada. */
export function Convenciones({ onCerrar, compactas = false, conFrentes = true, conUsuario = true, conSismos = false }: { onCerrar?: () => void; compactas?: boolean; conFrentes?: boolean; conUsuario?: boolean; conSismos?: boolean }) {
  const fila = (simbolo: ReactNode, texto: string) => (
    <li className="flex items-center gap-2.5"><svg viewBox="-10 -10 20 20" className="h-4 w-4 shrink-0">{simbolo}</svg><span>{texto}</span></li>
  );
  return (
    <div className="w-[248px] rounded-md border border-borde bg-noche/95 p-3 text-[12.5px] text-hueso/85 shadow-lg">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-semibold text-hueso">Convenciones</p>
        {onCerrar && <button type="button" onClick={onCerrar} className="text-hueso/50 hover:text-hueso" aria-label="Ocultar convenciones">✕</button>}
      </div>
      <ul className="space-y-1.5">
        {fila(<path d="M0 -6 L5.5 3.7 L-5.5 3.7Z" fill={C.calma} stroke="#0B0D10" />, "Estación sismológica")}
        {fila(<path d="M0 -6 L5.5 3.7 L-5.5 3.7Z" fill={ESCALA[4].color} stroke="#0B0D10" />, "Estación registrando movimiento")}
        {fila(<path d="M0 -6 L5.5 3.7 L-5.5 3.7Z" fill="none" stroke={C.calma} strokeOpacity={0.6} />, "Estación sin señal pública en vivo")}
        {fila(<><circle r="5" fill="#0B0D10" stroke="#ECECE8" strokeWidth="1.6" /><circle r="2" fill="#ECECE8" /></>, "Ciudad")}
        {fila(<g transform="scale(.85)"><Equis /></g>, "Epicentro estimado")}
        {!compactas && fila(<g transform="scale(.85)"><Equis relleno={false} /></g>, "Epicentro de referencia (USGS)")}
        {conUsuario && fila(<circle r="4.5" fill="#5AA9DC" stroke="#fff" strokeWidth="1.6" />, "Su ubicación")}
        {conFrentes && fila(<path d="M-8 0 H8" stroke="#5AA9DC" strokeWidth="2" strokeDasharray="4 3" />, "Onda P (llega primero, suave)")}
        {conFrentes && fila(<path d="M-8 0 H8" stroke="#E5392B" strokeWidth="2.4" />, "Onda S (la que sacude)")}
        {fila(<text x="0" y="4" textAnchor="middle" fontSize="10" fontFamily={MONO} fill="#ECECE8">12</text>, "PGA de la estación, en gal (cm/s²)")}
        {conSismos && fila(<circle r="4.5" fill="#EE9A2E" fillOpacity=".6" stroke="#0B0D10" />, "Sismo M 4,5+ de los últimos 7 días en el mundo (USGS)")}
      </ul>
      {!compactas && (<>
        <p className="mb-1.5 mt-3 font-semibold text-hueso">Intensidad (Mercalli modificada)</p>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
          {ESCALA.slice(1).map((g) => (
            <li key={g.grado} className="flex items-center gap-2" title={g.efecto}>
              <span className="w-7 rounded-sm py-px text-center font-mono text-[11px] font-semibold text-[#0B0D10]" style={{ background: g.color }}>{g.romano}</span>
              <span className="truncate">{g.nombre}</span>
            </li>
          ))}
        </ul>
      </>)}
    </div>
  );
}

/** Escala horizontal compacta (encabezados y franjas). */
export function LeyendaIntensidad({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span className="text-[11.5px] text-hueso/55">Intensidad</span>
      <div className="flex overflow-hidden rounded-sm">
        {ESCALA.map((g) => (
          <span key={g.grado} title={`${g.romano} · ${g.nombre}`} className="flex h-[18px] w-[24px] items-center justify-center font-mono text-[10px] font-semibold text-[#0B0D10]"
            style={{ background: g.color }}>{g.romano.replace("+", "")}</span>
        ))}
      </div>
    </div>
  );
}
