// Pictogramas de la respuesta a un sismo: agáchese (a cuatro patas), cúbrase (bajo una mesa firme, brazo sobre la
// cabeza) y sujétese (una mano agarrada a la pata de la mesa). Figura en hueso, mesa y suelo en magma.
const H = "#F2EEE6", M = "#FF5533";

type Trazo = [number, [number, number][]];
function Figura({ cabeza, trazos }: { cabeza: [number, number, number]; trazos: Trazo[] }) {
  return (
    <>
      <circle cx={cabeza[0]} cy={cabeza[1]} r={cabeza[2]} fill={H} />
      {trazos.map(([w, p], i) => (
        <path key={i} d={"M" + p.map(([x, y]) => `${x} ${y}`).join(" L")} fill="none" stroke={H} strokeWidth={w}
          strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </>
  );
}

const Suelo = () => <path d="M12 106 H108" stroke={M} strokeWidth="3" strokeLinecap="round" />;
const Mesa = () => (
  <>
    <rect x="14" y="60" width="92" height="7" rx="2" fill={M} />
    <path d="M22 67 V105 M98 67 V105" stroke={M} strokeWidth="5" strokeLinecap="round" />
  </>
);

export type Accion = "agacharse" | "cubrirse" | "sujetarse";

export function Pictograma({ accion, className = "h-20 w-20", animado = false }: { accion: Accion; className?: string; animado?: boolean }) {
  return (
    <svg viewBox="6 24 108 86" className={className} aria-hidden="true">
      <Suelo />
      {accion === "agacharse" && (
        <>
          <path d="M20 34 q-6 8 0 16 M12 30 q-8 12 0 24 M100 34 q6 8 0 16 M108 30 q8 12 0 24" fill="none" stroke={M}
            strokeWidth="3" strokeLinecap="round" className={animado ? "animate-latido" : undefined} />
          <Figura cabeza={[30, 60, 9.5]} trazos={[[13, [[42, 66], [76, 70]]], [9, [[44, 68], [40, 100]]], [10, [[76, 70], [74, 101], [98, 102]]]]} />
        </>
      )}
      {accion === "cubrirse" && (
        <>
          <Mesa />
          <Figura cabeza={[44, 94, 7.5]} trazos={[[12, [[76, 86], [54, 90]]], [9, [[76, 86], [72, 101], [90, 102]]], [7, [[55, 89], [44, 80], [35, 90]]]]} />
        </>
      )}
      {accion === "sujetarse" && (
        <>
          <Mesa />
          <Figura cabeza={[44, 94, 7.5]} trazos={[[12, [[76, 86], [54, 90]]], [9, [[76, 86], [72, 101], [90, 102]]],
            [7, [[54, 88], [44, 81], [36, 91]]], [7, [[58, 87], [40, 80], [25, 80]]]]} />
          <circle cx="23" cy="80" r="4" fill={H} />
        </>
      )}
    </svg>
  );
}

export const PASOS_PROTECCION: { accion: Accion; titulo: string; texto: string }[] = [
  { accion: "agacharse", titulo: "Agáchese", texto: "Al piso, antes de que el piso lo tumbe." },
  { accion: "cubrirse", titulo: "Cúbrase", texto: "Bajo una mesa firme; proteja cabeza y cuello." },
  { accion: "sujetarse", titulo: "Sujétese", texto: "Agárrese de la mesa hasta que pare." },
];
