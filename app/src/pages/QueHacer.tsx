import { useState } from "react";
import { Icon, type NombreIcono } from "../components/Icon";
import { PASOS_PROTECCION, Pictograma } from "../components/Pictograma";
import { Aparecer, Encabezado, Tarjeta } from "../components/ui";

const DETALLE: Record<string, string> = {
  agacharse: "Póngase de rodillas antes de que el suelo lo tumbe. Así no se cae y todavía puede moverse.",
  cubrirse: "Métase bajo una mesa firme y proteja cabeza y cuello. Si no hay, junto a una pared interior, lejos de ventanas.",
  sujetarse: "Agárrese de una pata de la mesa y muévase con ella hasta que pare la sacudida.",
};

const SITUACIONES: { i: NombreIcono; t: string; d: string }[] = [
  { i: "cama", t: "En la cama", d: "Quédese ahí. Cúbrase la cabeza con la almohada y espere a que pase." },
  { i: "silla", t: "En silla de ruedas", d: "Frene las ruedas, inclínese hacia adelante y cúbrase la cabeza con los brazos: bloquee, cúbrase, sujétese." },
  { i: "calle", t: "En la calle", d: "Aléjese de fachadas, postes, cables y vidrios. Si no puede, agáchese y cúbrase la cabeza." },
  { i: "carro", t: "Manejando", d: "Oríllese con cuidado, lejos de puentes y postes. Quédese dentro con el cinturón puesto." },
  { i: "escalera", t: "En un edificio alto", d: "No use el ascensor ni corra a las escaleras durante la sacudida. Protéjase donde está." },
  { i: "puerta", t: "Cerca de la salida", d: "Si está en una casa de un piso y la salida es inmediata y despejada, salga a un espacio abierto. Si duda, quédese y protéjase." },
];

const DESPUES: { i: NombreIcono; t: string; d: string }[] = [
  { i: "botiquin", t: "Revise heridos", d: "Empiece por usted. No mueva a alguien gravemente herido salvo peligro inmediato." },
  { i: "gas", t: "Huela antes de encender", d: "Si huele a gas, no prenda luces ni fósforos. Cierre el registro y salga." },
  { i: "puerta", t: "Salga con calma", d: "Si la estructura está dañada, evacúe por las escaleras, sin correr, al punto de encuentro." },
  { i: "mensaje", t: "Escriba, no llame", d: "Los mensajes de texto saturan menos la red que las llamadas. Deje la línea para emergencias." },
  { i: "alerta", t: "Espere réplicas", d: "Pueden venir sismos más pequeños. Vuelva a agacharse, cubrirse y sujetarse cada vez." },
  { i: "radio", t: "Infórmese bien", d: "Siga solo canales oficiales: SGC, UNGRD y la alcaldía. Las cadenas de WhatsApp suelen ser falsas." },
];

const MOCHILA: { id: string; i: NombreIcono; t: string }[] = [
  { id: "agua", i: "agua", t: "Agua: 3 litros por persona" },
  { id: "comida", i: "comida", t: "Comida que no se dañe, para 3 días" },
  { id: "linterna", i: "linterna", t: "Linterna y pilas de repuesto" },
  { id: "radio", i: "radio", t: "Radio de pilas o de manivela" },
  { id: "botiquin", i: "botiquin", t: "Botiquín y medicamentos personales" },
  { id: "pito", i: "pito", t: "Pito para pedir ayuda" },
  { id: "documentos", i: "documento", t: "Copias de documentos en bolsa plástica" },
  { id: "bateria", i: "bateria", t: "Batería externa cargada" },
  { id: "dinero", i: "dinero", t: "Algo de efectivo en billetes pequeños" },
  { id: "familia", i: "familia", t: "Plan familiar: punto de encuentro y un contacto fuera de la ciudad" },
];

