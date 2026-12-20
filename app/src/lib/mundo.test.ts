import { describe, expect, it } from "vitest";
import { decodificar } from "./mundo";
import t50 from "../data/mundo-50m.json";

describe("mapa del mundo", () => {
  it("decodifica Colombia en su lugar", () => {
    const m = decodificar(t50 as never);
    expect(m.features.length).toBe(240);
    const col = m.features.find((f) => f.properties.colombia)!;
    const pts = (col.geometry.coordinates as number[][][][]).flat(2) as unknown as [number, number][];
    const lon = pts.map((p) => p[0]), lat = pts.map((p) => p[1]);
    expect(Math.min(...lon)).toBeGreaterThan(-82); expect(Math.max(...lon)).toBeLessThan(-66);
    expect(Math.min(...lat)).toBeGreaterThan(-4.5); expect(Math.max(...lat)).toBeLessThan(13.6);
    // los anillos quedan cerrados
    for (const pol of col.geometry.coordinates as number[][][][]) for (const r of pol) expect(r[0]).toEqual(r[r.length - 1]);
  });
});
