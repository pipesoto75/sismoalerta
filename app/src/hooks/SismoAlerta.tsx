import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { leerMensaje } from "../lib/mensajes";
import { agregarVersion, alertaPrincipal, sinSimulacros, estadoInicial, limpiar, segundosParaS, type EstadoAlertas } from "../lib/alerta";
import { Reloj } from "../lib/reloj";
import { mensajesSimulados, reproducir, type VersionGrabada } from "../lib/simulacion";
import { activarNotificaciones, guardarPuntoParaAvisos } from "../lib/notificaciones";
import ciudadesAvisos from "../data/ciudades.json";
import { activarAudio, audioActivo, intentarAudioSinToque, detenerSirenaMp3, hablar, mantenerPantalla, sirenaMp3, vibrar } from "../lib/sonido";
import { CIUDADES, type Alerta, type Lugar, type MensajeSismo } from "../lib/tipos";
import { dentroDeColombia, paraPanel, redondear, type Posicion } from "../lib/ubicacion";
import type { Escenario } from "../lib/escenario";
import diezago from "../data/diezago.json";
import { cargarRepeticion, repeticionCargada } from "../lib/repeticion";

export const URL_WS: string = import.meta.env.VITE_WS_URL || "wss://djzasw11r9.execute-api.us-east-2.amazonaws.com/demo";
export const URL_API: string = import.meta.env.VITE_API_URL || "";

export type Conexion = "conectando" | "conectado" | "sin-latidos" | "desconectado";
export type EstadoUbicacion = "sin-pedir" | "buscando" | "lista" | "denegada" | "fuera" | "no-disponible";

export interface Preferencias {
  ciudad: Lugar;
  sonido: boolean;
  vibracion: boolean;
  voz: boolean;
  /** Mostrar un punto aproximado (≈ 5 km) en el panel de la charla cuando el navegador permite la ubicación. */
  compartir: boolean;
}

/** Sismo en curso que se dibuja en el mapa (un simulacro del panel, una simulación local o el 10 de agosto). */
export interface EscenarioActivo extends Escenario {
  id: string;
  origen: number;           // hora del servidor
  fuente: "panel" | "local";
  /** Repetición del 10 de agosto con los registros reales (el monitor muestra la hora de esa mañana). */
  repeticion?: "10ago";
}

const PREF_DEF: Preferencias = { ciudad: "Pereira", sonido: true, vibracion: true, voz: true, compartir: true };

function guardarLocal(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ }
}
function leerPrefs(): Preferencias {
  try {
    const p = JSON.parse(localStorage.getItem("sismoalerta.prefs") ?? "{}");
    return {
      ciudad: CIUDADES.includes(p.ciudad) || p.ciudad === "Mi ubicación" ? p.ciudad : PREF_DEF.ciudad,
      sonido: typeof p.sonido === "boolean" ? p.sonido : PREF_DEF.sonido,
      vibracion: typeof p.vibracion === "boolean" ? p.vibracion : PREF_DEF.vibracion,
      voz: typeof p.voz === "boolean" ? p.voz : PREF_DEF.voz,
      compartir: typeof p.compartir === "boolean" ? p.compartir : PREF_DEF.compartir,
    };
  } catch {
    return PREF_DEF;
  }
}
function leerUbicacion(): Posicion | null {
  try {
    const u = JSON.parse(localStorage.getItem("sismoalerta.ubicacion") ?? "null");
    return u && typeof u.lat === "number" && typeof u.lon === "number" && dentroDeColombia(u) ? u : null;
  } catch {
    return null;
  }
}
function dispositivo() {
  const ua = navigator.userAgent;
  const tipo = /iPad|Tablet/i.test(ua) ? "tableta" : /Mobi|Android|iPhone/i.test(ua) ? "movil" : "escritorio";
  const nav = /SamsungBrowser/.test(ua) ? "Samsung" : /Edg\//.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /CriOS|Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Otro";
  return { dispositivo: tipo, navegador: nav };
}