function leerMochila(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem("sismoalerta.mochila") ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function QueHacer() {
  const [listos, setListos] = useState<string[]>(leerMochila);
  const alternar = (id: string) => {
    const n = listos.includes(id) ? listos.filter((x) => x !== id) : [...listos, id];
    setListos(n);
    try { localStorage.setItem("sismoalerta.mochila", JSON.stringify(n)); } catch { /* modo privado */ }
  };
  const avance = Math.round((listos.length / MOCHILA.length) * 100);

  return (
    <>
      <section className="container-x pb-6 pt-10 md:pt-14">
        <Aparecer>
          <p className="eyebrow">Cuando suena la alerta</p>
          <h1 className="h-hero mt-4 max-w-4xl">Doce segundos alcanzan si ya sabe qué hacer.</h1>
          <p className="muted mt-5 max-w-3xl text-[18px]">
            No hay tiempo para pensar ni para salir corriendo de un edificio. La respuesta tiene que ser automática:
            agáchese, cúbrase y sujétese. Practíquela hoy con su familia.
          </p>
        </Aparecer>
      </section>

      <section className="container-x py-10">
        <ol className="grid gap-4 md:grid-cols-3">
          {PASOS_PROTECCION.map((p, i) => (
            <Aparecer key={p.accion} retraso={i * 0.08}>
              <li className="list-none">
                <Tarjeta className="h-full p-6">
                  <div className="flex items-start justify-between">
                    <span className="dato text-[15px] text-magma">0{i + 1}</span>
                  </div>
                  <Pictograma accion={p.accion} className="mx-auto h-40 w-52" animado={i === 0} />
                  <h2 className="mt-2 text-[30px]">{p.titulo}</h2>
                  <p className="muted mt-2 text-[16px]">{DETALLE[p.accion]}</p>
                </Tarjeta>
              </li>
            </Aparecer>
          ))}
        </ol>
      </section>

      <section className="container-x py-12">
        <Encabezado eyebrow="Depende de dónde esté" titulo="Si no hay una mesa cerca" />
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SITUACIONES.map((s, i) => (
            <Aparecer key={s.t} retraso={i * 0.04}>
              <li className="flex h-full gap-4 rounded-xl border border-hueso/10 p-5">
                <Icon nombre={s.i} className="mt-0.5 h-7 w-7 shrink-0 text-onda" />
                <span><span className="block font-semibold">{s.t}</span><span className="muted mt-1 block text-[15px]">{s.d}</span></span>
              </li>
            </Aparecer>
          ))}
        </ul>
      </section>

      <section className="container-x py-12">
        <Encabezado eyebrow="Cuando para la sacudida" titulo="Después del sismo" />
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DESPUES.map((s, i) => (
            <Aparecer key={s.t} retraso={i * 0.04}>
              <li className="flex h-full gap-4 rounded-xl border border-hueso/10 p-5">
                <Icon nombre={s.i} className="mt-0.5 h-7 w-7 shrink-0 text-magma" />
                <span><span className="block font-semibold">{s.t}</span><span className="muted mt-1 block text-[15px]">{s.d}</span></span>
              </li>
            </Aparecer>
          ))}
        </ul>
      </section>

      <section className="container-x py-12">
        <Encabezado eyebrow="Prepárese hoy" titulo="Su mochila de emergencia">
          Marque lo que ya tiene. Se guarda solo en este teléfono.
        </Encabezado>
        <div className="card mt-8">
          <div className="flex items-center justify-between gap-4">
            <p className="font-semibold">{listos.length} de {MOCHILA.length} listos</p>
            <span className="dato text-[22px] text-onda">{avance} %</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-hueso/10" role="progressbar" aria-valuenow={avance} aria-valuemin={0} aria-valuemax={100} aria-label="Avance de la mochila">
            <div className="h-full rounded-full bg-onda transition-all duration-500" style={{ width: `${avance}%` }} />
          </div>
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {MOCHILA.map((m) => {
              const ok = listos.includes(m.id);
              return (
                <li key={m.id}>
                  <button type="button" role="checkbox" aria-checked={ok} onClick={() => alternar(m.id)}
                    className={`flex min-h-[56px] w-full items-center gap-3 rounded-lg border p-3 text-left transition ${ok ? "border-onda/50 bg-onda/5" : "border-hueso/10 hover:border-hueso/25"}`}>
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${ok ? "border-onda bg-onda text-noche" : "border-hueso/30"}`}>
                      {ok && <Icon nombre="check" className="h-4 w-4" />}
                    </span>
                    <Icon nombre={m.i} className="h-5 w-5 shrink-0 text-hueso/60" />
                    <span className={ok ? "text-hueso" : "text-hueso/80"}>{m.t}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="mt-6 text-[14px] text-hueso/55">
          Recomendaciones generales basadas en las guías de la Unidad Nacional para la Gestión del Riesgo de Desastres (UNGRD)
          y la campaña internacional «Agáchate, cúbrete y sujétate». Ante una emergencia, siga las indicaciones de las
          autoridades locales. Línea de emergencias: 123.
        </p>
      </section>
    </>
  );
}
