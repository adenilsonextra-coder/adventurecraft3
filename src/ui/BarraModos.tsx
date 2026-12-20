/**
 * Barra compacta na base central da tela para alternar entre os 8 modos de
 * visualização (teclas 1 a 8) e exibir a escala de cor quando aplicável.
 */

import { obterLegendaModo } from '../gen/paletasDebug';
import { ModoVisualizacao, ROTULOS_MODOS } from '../tipos';

interface PropsBarraModos {
  modo: ModoVisualizacao;
  onMudarModo: (modo: ModoVisualizacao) => void;
  painelAberto: boolean;
  acimaDock?: boolean;
}

export function BarraModos({ modo, onMudarModo, painelAberto, acimaDock = false }: PropsBarraModos) {
  const legenda = obterLegendaModo(modo);

  return (
    <div
      className={`pointer-events-none fixed z-20 flex flex-col items-center gap-2 px-3 transition-[left,right] duration-200 ${
        acimaDock ? 'bottom-[142px]' : 'bottom-4'
      } ${
        painelAberto
          ? acimaDock
            ? 'right-[196px] left-[268px] max-lg:left-0 max-sm:right-0'
            : 'right-0 left-[308px] max-lg:left-0 sm:right-[200px] xl:right-0'
          : 'right-0 left-0 sm:right-[200px] xl:right-0'
      }`}
    >
      {legenda && (
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-md border border-slate-200/12 bg-[#0e161e]/95 px-3 py-1 text-[11px] text-slate-300 shadow-lg">
          <span className="whitespace-nowrap">{legenda.min}</span>
          <div
            className="h-2 w-32 rounded-sm border border-white/10"
            style={{ background: legenda.gradiente }}
          />
          <span className="whitespace-nowrap">{legenda.max}</span>
        </div>
      )}

      <nav
        aria-label="Modos de visualização"
        className="pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-slate-200/12 bg-[#0e161e]/95 p-1 shadow-xl"
      >
        {ROTULOS_MODOS.map((item) => {
          const ativo = item.modo === modo;
          return (
            <button
              key={item.modo}
              type="button"
              onClick={() => onMudarModo(item.modo)}
              title={`${item.nome} (tecla ${item.tecla})`}
              aria-pressed={ativo}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e7b963] ${
                ativo
                  ? 'bg-[#d9a441] text-[#0c1218] font-semibold'
                  : 'text-slate-300 hover:bg-[#1b2937] hover:text-white'
              }`}
            >
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  ativo ? 'text-[#0c1218]/75' : 'text-slate-400'
                }`}
              >
                {item.tecla}
              </span>
              <span>{item.curto}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
