import type { Config } from "tailwindcss";

// Paleta cerrada de 5 colores. El estado se comunica con texto, iconos y bordes, no con colores nuevos.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        noche: "#07090D",   // fondo
        basalto: "#131B24", // superficies
        onda: "#2EC4B6",    // calma, onda P, información
        magma: "#FF5533",   // acción y alerta, onda S
        hueso: "#F2EEE6",   // texto
      },
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "system-ui", "sans-serif"],
        display: ['"Space Grotesk Variable"', '"Inter Variable"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono Variable"', "ui-monospace", "monospace"],
      },
      keyframes: {
        latido: { "0%,100%": { opacity: "1" }, "50%": { opacity: ".35" } },
        anillo: { "0%": { transform: "scale(.6)", opacity: ".9" }, "100%": { transform: "scale(2.4)", opacity: "0" } },
        sacudida: {
          "0%,100%": { transform: "translateX(0)" }, "20%": { transform: "translateX(-3px)" },
          "40%": { transform: "translateX(3px)" }, "60%": { transform: "translateX(-2px)" }, "80%": { transform: "translateX(2px)" },
        },
      },
      animation: {
        latido: "latido 1.6s ease-in-out infinite",
        anillo: "anillo 2.4s cubic-bezier(.2,.6,.3,1) infinite",
        sacudida: "sacudida .5s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
