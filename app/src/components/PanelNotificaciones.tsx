import { useEffect, useState } from "react";
import { activarNotificaciones, cambiarUmbralSgc, configuradas, desactivarNotificaciones, estadoNotificaciones, umbralSgc, type EstadoNotif } from "../lib/notificaciones";
import { Icon } from "./Icon";

/** Notificaciones con la app cerrada: estado, activar y desactivar. */
export function PanelNotificaciones() {
  const [estado, setEstado] = useState<EstadoNotif | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(false);
  const [umbral, setUmbral] = useState(umbralSgc);
  useEffect(() => { void estadoNotificaciones().then(setEstado); }, []);
  const hacer = async (f: () => Promise<EstadoNotif>) => {
    setOcupado(true); setError(false);
    try { setEstado(await f()); } catch { setError(true); } finally { setOcupado(false); }
  };
  if (!estado || !configuradas()) return null;
  return (
    <div className="mt-4 rounded-md border border-hueso/10 p-4">
      <p className="font-semibold">Notificaciones con la app cerrada</p>
      <p className="muted mt-1 text-[14.5px]">
        Si cierra SismoAlerta, el teléfono igual le avisa con una notificación y vibración cuando haya una alerta o un
        simulacro de la charla, y cuando el Servicio Geológico Colombiano publique un sismo nuevo (con su lugar,
        magnitud, profundidad y distancia a usted). Con la app abierta, la alerta suena dentro de la app.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {estado === "activas" && (<>
          <span className="tag-onda"><Icon nombre="check" className="h-4 w-4" />Notificaciones activas</span>
          <button type="button" disabled={ocupado} className="text-[13.5px] text-hueso/55 underline underline-offset-4 hover:text-hueso" onClick={() => hacer(desactivarNotificaciones)}>Desactivar</button>
        </>)}
        {estado === "inactivas" && (
          <button type="button" disabled={ocupado} className="btn-o" onClick={() => hacer(activarNotificaciones)}>
            <Icon nombre="sirena" className="h-4 w-4" />{ocupado ? "Activando…" : "Permitir notificaciones"}
          </button>
        )}
        {estado === "bloqueadas" && <p className="text-[14px] text-hueso/75">Las notificaciones están bloqueadas para este sitio. Permítalas en la configuración del navegador (el candado junto a la dirección) y vuelva aquí.</p>}
        {estado === "solo-instalada" && <p className="text-[14px] text-hueso/75">En iPhone, las notificaciones funcionan con la app instalada: toque Compartir → «Agregar a pantalla de inicio» y ábrala desde ahí.</p>}
        {estado === "no-soportado" && <p className="text-[14px] text-hueso/75">Este navegador no permite notificaciones de páginas web. Pruebe con Chrome en Android.</p>}
        {error && <p className="w-full text-[13.5px] text-magma">No se pudo activar. Revise su conexión e inténtelo de nuevo.</p>}
      </div>
      <div className="mt-4">
        <p className="text-[14px] text-hueso/75">Avisos de sismos del SGC</p>
        <div className="mt-2 flex w-fit overflow-hidden rounded-md border border-borde" role="group" aria-label="Magnitud mínima de los avisos de sismos">
          {([[0, "Ninguno"], [3, "M 3+"], [4, "M 4+"], [5, "M 5+"]] as const).map(([v, txt]) => (
            <button key={v} type="button" aria-pressed={umbral === v} onClick={() => { setUmbral(v); void cambiarUmbralSgc(v).catch(() => setError(true)); }}
              className={`min-h-[36px] px-3 text-[13.5px] ${umbral === v ? "bg-hueso text-noche" : "text-hueso/65"}`}>{txt}</button>
          ))}
        </div>
        <p className="mt-1.5 text-[12.5px] text-hueso/55">La distancia se calcula en su teléfono con su ubicación o su ciudad; no se envía a ningún lado.</p>
      </div>
    </div>
  );
}
