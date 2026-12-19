import { describe, expect, it } from "vitest";
import { leerMensaje } from "./mensajes";
import { agregarVersion, alertaPrincipal, estadoInicial, limpiar, segundosParaS } from "./alerta";
import { radioFrente, tiempoP, tiempoS, distanciaGrados } from "./tiempos";
import { Reloj } from "./reloj";
import { mensajesSimulados, type VersionGrabada } from "./simulacion";
import type { MensajeSismo } from "./tipos";
import diezago from "../data/diezago.json";

const base = (o: Partial<MensajeSismo> = {}): MensajeSismo => ({
  tipo: "sismo", ruta: "directa", id: "sa-1", version: 1, origen: 1000, lat: 4.9, lon: -76.3, prof_km: 100,
  magnitud: 6.2, cancelado: false, preliminar: false, n_estaciones: 8, estaciones: ["CM.PAL"], declarado_en: 1019,
  segundos_hasta_onda_s: { Pereira: 8, Bogotá: 30 }, ...o,
});

describe("leerMensaje", () => {
  it("acepta un latido y un sismo válidos", () => {
    expect(leerMensaje(JSON.stringify({ tipo: "latido", hora_servidor: 5, estaciones_activas: 137, latencia_datos_mediana_s: 1.1 })))
      .toMatchObject({ tipo: "latido", estaciones_activas: 137 });
    const m = leerMensaje(JSON.stringify(base()));
    expect(m).toMatchObject({ tipo: "sismo", id: "sa-1", segundos_hasta_onda_s: { Pereira: 8 } });
  });
  it("rechaza basura, JSON inválido, mensajes enormes y coordenadas imposibles", () => {
    expect(leerMensaje("no es json")).toBeNull();
    expect(leerMensaje(JSON.stringify({ tipo: "otro" }))).toBeNull();
    expect(leerMensaje("x".repeat(20000))).toBeNull();
    expect(leerMensaje(JSON.stringify(base({ lat: 200 })))).toBeNull();
    expect(leerMensaje(JSON.stringify({ ...base(), version: "1" }))).toBeNull();
  });
  it("la alerta preliminar sin profundidad (null) es válida", () => {
    const m = leerMensaje(JSON.stringify(base({ prof_km: null, magnitud: null, preliminar: true }))) as MensajeSismo;
    expect(m.prof_km).toBeNull();
    expect(m.preliminar).toBe(true);
  });
  it("descarta ciudades desconocidas y cuentas absurdas", () => {
    const m = leerMensaje(JSON.stringify({ ...base(), segundos_hasta_onda_s: { Pereira: 8, Narnia: 3, Cali: 1e9 } })) as MensajeSismo;
    expect(m.segundos_hasta_onda_s).toEqual({ Pereira: 8 });
  });
});

describe("estado de alertas", () => {
  it("ignora el duplicado que llega por la ruta de respaldo", () => {
    let e = agregarVersion(estadoInicial, base(), 1019.1);
    const e2 = agregarVersion(e, base({ ruta: "respaldo" }), 1019.5);
    expect(e2).toBe(e);
    e = agregarVersion(e, base({ version: 2, n_estaciones: 12 }), 1020);
    expect(alertaPrincipal(e)?.nEstaciones).toBe(12);
  });
  it("la cuenta regresiva nunca sube entre versiones", () => {
    let e = agregarVersion(estadoInicial, base({ declarado_en: 1016, segundos_hasta_onda_s: { Pereira: 8 } }), 1016);
    e = agregarVersion(e, base({ version: 2, declarado_en: 1021, segundos_hasta_onda_s: { Pereira: 5.7 } }), 1021);
    const a = alertaPrincipal(e)!;
    expect(a.llegadaS.Pereira).toBe(1024);            // 1016 + 8, no 1021 + 5,7 = 1026,7
    expect(segundosParaS(a, "Pereira", 1021)).toBeCloseTo(3);
    e = agregarVersion(e, base({ version: 3, declarado_en: 1022, segundos_hasta_onda_s: { Pereira: 1 } }), 1022);
    expect(alertaPrincipal(e)!.llegadaS.Pereira).toBe(1023);   // sí puede adelantarse
  });
  it("ignora versiones viejas que llegan tarde", () => {
    let e = agregarVersion(estadoInicial, base({ version: 3 }), 1020);
    e = agregarVersion(e, base({ version: 2, magnitud: 4 }), 1021);
    expect(alertaPrincipal(e)!.version).toBe(3);
  });
  it("la preliminar pasa a confirmada y la cancelación se muestra y luego desaparece", () => {
    let e = agregarVersion(estadoInicial, base({ preliminar: true }), 1016);
    expect(alertaPrincipal(e)!.fase).toBe("preliminar");
    e = agregarVersion(e, base({ version: 2, cancelado: true }), 1024);
    expect(alertaPrincipal(e)!.fase).toBe("cancelada");
    expect(limpiar(e, 1030).alertas["sa-1"]).toBeDefined();
    expect(limpiar(e, 1050).alertas["sa-1"]).toBeUndefined();
  });
  it("una alerta real tiene prioridad sobre una cancelada", () => {
    let e = agregarVersion(estadoInicial, base({ id: "a", cancelado: true }), 1000);
    e = agregarVersion(e, base({ id: "b" }), 1001);
    e = agregarVersion(e, base({ id: "c", cancelado: true }), 1002);
    expect(alertaPrincipal(e)!.id).toBe("b");
  });
});

