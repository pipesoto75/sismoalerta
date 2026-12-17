import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { URL_API } from "../hooks/SismoAlerta";
import { Icon } from "../components/Icon";
import { MapaMonitor } from "../components/MapaMonitor";
import { Simulador } from "../components/Simulador";
import type { Escenario } from "../lib/escenario";
import type { VersionGrabada } from "../lib/simulacion";
import { fmt } from "../components/ui";

interface Conexion {
  id: string;
  desde: number;
  visto: number;
  ciudad?: string;
  dispositivo?: string;
  navegador?: string;
  sonido?: boolean;
  lat?: number;
  lon?: number;
  alerta?: { id: string; version?: number; fase?: string; retraso_s?: number; segundos?: number; prueba?: boolean };
}

const leer = (k: string) => { try { return sessionStorage.getItem(k) ?? ""; } catch { return ""; } };
const guardar = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* modo privado */ } };
const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b), m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** Panel del presentador: quién está conectado, qué alerta recibió, dónde está (si lo compartió) y cuánto le queda. */
export default function Admin() {
  const [api, setApi] = useState(() => URL_API || leer("sismoalerta.api"));
  const [clave, setClave] = useState(() => leer("sismoalerta.clave"));
  const [datos, setDatos] = useState<{ ahora: number; conexiones: Conexion[] } | null>(null);
  const [error, setError] = useState("");
  const [actualizado, setActualizado] = useState<number | null>(null);
  const [encuadre, setEncuadre] = useState<"eje" | "colombia">("eje");
  const [confirmar, setConfirmar] = useState(false);
  const [envio, setEnvio] = useState("");
  const [pestana, setPestana] = useState<"publico" | "simulador">("publico");
  const autenticado = !!datos;

  const pedir = useCallback(async (signal?: AbortSignal) => {
    if (!api || !clave) return;
    try {
      const r = await fetch(`${api.replace(/\/$/, "")}/admin/estado`, { headers: { "x-clave-admin": clave }, signal, cache: "no-store" });
      if (r.status === 401) { setError("Clave incorrecta."); setDatos(null); return; }
      if (!r.ok) { setError(`El servidor respondió ${r.status}.`); return; }
      setDatos(await r.json());
      setError("");
      setActualizado(Date.now());
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("No hay conexión con la API del panel.");
    }
  }, [api, clave]);

  const sondeo = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => {
    if (!autenticado) return;
    const ctl = new AbortController();
    sondeo.current = setInterval(() => { if (document.visibilityState === "visible") pedir(ctl.signal); }, 2000);
    return () => { clearInterval(sondeo.current); ctl.abort(); };
  }, [autenticado, pedir]);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    guardar("sismoalerta.api", api);
    guardar("sismoalerta.clave", clave);
    await pedir();
  };

  const enviarPrueba = async () => {
    if (!confirmar) { setConfirmar(true); setTimeout(() => setConfirmar(false), 4000); return; }
    setConfirmar(false);
    setEnvio("Enviando…");
    try {
      const r = await fetch(`${api.replace(/\/$/, "")}/admin/prueba`, { method: "POST", headers: { "x-clave-admin": clave } });
      const j = await r.json();
      setEnvio(j.enviada ? `Enviada (${j.id}).` : "No se pudo enviar.");
    } catch {
      setEnvio("No se pudo enviar.");
    }
  };

  const enviarSimulacro = async (e: Escenario, versiones: VersionGrabada[]) => {
    const r = await fetch(`${api.replace(/\/$/, "")}/admin/simulacro`, {
      method: "POST", headers: { "x-clave-admin": clave, "content-type": "application/json" },
      body: JSON.stringify({ ...e, nombre: e.nombre ?? "Simulacro", versiones }),
    });
    const j = await r.json();
    return j.enviado ? `Simulacro enviado (${j.id}). Empieza en 2 s.` : `No se pudo enviar: ${j.error ?? r.status}`;
  };

  const enviarRepeticion = async (antes: number) => {
    const r = await fetch(`${api.replace(/\/$/, "")}/admin/simulacro`, {
      method: "POST", headers: { "x-clave-admin": clave, "content-type": "application/json" },
      body: JSON.stringify({ repeticion: "10ago", antes }),
    });
    const j = await r.json();
    return j.enviado ? `Repetición enviada. El sismo empieza en ${antes + 2} s.` : `No se pudo enviar: ${j.error ?? r.status}`;
  };

  /** Detiene en todos los teléfonos el simulacro o la repetición en curso (y las simulaciones locales). */
  const abortar = async () => {
    setEnvio("Deteniendo…");
    try {
      const r = await fetch(`${api.replace(/\/$/, "")}/admin/simulacro`, {
        method: "POST", headers: { "x-clave-admin": clave, "content-type": "application/json" },
        body: JSON.stringify({ abortar: true }),
      });
      const j = await r.json();
      setEnvio(j.enviado ? "Simulación detenida en todos los teléfonos." : `No se pudo detener: ${j.error ?? r.status}`);
    } catch {
      setEnvio("No se pudo detener.");
    }
  };

  const resumen = useMemo(() => {
    if (!datos) return null;
    const vivos = datos.conexiones.filter((c) => datos.ahora - c.visto < 150);
    const conteo: Record<string, number> = {};
    for (const c of vivos) if (c.alerta?.id) conteo[c.alerta.id] = (conteo[c.alerta.id] ?? 0) + 1;
    const ultima = Object.entries(conteo).sort((a, b) => b[0].localeCompare(a[0]))[0]?.[0] ?? null;
    const conUltima = vivos.filter((c) => c.alerta?.id === ultima);
    const lugares: Record<string, number> = {};
    for (const c of vivos) lugares[c.ciudad ?? "Sin elegir"] = (lugares[c.ciudad ?? "Sin elegir"] ?? 0) + 1;
    const dispositivos: Record<string, number> = {};
    for (const c of vivos) dispositivos[c.dispositivo ?? "?"] = (dispositivos[c.dispositivo ?? "?"] ?? 0) + 1;
    return {
      vivos, ultima, conUltima,
      sonido: vivos.filter((c) => c.sonido).length,
      ubicados: vivos.filter((c) => c.lat !== undefined).length,
      retraso: mediana(conUltima.map((c) => c.alerta?.retraso_s).filter((x): x is number => typeof x === "number")),
      cuenta: mediana(conUltima.map((c) => c.alerta?.segundos).filter((x): x is number => typeof x === "number")),
      lugares: Object.entries(lugares).sort((a, b) => b[1] - a[1]),
      dispositivos: Object.entries(dispositivos).sort((a, b) => b[1] - a[1]),
    };
  }, [datos]);

  if (!autenticado || !resumen) {
    return (
      <section className="container-x flex min-h-[70vh] max-w-md flex-col justify-center py-16">
        <p className="eyebrow">Solo para el presentador</p>
        <h1 className="h-section mt-3">Panel de la charla</h1>
        <form onSubmit={entrar} className="mt-8 space-y-4">
          {!URL_API && (
            <label className="block">
              <span className="label">URL de la API (UrlApi en salidas-aws.json)</span>
              <input className="mt-2 w-full rounded-md border border-hueso/20 bg-noche px-3 py-3 font-mono text-[14px] outline-none focus:border-magma"
                value={api} onChange={(e) => setApi(e.target.value.trim())} placeholder="https://xxxx.execute-api.us-east-2.amazonaws.com" required />
            </label>
          )}
          <label className="block">
            <span className="label">Clave (archivo .clave-admin)</span>
            <input type="password" autoComplete="current-password" className="mt-2 w-full rounded-md border border-hueso/20 bg-noche px-3 py-3 font-mono outline-none focus:border-magma"
              value={clave} onChange={(e) => setClave(e.target.value.trim())} required />
          </label>
          {error && <p className="text-[15px] text-magma" role="alert">{error}</p>}
          <button type="submit" className="btn w-full"><Icon nombre="candado" />Entrar</button>
        </form>
      </section>
    );
  }

  const r = resumen;
  const hace = (t: number) => { const s = Math.max(0, datos!.ahora - t); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`; };
  const pestanas = (
    <div className="flex h-full items-stretch gap-1" role="tablist">
      {([["publico", "Público en vivo"], ["simulador", "Simular un sismo"]] as const).map(([k, txt]) => (
        <button key={k} type="button" role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)}
          className={`border-b-2 px-3 text-[14px] font-medium ${pestana === k ? "border-magma text-hueso" : "border-transparent text-hueso/60 hover:text-hueso"}`}>{txt}</button>
      ))}
    </div>
  );
  if (pestana === "simulador") {
    return (
      <>
        <div className="flex h-[53px] items-stretch justify-between gap-3 border-b border-borde px-4">
          <div className="flex items-center gap-4">
            <p className="self-center text-[13.5px] text-hueso/60">{r.vivos.length} teléfonos conectados</p>
            <Repetir enviar={enviarRepeticion} />
          </div>
          {pestanas}
        </div>
        <Simulador enviarATodos={enviarSimulacro} alto="lg:h-[calc(100dvh-56px-53px-var(--franja,0px))]" />
      </>
    );
  }
  return (
    <section className="mx-auto w-full max-w-[1500px] px-5 pb-16 pt-6">
      <div className="mb-6 flex h-11 justify-end border-b border-borde">{pestanas}</div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Panel de la charla · en vivo</p>
          <h1 className="mt-2 font-display text-[clamp(2rem,4vw,3rem)] font-semibold leading-none">{r.vivos.length} teléfonos conectados</h1>
          <p className="mt-2 font-mono text-[13px] text-hueso/50">
            {error ? <span className="text-magma">{error}</span> : <>Actualizado {actualizado ? new Date(actualizado).toLocaleTimeString("es-CO", { hour12: false }) : "–"} · cada 2 s</>}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Repetir enviar={enviarRepeticion} grande />
          <button type="button" className="btn-o border-magma/60 text-magma" onClick={abortar}>
            <Icon nombre="pausa" className="h-4 w-4" />Detener simulación en todos
          </button>
          <button type="button" className={confirmar ? "btn-o" : "btn-o"} onClick={enviarPrueba}>
            <Icon nombre="sirena" />{confirmar ? "¿Seguro? Toque otra vez" : "Alerta de prueba a todos"}
          </button>
          {envio && <span className="font-mono text-[13px] text-hueso/60">{envio}</span>}
        </div>
      </div>

      <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-borde bg-hueso/10 md:grid-cols-3 xl:grid-cols-6">
        {[
          ["Conectados", String(r.vivos.length), ""],
          ["Con sonido", String(r.sonido), r.vivos.length ? `${Math.round((100 * r.sonido) / r.vivos.length)} %` : ""],
          ["En el mapa", String(r.ubicados), "compartieron ubicación"],
          ["Recibieron la alerta", r.ultima ? String(r.conUltima.length) : "–", r.ultima ?? "sin alertas aún"],
          ["Retraso mediano", r.retraso === null ? "–" : `${fmt(r.retraso, 2)} s`, "publicación → teléfono"],
          ["Cuenta mediana", r.cuenta === null ? "–" : `${fmt(r.cuenta)} s`, "al reportar"],
        ].map(([k, v, sub]) => (
          <div key={k} className="bg-noche p-5">
            <dt className="label">{k}</dt>
            <dd className="dato mt-2 text-[34px] leading-none">{v}</dd>
            <dd className="mt-2 truncate text-[13px] text-hueso/50">{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1fr_1.15fr]">
        <div className="card self-start overflow-hidden p-0 xl:sticky xl:top-20">
          <div className="flex items-center justify-between border-b border-borde px-4 py-3">
            <p className="label">Dónde están</p>
            <div className="flex gap-1">
              {(["eje", "colombia"] as const).map((e) => (
                <button key={e} type="button" onClick={() => setEncuadre(e)} aria-pressed={encuadre === e}
                  className={`rounded-md px-3 py-1.5 text-[14px] ${encuadre === e ? "bg-hueso text-noche" : "text-hueso/65"}`}>{e === "eje" ? "Eje Cafetero" : "Colombia"}</button>
              ))}
            </div>
          </div>
          <MapaMonitor encuadre={encuadre} className="h-[520px]" key={encuadre} puntos={r.vivos.filter((c) => c.lat !== undefined && c.lon !== undefined)
            .map((c) => ({ id: c.id, lat: c.lat!, lon: c.lon!, alerta: !!r.ultima && c.alerta?.id === r.ultima }))}
            titulo="Teléfonos conectados que compartieron su ubicación aproximada" />
          <div className="flex gap-4 border-t border-borde px-4 py-3 text-[13px] text-hueso/70">
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-onda" />Conectado</span>
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-magma" />Recibió la última alerta</span>
          </div>
        </div>

        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            {[["Lugar de la cuenta", r.lugares], ["Dispositivo", r.dispositivos]].map(([titulo, filas]) => (
              <div key={titulo as string} className="card">
                <p className="label">{titulo as string}</p>
                <ul className="mt-3 space-y-2">
                  {(filas as [string, number][]).map(([k, n]) => (
                    <li key={k} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-[14px]">
                      <span className="truncate">{k === "movil" ? "Celular" : k === "escritorio" ? "Computador" : k === "tableta" ? "Tableta" : k}</span>
                      <span className="dato">{n}</span>
                      <span className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-hueso/10">
                        <span className="block h-full rounded-full bg-onda" style={{ width: `${(100 * n) / Math.max(1, r.vivos.length)}%` }} />
                      </span>
                    </li>
                  ))}
                  {!(filas as unknown[]).length && <li className="text-[14px] text-hueso/50">Nadie todavía.</li>}
                </ul>
              </div>
            ))}
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[640px] text-left text-[14px]">
              <thead className="border-b border-borde">
                <tr className="label">
                  {["Teléfono", "Lugar", "Sonido", "Alerta", "Cuenta", "Retraso", "Visto"].map((h) => <th key={h} className="px-4 py-3 font-normal">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-hueso/5">
                {r.vivos.sort((a, b) => b.visto - a.visto).slice(0, 200).map((c) => (
                  <tr key={c.id} className={c.alerta?.id && c.alerta.id === r.ultima ? "bg-magma/[0.06]" : ""}>
                    <td className="px-4 py-2.5"><span className="font-mono">…{c.id}</span><span className="block text-[12px] text-hueso/50">{c.dispositivo ?? "?"} · {c.navegador ?? "?"}</span></td>
                    <td className="px-4 py-2.5">{c.ciudad ?? "–"}{c.lat !== undefined && <Icon nombre="ubicacion" className="ml-1 inline h-3.5 w-3.5 text-onda" />}</td>
                    <td className="px-4 py-2.5">{c.sonido ? <Icon nombre="volumen" className="h-4 w-4 text-onda" titulo="Sonido activo" /> : <Icon nombre="silencio" className="h-4 w-4 text-hueso/35" titulo="Sin sonido" />}</td>
                    <td className="px-4 py-2.5">{c.alerta ? <span className={c.alerta.fase === "cancelada" ? "text-hueso/60" : "text-magma"}>{c.alerta.fase} v{c.alerta.version}{c.alerta.prueba ? " · prueba" : ""}</span> : <span className="text-hueso/55">–</span>}</td>
                    <td className="dato px-4 py-2.5">{typeof c.alerta?.segundos === "number" ? `${fmt(c.alerta.segundos)} s` : "–"}</td>
                    <td className="dato px-4 py-2.5">{typeof c.alerta?.retraso_s === "number" ? `${fmt(c.alerta.retraso_s, 2)} s` : "–"}</td>
                    <td className="px-4 py-2.5 font-mono text-hueso/60">{hace(c.visto)}</td>
                  </tr>
                ))}
                {!r.vivos.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-hueso/50">Nadie conectado todavía. Proyecte /charla para que escaneen el QR.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <p className="mt-6 text-[13px] text-hueso/55">Datos efímeros: cada registro se borra 3 horas después de conectarse. No hay nombres ni números de teléfono.</p>
    </section>
  );
}

/**
 * Repetir el 10 de agosto en todos los teléfonos: el monitor salta a esa mañana unos segundos antes de las 07:34 y
 * reproduce lo que registró cada estación; la alerta sale cuando el detector la emitió con esos datos.
 */
function Repetir({ enviar, grande = false }: { enviar: (antes: number) => Promise<string>; grande?: boolean }) {
  const [antes, setAntes] = useState(60);
  const [confirmar, setConfirmar] = useState(false);
  const [estado, setEstado] = useState<string | null>(null);
  useEffect(() => { if (!confirmar) return; const x = setTimeout(() => setConfirmar(false), 4000); return () => clearTimeout(x); }, [confirmar]);
  const tocar = async () => {
    if (!confirmar) { setConfirmar(true); return; }
    setConfirmar(false); setEstado("Enviando…");
    try { setEstado(await enviar(antes)); } catch { setEstado("No se pudo conectar con la API."); }
  };
  return (
    <div className={`flex items-center gap-2 ${grande ? "flex-wrap justify-end" : ""}`}>
      <label className="flex items-center gap-1.5 text-[13px] text-hueso/60">
        Empezar
        <select value={antes} onChange={(e) => setAntes(Number(e.target.value))} className="rounded-md border border-borde bg-noche px-2 py-1 font-mono text-[13px] text-hueso">
          {[20, 30, 60, 90, 120].map((x) => <option key={x} value={x}>{x} s</option>)}
        </select>
        antes
      </label>
      <button type="button" onClick={tocar} className={`btn-alerta ${grande ? "" : "min-h-[34px] px-3 py-1 text-[13.5px]"}`}>
        <Icon nombre="historial" className="h-4 w-4" />{confirmar ? "¿Seguro? Toque otra vez" : "Repetir el 10 de agosto en todos"}
      </button>
      {estado && <span className="text-[12.5px] text-hueso/60">{estado}</span>}
    </div>
  );
}
