/**
 * Barra de progresso exibida enquanto o Web Worker gera o mapa e monta os chunks 32×32.
 */

interface PropsBarraProgresso {
  visivel: boolean;
  fracao: number;
  etapa: string;
}

export function BarraProgresso({ visivel, fracao, etapa }: PropsBarraProgresso) {
  if (!visivel) return null;
  const pct = Math.max(2, Math.min(100, Math.round(fracao * 100)));

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-1/2 z-30 flex -translate-y-1/2 justify-center px-4"
    >
      <div className="w-full max-w-sm rounded-lg border border-slate-200/15 bg-[#0e161e]/96 px-5 py-4 shadow-2xl">
        <div className="mb-2 flex items-center justify-between gap-3 text-xs">
          <span className="truncate font-medium text-slate-100">{etapa || 'Gerando ilha...'}</span>
          <span className="shrink-0 font-mono tabular-nums text-[#e7b963]">{pct}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1b2937]">
          <div
            className="h-full rounded-full bg-[#d9a441] transition-[width] duration-150 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