describe("tiempos de viaje", () => {
  it("la onda S llega después que la P y crece con la distancia", () => {
    expect(tiempoS(100, 1)).toBeGreaterThan(tiempoP(100, 1));
    expect(tiempoP(100, 3)).toBeGreaterThan(tiempoP(100, 1));
  });
  it("el frente de onda invierte la tabla", () => {
    const t = tiempoP(100, 2.5);
    expect(radioFrente("P", 100, t)).toBeCloseTo(2.5, 2);
    expect(radioFrente("S", 100, 1)).toBe(0);           // a 100 km de profundidad la S tarda más de 1 s
  });
  it("distancia Pereira–Bogotá ≈ 1,6°", () => {
    expect(distanciaGrados(4.8133, -75.6961, 4.711, -74.0721)).toBeCloseTo(1.62, 1);
  });
});

describe("reloj", () => {
  it("usa la mediana y no se deja mover por un latido atrasado", () => {
    const r = new Reloj();
    r.registrar(110, 100); r.registrar(110.1, 100.1); r.registrar(113, 100.2);
    expect(r.desfase).toBeCloseTo(10, 5);
    expect(r.ahora(200)).toBeCloseTo(210, 5);
  });
});

describe("datos del 10 de agosto", () => {
  const v = diezago.versiones as VersionGrabada[];
  it("la primera alerta es la preliminar y nunca promete más tiempo del real", () => {
    expect(v[0].preliminar).toBe(true);
    for (const x of v) for (const [c, seg] of Object.entries(x.cuenta)) {
      const real = (diezago.s_real as Record<string, number>)[c] - x.t;
      if (real > 0) expect(seg).toBeLessThanOrEqual(real + 1e-6);
    }
  });
  it("la simulación produce mensajes válidos y en orden", () => {
    const msgs = mensajesSimulados(v, 5000);
    expect(msgs[0].msg.preliminar).toBe(true);
    for (const { msg } of msgs) expect(leerMensaje(JSON.stringify(msg))).not.toBeNull();
    for (let i = 1; i < msgs.length; i++) expect(msgs[i].en).toBeGreaterThanOrEqual(msgs[i - 1].en);
  });
});

import { llegadaEnPunto, ciudadMasCercana, modeloS } from "./ubicacion";
import { distanciaGrados as dg } from "./tiempos";

