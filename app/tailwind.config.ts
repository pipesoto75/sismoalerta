import type { Config } from "tailwindcss";

// Sistema de diseño «Instrumento»: el de un software sismológico, no el de una página de producto.
// Grafito neutro, superficies planas con filete de 1 px, esquinas de 6 px, tipografía IBM Plex. El rojo de señal
// (magma) es solo para alertas y acciones; el azul acero (onda) para la onda P y la información.
// La escala de intensidad (I a X) vive en src/lib/intensidad.ts y solo se usa en el mapa y sus convenciones.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        noche: "#0F1114",    // fondo
        basalto: "#171A1F",  // superficies
        borde: "#2A2E35",
        hueso: "#ECECE8",    // texto
        onda: "#5AA9DC",     // onda P, información
        magma: "#E5392B",    // alerta y acción, onda S
        rojo: "#C62A1F",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        display: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
      },
      keyframes: {
        latido: { "0%,100%": { opacity: "1" }, "50%": { opacity: ".35" } },
        anillo: { "0%": { transform: "scale(.6)", opacity: ".9" }, "100%": { transform: "scale(2.6)", opacity: "0" } },
        sacudida: {
          "0%,100%": { transform: "translate(0,0)" }, "20%": { transform: "translate(-3px,1px)" },
          "40%": { transform: "translate(3px,-1px)" }, "60%": { transform: "translate(-2px,-1px)" }, "80%": { transform: "translate(2px,1px)" },
        },
        entrar: { "0%": { opacity: "0", transform: "translateY(8px)" }, "100%": { opacity: "1", transform: "translateY(0)" } },
      },
      animation: {
        latido: "latido 1.6s ease-in-out infinite",
        anillo: "anillo 2.2s cubic-bezier(.2,.6,.3,1) infinite",
        sacudida: "sacudida .45s ease-in-out infinite",
        entrar: "entrar .35s ease-out both",
      },
    },
  },
  plugins: [],
} satisfies Config;
