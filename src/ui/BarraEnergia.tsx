interface BarraEnergiaProps {
  energia: number;
}

export function BarraEnergia({ energia }: BarraEnergiaProps) {
  const valor = Math.max(0, Math.min(100, energia));
  const visivel = valor < 99.5;
  const cor =
    valor >= 50
      ? 'bg-emerald-400'
      : valor >= 25
        ? 'bg-amber-400'
        : 'bg-red-500 animate-pulse';

  return (
    <div
      className={`pointer-events-none fixed bottom-6 left-1/2 z-30 -translate-x-1/2 transition-opacity duration-300 ${
        visivel ? 'opacity-100' : 'opacity-0'
      }`}
      aria-hidden={!visivel}
    >
      <div className="h-2 w-48 overflow-hidden rounded-full border border-white/20 bg-slate-950/70 shadow-lg backdrop-blur-sm">
        <div
          className={`h-full rounded-full transition-[width,background-color] duration-75 ${cor}`}
          style={{ width: `${valor}%` }}
        />
      </div>
    </div>
  );
}
