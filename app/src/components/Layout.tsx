import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { transicion } from "../lib/transicion";
import { useSismo } from "../hooks/SismoAlerta";
import { AlertaPantalla } from "./AlertaPantalla";
import { AvisoRepeticion } from "./AvisoRepeticion";
import { Icon, type NombreIcono } from "./Icon";
import { Logo } from "./Logo";
import { EstadoConexion, nombreLugar } from "./ui";
import { fechaCol, horaCol } from "../lib/repeticion";
import diezago from "../data/diezago.json";

const NAV: { a: string; txt: string; corto: string; icono: NombreIcono }[] = [
  { a: "/", txt: "Monitor", corto: "Monitor", icono: "onda" },
  { a: "/sismos", txt: "Sismos", corto: "Sismos", icono: "lista" },
  { a: "/simulador", txt: "Simulador", corto: "Simular", icono: "mapa" },
  { a: "/10-de-agosto", txt: "10 de agosto", corto: "10 ago", icono: "historial" },
  { a: "/como-funciona", txt: "Cómo funciona", corto: "Cómo", icono: "chip" },
  { a: "/que-hacer", txt: "Qué hacer", corto: "Qué hacer", icono: "escudo" },
];
/** Páginas tipo aplicación: ocupan la pantalla y no llevan pie de página. */
const APP = ["/", "/simulador", "/admin", "/sismos"];

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  useTituloPagina();
  useFundidoEntrePaginas();
  const presentacion = pathname === "/charla";
  const app = APP.includes(pathname);
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-hueso focus:px-3 focus:py-2 focus:text-noche">
        Saltar al contenido
      </a>
      {!presentacion && <Cabecera />}
      <BannerMinimizada />
      <main id="contenido">{children}</main>
      {!presentacion && !app && <Pie />}
      {!presentacion && <NavMovil />}
      {pathname !== "/admin" && !presentacion && <AvisoRepeticion />}
      {pathname !== "/admin" && <AlertaPantalla />}
      {!presentacion && pathname !== "/admin" && <AvisoUbicacion />}
    </div>
  );
}

