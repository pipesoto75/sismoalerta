import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";

/**
 * Mapa del mundo (Natural Earth vía world-atlas, sin la Antártida) en TopoJSON. Se carga aparte, solo cuando hace falta:
 * la versión detallada (1:50 millones) para ver Colombia y la región, y la liviana (1:110 millones) para el mundo entero.
 * El decodificador es mínimo (solo polígonos con arcos cuantizados), para no sumar una dependencia.
 */
interface Topologia {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects: { paises: { geometries: { type: "Polygon" | "MultiPolygon"; id: string | null; arcs: number[][] | number[][][] }[] } };
}
export type Mundo = FeatureCollection<Polygon | MultiPolygon, { colombia: boolean }>;
export const ID_COLOMBIA = "170";

export function decodificar(t: Topologia): Mundo {
  const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate;
  // arcos delta-cuantizados → coordenadas absolutas (lon, lat)
  const arcos = t.arcs.map((a) => {
    let x = 0, y = 0;
    return a.map(([dx, dy]) => { x += dx; y += dy; return [+(x * sx + tx).toFixed(4), +(y * sy + ty).toFixed(4)] as [number, number]; });
  });
  const anillo = (ids: number[]) => {
    const pts: [number, number][] = [];
    ids.forEach((i, k) => {
      const a = i < 0 ? [...arcos[~i]].reverse() : arcos[i];
      // cada arco empieza donde termina el anterior: se omite el punto repetido
      pts.push(...(k === 0 ? a : a.slice(1)));
    });
    return pts;
  };
  return {
    type: "FeatureCollection",
    features: t.objects.paises.geometries.map((g) => ({
      type: "Feature", id: g.id ?? undefined, properties: { colombia: g.id === ID_COLOMBIA },
      geometry: g.type === "Polygon"
        ? { type: "Polygon", coordinates: (g.arcs as number[][]).map(anillo) }
        : { type: "MultiPolygon", coordinates: (g.arcs as number[][][]).map((p) => p.map(anillo)) },
    })),
  };
}

const cache: Partial<Record<"50m" | "110m", Promise<Mundo>>> = {};
export function cargarMundo(res: "50m" | "110m"): Promise<Mundo> {
  cache[res] ??= (res === "50m" ? import("../data/mundo-50m.json") : import("../data/mundo-110m.json"))
    .then((m) => decodificar(m.default as unknown as Topologia));
  return cache[res]!;
}
