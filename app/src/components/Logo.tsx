// Marca de SismoAlerta: el epicentro (magma) y tres frentes de onda que se abren hacia la ciudad.
export function Marca({ className = "h-9 w-9", animada = false }: { className?: string; animada?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x="1" y="1" width="46" height="46" rx="12" fill="#131B24" stroke="#F2EEE6" strokeOpacity=".14" />
      <g fill="none" strokeLinecap="round" strokeWidth="3.2">
        <path d="M14 23.5a10.5 10.5 0 0 1 10.5 10.5" stroke="#FF5533" pathLength={1} className={animada ? "trazo" : undefined} />
        <path d="M14 15.5a18.5 18.5 0 0 1 18.5 18.5" stroke="#2EC4B6" pathLength={1} className={animada ? "trazo" : undefined}
          style={animada ? { animationDelay: ".25s" } : undefined} />
        <path d="M14 7.5a26.5 26.5 0 0 1 26.5 26.5" stroke="#F2EEE6" strokeOpacity=".45" pathLength={1}
          className={animada ? "trazo" : undefined} style={animada ? { animationDelay: ".5s" } : undefined} />
      </g>
      <circle cx="14" cy="34" r="4.2" fill="#FF5533" />
      <circle cx="14" cy="34" r="7.5" fill="none" stroke="#FF5533" strokeOpacity=".35" strokeWidth="1.5" />
    </svg>
  );
}

export function Logo({ compacto = false }: { compacto?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Marca className="h-9 w-9 shrink-0" />
      {!compacto && (
        <span className="font-display text-[20px] font-bold leading-none tracking-[-0.02em]">
          Sismo<span className="text-magma">Alerta</span>
        </span>
      )}
    </span>
  );
}
