// Intensidad instrumental (Mercalli modificada) y su escala de colores para el mapa.
// Mismas relaciones que el detector (sismoalerta/intensidad.py): Worden et al. (2012).

export function mmiDesdePga(pgaCmS2: number): number {
  if (!(pgaCmS2 > 0)) return 1;
  const l = Math.log10(pgaCmS2);
  return Math.max(1, Math.min(10, l <= 1.57 ? 1.78 + 1.55 * l : -1.6 + 3.7 * l));
}

/** Escala de colores por grado (I a X), de calma fría a destrucción, en el espíritu de JQuake y GlobalQuake. */
export const ESCALA: { grado: number; romano: string; color: string; nombre: string; efecto: string }[] = [
  { grado: 1, romano: "I", color: "#5C636D", nombre: "No sentido", efecto: "Solo lo registran los instrumentos." },
  { grado: 2, romano: "II", color: "#4C7BC4", nombre: "Muy débil", efecto: "Lo sienten pocas personas en reposo." },
  { grado: 3, romano: "III", color: "#3FA6C4", nombre: "Débil", efecto: "Se siente dentro de casa, como un camión pasando." },
  { grado: 4, romano: "IV", color: "#4DB37A", nombre: "Ligero", efecto: "Vibran ventanas y puertas; despierta a algunos." },
  { grado: 5, romano: "V", color: "#E3C93B", nombre: "Moderado", efecto: "Lo siente casi todo el mundo; caen objetos." },
  { grado: 6, romano: "VI", color: "#EE9A2E", nombre: "Fuerte", efecto: "Asusta; muebles pesados se mueven, grietas leves." },
  { grado: 7, romano: "VII", color: "#E5602E", nombre: "Muy fuerte", efecto: "Daño en construcciones débiles; difícil estar de pie." },
  { grado: 8, romano: "VIII", color: "#D12F3A", nombre: "Severo", efecto: "Daño considerable; caen chimeneas y muros." },
  { grado: 9, romano: "IX", color: "#A8285F", nombre: "Violento", efecto: "Daño grave incluso en estructuras bien diseñadas." },
  { grado: 10, romano: "X+", color: "#73287E", nombre: "Extremo", efecto: "Destrucción de la mayoría de las estructuras." },
];

export function grado(mmi: number) {
  return ESCALA[Math.max(0, Math.min(9, Math.round(mmi) - 1))];
}

/** Color interpolado (para que el brillo de una estación suba suave entre grados). */
export function colorIntensidad(mmi: number): string {
  const x = Math.max(1, Math.min(10, mmi)) - 1;
  const i = Math.floor(x), f = x - i;
  const a = ESCALA[i].color, b = ESCALA[Math.min(9, i + 1)].color;
  const c = (h: string, k: number) => parseInt(h.slice(k, k + 2), 16);
  const m = (k: number) => Math.round(c(a, k) + f * (c(b, k) - c(a, k))).toString(16).padStart(2, "0");
  return `#${m(1)}${m(3)}${m(5)}`;
}

/**
 * Aceleración máxima del suelo (cm/s²) en roca, con el modelo de Youngs, Chiou, Silva y Humphrey (1997) para
 * zonas de subducción: sirve para los sismos profundos de la placa de Nazca bajo el Eje Cafetero (intraplaca) y,
 * con menos precisión, para los superficiales. Suelos blandos pueden amplificar el movimiento.
 */
export function pgaYoungs(mag: number, distHipoKm: number, profKm: number): number {
  const intraplaca = profKm >= 40 ? 1 : 0;
  const ln = 0.2418 + 1.414 * mag - 2.552 * Math.log(distHipoKm + 1.7818 * Math.exp(0.554 * mag)) + 0.00607 * profKm + 0.3846 * intraplaca;
  return Math.exp(ln) * 981;
}
