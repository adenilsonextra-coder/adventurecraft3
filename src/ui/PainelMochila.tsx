/**
 * Gaveta lateral de sobrevivência (ancorada à esquerda, abaixo do cartão de sinais vitais)
 * com 3 abas em ícones:
 *   1. Inventário: grade de 20 slots (+5 por baú), até 19 unidades do mesmo item por slot,
 *      seleção, movimentação/mesclagem por arraste ou botão, descarte, organização,
 *      alternância para catálogo completo (23 recursos) e preparo/cozinha
 *   2. Ferramentas: árvore visual de escalonação (recurso -> ferramenta -> recurso -> ...)
 *   3. Construir: catálogo de estruturas com custos em ícones e botão de posicionamento
 */

import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUpDown,
  Backpack,
  BookOpen,
  Check,
  Flame,
  Hammer,
  HeartPulse,
  LayoutGrid,
  Lock,
  Plus,
  Trash2,
  Trees,
  Utensils,
  Wrench,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  FERRAMENTAS,
  LISTA_ESTRUTURAS,
  LISTA_FERRAMENTAS,
  LISTA_RECEITAS,
  LISTA_RECURSOS,
  ORDEM_CATEGORIAS_RECURSO,
  RECURSOS,
} from '../jogo/dadosJogo';
import {
  buscarEstruturasProximas,
  capacidadeSlots,
  custoEnergiaEfetivo,
  formatarNumeroCompacto,
  slotsOcupados,
  temIngredientes,
} from '../jogo/logicaJogo';
import {
  MAX_PILHA_SLOT,
  type AbaMochila,
  type DefinicaoFerramenta,
  type DefinicaoRecurso,
  type EstadoSobrevivencia,
  type IdEstrutura,
  type IdFerramenta,
  type IdRecurso,
  type Ingrediente,
} from '../jogo/tiposJogo';
import { IconeEstrutura, IconeFerramenta, IconeRecurso } from './IconesJogo';

interface PropsPainelMochila {
  aba: AbaMochila;
  onMudarAba: (aba: AbaMochila) => void;
  onFechar?: () => void;
  estado: EstadoSobrevivencia;
  slotSelecionado: number | null;
  onSelecionarSlot: (indice: number | null) => void;
  onConsumir: (recurso: IdRecurso, indiceSlot?: number) => void;
  onMoverSlot: (origem: number, destino: number) => void;
  onDescartarSlot: (indice: number, tudo?: boolean) => void;
  onOrganizarSlots: () => void;
  onPreparar: (receitaId: string) => void;
  onFabricarFerramenta: (id: IdFerramenta) => void;
  onSelecionarEstrutura: (id: IdEstrutura) => void;
  onProduzirAcesso: (tipo: 'escada' | 'ponte') => void;
}

const RECURSOS_MAOS_LIVRES: IdRecurso[] = [
  'graveto',
  'pedra_solta',
  'fibra',
  'concha',
  'fruta',
  'coco',
  'erva',
];

function resumoEfeitos(r: DefinicaoRecurso): string {
  const efeitos: string[] = [];
  if (r.consumo?.fome) efeitos.push(`+${r.consumo.fome} fome`);
  if (r.consumo?.energia) efeitos.push(`+${r.consumo.energia} energia`);
  if (r.consumo?.ferimento) {
    efeitos.push(
      r.consumo.ferimento < 0
        ? `${r.consumo.ferimento} ferimento`
        : `+${r.consumo.ferimento} ferimento`,
    );
  }
  if (r.usoEstrutura) {
    efeitos.push(`Armar sem gastar materiais (−${formatarNumeroCompacto(custoEnergiaEfetivo(4))} energia)`);
  }
  return efeitos.length > 0 ? efeitos.join(' · ') : r.ondeEncontrar;
}

