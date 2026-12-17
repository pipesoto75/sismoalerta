// Iconos propios, trazo uniforme de 1,75 px. Sin emojis en la interfaz.
export type NombreIcono =
  | "onda" | "mapa" | "reloj" | "escudo" | "sirena" | "ajustes" | "play" | "pausa" | "reinicio" | "check" | "alerta"
  | "info" | "señal" | "servidor" | "telefono" | "chip" | "rayo" | "flecha" | "github" | "qr" | "volumen" | "silencio"
  | "vibrar" | "ubicacion" | "cerrar" | "casa" | "libro" | "mochila" | "agua" | "linterna" | "botiquin" | "radio"
  | "documento" | "estacion" | "nube" | "agacharse" | "cubrirse" | "sujetarse" | "calle" | "carro" | "cama"
  | "silla" | "gas" | "puerta" | "mensaje" | "pantalla" | "voz" | "historial" | "costo" | "candado" | "presentar"
  | "comida" | "pito" | "bateria" | "dinero" | "familia" | "escalera" | "expandir" | "lista" | "mas";

export function Icon({ nombre, className = "h-5 w-5", titulo }: { nombre: NombreIcono; className?: string; titulo?: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const c = (() => {
    switch (nombre) {
      case "onda": return <path d="M2 12h3l2-6 3 13 3-16 3 13 2-4h4" />;
      case "mapa": return <><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" /><path d="M9 4v14M15 6v14" /></>;
      case "reloj": return <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>;
      case "escudo": return <><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>;
      case "sirena": return <><path d="M6 18v-6a6 6 0 0 1 12 0v6" /><path d="M4 18h16v3H4zM12 2v2M4.2 5.2l1.4 1.4M19.8 5.2l-1.4 1.4" /></>;
      case "ajustes": return <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></>;
      case "play": return <path d="M7 4.5v15l12-7.5-12-7.5Z" />;
      case "pausa": return <path d="M8 5v14M16 5v14" />;
      case "reinicio": return <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></>;
      case "check": return <path d="m5 12.5 4.5 4.5L19 7.5" />;
      case "alerta": return <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></>;
      case "info": return <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>;
      case "señal": return <><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a14.5 14.5 0 0 1 20 0" /><path d="M12 19.5h.01" /></>;
      case "servidor": return <><rect x="3" y="4" width="18" height="7" rx="1.5" /><rect x="3" y="13" width="18" height="7" rx="1.5" /><path d="M7 7.5h.01M7 16.5h.01" /></>;
      case "telefono": return <><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M11 18h2" /></>;
      case "chip": return <><rect x="6" y="6" width="12" height="12" rx="1.5" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></>;
      case "rayo": return <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />;
      case "flecha": return <path d="M5 12h14M13 6l6 6-6 6" />;
      case "github": return <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />;
      case "qr": return <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4h-4" /></>;
      case "volumen": return <><path d="M11 5 6 9H2v6h4l5 4V5Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></>;
      case "silencio": return <><path d="M11 5 6 9H2v6h4l5 4V5Z" /><path d="m22 9-6 6M16 9l6 6" /></>;
      case "vibrar": return <><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M3 8v8M21 8v8" /></>;
      case "ubicacion": return <><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" /><circle cx="12" cy="9" r="2.5" /></>;
      case "cerrar": return <path d="M6 6l12 12M18 6 6 18" />;
      case "casa": return <><path d="m3 11 9-7 9 7" /><path d="M5 10v10h14V10" /></>;
      case "libro": return <><path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2" /><path d="M4 19.5A2 2 0 0 0 6 21.5h14" /></>;
      case "mochila": return <><path d="M6 10a6 6 0 0 1 12 0v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V10Z" /><path d="M9 4.5V3h6v1.5M9 14h6v3H9z" /></>;
      case "agua": return <path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z" />;
      case "linterna": return <><path d="M8 2h8l-1 6H9L8 2Z" /><rect x="9" y="8" width="6" height="13" rx="1" /><path d="M12 12v3" /></>;
      case "botiquin": return <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M12 10.5v6M9 13.5h6" /></>;
      case "radio": return <><rect x="3" y="8" width="18" height="12" rx="2" /><path d="m7 8 10-5M7 13h4M7 16h4" /><circle cx="16" cy="14" r="2" /></>;
      case "documento": return <><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5Z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>;
      case "estacion": return <><path d="M12 3 4 21h16L12 3Z" /><path d="M9 15h6" /></>;
      case "nube": return <path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 8.5a4.8 4.8 0 0 1-.5 9.5H7Z" />;
      case "agacharse": return <><circle cx="9" cy="5" r="2" /><path d="M9 8v5l-4 3M9 13l5 1 2 6M4 21h17" /></>;
      case "cubrirse": return <><path d="M3 10h18M5 10v10M19 10v10" /><circle cx="11" cy="15" r="1.6" /><path d="M11 16.6v2.4M8 20h7" /></>;
      case "sujetarse": return <><path d="M3 9h18M6 9v11M18 9v11" /><path d="M10 13a2 2 0 1 1 4 0v2h-4v-2ZM12 15v4" /></>;
      case "calle": return <><path d="M4 21 8 3M20 21 16 3M12 5v2M12 11v2M12 17v2" /></>;
      case "carro": return <><path d="M5 17h14v-5l-2-5H7l-2 5v5Z" /><circle cx="8" cy="17" r="2" /><circle cx="16" cy="17" r="2" /><path d="M5 12h14" /></>;
      case "cama": return <><path d="M3 18V7M3 13h18v5M21 18v-3" /><path d="M7 13v-2a2 2 0 0 1 2-2h8a3 3 0 0 1 3 3v1" /></>;
      case "silla": return <><circle cx="10" cy="4" r="2" /><path d="M10 7v6h6l2 6" /><circle cx="9" cy="17" r="4" /></>;
      case "gas": return <><path d="M12 3c1 3 4 4.5 4 8.5a4 4 0 0 1-8 0C8 8 11 7 12 3Z" /><path d="M12 14a1.5 1.5 0 0 1-1.5-1.5c0-1.2 1.5-2 1.5-3 0 1 1.5 1.8 1.5 3A1.5 1.5 0 0 1 12 14ZM6 21h12" /></>;
      case "puerta": return <><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18" /><path d="M15 12h.01" /></>;
      case "mensaje": return <path d="M4 5h16v11H9l-5 4V5Z" />;
      case "pantalla": return <><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M8 20h8M12 16v4" /></>;
      case "voz": return <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>;
      case "historial": return <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>;
      case "costo": return <><circle cx="12" cy="12" r="9" /><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2s1 1.7 3 2 3 .9 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6.5V8M12 16v1.5" /></>;
      case "candado": return <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>;
      case "presentar": return <><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M12 16v5M8 21h8M10 8l4 2-4 2V8Z" /></>;
      case "comida": return <><path d="M4 11h16a8 8 0 0 1-16 0Z" /><path d="M8 7c0-1 1-1.5 1-2.5M12 7c0-1 1-1.5 1-2.5M16 7c0-1 1-1.5 1-2.5" /></>;
      case "pito": return <><path d="M3 11a5 5 0 0 0 9 3l9-3V8H8a5 5 0 0 0-5 3Z" /><circle cx="8" cy="12" r="1.5" /></>;
      case "bateria": return <><rect x="2" y="7" width="17" height="10" rx="2" /><path d="M22 11v2M6 10v4M10 10v4" /></>;
      case "dinero": return <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></>;
      case "familia": return <><circle cx="8" cy="6" r="2.5" /><circle cx="16.5" cy="8" r="2" /><path d="M3.5 20v-4a4.5 4.5 0 0 1 9 0v4M13 20v-3a3.5 3.5 0 0 1 7 0v3" /></>;
      case "escalera": return <path d="M4 20h4v-4h4v-4h4V8h4" />;
      case "lista": return <><circle cx="5" cy="6" r="1.2" /><circle cx="5" cy="12" r="1.2" /><circle cx="5" cy="18" r="1.2" /><path d="M9 6h11M9 12h11M9 18h11" /></>;
      case "mas": return <><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></>;
      case "expandir": return <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />;
    }
  })();
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden={titulo ? undefined : true} role={titulo ? "img" : undefined} {...p}>
      {titulo && <title>{titulo}</title>}
      {c}
    </svg>
  );
}
