import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { leerMensaje } from "../lib/mensajes";
import { agregarVersion, alertaPrincipal, estadoInicial, limpiar, segundosParaS, type EstadoAlertas } from "../lib/alerta";
import { Reloj } from "../lib/reloj";
import { mensajesSimulados, reproducir, type VersionGrabada } from "../lib/simulacion";
import { activarAudio, audioActivo, hablar, mantenerPantalla, pitido, sirena, tonoFinal, vibrar } from "../lib/sonido";
import { CIUDADES, type Alerta, type Lugar, type MensajeSismo } from "../lib/tipos";
import { dentroDeColombia, redondear, type Posicion } from "../lib/ubicacion";
import diezago from "../data/diezago.json";

export const URL_WS: string = import.meta.env.VITE_WS_URL || "wss://djzasw11r9.execute-api.us-east-2.amazonaws.com/demo";
export const URL_API: string = import.meta.env.VITE_API_URL || "";

export type Conexion = "conectando" | "conectado" | "sin-latidos" | "desconectado";

export interface Preferencias {
  ciudad: Lugar;
  sonido: boolean;
  vibracion: boolean;
  voz: boolean;
  /** Mostrar un punto aproximado (±1 km) en el panel de la charla. Desactivado por defecto. */
  compartir: boolean;
}

const PREF_DEF: Preferencias = { ciudad: "Pereira", sonido: true, vibracion: true, voz: true, compartir: false };

