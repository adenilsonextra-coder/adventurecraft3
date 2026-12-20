/**
 * HUD principal do modo de sobrevivência:
 *   - Barra horizontal superior: dia, relógio, fome por hora, pontos, chuva e barras vitais
 *   - Esquerda (abaixo da barra): painel de itens, ferramentas e construção com altura expandida
 *   - Direita (acima do minimapa): card da missão de resgate
 *   - Topo central (abaixo da barra): avisos, informação de trajetória (com tempo) e card vermelho de ameaças
 *   - Base central: ações contextuais e dock principal em botões de ícone intuitivos
 */

import {
  AlertTriangle,
  Backpack,
  Bandage,
  BedDouble,
  Clock,
  CloudRain,
  Compass,
  Drumstick,
  Flame,
  Hammer,
  HeartPulse,
  Layers,
  Lock,
  LogOut,
  Menu,
  Moon,
  PackageOpen,
  Plane,
  Radio,
  RotateCcw,
  ShieldAlert,
  Swords,
  Utensils,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ESTRUTURAS, FERRAMENTAS, INFO_PREDADORES, LISTA_FERRAMENTAS, RECURSOS, ehPredador } from '../jogo/dadosJogo';
import {
  CUSTO_ENERGIA_DESMONTAR_BARRACA,
  LIMIAR_AVISO_FOME,
  LIMIAR_FOME_CRITICA,
  calcularDescontoFomeHora,
  capacidadeSlots,
  custoEnergiaEfetivo,
  faunaEstaAtiva,
  formatarNumeroCompacto,
  slotsOcupados,
} from '../jogo/logicaJogo';
import {
  DURACAO_RESGATE_HORAS,
  MINUTOS_POR_PASSO,
  RAIO_DETECCAO_CANIBAL,
  RAIO_DETECCAO_PREDADOR,
  type AbaMochila,
  type AvisoJogo,
  type CanibalTribal,
  type CoordTile,
  type EstadoSobrevivencia,
  type EstruturaConstruida,
  type IdEstrutura,
  type IdRecurso,
  type OpcaoColeta,
  type PontoInteresse,
  type ResumoTrajeto,
  type TriboIndigena,
  type ZonaChuva,
} from '../jogo/tiposJogo';
import type { QualidadeGrafica } from '../tipos';
import { IconeEstrutura, IconePoi, IconeRecurso } from './IconesJogo';

interface PropsHudSobrevivencia {
  estado: EstadoSobrevivencia;
  abaAberta: AbaMochila | null;
  onAlternarAba: (aba: AbaMochila) => void;
  painelLateral?: ReactNode;
  slotSelecionado: number | null;
  onConsumir: (recurso: IdRecurso, indiceSlot?: number) => void;
  coletas: OpcaoColeta[];
  poisProximos: PontoInteresse[];
  estruturasProximas: EstruturaConstruida[];
  zonaChuvaAtual: ZonaChuva | null;
  horasChuvaRestantes: number;
  canibalAlvo: CanibalTribal | null;
  triboParaSaquear: TriboIndigena | null;
  onColetar: (opcao: OpcaoColeta) => void;
  onAbrirPoi: (poiId: string) => void;
  onColetarEstrutura: (estruturaId: string) => void;
  onDesmontarBarraca: (estruturaId: string) => void;
  onEnfrentarCanibal: (canibalId: string) => void;
  onSaquearTribo: (triboId: string) => void;
  onColetarComunicador: () => void;
  onAcionarTorre: () => void;
  onDescansar: (modo: 'chao' | 'cama' | 'barraca') => void;
  onAbrirFogueira: () => void;
  construindo: IdEstrutura | null;
  onCancelarConstrucao: () => void;
  trajetoHover?: ResumoTrajeto | null;
  aviso: AvisoJogo | null;
  qualidade: QualidadeGrafica;
  onMudarQualidade: (q: QualidadeGrafica) => void;
  mostrarModosDebug: boolean;
  onAlternarModosDebug: () => void;
  onReiniciarMesmaIlha: () => void;
  onVoltarGerador: () => void;
  primeiraPessoa?: boolean;
  pointerLockAtivo?: boolean;
}

function formatarRelogio(hora: number): string {
  const norm = ((hora % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatarContagemResgate(horasRestantes: number): string {
  const totalMin = Math.max(0, Math.ceil(horasRestantes * 60));
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, '0')}h ${String(mm).padStart(2, '0')}m`;
}

function formatarTempoTrajeto(minutos: number): string {
  const total = Math.max(0, Math.round(minutos));
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  if (hh === 0) return `${mm} min`;
  if (mm === 0) return `${hh}h`;
  return `${hh}h ${String(mm).padStart(2, '0')}m`;
}

function direcaoCardinal(de: CoordTile, para: CoordTile): string {
  const dx = para.x - de.x;
  const dy = para.y - de.y;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return 'aqui';
  const ang = Math.atan2(dy, dx) * (180 / Math.PI);
  if (ang >= -22.5 && ang < 22.5) return 'L';
  if (ang >= 22.5 && ang < 67.5) return 'SE';
  if (ang >= 67.5 && ang < 112.5) return 'S';
  if (ang >= 112.5 && ang < 157.5) return 'SO';
  if (ang >= 157.5 || ang < -157.5) return 'O';
  if (ang >= -157.5 && ang < -112.5) return 'NO';
  if (ang >= -112.5 && ang < -67.5) return 'N';
  return 'NE';
}

function corFerimento(v: number): { texto: string; cor: string } {
  if (v <= 0) return { texto: 'Ileso', cor: '#4aa880' };
  if (v < 30) return { texto: 'Leve', cor: '#d9a441' };
  if (v < 65) return { texto: 'Moderado', cor: '#e0723b' };
  return { texto: 'Crítico', cor: '#dc4c4c' };
}

function corFome(v: number): { texto: string; cor: string } {
  if (v >= 65) return { texto: 'Saciado', cor: '#d9a441' };
  if (v >= 30) return { texto: 'Com fome', cor: '#e07a3b' };
  if (v > 0) return { texto: 'Fraco', cor: '#dc4c4c' };
  return { texto: 'Zerada', cor: '#dc4c4c' };
}

function corEnergia(v: number): { texto: string; cor: string } {
  if (v >= 60) return { texto: 'Disposto', cor: '#3ca37c' };
  if (v >= 25) return { texto: 'Cansado', cor: '#d9a441' };
  return { texto: 'Exausto', cor: '#dc4c4c' };
}

function Dica({ texto, baixo = false }: { texto: string; baixo?: boolean }) {
  return (
    <span
      role="tooltip"
      className={`pointer-events-none absolute left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded border border-slate-200/18 bg-[#0a1016] px-2 py-1 text-[11px] font-medium text-slate-100 opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100 ${
        baixo ? 'top-full mt-2' : 'bottom-full mb-2'
      }`}
    >
      {texto}
    </span>
  );
}

function BarraVital({
  icone,
  rotulo,
  valor,
  cor,
  titulo,
  detalhe,
}: {
  icone: React.ReactNode;
  rotulo: string;
  valor: number;
  cor: string;
  titulo: string;
  detalhe?: string;
}) {
  const fracao = Math.max(0, Math.min(1, valor / 100));
  return (
    <div title={titulo} className="min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-100">
          {icone}
          <span className="truncate">{rotulo}</span>
          {detalhe && (
            <span className="hidden truncate text-[10.5px] font-normal text-rose-200/85 xl:inline">
              · {detalhe}
            </span>
          )}
        </span>
        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-white">
          {formatarNumeroCompacto(valor)}/100
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-sm border border-slate-200/10 bg-[#172330]">
        <div
          className="h-full w-full origin-left transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${fracao})`, backgroundColor: cor }}
        />
      </div>
    </div>
  );
}