interface Estado { e: EstadoAlertas; registro: Record<string, Alerta> }
type Accion = { tipo: "version"; m: MensajeSismo; ahora: number; usuario: Posicion | null } | { tipo: "limpiar"; ahora: number } | { tipo: "reiniciar" };
function reducir(s: Estado, a: Accion): Estado {
  if (a.tipo === "reiniciar") {
    const e = sinSimulacros(s.e);
    return e === s.e ? s : { ...s, e };
  }
  if (a.tipo === "limpiar") {
    const e = limpiar(s.e, a.ahora);
    return e === s.e ? s : { ...s, e };
  }
  const e = agregarVersion(s.e, a.m, a.ahora, a.usuario);
  if (e === s.e) return s;
  const al = e.alertas[a.m.id];
  return { e, registro: al ? { ...s.registro, [al.id]: al } : s.registro };
}

interface Valor {
  conexion: Conexion;
  estaciones: number | null;
  /** El detector está leyendo estaciones públicas en tiempo real. */
  modo: "vivo" | "demo";
  latenciaDatos: number | null;
  /** Retraso por tramos (mediana): antes de AWS y dentro de AWS. */
  latenciaTramos: { fuente: number | null; nube: number | null };
  /** Intensidad en vivo por estación: grado (1–10), PGA (cm/s²) y hora local del dato. */
  intensidades: Record<string, { mmi: number; pga: number; t: number }>;
  desfaseReloj: number;
  sincronizado: boolean;
  ahora: number;
  alerta: Alerta | null;
  registro: Alerta[];
  escenario: EscenarioActivo | null;
  prefs: Preferencias;
  cambiarPrefs: (p: Partial<Preferencias>) => void;
  alertasActivas: boolean;
  pantallaEncendida: boolean;
  activarAlertas: () => Promise<void>;
  desactivarAlertas: () => void;
  sonidoListo: boolean;
  /** Simulación solo en este teléfono. Devuelve false (y no hace nada) si hay un simulacro del panel en curso. */
  simular: (e?: Escenario & { versiones: VersionGrabada[] }, enSegundos?: number) => boolean;
  repetir: (antes?: number) => boolean;
  /** Detiene la simulación local. Un simulacro del panel solo lo detiene el panel (tiene prioridad). */
  detenerSimulacion: () => void;
  simulando: boolean;
  /** Hay un simulacro o una repetición enviados desde el panel en curso: las simulaciones locales esperan. */
  simulacroPanel: boolean;
  reconectar: () => void;
  segundosS: (a: Alerta, c?: Lugar) => number | null;
  minimizada: string | null;
  minimizar: (id: string | null) => void;
  silenciar: () => void;
  ubicacion: Posicion | null;
  estadoUbicacion: EstadoUbicacion;
  pedirUbicacion: () => void;
  olvidarUbicacion: () => void;
}

const Ctx = createContext<Valor | null>(null);
const EV10 = diezago.evento;