function leerPrefs(): Preferencias {
  try {
    const p = JSON.parse(localStorage.getItem("sismoalerta.prefs") ?? "{}");
    return {
      ciudad: CIUDADES.includes(p.ciudad) || p.ciudad === "Mi ubicación" ? p.ciudad : PREF_DEF.ciudad,
      compartir: p.compartir === true,
      sonido: typeof p.sonido === "boolean" ? p.sonido : PREF_DEF.sonido,
      vibracion: typeof p.vibracion === "boolean" ? p.vibracion : PREF_DEF.vibracion,
      voz: typeof p.voz === "boolean" ? p.voz : PREF_DEF.voz,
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

export type EstadoUbicacion = "sin-pedir" | "buscando" | "lista" | "denegada" | "fuera" | "no-disponible";

interface Estado {
  e: EstadoAlertas;
  registro: Record<string, Alerta>;      // todas las alertas de esta sesión (para el historial)
}
type Accion = { tipo: "version"; m: MensajeSismo; ahora: number; usuario: Posicion | null } | { tipo: "limpiar"; ahora: number };

function reducir(s: Estado, a: Accion): Estado {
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
  latenciaDatos: number | null;
  desfaseReloj: number;
  sincronizado: boolean;
  ahora: number;
  alerta: Alerta | null;
  registro: Alerta[];
  prefs: Preferencias;
  cambiarPrefs: (p: Partial<Preferencias>) => void;
  alertasActivas: boolean;
  pantallaEncendida: boolean;
  activarAlertas: () => Promise<void>;
  simular: () => void;
  detenerSimulacion: () => void;
  simulando: boolean;
  reconectar: () => void;
  segundosS: (a: Alerta, c?: Lugar) => number | null;
  ubicacion: Posicion | null;
  estadoUbicacion: EstadoUbicacion;
  pedirUbicacion: () => void;
  olvidarUbicacion: () => void;
  activacionAbierta: boolean;
  abrirActivacion: () => void;
  cerrarActivacion: () => void;
  minimizada: string | null;
  minimizar: (id: string | null) => void;
}

const Ctx = createContext<Valor | null>(null);

export function SismoAlertaProvider({ children }: { children: ReactNode }) {
  const reloj = useRef(new Reloj());
  const [conexion, setConexion] = useState<Conexion>("conectando");
  const [estaciones, setEstaciones] = useState<number | null>(null);
  const [latenciaDatos, setLatenciaDatos] = useState<number | null>(null);
  const [s, despachar] = useReducer(reducir, { e: estadoInicial, registro: {} });
  const [ahora, setAhora] = useState(() => Date.now() / 1000);
  const [prefs, setPrefs] = useState<Preferencias>(leerPrefs);
  const [alertasActivas, setAlertasActivas] = useState(false);
  const [pantallaEncendida, setPantalla] = useState(false);
  const [simulando, setSimulando] = useState(false);
  const [minimizada, minimizar] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [activacionAbierta, setActivacion] = useState(false);
  const [intentoReporte, setIntentoReporte] = useState(0);
  const ultimoLatido = useRef(0);
  const cancelarSim = useRef<(() => void) | null>(null);

  const [ubicacion, setUbicacion] = useState<Posicion | null>(leerUbicacion);
  const [estadoUbicacion, setEstadoUbicacion] = useState<EstadoUbicacion>(() => (leerUbicacion() ? "lista" : "sin-pedir"));
  const ubicacionRef = useRef(ubicacion);
  ubicacionRef.current = ubicacion;
  const wsRef = useRef<WebSocket | null>(null);
  const recibir = useCallback((m: MensajeSismo) => despachar({ tipo: "version", m, ahora: reloj.current.ahora(), usuario: ubicacionRef.current }), []);

  // Conexión WebSocket con reconexión automática (espera creciente hasta 15 s)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let cerrado = false;
    let espera = 1000;
    let timer: ReturnType<typeof setTimeout>;
    const abrir = () => {
      if (cerrado) return;
      setConexion("conectando");
      try {
        ws = new WebSocket(URL_WS);
      } catch {
        timer = setTimeout(abrir, espera);
        return;
      }
      wsRef.current = ws;
      ws.onopen = () => {
        espera = 1000;
        setConexion("conectado");
        setIntentoReporte((n) => n + 1);
      };
      ws.onmessage = (ev) => {
        const m = leerMensaje(typeof ev.data === "string" ? ev.data : "");
        if (!m) return;
        if (m.tipo === "latido") {
          reloj.current.registrar(m.hora_servidor);
          ultimoLatido.current = Date.now();
          setEstaciones(m.estaciones_activas);
          setLatenciaDatos(m.latencia_datos_mediana_s);
          setConexion("conectado");
        } else recibir(m);
      };
      ws.onclose = () => {
        if (cerrado) return;
        setConexion("desconectado");
        timer = setTimeout(abrir, espera);
        espera = Math.min(espera * 2, 15000);
      };
      ws.onerror = () => ws?.close();
    };
    abrir();
    // Vigilante: si pasan 20 s sin latidos con la conexión abierta, se marca y se reconecta
    const vigilante = setInterval(() => {
      if (ws?.readyState === WebSocket.OPEN && ultimoLatido.current && Date.now() - ultimoLatido.current > 20000) {
        setConexion("sin-latidos");
        ws.close();
      }
    }, 5000);
    const alVolver = () => {
      if (document.visibilityState === "visible" && ws && ws.readyState > WebSocket.OPEN) {
        clearTimeout(timer);
        espera = 1000;
        abrir();
      }
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      cerrado = true;
      clearTimeout(timer);
      clearInterval(vigilante);
      document.removeEventListener("visibilitychange", alVolver);
      ws?.close();
    };
  }, [recibir, intento]);

  const alerta = alertaPrincipal(s.e);
  const enAlerta = !!alerta && alerta.fase !== "cancelada";

  // Reloj de la interfaz: 10 veces por segundo durante una alerta, una vez por segundo en calma
  useEffect(() => {
    const id = setInterval(() => {
      const t = reloj.current.ahora();
      setAhora(t);
      despachar({ tipo: "limpiar", ahora: t });
    }, enAlerta ? 100 : 1000);
    return () => clearInterval(id);
  }, [enAlerta]);

  // Sonido, vibración y voz
  const anunciado = useRef<Record<string, { fase: string; ultimoSeg: number; llego: boolean }>>({});
  useEffect(() => {
    if (!alerta) return;
    const reg = (anunciado.current[alerta.id] ??= { fase: "", ultimoSeg: Infinity, llego: false });
    const seg = segundosParaS(alerta, prefs.ciudad, ahora);
    if (reg.fase !== alerta.fase) {
      const primera = reg.fase === "";
      reg.fase = alerta.fase;
      if (alerta.fase === "cancelada") {
        if (!primera && prefs.voz) hablar("Alerta cancelada. No era un sismo fuerte.");
        return;
      }
      if (primera || alerta.fase === "confirmada") {
        if (prefs.sonido && audioActivo()) sirena(primera ? 3 : 1.5);
        if (prefs.vibracion) vibrar([400, 150, 400, 150, 800]);
        if (primera && prefs.voz) {
          const n = seg !== null && seg > 1 ? `. Onda S en ${prefs.ciudad} en ${Math.floor(seg)} segundos` : "";
          setTimeout(() => hablar(`Alerta sísmica${n}. Agáchese, cúbrase y sujétese.`), prefs.sonido ? 3000 : 0);
        }
      }
    }
    if (alerta.fase === "cancelada" || seg === null) return;
    const entero = Math.ceil(seg);
    if (seg > 0 && entero < reg.ultimoSeg && entero <= 30) {
      reg.ultimoSeg = entero;
      if (prefs.sonido && audioActivo() && ahora - alerta.recibidaEn > 3) pitido(entero <= 3);
      if (prefs.vibracion && entero <= 3) vibrar(120);
    }
    if (seg <= 0 && !reg.llego && seg > -5) {
      reg.llego = true;
      if (prefs.sonido && audioActivo()) tonoFinal();
      if (prefs.vibracion) vibrar([1000, 200, 1000]);
    }
  }, [alerta, ahora, prefs]);

  // Al llegar una alerta nueva, se vuelve a mostrar aunque la anterior se haya minimizado
  useEffect(() => {
    if (alerta && minimizada && minimizada !== alerta.id) minimizar(null);
  }, [alerta, minimizada]);

  // Reporte al panel de la charla: al conectar, al cambiar ajustes, con cada alerta (máx. 1 por segundo) y cada 60 s.
  // Solo lo necesario: tipo de dispositivo, lugar, si el sonido está activo, la alerta recibida y, si la persona
  // aceptó, su ubicación redondeada a ~1 km. Además mantiene viva la conexión (API Gateway corta a los 10 min).
  const ultimoReporte = useRef(0);
  const reportar = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const a = alertaPrincipal(s.e);
    const ahoraS = reloj.current.ahora();
    const pos = prefs.compartir && ubicacion ? redondear(ubicacion, 2) : null;
    const seg = a ? segundosParaS(a, prefs.ciudad, ahoraS) : null;
    try {
      ws.send(JSON.stringify({
        action: "reporte", ...dispositivo(), ciudad: prefs.ciudad, sonido: alertasActivas && prefs.sonido,
        ...(pos ?? {}),
        ...(a ? { alerta: { id: a.id, version: a.version, fase: a.fase, retraso_s: +a.retrasoS.toFixed(2), segundos: seg === null ? undefined : +seg.toFixed(1), prueba: a.prueba } } : {}),
      }));
      ultimoReporte.current = Date.now();
    } catch {
      /* se reintenta en el próximo reporte */
    }
  }, [s.e, prefs, ubicacion, alertasActivas]);
  const versionPrincipal = alerta ? `${alerta.id}:${alerta.version}` : "";
  useEffect(() => {
    const espera = Math.max(0, 1000 - (Date.now() - ultimoReporte.current));
    const t = setTimeout(reportar, espera);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versionPrincipal, prefs, ubicacion, alertasActivas, intentoReporte]);
  useEffect(() => {
    const id = setInterval(() => reportarRef.current(), 60000);
    return () => clearInterval(id);
  }, []);
  const reportarRef = useRef(reportar);
  reportarRef.current = reportar;

  const pedirUbicacion = useCallback(() => {
    if (!("geolocation" in navigator)) { setEstadoUbicacion("no-disponible"); return; }
    setEstadoUbicacion("buscando");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = redondear({ lat: p.coords.latitude, lon: p.coords.longitude }, 3);
        if (!dentroDeColombia(pos)) { setEstadoUbicacion("fuera"); return; }
        setUbicacion(pos);
        setEstadoUbicacion("lista");
        try { localStorage.setItem("sismoalerta.ubicacion", JSON.stringify(pos)); } catch { /* modo privado */ }
        setPrefs((v) => {
          const n = { ...v, ciudad: "Mi ubicación" as Lugar };
          try { localStorage.setItem("sismoalerta.prefs", JSON.stringify(n)); } catch { /* modo privado */ }
          return n;
        });
      },
      (err) => setEstadoUbicacion(err.code === err.PERMISSION_DENIED ? "denegada" : "no-disponible"),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 },
    );
  }, []);

  const olvidarUbicacion = useCallback(() => {
    setUbicacion(null);
    setEstadoUbicacion("sin-pedir");
    try { localStorage.removeItem("sismoalerta.ubicacion"); } catch { /* modo privado */ }
    setPrefs((v) => {
      const n = { ...v, ciudad: v.ciudad === "Mi ubicación" ? ("Pereira" as Lugar) : v.ciudad, compartir: false };
      try { localStorage.setItem("sismoalerta.prefs", JSON.stringify(n)); } catch { /* modo privado */ }
      return n;
    });
  }, []);

  const cambiarPrefs = useCallback((p: Partial<Preferencias>) => {
    setPrefs((v) => {
      const n = { ...v, ...p };
      try {
        localStorage.setItem("sismoalerta.prefs", JSON.stringify(n));
      } catch {
        /* modo privado */
      }
      return n;
    });
  }, []);

  const activarAlertas = useCallback(async () => {
    const ok = await activarAudio();
    setAlertasActivas(ok);
    setPantalla(await mantenerPantalla());
    if (prefs.vibracion) vibrar(60);
  }, [prefs.vibracion]);

  const detenerSimulacion = useCallback(() => {
    cancelarSim.current?.();
    cancelarSim.current = null;
    setSimulando(false);
  }, []);

  const simular = useCallback(() => {
    detenerSimulacion();
    const vs = diezago.versiones as VersionGrabada[];
    // la preliminar sale 1 s después de tocar el botón (el sismo "ocurrió" 15 s antes)
    const origen = reloj.current.ahora() - vs[0].t + 1;
    const id = `prueba-${Math.round(origen)}`;
    const msgs = mensajesSimulados(vs, origen, id);
    setSimulando(true);
    minimizar(null);
    const cancelar = reproducir(msgs, () => reloj.current.ahora(), recibir);
    const fin = setTimeout(() => setSimulando(false), (vs[vs.length - 1].t - vs[0].t + 2) * 1000);
    cancelarSim.current = () => {
      cancelar();
      clearTimeout(fin);
    };
  }, [detenerSimulacion, recibir]);

  const valor: Valor = useMemo(
    () => ({
      conexion, estaciones, latenciaDatos, ahora, alerta, prefs, cambiarPrefs, alertasActivas, pantallaEncendida,
      activarAlertas, simular, detenerSimulacion, simulando, minimizada, minimizar,
      desfaseReloj: reloj.current.desfase,
      sincronizado: reloj.current.sincronizado,
      registro: Object.values(s.registro).sort((a, b) => b.recibidaEn - a.recibidaEn),
      reconectar: () => setIntento((i) => i + 1),
      segundosS: (a: Alerta, c?: Lugar) => segundosParaS(a, c ?? prefs.ciudad, ahora),
      ubicacion, estadoUbicacion, pedirUbicacion, olvidarUbicacion,
      activacionAbierta,
      abrirActivacion: () => { activarAlertas(); setActivacion(true); },
      cerrarActivacion: () => setActivacion(false),
    }),
    [conexion, estaciones, latenciaDatos, ahora, alerta, prefs, cambiarPrefs, alertasActivas, pantallaEncendida,
      activarAlertas, simular, detenerSimulacion, simulando, minimizada, s.registro, ubicacion, estadoUbicacion, pedirUbicacion, olvidarUbicacion, activacionAbierta],
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSismo() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSismo fuera de SismoAlertaProvider");
  return v;
}