describe("cuenta en la ubicación del usuario", () => {
  const v = diezago.versiones as VersionGrabada[];
  const ev = diezago.evento;
  const msgs = mensajesSimulados(v, ev.origen_unix);
  const puntos = {
    Pereira: { lat: 4.8133, lon: -75.6961 }, Cartago: { lat: 4.746, lon: -75.912 }, Ibagué: { lat: 4.438, lon: -75.232 },
    Pasto: { lat: 1.214, lon: -77.281 }, Barranquilla: { lat: 10.964, lon: -74.796 }, "Santa Rosa": { lat: 4.868, lon: -75.621 },
  };
  it("nunca promete más tiempo que el real, en ningún punto ni versión", () => {
    for (const [nombre, p] of Object.entries(puntos)) {
      const sReal = ev.origen_unix + tiempoS(ev.prof_km, dg(ev.lat, ev.lon, p.lat, p.lon));
      let estado = estadoInicial;
      for (const { en, msg } of msgs) {
        estado = agregarVersion(estado, msg, en, p);
        const a = alertaPrincipal(estado)!;
        const mostrado = segundosParaS(a, "Mi ubicación", en)!;
        if (sReal - en > 0) expect(mostrado, `${nombre} v${msg.version}`).toBeLessThanOrEqual(sReal - en + 1e-6);
      }
    }
  });
  it("en Pereira es al menos tan prudente como la cuenta de Pereira", () => {
    for (const { msg } of msgs) {
      const t = llegadaEnPunto(msg, puntos.Pereira)!;
      expect(t).toBeLessThanOrEqual(msg.declarado_en + (msg.segundos_hasta_onda_s.Pereira as number) + 1e-6);
    }
  });
  it("la ciudad más cercana a Santa Rosa de Cabal es Pereira", () => {
    expect(ciudadMasCercana(puntos["Santa Rosa"]).ciudad).toBe("Pereira");
    expect(modeloS({ origen: 0, lat: 4.9, lon: -76.3, prof_km: null }, puntos.Pereira)).toBeGreaterThan(0);
  });
});

import { simularEscenario, intensidadEnElTiempo, PRESETS } from "./escenario";
import { mmiDesdePga, pgaYoungs, colorIntensidad } from "./intensidad";

describe("simulador de sismos", () => {
  it("el 10 de agosto simulado se parece al real: preliminar ~16 s, intensidad VI–VII cerca del epicentro", () => {
    const r = simularEscenario(PRESETS[0]);
    expect(r.versiones[0].preliminar).toBe(true);
    expect(r.primeraAlerta!).toBeGreaterThan(14);
    expect(r.primeraAlerta!).toBeLessThan(18.5);
    expect(Math.round(r.mmiMax)).toBeGreaterThanOrEqual(6);
    expect(Math.round(r.mmiMax)).toBeLessThanOrEqual(7);
  });
  it("ninguna versión simulada promete más tiempo que el real", () => {
    for (const p of PRESETS) {
      const r = simularEscenario(p);
      for (const v of r.versiones) for (const c of r.ciudades) {
        const real = c.ts - v.t;
        if (real > 0) expect(v.cuenta[c.nombre]!).toBeLessThanOrEqual(real);
      }
    }
  });
  it("un sismo pequeño y lejano no genera alerta", () => {
    const r = simularEscenario({ lat: 12.5, lon: -72, prof: 30, mag: 4.0 });
    expect(r.versiones.length).toBe(0);
  });
  it("la intensidad crece con la magnitud y baja con la distancia", () => {
    expect(pgaYoungs(7, 50, 30)).toBeGreaterThan(pgaYoungs(6, 50, 30));
    expect(pgaYoungs(7, 50, 30)).toBeGreaterThan(pgaYoungs(7, 150, 30));
    expect(mmiDesdePga(980)).toBeGreaterThan(8);
    expect(colorIntensidad(1)).toBe("#5c636d");
    const s = { tp: 10, ts: 18, mmi: 6 };
    expect(intensidadEnElTiempo(s, 5, 8)).toBe(1);
    expect(intensidadEnElTiempo(s, 20, 8)).toBe(6);
    expect(intensidadEnElTiempo(s, 14, 8)).toBeLessThan(6);
  });
  it("los mensajes de un simulacro del panel se validan", () => {
    const r = simularEscenario(PRESETS[0]);
    const m = leerMensaje(JSON.stringify({ tipo: "simulacro", id: "simulacro-1", origen: 100, nombre: "x", lat: 4.8, lon: -76, prof: 116, mag: 7.4, versiones: r.versiones }));
    expect(m && m.tipo === "simulacro" && m.versiones.length).toBe(r.versiones.length);
    expect(leerMensaje(JSON.stringify({ tipo: "estaciones", t: 1, e: { "CM.PAL": [55, 120.5] } }))).toMatchObject({ e: { "CM.PAL": { mmi: 5.5, pga: 120.5 } } });
  });
});

