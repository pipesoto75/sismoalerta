import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leerMiniseed, unir } from "./miniseed";

// archivos de prueba escritos con ObsPy (la librería de referencia en sismología)
const dir = new URL("./pruebas_mseed/", import.meta.url);
const leer = (n: string) => { const b = readFileSync(new URL(n, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const esperado = JSON.parse(readFileSync(new URL("esperado.json", dir), "utf-8"));

describe("miniSEED", () => {
  for (const enc of ["STEIM1", "STEIM2", "INT32", "INT16", "FLOAT32"]) {
    it(`decodifica ${enc} igual que ObsPy`, () => {
      const regs = leerMiniseed(leer(`${enc}.mseed`));
      expect(regs.length).toBeGreaterThan(1);
      expect(regs[0]).toMatchObject({ red: "CM", estacion: "URI", ubicacion: "00", canal: "HHZ", fs: 100 });
      const tr = unir(regs)!;
      const e = esperado[enc];
      expect(tr.y.length).toBe(e.n);
      expect(tr.huecos).toBe(0);
      expect(tr.inicio).toBeCloseTo(esperado.t0, 3);
      expect(Array.from(tr.y.slice(0, 5))).toEqual(e.primeros.map((x: number) => Math.fround(x)));
      expect(Array.from(tr.y.slice(-5))).toEqual(e.ultimos.map((x: number) => Math.fround(x)));
      expect(tr.y.reduce((a, b) => a + b, 0)).toBeCloseTo(e.suma, enc === "FLOAT32" ? -1 : 0);
    });
  }
  it("une tramos desordenados y cuenta el hueco", () => {
    const tr = unir(leerMiniseed(leer("hueco.mseed")))!;
    expect(tr.y.length).toBe(3000);
    expect(tr.huecos).toBe(200);
  });
  it("no se rompe con basura", () => {
    expect(leerMiniseed(new ArrayBuffer(10))).toEqual([]);
    expect(leerMiniseed(new Uint8Array(4096).fill(7).buffer)).toEqual([]);
  });
});