export function HudSobrevivencia({
  estado,
  abaAberta,
  onAlternarAba,
  painelLateral,
  slotSelecionado,
  onConsumir,
  coletas,
  poisProximos,
  estruturasProximas,
  zonaChuvaAtual,
  horasChuvaRestantes,
  canibalAlvo,
  triboParaSaquear,
  onColetar,
  onAbrirPoi,
  onColetarEstrutura,
  onDesmontarBarraca,
  onEnfrentarCanibal,
  onSaquearTribo,
  onColetarComunicador,
  onAcionarTorre,
  onDescansar,
  onAbrirFogueira,
  construindo,
  onCancelarConstrucao,
  trajetoHover,
  aviso,
  qualidade,
  onMudarQualidade,
  mostrarModosDebug,
  onAlternarModosDebug,
  onReiniciarMesmaIlha,
  onVoltarGerador,
  primeiraPessoa = false,
  pointerLockAtivo = false,
}: PropsHudSobrevivencia) {
  const [menuAberto, setMenuAberto] = useState(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const slotAtivo = slotSelecionado !== null ? (estado.slots[slotSelecionado] ?? null) : null;
  const defAtiva = slotAtivo ? RECURSOS[slotAtivo.recurso] : null;

  const stFer = corFerimento(estado.ferimento);
  const stFom = corFome(estado.fome);
  const stEne = corEnergia(estado.energia);
  const gastoHora = calcularDescontoFomeHora(estado.energia);

  const slotsUsados = slotsOcupados(estado.slots);
  const totalSlots = capacidadeSlots(estado.estruturas);
  const mochilaCheia = slotsUsados >= totalSlots;

  const barracaAlvo = estruturasProximas.find((e) => e.tipo === 'barraca') ?? null;
  const barracaProxima = barracaAlvo !== null;
  const camaProxima = estruturasProximas.some((e) => e.tipo === 'cama');
  const fogoProximo = estruturasProximas.some((e) => e.tipo === 'fogueira' || e.tipo === 'fornalha');
  const custoDesmontarBarraca = custoEnergiaEfetivo(CUSTO_ENERGIA_DESMONTAR_BARRACA);
  const modoDescanso: 'chao' | 'cama' | 'barraca' = barracaProxima
    ? 'barraca'
    : camaProxima
      ? 'cama'
      : 'chao';
  const horasDescanso = modoDescanso === 'barraca' ? '5h' : modoDescanso === 'cama' ? '3h' : '1h';
  const dicaDescanso =
    modoDescanso === 'barraca'
      ? 'Dormir 5h na barraca · −5% ferimento (Z)'
      : modoDescanso === 'cama'
        ? 'Dormir 3h na cama · −3% ferimento (Z)'
        : 'Descansar 1h no chão · −1% ferimento (Z)';

  const totalFerramentas = LISTA_FERRAMENTAS.length;
  const horasAteMorrerFome = Math.max(1, Math.ceil((100 - estado.ferimento) / 10));
  const alertaFome =
    estado.morto || estado.fome > LIMIAR_AVISO_FOME
      ? null
      : estado.fome === 0
        ? estado.ferimento >= 70
          ? {
              nivel: 'mortal' as const,
              curto: 'Fome zerada · coma agora!',
              texto: `Perigo mortal: morrendo de fome! Coma agora (restam ~${horasAteMorrerFome}h).`,
            }
          : {
              nivel: 'zero' as const,
              curto: 'Fome zerada · −10 saúde/h',
              texto: `Morrendo de fome — −10 saúde/h. Coma agora (restam ~${horasAteMorrerFome}h).`,
            }
        : estado.fome <= LIMIAR_FOME_CRITICA
          ? {
              nivel: 'critica' as const,
              curto: 'Fome crítica · coma logo',
              texto: 'Fome crítica — coma logo antes de começar a perder saúde.',
            }
          : {
              nivel: 'baixa' as const,
              curto: 'Fome baixa',
              texto: 'Fome baixa — procure comida em breve.',
            };

  const coletasLivres = coletas.filter((c) => !c.bloqueado);
  const primeiraBloqueada = coletas.find((c) => c.bloqueado);
  const estruturasProntas = estruturasProximas.filter((e) => e.estoque.length > 0);
  const descobertos = estado.pois.filter((p) => p.coletado).length;

  const missao = estado.missao;
  const distAviao = Math.round(Math.hypot(missao.aviao.x - estado.jogador.x, missao.aviao.y - estado.jogador.y));
  const distTorre = Math.round(Math.hypot(missao.torre.x - estado.jogador.x, missao.torre.y - estado.jogador.y));
  const distZona = Math.round(
    Math.hypot(missao.helicoptero.centroZona.x - estado.jogador.x, missao.helicoptero.centroZona.y - estado.jogador.y),
  );
  const podePegarComunicador =
    !missao.comunicadorColetado &&
    Math.max(Math.abs(estado.jogador.x - missao.aviao.x), Math.abs(estado.jogador.y - missao.aviao.y)) <= 2;
  const podeAcionarTorre =
    missao.comunicadorColetado &&
    missao.etapa === 2 &&
    Math.max(Math.abs(estado.jogador.x - missao.torre.x), Math.abs(estado.jogador.y - missao.torre.y)) <= 2;
  const horasRestantesResgate =
    missao.etapa === 3 && missao.chamadaFeitaHora !== null
      ? Math.max(0, DURACAO_RESGATE_HORAS - (estado.horaTotal - missao.chamadaFeitaHora))
      : 0;

  let predadorProximo: { nome: string; dist: number; perseguindo: boolean } | null = null;
  for (const animal of estado.fauna) {
    if (!ehPredador(animal.tipo)) continue;
    if (!faunaEstaAtiva(estado.esgotados, animal, estado.horaTotal)) continue;
    const d = Math.round(Math.hypot(animal.x - estado.jogador.x, animal.y - estado.jogador.y));
    const perseguindo = Boolean(animal.emPerseguicao) || d <= RAIO_DETECCAO_PREDADOR;
    if (perseguindo && (!predadorProximo || d < predadorProximo.dist)) {
      predadorProximo = {
        nome: INFO_PREDADORES[animal.tipo].nome,
        dist: d,
        perseguindo: Boolean(animal.emPerseguicao),
      };
    }
  }

  let canibalProximo: { dist: number; perseguindo: boolean } | null = null;
  for (const c of estado.canibais ?? []) {
    if (c.derrotado || c.vida <= 0) continue;
    const d = Math.round(Math.hypot(c.x - estado.jogador.x, c.y - estado.jogador.y));
    const perseguindo = Boolean(c.emPerseguicao) || d <= RAIO_DETECCAO_CANIBAL;
    if (perseguindo && (!canibalProximo || d < canibalProximo.dist)) {
      canibalProximo = { dist: d, perseguindo: Boolean(c.emPerseguicao) };
    }
  }

  const regioesFeridas =
    estado.ferimento > 0
      ? [
          { rotulo: 'Cabeça', valor: estado.ferimentosRegioes.cabeca },
          { rotulo: 'Tronco', valor: estado.ferimentosRegioes.tronco },
          { rotulo: 'Braços', valor: estado.ferimentosRegioes.bracos },
          { rotulo: 'Perna', valor: estado.ferimentosRegioes.perna },
        ]
          .filter((r) => r.valor >= 4)
          .sort((a, b) => b.valor - a.valor)
      : [];

  const resumoRegioesFeridas =
    regioesFeridas.length > 0
      ? regioesFeridas.map((r) => `${r.rotulo} ${Math.round(r.valor)}%`).join(' · ')
      : undefined;
  const tempoTrajetoMinutos = trajetoHover
    ? (trajetoHover.tempoMinutos ?? trajetoHover.passos * MINUTOS_POR_PASSO)
    : 0;

  return (
    <>
      {/* Mira central estática e discreta para primeira pessoa */}
      {primeiraPessoa && !abaAberta && !estado.morto && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-white/85 ring-1 ring-black/65" />
        </div>
      )}

      {/* Dica compacta de controles em primeira pessoa */}
      {primeiraPessoa && !abaAberta && !estado.morto && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-10 -translate-x-1/2 rounded border border-slate-200/12 bg-[#0e161e]/85 px-2.5 py-1 text-[11px] font-medium text-slate-200/90 shadow-md">
          {pointerLockAtivo
            ? 'WASD mover · Shift correr · Mouse olhar · E interagir · Esc liberar cursor'
            : 'WASD mover · Shift correr · Arrastar ou clicar olhar · E interagir'}
        </div>
      )}

      {/* Moldura superior e laterais superiores: barra horizontal full-width + painéis abaixo sem sobreposição */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col gap-2.5 p-3 sm:p-4">
        {/* Barra horizontal superior de estado (barras vitais à esquerda ocupando todo o espaço livre; dia e hora à direita) */}
        <section
          aria-label="Estado do sobrevivente"
          className={`pointer-events-auto flex w-full shrink-0 flex-col gap-x-5 gap-y-2.5 rounded-lg border bg-[#0e161e]/96 px-4 py-2.5 text-slate-100 shadow-xl lg:flex-row lg:items-center lg:justify-between ${
            alertaFome && (alertaFome.nivel === 'mortal' || alertaFome.nivel === 'zero')
              ? 'border-red-400/50'
              : alertaFome?.nivel === 'critica'
                ? 'border-orange-400/45'
                : 'border-slate-200/14'
          }`}
        >
          {/* Bloco esquerdo em destaque: barras vitais se estendendo por todo o espaço disponível */}
          <div className="grid w-full min-w-0 flex-1 grid-cols-3 gap-3 sm:gap-5">
            <BarraVital
              icone={<Bandage className="h-4 w-4 shrink-0 text-rose-300" />}
              rotulo="Ferimento"
              valor={estado.ferimento}
              cor={stFer.cor}
              detalhe={resumoRegioesFeridas}
              titulo={`Ferimento (${stFer.texto})${resumoRegioesFeridas ? ` · ${resumoRegioesFeridas}` : ''} · descansar ou usar ervas reduz os ferimentos; fatal em 100.`}
            />
            <BarraVital
              icone={<Drumstick className="h-4 w-4 shrink-0 text-[#e7b963]" />}
              rotulo="Fome"
              valor={estado.fome}
              cor={stFom.cor}
              titulo={`Fome (${stFom.texto}) · desconta ${gastoHora}/h conforme a energia atual.`}
            />
            <BarraVital
              icone={<Zap className="h-4 w-4 shrink-0 text-emerald-300" />}
              rotulo="Energia"
              valor={estado.energia}
              cor={stEne.cor}
              titulo={`Energia (${stEne.texto}) · usada em ações como coletar, construir e atacar; mover não gasta energia. Descansar recupera.`}
            />
          </div>

          <span aria-hidden="true" className="hidden h-7 w-px shrink-0 bg-slate-200/14 lg:block" />

          {/* Bloco direito: alertas/clima compactos, gasto/pts e dia e hora no canto superior direito */}
          <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:w-auto lg:justify-end">
            {alertaFome && (
              <div
                className={`flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium ${
                  alertaFome.nivel === 'mortal' || alertaFome.nivel === 'zero'
                    ? 'border-red-400/45 bg-[#2a1115] text-red-100'
                    : alertaFome.nivel === 'critica'
                      ? 'border-orange-400/40 bg-[#27180f] text-orange-100'
                      : 'border-[#e7b963]/35 bg-[#201a0e] text-[#f6deb0]'
                }`}
              >
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span className="whitespace-nowrap">{alertaFome.curto}</span>
              </div>
            )}

            {zonaChuvaAtual && (
              <div
                className="flex items-center gap-1.5 rounded border border-sky-400/35 bg-[#102030] px-2 py-0.5 text-[11px] font-medium text-sky-100"
                title="Área sob chuva ativa no período de 12 horas. Abrigue-se perto de uma barraca ou fogueira."
              >
                <CloudRain className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span className="whitespace-nowrap tabular-nums">
                  Chuva na área · {Math.max(1, Math.ceil(horasChuvaRestantes))}h rest.
                </span>
              </div>
            )}

            <p
              className="flex items-center gap-1.5 text-[11px] text-slate-300 tabular-nums"
              title={`Ilha bloqueada · ${gastoHora} de fome por hora · ${descobertos} de ${estado.pois.length} pontos explorados`}
            >
              <Lock className="h-3 w-3 shrink-0 text-slate-400" />
              <span>−{gastoHora}/h</span>
              <span aria-hidden="true" className="text-slate-500">
                ·
              </span>
              <span>
                {descobertos}/{estado.pois.length} pts
              </span>
            </p>

            <span aria-hidden="true" className="hidden h-4 w-px bg-slate-200/14 sm:block" />

            <div
              className="flex items-center gap-1.5 text-sm font-semibold text-white"
              title="O tempo avança 6 min por passo e até 1 hora nas ações."
            >
              <Clock className="h-3.5 w-3.5 shrink-0 text-[#e7b963]" />
              <span className="font-mono tabular-nums whitespace-nowrap">
                Dia {estado.dia} · {formatarRelogio(estado.horaDia)}
              </span>
              <span className="font-mono text-[10px] font-normal tabular-nums text-slate-400">
                (+6m/+1h)
              </span>
            </div>
          </div>
        </section>

        {/* Área logo abaixo da barra horizontal: painel de itens à esquerda, avisos/trajeto/ameaças ao centro, missão à direita acima do mapa */}
        <div className="relative flex min-h-0 flex-1 items-start justify-between gap-3">
          {painelLateral && (
            <div className="pointer-events-none flex h-full min-h-0 w-[248px] max-w-[calc(100vw-1.5rem)] shrink-0 flex-col pb-[88px] lg:pb-0">
              {painelLateral}
            </div>
          )}

          {/* Faixa central superior: construção, alertas, informação de travessia (com tempo) e card vermelho de ameaça abaixo */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col items-center gap-2 lg:px-[264px]">
            {construindo && (
              <div className="pointer-events-auto flex items-center gap-2.5 rounded-lg border border-[#42c991]/40 bg-[#0e1e19]/96 py-1.5 pr-1.5 pl-2.5 text-xs text-slate-100 shadow-xl">
                <IconeEstrutura id={construindo} className="h-6 w-6 shrink-0" />
                <span className="whitespace-nowrap font-medium text-white">
                  {ESTRUTURAS[construindo].nome}
                </span>
                <button
                  type="button"
                  onClick={onCancelarConstrucao}
                  aria-label="Cancelar posicionamento"
                  title="Cancelar (Esc)"
                  className="group relative flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white/10 text-slate-100 transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <X className="h-3.5 w-3.5" />
                  <Dica texto="Cancelar (Esc)" baixo />
                </button>
              </div>
            )}

            {alertaFome && !construindo && (
              <div
                role={alertaFome.nivel === 'baixa' ? 'status' : 'alert'}
                aria-live={alertaFome.nivel === 'baixa' ? 'polite' : 'assertive'}
                className={`flex max-w-md items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold shadow-xl ${
                  alertaFome.nivel === 'mortal'
                    ? 'border-red-400/70 bg-[#361116] text-red-50'
                    : alertaFome.nivel === 'zero'
                      ? 'border-red-400/50 bg-[#281115] text-red-100'
                      : alertaFome.nivel === 'critica'
                        ? 'border-orange-400/50 bg-[#26170e] text-orange-100'
                        : 'border-[#e7b963]/45 bg-[#20190d] text-[#f7e0b5]'
                }`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{alertaFome.texto}</span>
              </div>
            )}

            {aviso && !construindo && (
              <div
                role="status"
                aria-live="polite"
                className={`max-w-md rounded-lg border px-3.5 py-2 text-center text-xs font-medium shadow-xl ${
                  aviso.tom === 'perigo'
                    ? 'border-red-400/35 bg-[#241114]/96 text-red-100'
                    : aviso.tom === 'alerta'
                      ? 'border-[#e7b963]/35 bg-[#1f190e]/96 text-[#f6deb0]'
                      : aviso.tom === 'sucesso'
                        ? 'border-emerald-400/30 bg-[#0f1f19]/96 text-emerald-100'
                        : 'border-slate-200/14 bg-[#0e161e]/96 text-slate-100'
                }`}
              >
                {aviso.texto}
              </div>
            )}

            {trajetoHover && !construindo && (
              <div
                aria-live="polite"
                className={`max-w-xl rounded-lg border px-3.5 py-2 text-xs shadow-xl ${
                  trajetoHover.passosComRisco > 0
                    ? 'border-red-400/45 bg-[#231216]/96 text-red-50'
                    : 'border-slate-200/16 bg-[#0e161e]/95 text-slate-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-medium tabular-nums">
                  <span className="text-slate-200">
                    {trajetoHover.passos} {trajetoHover.passos === 1 ? 'passo' : 'passos'}
                  </span>
                  <span aria-hidden="true" className="text-slate-500">
                    ·
                  </span>
                  <span
                    className="inline-flex items-center gap-1 text-slate-100"
                    title="Tempo estimado para percorrer todo o trajeto"
                  >
                    <Clock className="h-3 w-3 shrink-0 text-[#e7b963]" />
                    <span>{formatarTempoTrajeto(tempoTrajetoMinutos)}</span>
                  </span>
                  <span aria-hidden="true" className="text-slate-500">
                    ·
                  </span>
                  {trajetoHover.passosComRisco > 0 ? (
                    <span className="flex items-center gap-1 font-semibold text-red-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Risco de dano {Math.round(trajetoHover.riscoCombinado * 100)}% (até +
                      {trajetoHover.danoMaxTotal}%)
                    </span>
                  ) : (
                    <span className="text-emerald-300">Trajeto seguro</span>
                  )}
                </div>
                {trajetoHover.motivos.length > 0 && (
                  <p className="mt-0.5 text-center text-[11px] text-slate-300/90">
                    {trajetoHover.motivos.join(' · ')}
                  </p>
                )}
              </div>
            )}

            {(predadorProximo || canibalProximo) && !construindo && (
              <div
                role="alert"
                aria-live="assertive"
                className="max-w-lg rounded-lg border border-red-400/70 bg-[#3a1016]/96 px-3.5 py-2 text-xs font-medium text-red-50 shadow-xl"
              >
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 tabular-nums">
                  {predadorProximo && (
                    <span className="flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-300" />
                      <span>
                        Ameaça: {predadorProximo.nome} a {predadorProximo.dist}{' '}
                        {predadorProximo.dist === 1 ? 'tile' : 'tiles'}
                        {predadorProximo.perseguindo ? ' · perseguindo' : ''}
                      </span>
                    </span>
                  )}
                  {predadorProximo && canibalProximo && (
                    <span aria-hidden="true" className="text-red-300/60">
                      ·
                    </span>
                  )}
                  {canibalProximo && (
                    <span className="flex items-center gap-1.5">
                      <Swords className="h-3.5 w-3.5 shrink-0 text-red-300" />
                      <span>
                        Ameaça: Canibal a {canibalProximo.dist}{' '}
                        {canibalProximo.dist === 1 ? 'tile' : 'tiles'}
                        {canibalProximo.perseguindo ? ' · perseguindo' : ''}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Card de missão no canto direito da tela acima do minimapa */}
          <section
            aria-label="Missão de resgate"
            className={`pointer-events-auto ml-auto w-[232px] shrink-0 rounded-lg border border-slate-200/14 bg-[#0e161e]/96 px-3.5 py-2.5 text-slate-100 shadow-xl ${
              abaAberta ? 'hidden sm:block' : 'block'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold text-[#e7b963]">
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span>Resgate · Etapa {missao.etapa}/5</span>
              </span>
              {missao.etapa === 3 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
                  {formatarContagemResgate(horasRestantesResgate)}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-snug text-slate-200">
              {missao.etapa === 1
                ? missao.aviaoDescoberto
                  ? `Pegue o comunicador no avião (${distAviao} tiles · ${direcaoCardinal(estado.jogador, missao.aviao)}).`
                  : `Encontre o avião acidentado no lado oposto (${direcaoCardinal(estado.spawn, missao.aviao)} da ilha).`
                : missao.etapa === 2
                  ? `Alcance a torre no pico e faça a chamada (${distTorre} tiles · ${direcaoCardinal(estado.jogador, missao.torre)}).`
                  : missao.etapa === 3
                    ? 'Sobreviva por 48h até a chegada do helicóptero.'
                    : missao.etapa === 4
                      ? `Vá à zona de resgate e entre no alcance do helicóptero (${distZona} tiles · ${direcaoCardinal(estado.jogador, missao.helicoptero.centroZona)}).`
                      : missao.helicoptero.extracaoConcluida
                        ? 'Extração realizada com sucesso.'
                        : 'Helicóptero detectou você — realizando extração...'}
            </p>
          </section>
        </div>
      </div>

      {/* Base central: ações rápidas do entorno + dock único em ícones */}
      <div
        className={`pointer-events-none fixed bottom-4 z-30 flex flex-col items-center gap-2 px-3 transition-[left,right] duration-200 ${
          abaAberta
            ? 'right-[196px] left-[272px] max-lg:left-0 max-sm:right-0'
            : 'right-0 left-0 sm:right-[196px] xl:right-0'
        }`}
      >
        {/* Ações contextuais disponíveis a 1–2 tiles de distância (somente ícones) */}
        {!construindo &&
          (podePegarComunicador ||
            podeAcionarTorre ||
            canibalAlvo !== null ||
            triboParaSaquear !== null ||
            poisProximos.length > 0 ||
            estruturasProntas.length > 0 ||
            coletasLivres.length > 0 ||
            fogoProximo ||
            barracaAlvo !== null ||
            primeiraBloqueada) && (
            <div className="pointer-events-auto flex items-center justify-center gap-1.5">
              {podePegarComunicador && (
                <button
                  type="button"
                  onClick={onColetarComunicador}
                  aria-label="Pegar comunicador do avião (E)"
                  title="Pegar comunicador do avião (E)"
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-emerald-300/70 bg-[#208b61] text-white shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#27a372] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
                >
                  <Plane className="h-6 w-6" />
                  <span className="pointer-events-none absolute top-0.5 left-1.5 font-mono text-[9px] font-bold text-white/90">
                    E
                  </span>
                  <Dica texto="Pegar comunicador do avião (E)" />
                </button>
              )}

              {podeAcionarTorre && (
                <button
                  type="button"
                  onClick={onAcionarTorre}
                  aria-label="Transmitir chamada de resgate na torre (E)"
                  title="Transmitir chamada de resgate na torre (E)"
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-red-300/70 bg-[#c93e33] text-white shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#e0483c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
                >
                  <Radio className="h-6 w-6" />
                  <span className="pointer-events-none absolute top-0.5 left-1.5 font-mono text-[9px] font-bold text-white/90">
                    E
                  </span>
                  <Dica texto="Transmitir chamada de resgate (E)" />
                </button>
              )}

              {canibalAlvo && (
                <button
                  type="button"
                  onClick={() => onEnfrentarCanibal(canibalAlvo.id)}
                  aria-label={`Atacar ${canibalAlvo.nome} (${canibalAlvo.vida}% vida · −4 energia · E)`}
                  title={`Atacar ${canibalAlvo.nome} (${canibalAlvo.vida}% vida · −4 energia · +1h · E)`}
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-red-300/70 bg-[#b9322c] text-white shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#d23b34] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
                >
                  <Swords className="h-6 w-6" />
                  {!podePegarComunicador && !podeAcionarTorre && (
                    <span className="pointer-events-none absolute top-0.5 left-1.5 font-mono text-[9px] font-bold text-white/90">
                      E
                    </span>
                  )}
                  <span className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9px] font-bold tabular-nums text-red-100">
                    {canibalAlvo.vida}%
                  </span>
                  <Dica texto={`Atacar ${canibalAlvo.nome} (${canibalAlvo.vida}% · −4 energia)`} />
                </button>
              )}

              {triboParaSaquear && (
                <button
                  type="button"
                  onClick={() => onSaquearTribo(triboParaSaquear.id)}
                  aria-label={`Recolher suprimentos da ${triboParaSaquear.nome} (+1h)`}
                  title={`Recolher suprimentos da ${triboParaSaquear.nome} (+1h)`}
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-amber-300/60 bg-[#9b5b26] text-white shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#b56a2d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
                >
                  <PackageOpen className="h-6 w-6" />
                  <Dica texto={`Suprimentos da ${triboParaSaquear.nome} (+1h)`} />
                </button>
              )}

              {poisProximos.slice(0, 1).map((poi) => {
                const rotulo = `Abrir ${poi.nome} (+1h · E)`;
                return (
                  <button
                    key={poi.id}
                    type="button"
                    onClick={() => onAbrirPoi(poi.id)}
                    aria-label={rotulo}
                    title={rotulo}
                    className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#f5d58c]/60 bg-[#d9a441] text-[#0c1218] shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#e7b963] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
                  >
                    <IconePoi tipo={poi.tipo} className="h-7 w-7" />
                    <span className="pointer-events-none absolute top-0.5 left-1.5 font-mono text-[9px] font-bold text-[#0c1218]/80">
                      E
                    </span>
                    <Dica texto={rotulo} />
                  </button>
                );
              })}

              {estruturasProntas.slice(0, 1).map((est) => {
                const qtd = est.estoque.reduce((s, it) => s + it.quantidade, 0);
                const rotulo = `Recolher ${ESTRUTURAS[est.tipo].nome} (${qtd} · +1h)`;
                return (
                  <button
                    key={est.id}
                    type="button"
                    onClick={() => onColetarEstrutura(est.id)}
                    aria-label={rotulo}
                    title={rotulo}
                    className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-emerald-400/45 bg-[#10261d]/96 text-emerald-100 shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#173629] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                  >
                    <IconeEstrutura id={est.tipo} className="h-7 w-7" />
                    <span className="pointer-events-none absolute right-1.5 bottom-0.5 font-mono text-[10px] font-bold tabular-nums text-emerald-200 [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
                      {qtd}
                    </span>
                    <Dica texto={rotulo} />
                  </button>
                );
              })}

              {coletasLivres.slice(0, 5).map((op, idx) => {
                const rDef = RECURSOS[op.recurso];
                const ehPrimaria = idx === 0 && poisProximos.length === 0;
                const custoTxt = formatarNumeroCompacto(op.custoEnergia);
                const extraFerr = op.ferramentaUsada
                  ? ` · ${FERRAMENTAS[op.ferramentaUsada].nome}`
                  : '';
                const rotulo = ehPrimaria
                  ? `Coletar ${rDef.nome} · ${op.nomeTile} (−${custoTxt} energia · +1h${extraFerr} · E)`
                  : `Coletar ${rDef.nome} · ${op.nomeTile} (−${custoTxt} energia · +1h${extraFerr})`;
                return (
                  <button
                    key={op.recurso}
                    type="button"
                    onClick={() => onColetar(op)}
                    aria-label={rotulo}
                    title={rotulo}
                    className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg shadow-lg transition-transform duration-100 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                      ehPrimaria
                        ? 'border border-[#f5d58c]/60 bg-[#d9a441] text-[#0c1218] hover:bg-[#e7b963]'
                        : op.ehFaunaViva
                          ? 'border border-sky-300/45 bg-[#10202b]/96 text-slate-100 hover:bg-[#172e3e]'
                          : 'border border-slate-200/16 bg-[#0e161e]/96 text-slate-100 hover:bg-[#1a2836]'
                    }`}
                  >
                    <IconeRecurso id={op.recurso} className="h-7 w-7" />
                    {ehPrimaria && (
                      <span className="pointer-events-none absolute top-0.5 left-1.5 font-mono text-[9px] font-bold text-[#0c1218]/80">
                        E
                      </span>
                    )}
                    {op.ehFaunaViva && op.multiplicadorVelocidade > 1 && (
                      <span
                        className={`pointer-events-none absolute top-0.5 right-1 font-mono text-[8px] font-bold tabular-nums ${
                          ehPrimaria ? 'text-[#0c1218]/80' : 'text-sky-200'
                        }`}
                      >
                        {formatarNumeroCompacto(op.multiplicadorVelocidade)}×
                      </span>
                    )}
                    <span
                      className={`pointer-events-none absolute right-1 bottom-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                        ehPrimaria
                          ? 'text-[#0c1218]/85'
                          : 'text-slate-200 [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]'
                      }`}
                    >
                      −{custoTxt}
                    </span>
                    <Dica texto={rotulo} />
                  </button>
                );
              })}

              {fogoProximo && (
                <button
                  type="button"
                  onClick={onAbrirFogueira}
                  aria-label="Preparar e cozinhar"
                  title="Preparar e cozinhar"
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-amber-400/35 bg-[#1e170e]/96 text-amber-300 shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#2c2113] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <Flame className="h-5 w-5" />
                  <Dica texto="Preparar e cozinhar" />
                </button>
              )}

              {barracaAlvo && (
                <button
                  type="button"
                  onClick={() => onDesmontarBarraca(barracaAlvo.id)}
                  aria-label={`Desmontar barraca para a mochila (−${formatarNumeroCompacto(custoDesmontarBarraca)} energia · +1h)`}
                  title={`Desmontar barraca para a mochila (−${formatarNumeroCompacto(custoDesmontarBarraca)} energia · +1h)`}
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-amber-300/35 bg-[#1c1a12]/96 text-amber-100 shadow-lg transition-transform duration-100 hover:-translate-y-0.5 hover:bg-[#2a2619] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <IconeRecurso id="barraca_portatil" className="h-7 w-7" />
                  <span className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[10px] font-semibold tabular-nums text-amber-200 [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
                    −{formatarNumeroCompacto(custoDesmontarBarraca)}
                  </span>
                  <Dica texto={`Desmontar barraca (−${formatarNumeroCompacto(custoDesmontarBarraca)} energia · +1h)`} />
                </button>
              )}

              {primeiraBloqueada && coletasLivres.length < 5 && (
                <button
                  type="button"
                  onClick={() => onAlternarAba('ferramentas')}
                  aria-label={`${RECURSOS[primeiraBloqueada.recurso].nome} · ${primeiraBloqueada.nomeTile}: requer ${FERRAMENTAS[primeiraBloqueada.ferramentaFaltando!].nome}`}
                  title={`${RECURSOS[primeiraBloqueada.recurso].nome} · ${primeiraBloqueada.nomeTile}: requer ${FERRAMENTAS[primeiraBloqueada.ferramentaFaltando!].nome}`}
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200/12 bg-[#0e161e]/92 text-slate-400 shadow-lg transition-colors hover:border-slate-200/24 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <IconeRecurso id={primeiraBloqueada.recurso} className="h-7 w-7 opacity-40" />
                  <Lock className="pointer-events-none absolute right-1 bottom-1 h-3 w-3 text-slate-300" />
                  <Dica
                    texto={`${RECURSOS[primeiraBloqueada.recurso].nome} · ${primeiraBloqueada.nomeTile} · requer ${FERRAMENTAS[primeiraBloqueada.ferramentaFaltando!].nome}`}
                  />
                </button>
              )}
            </div>
          )}

        {/* Dock principal + item selecionado separado ao lado */}
        <div className="pointer-events-none flex flex-wrap items-center justify-center gap-3">
          <div className="pointer-events-auto relative">
            {menuAberto && (
              <div
                role="dialog"
                aria-label="Opções da partida"
                className="absolute right-0 bottom-full z-40 mb-2 w-56 rounded-lg border border-slate-200/16 bg-[#0e161e] p-3 text-xs text-slate-200 shadow-2xl"
              >
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1 rounded-md bg-[#141f2a] p-1">
                    {(
                      [
                        { id: 'baixa', rotulo: 'Qualidade baixa', nivel: 1 },
                        { id: 'media', rotulo: 'Qualidade média', nivel: 2 },
                        { id: 'alta', rotulo: 'Qualidade alta', nivel: 3 },
                      ] as const
                    ).map((item) => {
                      const ativo = qualidade === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onMudarQualidade(item.id)}
                          aria-label={item.rotulo}
                          aria-pressed={ativo}
                          title={item.rotulo}
                          className={`group relative flex h-9 items-center justify-center rounded transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                            ativo
                              ? 'bg-[#243648] text-[#e7b963]'
                              : 'text-slate-300 hover:bg-[#1c2b3a] hover:text-white'
                          }`}
                        >
                          <IconeQualidade nivel={item.nivel} />
                          <Dica texto={item.rotulo} />
                        </button>
                      );
                    })}
                  </div>

                  {!confirmarSaida ? (
                    <div className="grid grid-cols-3 gap-1.5 border-t border-slate-200/10 pt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          onAlternarModosDebug();
                          setMenuAberto(false);
                        }}
                        aria-label="Camadas de mapa (1–8)"
                        aria-pressed={mostrarModosDebug}
                        title={mostrarModosDebug ? 'Ocultar camadas de mapa' : 'Mostrar camadas de mapa (1–8)'}
                        className={`group relative flex h-10 items-center justify-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                          mostrarModosDebug
                            ? 'border-[#e7b963]/45 bg-[#212b20] text-[#e7b963]'
                            : 'border-slate-200/12 bg-[#141f2a] text-slate-200 hover:bg-[#1d2c3b]'
                        }`}
                      >
                        <Layers className="h-4 w-4" />
                        <Dica texto={mostrarModosDebug ? 'Ocultar camadas' : 'Camadas de mapa'} />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuAberto(false);
                          setConfirmarSaida(false);
                          onReiniciarMesmaIlha();
                        }}
                        aria-label="Reiniciar nesta ilha"
                        title="Reiniciar nesta ilha"
                        className="group relative flex h-10 items-center justify-center rounded border border-slate-200/12 bg-[#141f2a] text-slate-200 transition-colors hover:bg-[#1d2c3b] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                      >
                        <RotateCcw className="h-4 w-4" />
                        <Dica texto="Reiniciar nesta ilha" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmarSaida(true)}
                        aria-label="Encerrar e gerar outra ilha"
                        title="Encerrar e gerar outra ilha"
                        className="group relative flex h-10 items-center justify-center rounded border border-red-400/25 bg-[#201215] text-red-300 transition-colors hover:bg-[#2d171c] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                      >
                        <LogOut className="h-4 w-4" />
                        <Dica texto="Encerrar e gerar outra ilha" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 border-t border-slate-200/10 pt-2.5">
                      <p className="text-center text-[11px] text-red-100">
                        Perder o progresso desta ilha?
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmarSaida(false)}
                          aria-label="Cancelar"
                          title="Cancelar"
                          className="flex h-8 items-center justify-center rounded bg-[#1a2633] text-slate-200 hover:bg-[#253647]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuAberto(false);
                            setConfirmarSaida(false);
                            onVoltarGerador();
                          }}
                          className="h-8 rounded bg-red-600 px-2 text-[11px] font-semibold text-white hover:bg-red-500"
                        >
                          Encerrar
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="border-t border-slate-200/10 pt-2 text-center font-mono text-[10px] text-slate-400">
                    WASD · E · I · F · B · Z
                  </p>
                </div>
              </div>
            )}

            {/* Dock principal: apenas ícones intuitivos com contadores compactos */}
            <nav
              aria-label="Ações de sobrevivência"
              className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-200/14 bg-[#0e161e]/96 p-1.5 shadow-xl"
            >
              <button
                type="button"
                onClick={() => onAlternarAba('inventario')}
                aria-label={`Inventário (${slotsUsados}/${totalSlots} slots)`}
                aria-pressed={abaAberta === 'inventario'}
                title={`Inventário · ${slotsUsados}/${totalSlots} slots (I)`}
                className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                  abaAberta === 'inventario'
                    ? 'bg-[#213243] text-white'
                    : 'text-slate-200 hover:bg-[#192736] hover:text-white'
                }`}
              >
                <Backpack className="h-5 w-5 text-[#e7b963]" />
                <span
                  className={`pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9px] font-semibold tabular-nums ${
                    mochilaCheia ? 'text-red-300' : 'text-slate-300'
                  }`}
                >
                  {slotsUsados}/{totalSlots}
                </span>
                <Dica texto={`Inventário · ${slotsUsados}/${totalSlots} (I)`} />
              </button>

              <button
                type="button"
                onClick={() => onAlternarAba('ferramentas')}
                aria-label={`Ferramentas (${estado.ferramentas.length}/${totalFerramentas})`}
                aria-pressed={abaAberta === 'ferramentas'}
                title={`Ferramentas · ${estado.ferramentas.length}/${totalFerramentas} (F)`}
                className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                  abaAberta === 'ferramentas'
                    ? 'bg-[#213243] text-white'
                    : 'text-slate-200 hover:bg-[#192736] hover:text-white'
                }`}
              >
                <Wrench className="h-5 w-5 text-[#e7b963]" />
                <span className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9px] font-semibold tabular-nums text-slate-300">
                  {estado.ferramentas.length}/{totalFerramentas}
                </span>
                <Dica texto={`Ferramentas · ${estado.ferramentas.length}/${totalFerramentas} (F)`} />
              </button>

              <button
                type="button"
                onClick={() => onAlternarAba('construir')}
                aria-label="Construir estruturas"
                aria-pressed={abaAberta === 'construir'}
                title="Construir estruturas (B)"
                className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                  abaAberta === 'construir'
                    ? 'bg-[#213243] text-white'
                    : 'text-slate-200 hover:bg-[#192736] hover:text-white'
                }`}
              >
                <Hammer className="h-5 w-5 text-[#e7b963]" />
                <Dica texto="Construir (B)" />
              </button>

              <button
                type="button"
                onClick={() => onDescansar(modoDescanso)}
                aria-label={dicaDescanso}
                title={dicaDescanso}
                className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-[#192736] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
              >
                {modoDescanso === 'barraca' ? (
                  <IconeEstrutura id="barraca" className="h-6 w-6" />
                ) : modoDescanso === 'cama' ? (
                  <BedDouble className="h-5 w-5 text-emerald-300" />
                ) : (
                  <Moon className="h-5 w-5 text-slate-300" />
                )}
                <span className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9px] font-semibold tabular-nums text-slate-300">
                  {horasDescanso}
                </span>
                <Dica texto={dicaDescanso} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuAberto((v) => !v);
                  setConfirmarSaida(false);
                }}
                aria-expanded={menuAberto}
                aria-label="Menu da partida"
                title="Menu da partida"
                className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                  menuAberto
                    ? 'bg-[#213243] text-white'
                    : 'text-slate-300 hover:bg-[#192736] hover:text-white'
                }`}
              >
                <Menu className="h-5 w-5" />
                {!menuAberto && <Dica texto="Menu da partida" />}
              </button>
            </nav>
          </div>

          {/* Item selecionado na aba item (persistente e sem destaque, com opção de consumo ao lado) */}
          {slotAtivo && defAtiva && slotSelecionado !== null && !construindo && (
            <div
              aria-label="Item selecionado"
              className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-200/10 bg-[#0e161e]/88 p-1.5 shadow-lg"
            >
              <button
                type="button"
                onClick={() => onAlternarAba('inventario')}
                aria-label={`${defAtiva.nome} (${slotAtivo.quantidade}) selecionado`}
                title={`${defAtiva.nome} ×${slotAtivo.quantidade}`}
                className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-[#192736] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
              >
                <IconeRecurso id={slotAtivo.recurso} className="h-7 w-7 opacity-90" />
                <span className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9.5px] font-medium tabular-nums text-slate-400">
                  {slotAtivo.quantidade}
                </span>
                <Dica texto={`${defAtiva.nome} ×${slotAtivo.quantidade}`} />
              </button>

              {defAtiva.consumo && (
                <button
                  type="button"
                  onClick={() => onConsumir(slotAtivo.recurso, slotSelecionado)}
                  aria-label={`${defAtiva.consumo.rotulo} ${defAtiva.nome}`}
                  title={`${defAtiva.consumo.rotulo} ${defAtiva.nome}`}
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200/12 bg-[#141f2a]/90 text-slate-200 transition-colors hover:bg-[#1c2c3b] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  {defAtiva.categoria === 'cura' ? (
                    <HeartPulse className="h-5 w-5" />
                  ) : (
                    <Utensils className="h-5 w-5" />
                  )}
                  <Dica texto={`${defAtiva.consumo.rotulo} ${defAtiva.nome}`} />
                </button>
              )}

              {defAtiva.usoEstrutura && (
                <button
                  type="button"
                  onClick={() => onConsumir(slotAtivo.recurso, slotSelecionado)}
                  aria-label={`Armar ${ESTRUTURAS[defAtiva.usoEstrutura].nome}`}
                  title={`Armar ${ESTRUTURAS[defAtiva.usoEstrutura].nome} (−${formatarNumeroCompacto(custoEnergiaEfetivo(4))} energia)`}
                  className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200/12 bg-[#141f2a]/90 text-slate-200 transition-colors hover:bg-[#1c2c3b] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <Hammer className="h-5 w-5" />
                  <Dica texto={`Armar ${ESTRUTURAS[defAtiva.usoEstrutura].nome}`} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function IconeQualidade({ nivel }: { nivel: 1 | 2 | 3 }) {
  return (
    <svg viewBox="0 0 18 16" width="18" height="16" aria-hidden="true" className="block">
      <rect x="2" y="10" width="3.5" height="4" rx="0.9" fill="currentColor" opacity={nivel >= 1 ? 1 : 0.25} />
      <rect x="7.25" y="6" width="3.5" height="8" rx="0.9" fill="currentColor" opacity={nivel >= 2 ? 1 : 0.25} />
      <rect x="12.5" y="2" width="3.5" height="12" rx="0.9" fill="currentColor" opacity={nivel >= 3 ? 1 : 0.25} />
    </svg>
  );
}
