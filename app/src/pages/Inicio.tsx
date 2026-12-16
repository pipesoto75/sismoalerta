import { Link } from "react-router-dom";
import { useSismo } from "../hooks/SismoAlerta";
import { radioFrente } from "../lib/tiempos";
import { ciudadMasCercana } from "../lib/ubicacion";
import { Icon } from "../components/Icon";
import { Mapa } from "../components/Mapa";
import { Cinta } from "../components/Cinta";
import { PASOS_PROTECCION, Pictograma } from "../components/Pictograma";
import { Aparecer, EstadoConexion, NumeroAnimado, Tarjeta, fmt, nombreLugar } from "../components/ui";

export default function Inicio() {
  const s = useSismo();
  const { alerta, ahora, prefs, ubicacion } = s;
  const frentes = alerta && alerta.fase === "confirmada"
    ? { centro: alerta, p: radioFrente("P", alerta.profKm ?? 100, ahora - alerta.origen), s: radioFrente("S", alerta.profKm ?? 100, ahora - alerta.origen) }
    : null;
  const hora = new Date(ahora * 1000).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "America/Bogota" });
  const cerca = ubicacion ? ciudadMasCercana(ubicacion) : null;

  return (
    <>
      {/* Héroe: el titular, el sismograma real y la llamada a la acción */}
      <section className="container-x pb-10 pt-12 md:pt-20">
        <Aparecer>
          <p className="eyebrow">Pereira · 10 de agosto de 2026 · 07:34:28</p>
          <h1 className="mt-6 font-display text-[clamp(4.25rem,11vw,9.5rem)] font-bold leading-[0.86] tracking-[-0.045em]">
            Doce<br />segundos<span className="text-magma">.</span>
          </h1>
          <p className="mt-6 max-w-2xl font-display text-[clamp(1.25rem,2.4vw,1.9rem)] font-medium leading-snug text-hueso/80">
            Es el tiempo que Pereira habría tenido para protegerse antes de la sacudida fuerte, si alguien hubiera avisado.
          </p>
        </Aparecer>
        <Aparecer retraso={0.15} className="mt-12 md:mt-16">
          <Cinta />
        </Aparecer>
        <Aparecer retraso={0.25} className="mt-14 grid gap-8 border-t border-hueso/10 pt-10 md:grid-cols-[1.2fr_1fr] md:items-end">
          <p className="muted max-w-xl text-[18px] leading-relaxed">
            SismoAlerta escucha 137 estaciones sismológicas. Cuando la onda P, la rápida y suave, toca la primera, el sistema
            decide en un segundo y avisa a su teléfono antes de que llegue la onda S, la que derrumba.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row md:justify-end">
            {s.alertasActivas ? (
              <button type="button" className="btn-onda" onClick={s.abrirActivacion}><Icon nombre="check" />Alertas activas</button>
            ) : (
              <button type="button" className="btn" onClick={s.abrirActivacion}><Icon nombre="volumen" />Activar alertas</button>
            )}
            <Link to="/10-de-agosto" className="btn-o"><Icon nombre="play" className="h-4 w-4" />Revivir el 10 de agosto</Link>
          </div>
        </Aparecer>
      </section>

      {/* Red en vivo */}
      <section className="container-x py-14">
        <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
          <Aparecer>
            <div className="card overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hueso/10 px-4 py-3">
                <p className="label">Red sismológica · ahora</p>
                <EstadoConexion detallado />
              </div>
              <div className="relative">
                <Mapa epicentro={alerta?.fase === "confirmada" ? alerta : null} frentes={frentes} ciudad={prefs.ciudad} usuario={ubicacion} className="max-h-[620px]" />
                <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1.5 rounded-md bg-noche/80 p-2.5 text-[13px] backdrop-blur">
                  <span className="flex items-center gap-2"><svg viewBox="-6 -6 12 12" className="h-3 w-3"><path d="M0 -5 L4.5 3 L-4.5 3Z" fill="#F2EEE6" fillOpacity=".5" /></svg>Estación sismológica</span>
                  <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-hueso" />Ciudad</span>
                  {ubicacion && <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-onda" />Usted</span>}
                </div>
              </div>
            </div>
          </Aparecer>
          <Aparecer retraso={0.08} className="flex flex-col gap-5">
            <div className="card">
              <p className="label">Su teléfono</p>
              <p className="mt-3 font-display text-[26px] font-semibold leading-tight">
                {s.alertasActivas ? "Listo para avisarle." : "Todavía no sonará."}
              </p>
              <ul className="mt-4 space-y-2.5 text-[15px]">
                <Linea ok={s.alertasActivas} si="Sonido activo" no="Sonido sin activar" />
                <Linea ok={!!ubicacion} si={`Ubicación: a ${Math.round(cerca?.km ?? 0)} km de ${cerca?.ciudad ?? ""}`} no="Sin ubicación (se usa una ciudad)" />
                <Linea ok={s.conexion === "conectado"} si="Conectado al detector" no="Buscando el detector" />
              </ul>
              <p className="muted mt-4 text-[15px]">La cuenta regresiva grande será la de <strong className="text-hueso">{nombreLugar(prefs.ciudad)}</strong>.</p>
              <button type="button" className={s.alertasActivas ? "btn-o mt-5 w-full" : "btn mt-5 w-full"} onClick={s.abrirActivacion}>
                <Icon nombre={s.alertasActivas ? "ajustes" : "volumen"} />{s.alertasActivas ? "Cambiar" : "Activar alertas"}
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-hueso/10 bg-hueso/10">
              {[
                ["Estaciones", s.estaciones === null ? "–" : String(s.estaciones)],
                ["Datos llegan a", s.latenciaDatos === null ? "–" : `${fmt(s.latenciaDatos)} s`],
                ["Hora del detector", s.sincronizado ? hora : "–"],
                ["Su reloj", s.sincronizado ? `${s.desfaseReloj >= 0 ? "−" : "+"}${fmt(Math.abs(s.desfaseReloj), 1)} s` : "–"],
              ].map(([k, v]) => (
                <div key={k} className="bg-noche p-4">
                  <dt className="label">{k}</dt>
                  <dd className="dato mt-1 text-[20px]">{v}</dd>
                </div>
              ))}
            </dl>
          </Aparecer>
        </div>
      </section>

      {/* Cifras */}
      <section className="border-y border-hueso/10 bg-basalto/30">
        <div className="container-x grid grid-cols-2 gap-y-8 py-12 md:grid-cols-5">
          {[
            { v: 137, d: 0, s: "", t: "estaciones reales del SGC y EarthScope" },
            { v: 16.2, d: 1, s: " s", t: "primera alerta tras el inicio del sismo" },
            { v: 12.5, d: 1, s: " s", t: "de aviso en Pereira, medido en AWS" },
            { v: 0, d: 0, s: "", t: "falsas alarmas en la prueba en la nube" },
            { v: 0.1, d: 1, s: " s", t: "del detector a su teléfono" },
          ].map((c) => (
            <div key={c.t} className="px-2">
              <NumeroAnimado valor={c.v} decimales={c.d} sufijo={c.s} className="dato block text-[clamp(2rem,4vw,2.75rem)] text-hueso" />
              <p className="muted mt-1 text-[14px] leading-snug">{c.t}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Qué hacer */}
      <section className="container-x py-20">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.4fr] lg:items-center">
          <Aparecer>
            <p className="eyebrow">Cuando suene</p>
            <h2 className="h-section mt-3">No corra. Protéjase donde está.</h2>
            <p className="muted mt-4 text-[17px]">
              En doce segundos no alcanza a bajar escaleras, pero sí a llegar al piso y meterse bajo una mesa firme.
              La mayoría de heridas en un sismo vienen de caídas y objetos que vuelan.
            </p>
            <Link to="/que-hacer" className="btn-o mt-6"><Icon nombre="escudo" />Guía completa</Link>
          </Aparecer>
          <ol className="grid grid-cols-3 gap-3">
            {PASOS_PROTECCION.map((p, i) => (
              <Aparecer key={p.accion} retraso={i * 0.08}>
                <li className="flex h-full flex-col items-center rounded-2xl border border-hueso/10 bg-basalto/40 px-2 pb-5 pt-4 text-center sm:px-4">
                  <span className="self-start font-mono text-[13px] text-magma">0{i + 1}</span>
                  <Pictograma accion={p.accion} className="h-20 w-20 sm:h-32 sm:w-32" />
                  <h3 className="mt-2 text-[18px] sm:text-[24px]">{p.titulo}</h3>
                  <p className="muted mt-1 hidden text-[14px] sm:block">{p.texto}</p>
                </li>
              </Aparecer>
            ))}
          </ol>
        </div>
      </section>

      {/* Probar */}
      <section className="container-x pb-20">
        <Aparecer>
          <div className="card franjas relative overflow-hidden border-magma/30 p-8 md:p-12">
            <div className="grid gap-8 md:grid-cols-[1.3fr_1fr] md:items-center">
              <div>
                <p className="eyebrow">Pruébelo ahora</p>
                <h2 className="h-section mt-3">Escuche cómo suena una alerta.</h2>
                <p className="mt-4 max-w-xl text-[17px] text-hueso/80">
                  La simulación reproduce en su teléfono, segundo a segundo, lo que el sistema habría enviado el 10 de agosto:
                  primero la alerta preliminar, luego la confirmación. Nadie más la recibe.
                </p>
              </div>
              <div className="flex flex-col gap-3">
                {s.simulando ? (
                  <button type="button" className="btn-o bg-noche" onClick={s.detenerSimulacion}><Icon nombre="pausa" className="h-4 w-4" />Detener simulación</button>
                ) : (
                  <button type="button" className="btn" onClick={() => { if (!s.alertasActivas) s.activarAlertas(); s.simular(); }}>
                    <Icon nombre="sirena" />Probar alerta en este teléfono
                  </button>
                )}
                <p className="text-center text-[13px] text-hueso/60">Suba el volumen. Dura unos 30 segundos.</p>
              </div>
            </div>
          </div>
        </Aparecer>
      </section>

      {/* Historial de la sesión */}
      {s.registro.length > 0 && (
        <section className="container-x pb-16">
          <p className="label">Alertas recibidas en esta sesión</p>
          <ul className="mt-4 divide-y divide-hueso/10 rounded-xl border border-hueso/10">
            {s.registro.slice(0, 8).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <span className="flex items-center gap-3">
                  <Icon nombre={a.fase === "cancelada" ? "check" : "alerta"} className={a.fase === "cancelada" ? "text-onda" : "text-magma"} />
                  <span>
                    <span className="font-semibold">{a.fase === "cancelada" ? "Cancelada" : a.magnitud ? `M ${fmt(a.magnitud)}` : "Preliminar"}</span>
                    <span className="muted"> · {a.nEstaciones} estaciones · {a.historial.length} versiones{a.prueba ? " · simulación" : ""}</span>
                  </span>
                </span>
                <span className="font-mono text-[13px] text-hueso/55">
                  {new Date(a.recibidaEn * 1000).toLocaleTimeString("es-CO", { hour12: false, timeZone: "America/Bogota" })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Cierre */}
      <section className="container-x pb-10">
        <Aparecer>
          <Tarjeta className="grid gap-8 p-8 md:grid-cols-[1.4fr_1fr] md:items-center md:p-12">
            <div>
              <p className="eyebrow-onda">Reconstrucción con datos reales</p>
              <h2 className="h-section mt-3">Vea el sismo como lo vio el sistema.</h2>
              <p className="muted mt-4 max-w-2xl text-[17px]">
                Las 137 estaciones encendiéndose una a una, los frentes de onda cruzando el Eje Cafetero y la cuenta regresiva
                de cada ciudad, segundo a segundo.
              </p>
            </div>
            <Link to="/10-de-agosto" className="btn justify-self-start md:justify-self-end"><Icon nombre="play" className="h-4 w-4" />Ver la reconstrucción</Link>
          </Tarjeta>
        </Aparecer>
      </section>
    </>
  );
}

function Linea({ ok, si, no }: { ok: boolean; si: string; no: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${ok ? "bg-onda text-noche" : "border border-hueso/25 text-hueso/40"}`}>
        <Icon nombre={ok ? "check" : "cerrar"} className="h-3.5 w-3.5" />
      </span>
      <span className={ok ? "text-hueso" : "text-hueso/60"}>{ok ? si : no}</span>
    </li>
  );
}
