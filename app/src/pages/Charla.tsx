import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { useSismo } from "../hooks/SismoAlerta";
import { Icon } from "../components/Icon";
import { Marca } from "../components/Logo";
import { EstadoConexion } from "../components/ui";

/** Pantalla para proyectar en la charla: QR grande para que el público abra la página y estado en vivo. */
export default function Charla() {
  const { alerta, simular, simulando, simulacroPanel, detenerSimulacion, alertasActivas, activarAlertas } = useSismo();
  const url = typeof window !== "undefined" ? window.location.origin : "";
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#07090D", light: "#F2EEE6" } })
      .then(setQr).catch(() => setQr(""));
  }, [url]);
  const pantallaCompleta = () => document.documentElement.requestFullscreen?.().catch(() => undefined);

  return (
    <section className="relative flex min-h-screen flex-col px-6 py-6 md:px-12 md:py-10">
      <div className="fondo-rejilla pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative flex items-center justify-between gap-4">
        <Link to="/" className="inline-flex items-center gap-3" aria-label="Volver al inicio">
          <Marca className="h-12 w-12" animada />
          <span className="font-display text-[26px] font-bold">Sismo<span className="text-magma">Alerta</span></span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex"><EstadoConexion detallado /></span>
          <button type="button" className="btn-o hidden px-3 md:inline-flex" onClick={pantallaCompleta} aria-label="Pantalla completa"><Icon nombre="expandir" /></button>
        </div>
      </div>

      <div className="relative grid flex-1 items-center gap-10 py-8 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <p className="eyebrow">AWS Student Builder Group UTP · 21 de diciembre de 2026</p>
          <h1 className="mt-5 font-display text-[clamp(3.5rem,10vw,9rem)] font-bold leading-[0.9] tracking-[-0.04em]">
            30 <span className="text-magma">segundos</span>
          </h1>
          <p className="muted mt-6 max-w-2xl text-[clamp(1.1rem,1.8vw,1.6rem)] leading-snug">
            Escanee el código, toque <strong className="text-hueso">Activar alertas</strong> y deje la página abierta.
            En unos minutos su teléfono va a sonar.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {!alertasActivas && <button type="button" className="btn" onClick={activarAlertas}><Icon nombre="volumen" />Activar sonido aquí</button>}
            {simulacroPanel ? null : simulando ? (
              <button type="button" className="btn-o" onClick={detenerSimulacion}><Icon nombre="pausa" className="h-4 w-4" />Detener simulación local</button>
            ) : (
              <button type="button" className="btn-o" onClick={() => simular()}><Icon nombre="sirena" />Simulación solo en esta pantalla</button>
            )}
          </div>
          {alerta && <p className="mt-6 font-mono text-[15px] text-magma">Alerta activa: {alerta.id} v{alerta.version}</p>}
        </div>
        <div className="flex flex-col items-center gap-5">
          <div className="w-full max-w-[420px] rounded-lg bg-hueso p-4">
            {qr ? <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="aspect-square" />}
          </div>
          <p className="break-all text-center font-mono text-[clamp(1rem,1.6vw,1.4rem)]">{url.replace(/^https?:\/\//, "")}</p>
        </div>
      </div>

    </section>
  );
}
