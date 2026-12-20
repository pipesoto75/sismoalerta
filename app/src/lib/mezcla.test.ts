import { describe, expect, it } from "vitest";
import { arreglarCoordenadas, mezclarCatalogos, origenCorto } from "./mezcla";

const q = (id: string, t: number, lat: number, lon: number, mag = 4) => ({ id, t, lat, lon, prof: 10, mag, tipoMag: "ml", lugar: id });

describe("mezcla SGC + USGS", () => {
  it("deja la versión del SGC cuando los dos tienen el mismo sismo y agrega los demás del USGS", () => {
    const sgc = [q("sgc1", 1000, 4.8, -75.7)];
    const usgs = [q("us1", 1012, 4.9, -75.9), q("us2", 1000, 35, 140), q("us3", 5000, 4.8, -75.7)];
    const m = mezclarCatalogos(sgc, "SGC", usgs);
    expect(m.map((x) => x.id)).toEqual(["usgs-us3", "sgc1", "usgs-us2"]);
    expect(m.find((x) => x.id === "sgc1")?.origen).toBe("SGC");
    expect(m.find((x) => x.id === "usgs-us2")?.agencia).toBe("USGS");
  });
  it("nombra la agencia del catálogo", () => {
    expect(origenCorto("Servicio Geológico Colombiano")).toBe("SGC");
    expect(origenCorto("EMSC (respaldo)")).toBe("EMSC");
  });
});

describe("coordenadas del SGC", () => {
  it("invierte un sismo lejano que quedó con latitud y longitud al revés", () => {
    expect(arreglarCoordenadas({ lat: 142.5, lon: 27.5 })).toEqual({ lat: 27.5, lon: 142.5 });
    expect(arreglarCoordenadas({ lat: 4.8, lon: -75.7 })).toEqual({ lat: 4.8, lon: -75.7 });
    expect(arreglarCoordenadas({ lat: 200, lon: 300 })).toBeNull();
  });
});
