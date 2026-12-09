export function Simbolo({ tamanho = 32, cor = '#FF6B1A' }: { tamanho?: number; cor?: string }) {
  return (
    <svg viewBox="0 0 96 96" width={tamanho} height={tamanho} aria-hidden="true">
      <path d="M72 24 A34 34 0 1 0 82 48 H54" fill="none" stroke={cor} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ tamanho = 32, claro = false }: { tamanho?: number; claro?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label="Gymbra">
      <Simbolo tamanho={tamanho} />
      <span
        className={`font-extrabold tracking-tight ${claro ? 'text-white' : 'text-grafite'}`}
        style={{ fontSize: tamanho * 0.78, lineHeight: 1, letterSpacing: '-0.03em' }}
      >
        gymbra
      </span>
    </span>
  );
}