function LinhaIngredientes({
  custo,
  inventario,
}: {
  custo: Ingrediente[];
  inventario: Partial<Record<IdRecurso, number>>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] tabular-nums">
      {custo.map((item) => {
        const def = RECURSOS[item.recurso];
        const tenho = inventario[item.recurso] ?? 0;
        const ok = tenho >= item.quantidade;
        return (
          <span
            key={item.recurso}
            title={`${def.nome}: ${tenho}/${item.quantidade}`}
            className="inline-flex items-center gap-1"
          >
            <IconeRecurso id={item.recurso} className={`h-4 w-4 ${ok ? '' : 'opacity-65'}`} />
            <span className={`font-mono ${ok ? 'text-emerald-300' : 'text-amber-300/80'}`}>
              {tenho}/{item.quantidade}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function PainelMochila({
  aba,
  onMudarAba,
  onFechar,
  estado,
  slotSelecionado,
  onSelecionarSlot,
  onConsumir,
  onMoverSlot,
  onDescartarSlot,
  onOrganizarSlots,
  onPreparar,
  onFabricarFerramenta,
  onSelecionarEstrutura,
  onProduzirAcesso,
}: PropsPainelMochila) {
  const [mostrarCatalogo, setMostrarCatalogo] = useState(false);
  const [modoMover, setModoMover] = useState(false);
  const [arrastandoIdx, setArrastandoIdx] = useState<number | null>(null);
  const [sobreIdx, setSobreIdx] = useState<number | null>(null);

  const totalSlots = capacidadeSlots(estado.estruturas);
  const slotsUsados = slotsOcupados(estado.slots);
  const proxEst = buscarEstruturasProximas(estado, 2);
  const trilhaPrincipal = LISTA_FERRAMENTAS.filter((f) => f.ramo === 'principal');
  const ferramentasPesca = LISTA_FERRAMENTAS.filter((f) => f.ramo === 'apoio' && f.subgrupo === 'pesca');
  const ferramentasCaca = LISTA_FERRAMENTAS.filter((f) => f.ramo === 'apoio' && f.subgrupo === 'caca');
  const ferramentasColeta = LISTA_FERRAMENTAS.filter(
    (f) => f.ramo === 'apoio' && f.subgrupo !== 'pesca' && f.subgrupo !== 'caca',
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [aba]);

  useEffect(() => {
    if (slotSelecionado === null || !estado.slots[slotSelecionado]) {
      setModoMover(false);
    }
  }, [estado.slots, slotSelecionado]);

  const slotAtivo = slotSelecionado !== null ? (estado.slots[slotSelecionado] ?? null) : null;
  const defAtiva = slotAtivo ? RECURSOS[slotAtivo.recurso] : null;

  const clicarSlot = (idx: number) => {
    const alvo = estado.slots[idx];

    if (modoMover && slotSelecionado !== null && estado.slots[slotSelecionado]) {
      if (idx !== slotSelecionado) {
        onMoverSlot(slotSelecionado, idx);
        onSelecionarSlot(idx);
      }
      setModoMover(false);
      return;
    }

    if (slotSelecionado !== null && estado.slots[slotSelecionado] && !alvo) {
      onMoverSlot(slotSelecionado, idx);
      onSelecionarSlot(idx);
      return;
    }

    if (alvo) {
      onSelecionarSlot(slotSelecionado === idx ? null : idx);
      setModoMover(false);
    } else {
      onSelecionarSlot(null);
      setModoMover(false);
    }
  };

  const renderCartaoApoio = (f: DefinicaoFerramenta) => {
    const possui = estado.ferramentas.includes(f.id);
    const temMat = temIngredientes(estado.inventario, f.custo);
    const custo = custoEnergiaEfetivo(f.custoEnergia);
    const custoTxt = formatarNumeroCompacto(custo);
    const semEnergia = !possui && temMat && estado.energia + 1e-6 < custo;
    const pode = !possui && temMat && estado.energia + 1e-6 >= custo;
    const recDesb = f.desbloqueia ? RECURSOS[f.desbloqueia] : null;
    const recExtra = f.desbloqueiaExtra ? RECURSOS[f.desbloqueiaExtra] : null;
    const dicaBotao = !temMat
      ? `Faltam recursos para ${f.nome}`
      : semEnergia
        ? 'Energia insuficiente'
        : `Fabricar ${f.nome} (−${custoTxt} energia · +1h)`;

    return (
      <div
        key={f.id}
        title={f.descricao}
        className={`rounded-md border px-2 py-2 ${
          possui
            ? 'border-emerald-400/30 bg-[#10201a]'
            : pode
              ? 'border-[#e7b963]/40 bg-[#181d17]'
              : 'border-slate-200/10 bg-[#131d28]'
        }`}
      >
        <div className="flex items-center gap-2">
          <IconeFerramenta id={f.id} className="h-7 w-7 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] leading-tight font-semibold text-white">{f.nome}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
              {recDesb ? (
                <>
                  <IconeRecurso id={recDesb.id} className="h-3.5 w-3.5 shrink-0" />
                  {recExtra && <IconeRecurso id={recExtra.id} className="h-3.5 w-3.5 shrink-0" />}
                  {f.velocidadeColeta && f.velocidadeColeta > 1 && (
                    <span className="font-mono font-semibold tabular-nums text-sky-300">
                      {formatarNumeroCompacto(f.velocidadeColeta)}×
                    </span>
                  )}
                  {f.bonusRendimento && (
                    <span className="font-mono font-semibold tabular-nums text-emerald-300">
                      +{f.bonusRendimento}
                    </span>
                  )}
                </>
              ) : (
                f.efeitoCurto && (
                  <span className="inline-flex min-w-0 items-center gap-1 text-emerald-300">
                    <Trees className="h-3 w-3 shrink-0" />
                    <span className="truncate">{f.efeitoCurto}</span>
                  </span>
                )
              )}
            </div>
          </div>
          {possui ? (
            <span
              title="Ferramenta obtida"
              aria-label="Obtida"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-emerald-500/15 text-emerald-300"
            >
              <Check className="h-4 w-4" />
            </span>
          ) : (
            <button
              type="button"
              disabled={!pode}
              onClick={() => onFabricarFerramenta(f.id)}
              aria-label={dicaBotao}
              title={dicaBotao}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#d9a441] text-[#0c1218] transition-colors hover:bg-[#e7b963] disabled:cursor-not-allowed disabled:bg-[#1a2633] disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
            >
              {pode ? (
                <Hammer className="h-3.5 w-3.5" />
              ) : semEnergia ? (
                <ZapOff className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
        {!possui && (
          <div className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-slate-200/8 pt-1.5">
            <LinhaIngredientes custo={f.custo} inventario={estado.inventario} />
            <span
              title={`Consome ${custoTxt} de energia`}
              className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] tabular-nums text-slate-400"
            >
              <Zap className="h-2.5 w-2.5" />−{custoTxt}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label="Mochila, ferramentas e construção"
      className="pointer-events-auto flex min-h-0 w-full flex-1 flex-col rounded-lg border border-slate-200/14 bg-[#0e161e] text-slate-100 shadow-2xl"
    >
      {/* Abas superiores em ícones */}
      <header className="flex shrink-0 items-center gap-1.5 border-b border-slate-200/10 px-2.5 py-2">
        <div role="tablist" className="grid flex-1 grid-cols-3 gap-1 rounded-md bg-[#141f2a] p-1">
          {(
            [
              { id: 'inventario', rotulo: 'Inventário', dica: 'Inventário (I)', icone: Backpack },
              { id: 'ferramentas', rotulo: 'Ferramentas', dica: 'Ferramentas (F)', icone: Wrench },
              { id: 'construir', rotulo: 'Construir', dica: 'Construir (B)', icone: Hammer },
            ] as const
          ).map((item) => {
            const ativo = aba === item.id;
            const Icone = item.icone;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                aria-label={item.rotulo}
                title={item.dica}
                onClick={() => onMudarAba(item.id)}
                className={`group relative flex h-8 items-center justify-center rounded transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                  ativo
                    ? 'bg-[#213243] text-[#e7b963]'
                    : 'text-slate-400 hover:bg-[#1a2836] hover:text-slate-200'
                }`}
              >
                <Icone className="h-4 w-4" />
                <span
                  role="tooltip"
                  className="pointer-events-none absolute top-full left-1/2 z-40 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded border border-slate-200/18 bg-[#0a1016] px-2 py-0.5 text-[11px] font-medium text-slate-100 opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100"
                >
                  {item.dica}
                </span>
              </button>
            );
          })}
        </div>
        {onFechar && (
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar painel"
            title="Fechar painel"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-[#1a2836] hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </header>

      {/* Conteúdo rolável */}
      <div
        ref={scrollRef}
        className="scroll-fino min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2.5 py-2.5"
      >
        {aba === 'inventario' && (
          <div className="space-y-3">
            {/* Cabeçalho de slots + botões de ícone (Slots / Catálogo / Organizar) */}
            <div className="flex items-center justify-between gap-1.5">
              <span className="whitespace-nowrap font-mono text-[10.5px] tabular-nums text-slate-300">
                {slotsUsados}/{totalSlots} · máx. {MAX_PILHA_SLOT}
              </span>
              <div className="flex items-center gap-1">
                {!mostrarCatalogo && (
                  <button
                    type="button"
                    disabled={slotsUsados === 0}
                    onClick={() => {
                      onOrganizarSlots();
                      onSelecionarSlot(null);
                      setModoMover(false);
                    }}
                    aria-label="Organizar e empilhar itens"
                    title="Organizar e empilhar itens"
                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200/12 bg-[#141f2a] text-slate-300 transition-colors hover:bg-[#1e2e3e] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                )}
                <div className="flex items-center gap-0.5 rounded bg-[#141f2a] p-0.5">
                  <button
                    type="button"
                    onClick={() => setMostrarCatalogo(false)}
                    aria-label="Ver slots da mochila"
                    aria-pressed={!mostrarCatalogo}
                    title="Slots da mochila"
                    className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
                      !mostrarCatalogo
                        ? 'bg-[#213243] text-[#e7b963]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMostrarCatalogo(true);
                      setModoMover(false);
                    }}
                    aria-label={`Ver catálogo de ${LISTA_RECURSOS.length} itens`}
                    aria-pressed={mostrarCatalogo}
                    title={`Catálogo de recursos (${LISTA_RECURSOS.length})`}
                    className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
                      mostrarCatalogo
                        ? 'bg-[#213243] text-[#e7b963]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Ferramentas obtidas (tira compacta de ícones) */}
            {estado.ferramentas.length > 0 && (
              <div
                aria-label="Ferramentas obtidas"
                className="flex flex-wrap items-center gap-1 border-t border-slate-200/10 pt-2.5"
              >
                {estado.ferramentas.map((id) => {
                  const f = FERRAMENTAS[id];
                  return (
                    <span
                      key={id}
                      title={`${f.nome} · ${f.desbloqueia ? `libera ${RECURSOS[f.desbloqueia].nome}` : (f.efeitoCurto ?? f.descricao)}`}
                      className="flex h-8 w-8 items-center justify-center rounded border border-emerald-400/25 bg-[#10201a]"
                    >
                      <IconeFerramenta id={id} className="h-5 w-5" />
                    </span>
                  );
                })}
              </div>
            )}

            {!mostrarCatalogo ? (
              <>
                {/* Grade de 20 slots (4 colunas × 5 linhas) — cada slot suporta até 19 do mesmo item */}
                <div
                  role="grid"
                  aria-label={`Slots da mochila (${totalSlots})`}
                  className="grid grid-cols-4 gap-1.5"
                >
                  {Array.from({ length: totalSlots }, (_, idx) => {
                    const slot = estado.slots[idx] ?? null;
                    const def = slot ? RECURSOS[slot.recurso] : null;
                    const selecionado = slotSelecionado === idx;
                    const alvoDestaque = sobreIdx === idx;
                    const cheio = slot !== null && slot.quantidade >= MAX_PILHA_SLOT;
                    const tituloSlot =
                      slot && def
                        ? `${def.nome} (${slot.quantidade}/${MAX_PILHA_SLOT})${
                            def.consumo
                              ? ` · ${resumoEfeitos(def)}`
                              : def.usoEstrutura
                                ? ' · Duplo clique para armar'
                                : ''
                          }`
                        : `Slot ${idx + 1} vazio`;

                    return (
                      <button
                        key={idx}
                        type="button"
                        data-slot-index={idx}
                        draggable={slot !== null}
                        aria-label={tituloSlot}
                        title={tituloSlot}
                        onClick={() => clicarSlot(idx)}
                        onDoubleClick={() => {
                          if (slot && (def?.consumo || def?.usoEstrutura)) {
                            onConsumir(slot.recurso, idx);
                          }
                        }}
                        onDragStart={(e) => {
                          if (!slot) {
                            e.preventDefault();
                            return;
                          }
                          setArrastandoIdx(idx);
                          onSelecionarSlot(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (sobreIdx !== idx) setSobreIdx(idx);
                        }}
                        onDragLeave={() => {
                          if (sobreIdx === idx) setSobreIdx(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const raw = e.dataTransfer.getData('text/plain');
                          const origem = arrastandoIdx ?? (raw !== '' ? Number(raw) : NaN);
                          setSobreIdx(null);
                          setArrastandoIdx(null);
                          if (!Number.isNaN(origem) && origem !== idx) {
                            onMoverSlot(origem, idx);
                            onSelecionarSlot(idx);
                            setModoMover(false);
                          }
                        }}
                        onDragEnd={() => {
                          setArrastandoIdx(null);
                          setSobreIdx(null);
                        }}
                        className={`relative flex aspect-square items-center justify-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                          alvoDestaque
                            ? 'border-emerald-400 bg-[#153025]'
                            : selecionado
                              ? 'border-[#e7b963] bg-[#1e2d3b]'
                              : modoMover && !slot
                                ? 'border-dashed border-[#e7b963]/50 bg-[#13202b] hover:border-[#e7b963]'
                                : slot
                                  ? 'border-slate-200/18 bg-[#15222f] hover:border-[#e7b963]/55'
                                  : 'border-slate-200/8 bg-[#111a24] hover:border-slate-200/16'
                        } ${arrastandoIdx === idx ? 'opacity-45' : ''}`}
                      >
                        {slot && (
                          <>
                            <IconeRecurso id={slot.recurso} className="pointer-events-none h-8 w-8" />
                            <span
                              className={`pointer-events-none absolute right-1 bottom-0.5 font-mono text-[11px] leading-none font-semibold tabular-nums [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] ${
                                cheio ? 'text-[#e7b963]' : 'text-white'
                              }`}
                            >
                              {slot.quantidade}
                            </span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Detalhe e ações em ícone do slot selecionado */}
                <div className="min-h-[52px] border-t border-slate-200/10 pt-2">
                  {slotAtivo && defAtiva && slotSelecionado !== null ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <IconeRecurso id={slotAtivo.recurso} className="h-8 w-8 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-1.5 text-[11px]">
                            <span className="truncate font-semibold text-white">{defAtiva.nome}</span>
                            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-slate-300">
                              {slotAtivo.quantidade}/{MAX_PILHA_SLOT}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">
                            {modoMover ? 'Clique no slot de destino' : resumoEfeitos(defAtiva)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        {(defAtiva.consumo || defAtiva.usoEstrutura) && (
                          <button
                            type="button"
                            onClick={() => onConsumir(slotAtivo.recurso, slotSelecionado)}
                            aria-label={`${defAtiva.consumo?.rotulo ?? 'Armar'} ${defAtiva.nome}`}
                            title={defAtiva.consumo?.rotulo ?? 'Armar no chão'}
                            className="flex h-7 w-7 items-center justify-center rounded border border-emerald-400/35 bg-[#122a20] text-emerald-200 transition-colors hover:bg-[#1a3c2e] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                          >
                            {defAtiva.usoEstrutura ? (
                              <Hammer className="h-3.5 w-3.5" />
                            ) : defAtiva.categoria === 'cura' ? (
                              <HeartPulse className="h-3.5 w-3.5" />
                            ) : (
                              <Utensils className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setModoMover((v) => !v)}
                          aria-label="Mover ou trocar de slot"
                          aria-pressed={modoMover}
                          title="Mover ou trocar de slot"
                          className={`flex h-7 w-7 items-center justify-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                            modoMover
                              ? 'border-[#e7b963] bg-[#d9a441] text-[#0c1218]'
                              : 'border-slate-200/14 bg-[#141f2a] text-slate-200 hover:bg-[#1e2f40]'
                          }`}
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => onDescartarSlot(slotSelecionado, e.shiftKey)}
                          aria-label={`Descartar 1 ${defAtiva.nome}`}
                          title="Descartar 1 (Shift: pilha inteira)"
                          className="flex h-7 w-7 items-center justify-center rounded border border-slate-200/14 bg-[#141f2a] text-slate-300 transition-colors hover:border-red-400/35 hover:bg-[#281418] hover:text-red-200 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="py-1 text-center text-[10.5px] leading-snug text-slate-400">
                      {slotsUsados === 0
                        ? 'Vazia · pressione E para coletar'
                        : 'Clique para selecionar · arraste · duplo clique usa'}
                    </p>
                  )}
                </div>
              </>
            ) : (
              /* Catálogo completo de todos os 23 recursos com seus ícones */
              <section className="space-y-3 border-t border-slate-200/10 pt-2.5">
                {ORDEM_CATEGORIAS_RECURSO.map((cat) => {
                  const itens = LISTA_RECURSOS.filter((r) => r.categoria === cat.id);
                  return (
                    <div key={cat.id} className="space-y-1">
                      <h3 className="text-[11px] font-semibold text-slate-400">{cat.rotulo}</h3>
                      <div className="divide-y divide-slate-200/8">
                        {itens.map((r) => {
                          const qtd = estado.inventario[r.id] ?? 0;
                          return (
                            <div key={r.id} className="flex items-center gap-2.5 py-1.5">
                              <IconeRecurso
                                id={r.id}
                                className={`h-7 w-7 shrink-0 ${qtd > 0 ? '' : 'opacity-65'}`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 text-xs">
                                  <span className={`truncate font-medium ${qtd > 0 ? 'text-white' : 'text-slate-300'}`}>
                                    {r.nome}
                                  </span>
                                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                                    ×{qtd}
                                  </span>
                                  {r.ferramentaNecessaria && (
                                    <span
                                      title={`Requer ${FERRAMENTAS[r.ferramentaNecessaria].nome}`}
                                      className="inline-flex shrink-0 items-center"
                                    >
                                      <IconeFerramenta id={r.ferramentaNecessaria} className="h-3.5 w-3.5 opacity-80" />
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-[10px] text-slate-400" title={resumoEfeitos(r)}>
                                  {resumoEfeitos(r)}
                                </p>
                              </div>
                              {(r.consumo || r.usoEstrutura) && qtd > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onConsumir(r.id)}
                                  aria-label={`${r.consumo?.rotulo ?? 'Armar'} ${r.nome}`}
                                  title={r.consumo?.rotulo ?? 'Armar no chão'}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-emerald-400/35 bg-[#122a20] text-emerald-200 hover:bg-[#1a3c2e] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                                >
                                  {r.usoEstrutura ? (
                                    <Hammer className="h-3.5 w-3.5" />
                                  ) : r.categoria === 'cura' ? (
                                    <HeartPulse className="h-3.5 w-3.5" />
                                  ) : (
                                    <Utensils className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {/* Preparo de comida e curativos */}
            <section className="space-y-1 border-t border-slate-200/12 pt-3">
              <h2 className="text-[11px] font-semibold text-slate-300">Preparar</h2>
              <div className="divide-y divide-slate-200/8">
                {LISTA_RECEITAS.map((rec) => {
                  const temEst =
                    !rec.requerEstrutura || proxEst.some((e) => rec.requerEstrutura!.includes(e.tipo));
                  const temMat = temIngredientes(estado.inventario, rec.custo);
                  const custo = custoEnergiaEfetivo(rec.custoEnergia);
                  const semEnergia = temEst && temMat && estado.energia + 1e-6 < custo;
                  const pode = temEst && temMat && estado.energia + 1e-6 >= custo;
                  const precisaFogo = rec.requerEstrutura !== null;
                  const dicaBotao = !temEst
                    ? 'Aproxime-se de uma fogueira ou fornalha'
                    : !temMat
                      ? 'Ingredientes insuficientes'
                      : semEnergia
                        ? 'Energia insuficiente'
                        : `Preparar ${rec.nome} (−${formatarNumeroCompacto(custo)} energia · +1h)`;

                  return (
                    <div key={rec.id} className="flex items-center gap-2 py-2" title={rec.descricao}>
                      <IconeRecurso id={rec.saida} className="h-6 w-6 shrink-0" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1 text-[11px]">
                          <span className="truncate font-medium text-white">{rec.nome}</span>
                          {!temEst && (
                            <span title="Requer fogueira ou fornalha por perto" className="shrink-0 text-amber-300/75">
                              <Flame className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <LinhaIngredientes custo={rec.custo} inventario={estado.inventario} />
                      </div>
                      <button
                        type="button"
                        disabled={!pode}
                        onClick={() => onPreparar(rec.id)}
                        aria-label={dicaBotao}
                        title={dicaBotao}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#d9a441] text-[#0c1218] transition-colors hover:bg-[#e7b963] disabled:cursor-not-allowed disabled:bg-[#16222f] disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                      >
                        {pode ? (
                          precisaFogo ? (
                            <Flame className="h-3.5 w-3.5" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )
                        ) : semEnergia ? (
                          <ZapOff className="h-3.5 w-3.5" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {aba === 'ferramentas' && (
          <div className="space-y-3">
            {/* Raiz: coleta com as mãos (ícones dos 7 recursos) */}
            <div className="rounded-md border border-slate-200/10 bg-[#131d28] px-2.5 py-2">
              <p className="text-[10.5px] font-medium text-slate-400">Nível 0 · Mãos livres</p>
              <div className="mt-1.5 flex items-center justify-between gap-0.5">
                {RECURSOS_MAOS_LIVRES.map((id) => (
                  <span key={id} title={RECURSOS[id].nome}>
                    <IconeRecurso id={id} className="h-5 w-5" />
                  </span>
                ))}
              </div>
            </div>

            {/* Trilha principal de escalonação */}
            <div className="space-y-0">
              {trilhaPrincipal.map((f) => {
                const possui = estado.ferramentas.includes(f.id);
                const temMat = temIngredientes(estado.inventario, f.custo);
                const custo = custoEnergiaEfetivo(f.custoEnergia);
                const custoTxt = formatarNumeroCompacto(custo);
                const semEnergia = !possui && temMat && estado.energia + 1e-6 < custo;
                const pode = !possui && temMat && estado.energia + 1e-6 >= custo;
                const recDesb = f.desbloqueia ? RECURSOS[f.desbloqueia] : null;
                const dicaBotao = !temMat
                  ? `Faltam recursos para ${f.nome}`
                  : semEnergia
                    ? 'Energia insuficiente'
                    : `Fabricar ${f.nome} (−${custoTxt} energia · +1h)`;

                return (
                  <div key={f.id}>
                    <div className="flex justify-center py-0.5 text-slate-600" aria-hidden="true">
                      <ArrowDown className="h-3 w-3" />
                    </div>
                    <div
                      title={f.descricao}
                      className={`rounded-md border px-2 py-2 ${
                        possui
                          ? 'border-emerald-400/30 bg-[#10201a]'
                          : pode
                            ? 'border-[#e7b963]/40 bg-[#181d17]'
                            : 'border-slate-200/10 bg-[#131d28]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <IconeFerramenta id={f.id} className="h-7 w-7 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 text-[11px]">
                            <span className="font-mono text-[10px] tabular-nums text-slate-400">
                              {f.nivel}.
                            </span>
                            <span className="truncate font-semibold text-white">{f.nome}</span>
                          </div>
                          {recDesb && (
                            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[#e7b963]">
                              <IconeRecurso id={recDesb.id} className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate text-slate-200">{recDesb.nome}</span>
                            </div>
                          )}
                        </div>

                        {possui ? (
                          <span
                            title="Ferramenta obtida"
                            aria-label="Obtida"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-emerald-500/15 text-emerald-300"
                          >
                            <Check className="h-4 w-4" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!pode}
                            onClick={() => onFabricarFerramenta(f.id)}
                            aria-label={dicaBotao}
                            title={dicaBotao}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#d9a441] text-[#0c1218] transition-colors hover:bg-[#e7b963] disabled:cursor-not-allowed disabled:bg-[#1a2633] disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                          >
                            {pode ? (
                              <Hammer className="h-3.5 w-3.5" />
                            ) : semEnergia ? (
                              <ZapOff className="h-3.5 w-3.5" />
                            ) : (
                              <Lock className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {!possui && (
                        <div className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-slate-200/8 pt-1.5">
                          <LinhaIngredientes custo={f.custo} inventario={estado.inventario} />
                          <span
                            title={`Consome ${custoTxt} de energia`}
                            className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] tabular-nums text-slate-400"
                          >
                            <Zap className="h-2.5 w-2.5" />−{custoTxt}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pesca */}
            <section className="space-y-1.5 border-t border-slate-200/12 pt-2.5">
              <h2 className="text-[11px] font-semibold text-sky-200">Pesca</h2>
              <div className="space-y-1.5">{ferramentasPesca.map(renderCartaoApoio)}</div>
            </section>

            {/* Caça */}
            <section className="space-y-1.5 border-t border-slate-200/12 pt-2.5">
              <h2 className="text-[11px] font-semibold text-amber-200">Caça</h2>
              <div className="space-y-1.5">{ferramentasCaca.map(renderCartaoApoio)}</div>
            </section>

            {/* Escavação / apoio */}
            {ferramentasColeta.length > 0 && (
              <section className="space-y-1.5 border-t border-slate-200/12 pt-2.5">
                <h2 className="text-[11px] font-semibold text-slate-300">Apoio</h2>
                <div className="space-y-1.5">{ferramentasColeta.map(renderCartaoApoio)}</div>
              </section>
            )}
          </div>
        )}

        {aba === 'construir' && (
          <div className="divide-y divide-slate-200/10">
            {LISTA_ESTRUTURAS.map((est) => {
              const temMat = temIngredientes(estado.inventario, est.custo);
              const custo = custoEnergiaEfetivo(est.custoEnergia);
              const custoTxt = formatarNumeroCompacto(custo);
              const semEnergia = temMat && estado.energia + 1e-6 < custo;
              const pode = temMat && estado.energia + 1e-6 >= custo;
              const acessoTipo = est.id === 'escada' || est.id === 'ponte' ? est.id : null;
              const qtdReserva = acessoTipo ? (estado.reservaAcesso?.[acessoTipo] ?? 0) : 0;
              const qtdFeita = estado.estruturas.filter((e) => e.tipo === est.id).length;
              const dicaBotao = !temMat
                ? `Faltam recursos para ${est.nome}`
                : semEnergia
                  ? 'Energia insuficiente'
                  : acessoTipo
                    ? `Produzir ${est.nome} (−${custoTxt} energia · +1h)`
                    : `Posicionar ${est.nome} (−${custoTxt} energia · +1h)`;

              return (
                <div key={est.id} className="space-y-1.5 py-2.5 first:pt-0">
                  <div className="flex items-center gap-2">
                    <IconeEstrutura id={est.id} className="h-7 w-7 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-[11px]">
                        <span className="truncate font-semibold text-white">{est.nome}</span>
                        {est.objetivoFinal && (
                          <span className="shrink-0 text-[9.5px] font-medium text-[#e7b963]">
                            · Meta
                          </span>
                        )}
                        {qtdReserva > 0 && (
                          <span
                            title="Prontas para construção automática ao atravessar"
                            className="shrink-0 font-mono text-[10px] tabular-nums text-sky-300"
                          >
                            {qtdReserva}× pronta
                          </span>
                        )}
                        {qtdFeita > 0 && (
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-emerald-300">
                            ×{qtdFeita}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[10px] text-slate-400" title={est.resumo}>
                        {est.resumo}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!pode}
                      onClick={() =>
                        acessoTipo ? onProduzirAcesso(acessoTipo) : onSelecionarEstrutura(est.id)
                      }
                      aria-label={dicaBotao}
                      title={dicaBotao}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#d9a441] text-[#0c1218] transition-colors hover:bg-[#e7b963] disabled:cursor-not-allowed disabled:bg-[#1a2633] disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                    >
                      {pode ? (
                        acessoTipo ? (
                          <Plus className="h-3.5 w-3.5" />
                        ) : (
                          <Hammer className="h-3.5 w-3.5" />
                        )
                      ) : semEnergia ? (
                        <ZapOff className="h-3.5 w-3.5" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <LinhaIngredientes custo={est.custo} inventario={estado.inventario} />
                    <span
                      title={`${est.regraTerreno} · −${custoTxt} energia`}
                      className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] tabular-nums text-slate-400"
                    >
                      <Zap className="h-2.5 w-2.5" />−{custoTxt}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