export function SismoAlertaProvider({ children }: { children: ReactNode }) {
  const reloj = useRef(new Reloj());
  const [conexion, setConexion] = useState<Conexion>("conectando");
  const [estaciones, setEstaciones] = useState<number | null>(null);
  const [modo, setModo] = useState<"vivo" | "demo">("demo");
  const [latenciaDatos, setLatenciaDatos] = useState<number | null>(null);
  const [latenciaTramos, setLatenciaTramos] = useState<{ fuente: number | null; nube: number | null }>({ fuente: null, nube: null });
  const [intensidades, setIntensidades] = useState<Valor["intensidades"]>({});
  const [s, despachar] = useReducer(reducir, { e: estadoInicial, registro: {} });
  const [ahora, setAhora] = useState(() => Date.now() / 1000);
  const [prefs, setPrefs] = useState<Preferencias>(leerPrefs);
  // «Activar alertas» se recuerda: al volver, el sonido se arma solo con el primer toque en cualquier parte
  // (los navegadores no dejan sonar audio hasta que la persona toca la página).
  const [alertasActivas, setAlertasActivas] = useState(() => { try { return localStorage.getItem("sismoalerta.activas") === "1"; } catch { return false; } });
  const [pantallaEncendida, setPantalla] = useState(false);
  /** El audio de esta visita ya está desbloqueado (hace falta un toque por visita). */
  const [sonidoListo, setSonidoListo] = useState(false);
  const [simulando, setSimulando] = useState(false);
  const [escenario, setEscenario] = useState<EscenarioActivo | null>(null);
  const [minimizada, minimizar] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [intentoReporte, setIntentoReporte] = useState(0);
  const [ubicacion, setUbicacion] = useState<Posicion | null>(leerUbicacion);
  // punto para la distancia en los avisos de sismos del SGC (se queda en el teléfono; lo lee el service worker)
  useEffect(() => {
    const c = (ciudadesAvisos as { nombre: string; lat: number; lon: number }[]).find((x) => x.nombre === prefs.ciudad) ?? ciudadesAvisos[0];
    void guardarPuntoParaAvisos(ubicacion ? { lat: ubicacion.lat, lon: ubicacion.lon, nombre: "usted" } : { lat: c.lat, lon: c.lon, nombre: c.nombre });
  }, [ubicacion, prefs.ciudad]);
  const [estadoUbicacion, setEstadoUbicacion] = useState<EstadoUbicacion>(() => (leerUbicacion() ? "lista" : "sin-pedir"));
  const ubicacionRef = useRef(ubicacion);
  ubicacionRef.current = ubicacion;
  const wsRef = useRef<WebSocket | null>(null);
  const ultimoLatido = useRef(0);
  const cancelarSim = useRef<(() => void) | null>(null);
  /** El escenario en curso vino del panel (se consulta dentro de callbacks sin volver a crearlos). */
  const delPanel = useRef(false);
  /** Cuántas veces el panel ha abortado: una repetición que terminaba de cargar después de abortar no arranca. */
  const abortes = useRef(0);

  const recibir = useCallback((m: MensajeSismo) =>
    despachar({ tipo: "version", m, ahora: reloj.current.ahora(), usuario: ubicacionRef.current }), []);

  /** Programa un sismo (simulacro del panel o simulación local): mismo camino que una alerta real. */
  const programar = useCallback((esc: EscenarioActivo, versiones: VersionGrabada[]) => {
    cancelarSim.current?.();
    // evento nuevo: se borra todo lo del anterior (alertas simuladas, intensidades, sirena, pantalla minimizada)
    despachar({ tipo: "reiniciar" });
    setIntensidades({});
    detenerSirenaMp3();
    const msgs = mensajesSimulados(versiones, esc.origen, esc.id);
    setEscenario(esc);
    delPanel.current = esc.fuente === "panel";
    setSimulando(true);
    minimizar(null);
    const cancelar = reproducir(msgs, () => reloj.current.ahora(), recibir);
    // la repetición del 10 de agosto dura lo que duran los registros reales (la sacudida sigue fuerte después del
    // minuto y medio); un sismo simulado termina 60 s después de su última estimación
    const rep = esc.repeticion ? repeticionCargada() : null;
    const finS = rep ? rep.t0 + rep.mmi[0].length * rep.dt : Math.max(...versiones.map((v) => v.t)) + 60;
    const fin = setTimeout(() => { delPanel.current = false; setSimulando(false); setEscenario(null); despachar({ tipo: "reiniciar" }); setIntensidades({}); }, Math.max(1000, (esc.origen + finS - reloj.current.ahora()) * 1000));
    cancelarSim.current = () => { cancelar(); clearTimeout(fin); };
  }, [recibir]);

  /** Borra cualquier simulación en curso (del panel o local): ondas, alertas simuladas, intensidades y sirena. */
  const terminar = useCallback(() => {
    cancelarSim.current?.();
    cancelarSim.current = null;
    delPanel.current = false;
    setSimulando(false);
    setEscenario(null);
    detenerSirenaMp3();
    despachar({ tipo: "reiniciar" });
    setIntensidades({});
    minimizar(null);
  }, []);

  // WebSocket con reconexión automática (espera creciente hasta 15 s)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let cerrado = false;
    let espera = 1000;
    let timer: ReturnType<typeof setTimeout>;
    const abrir = () => {
      if (cerrado) return;
      setConexion("conectando");
      try { ws = new WebSocket(URL_WS); } catch { timer = setTimeout(abrir, espera * (0.5 + Math.random())); return; }
      wsRef.current = ws;
      ws.onopen = () => { espera = 1000; setConexion("conectado"); setIntentoReporte((n) => n + 1); };
      ws.onmessage = (ev) => {
        const m = leerMensaje(typeof ev.data === "string" ? ev.data : "");
        if (!m) return;
        if (m.tipo === "latido") {
          reloj.current.registrar(m.hora_servidor);
          ultimoLatido.current = Date.now();
          setEstaciones(m.estaciones_activas);
          if (m.modo) setModo(m.modo);
          setLatenciaDatos(m.latencia_datos_mediana_s);
          setLatenciaTramos((v) => (v.fuente === (m.latencia_fuente_mediana_s ?? null) && v.nube === (m.latencia_nube_mediana_s ?? null) ? v
            : { fuente: m.latencia_fuente_mediana_s ?? null, nube: m.latencia_nube_mediana_s ?? null }));
          setConexion("conectado");
        } else if (m.tipo === "estaciones") {
          const t = Date.now() / 1000;
          setIntensidades(Object.fromEntries(Object.entries(m.e).map(([k, v]) => [k, { ...v, t }])));
        } else if (m.tipo === "abortar") {
          abortes.current++;
          terminar();
        } else if (m.tipo === "simulacro" && m.repeticion) {
          const id = m.id, origen = m.origen, n = abortes.current;
          cargarRepeticion().then(() => n === abortes.current && programar({ id, origen, lat: EV10.lat, lon: EV10.lon, prof: EV10.prof_km, mag: EV10.magnitud,
            nombre: "10 de agosto de 2026", fuente: "panel", repeticion: "10ago" }, diezago.versiones as VersionGrabada[])).catch(() => { /* sin datos */ });
        } else if (m.tipo === "simulacro") {
          programar({ id: m.id, origen: m.origen, lat: m.lat, lon: m.lon, prof: m.prof, mag: m.mag, nombre: m.nombre, fuente: "panel" }, m.versiones);
        } else recibir(m);
      };
      ws.onclose = () => {
        if (cerrado) return;
        setConexion("desconectado");
        // espera al azar (± 50 %): si se cae la conexión de todo el auditorio, no vuelven todos en el mismo segundo y no
        // se satura el límite de ejecuciones simultáneas de Lambda de la cuenta
        timer = setTimeout(abrir, espera * (0.5 + Math.random()));
        espera = Math.min(espera * 2, 15000);
      };
      ws.onerror = () => ws?.close();
    };
    abrir();
    const vigilante = setInterval(() => {
      if (ws?.readyState === WebSocket.OPEN && ultimoLatido.current && Date.now() - ultimoLatido.current > 20000) {
        setConexion("sin-latidos");
        ws.close();
      }
    }, 5000);
    const alVolver = () => {
      if (document.visibilityState === "visible" && ws && ws.readyState > WebSocket.OPEN) { clearTimeout(timer); espera = 1000; abrir(); }
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => { cerrado = true; clearTimeout(timer); clearInterval(vigilante); document.removeEventListener("visibilitychange", alVolver); ws?.close(); };
  }, [recibir, programar, terminar, intento]);

  const alerta = alertaPrincipal(s.e);
  const enMovimiento = (!!alerta && alerta.fase !== "cancelada") || !!escenario;

  // Reloj de la interfaz: 10 veces por segundo durante un sismo, una vez por segundo en calma
  useEffect(() => {
    const id = setInterval(() => {
      const t = reloj.current.ahora();
      setAhora(t);
      despachar({ tipo: "limpiar", ahora: t });
    }, enMovimiento ? 100 : 1000);
    return () => clearInterval(id);
  }, [enMovimiento]);

  // Sirena (MP3), vibración y voz
  const anunciado = useRef<Record<string, { fase: string; llego: boolean; ultimoSeg: number; sono: boolean }>>({});
  useEffect(() => {
    if (!alerta) return;
    const reg = (anunciado.current[alerta.id] ??= { fase: "", llego: false, ultimoSeg: Infinity, sono: false });
    const seg = segundosParaS(alerta, prefs.ciudad, ahora);
    if (reg.fase !== alerta.fase) {
      const primera = reg.fase === "";
      reg.fase = alerta.fase;
      if (alerta.fase === "cancelada") {
        detenerSirenaMp3();
        if (!primera && prefs.voz) hablar("Alerta cancelada. No era un sismo fuerte.");
        return;
      }
      if (primera) {
        if (prefs.sonido && audioActivo()) { sirenaMp3(); reg.sono = true; }
        if (prefs.vibracion) vibrar([500, 150, 500, 150, 900]);
      }
    }
    if (alerta.fase === "cancelada" || seg === null) return;
    const entero = Math.ceil(seg);
    if (seg > 0 && entero < reg.ultimoSeg && entero <= 5) {
      reg.ultimoSeg = entero;
      if (prefs.vibracion) vibrar(140);
    }
    if (seg <= 0 && !reg.llego && seg > -5) {
      reg.llego = true;
      if (prefs.vibracion) vibrar([1000, 200, 1000]);
    }
  }, [alerta, ahora, prefs]);

  useEffect(() => {
    if (alerta && minimizada && minimizada !== alerta.id) minimizar(null);
  }, [alerta, minimizada]);
  useEffect(() => { if (!alerta) detenerSirenaMp3(); }, [alerta]);
  // la alerta llegó con el audio bloqueado: en cuanto la persona toca la pantalla, suena la sirena
  useEffect(() => {
    if (!sonidoListo || !alerta || alerta.fase === "cancelada" || !prefs.sonido) return;
    const reg = anunciado.current[alerta.id];
    if (reg && !reg.sono) { reg.sono = true; sirenaMp3(); }
  }, [sonidoListo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ubicación: se pide sola al abrir la página; el navegador muestra su propio permiso
  const pedirUbicacion = useCallback(() => {
    if (!("geolocation" in navigator)) { setEstadoUbicacion("no-disponible"); return; }
    setEstadoUbicacion("buscando");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = redondear({ lat: p.coords.latitude, lon: p.coords.longitude }, 3);
        if (!dentroDeColombia(pos)) { setEstadoUbicacion("fuera"); return; }
        setUbicacion(pos);
        setEstadoUbicacion("lista");
        guardarLocal("sismoalerta.ubicacion", pos);
        setPrefs((v) => { const n = { ...v, ciudad: "Mi ubicación" as Lugar }; guardarLocal("sismoalerta.prefs", n); return n; });
      },
      (err) => setEstadoUbicacion(err.code === err.PERMISSION_DENIED ? "denegada" : "no-disponible"),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 },
    );
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      if (leerUbicacion()) { pedirUbicacion(); return; }      // refresca en silencio
      const perm = (navigator as Navigator & { permissions?: Permissions }).permissions;
      if (!perm?.query) { pedirUbicacion(); return; }
      perm.query({ name: "geolocation" as PermissionName }).then((r) => { if (r.state !== "denied") pedirUbicacion(); else setEstadoUbicacion("denegada"); })
        .catch(() => pedirUbicacion());
    }, 1200);
    return () => clearTimeout(t);
  }, [pedirUbicacion]);
  const olvidarUbicacion = useCallback(() => {
    setUbicacion(null);
    setEstadoUbicacion("sin-pedir");
    try { localStorage.removeItem("sismoalerta.ubicacion"); } catch { /* modo privado */ }
    setPrefs((v) => { const n = { ...v, ciudad: v.ciudad === "Mi ubicación" ? ("Pereira" as Lugar) : v.ciudad }; guardarLocal("sismoalerta.prefs", n); return n; });
  }, []);

  // Reporte al panel de la charla (al conectar, al cambiar algo, con cada alerta y cada 60 s; mantiene viva la conexión)
  const ultimoReporte = useRef(0);
  const reportar = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const a = alertaPrincipal(s.e);
    const ahoraS = reloj.current.ahora();
    const pos = prefs.compartir && ubicacion ? paraPanel(ubicacion) : null;
    const seg = a ? segundosParaS(a, prefs.ciudad, ahoraS) : null;
    try {
      ws.send(JSON.stringify({
        action: "reporte", ...dispositivo(), ciudad: prefs.ciudad, sonido: alertasActivas && prefs.sonido, ...(pos ?? {}),
        ...(a ? { alerta: { id: a.id, version: a.version, fase: a.fase, retraso_s: +a.retrasoS.toFixed(2), segundos: seg === null ? undefined : +seg.toFixed(1), prueba: a.prueba } } : {}),
      }));
      ultimoReporte.current = Date.now();
    } catch { /* siguiente reporte */ }
  }, [s.e, prefs, ubicacion, alertasActivas]);
  const reportarRef = useRef(reportar);
  reportarRef.current = reportar;
  const versionPrincipal = alerta ? `${alerta.id}:${alerta.version}` : "";
  useEffect(() => {
    const t = setTimeout(() => reportarRef.current(), Math.max(0, 1000 - (Date.now() - ultimoReporte.current)));
    return () => clearTimeout(t);
  }, [versionPrincipal, prefs, ubicacion, alertasActivas, intentoReporte]);
  useEffect(() => {
    const id = setInterval(() => reportarRef.current(), 60000);
    return () => clearInterval(id);
  }, []);

  const cambiarPrefs = useCallback((p: Partial<Preferencias>) => {
    setPrefs((v) => { const n = { ...v, ...p }; guardarLocal("sismoalerta.prefs", n); return n; });
  }, []);

  const activarAlertas = useCallback(async () => {
    const ok = await activarAudio();
    setAlertasActivas(ok);
    setSonidoListo(ok);
    try { localStorage.setItem("sismoalerta.activas", ok ? "1" : "0"); } catch { /* modo privado */ }
    setPantalla(await mantenerPantalla());
    if (prefs.vibracion) vibrar(60);
    // en el mismo toque se piden las notificaciones (para avisar con la app cerrada), solo si nunca se preguntó
    if (typeof Notification !== "undefined" && Notification.permission === "default") void activarNotificaciones().catch(() => {});
    if (!ubicacionRef.current) pedirUbicacion();
  }, [prefs.vibracion, pedirUbicacion]);

  // si ya las había activado antes: se intenta dejar el sonido listo sin tocar nada; si el navegador no lo permite,
  // el primer toque (o tecla) en cualquier parte lo arma en silencio, sin pedirle nada a la persona
  useEffect(() => {
    if (!alertasActivas) return;
    void intentarAudioSinToque().then((ok) => { if (ok) setSonidoListo(true); });
    const armar = async () => {
      quitar();
      setSonidoListo(await activarAudio(false));
      setPantalla(await mantenerPantalla());
    };
    const quitar = () => ["pointerdown", "keydown", "touchend"].forEach((e) => window.removeEventListener(e, armar, true));
    ["pointerdown", "keydown", "touchend"].forEach((e) => window.addEventListener(e, armar, { capture: true, passive: true }));
    return quitar;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const desactivarAlertas = useCallback(() => {
    setAlertasActivas(false);
    try { localStorage.setItem("sismoalerta.activas", "0"); } catch { /* modo privado */ }
  }, []);

  const detenerSimulacion = useCallback(() => {
    if (delPanel.current) { detenerSirenaMp3(); return; }   // el simulacro del panel sigue: solo se calla la sirena
    terminar();
  }, [terminar]);

  /** Simulación SOLO en este teléfono: un escenario del simulador o, por defecto, el 10 de agosto. */
  const simular = useCallback((e?: Escenario & { versiones: VersionGrabada[] }, enSegundos?: number) => {
    if (delPanel.current) return false;          // el simulacro del panel tiene prioridad
    const vs = e?.versiones ?? (diezago.versiones as VersionGrabada[]);
    if (!vs.length) return false;
    // por defecto el sismo "ocurre" para que la primera alerta salga 1 s después del toque; con `enSegundos`, el
    // origen queda en ese futuro (el simulador anima las ondas desde ese instante y la alerta sale cuando toca)
    const origen = enSegundos !== undefined ? reloj.current.ahora() + enSegundos : reloj.current.ahora() - vs[0].t + 1;
    const base = e ?? { lat: EV10.lat, lon: EV10.lon, prof: EV10.prof_km, mag: EV10.magnitud, nombre: "10 de agosto de 2026" };
    programar({ ...base, id: `prueba-${Math.round(origen)}`, origen, fuente: "local" }, vs);
    return true;
  }, [programar]);

  /** Repite el 10 de agosto SOLO en este teléfono, empezando `antes` segundos antes de las 07:34. */
  const repetir = useCallback((antes = 30) => {
    if (delPanel.current) return false;
    cargarRepeticion().then(() => {
      if (delPanel.current) return;          // llegó un simulacro del panel mientras cargaban los datos
      const origen = reloj.current.ahora() + antes;
      programar({ id: `repeticion-local-${Math.round(origen)}`, origen, lat: EV10.lat, lon: EV10.lon, prof: EV10.prof_km, mag: EV10.magnitud,
        nombre: "10 de agosto de 2026", fuente: "local", repeticion: "10ago" }, diezago.versiones as VersionGrabada[]);
    }).catch(() => { /* sin datos */ });
    return true;
  }, [programar]);

  const silenciar = useCallback(() => detenerSirenaMp3(), []);

  const valor: Valor = useMemo(() => ({
    conexion, estaciones, modo, latenciaDatos, latenciaTramos, intensidades, ahora, alerta, escenario, prefs, cambiarPrefs, alertasActivas, pantallaEncendida,
    activarAlertas, desactivarAlertas, sonidoListo, simular, repetir, detenerSimulacion, simulando, minimizada, minimizar, silenciar,
    simulacroPanel: escenario?.fuente === "panel",
    desfaseReloj: reloj.current.desfase,
    sincronizado: reloj.current.sincronizado,
    registro: Object.values(s.registro).sort((a, b) => b.recibidaEn - a.recibidaEn),
    reconectar: () => setIntento((i) => i + 1),
    segundosS: (a: Alerta, c?: Lugar) => segundosParaS(a, c ?? prefs.ciudad, ahora),
    ubicacion, estadoUbicacion, pedirUbicacion, olvidarUbicacion,
  }), [conexion, estaciones, modo, latenciaDatos, latenciaTramos, intensidades, ahora, alerta, escenario, prefs, cambiarPrefs, alertasActivas, pantallaEncendida,
    activarAlertas, desactivarAlertas, sonidoListo, simular, repetir, detenerSimulacion, simulando, minimizada, silenciar, s.registro, ubicacion, estadoUbicacion, pedirUbicacion, olvidarUbicacion]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSismo() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSismo fuera de SismoAlertaProvider");
  return v;
}
