import { useEffect, useState } from "react";
import { activarNotificaciones, configuradas, desactivarNotificaciones, estadoNotificaciones, type EstadoNotif } from "../lib/notificaciones";
import { Icon } from "./Icon";

/** Notificaciones con la app cerrada: estado, activar y desactivar. */
export function PanelNotificaciones() {
  const [estado, setEstado] = useState<EstadoNotif | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(false);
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
        simulacro de la charla. Con la app abierta, la alerta suena dentro de la app.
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
    </div>
  );
}