describe("repetición del 10 de agosto", () => {
  it("acepta el mensaje de repetición sin versiones y rechaza otros nombres", async () => {
    const { leerMensaje } = await import("./mensajes");
    const base = { tipo: "simulacro", id: "repeticion-1", origen: 100, nombre: "10 de agosto de 2026", lat: 4.86, lon: -76.26, prof: 116, mag: 7.4, versiones: [] };
    expect(leerMensaje(JSON.stringify({ ...base, repeticion: "10ago" }))).toMatchObject({ tipo: "simulacro", repeticion: "10ago" });
    expect(leerMensaje(JSON.stringify({ ...base, repeticion: "otro" }))).toBeNull();
    expect(leerMensaje(JSON.stringify(base))).toBeNull();
    expect(leerMensaje(JSON.stringify({ tipo: "abortar", id: "abortar-1" }))).toEqual({ tipo: "abortar", id: "abortar-1" });
    expect(leerMensaje(JSON.stringify({ tipo: "abortar" }))).toBeNull();
  });
  it("las estaciones están en calma antes del origen y se encienden cerca del epicentro después", async () => {
    const { registrosEn } = await import("./repeticion");
    const d = (await import("../data/repeticion.json")).default;
    const antes = registrosEn(d, -30), despues = registrosEn(d, 30);
    const max = (r: Record<string, number>) => Math.max(...Object.values(r));
    expect(Object.keys(antes.mmi).length).toBeGreaterThan(100);
    expect(max(antes.pga)).toBeLessThan(5);
    expect(max(despues.pga)).toBeGreaterThan(50);
    expect(max(despues.mmi)).toBeGreaterThan(5);
  });
});

describe("simulador: lugares y coordenadas", () => {
  it("busca sin tildes y lee coordenadas escritas a mano", async () => {
    const { buscarLugar, leerCoordenada } = await import("./lugares");
    expect(buscarLugar("bogota")[0].nombre).toBe("Bogotá");
    expect(buscarLugar("palmar")[0].nombre).toBe("San José del Palmar");
    expect(buscarLugar("")).toEqual([]);
    expect(leerCoordenada("4,86", "lat")).toBe(4.86);
    expect(leerCoordenada("76.25", "lon")).toBe(-76.25);
    expect(leerCoordenada("76.25 O", "lon")).toBe(-76.25);
    expect(leerCoordenada("-76.25", "lon")).toBe(-76.25);
    expect(leerCoordenada("40", "lat")).toBeNull();
    expect(leerCoordenada("abc", "lon")).toBeNull();
  });
});

describe("catálogo del SGC leído desde el navegador", () => {
  it("entiende las coordenadas [lat, lon, prof] del SGC y descarta lo raro", async () => {
    const { leerFeature } = await import("./catalogoSgc");
    const a = leerFeature({ id: "SGC2026a", geometry: { coordinates: [4.4185, -76.7934, 36] },
      properties: { mag: 2.5, magType: "M", place: "Istmina, Chocó, Colombia", utcTime: "2026-08-15 10:08", status: "automatic",
        closerTowns: "Sipí (Chocó) 31 km", felt: 2, beachBall: "https://xylon.sgc.gov.co/x.png" } })!;
    expect([a.lat, a.lon, a.prof, a.sentido, a.t]).toEqual([4.418, -76.793, 36, 2, Date.UTC(2026, 7, 15, 10, 8) / 1000]);
    expect(a.mecanismo).toBe("https://xylon.sgc.gov.co/x.png");
    const b = leerFeature({ id: "b", geometry: { coordinates: [-74.98, 3.76, 3] }, properties: { mag: 1, utcTime: "2026-08-15 09:22:10", beachBall: "https://otro.com/x.png" } })!;
    expect([b.lat, b.lon, b.mecanismo]).toEqual([3.76, -74.98, undefined]);
    expect(leerFeature({ geometry: { coordinates: [4, -75] }, properties: { mag: 3, utcTime: "ayer" } })).toBeNull();
    expect(leerFeature(null)).toBeNull();
  });
});