function Cabecera() {
  const { alertasActivas, activarAlertas, sonidoListo, ahora, sincronizado, escenario } = useSismo();
  // en la repetición del 10 de agosto el reloj del monitor marca la hora de aquella mañana
  const rep = escenario?.repeticion ? diezago.evento.origen_unix + (ahora - escenario.origen) : null;
  return (
    <header className="sticky top-0 z-40 border-b border-borde bg-noche">
      <div className="flex h-14 w-full items-center gap-6 px-4">
        <Link to="/" aria-label="SismoAlerta, monitor" className="shrink-0"><Logo /></Link>
        <nav aria-label="Principal" className="hidden h-full items-stretch gap-1 lg:flex">
          {NAV.map((n) => (
            <NavLink key={n.a} to={n.a} end className={({ isActive }) =>
              `flex items-center border-b-2 px-3 text-[14px] font-medium transition-colors ${isActive ? "border-magma text-hueso" : "border-transparent text-hueso/60 hover:text-hueso"}`}>
              {n.txt}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {rep !== null ? (
            <span className="hidden items-center gap-2 font-mono text-[13px] text-magma md:flex" title="Repetición del sismo del 10 de agosto con los registros reales de las estaciones">
              <span className="rounded-sm bg-magma px-1.5 py-px font-sans text-[11.5px] font-semibold text-white">Repetición</span>{fechaCol(rep)} · {horaCol(rep)} COT
            </span>
          ) : (
            <span className="hidden font-mono text-[13px] text-hueso/55 xl:block" title="Hora de Colombia, sincronizada con el detector">{sincronizado ? `${horaCol(ahora)} COT` : ""}</span>
          )}
          <span className="hidden sm:block"><EstadoConexion /></span>
          {!alertasActivas ? (
            <button type="button" onClick={activarAlertas} className="btn-alerta min-h-[36px] px-3 py-1.5 text-[13.5px]">
              <Icon nombre="volumen" className="h-4 w-4" />Activar alertas
            </button>
          ) : (
            // ya las activó una vez: no se le vuelve a pedir nada. Si el navegador todavía no deja sonar, el primer toque
            // en cualquier parte arma el sonido en silencio (y la pantalla de alerta lo pide si llega un sismo antes)
            <span className="hidden items-center gap-1.5 text-[13px] text-hueso/60 sm:flex"
              title={sonidoListo ? "Las alertas sonarán en este dispositivo" : "El sonido queda listo con su primer toque en la página"}>
              <Icon nombre="volumen" className={`h-4 w-4 ${sonidoListo ? "text-[#4DB37A]" : "text-hueso/55"}`} />Alertas activas
            </span>
          )}
          <NavLink to="/ajustes" aria-label="Ajustes" className={({ isActive }) =>
            `hidden h-9 w-9 items-center justify-center rounded-md border transition-colors md:flex ${isActive ? "border-hueso/40 text-hueso" : "border-borde text-hueso/60 hover:text-hueso"}`}>
            <Icon nombre="ajustes" className="h-[18px] w-[18px]" />
          </NavLink>
        </div>
      </div>
    </header>
  );
}

/** Título de la pestaña del navegador (y de Google) según la página. */
const TITULOS: Record<string, string> = {
  "/": "Monitor en vivo", "/sismos": "Sismos recientes", "/simulador": "Simulador de sismos", "/10-de-agosto": "10 de agosto de 2026",
  "/como-funciona": "Cómo funciona", "/que-hacer": "Qué hacer en un sismo", "/ajustes": "Ajustes", "/privacidad": "Privacidad",
  "/charla": "Charla", "/admin": "Panel",
};
/**
 * Fundido cruzado entre páginas: cualquier enlace interno navega dentro de una transición del navegador, así la página
 * vieja se desvanece mientras entra la nueva (en vez de un corte seco).
 */
function useFundidoEntrePaginas() {
  const ir = useNavigate();
  useEffect(() => {
    const clic = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== location.origin) return;
      const destino = a.pathname + a.search + a.hash;
      if (a.pathname === location.pathname) return;
      e.preventDefault();
      transicion(() => ir(destino));
    };
    document.addEventListener("click", clic, true);
    return () => document.removeEventListener("click", clic, true);
  }, [ir]);
}

export function useTituloPagina() {
  const { pathname } = useLocation();
  useEffect(() => {
    const t = TITULOS[pathname];
    document.title = t ? `${t} · SismoAlerta` : "Página no encontrada · SismoAlerta";
  }, [pathname]);
}

function NavMovil() {
  const [mas, setMas] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMas(false), [pathname]);
  const principales = NAV.slice(0, 4);
  const otras = [NAV[5], NAV[4], { a: "/ajustes", txt: "Ajustes", corto: "Ajustes", icono: "ajustes" as NombreIcono },
    { a: "/privacidad", txt: "Privacidad", corto: "Privacidad", icono: "candado" as NombreIcono }];
  const enOtra = otras.some((o) => o.a === pathname);
  return (
    <>
      {mas && <button type="button" aria-label="Cerrar el menú" className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setMas(false)} />}
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-50 border-t border-borde bg-noche pb-[env(safe-area-inset-bottom)] lg:hidden">
        {mas && (
          <ul className="border-b border-borde py-1">
            {otras.map((n) => (
              <li key={n.a}>
                <NavLink to={n.a} className={({ isActive }) => `flex min-h-[50px] items-center gap-3 px-5 text-[15px] ${isActive ? "text-hueso" : "text-hueso/75"}`}>
                  <Icon nombre={n.icono} className="h-5 w-5" />{n.txt}
                </NavLink>
              </li>
            ))}
          </ul>
        )}
        <ul className="grid grid-cols-5">
          {principales.map((n) => (
            <li key={n.a}>
              <NavLink to={n.a} end className={({ isActive }) =>
                `flex min-h-[56px] flex-col items-center justify-center gap-1 border-t-2 text-[11.5px] font-medium ${isActive ? "border-magma text-hueso" : "border-transparent text-hueso/50"}`}>
                <Icon nombre={n.icono} className="h-[19px] w-[19px]" />{n.corto}
              </NavLink>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setMas((v) => !v)} aria-expanded={mas}
              className={`flex min-h-[56px] w-full flex-col items-center justify-center gap-1 border-t-2 text-[11.5px] font-medium ${enOtra || mas ? "border-magma text-hueso" : "border-transparent text-hueso/50"}`}>
              <Icon nombre="mas" className="h-[19px] w-[19px]" />Más
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}

function BannerMinimizada() {
  const { alerta, minimizada, minimizar, segundosS, prefs } = useSismo();
  const enAdmin = useLocation().pathname === "/admin";
  const visible = !!alerta && (enAdmin || minimizada === alerta.id);
  // las vistas de pantalla completa (monitor, simulador) restan la altura de esta franja
  useEffect(() => {
    document.documentElement.style.setProperty("--franja", visible ? "44px" : "0px");
    return () => { document.documentElement.style.setProperty("--franja", "0px"); };
  }, [visible]);
  if (!alerta || !visible) return null;
  const s = segundosS(alerta);
  return (
    <button type="button" onClick={() => minimizar(null)}
      className="sticky top-14 z-30 flex h-11 w-full items-center justify-center gap-3 overflow-hidden bg-magma px-4 text-[15px] font-semibold text-white">
      <Icon nombre={alerta.fase === "cancelada" ? "check" : "alerta"} className="h-5 w-5" />
      {alerta.fase === "cancelada" ? "Alerta cancelada" :
        `${alerta.id.startsWith("repeticion") ? "Repetición 10 ago · " : alerta.prueba ? "Simulacro · " : ""}${alerta.fase === "preliminar" ? "Alerta preliminar" : "Alerta sísmica"} · onda S en ${nombreLugar(prefs.ciudad)}: ${s === null ? "–" : s <= 0 ? "llegando" : `${Math.ceil(s)} s`}`}
      {!enAdmin && <span className="underline underline-offset-4">Abrir</span>}
    </button>
  );
}

/** Aviso de la primera visita: la ubicación la pide el navegador; aquí se explica para qué sirve. */
function AvisoUbicacion() {
  const [visto, setVisto] = useState(() => { try { return localStorage.getItem("sismoalerta.aviso") === "1"; } catch { return true; } });
  if (visto) return null;
  const cerrar = () => { setVisto(true); try { localStorage.setItem("sismoalerta.aviso", "1"); } catch { /* nada */ } };
  return (
    <div role="status" className="fixed inset-x-3 bottom-[72px] z-50 mx-auto max-w-xl animate-entrar rounded-md border border-borde bg-basalto p-4 shadow-2xl lg:bottom-5">
      <div className="flex gap-3">
        <Icon nombre="ubicacion" className="mt-0.5 h-5 w-5 shrink-0 text-onda" />
        <p className="text-[14px] leading-snug text-hueso/80">
          Si su navegador lo permite, SismoAlerta usa su ubicación para calcular <strong className="text-hueso">su</strong> cuenta regresiva
          y, durante la charla, mostrar un punto aproximado (a unos 5 km) en el mapa del presentador. Nada más.{" "}
          <Link to="/privacidad" onClick={cerrar} className="text-onda underline underline-offset-2">Privacidad</Link>
        </p>
      </div>
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={cerrar} className="btn min-h-[38px] px-4 py-1.5 text-[14px]">Entendido</button>
      </div>
    </div>
  );
}

function Pie() {
  return (
    // en celular y tableta la barra de pestañas fija tapa lo último de la página: el pie deja ese espacio libre
    <footer className="mt-24 border-t border-borde pb-[calc(57px+env(safe-area-inset-bottom))] lg:pb-0">
      <div className="container-x grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="muted mt-4 max-w-md text-[14.5px]">
            Prototipo académico de alerta sísmica temprana, construido en AWS con datos reales de la red del Servicio
            Geológico Colombiano. Nació en Pereira, después del sismo del 10 de agosto de 2026.
          </p>
          <p className="mt-4 text-[13.5px] text-hueso/55">No es un sistema oficial. La información oficial es la del SGC y la UNGRD.</p>
        </div>
        <div>
          <p className="label">Explorar</p>
          <ul className="mt-3 space-y-2 text-[14.5px]">
            {NAV.map((n) => <li key={n.a}><Link className="text-hueso/70 hover:text-hueso" to={n.a}>{n.txt}</Link></li>)}
            <li><Link className="text-hueso/70 hover:text-hueso" to="/charla">Modo charla</Link></li>
            <li><Link className="text-hueso/70 hover:text-hueso" to="/privacidad">Privacidad</Link></li>
          </ul>
        </div>
        <div>
          <p className="label">Proyecto</p>
          <ul className="mt-3 space-y-2 text-[14.5px] text-hueso/70">
            <li>Andrés Felipe Soto Valencia</li>
            <li>AWS Student Builder Group UTP</li>
            <li>Charla «30 segundos» · 21 de diciembre de 2026</li>
            <li><a className="inline-flex items-center gap-1.5 hover:text-hueso" href="https://github.com/pipesoto75/sismoalerta" target="_blank" rel="noreferrer">
              <Icon nombre="github" className="h-4 w-4" />Código en GitHub</a></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
