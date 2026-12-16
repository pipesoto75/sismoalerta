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
