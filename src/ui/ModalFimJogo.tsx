/**
 * Modal de encerramento da partida (vitória após a extração pelo helicóptero de resgate
 * ou derrota quando o ferimento atinge 100/100), exibindo estatísticas reais da travessia.
 */

import type { EstadoSobrevivencia } from '../jogo/tiposJogo';

interface PropsModalFimJogo {
  tipo: 'vitoria' | 'derrota';
  estado: EstadoSobrevivencia;
  onContinuarExplorando?: () => void;
  onTentarNovamente: () => void;
  onNovaIlha: () => void;
}

export function ModalFimJogo({
  tipo,
  estado,
  onContinuarExplorando,
  onTentarNovamente,
  onNovaIlha,
}: PropsModalFimJogo) {
  const ehVitoria = tipo === 'vitoria';
  const horasTotais = Math.floor(estado.horaTotal);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-fim-jogo"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200/16 bg-[#0e161e] p-6 text-slate-100 shadow-2xl">
        <p className={`text-xs font-medium ${ehVitoria ? 'text-[#e7b963]' : 'text-red-400'}`}>
          {ehVitoria ? 'Extração bem-sucedida' : 'Fim da partida'}
        </p>
        <h2
          id="titulo-fim-jogo"
          className="mt-1 font-display text-2xl font-bold tracking-tight text-white text-balance"
        >
          {ehVitoria ? 'Sobrevivente resgatado' : 'O náufrago não resistiu'}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          {ehVitoria
            ? 'Você encontrou os destroços do avião, transmitiu o pedido de socorro da torre no pico, resistiu às 48 horas críticas e alcançou o helicóptero de resgate.'
            : estado.causaMorte ?? 'Os ferimentos atingiram o limite máximo.'}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-slate-200/10 py-4 text-xs">
          <div>
            <dt className="text-slate-400">Tempo sobrevivido</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              Dia {estado.dia} ({horasTotais}h)
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Tiles percorridos</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {estado.estatisticas.passos.toLocaleString('pt-BR')}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Recursos coletados</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {estado.estatisticas.coletas.toLocaleString('pt-BR')}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Ferramentas e obras</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {estado.ferramentas.length}/9 · {estado.estruturas.length} obras
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-400">Pontos de interesse explorados</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {estado.estatisticas.poisAbertos} de {estado.pois.length} · Seed {estado.seed}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-col gap-2">
          {ehVitoria && onContinuarExplorando && (
            <button
              type="button"
              onClick={onContinuarExplorando}
              className="w-full rounded-md bg-[#d9a441] px-4 py-2.5 text-sm font-semibold text-[#0c1218] transition-colors hover:bg-[#e7b963] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
            >
              Continuar explorando
            </button>
          )}
          <button
            type="button"
            onClick={onTentarNovamente}
            className={`w-full rounded-md px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963] ${
              ehVitoria
                ? 'border border-slate-200/14 bg-[#141f2a] text-slate-100 hover:bg-[#1e2d3d]'
                : 'bg-[#d9a441] text-[#0c1218] hover:bg-[#e7b963]'
            }`}
          >
            Tentar nesta ilha
          </button>
          <button
            type="button"
            onClick={onNovaIlha}
            className="w-full rounded-md border border-slate-200/14 bg-[#141f2a] px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1e2d3d] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
          >
            Gerar nova ilha
          </button>
        </div>
      </div>
    </div>
  );
}
