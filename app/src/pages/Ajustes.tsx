import { useSismo, URL_WS } from "../hooks/SismoAlerta";
import { CIUDADES } from "../lib/tipos";
import { detenerSirenaMp3, sirenaMp3 } from "../lib/sonido";
import { ciudadMasCercana } from "../lib/ubicacion";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Aparecer, EstadoConexion, Interruptor, fmt } from "../components/ui";
import { PanelNotificaciones } from "../components/PanelNotificaciones";

export default function Ajustes() {
  const s = useSismo();
  return (
    <section className="container-x max-w-3xl pb-10 pt-10 md:pt-14">
      <Aparecer>
        <p className="eyebrow">Ajustes</p>
        <h1 className="h-section mt-3">Prepare este teléfono</h1>
        <p className="muted mt-3 text-[17px]">Las preferencias se guardan solo en este dispositivo. SismoAlerta no pide registro ni guarda datos suyos.</p>
      </Aparecer>

      <div className="mt-10 space-y-10">
        <div>
          <h2 className="text-[22px]">1. Active las alertas</h2>
          <p className="muted mt-1 text-[15px]">Se activan una vez y quedan guardadas en este teléfono; no tiene que volver a activarlas. Si instala la app en la pantalla de inicio, el sonido queda listo apenas la abre. En el navegador, por seguridad, el sonido se habilita con su primer toque en la página. Mantenga la página abierta: con la pantalla apagada algunos teléfonos pausan la conexión.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {s.alertasActivas ? (
              <>
                <span className="tag-onda"><Icon nombre="check" className="h-4 w-4" />Alertas activas (se recuerdan al volver)</span>
                <button type="button" className="text-[13.5px] text-hueso/55 underline underline-offset-4 hover:text-hueso" onClick={s.desactivarAlertas}>Desactivar</button>
              </>
            ) : (
              <button type="button" className="btn" onClick={s.activarAlertas}><Icon nombre="volumen" />Activar sonido</button>
            )}
            <span className={s.pantallaEncendida ? "tag-onda" : "tag"}>
              <Icon nombre="pantalla" className="h-4 w-4" />{s.pantallaEncendida ? "Pantalla siempre encendida" : "Pantalla: normal"}
            </span>
          </div>
          <PanelNotificaciones />
        </div>

        <div>
          <h2 className="text-[22px]">2. Dónde está</h2>
          <p className="muted mt-1 text-[15px]">Con su ubicación, la cuenta regresiva se calcula para su punto exacto, con la misma prudencia que la de las ciudades. Se guarda solo en este teléfono, redondeada a unos 100 m.</p>
          <div className="mt-4 rounded-md border border-hueso/10 p-4">
            {s.ubicacion ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-3">
                  <Icon nombre="ubicacion" className="h-6 w-6 text-onda" />
                  <span>
                    <span className="block font-semibold">Ubicación lista</span>
                    <span className="muted block text-[14px]">a {Math.round(ciudadMasCercana(s.ubicacion).km)} km de {ciudadMasCercana(s.ubicacion).ciudad} · {s.ubicacion.lat.toFixed(3)}, {s.ubicacion.lon.toFixed(3)}</span>
                  </span>
                </span>
                <span className="flex gap-2">
                  <button type="button" className="btn-o min-h-[44px] px-3 py-2 text-[14px]" onClick={s.pedirUbicacion}>Actualizar</button>
                  <button type="button" className="btn-o min-h-[44px] px-3 py-2 text-[14px]" onClick={s.olvidarUbicacion}>Borrar</button>
                </span>
              </div>
            ) : (
              <>
                <button type="button" className="btn-onda" onClick={s.pedirUbicacion} disabled={s.estadoUbicacion === "buscando"}>
                  <Icon nombre="ubicacion" />{s.estadoUbicacion === "buscando" ? "Buscando…" : "Usar mi ubicación"}
                </button>
                {s.estadoUbicacion === "denegada" && <p className="mt-2 text-[14px] text-magma">El navegador no dio permiso. Habilítelo en la configuración del sitio (el candado junto a la dirección) o elija una ciudad.</p>}
                {s.estadoUbicacion === "fuera" && <p className="mt-2 text-[14px] text-magma">Su ubicación está fuera de Colombia. Elija una ciudad.</p>}
                {s.estadoUbicacion === "no-disponible" && <p className="mt-2 text-[14px] text-magma">No se pudo obtener la ubicación. Elija una ciudad.</p>}
              </>
            )}
          </div>
          <p className="label mt-6">La cuenta grande será la de</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Lugar de la cuenta regresiva">
            {(s.ubicacion ? (["Mi ubicación", ...CIUDADES] as const) : CIUDADES).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={s.prefs.ciudad === c} onClick={() => s.cambiarPrefs({ ciudad: c })}
                className={`flex min-h-[56px] items-center justify-between rounded-lg border px-4 text-left font-semibold transition ${s.prefs.ciudad === c ? "border-magma bg-magma/10" : "border-hueso/15 hover:border-hueso/35"}`}>
                <span className={c === "Mi ubicación" ? "text-onda" : ""}>{c}</span>
                {s.prefs.ciudad === c && <Icon nombre="check" className="h-5 w-5 text-magma" />}
              </button>
            ))}
          </div>
          <div className="mt-4">
            <Interruptor icono="mapa" activo={s.prefs.compartir} onCambio={(v) => s.cambiarPrefs({ compartir: v })}
              etiqueta="Aparecer en el mapa del presentador"
              descripcion="Si el navegador permite la ubicación: un punto aproximado (a unos 5 km) en el panel de la charla, sin nombre ni número. Se borra en 3 horas." />
            <p className="mt-2 text-[13px] text-hueso/50">Más detalles en la <Link to="/privacidad" className="underline underline-offset-2 hover:text-magma">política de privacidad</Link>.</p>
          </div>
        </div>

        <div>
          <h2 className="text-[22px]">3. Cómo quiere que le avise</h2>
          <div className="mt-4 space-y-2">
            <Interruptor icono="sirena" etiqueta="Sirena" descripcion="La alerta sísmica suena hasta que usted la silencie." activo={s.prefs.sonido} onCambio={(v) => s.cambiarPrefs({ sonido: v })} />
            <button type="button" className="btn-o w-full" onClick={async () => { if (!s.alertasActivas) await s.activarAlertas(); sirenaMp3(); setTimeout(detenerSirenaMp3, 4000); }}>
              <Icon nombre="volumen" className="h-4 w-4" />Escuchar la sirena 4 segundos
            </button>
            <Interruptor icono="vibrar" etiqueta="Vibración" descripcion="En teléfonos que lo permiten." activo={s.prefs.vibracion} onCambio={(v) => s.cambiarPrefs({ vibracion: v })} />
            <Interruptor icono="voz" etiqueta="Voz" descripcion="Dice cuántos segundos quedan y qué hacer." activo={s.prefs.voz} onCambio={(v) => s.cambiarPrefs({ voz: v })} />
          </div>
        </div>

        <div>
          <h2 className="text-[22px]">4. Pruebe que todo suena</h2>
          <p className="muted mt-1 text-[15px]">Simula en este teléfono la alerta del 10 de agosto. Nadie más la recibe.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {s.simulacroPanel ? (
              <p className="text-[14px] text-hueso/70">Hay un simulacro del panel en curso; pruebe cuando termine.</p>
            ) : s.simulando ? (
              <button type="button" className="btn-o" onClick={s.detenerSimulacion}><Icon nombre="pausa" className="h-4 w-4" />Detener simulación</button>
            ) : (
              <button type="button" className="btn" onClick={() => { if (!s.alertasActivas) s.activarAlertas(); s.simular(); }}><Icon nombre="sirena" />Probar alerta</button>
            )}
          </div>
        </div>

        <div>
          <h2 className="text-[22px]">Conexión</h2>
          <dl className="mt-4 divide-y divide-hueso/10 rounded-md border border-hueso/10 text-[15px]">
            {[
              ["Estado", <EstadoConexion key="e" />],
              ["Estaciones en vivo", s.estaciones ?? "–"],
              ["Latencia de los datos", s.latenciaDatos === null ? "–" : `${fmt(s.latenciaDatos, 2)} s`],
              ["Diferencia de su reloj", s.sincronizado ? `${fmt(-s.desfaseReloj, 2)} s` : "–"],
              ["Servidor", <span key="u" className="break-all font-mono text-[13px]">{URL_WS}</span>],
            ].map(([k, v]) => (
              <div key={String(k)} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <dt className="text-hueso/65">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <button type="button" className="btn-o mt-4" onClick={s.reconectar}><Icon nombre="reinicio" className="h-4 w-4" />Reconectar</button>
        </div>
      </div>
    </section>
  );
}
