/** Lugares para ubicar rápido un epicentro o un punto en el simulador (coordenadas aproximadas del casco urbano). */
export interface Lugar { nombre: string; depto: string; lat: number; lon: number }

export const LUGARES: Lugar[] = [
  { nombre: "Pereira", depto: "Risaralda", lat: 4.813, lon: -75.696 },
  { nombre: "Universidad Tecnológica de Pereira", depto: "Risaralda", lat: 4.794, lon: -75.69 },
  { nombre: "Dosquebradas", depto: "Risaralda", lat: 4.839, lon: -75.667 },
  { nombre: "Santa Rosa de Cabal", depto: "Risaralda", lat: 4.868, lon: -75.621 },
  { nombre: "La Virginia", depto: "Risaralda", lat: 4.899, lon: -75.882 },
  { nombre: "Apía", depto: "Risaralda", lat: 5.106, lon: -75.943 },
  { nombre: "Pueblo Rico", depto: "Risaralda", lat: 5.222, lon: -76.03 },
  { nombre: "Mistrató", depto: "Risaralda", lat: 5.297, lon: -75.884 },
  { nombre: "San José del Palmar", depto: "Chocó", lat: 4.896, lon: -76.234 },
  { nombre: "Manizales", depto: "Caldas", lat: 5.07, lon: -75.514 },
  { nombre: "Chinchiná", depto: "Caldas", lat: 4.983, lon: -75.607 },
  { nombre: "Nevado del Ruiz", depto: "Caldas · Tolima", lat: 4.892, lon: -75.324 },
  { nombre: "Armenia", depto: "Quindío", lat: 4.534, lon: -75.681 },
  { nombre: "Cartago", depto: "Valle del Cauca", lat: 4.746, lon: -75.912 },
  { nombre: "Tuluá", depto: "Valle del Cauca", lat: 4.084, lon: -76.195 },
  { nombre: "Palmira", depto: "Valle del Cauca", lat: 3.539, lon: -76.303 },
  { nombre: "Cali", depto: "Valle del Cauca", lat: 3.452, lon: -76.532 },
  { nombre: "Buenaventura", depto: "Valle del Cauca", lat: 3.883, lon: -77.031 },
  { nombre: "Ibagué", depto: "Tolima", lat: 4.438, lon: -75.232 },
  { nombre: "Medellín", depto: "Antioquia", lat: 6.244, lon: -75.581 },
  { nombre: "Murindó", depto: "Antioquia", lat: 6.977, lon: -76.817 },
  { nombre: "Quibdó", depto: "Chocó", lat: 5.694, lon: -76.658 },
  { nombre: "Cabo Corrientes", depto: "Chocó", lat: 5.48, lon: -77.55 },
  { nombre: "Bogotá", depto: "Cundinamarca", lat: 4.711, lon: -74.072 },
  { nombre: "Quetame", depto: "Cundinamarca", lat: 4.331, lon: -73.864 },
  { nombre: "Villavicencio", depto: "Meta", lat: 4.142, lon: -73.627 },
  { nombre: "Tunja", depto: "Boyacá", lat: 5.535, lon: -73.368 },
  { nombre: "Yopal", depto: "Casanare", lat: 5.337, lon: -72.395 },
  { nombre: "Bucaramanga", depto: "Santander", lat: 7.119, lon: -73.123 },
  { nombre: "Los Santos (Nido de Bucaramanga)", depto: "Santander", lat: 6.756, lon: -73.103 },
  { nombre: "Cúcuta", depto: "Norte de Santander", lat: 7.894, lon: -72.508 },
  { nombre: "Arauca", depto: "Arauca", lat: 7.084, lon: -70.759 },
  { nombre: "Neiva", depto: "Huila", lat: 2.936, lon: -75.289 },
  { nombre: "Popayán", depto: "Cauca", lat: 2.444, lon: -76.614 },
  { nombre: "Pasto", depto: "Nariño", lat: 1.214, lon: -77.281 },
  { nombre: "Volcán Galeras", depto: "Nariño", lat: 1.221, lon: -77.359 },
  { nombre: "Tumaco", depto: "Nariño", lat: 1.807, lon: -78.764 },
  { nombre: "Fosa del Pacífico frente a Tumaco", depto: "Océano Pacífico", lat: 2.0, lon: -79.5 },
  { nombre: "Mocoa", depto: "Putumayo", lat: 1.152, lon: -76.647 },
  { nombre: "Florencia", depto: "Caquetá", lat: 1.614, lon: -75.606 },
  { nombre: "Montería", depto: "Córdoba", lat: 8.748, lon: -75.881 },
  { nombre: "Sincelejo", depto: "Sucre", lat: 9.304, lon: -75.398 },
  { nombre: "Cartagena", depto: "Bolívar", lat: 10.391, lon: -75.479 },
  { nombre: "Barranquilla", depto: "Atlántico", lat: 10.964, lon: -74.796 },
  { nombre: "Santa Marta", depto: "Magdalena", lat: 11.241, lon: -74.205 },
  { nombre: "Valledupar", depto: "Cesar", lat: 10.463, lon: -73.253 },
  { nombre: "Riohacha", depto: "La Guajira", lat: 11.544, lon: -72.907 },
  { nombre: "Leticia", depto: "Amazonas", lat: -4.215, lon: -69.94 },
];

const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Busca por nombre o departamento, sin importar tildes ni mayúsculas. Primero los que empiezan por el texto. */
export function buscarLugar(texto: string, max = 6): Lugar[] {
  const q = normal(texto);
  if (!q) return [];
  const pts = LUGARES.map((l) => {
    const n = normal(l.nombre), d = normal(l.depto);
    return { l, p: n.startsWith(q) ? 0 : n.split(/[\s(]+/).some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : d.includes(q) ? 3 : 9 };
  }).filter((x) => x.p < 9);
  return pts.sort((a, b) => a.p - b.p || a.l.nombre.localeCompare(b.l.nombre, "es")).slice(0, max).map((x) => x.l);
}

/** Límites del simulador (los mismos que acepta el servidor para un simulacro). */
export const LIMITES = { lat: [-5, 14] as const, lon: [-82, -66] as const, prof: [1, 300] as const, mag: [3, 9.5] as const };

/** Lee una coordenada escrita a mano: acepta coma o punto decimal y los sufijos N/S/E/O/W. */
export function leerCoordenada(texto: string, eje: "lat" | "lon"): number | null {
  const t = texto.trim().toUpperCase().replace(",", ".").replace(/[°\s]/g, "");
  const m = t.match(/^([+-]?\d+(?:\.\d+)?)([NSEOW])?$/);
  if (!m) return null;
  let v = Number(m[1]);
  if (m[2] === "S" || m[2] === "O" || m[2] === "W") v = -Math.abs(v);
  // los colombianos suelen escribir la longitud sin signo: 75,69 ⇒ −75,69
  if (eje === "lon" && v > 0 && !m[2] && v >= 66 && v <= 82) v = -v;
  const [lo, hi] = LIMITES[eje];
  return v >= lo && v <= hi ? v : null;
}
