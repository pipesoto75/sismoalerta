// Extrae Colombia y sus vecinos de world-atlas (Natural Earth 1:50m) a un GeoJSON pequeño para el mapa.
// node scripts/mapa.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { feature } from "topojson-client";
const topo = JSON.parse(readFileSync(new URL("../node_modules/world-atlas/countries-50m.json", import.meta.url)));
const fc = feature(topo, topo.objects.countries);
const ids = { "170": "Colombia", "862": "Venezuela", "218": "Ecuador", "591": "Panamá", "604": "Perú", "076": "Brasil", "188": "Costa Rica" };
const r = (x) => Math.round(x * 1000) / 1000;
const redondear = (c) => (typeof c[0] === "number" ? [r(c[0]), r(c[1])] : c.map(redondear));
const out = {
  type: "FeatureCollection",
  features: fc.features.filter((f) => ids[f.id]).map((f) => ({
    type: "Feature", properties: { nombre: ids[f.id], id: f.id },
    geometry: { type: f.geometry.type, coordinates: redondear(f.geometry.coordinates) },
  })),
};
writeFileSync(new URL("../src/data/paises.json", import.meta.url), JSON.stringify(out));
console.log("paises.json:", (JSON.stringify(out).length / 1024).toFixed(0), "KB,", out.features.length, "países");
