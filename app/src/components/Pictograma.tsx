// Pictogramas de la respuesta a un sismo, al estilo de la señalización ISO 7010: figura humana de perfil hecha con
// segmentos de grosor proporcional (torso más grueso que las piernas, piernas más gruesas que los brazos), cabeza
// separada del cuerpo y articulaciones dobladas en ángulos naturales. Figura en blanco; mesa y suelo en rojo.
const B = "#F1F1EE", R = "#E5392B";
type P = [number, number];

function Segmentos({ puntos, ancho }: { puntos: P[]; ancho: number }) {
  return <path d={"M" + puntos.map(([x, y]) => `${x} ${y}`).join(" L")} fill="none" stroke={B} strokeWidth={ancho} strokeLinecap="round" strokeLinejoin="round" />;
}

interface Pose { cabeza: P; hombro: P; cadera: P; lomo?: P; rodilla: P; pie: P; brazos: P[][] }

function Figura({ p }: { p: Pose }) {
  const lomo = p.lomo ?? [(p.cadera[0] + p.hombro[0]) / 2, (p.cadera[1] + p.hombro[1]) / 2];
  return (
    <>
      <Segmentos puntos={[p.cadera, p.rodilla, p.pie]} ancho={10.5} />
      <path d={`M${p.cadera[0]} ${p.cadera[1]} Q${lomo[0]} ${lomo[1]} ${p.hombro[0]} ${p.hombro[1]}`} fill="none" stroke={B} strokeWidth={15} strokeLinecap="round" />
      {p.brazos.map((b, i) => <Segmentos key={i} puntos={b} ancho={8} />)}
      <circle cx={p.cabeza[0]} cy={p.cabeza[1]} r={8.2} fill={B} />
    </>
  );
}

const POSES: Record<Accion, Pose> = {
  // a gatas: rodillas y manos en el piso, mirando hacia adelante
  agacharse: { cabeza: [28, 48], hombro: [42, 58], cadera: [72, 60], rodilla: [72, 90], pie: [96, 92], brazos: [[[43, 60], [40, 76], [37, 91]]] },
  // hecho bolita bajo la mesa, un brazo protegiendo cabeza y nuca
  cubrirse: { cabeza: [36, 83], hombro: [49, 77], cadera: [76, 70], lomo: [62, 62], rodilla: [68, 92], pie: [94, 93], brazos: [[[51, 75], [46, 62], [34, 70]]] },
  // igual, con la otra mano agarrada a la pata de la mesa
  sujetarse: { cabeza: [38, 83], hombro: [51, 77], cadera: [78, 70], lomo: [64, 62], rodilla: [70, 92], pie: [96, 93],
    brazos: [[[53, 75], [50, 62], [40, 70]], [[48, 81], [34, 79], [23, 72]]] },
};

export type Accion = "agacharse" | "cubrirse" | "sujetarse";

export function Pictograma({ accion, className = "h-20 w-20", animado = false }: { accion: Accion; className?: string; animado?: boolean }) {
  return (
    <svg viewBox="4 14 112 92" className={className} aria-hidden="true">
      <rect x="8" y="97" width="104" height="3.5" rx="1.75" fill={R} />
      {accion === "agacharse" ? (
        <g fill="none" stroke={R} strokeWidth="3" strokeLinecap="round" className={animado ? "animate-latido" : undefined}>
          <path d="M98 22 q7 9 0 18" /><path d="M106 17 q10 14 0 28" />
        </g>
      ) : (
        <g fill={R}>
          <rect x="10" y="38" width="100" height="6" rx="1.5" />
          <rect x="15" y="44" width="5" height="53" />
          <rect x="100" y="44" width="5" height="53" />
        </g>
      )}
      <Figura p={POSES[accion]} />
      {accion === "sujetarse" && <rect x="13" y="66" width="10" height="9" rx="4" fill={B} />}
    </svg>
  );
}

export const PASOS_PROTECCION: { accion: Accion; titulo: string; texto: string }[] = [
  { accion: "agacharse", titulo: "Agáchese", texto: "Al piso, antes de que el piso lo tumbe." },
  { accion: "cubrirse", titulo: "Cúbrase", texto: "Bajo una mesa firme; proteja cabeza y cuello." },
  { accion: "sujetarse", titulo: "Sujétese", texto: "Agárrese de la mesa hasta que pare." },
];
