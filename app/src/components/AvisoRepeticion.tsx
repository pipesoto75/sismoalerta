import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSismo } from "../hooks/SismoAlerta";
import { notificacion, vibrar } from "../lib/sonido";
import { Icon } from "./Icon";

/**
 * Cuando el panel de la charla inicia la repetición del 10 de agosto, cada teléfono recibe este aviso a pantalla
 * completa con un sonido de notificación: tapa lo que la persona esté viendo y la lleva al monitor. Se va solo cuando
 * aparece la alerta (que tiene su propia pantalla) o cuando la persona toca el botón.
 */
export function AvisoRepeticion() {
  const s = useSismo();
  const ir = useNavigate();
  const { pathname } = useLocation();
  const [cerrado, setCerrado] = useState<string | null>(null);
  const sonados = useRef<Record<string, number>>({});
  const esc = s.escenario;
  const activo = !!esc && esc.fuente === "panel" && esc.repeticion === "10ago";
  const id = activo ? esc!.id : null;
  const faltan = activo ? Math.ceil(esc!.origen - s.ahora) : 0;
  const visible = activo && cerrado !== id && !s.alerta && faltan > -60;

  // sonido y vibración al llegar, y luego cada 6 s mientras nadie lo atienda (máximo 3 veces)
  useEffect(() => {
    if (!visible || !id) return;
    const sonar = () => {
      const n = (sonados.current[id] ?? 0) + 1;
      if (n > 3) return;
      sonados.current[id] = n;
      if (s.prefs.sonido) notificacion();
      if (s.prefs.vibracion) vibrar([180, 80, 180, 80, 400]);
    };
    if (!sonados.current[id]) sonar();
    const t = setInterval(sonar, 6000);
    return () => clearInterval(t);
  }, [visible, id, s.prefs.sonido, s.prefs.vibracion]);

  if (!visible) return null;
  // el toque sirve además para desbloquear el audio, así la alerta de la repetición sí suena
  const entrar = () => { if (!s.alertasActivas || !s.sonidoListo) void s.activarAlertas(); setCerrado(id); if (pathname !== "/") ir("/"); };

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="titulo-repeticion"
      className="fixed inset-0 z-[58] flex items-center justify-center overflow-y-auto bg-noche/95 p-5 backdrop-blur-sm">
      <div className="pointer-events-none absolute inset-0 animate-[latir_1.6s_ease-in-out_infinite] border-[6px] border-magma" />
      <div className="relative w-full max-w-md text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-magma/70 bg-magma/15 px-3 py-1 font-mono text-[12px] uppercase tracking-[0.14em] text-magma">
          <span className="h-2 w-2 animate-pulse rounded-full bg-magma" />Desde el panel de la charla
        </p>
        <h2 id="titulo-repeticion" className="mt-5 font-display text-[clamp(2rem,9vw,3rem)] font-semibold leading-[1.02]">
          Repetición en curso del <span className="text-magma">10 de agosto</span>
        </h2>
        <p className="mt-3 text-[16px] leading-snug text-hueso/75">
          El sismo de M 7,4 de las 07:34 se va a repetir con los registros reales de las estaciones. Su teléfono recibirá
          la alerta como si fuera esa mañana.
        </p>
        <div className="mt-6 rounded-md border border-borde bg-hueso/[0.04] px-4 py-3">
          {faltan > 0 ? (
            <p className="text-[14px] text-hueso/60">El sismo empieza en
              <span className="dato mt-1 block text-[56px] leading-none text-hueso">{faltan}<span className="text-[24px] text-hueso/50"> s</span></span>
            </p>
          ) : (
            <p className="text-[15px] text-hueso/80">El sismo ya empezó. Las ondas van hacia las estaciones.</p>
          )}
        </div>
        <button type="button" autoFocus onClick={entrar} className="btn-alerta mt-6 w-full text-[17px]">
          <Icon nombre="onda" className="h-5 w-5" />{pathname === "/" ? "Ver la repetición" : "Ir al monitor"}
        </button>
        {!s.sonidoListo && <p className="mt-3 text-[13px] text-hueso/55">Toque el botón para activar el sonido de la alerta.</p>}
      </div>
    </div>
  );
}
