import { useEffect, type ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { useSismo } from "../hooks/SismoAlerta";
import { AlertaPantalla } from "./AlertaPantalla";
import { Activacion } from "./Activacion";
import { Icon, type NombreIcono } from "./Icon";
import { Logo } from "./Logo";
import { EstadoConexion, nombreLugar } from "./ui";

const NAV: { a: string; txt: string; corto: string; icono: NombreIcono }[] = [
  { a: "/", txt: "En vivo", corto: "En vivo", icono: "onda" },
  { a: "/10-de-agosto", txt: "10 de agosto", corto: "10 ago", icono: "historial" },
  { a: "/como-funciona", txt: "Cómo funciona", corto: "Cómo", icono: "chip" },
  { a: "/que-hacer", txt: "Qué hacer", corto: "Qué hacer", icono: "escudo" },
  { a: "/ajustes", txt: "Ajustes", corto: "Ajustes", icono: "ajustes" },
];

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  const presentacion = pathname === "/charla";
  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <div className="fondo-rejilla pointer-events-none absolute inset-x-0 top-0 h-[700px]" aria-hidden="true" />
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-magma focus:px-3 focus:py-2 focus:text-noche">
        Saltar al contenido
      </a>
      {!presentacion && <Cabecera />}
      <BannerMinimizada />
      <main id="contenido" className={presentacion ? "" : "pb-24 md:pb-0"}>{children}</main>
      {!presentacion && <Pie />}
      {!presentacion && <NavMovil />}
      {pathname !== "/admin" && <AlertaPantalla />}
      <Activacion />
    </div>
  );
}

function Cabecera() {
  return (
    <header className="sticky top-0 z-40 border-b border-hueso/10 bg-noche/80 backdrop-blur-md">
      <div className="container-x flex h-16 items-center justify-between gap-4">
        <Link to="/" aria-label="SismoAlerta, inicio"><Logo /></Link>
        <nav aria-label="Principal" className="hidden items-center gap-1 md:flex">
          {NAV.slice(0, 4).map((n) => (
            <NavLink key={n.a} to={n.a} end className={({ isActive }) =>
              `rounded-md px-3 py-2 text-[15px] font-medium transition ${isActive ? "text-hueso" : "text-hueso/60 hover:text-hueso"}`}>
              {({ isActive }) => <span className={isActive ? "border-b-2 border-magma pb-1" : ""}>{n.txt}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <span className="hidden sm:block"><EstadoConexion /></span>
          <NavLink to="/ajustes" aria-label="Ajustes" className={({ isActive }) =>
            `hidden h-11 w-11 items-center justify-center rounded-md border transition md:flex ${isActive ? "border-magma text-magma" : "border-hueso/15 text-hueso/70 hover:text-hueso"}`}>
            <Icon nombre="ajustes" />
          </NavLink>
        </div>
      </div>
      <div className="border-t border-hueso/10 px-5 py-2 sm:hidden"><EstadoConexion /></div>
    </header>
  );
}

function NavMovil() {
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-40 border-t border-hueso/10 bg-noche/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
      <ul className="grid grid-cols-5">
        {NAV.map((n) => (
          <li key={n.a}>
            <NavLink to={n.a} end className={({ isActive }) =>
              `flex min-h-[60px] flex-col items-center justify-center gap-1 text-[13px] ${isActive ? "text-magma" : "text-hueso/60"}`}>
              <Icon nombre={n.icono} className="h-5 w-5" />
              {n.corto}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function BannerMinimizada() {
  const { alerta, minimizada, minimizar, segundosS, prefs } = useSismo();
  const enAdmin = useLocation().pathname === "/admin";
  if (!alerta || (!enAdmin && minimizada !== alerta.id)) return null;
  const s = segundosS(alerta);
  return (
    <button type="button" onClick={() => minimizar(null)}
      className="sticky top-16 z-30 flex w-full items-center justify-center gap-3 bg-magma px-4 py-3 font-semibold text-noche">
      <Icon nombre={alerta.fase === "cancelada" ? "check" : "alerta"} />
      {alerta.fase === "cancelada" ? "Alerta cancelada" :
        `${alerta.fase === "preliminar" ? "Alerta preliminar" : "Alerta sísmica"} · onda S en ${nombreLugar(prefs.ciudad)}: ${s === null ? "–" : s <= 0 ? "llegando" : `${Math.ceil(s)} s`}`}
      <span className="underline underline-offset-4">Abrir</span>
    </button>
  );
}

function Pie() {
  return (
    <footer className="mt-24 border-t border-hueso/10">
      <div className="container-x grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="muted mt-4 max-w-md text-[15px]">
            Prototipo académico de alerta sísmica temprana, construido sobre AWS con datos reales de la red del Servicio
            Geológico Colombiano. Nació después del sismo del 10 de agosto de 2026 en Pereira.
          </p>
          <p className="mt-4 text-[14px] text-hueso/55">
            No es un sistema oficial. La información oficial es la del SGC y la UNGRD.
          </p>
        </div>
        <div>
          <p className="label">Explorar</p>
          <ul className="mt-3 space-y-2 text-[15px]">
            {NAV.map((n) => <li key={n.a}><Link className="text-hueso/75 hover:text-magma" to={n.a}>{n.txt}</Link></li>)}
            <li><Link className="text-hueso/75 hover:text-magma" to="/charla">Modo charla</Link></li>
            <li><Link className="text-hueso/75 hover:text-magma" to="/privacidad">Privacidad</Link></li>
          </ul>
        </div>
        <div>
          <p className="label">Proyecto</p>
          <ul className="mt-3 space-y-2 text-[15px] text-hueso/75">
            <li>Andrés Felipe Soto Valencia</li>
            <li>AWS Student Builder Group UTP</li>
            <li>Charla «30 segundos» · 21 de diciembre de 2026</li>
            <li><a className="inline-flex items-center gap-1.5 hover:text-magma" href="https://github.com/pipesoto75/sismoalerta" target="_blank" rel="noreferrer">
              <Icon nombre="github" className="h-4 w-4" />Código en GitHub</a></li>
          </ul>
        </div>
      </div>
      <div className="rule" />
      <p className="container-x py-5 font-mono text-[13px] text-hueso/45">SismoAlerta · Pereira, Colombia · MIT</p>
    </footer>
  );
}
