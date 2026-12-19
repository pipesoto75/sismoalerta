import { useEffect, useMemo, useState } from "react";
import estacionesDatos from "../data/estaciones.json";
import { cargarIndice } from "../lib/sismogramas";
import { sismogramaSintetico } from "../lib/sintetico";
import { tieneDatosVivo } from "../lib/vivoSismograma";
import { Sismograma, type FuenteSismograma } from "./Sismograma";

export interface EscenarioVisor { id: string; lat: number; lon: number; prof: number; mag: number; origen: number; nombre?: string; repeticion?: string }
const ESTACIONES = estacionesDatos as { id: string; lat: number; lon: number }[];
import { SismogramaVivo } from "./SismogramaVivo";

/**
 * Qué se ve al abrir el sismograma de una estación:
 *  - durante la repetición del 10 de agosto, el registro real de ese día (prolongado con su ruido de fondo), que
 *    avanza con la repetición; las estaciones sin registro muestran el sintético de ese sismo;
 *  - durante una simulación, el sismograma sintético de ese sismo en esa estación, que avanza con la simulación;
 *  - en cualquier otro momento, la señal en vivo si la estación es pública;
 *  - si la estación no publica sus datos, un aviso (y, si existe, su registro del 10 de agosto).
 */
export function VisorEstacion({ id, t, escenario, onCerrar }: { id: string; t: number | null; escenario: EscenarioVisor | null; onCerrar: () => void }) {
  const repeticion = !!escenario?.repeticion;
  const [registrada, setRegistrada] = useState<boolean | null>(null);
  const [verRegistro, setVerRegistro] = useState(false);
  useEffect(() => {
    let vivo = true;
    setVerRegistro(false);
    cargarIndice().then((i) => vivo && setRegistrada(id in i.est)).catch(() => vivo && setRegistrada(false));
    return () => { vivo = false; };
  }, [id]);

  // sismograma sintético del sismo simulado (o de la repetición, para estaciones sin registro de ese día)
  const est = ESTACIONES.find((e) => e.id === id);
  const sintetico = useMemo<FuenteSismograma | null>(() => {
    if (!escenario || !est) return null;
    const r = sismogramaSintetico(id, est, escenario);
    const mag = escenario.mag.toFixed(1).replace(".", ",");
    return {
      traza: r.traza, meta: r.meta, origenUnix: escenario.origen, unidad: "µm/s",
      titulo: `Sismograma simulado · M ${mag} a ${Math.round(escenario.prof)} km de profundidad`,
      nota: "Sismograma sintético calculado en su teléfono (método estocástico: fuente de Brune, atenuación con la distancia y tiempos de viaje IASP91; amplitud según la misma ecuación de la alerta). Es una aproximación para visualizar el sismo simulado, no un registro.",
    };
  }, [id, escenario?.id, escenario?.lat, escenario?.lon, escenario?.prof, escenario?.mag, escenario?.origen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (escenario && !repeticion && sintetico) {
    return <Sismograma id={id} t={t} onCerrar={onCerrar} fuente={sintetico} />;
  }
  if (repeticion && registrada === false && sintetico) {
    return <Sismograma id={id} t={t} onCerrar={onCerrar} fuente={{ ...sintetico, titulo: "Sin registro de esta estación el 10 de agosto · sismograma simulado de ese sismo" }} />;
  }
  if (repeticion && registrada === null) return <div className="flex h-full items-center justify-center bg-noche text-[13.5px] text-hueso/55">Cargando…</div>;
  if (repeticion || verRegistro) {
    return (
      <div className="flex h-full flex-col">
        {verRegistro && !repeticion && (
          <button type="button" onClick={() => setVerRegistro(false)} className="border-b border-borde bg-noche px-4 py-1.5 text-left text-[12.5px] text-onda hover:underline">
            ← Volver {tieneDatosVivo(id) ? "a la señal en vivo" : ""}
          </button>
        )}
        <div className="min-h-0 flex-1"><Sismograma id={id} t={repeticion ? t : null} onCerrar={onCerrar} /></div>
      </div>
    );
  }
  if (tieneDatosVivo(id)) return <SismogramaVivo id={id} onCerrar={onCerrar} onVerRegistro={registrada ? () => setVerRegistro(true) : undefined} />;

  return (
    <div className="flex h-full flex-col bg-noche">
      <div className="flex items-center gap-3 border-b border-borde px-4 py-2.5">
        <p className="mr-auto font-mono text-[15px] font-medium">{id}</p>
        <button type="button" onClick={onCerrar} className="flex h-8 w-8 items-center justify-center rounded-md border border-borde text-hueso/60 hover:text-hueso" aria-label="Cerrar sismograma">✕</button>
      </div>
      <div className="delgado min-h-0 flex-1 overflow-y-auto p-5">
        <div className="max-w-xl">
          <p className="text-[16px] font-semibold">Esta estación no tiene datos públicos en tiempo real</p>
          <p className="mt-2 text-[14.5px] leading-relaxed text-hueso/70">
            {id.startsWith("CM.")
              ? "Es una estación de la Red Sismológica Nacional del Servicio Geológico Colombiano, que hoy no publica su señal en tiempo real para aplicaciones externas. Solicitamos al SGC, mediante derecho de petición, acceso a los datos de su red; con ese acceso, esta estación se vería aquí en vivo y alimentaría la alerta."
              : "Esta red no publica su señal en tiempo real para aplicaciones externas, así que no se puede mostrar en vivo."}
          </p>
          <p className="mt-2 text-[13.5px] text-hueso/50">En el mapa, las estaciones con triángulo hueco son las que no tienen señal pública en vivo.</p>
          {registrada && (
            <button type="button" onClick={() => setVerRegistro(true)} className="btn-o mt-4">Ver su registro del 10 de agosto</button>
          )}
        </div>
      </div>
    </div>
  );
}