describe("catálogo del USGS leído desde el navegador", () => {
  it("lee el GeoJSON estándar [lon, lat, prof] y descarta lo incompleto", async () => {
    const { leerUsgs } = await import("./catalogoUsgs");
    const q = leerUsgs({ id: "us1", properties: { time: 1786365268500, mag: 4.64, magType: "mb", place: "12 km SW of Los Santos, Colombia" },
      geometry: { coordinates: [-73.15, 6.81, 147] } });
    expect(q).toMatchObject({ id: "us1", t: 1786365268.5, lat: 6.81, lon: -73.15, prof: 147, mag: 4.6, tipoMag: "mb" });
    expect(leerUsgs({ properties: { mag: 4 }, geometry: { coordinates: [-73, 6] } })).toBeNull();
    expect(leerUsgs(null)).toBeNull();
  });
});

describe("sismogramas sintéticos", () => {
  it("ruido antes de la P, P antes de la S, pico cerca de la velocidad esperada y siempre igual", async () => {
    const { sismogramaSintetico, conRelleno } = await import("./sintetico");
    const f = { lat: 4.93, lon: -76.41, prof: 103, mag: 7.4 };
    const a = sismogramaSintetico("CM.PRV", { lat: 4.81, lon: -75.69 }, f);
    const b = sismogramaSintetico("CM.PRV", { lat: 4.81, lon: -75.69 }, f);
    expect(Array.from(a.traza.y.slice(0, 50))).toEqual(Array.from(b.traza.y.slice(0, 50)));
    const pico = (desde: number, hasta: number) => {
      let m = 0;
      for (let i = Math.round((desde + 300) * 50); i < Math.round((hasta + 300) * 50); i++) m = Math.max(m, Math.abs(a.traza.y[i]));
      return m;
    };
    const ruido = pico(-300, a.meta.p_teo! - 1), p = pico(a.meta.p_teo!, a.meta.s_teo! - 0.5), s = pico(a.meta.s_teo!, a.meta.s_teo! + 60);
    expect(ruido).toBeLessThan(2);                  // µm/s: fondo
    expect(p).toBeGreaterThan(ruido * 20);
    expect(s).toBeGreaterThan(p);
    expect(s / a.pgvUmS).toBeGreaterThan(0.8);
    expect(s / a.pgvUmS).toBeLessThan(1.5);
    const lejos = sismogramaSintetico("CM.URI", { lat: 11.7, lon: -72.3 }, f);
    expect(lejos.pgvUmS).toBeLessThan(a.pgvUmS / 10);
    // relleno: el registro queda prolongado a −300 s … +300 s sin cambiar la parte real
    const tr = { id: "X", t0: -120, fs: 50, y: Float32Array.from({ length: 300 * 50 }, (_, i) => Math.sin(i)) };
    const r = conRelleno(tr);
    expect(r.t0).toBe(-300);
    expect(r.y.length).toBe(600 * 50);
    expect(r.y[180 * 50 + 10]).toBeCloseTo(tr.y[10], 5);
  });
});

import { cobertura } from "./cobertura";
describe("cobertura de las estaciones públicas", () => {
  it("cuenta las del SGC y las del Eje Cafetero con los datos", () => {
    const coords = [
      { id: "CM.URI", lat: 11.7, lon: -71.99 }, { id: "CM.BAR2", lat: 6.59, lon: -73.18 },
      { id: "EC.PAS", lat: 0.5, lon: -78.0 }, { id: "CM.PTB", lat: 4.9, lon: -75.6 },
    ];
    expect(cobertura({ "CM.URI": {}, "CM.BAR2": {}, "EC.PAS": {} }, coords)).toMatchObject({ publicas: 3, sgc: 2, ejeCafetero: 0 });
    expect(cobertura({ "CM.PTB": {} }, coords)).toMatchObject({ ejeCafetero: 1 });
  });
});
