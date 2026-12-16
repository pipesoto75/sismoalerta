// Marca de SismoAlerta: un pin de ubicación con un sismograma dentro. Dice las dos cosas que hace la app:
// escucha la tierra (el sismograma: calma, onda P, onda S, coda) y le avisa a usted, donde está (el pin).
const TRAZA = "M14 26 L16.3 26 L18.6 24.2 L20.9 28.1 L23.2 23.3 L25.5 27.5 L27.8 17.8 L30.1 37.3 L32.4 11 L34.7 40 L37 18.7 L39.3 32.3 L41.6 22.7 L43.9 28.4 L46.2 26 L50 26";
const PIN = "M32 3C19 3 8.5 13.3 8.5 26.1 8.5 42.8 32 61 32 61s23.5-18.2 23.5-34.9C55.5 13.3 45 3 32 3Z";

export function Marca({ className = "h-9 w-9", animada = false }: { className?: string; animada?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d={PIN} fill="#E5392B" />
      <path d={TRAZA} fill="none" stroke="#fff" strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round"
        pathLength={1} className={animada ? "trazo" : undefined} />
    </svg>
  );
}

export function Logo({ compacto = false }: { compacto?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Marca className="h-7 w-7 shrink-0" />
      {!compacto && <span className="text-[17px] font-semibold leading-none tracking-[-0.01em]">Sismo<span className="text-magma">Alerta</span></span>}
    </span>
  );
}
