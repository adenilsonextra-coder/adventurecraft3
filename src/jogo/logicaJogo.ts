/**
 * Regras puras do jogo de sobrevivência (sem dependências de React ou Three.js).
 *
 * Regras principais:
 *   - O tempo não passa sozinho: cada ação (coletar, abrir ponto, preparar, fabricar,
 *     construir ou recolher armadilha) avança exatamente 1 hora (60 min).
 *   - Cada tile caminhado consome 1 de energia (plano), 3 em floresta (1 com facão) ou 5 ao subir de nível (1 com escada).
 *   - A cada hora dentro do jogo, calcula-se a energia atual do jogador e desconta-se
 *     da fome: `Math.floor((100 - energia) / 5)`.
 *   - Com fome zero, o jogador sofre 10 de ferimento por hora (em média 10h até 100).
 *   - Cada ferramenta desbloqueia a coleta de um recurso exclusivo.
 *   - Estruturas oferecem descanso, cozinha, proteção térmica, captura passiva e travessia.
 */

import { LISTA_TILES, tileTemProp3D } from '../dados/tiles';
import { avaliarAlturaSuperficieMapa } from '../gen/relevoSuperficie';
import { AGUA_MAR, AGUA_NENHUMA } from '../gen/rios';
import { clamp, hash2D, hashSeed } from '../gen/ruido';
import {
  ALTURA_AGUA_MAR,
  LIMITE_RAMPA,
  TEMP_MAX_NEVE,
  calcularDegrauAltitude,
  type DefinicaoTile,
  type ParametrosGeracao,
  type ResultadoGeracaoWorker,
  type TipoProp,
} from '../tipos';
import {
  ESTRUTURAS,
  FERRAMENTAS,
  INFO_FAUNA,
  INFO_PREDADORES,
  LISTA_RECEITAS,
  LISTA_RECURSOS,
  RECURSOS,
  ehPredador,
} from './dadosJogo';
import {
  DURACAO_RESGATE_HORAS,
  MAX_PILHA_SLOT,
  MAX_TILES_POR_HORA_PREDADOR,
  MAX_ZONAS_CHUVA,
  MINUTOS_POR_PASSO,
  PERIODO_CHUVA_HORAS,
  RAIO_DESCOBERTA_POI,
  RAIO_DETECCAO_CANIBAL,
  RAIO_DETECCAO_HELICOPTERO,
  RAIO_DETECCAO_PREDADOR,
  RAIO_INTERACAO,
  RAIO_ZONA_RESGATE,
  SLOTS_BASE_MOCHILA,
  type CanibalTribal,
  type CoordTile,
  type EntidadeFauna,
  type EstadoSobrevivencia,
  type EstruturaConstruida,
  type FerimentosRegioes,
  type IdEstrutura,
  type IdFerramenta,
  type IdRecurso,
  type Ingrediente,
  type MissaoResgate,
  type MundoJogoGerado,
  type OpcaoColeta,
  type PassoCaminho,
  type PontoInteresse,
  type RegiaoFerimento,
  type ResumoTrajeto,
  type SavePartida,
  type SlotInventario,
  type TipoCustoPasso,
  type TriboIndigena,
  type ZonaChuva,
} from './tiposJogo';

export const CHAVE_SAVE_LOCAL = 'arquipelago_sobrevivencia_save_v1';
export const VERSAO_SAVE = 3;
/** Ações (coleta, preparo, fabricação e construção) avançam 1 hora (60 minutos). */
export const MINUTOS_POR_ACAO = 60;
export const HORA_INICIAL = 8.0;
/** Ações (coleta, preparo, fabricação e construção) gastam metade do valor base. */
export const FATOR_GASTO_ENERGIA = 0.5;
export const CUSTO_ENERGIA_PASSO = 1;
export const CUSTO_ENERGIA_PASSO_FLORESTA = 3;
export const CUSTO_ENERGIA_PASSO_SUBIDA = 5;
export const CUSTO_ENERGIA_ABRIR_POI = 1.5;
export const CUSTO_ENERGIA_DESMONTAR_BARRACA = 8;
export const LIMIAR_AVISO_FOME = 30;
export const LIMIAR_FOME_CRITICA = 15;

export function arredondarEnergia(valor: number): number {
  return Math.round(clamp(valor, 0, 100) * 10) / 10;
}

export function custoEnergiaEfetivo(custoBase: number): number {
  return Math.round(Math.max(0, custoBase * FATOR_GASTO_ENERGIA) * 10) / 10;
}

export function formatarNumeroCompacto(valor: number): string {
  const r = Math.round(valor * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',');
}

/** Retorna a melhor (mais rápida) ferramenta possuída pelo jogador para coletar `recurso`. */
export function melhorFerramentaParaRecurso(
  recurso: IdRecurso,
  ferramentas: IdFerramenta[],
): IdFerramenta | null {
  const def = RECURSOS[recurso];
  const aceitas =
    def.ferramentasAceitas ?? (def.ferramentaNecessaria ? [def.ferramentaNecessaria] : []);
  if (aceitas.length === 0) return null;
  const set = new Set(ferramentas);
  let melhor: IdFerramenta | null = null;
  let melhorVel = -1;
  let melhorBonus = -1;
  for (const id of aceitas) {
    if (!set.has(id)) continue;
    const f = FERRAMENTAS[id];
    const vel = f?.velocidadeColeta ?? 1;
    const bonus = f?.bonusRendimento ?? 0;
    if (vel > melhorVel || (vel === melhorVel && bonus > melhorBonus)) {
      melhor = id;
      melhorVel = vel;
      melhorBonus = bonus;
    }
  }
  return melhor;
}

export function calcularColetaEfetiva(
  recurso: IdRecurso,
  ferramentas: IdFerramenta[],
  ehFaunaViva = false,
): {
  bloqueado: boolean;
  ferramentaFaltando: IdFerramenta | null;
  ferramentaUsada: IdFerramenta | null;
  custoEnergia: number;
  tempoMinutos: number;
  multiplicadorVelocidade: number;
  bonusRendimento: number;
} {
  const rDef = RECURSOS[recurso];
  const precisa = Boolean(
    rDef.ferramentaNecessaria || (rDef.ferramentasAceitas && rDef.ferramentasAceitas.length > 0),
  );
  const usada = precisa ? melhorFerramentaParaRecurso(recurso, ferramentas) : null;
  const bloqueado = precisa && usada === null;
  const falta = bloqueado
    ? (rDef.ferramentaNecessaria ?? rDef.ferramentasAceitas?.[0] ?? null)
    : null;
  const velTool = usada ? (FERRAMENTAS[usada]?.velocidadeColeta ?? 1) : 1;
  const mult = velTool * (ehFaunaViva && usada ? 1.25 : 1);
  const tempoMinutos = MINUTOS_POR_ACAO;
  const energiaBase = custoEnergiaEfetivo(rDef.custoEnergia);
  const custoEnergia =
    mult > 1 ? Math.max(0.5, Math.round((energiaBase / Math.sqrt(mult)) * 10) / 10) : energiaBase;
  const bonusRendimento = usada ? (FERRAMENTAS[usada]?.bonusRendimento ?? 0) : 0;
  return {
    bloqueado,
    ferramentaFaltando: falta,
    ferramentaUsada: usada,
    custoEnergia,
    tempoMinutos,
    multiplicadorVelocidade: Math.round(mult * 100) / 100,
    bonusRendimento,
  };
}

// Conjuntos explícitos que alinham cada recurso ao tile e ao prop 3D realmente visível
const PROPS_ARVORE_MADEIRA = new Set<TipoProp>([
  'arvore_temperada',
  'arvore_carvalho',
  'pinheiro',
  'pinheiro_neve',
  'betula',
  'arvore_tropical',
  'palmeira',
  'acacia',
  'baoba',
  'cipreste',
  'arvore_morta',
  'bambu',
]);

const PROPS_ARVORE_GRAVETO = new Set<TipoProp>([
  'arvore_temperada',
  'arvore_carvalho',
  'pinheiro',
  'pinheiro_neve',
  'betula',
  'arvore_tropical',
  'acacia',
  'baoba',
  'cipreste',
  'arvore_morta',
  'bambu',
]);

const ARVORES_NOBRES = new Set([
  'floresta_de_carvalhos',
  'arvore_solitaria',
  'floresta_densa',
  'selva_fechada',
  'dossel_alto',
  'baoba_isolado',
  'floresta_de_cipreste',
  'floresta_alagada_densa',
  'floresta_de_pinheiros',
  'floresta_densa_de_abetos',
]);

const ARBUSTOS_LENHOSOS = new Set([
  'arbusto',
  'moita',
  'moita_densa',
  'arbusto_de_frutas',
  'arbusto_tropical',
  'arbusto_costeiro',
  'restinga_densa',
  'arbusto_espinhoso',
  'moita_seca',
  'arbusto_seco',
  'arbusto_alagado',
  'moita_de_mangue',
  'arbusto_de_zimbro',
  'arbusto_de_altitude',
  'mirtilos_silvestres',
]);

const ARBUSTOS_FIBRA = new Set([
  'arbusto',
  'moita',
  'moita_densa',
  'arbusto_de_frutas',
  'arbusto_tropical',
  'arbusto_costeiro',
  'restinga_densa',
  'arbusto_alagado',
  'moita_de_mangue',
]);

const BOSQUES_E_MATAS_FOLHOSAS = new Set([
  'bosque',
  'bosque_tropical',
  'mata_ciliar',
  'floresta_jovem',
  'floresta',
  'floresta_tropical',
  'floresta_de_carvalhos',
  'floresta_densa',
  'selva_fechada',
  'dossel_alto',
  'floresta_de_betulas',
]);

const BOSQUES_FIBRA_SE_PROP = new Set(['bosque_ralo', 'bosque_alagado', 'bambuzal']);

/** Tiles de floresta/bosque que exigem 3 de energia para atravessar sem facão. */
export const TILES_FLORESTA = new Set([
  'bosque_ralo',
  'bosque',
  'floresta_jovem',
  'floresta',
  'floresta_de_carvalhos',
  'floresta_densa',
  'bosque_tropical',
  'floresta_tropical',
  'selva_fechada',
  'dossel_alto',
  'palmeiral',
  'bambuzal',
  'bosque_ralo_de_acacias',
  'mata_ciliar',
  'bosque_alagado',
  'floresta_de_cipreste',
  'floresta_alagada_densa',
  'bosque_de_pinheiros_ralo',
  'bosque_de_pinheiros',
  'floresta_de_pinheiros',
  'floresta_densa_de_abetos',
  'floresta_de_betulas',
  'mangue_ralo',
]);

export function ehTileFloresta(def: DefinicaoTile | undefined): boolean {
  return Boolean(def && TILES_FLORESTA.has(def.id));
}

const VEGETACAO_FIBROSA_SOLO = new Set([
  'samambaias',
  'samambaias_gigantes',
  'folhagem_larga',
  'trepadeiras_no_chao',
  'mato_de_restinga',
  'oasis_vegetacao_ao_redor',
  'junco',
  'taboa',
  'grama_alta',
  'grama_alta_tropical',
  'grama_alta_fria',
  'mato_alto',
  'mato_alto_seco',
  'capim_dourado',
  'capim_ondulante',
]);

const TILES_JUNCO_SE_PROP = new Set([
  'capim_de_duna',
  'duna_com_capim',
  'tufos_de_capim',
  'margem_de_rio_grama',
  'margem_de_rio_lama',
  'margem_lagoa_lama',
]);

const TILES_ERVA = new Set([
  'campo_de_flores',
  'campo_de_flores_silvestres',
  'flores_tropicais',
  'clareira_de_selva',
  'trevo',
  'campo_de_flores_secas',
  'clareira_com_cogumelos',
  'cogumelos_gigantes',
  'musgo',
  'musgo_espesso',
]);

const TILES_PEDRA_SOLTA = new Set([
  'praia_pedregosa',
  'pedregulhos_de_praia',
  'pedregulhos_no_chao',
  'pedregulhos_pequenos',
  'pedregulhos_grandes',
  'pedras_soltas',
  'pedra_isolada',
  'cascalho',
  'cascalho_roxo',
  'encosta_de_pedra_solta',
  'terra_rochosa',
  'terreno_rochoso',
]);

const TILES_SILEX = new Set([
  'afloramento_rochoso',
  'pedregulhos_grandes',
  'costao_rochoso',
  'terreno_rochoso',
  'terreno_rochoso_ingreme',
  'rocha_erodida',
  'rocha_roxa_lisa',
  'rocha_roxa_rachada',
  'rocha_escura',
  'bloco_de_rocha',
  'crista_rochosa',
  'penhasco',
  'parede_de_penhasco',
  'mesa_de_arenito',
  'caverna_entrada',
]);

const TILES_COBRE = new Set([
  'veio_de_minerio',
  'rocha_com_veios',
  'rocha_roxa_rachada',
  'mesa_de_arenito',
  'bloco_de_rocha',
  'caverna_entrada',
]);

const TILES_FERRO = new Set([
  'veio_de_minerio',
  'rocha_com_veios',
  'rocha_escura',
  'bloco_de_rocha',
  'pico_rochoso',
  'crista_rochosa',
  'penhasco',
  'parede_de_penhasco',
  'caverna_entrada',
]);

/** Ordem de varredura do entorno 3×3: próprio tile, cardeais e por fim diagonais. */
const ORDEM_ENTORNO: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

/** Prioridade de exibição na barra rápida quando o recurso já está desbloqueado. */
const PRIORIDADE_RECURSO: Record<IdRecurso, number> = {
  cristal_arcano: 30,
  minerio_ferro: 29,
  minerio_cobre: 28,
  madeira_nobre: 27,
  silex: 26,
  couro: 25,
  carne_crua: 24,
  argila: 23,
  peixe_cru: 22,
  madeira: 21,
  coco: 14,
  fruta: 13,
  erva: 12,
  concha: 11,
  pedra_solta: 3,
  fibra: 2,
  graveto: 1,
  peixe_assado: 0,
  carne_assada: 0,
  mix_frutas: 0,
  compota_frutas: 0,
  cha_silvestre: 0,
  racao_seca: 0,
  bandagem: 0,
  kit_medico: 0,
  reliquia: 0,
  barraca_portatil: 0,
};

export function ehTileAguaLiquida(mapa: ResultadoGeracaoWorker, x: number, y: number): boolean {
  const i = y * mapa.tamanho + x;
  if (mapa.tipoAgua[i] === AGUA_NENHUMA) return false;
  const def = LISTA_TILES[mapa.tile[i]];
  return def?.id !== 'rio_congelado';
}

export function chaveTile(x: number, y: number): string {
  return `${x},${y}`;
}

export function degrauTile(mapa: ResultadoGeracaoWorker, x: number, y: number): number {
  const i = y * mapa.tamanho + x;
  return mapa.lajes
    ? mapa.lajes[i]
    : calcularDegrauAltitude(mapa.altitude[i], mapa.parametros.nivelMar, mapa.parametros.tamanhoPlanicies);
}

/** Altura visual (Y) onde o personagem ou uma estrutura repousa sobre o tile (x, y). */
export function alturaSuperficieTile(mapa: ResultadoGeracaoWorker, x: number, y: number): number {
  const i = y * mapa.tamanho + x;
  if (mapa.tipoAgua[i] === AGUA_MAR) return ALTURA_AGUA_MAR;
  if (mapa.tipoAgua[i] !== AGUA_NENHUMA) return Math.max(ALTURA_AGUA_MAR, mapa.elevacao[i] - 0.16);
  return Math.max(ALTURA_AGUA_MAR + 0.01, avaliarAlturaSuperficieMapa(mapa, x, y, 0.5, 0.5));
}

export function criarFerimentosZerados(): FerimentosRegioes {
  return { cabeca: 0, tronco: 0, bracos: 0, perna: 0 };
}

export function aplicarDanoFerimento(
  ferimentoAtual: number,
  regioesAtuais: FerimentosRegioes,
  dano: number,
  regioesPreferenciais: RegiaoFerimento[],
  semente: number,
): { ferimento: number; ferimentosRegioes: FerimentosRegioes; regiaoPrincipal: RegiaoFerimento } {
  const danoPos = Math.max(0, dano);
  const novoFerimento = Math.min(100, ferimentoAtual + danoPos);
  const lista = regioesPreferenciais.length > 0 ? regioesPreferenciais : (['tronco'] as RegiaoFerimento[]);
  const idx = Math.abs(Math.floor(semente)) % lista.length;
  const regiaoPrincipal = lista[idx];
  const next: FerimentosRegioes = { ...regioesAtuais };
  next[regiaoPrincipal] = Math.min(100, Math.round(next[regiaoPrincipal] + danoPos * 1.35));
  if (danoPos >= 14) {
    const secundaria: RegiaoFerimento = regiaoPrincipal === 'tronco' ? 'bracos' : 'tronco';
    next[secundaria] = Math.min(100, Math.round(next[secundaria] + danoPos * 0.45));
  }
  return { ferimento: novoFerimento, ferimentosRegioes: next, regiaoPrincipal };
}

export function aplicarCuraFerimento(
  ferimentoAtual: number,
  regioesAtuais: FerimentosRegioes,
  cura: number,
): { ferimento: number; ferimentosRegioes: FerimentosRegioes } {
  const curaPos = Math.max(0, cura);
  const novoFerimento = Math.max(0, ferimentoAtual - curaPos);
  if (novoFerimento <= 0) {
    return { ferimento: 0, ferimentosRegioes: criarFerimentosZerados() };
  }
  const fator = ferimentoAtual > 0 ? novoFerimento / ferimentoAtual : 1;
  return {
    ferimento: novoFerimento,
    ferimentosRegioes: {
      cabeca: Math.max(0, Math.round(regioesAtuais.cabeca * fator)),
      tronco: Math.max(0, Math.round(regioesAtuais.tronco * fator)),
      bracos: Math.max(0, Math.round(regioesAtuais.bracos * fator)),
      perna: Math.max(0, Math.round(regioesAtuais.perna * fator)),
    },
  };
}

function criarMissaoInicial(mundo: MundoJogoGerado): MissaoResgate {
  return {
    etapa: 1,
    aviao: { x: mundo.aviao.x, y: mundo.aviao.y },
    rotacaoAviao: mundo.rotacaoAviao,
    aviaoDescoberto: false,
    comunicadorColetado: false,
    torre: { x: mundo.torre.x, y: mundo.torre.y },
    torreDescoberta: false,
    chamadaFeitaHora: null,
    helicoptero: {
      ativo: false,
      centroZona: { x: mundo.torre.x, y: mundo.torre.y },
      raioZona: RAIO_ZONA_RESGATE,
      raioDeteccao: RAIO_DETECCAO_HELICOPTERO,
      posAtual: { x: mundo.torre.x, y: mundo.torre.y },
      rotacao: 0,
      emExtracao: false,
      extracaoConcluida: false,
    },
  };
}

export function criarEstadoInicial(
  mapa: ResultadoGeracaoWorker,
  mundo: MundoJogoGerado,
): EstadoSobrevivencia {
  const estado: EstadoSobrevivencia = {
    seed: mapa.parametros.seed,
    jogador: { x: mundo.spawn.x, y: mundo.spawn.y },
    spawn: { x: mundo.spawn.x, y: mundo.spawn.y },
    barco: { x: mundo.barco.x, y: mundo.barco.y },
    rotacaoBarco: mundo.rotacaoBarco,
    ferimento: 0,
    ferimentosRegioes: criarFerimentosZerados(),
    fome: 100,
    energia: 100,
    dia: 1,
    horaDia: HORA_INICIAL,
    horaTotal: 0,
    inventario: {},
    slots: Array<SlotInventario | null>(SLOTS_BASE_MOCHILA).fill(null),
    ferramentas: [],
    estruturas: [],
    reservaAcesso: { escada: 0, ponte: 0 },
    trajetoriaJogador: [{ x: mundo.spawn.x, y: mundo.spawn.y }],
    pois: mundo.pois.map((p) => ({
      ...p,
      recompensas: p.recompensas.map((r) => ({ ...r })),
    })),
    fauna: mundo.fauna.map((f) => ({ ...f })),
    tribos: (mundo.tribos ?? []).map((t) => ({
      ...t,
      centro: { ...t.centro },
      fogueira: { ...t.fogueira },
      cabanas: t.cabanas.map((c) => ({ ...c })),
      totens: t.totens.map((tt) => ({ ...tt })),
    })),
    canibais: (mundo.canibais ?? []).map((c) => ({
      ...c,
      casa: { ...c.casa },
    })),
    esgotados: {},
    estatisticas: {
      passos: 0,
      coletas: 0,
      ferramentasFeitas: 0,
      estruturasConstruidas: 0,
      poisAbertos: 0,
    },
    missao: criarMissaoInicial(mundo),
    venceu: false,
    morto: false,
    causaMorte: null,
    ultimoGastoFomeHora: 6,
    contadorEventos: 1,
  };
  return revelarPoisProximos(estado).estado;
}

export function totalItensInventario(inv: Partial<Record<IdRecurso, number>>): number {
  let soma = 0;
  for (const v of Object.values(inv)) {
    if (typeof v === 'number' && v > 0) soma += v;
  }
  return soma;
}

export function capacidadeSlots(estruturas: EstruturaConstruida[]): number {
  let extra = 0;
  for (const e of estruturas) {
    extra += ESTRUTURAS[e.tipo].bonusSlots ?? 0;
  }
  return SLOTS_BASE_MOCHILA + extra;
}

export function slotsOcupados(slots: Array<SlotInventario | null>): number {
  let count = 0;
  for (const s of slots) {
    if (s && s.quantidade > 0) count++;
  }
  return count;
}

export function normalizarSlots(
  slots: Array<SlotInventario | null>,
  maxSlots: number,
): Array<SlotInventario | null> {
  const out = Array<SlotInventario | null>(maxSlots).fill(null);
  const lim = Math.min(slots.length, maxSlots);
  for (let i = 0; i < lim; i++) {
    const s = slots[i];
    if (s && s.quantidade > 0 && RECURSOS[s.recurso]) {
      out[i] = { recurso: s.recurso, quantidade: Math.min(MAX_PILHA_SLOT, Math.floor(s.quantidade)) };
    }
  }
  return out;
}

export function sincronizarInventarioDosSlots(
  slots: Array<SlotInventario | null>,
): Partial<Record<IdRecurso, number>> {
  const inv: Partial<Record<IdRecurso, number>> = {};
  for (const s of slots) {
    if (s && s.quantidade > 0) {
      inv[s.recurso] = (inv[s.recurso] ?? 0) + s.quantidade;
    }
  }
  return inv;
}

export function migrarInventarioParaSlots(
  inv: Partial<Record<IdRecurso, number>>,
  maxSlots: number,
): Array<SlotInventario | null> {
  let slots = Array<SlotInventario | null>(maxSlots).fill(null);
  for (const def of LISTA_RECURSOS) {
    const qtd = inv[def.id] ?? 0;
    if (qtd > 0) {
      slots = adicionarNosSlots(slots, maxSlots, def.id, qtd).slots;
    }
  }
  return slots;
}

export function espacoLivreParaRecurso(
  slots: Array<SlotInventario | null>,
  maxSlots: number,
  recurso: IdRecurso,
): number {
  let livre = 0;
  for (let i = 0; i < maxSlots; i++) {
    const s = slots[i];
    if (!s) livre += MAX_PILHA_SLOT;
    else if (s.recurso === recurso && s.quantidade < MAX_PILHA_SLOT) {
      livre += MAX_PILHA_SLOT - s.quantidade;
    }
  }
  return livre;
}

export function temIngredientes(
  inv: Partial<Record<IdRecurso, number>>,
  custo: Ingrediente[],
): boolean {
  for (const item of custo) {
    if ((inv[item.recurso] ?? 0) < item.quantidade) return false;
  }
  return true;
}

export function adicionarNosSlots(
  slotsAtuais: Array<SlotInventario | null>,
  maxSlots: number,
  recurso: IdRecurso,
  quantidade: number,
): { slots: Array<SlotInventario | null>; inventario: Partial<Record<IdRecurso, number>>; adicionado: number } {
  const slots = normalizarSlots(slotsAtuais, maxSlots);
  let restante = Math.max(0, Math.floor(quantidade));
  let adicionado = 0;

  // Primeiro completa pilhas parciais do mesmo item (até 19 por slot)
  for (let i = 0; i < maxSlots && restante > 0; i++) {
    const s = slots[i];
    if (s && s.recurso === recurso && s.quantidade < MAX_PILHA_SLOT) {
      const cabe = Math.min(restante, MAX_PILHA_SLOT - s.quantidade);
      slots[i] = { recurso, quantidade: s.quantidade + cabe };
      restante -= cabe;
      adicionado += cabe;
    }
  }

  // Depois preenche slots vazios com pilhas de até 19
  for (let i = 0; i < maxSlots && restante > 0; i++) {
    if (!slots[i]) {
      const cabe = Math.min(restante, MAX_PILHA_SLOT);
      slots[i] = { recurso, quantidade: cabe };
      restante -= cabe;
      adicionado += cabe;
    }
  }

  return { slots, inventario: sincronizarInventarioDosSlots(slots), adicionado };
}

export function consumirDosSlots(
  slotsAtuais: Array<SlotInventario | null>,
  maxSlots: number,
  custo: Ingrediente[],
): { slots: Array<SlotInventario | null>; inventario: Partial<Record<IdRecurso, number>> } {
  const slots = normalizarSlots(slotsAtuais, maxSlots);
  for (const item of custo) {
    let falta = item.quantidade;
    // Consome primeiro de trás para frente para preservar pilhas cheias no início
    for (let i = maxSlots - 1; i >= 0 && falta > 0; i--) {
      const s = slots[i];
      if (!s || s.recurso !== item.recurso) continue;
      const tirar = Math.min(falta, s.quantidade);
      const rest = s.quantidade - tirar;
      slots[i] = rest > 0 ? { recurso: s.recurso, quantidade: rest } : null;
      falta -= tirar;
    }
  }
  return { slots, inventario: sincronizarInventarioDosSlots(slots) };
}

export function podeCaberLote(
  slotsAtuais: Array<SlotInventario | null>,
  maxSlots: number,
  itens: Ingrediente[],
): boolean {
  let sim = normalizarSlots(slotsAtuais, maxSlots);
  for (const it of itens) {
    const res = adicionarNosSlots(sim, maxSlots, it.recurso, it.quantidade);
    if (res.adicionado < it.quantidade) return false;
    sim = res.slots;
  }
  return true;
}

export function moverOuMesclarSlot(
  estado: EstadoSobrevivencia,
  origem: number,
  destino: number,
): EstadoSobrevivencia {
  const maxSlots = capacidadeSlots(estado.estruturas);
  if (origem === destino || origem < 0 || destino < 0 || origem >= maxSlots || destino >= maxSlots) {
    return estado;
  }
  const slots = normalizarSlots(estado.slots, maxSlots);
  const a = slots[origem];
  const b = slots[destino];
  if (!a) return estado;

  if (!b) {
    slots[destino] = a;
    slots[origem] = null;
  } else if (a.recurso === b.recurso && b.quantidade < MAX_PILHA_SLOT) {
    const cabe = Math.min(a.quantidade, MAX_PILHA_SLOT - b.quantidade);
    slots[destino] = { recurso: b.recurso, quantidade: b.quantidade + cabe };
    const sobra = a.quantidade - cabe;
    slots[origem] = sobra > 0 ? { recurso: a.recurso, quantidade: sobra } : null;
  } else {
    slots[destino] = a;
    slots[origem] = b;
  }

  return { ...estado, slots, inventario: sincronizarInventarioDosSlots(slots) };
}

export function descartarDoSlot(
  estado: EstadoSobrevivencia,
  indice: number,
  tudo = false,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string } {
  const maxSlots = capacidadeSlots(estado.estruturas);
  if (indice < 0 || indice >= maxSlots) return { estado, ok: false, mensagem: 'Slot inválido.' };
  const slots = normalizarSlots(estado.slots, maxSlots);
  const s = slots[indice];
  if (!s) return { estado, ok: false, mensagem: 'Slot vazio.' };

  const qtdRemovida = tudo ? s.quantidade : 1;
  const rest = s.quantidade - qtdRemovida;
  slots[indice] = rest > 0 ? { recurso: s.recurso, quantidade: rest } : null;
  return {
    estado: { ...estado, slots, inventario: sincronizarInventarioDosSlots(slots) },
    ok: true,
    mensagem: `Descartado: ${qtdRemovida}× ${RECURSOS[s.recurso].nome}.`,
  };
}

export function organizarSlots(estado: EstadoSobrevivencia): EstadoSobrevivencia {
  const maxSlots = capacidadeSlots(estado.estruturas);
  const slots = migrarInventarioParaSlots(estado.inventario, maxSlots);
  return { ...estado, slots, inventario: sincronizarInventarioDosSlots(slots) };
}

export function buscarEstruturaEm(
  estruturas: EstruturaConstruida[],
  x: number,
  y: number,
): EstruturaConstruida | undefined {
  return estruturas.find((e) => e.x === x && e.y === y);
}

const TILES_ESPINHOS_ENXAME = new Set(['cactos_agrupados', 'formigueiro_gigante']);
const TILES_ROCHA_CORTANTE = new Set([
  'bloco_de_rocha',
  'pico_rochoso',
  'crista_rochosa',
  'penhasco',
  'parede_de_penhasco',
  'mesa_de_arenito',
  'cristal_roxo',
]);
const TILES_ROCHA_DIFICIL = new Set([
  'rocha_escura',
  'terreno_rochoso_ingreme',
  'pedregulhos_grandes',
  'afloramento_rochoso',
  'pedra_coberta_de_musgo',
  'rocha_erodida',
  'costao_rochoso',
  'caverna_entrada',
  'toca_de_urso',
]);
const TILES_AGUA_LEVE = new Set(['poca_de_mare', 'banco_de_areia_submerso']);
const TILES_AGUA_CORRENTEZA = new Set([
  'mar_profundo',
  'cachoeira_topo',
  'cachoeira_base',
  'rio_corredeira',
]);
const TILES_AGUA_FUNDA = new Set([
  'mar',
  'agua_profunda_rio',
  'foz_de_rio',
  'agua_profunda_lagoa',
  'agua_escura_profunda',
]);

/**
 * Verifica se o jogador pode dar um passo de `de` até `para`.
 * Rampas com Δ ≤ LIMITE_RAMPA (4 lajes = 45°) são andáveis;
 * barrancos com Δ ≥ 5 lajes (90°) exigem escada construída (ou escada na reserva para instalação automática).
 */
export function podeCaminharEntre(
  mapa: ResultadoGeracaoWorker,
  de: CoordTile,
  para: CoordTile,
  estruturas: EstruturaConstruida[],
  temReservaEscada = false,
): boolean {
  const tam = mapa.tamanho;
  if (para.x < 0 || para.y < 0 || para.x >= tam || para.y >= tam) return false;
  const dx = Math.abs(para.x - de.x);
  const dy = Math.abs(para.y - de.y);
  if (dx + dy === 0 || dx > 1 || dy > 1) return false;

  const estPara = buscarEstruturaEm(estruturas, para.x, para.y);
  const estDe = buscarEstruturaEm(estruturas, de.x, de.y);

  // Estruturas sólidas (exceto escada, ponte, jangada, cama e armadilha) não permitem pisar exatamente em cima
  if (
    estPara &&
    estPara.tipo !== 'escada' &&
    estPara.tipo !== 'ponte' &&
    estPara.tipo !== 'jangada' &&
    estPara.tipo !== 'cama' &&
    estPara.tipo !== 'armadilha'
  ) {
    return false;
  }

  // Barranco vertical (Δ ≥ 5 lajes): exige escada na origem, no destino ou reserva para auto-construir
  const diffLajes = Math.abs(degrauTile(mapa, para.x, para.y) - degrauTile(mapa, de.x, de.y));
  if (diffLajes > LIMITE_RAMPA) {
    const temEscada = estPara?.tipo === 'escada' || estDe?.tipo === 'escada';
    if (!temEscada && !temReservaEscada) {
      return false;
    }
  }

  return true;
}

export interface InfoPassoCalculado {
  custo: number;
  tipo: TipoCustoPasso;
  riscoDano: number;
  danoMin?: number;
  danoMax?: number;
  regioesRisco?: RegiaoFerimento[];
  motivo?: string;
}

/**
 * Calcula o custo de energia, risco de ferimento e categoria visual de um passo adjacente.
 * Nenhum caminho é bloqueado: obstáculos, água, rocha difícil e penhascos cobram mais energia e podem ferir.
 */
export function calcularCustoPasso(
  mapa: ResultadoGeracaoWorker,
  de: CoordTile,
  para: CoordTile,
  estruturas: EstruturaConstruida[],
  ferramentas: IdFerramenta[],
  emJangada = false,
  esgotados?: EstadoSobrevivencia['esgotados'],
): InfoPassoCalculado {
  const dDe = degrauTile(mapa, de.x, de.y);
  const dPara = degrauTile(mapa, para.x, para.y);
  const diff = Math.abs(dPara - dDe);
  const subindo = dPara > dDe;
  const descendo = dPara < dDe;

  const estPara = buscarEstruturaEm(estruturas, para.x, para.y);
  const estDe = buscarEstruturaEm(estruturas, de.x, de.y);
  const temEscada = estPara?.tipo === 'escada' || estDe?.tipo === 'escada';
  const temPonte = estPara?.tipo === 'ponte';
  const saindoPonteEmTerra = estDe?.tipo === 'ponte';
  const temFacao = ferramentas.includes('facao');

  const idxPara = para.y * mapa.tamanho + para.x;
  const defPara = LISTA_TILES[mapa.tile[idxPara]];
  const ehAgua = mapa.tipoAgua[idxPara] !== AGUA_NENHUMA;
  const ehCachoeira = defPara?.id === 'cachoeira_topo' || defPara?.id === 'cachoeira_base';
  const entrandoJangada = estPara?.tipo === 'jangada';
  const navegandoJangada =
    (emJangada || estDe?.tipo === 'jangada') &&
    ehAgua &&
    defPara?.id !== 'rio_congelado' &&
    !ehCachoeira &&
    (!estPara || estPara.tipo === 'jangada');
  const saindoJangadaEmTerra =
    (emJangada || estDe?.tipo === 'jangada') && !ehAgua && Boolean(defPara?.andavel) && diff <= 2;

  // Quando há ponte, escada ou jangada na travessia, os riscos são zerados e a energia volta ao normal
  if (
    temPonte ||
    entrandoJangada ||
    navegandoJangada ||
    saindoJangadaEmTerra ||
    (temEscada && !ehAgua) ||
    (saindoPonteEmTerra && !ehAgua && defPara?.andavel && diff <= 2)
  ) {
    return {
      custo: CUSTO_ENERGIA_PASSO,
      tipo: 'normal',
      riscoDano: 0,
      motivo: navegandoJangada ? 'navegando de jangada' : undefined,
    };
  }

  // 1. Efeito de elevação em lajes de 0,25 (Δ 0–1 livre, Δ 2–4 rampa/subida, Δ ≥ 5 barranco)
  let custoElev = 1;
  let riscoElev = 0;
  let danoElevMin = 0;
  let danoElevMax = 0;
  let regioesElev: RegiaoFerimento[] = [];
  let motivoElev = '';

  if (subindo && diff >= 2 && diff <= LIMITE_RAMPA) {
    custoElev = 2 + (diff - 1);
  } else if (subindo && diff > LIMITE_RAMPA) {
    const excesso = diff - LIMITE_RAMPA;
    custoElev = 7 + excesso * 2;
    riscoElev = Math.min(0.65, 0.25 + excesso * 0.08);
    danoElevMin = Math.min(18, 4 + excesso * 2);
    danoElevMax = Math.min(28, 9 + excesso * 3);
    regioesElev = ['bracos', 'perna'];
    motivoElev = 'barranco íngreme (exige escada)';
  } else if (descendo && diff > LIMITE_RAMPA) {
    const excesso = diff - LIMITE_RAMPA;
    custoElev = 5 + excesso * 2;
    riscoElev = Math.min(0.75, 0.28 + excesso * 0.08);
    danoElevMin = Math.min(20, 5 + excesso * 2);
    danoElevMax = Math.min(32, 10 + excesso * 3);
    regioesElev = ['perna', 'tronco'];
    motivoElev = 'descida de barranco (exige escada)';
  }

  // 2. Efeito do terreno de destino
  let custoTer = CUSTO_ENERGIA_PASSO;
  let riscoTer = 0;
  let danoTerMin = 0;
  let danoTerMax = 0;
  let regioesTer: RegiaoFerimento[] = [];
  let motivoTer = '';

  const arvoreDerrubada = Boolean(
    esgotados &&
      defPara?.prop &&
      PROPS_ARVORE_MADEIRA.has(defPara.prop) &&
      propArvoreFoiDerrubada(esgotados, para.x, para.y),
  );

  if (ehAgua && !temPonte && defPara?.id !== 'rio_congelado') {
    const id = defPara?.id ?? '';
    if (TILES_AGUA_LEVE.has(id)) {
      custoTer = 2;
    } else if (TILES_AGUA_CORRENTEZA.has(id)) {
      custoTer = 8;
      riscoTer = 0.45;
      danoTerMin = 5;
      danoTerMax = 11;
      regioesTer = ['tronco', 'bracos'];
      motivoTer = id.includes('cachoeira') ? 'queda de cachoeira' : 'correnteza forte';
    } else if (TILES_AGUA_FUNDA.has(id)) {
      custoTer = 6;
      riscoTer = 0.3;
      danoTerMin = 4;
      danoTerMax = 8;
      regioesTer = ['tronco', 'bracos'];
      motivoTer = 'água profunda';
    } else {
      custoTer = 4;
      riscoTer = 0.15;
      danoTerMin = 2;
      danoTerMax = 5;
      regioesTer = ['perna'];
      motivoTer = 'água rasa / pântano';
    }
  } else if (defPara && !defPara.andavel && !arvoreDerrubada) {
    const id = defPara.id;
    if (TILES_ESPINHOS_ENXAME.has(id)) {
      custoTer = 3;
      riscoTer = 0.4;
      danoTerMin = 4;
      danoTerMax = 8;
      regioesTer = ['perna', 'bracos'];
      motivoTer = id === 'cactos_agrupados' ? 'espinhos de cactos' : 'formigueiro';
    } else if (TILES_ROCHA_CORTANTE.has(id)) {
      custoTer = 4;
      riscoTer = 0.28;
      danoTerMin = 3;
      danoTerMax = 7;
      regioesTer = ['perna', 'bracos'];
      motivoTer = 'rocha cortante';
    } else if (TILES_ROCHA_DIFICIL.has(id)) {
      custoTer = 3;
      riscoTer = 0.18;
      danoTerMin = 2;
      danoTerMax = 5;
      regioesTer = ['perna'];
      motivoTer = 'terreno rochoso';
    } else {
      custoTer = temFacao ? 2 : 4;
      riscoTer = temFacao ? 0.1 : 0.22;
      danoTerMin = 2;
      danoTerMax = 5;
      regioesTer = ['bracos', 'perna'];
      motivoTer = 'vegetação fechada / obstáculos';
    }
  } else if (ehTileFloresta(defPara) && !arvoreDerrubada && !temFacao) {
    custoTer = CUSTO_ENERGIA_PASSO_FLORESTA;
  }

  const custo = Math.max(custoElev, custoTer) + (custoElev > 1 && custoTer > 1 ? 1 : 0);
  const riscoDano = Math.min(0.85, 1 - (1 - riscoElev) * (1 - riscoTer));
  const temRisco = riscoDano > 0;

  let danoMin: number | undefined;
  let danoMax: number | undefined;
  if (temRisco) {
    danoMin = Math.max(danoElevMin, danoTerMin);
    danoMax =
      danoElevMin > 0 && danoTerMin > 0
        ? danoElevMax + Math.ceil(danoTerMax * 0.5)
        : Math.max(danoElevMax, danoTerMax);
  }

  const regioesSet = new Set<RegiaoFerimento>([...regioesElev, ...regioesTer]);
  const regioesRisco = regioesSet.size > 0 ? Array.from(regioesSet) : undefined;
  const motivo = motivoElev && motivoTer ? `${motivoElev} · ${motivoTer}` : motivoElev || motivoTer || undefined;

  let tipo: TipoCustoPasso = 'normal';
  if (temRisco) {
    tipo = 'perigo';
  } else if (subindo && diff >= 2 && !temEscada) {
    tipo = 'subida';
  } else if (custo >= 2) {
    tipo = 'floresta';
  }

  return { custo, tipo, riscoDano, danoMin, danoMax, regioesRisco, motivo };
}

/**
 * A* 4-direcional ponderado pelo custo de energia e risco de dano,
 * sempre escolhendo a rota mais segura e econômica até o destino.
 */
export function calcularCaminhoAStar(
  mapa: ResultadoGeracaoWorker,
  inicio: CoordTile,
  destino: CoordTile,
  estruturas: EstruturaConstruida[],
  ferramentas: IdFerramenta[] = [],
  maxPassos = 96,
  esgotados?: EstadoSobrevivencia['esgotados'],
  temReservaEscada = false,
): PassoCaminho[] {
  const tam = mapa.tamanho;
  if (inicio.x === destino.x && inicio.y === destino.y) return [];
  if (destino.x < 0 || destino.y < 0 || destino.x >= tam || destino.y >= tam) return [];
  const distMan = Math.abs(destino.x - inicio.x) + Math.abs(destino.y - inicio.y);
  if (distMan > maxPassos + 1) return [];

  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const key = (x: number, y: number) => y * tam + x;
  const gScore = new Map<number, number>();
  const passosScore = new Map<number, number>();
  const veioDe = new Map<number, number>();
  const fechados = new Set<number>();

  // Min-heap simples (ordena por menor f = custo + penalidade de risco + heurística; desempata por menor h)
  const heap: number[] = [];
  const heapF: number[] = [];
  const heapH: number[] = [];
  const menorQue = (i: number, j: number) =>
    heapF[i] < heapF[j] || (heapF[i] === heapF[j] && heapH[i] < heapH[j]);
  const trocar = (i: number, j: number) => {
    const tk = heap[i];
    heap[i] = heap[j];
    heap[j] = tk;
    const tf = heapF[i];
    heapF[i] = heapF[j];
    heapF[j] = tf;
    const th = heapH[i];
    heapH[i] = heapH[j];
    heapH[j] = th;
  };
  const pushHeap = (k: number, f: number, h: number) => {
    let i = heap.length;
    heap.push(k);
    heapF.push(f);
    heapH.push(h);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!menorQue(i, p)) break;
      trocar(i, p);
      i = p;
    }
  };
  const popHeap = (): number => {
    const topo = heap[0];
    const ultK = heap.pop()!;
    const ultF = heapF.pop()!;
    const ultH = heapH.pop()!;
    if (heap.length > 0) {
      heap[0] = ultK;
      heapF[0] = ultF;
      heapH[0] = ultH;
      let i = 0;
      const n = heap.length;
      while (true) {
        const e = (i << 1) + 1;
        const d = e + 1;
        let m = i;
        if (e < n && menorQue(e, m)) m = e;
        if (d < n && menorQue(d, m)) m = d;
        if (m === i) break;
        trocar(i, m);
        i = m;
      }
    }
    return topo;
  };

  const sKey = (x: number, y: number, jang: boolean) => key(x, y) * 2 + (jang ? 1 : 0);
  const iniJang = buscarEstruturaEm(estruturas, inicio.x, inicio.y)?.tipo === 'jangada';
  const kIni = sKey(inicio.x, inicio.y, iniJang);
  const kDest0 = sKey(destino.x, destino.y, false);
  const kDest1 = sKey(destino.x, destino.y, true);
  gScore.set(kIni, 0);
  passosScore.set(kIni, 0);
  pushHeap(kIni, distMan, distMan);

  let melhorK = kIni;
  let melhorH = distMan;
  let melhorG = 0;
  let iter = 0;

  while (heap.length > 0 && iter < 12000) {
    const atual = popHeap();
    if (fechados.has(atual)) continue;
    fechados.add(atual);
    iter++;

    if (atual === kDest0 || atual === kDest1) {
      melhorK = atual;
      break;
    }

    const tileIdx = Math.floor(atual / 2);
    const jangAtual = (atual & 1) === 1;
    const ax = tileIdx % tam;
    const ay = Math.floor(tileIdx / tam);
    const gAtual = gScore.get(atual) ?? Infinity;
    const passosAtual = passosScore.get(atual) ?? 0;
    if (passosAtual >= maxPassos) continue;

    const origemAtual: CoordTile = { x: ax, y: ay };
    for (let d = 0; d < 4; d++) {
      const nx = ax + dirs[d][0];
      const ny = ay + dirs[d][1];
      const prox: CoordTile = { x: nx, y: ny };
      if (!podeCaminharEntre(mapa, origemAtual, prox, estruturas, temReservaEscada)) continue;
      const estProx = buscarEstruturaEm(estruturas, nx, ny);
      const ehAguaProx = ehTileAguaLiquida(mapa, nx, ny);
      const defProx = LISTA_TILES[mapa.tile[ny * tam + nx]];
      const ehCach = defProx?.id === 'cachoeira_topo' || defProx?.id === 'cachoeira_base';
      const proxJang =
        estProx?.tipo === 'jangada' || (jangAtual && ehAguaProx && !ehCach && !estProx);

      const nk = sKey(nx, ny, proxJang);
      if (fechados.has(nk)) continue;
      const { custo, riscoDano } = calcularCustoPasso(
        mapa,
        origemAtual,
        prox,
        estruturas,
        ferramentas,
        jangAtual,
        esgotados,
      );
      const pesoPasso = custo + riscoDano * 14;
      const tentG = gAtual + pesoPasso;
      const tentPassos = passosAtual + 1;
      const prevG = gScore.get(nk) ?? Infinity;
      const prevPassos = passosScore.get(nk) ?? Infinity;
      if (tentG < prevG || (tentG === prevG && tentPassos < prevPassos)) {
        veioDe.set(nk, atual);
        gScore.set(nk, tentG);
        passosScore.set(nk, tentPassos);
        const h = (Math.abs(destino.x - nx) + Math.abs(destino.y - ny)) * CUSTO_ENERGIA_PASSO;
        const f = tentG + h;
        if (h < melhorH || (h === melhorH && tentG < melhorG)) {
          melhorH = h;
          melhorG = tentG;
          melhorK = nk;
        }
        pushHeap(nk, f, h);
      }
    }
  }

  // Se o destino exato estava ocupado por estrutura sólida, aceita chegar ao lado
  const alvoFinal = melhorK === kDest0 || melhorK === kDest1 || melhorH <= 1 ? melhorK : kIni;
  if (alvoFinal === kIni) return [];

  const coords: CoordTile[] = [];
  let cur: number | undefined = alvoFinal;
  while (cur !== undefined && cur !== kIni) {
    const tIdx = Math.floor(cur / 2);
    coords.push({ x: tIdx % tam, y: Math.floor(tIdx / tam) });
    cur = veioDe.get(cur);
  }
  coords.reverse();

  const caminho: PassoCaminho[] = [];
  let anterior: CoordTile = inicio;
  let jangSim = iniJang;
  for (let i = 0; i < coords.length; i++) {
    const pt = coords[i];
    const infoPasso = calcularCustoPasso(mapa, anterior, pt, estruturas, ferramentas, jangSim, esgotados);
    caminho.push({
      x: pt.x,
      y: pt.y,
      custo: infoPasso.custo,
      tipo: infoPasso.tipo,
      riscoDano: infoPasso.riscoDano,
      danoMin: infoPasso.danoMin,
      danoMax: infoPasso.danoMax,
      regioesRisco: infoPasso.regioesRisco,
      motivo: infoPasso.motivo,
    });
    const estPt = buscarEstruturaEm(estruturas, pt.x, pt.y);
    const ehAguaPt = ehTileAguaLiquida(mapa, pt.x, pt.y);
    const defPt = LISTA_TILES[mapa.tile[pt.y * tam + pt.x]];
    const ehCachPt = defPt?.id === 'cachoeira_topo' || defPt?.id === 'cachoeira_base';
    jangSim = estPt?.tipo === 'jangada' || (jangSim && ehAguaPt && !ehCachPt && !estPt);
    anterior = pt;
  }
  return caminho;
}

function ehTileEstruturaTribal(estado: EstadoSobrevivencia, x: number, y: number): boolean {
  if (!estado.tribos) return false;
  for (const t of estado.tribos) {
    if (t.fogueira.x === x && t.fogueira.y === y) return true;
    if (t.cabanas.some((c) => c.x === x && c.y === y)) return true;
    if (t.totens.some((tt) => tt.x === x && tt.y === y)) return true;
  }
  return false;
}

function tileLivreParaAutoAcesso(
  estado: EstadoSobrevivencia,
  x: number,
  y: number,
): boolean {
  if (buscarEstruturaEm(estado.estruturas, x, y)) return false;
  if (estado.pois.some((p) => !p.coletado && p.x === x && p.y === y)) return false;
  if (ehTileEstruturaTribal(estado, x, y)) return false;
  if (
    estado.missao &&
    ((estado.missao.aviao.x === x && estado.missao.aviao.y === y) ||
      (estado.missao.torre.x === x && estado.missao.torre.y === y))
  ) {
    return false;
  }
  return true;
}

/**
 * Constrói automaticamente escada ou ponte da reserva ao cruzar área íngreme de risco ou água/rio.
 */
export function autoConstruirAcessoNoPasso(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  de: CoordTile,
  para: CoordTile,
  emJangada = false,
): { estado: EstadoSobrevivencia; construiu: 'escada' | 'ponte' | null; mensagem: string | null } {
  const tam = mapa.tamanho;
  if (para.x < 0 || para.y < 0 || para.x >= tam || para.y >= tam) {
    return { estado, construiu: null, mensagem: null };
  }
  const reserva = estado.reservaAcesso ?? { escada: 0, ponte: 0 };
  if (reserva.escada <= 0 && reserva.ponte <= 0) {
    return { estado, construiu: null, mensagem: null };
  }

  const estPara = buscarEstruturaEm(estado.estruturas, para.x, para.y);
  const estDe = buscarEstruturaEm(estado.estruturas, de.x, de.y);
  const navegandoNaJangada = emJangada || estDe?.tipo === 'jangada';

  const idxPara = para.y * tam + para.x;
  const defPara = LISTA_TILES[mapa.tile[idxPara]];
  const ehAguaPara = mapa.tipoAgua[idxPara] !== AGUA_NENHUMA;
  const idxDe = de.y * tam + de.x;
  const ehAguaDe = mapa.tipoAgua[idxDe] !== AGUA_NENHUMA;

  if (
    !navegandoNaJangada &&
    ehAguaPara &&
    estPara?.tipo !== 'ponte' &&
    estPara?.tipo !== 'jangada' &&
    defPara?.id !== 'rio_congelado' &&
    defPara?.id !== 'mar_profundo' &&
    reserva.ponte > 0 &&
    tileLivreParaAutoAcesso(estado, para.x, para.y)
  ) {
    const nova: EstruturaConstruida = {
      id: `est-${estado.contadorEventos}-ponte`,
      tipo: 'ponte',
      x: para.x,
      y: para.y,
      construidaEmHora: estado.horaTotal,
      estoque: [],
      horasAcumuladas: 0,
    };
    return {
      estado: {
        ...estado,
        estruturas: [...estado.estruturas, nova],
        reservaAcesso: { ...reserva, ponte: reserva.ponte - 1 },
        estatisticas: {
          ...estado.estatisticas,
          estruturasConstruidas: estado.estatisticas.estruturasConstruidas + 1,
        },
        contadorEventos: estado.contadorEventos + 1,
      },
      construiu: 'ponte',
      mensagem: 'Passarela construída automaticamente sobre a água.',
    };
  }

  if (!ehAguaPara && estPara?.tipo !== 'escada' && estDe?.tipo !== 'escada' && reserva.escada > 0) {
    const diff = Math.abs(degrauTile(mapa, para.x, para.y) - degrauTile(mapa, de.x, de.y));
    const idPara = defPara?.id ?? '';
    const areaIngremeRisco =
      diff > LIMITE_RAMPA || TILES_ROCHA_CORTANTE.has(idPara) || TILES_ROCHA_DIFICIL.has(idPara);
    if (areaIngremeRisco) {
      let alvo: CoordTile | null = null;
      if (tileLivreParaAutoAcesso(estado, para.x, para.y)) {
        alvo = para;
      } else if (!ehAguaDe && tileLivreParaAutoAcesso(estado, de.x, de.y)) {
        alvo = de;
      }
      if (alvo) {
        const nova: EstruturaConstruida = {
          id: `est-${estado.contadorEventos}-escada`,
          tipo: 'escada',
          x: alvo.x,
          y: alvo.y,
          construidaEmHora: estado.horaTotal,
          estoque: [],
          horasAcumuladas: 0,
        };
        return {
          estado: {
            ...estado,
            estruturas: [...estado.estruturas, nova],
            reservaAcesso: { ...reserva, escada: reserva.escada - 1 },
            estatisticas: {
              ...estado.estatisticas,
              estruturasConstruidas: estado.estatisticas.estruturasConstruidas + 1,
            },
            contadorEventos: estado.contadorEventos + 1,
          },
          construiu: 'escada',
          mensagem: 'Escada construída automaticamente na área íngreme.',
        };
      }
    }
  }

  return { estado, construiu: null, mensagem: null };
}

/** Move a jangada junto com o jogador ao navegar de um tile de água para outro adjacente. */
export function navegarJangadaNoPasso(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  de: CoordTile,
  para: CoordTile,
): EstadoSobrevivencia {
  const estDe = buscarEstruturaEm(estado.estruturas, de.x, de.y);
  if (!estDe || estDe.tipo !== 'jangada') return estado;
  if (!ehTileAguaLiquida(mapa, para.x, para.y)) return estado;
  const defPara = LISTA_TILES[mapa.tile[para.y * mapa.tamanho + para.x]];
  if (defPara?.id === 'cachoeira_topo' || defPara?.id === 'cachoeira_base') return estado;
  if (buscarEstruturaEm(estado.estruturas, para.x, para.y)) return estado;
  return {
    ...estado,
    estruturas: estado.estruturas.map((e) =>
      e.id === estDe.id ? { ...e, x: para.x, y: para.y } : e,
    ),
  };
}

/** Simula o consumo de escadas/pontes da reserva ao longo de um caminho para o preview pré-clique. */
export function aplicarReservaAcessoNoTrajeto(
  caminho: PassoCaminho[],
  mapa: ResultadoGeracaoWorker,
  estado: EstadoSobrevivencia,
): PassoCaminho[] {
  const reserva = estado.reservaAcesso ?? { escada: 0, ponte: 0 };
  if (caminho.length === 0 || (reserva.escada <= 0 && reserva.ponte <= 0)) {
    return caminho;
  }

  let estadoSim: EstadoSobrevivencia = {
    ...estado,
    estruturas: [...estado.estruturas],
    reservaAcesso: { ...reserva },
  };
  let anterior: CoordTile = estado.jogador;
  let alterou = false;
  let jangSim = buscarEstruturaEm(estado.estruturas, anterior.x, anterior.y)?.tipo === 'jangada';

  const out = caminho.map((passo) => {
    const auto = autoConstruirAcessoNoPasso(estadoSim, mapa, anterior, passo, jangSim);
    if (auto.construiu) {
      estadoSim = auto.estado;
      alterou = true;
    }
    const info = calcularCustoPasso(
      mapa,
      anterior,
      passo,
      estadoSim.estruturas,
      estado.ferramentas,
      jangSim,
      estado.esgotados,
    );
    const estPt = buscarEstruturaEm(estadoSim.estruturas, passo.x, passo.y);
    const ehAguaPt = ehTileAguaLiquida(mapa, passo.x, passo.y);
    const defPt = LISTA_TILES[mapa.tile[passo.y * mapa.tamanho + passo.x]];
    const ehCachPt = defPt?.id === 'cachoeira_topo' || defPt?.id === 'cachoeira_base';
    jangSim = estPt?.tipo === 'jangada' || (jangSim && ehAguaPt && !ehCachPt && !estPt);
    anterior = passo;
    if (!auto.construiu) return passo;
    return {
      x: passo.x,
      y: passo.y,
      custo: info.custo,
      tipo: info.tipo,
      riscoDano: info.riscoDano,
      danoMin: info.danoMin,
      danoMax: info.danoMax,
      regioesRisco: info.regioesRisco,
      motivo: info.motivo,
      usaEscadaAuto: auto.construiu === 'escada',
      usaPonteAuto: auto.construiu === 'ponte',
    };
  });

  return alterou ? out : caminho;
}

/** Resume o tempo e o risco de ferimento de um trajeto para exibição antes do clique (movimento não consome energia). */
export function resumirTrajeto(caminho: PassoCaminho[], _energiaAtual: number): ResumoTrajeto | null {
  if (caminho.length === 0) return null;
  let passosComRisco = 0;
  let probSemDano = 1;
  let danoMaxTotal = 0;
  let escadasAutoUsadas = 0;
  let pontesAutoUsadas = 0;
  const motivosSet = new Set<string>();

  for (const p of caminho) {
    if (p.usaEscadaAuto) escadasAutoUsadas++;
    if (p.usaPonteAuto) pontesAutoUsadas++;
    if (p.riscoDano > 0) {
      passosComRisco++;
      probSemDano *= 1 - p.riscoDano;
      danoMaxTotal += p.danoMax ?? 0;
    }
    if (p.motivo) {
      for (const part of p.motivo.split(' · ')) {
        if (part) motivosSet.add(part);
      }
    }
  }

  if (pontesAutoUsadas > 0) {
    motivosSet.add(pontesAutoUsadas === 1 ? 'usará 1 passarela' : `usará ${pontesAutoUsadas} passarelas`);
  }
  if (escadasAutoUsadas > 0) {
    motivosSet.add(escadasAutoUsadas === 1 ? 'usará 1 escada' : `usará ${escadasAutoUsadas} escadas`);
  }

  const ultimo = caminho[caminho.length - 1];
  return {
    destino: { x: ultimo.x, y: ultimo.y },
    passos: caminho.length,
    tempoMinutos: caminho.length * MINUTOS_POR_PASSO,
    custoTotal: 0,
    passosComRisco,
    riscoCombinado: passosComRisco > 0 ? Math.min(0.99, 1 - probSemDano) : 0,
    danoMaxTotal,
    motivos: Array.from(motivosSet).slice(0, 3),
    energiaSuficiente: true,
    escadasAutoUsadas,
    pontesAutoUsadas,
  };
}

/** Avalia e aplica eventual dano de travessia ao pisar em um tile com risco. */
export function aplicarRiscoPasso(
  estado: EstadoSobrevivencia,
  passo: Pick<InfoPassoCalculado, 'riscoDano' | 'danoMin' | 'danoMax' | 'regioesRisco' | 'motivo'> & CoordTile,
): { estado: EstadoSobrevivencia; sofreuDano: boolean; dano: number; mensagem: string | null } {
  if (estado.morto || passo.riscoDano <= 0 || !passo.danoMin || !passo.danoMax) {
    return { estado, sofreuDano: false, dano: 0, mensagem: null };
  }
  const seedNum = hashSeed(estado.seed);
  const roll = hash2D(
    passo.x * 17 + estado.contadorEventos * 3,
    passo.y * 29 + Math.floor(estado.horaTotal * 10),
    seedNum ^ 0x6b2f,
  );
  if (roll >= passo.riscoDano) {
    return { estado, sofreuDano: false, dano: 0, mensagem: null };
  }
  const rollDano = hash2D(
    passo.x * 31 + estado.estatisticas.passos,
    passo.y * 19 + estado.contadorEventos,
    seedNum ^ 0x3a91,
  );
  const dano = passo.danoMin + Math.floor(rollDano * (passo.danoMax - passo.danoMin + 1));
  const regioes = passo.regioesRisco && passo.regioesRisco.length > 0 ? passo.regioesRisco : (['perna'] as RegiaoFerimento[]);
  const ferido = aplicarDanoFerimento(
    estado.ferimento,
    estado.ferimentosRegioes,
    dano,
    regioes,
    estado.contadorEventos + passo.x + passo.y,
  );
  const morto = ferido.ferimento >= 100;
  const motivoTxt = passo.motivo ?? 'terreno perigoso';
  return {
    estado: {
      ...estado,
      ferimento: ferido.ferimento,
      ferimentosRegioes: ferido.ferimentosRegioes,
      morto,
      causaMorte: morto ? `Acidente na travessia (${motivoTxt}).` : estado.causaMorte,
      contadorEventos: estado.contadorEventos + 1,
    },
    sofreuDano: true,
    dano,
    mensagem: `Ferimento na travessia (${motivoTxt}): +${dano}% ferimento.`,
  };
}

/**
 * Retorna os recursos que podem ser extraídos de um tile específico.
 * Todo recurso coletável de tile exige um elemento 3D visível (`temProp && def.prop`).
 * Peixe e carne/couro silvestres são obtidos apenas dos animais/cardumes 3D (`fauna`).
 */
export function recursosDoTile(
  def: DefinicaoTile,
  ehAgua: boolean,
  _biomaIdx: number,
  temProp = true,
): IdRecurso[] {
  if (!temProp || !def.prop) return [];

  const out: IdRecurso[] = [];
  const add = (r: IdRecurso) => {
    if (!out.includes(r)) out.push(r);
  };

  if (ehAgua) {
    if (def.prop === 'conchas') add('concha');
    if (def.prop === 'junco') add('fibra');
    return out;
  }

  // Conchas: exclusivamente onde existe o prop 3D de conchas
  if (def.prop === 'conchas') add('concha');

  // Coco: exclusivamente onde existe um pé de coqueiro/palmeira 3D visível
  if (def.prop === 'palmeira') add('coco');

  // Frutas silvestres: arbustos frutíferos 3D visíveis
  if (def.prop === 'arbusto_frutas') add('fruta');

  // Ervas medicinais: canteiros 3D de erva medicinal ou cogumelos
  if (def.prop === 'erva_medicinal' || def.prop === 'cogumelo') {
    add('erva');
  }

  // Argila: bancos de argila 3D visíveis
  if (def.prop === 'banco_argila') {
    add('argila');
  }

  // Fibra vegetal: juncos/capim alto 3D, árvores folhosas ou arbustos verdes
  if (
    def.prop === 'junco' ||
    BOSQUES_E_MATAS_FOLHOSAS.has(def.id) ||
    BOSQUES_FIBRA_SE_PROP.has(def.id) ||
    ARBUSTOS_FIBRA.has(def.id)
  ) {
    add('fibra');
  }

  // Graveto e madeira em troncos caídos, raízes e árvores reais
  if (def.prop === 'tronco') {
    add('graveto');
    if (def.id !== 'tronco_podre' && def.id !== 'raizes_expostas') add('madeira');
  }
  if (PROPS_ARVORE_GRAVETO.has(def.prop) || ARBUSTOS_LENHOSOS.has(def.id)) {
    add('graveto');
  }
  if (PROPS_ARVORE_MADEIRA.has(def.prop)) {
    add('madeira');
  }
  if (ARVORES_NOBRES.has(def.id)) {
    add('madeira_nobre');
  }

  // Pedras soltas em pedras, afloramentos e costões com prop 3D
  if (
    TILES_PEDRA_SOLTA.has(def.id) ||
    def.id === 'afloramento_rochoso' ||
    def.id === 'costao_rochoso' ||
    def.id === 'pedra_coberta_de_musgo'
  ) {
    add('pedra_solta');
  }

  // Sílex em rochas grandes, veios e pedras com musgo 3D
  if (TILES_SILEX.has(def.id) || def.id === 'pedra_coberta_de_musgo') {
    add('silex');
  }

  // Minérios e cristais (exigem prop 3D visível: veio_minerio, mesa_rocha, pedra_grande ou cristal)
  if (TILES_COBRE.has(def.id)) add('minerio_cobre');
  if (TILES_FERRO.has(def.id)) add('minerio_ferro');
  if (def.prop === 'cristal' || def.id === 'caverna_entrada') {
    add('cristal_arcano');
  }

  return out;
}

export function tileEstaEsgotado(
  esgotados: Record<string, { restante: number; regeneraEmHora: number }>,
  x: number,
  y: number,
  recurso: IdRecurso,
  _horaTotal = 0,
): boolean {
  const reg = esgotados[`${x},${y}:${recurso}`];
  return Boolean(reg && reg.restante <= 0);
}

export function propArvoreFoiDerrubada(
  esgotados: EstadoSobrevivencia['esgotados'] | undefined,
  x: number,
  y: number,
): boolean {
  if (!esgotados) return false;
  const regMad = esgotados[`${x},${y}:madeira`];
  if (regMad && regMad.restante <= 0) return true;
  const regNobre = esgotados[`${x},${y}:madeira_nobre`];
  if (regNobre && regNobre.restante <= 0) return true;
  return false;
}

export function resultadoCorteArvore(
  x: number,
  y: number,
  seedNum: number,
): 'arbusto' | 'planicie' {
  return hash2D(x * 13 + 7, y * 19 + 11, seedNum ^ 0x51a7c3) < 0.45 ? 'arbusto' : 'planicie';
}

export function avaliarPropERecursosTile(
  def: DefinicaoTile,
  x: number,
  y: number,
  ehAgua: boolean,
  biomaIdx: number,
  tamanho: number,
  seedNum: number,
  esgotados: EstadoSobrevivencia['esgotados'] | undefined,
  espacamentoFloresta?: number,
): { estadoProp: 'original' | 'arbusto' | 'nenhum'; recursos: IdRecurso[] } {
  if (!def.prop || !tileTemProp3D(def, x, y, tamanho, seedNum, espacamentoFloresta)) {
    return { estadoProp: 'nenhum', recursos: [] };
  }

  const recsBase = recursosDoTile(def, ehAgua, biomaIdx, true);
  if (recsBase.length === 0) {
    return { estadoProp: 'original', recursos: [] };
  }

  if (!esgotados) {
    return { estadoProp: 'original', recursos: recsBase };
  }

  // Assim que a madeira se esgota, a árvore 3D cai dando lugar a uma planície ou a um arbusto
  if (PROPS_ARVORE_MADEIRA.has(def.prop) && propArvoreFoiDerrubada(esgotados, x, y)) {
    if (resultadoCorteArvore(x, y, seedNum) === 'planicie') {
      return { estadoProp: 'nenhum', recursos: [] };
    }
    const recsArbusto: IdRecurso[] = [];
    if (!tileEstaEsgotado(esgotados, x, y, 'graveto')) recsArbusto.push('graveto');
    if (!tileEstaEsgotado(esgotados, x, y, 'fibra')) recsArbusto.push('fibra');
    return recsArbusto.length > 0
      ? { estadoProp: 'arbusto', recursos: recsArbusto }
      : { estadoProp: 'nenhum', recursos: [] };
  }

  // Arbusto de frutas perde as bagas e fica como arbusto comum enquanto restar graveto/fibra
  if (def.prop === 'arbusto_frutas' && tileEstaEsgotado(esgotados, x, y, 'fruta')) {
    const recsRestantes = recsBase.filter((r) => r !== 'fruta' && !tileEstaEsgotado(esgotados, x, y, r));
    return recsRestantes.length > 0
      ? { estadoProp: 'arbusto', recursos: recsRestantes }
      : { estadoProp: 'nenhum', recursos: [] };
  }

  // Troncos sólidos somem assim que a madeira se esgota
  if (
    def.prop === 'tronco' &&
    def.id !== 'tronco_podre' &&
    def.id !== 'raizes_expostas' &&
    tileEstaEsgotado(esgotados, x, y, 'madeira')
  ) {
    return { estadoProp: 'nenhum', recursos: [] };
  }

  // Cristais roxos somem assim que o cristal arcano é extraído
  if (def.prop === 'cristal' && tileEstaEsgotado(esgotados, x, y, 'cristal_arcano')) {
    return { estadoProp: 'nenhum', recursos: [] };
  }

  const recsRestantes = recsBase.filter((r) => !tileEstaEsgotado(esgotados, x, y, r));
  return recsRestantes.length > 0
    ? { estadoProp: 'original', recursos: recsRestantes }
    : { estadoProp: 'nenhum', recursos: [] };
}

export function chaveEsgotamentoFauna(faunaId: string, recurso: IdRecurso): string {
  return `fauna:${faunaId}:${recurso}`;
}

export function faunaRecursoEsgotado(
  esgotados: EstadoSobrevivencia['esgotados'],
  faunaId: string,
  recurso: IdRecurso,
  _horaTotal = 0,
): boolean {
  const reg = esgotados[chaveEsgotamentoFauna(faunaId, recurso)];
  return Boolean(reg && reg.restante <= 0);
}

export function faunaEstaAtiva(
  esgotados: EstadoSobrevivencia['esgotados'],
  animal: EntidadeFauna,
  horaTotal: number,
): boolean {
  const info = INFO_FAUNA[animal.tipo];
  if (!info) return false;
  return info.recursos.some((r) => !faunaRecursoEsgotado(esgotados, animal.id, r, horaTotal));
}

/** Lista todos os recursos distintos disponíveis no tile atual, adjacentes e fauna viva próxima. */
export function listarColetasNoEntorno(
  mapa: ResultadoGeracaoWorker,
  pos: CoordTile,
  ferramentas: IdFerramenta[],
  esgotados: EstadoSobrevivencia['esgotados'],
  horaTotal: number,
  fauna: EntidadeFauna[] = [],
): OpcaoColeta[] {
  const tam = mapa.tamanho;
  const seedNum = hashSeed(mapa.parametros.seed);
  const encontradas = new Map<IdRecurso, OpcaoColeta>();
  const temArco = ferramentas.includes('arco_simples') || ferramentas.includes('arco_melhorado');

  // 1. Animais silvestres e cardumes 3D ativos próximos (única fonte de peixe e caça)
  const faunaProxima = fauna
    .filter((animal) => {
      if (!faunaEstaAtiva(esgotados, animal, horaTotal)) return false;
      const dist = Math.max(Math.abs(animal.x - pos.x), Math.abs(animal.y - pos.y));
      const alcance = !animal.ehAgua && temArco ? 2 : RAIO_INTERACAO;
      return dist <= alcance;
    })
    .sort(
      (a, b) =>
        Math.hypot(a.x - pos.x, a.y - pos.y) - Math.hypot(b.x - pos.x, b.y - pos.y),
    );

  for (const animal of faunaProxima) {
    const info = INFO_FAUNA[animal.tipo];
    for (const r of info.recursos) {
      if (encontradas.has(r)) continue;
      if (faunaRecursoEsgotado(esgotados, animal.id, r, horaTotal)) continue;
      const calc = calcularColetaEfetiva(r, ferramentas, true);
      encontradas.set(r, {
        recurso: r,
        origem: { x: animal.x, y: animal.y },
        nomeTile: animal.nome,
        bloqueado: calc.bloqueado,
        ferramentaFaltando: calc.ferramentaFaltando,
        custoEnergia: calc.custoEnergia,
        tempoMinutos: calc.tempoMinutos,
        ferramentaUsada: calc.ferramentaUsada,
        multiplicadorVelocidade: calc.multiplicadorVelocidade,
        ehFaunaViva: true,
        faunaId: animal.id,
      });
    }
  }

  // 2. Recursos do tile atual e dos 8 adjacentes (somente onde o elemento 3D existe)
  for (const [dx, dy] of ORDEM_ENTORNO) {
    const x = pos.x + dx;
    const y = pos.y + dy;
    if (x < 0 || y < 0 || x >= tam || y >= tam) continue;
    const i = y * tam + x;
    const def = LISTA_TILES[mapa.tile[i]];
    const ehAgua = mapa.tipoAgua[i] !== AGUA_NENHUMA;
    const { estadoProp, recursos: recs } = avaliarPropERecursosTile(
      def,
      x,
      y,
      ehAgua,
      mapa.bioma[i],
      tam,
      seedNum,
      esgotados,
      mapa.parametros.espacamentoFloresta,
    );
    if (estadoProp === 'nenhum' || recs.length === 0) continue;

    const nomeOrigem =
      estadoProp === 'arbusto' && def.prop !== 'arbusto' ? 'Arbusto' : def.nome;

    for (const r of recs) {
      if (encontradas.has(r)) continue;
      const calc = calcularColetaEfetiva(r, ferramentas, false);
      encontradas.set(r, {
        recurso: r,
        origem: { x, y },
        nomeTile: nomeOrigem,
        bloqueado: calc.bloqueado,
        ferramentaFaltando: calc.ferramentaFaltando,
        custoEnergia: calc.custoEnergia,
        tempoMinutos: calc.tempoMinutos,
        ferramentaUsada: calc.ferramentaUsada,
        multiplicadorVelocidade: calc.multiplicadorVelocidade,
      });
    }
  }

  // Desbloqueados primeiro (fauna viva e mais específicos no topo); bloqueados do menor nível ao maior
  return Array.from(encontradas.values()).sort((a, b) => {
    if (a.bloqueado !== b.bloqueado) return a.bloqueado ? 1 : -1;
    if (!a.bloqueado && Boolean(a.ehFaunaViva) !== Boolean(b.ehFaunaViva)) {
      return a.ehFaunaViva ? -1 : 1;
    }
    const pa = PRIORIDADE_RECURSO[a.recurso];
    const pb = PRIORIDADE_RECURSO[b.recurso];
    return a.bloqueado ? pa - pb : pb - pa;
  });
}

export function buscarPoisInteragiveis(estado: EstadoSobrevivencia): PontoInteresse[] {
  return estado.pois.filter(
    (p) =>
      !p.coletado &&
      Math.max(Math.abs(p.x - estado.jogador.x), Math.abs(p.y - estado.jogador.y)) <= RAIO_INTERACAO,
  );
}

export function buscarEstruturasProximas(
  estado: EstadoSobrevivencia,
  raio = RAIO_INTERACAO,
): EstruturaConstruida[] {
  return estado.estruturas.filter(
    (e) => Math.max(Math.abs(e.x - estado.jogador.x), Math.abs(e.y - estado.jogador.y)) <= raio,
  );
}

export function revelarPoisProximos(estado: EstadoSobrevivencia): {
  estado: EstadoSobrevivencia;
  novos: PontoInteresse[];
  novosMarcos: string[];
} {
  const novos: PontoInteresse[] = [];
  const novosMarcos: string[] = [];
  let alterou = false;
  const pois = estado.pois.map((p) => {
    if (p.descoberto) return p;
    const d = Math.hypot(p.x - estado.jogador.x, p.y - estado.jogador.y);
    if (d <= RAIO_DESCOBERTA_POI) {
      alterou = true;
      const rev = { ...p, descoberto: true };
      novos.push(rev);
      return rev;
    }
    return p;
  });

  let missao = estado.missao;
  if (missao) {
    const distAviao = Math.hypot(missao.aviao.x - estado.jogador.x, missao.aviao.y - estado.jogador.y);
    const distTorre = Math.hypot(missao.torre.x - estado.jogador.x, missao.torre.y - estado.jogador.y);
    if (!missao.aviaoDescoberto && distAviao <= RAIO_DESCOBERTA_POI + 6) {
      missao = { ...missao, aviaoDescoberto: true };
      novosMarcos.push('Você avistou os destroços de um avião acidentado!');
    }
    if (!missao.torreDescoberta && distTorre <= RAIO_DESCOBERTA_POI + 10) {
      missao = { ...missao, torreDescoberta: true };
      novosMarcos.push('Você avistou a luz intermitente da torre de sinalização no pico!');
    }
  }

  let tribosAlteradas = false;
  const tribos = (estado.tribos ?? []).map((t) => {
    if (t.descoberta) return t;
    const d = Math.hypot(t.centro.x - estado.jogador.x, t.centro.y - estado.jogador.y);
    if (d <= RAIO_DESCOBERTA_POI + 4) {
      tribosAlteradas = true;
      novosMarcos.push(`Você avistou a aldeia da ${t.nome}! Cuidado com os guerreiros canibais.`);
      return { ...t, descoberta: true };
    }
    return t;
  });

  const mudou = alterou || missao !== estado.missao || tribosAlteradas;
  return {
    estado: mudou ? { ...estado, pois, missao, tribos } : estado,
    novos,
    novosMarcos,
  };
}

/** Valida se o jogador pode construir `tipo` no tile `(x, y)`. */
export function podeColocarEstrutura(
  mapa: ResultadoGeracaoWorker,
  estado: EstadoSobrevivencia,
  tipo: IdEstrutura,
  x: number,
  y: number,
): { valido: boolean; motivo?: string } {
  const tam = mapa.tamanho;
  if (x < 0 || y < 0 || x >= tam || y >= tam) return { valido: false, motivo: 'Fora do mapa.' };
  const dist = Math.max(Math.abs(x - estado.jogador.x), Math.abs(y - estado.jogador.y));
  if (dist > 2) return { valido: false, motivo: 'Aproxime-se mais (até 2 tiles).' };
  if (dist === 0 && tipo !== 'escada') return { valido: false, motivo: 'Escolha um tile ao lado.' };

  if (buscarEstruturaEm(estado.estruturas, x, y)) {
    return { valido: false, motivo: 'Já existe uma estrutura aqui.' };
  }
  if (estado.pois.some((p) => !p.coletado && p.x === x && p.y === y)) {
    return { valido: false, motivo: 'Há um ponto de interesse neste tile.' };
  }
  if (
    ehTileEstruturaTribal(estado, x, y) ||
    (estado.missao &&
      ((estado.missao.aviao.x === x && estado.missao.aviao.y === y) ||
        (estado.missao.torre.x === x && estado.missao.torre.y === y)))
  ) {
    return { valido: false, motivo: 'Espaço ocupado pela estrutura da ilha.' };
  }

  const i = y * tam + x;
  const defTile = LISTA_TILES[mapa.tile[i]];
  const ehAgua = mapa.tipoAgua[i] !== AGUA_NENHUMA;
  const estDef = ESTRUTURAS[tipo];

  if (estDef.terreno === 'agua') {
    if (
      !ehAgua ||
      defTile.id === 'rio_congelado' ||
      defTile.id === 'cachoeira_topo' ||
      defTile.id === 'cachoeira_base'
    ) {
      return { valido: false, motivo: 'Precisa ser em água navegável (mar, rio ou lagoa).' };
    }
    return { valido: true };
  }

  if (estDef.terreno === 'agua_rasa') {
    if (!ehAgua || defTile.id === 'mar_profundo' || defTile.id === 'rio_congelado') {
      return { valido: false, motivo: 'Precisa ser em água rasa, rio ou lagoa.' };
    }
    return { valido: true };
  }

  if (ehAgua) return { valido: false, motivo: 'Precisa ser em terra firme.' };

  if (estDef.terreno === 'encosta') {
    const diff = Math.abs(degrauTile(mapa, x, y) - degrauTile(mapa, estado.jogador.x, estado.jogador.y));
    if (diff > 12) return { valido: false, motivo: 'Desnível alto demais (máx. 12 lajes / 3 blocos).' };
    return { valido: true };
  }

  if (!defTile.andavel) {
    return { valido: false, motivo: 'Terreno obstruído; escolha um espaço livre.' };
  }

  if (estDef.terreno === 'vegetacao') {
    const bioma = mapa.bioma[i];
    if (bioma === 3 && mapa.vegetacao[i] < 0.15) {
      return { valido: false, motivo: 'Precisa de solo com vegetação ou rastros.' };
    }
  }

  return { valido: true };
}

/** Calcula o desconto de fome de uma hora baseado na energia atual: floor((100 - energia) / 5). */
export function calcularDescontoFomeHora(energiaAtual: number, multFome = 1): number {
  const energia = clamp(energiaAtual, 0, 100);
  const descontoBase = Math.floor((100 - energia) / 5 + 1e-9);
  if (multFome === 1) return descontoBase;
  return Math.floor(descontoBase * multFome + 1e-9);
}

export interface OpcoesHora {
  dormindo?: boolean;
  multFome?: number;
  recuperaEnergia?: number;
  reduzFerimento?: number;
}

/** Aplica exatamente 1 hora cheia de simulação de sobrevivência. */
export function aplicarHoraJogo(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  opcoes: OpcoesHora = {},
): { estado: EstadoSobrevivencia; mensagens: string[] } {
  if (estado.morto) return { estado, mensagens: [] };

  const mensagens: string[] = [];
  const fomeAntes = estado.fome;
  const multFome = opcoes.multFome ?? 1;
  const descontoFome = calcularDescontoFomeHora(estado.energia, multFome);
  const novaFome = Math.max(0, fomeAntes - descontoFome);

  let novaEnergia = estado.energia;
  if (opcoes.dormindo && opcoes.recuperaEnergia) {
    novaEnergia = arredondarEnergia(novaEnergia + opcoes.recuperaEnergia);
  }

  let novoFerimento = estado.ferimento;
  let novasRegioes: FerimentosRegioes = { ...estado.ferimentosRegioes };
  if (opcoes.dormindo && opcoes.reduzFerimento && novaFome > 10) {
    const curado = aplicarCuraFerimento(novoFerimento, novasRegioes, opcoes.reduzFerimento);
    novoFerimento = curado.ferimento;
    novasRegioes = curado.ferimentosRegioes;
  }

  // Fome zero: 10 de dano por hora (~10 horas sem comer até atingir 100) + avisos prévios
  let danoFome = 0;
  if (novaFome === 0) {
    danoFome = 10;
    const ferido = aplicarDanoFerimento(
      novoFerimento,
      novasRegioes,
      danoFome,
      ['tronco'],
      Math.floor(estado.horaTotal) + estado.contadorEventos,
    );
    novoFerimento = ferido.ferimento;
    novasRegioes = ferido.ferimentosRegioes;
    const horasRestantes = Math.max(0, Math.ceil((100 - novoFerimento) / 10));
    if (novoFerimento >= 100) {
      mensagens.push('Fome zerada: você morreu de inanição.');
    } else if (novoFerimento >= 70) {
      mensagens.push(`Perigo mortal: morrendo de fome! Coma agora (restam ~${horasRestantes}h).`);
    } else if (fomeAntes > 0) {
      mensagens.push('Fome zerada! Você sofrerá +10 de ferimento por hora até comer.');
    } else {
      mensagens.push(`Fome zerada: +10 de ferimento. Coma algo (restam ~${horasRestantes}h).`);
    }
  } else if (fomeAntes > LIMIAR_FOME_CRITICA && novaFome <= LIMIAR_FOME_CRITICA) {
    mensagens.push('Aviso: fome crítica! Coma logo antes de começar a perder saúde.');
  } else if (fomeAntes > LIMIAR_AVISO_FOME && novaFome <= LIMIAR_AVISO_FOME) {
    mensagens.push('Aviso: sua fome está baixa. Procure comida em breve.');
  }

  // Frio intenso (<= 40%) ou chuva fria sem fogueira/fornalha/barraca por perto
  const idx = estado.jogador.y * mapa.tamanho + estado.jogador.x;
  const temp = mapa.temperatura[idx] ?? 0.6;
  const aquecido = buscarEstruturasProximas(estado, 4).some(
    (e) => e.tipo === 'fogueira' || e.tipo === 'fornalha' || e.tipo === 'barraca',
  );
  const zonasChuva = calcularZonasChuva(mapa, estado.horaTotal);
  const naChuva = zonaChuvaNoPonto(zonasChuva, estado.jogador.x, estado.jogador.y) !== null;
  const protegidoDaChuva =
    aquecido || (opcoes.dormindo && opcoes.multFome !== undefined && opcoes.multFome <= 0.4);

  if (temp <= TEMP_MAX_NEVE && !aquecido && !(opcoes.dormindo && opcoes.multFome && opcoes.multFome <= 0.4)) {
    const feridoFrio = aplicarDanoFerimento(
      novoFerimento,
      novasRegioes,
      3,
      ['bracos', 'perna'],
      Math.floor(estado.horaTotal) + estado.jogador.x,
    );
    novoFerimento = feridoFrio.ferimento;
    novasRegioes = feridoFrio.ferimentosRegioes;
    if (danoFome === 0) mensagens.push('Frio intenso na neve: +3 de ferimento. Acenda uma fogueira.');
  } else if (naChuva && !protegidoDaChuva && temp <= 0.56) {
    const feridoChuva = aplicarDanoFerimento(
      novoFerimento,
      novasRegioes,
      2,
      ['bracos', 'perna'],
      Math.floor(estado.horaTotal) + estado.jogador.y + 11,
    );
    novoFerimento = feridoChuva.ferimento;
    novasRegioes = feridoChuva.ferimentosRegioes;
    if (danoFome === 0) {
      mensagens.push('Chuva fria sem abrigo: +2% ferimento. Procure uma barraca ou fogueira.');
    }
  } else if (!opcoes.dormindo && novaFome >= 75 && novoFerimento > 0 && !naChuva) {
    const curadoNat = aplicarCuraFerimento(novoFerimento, novasRegioes, 1);
    novoFerimento = curadoNat.ferimento;
    novasRegioes = curadoNat.ferimentosRegioes;
  }

  // Produção passiva das estruturas (gaiola de pesca e armadilha)
  const seedNum = hashSeed(estado.seed);
  const horaInt = Math.floor(estado.horaTotal) + 1;
  const estruturas = estado.estruturas.map((est) => {
    const def = ESTRUTURAS[est.tipo];
    if (!def.intervaloHoras || !def.capacidadeEstoque) return est;
    const totalAtual = est.estoque.reduce((acc, it) => acc + it.quantidade, 0);
    if (totalAtual >= def.capacidadeEstoque) return est;

    const acum = est.horasAcumuladas + 1;
    if (acum < def.intervaloHoras) {
      return { ...est, horasAcumuladas: acum };
    }
    const estoque = est.estoque.map((it) => ({ ...it }));
    const somar = (rec: IdRecurso, qtd: number) => {
      const ex = estoque.find((it) => it.recurso === rec);
      if (ex) ex.quantidade += qtd;
      else estoque.push({ recurso: rec, quantidade: qtd });
    };
    if (est.tipo === 'gaiola_pesca') {
      somar('peixe_cru', 1);
    } else if (est.tipo === 'armadilha') {
      somar('carne_crua', 1);
      if (hash2D(est.x + horaInt, est.y, seedNum ^ 0x51a7) < 0.5 && totalAtual + 1 < def.capacidadeEstoque) {
        somar('couro', 1);
      }
    }
    return { ...est, horasAcumuladas: 0, estoque };
  });

  const morto = novoFerimento >= 100;
  const causaMorte = morto
    ? danoFome > 0
      ? 'Exaustão por fome extrema.'
      : temp <= TEMP_MAX_NEVE && !aquecido
        ? 'Hipotermia na região congelada.'
        : 'Ferimentos graves sem tratamento.'
    : null;

  return {
    estado: {
      ...estado,
      fome: novaFome,
      energia: novaEnergia,
      ferimento: novoFerimento,
      ferimentosRegioes: novasRegioes,
      estruturas,
      morto,
      causaMorte,
      ultimoGastoFomeHora: descontoFome,
    },
    mensagens,
  };
}

const DIRS_PREDADOR: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ROTULO_REGIAO: Record<RegiaoFerimento, string> = {
  cabeca: 'cabeça',
  tronco: 'tronco',
  bracos: 'braços',
  perna: 'perna',
};

/** Calcula as áreas regionais de chuva ativas para o período atual de 12 horas. */
export function calcularZonasChuva(
  mapa: ResultadoGeracaoWorker,
  horaTotal: number,
): ZonaChuva[] {
  const tam = mapa.tamanho;
  const periodo = Math.floor(Math.max(0, horaTotal) / PERIODO_CHUVA_HORAS);
  const seedBase = hashSeed(`${mapa.parametros.seed}::chuva-v1`) ^ (periodo * 0x9e3779b1);
  const numZonas = tam === 128 ? 2 : tam === 512 ? MAX_ZONAS_CHUVA : 3;
  const raioMin = tam === 128 ? 16 : tam === 512 ? 38 : 24;
  const raioMax = tam === 128 ? 23 : tam === 512 ? 56 : 34;

  const candidatos: Array<{ x: number; y: number; nota: number }> = [];
  const passo = tam === 128 ? 5 : tam === 512 ? 12 : 7;
  for (let y = 10; y < tam - 10; y += passo) {
    for (let x = 10; x < tam - 10; x += passo) {
      const i = y * tam + x;
      if (mapa.tipoAgua[i] === AGUA_MAR) continue;
      if ((mapa.temperatura[i] ?? 0.5) <= TEMP_MAX_NEVE + 0.04) continue;
      const umidade = mapa.umidade?.[i] ?? 0.5;
      const r = hash2D(x + periodo * 13, y + periodo * 29, seedBase);
      candidatos.push({
        x,
        y,
        nota: umidade * 0.45 + r * 0.55,
      });
    }
  }

  candidatos.sort((a, b) => b.nota - a.nota);
  const zonas: ZonaChuva[] = [];
  const distMinCentros = tam * 0.25;

  for (const c of candidatos) {
    if (zonas.length >= numZonas) break;
    if (zonas.some((z) => Math.hypot(z.x - c.x, z.y - c.y) < distMinCentros)) continue;
    const rRaio = hash2D(c.x * 3, c.y * 5, seedBase ^ 0x45d9);
    const rInt = hash2D(c.x * 7, c.y * 11, seedBase ^ 0x27d4);
    zonas.push({
      id: `chuva-${periodo}-${zonas.length}`,
      x: c.x,
      y: c.y,
      raio: Math.round(raioMin + rRaio * (raioMax - raioMin)),
      intensidade: 0.72 + rInt * 0.28,
    });
  }

  return zonas;
}

export function horasRestantesPeriodoChuva(horaTotal: number): number {
  const dentro = ((horaTotal % PERIODO_CHUVA_HORAS) + PERIODO_CHUVA_HORAS) % PERIODO_CHUVA_HORAS;
  const rest = PERIODO_CHUVA_HORAS - dentro;
  return rest <= 1e-4 ? PERIODO_CHUVA_HORAS : rest;
}

export function zonaChuvaNoPonto(
  zonas: ZonaChuva[],
  x: number,
  y: number,
): ZonaChuva | null {
  for (const z of zonas) {
    if (Math.hypot(x - z.x, y - z.y) <= z.raio) return z;
  }
  return null;
}

function tileValidoParaPredador(
  mapa: ResultadoGeracaoWorker,
  x: number,
  y: number,
  biomaTerritorio: number,
  podeEntrarAguaPantano: boolean,
  biomasExtras?: number[],
): boolean {
  const tam = mapa.tamanho;
  if (x < 1 || y < 1 || x >= tam - 1 || y >= tam - 1) return false;
  const idx = y * tam + x;
  const b = mapa.bioma[idx];
  const biomaPermitido = b === biomaTerritorio || (biomasExtras !== undefined && biomasExtras.includes(b));
  if (!biomaPermitido) return false;
  const def = LISTA_TILES[mapa.tile[idx]];
  const ta = mapa.tipoAgua[idx];
  if (podeEntrarAguaPantano && (b === 5 || biomaTerritorio === 5)) {
    if (ta === AGUA_MAR) return false;
    return (def.andavel || def.camadaAgua === 'pantano') && def.id !== 'agua_escura_profunda';
  }
  return ta === AGUA_NENHUMA && def.andavel;
}

/**
 * Atualiza patrulha, detecção (raio de 15 tiles), perseguição territorial (máx 2 tiles/hora)
 * e ataques de predadores selvagens (leão, onça, crocodilo, urso).
 */
export function atualizarPredadores(
  estadoInicial: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  deltaHoras: number,
  permitirAtaqueNoContato = false,
): { estado: EstadoSobrevivencia; mensagens: string[]; atacadoPorPredador: boolean } {
  if (estadoInicial.morto || estadoInicial.venceu || deltaHoras <= 0) {
    return { estado: estadoInicial, mensagens: [], atacadoPorPredador: false };
  }

  const mensagens: string[] = [];
  const seedNum = hashSeed(estadoInicial.seed);
  let ferimento = estadoInicial.ferimento;
  let regioes: FerimentosRegioes = { ...estadoInicial.ferimentosRegioes };
  let morto: boolean = estadoInicial.morto;
  let causaMorte = estadoInicial.causaMorte;
  let atacadoPorPredador = false;
  let contador = estadoInicial.contadorEventos;

  const ocupados = new Set<number>();
  const tam = mapa.tamanho;
  for (const f of estadoInicial.fauna) {
    if (faunaEstaAtiva(estadoInicial.esgotados, f, estadoInicial.horaTotal)) {
      ocupados.add(f.y * tam + f.x);
    }
  }
  for (const c of estadoInicial.canibais ?? []) {
    if (!c.derrotado && c.vida > 0) {
      ocupados.add(c.y * tam + c.x);
    }
  }

  const novaFauna = estadoInicial.fauna.map((animal, idxAnimal) => {
    if (!ehPredador(animal.tipo)) return animal;
    if (!faunaEstaAtiva(estadoInicial.esgotados, animal, estadoInicial.horaTotal)) {
      return { ...animal, emPerseguicao: false };
    }

    const defPred = INFO_PREDADORES[animal.tipo];
    const biomaTerr = animal.biomaTerritorio ?? defPred.biomaPrincipal;
    const vel = Math.min(MAX_TILES_POR_HORA_PREDADOR, defPred.velTilesHora);
    const prevPerseguicao = Boolean(animal.emPerseguicao);

    const distAntes = Math.hypot(estadoInicial.jogador.x - animal.x, estadoInicial.jogador.y - animal.y);
    const detectou = distAntes <= RAIO_DETECCAO_PREDADOR;
    const emPerseguicao = detectou;

    if (detectou && !prevPerseguicao) {
      mensagens.push(`Alerta: um ${defPred.nome.toLowerCase()} avistou você (${Math.round(distAntes)} tiles) e começou a persegui-lo!`);
    }

    let acum = (animal.acumuladorPasso ?? 0) + deltaHoras * vel;
    let curX = animal.x;
    let curY = animal.y;
    let rotacao = animal.rotacao;
    let atacouNesteCiclo = false;

    const tentarAtacar = () => {
      if (morto || atacouNesteCiclo) return;
      const distCheb = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
      if (distCheb > 1) return;

      const r = hash2D(curX + contador * 3, curY + Math.floor(estadoInicial.horaTotal * 10), seedNum ^ (idxAnimal + 19));
      const dano = defPred.danoMin + Math.floor(r * (defPred.danoMax - defPred.danoMin + 1));
      const ferido = aplicarDanoFerimento(
        ferimento,
        regioes,
        dano,
        defPred.regioesAlvo,
        contador + idxAnimal + Math.floor(r * 17),
      );
      ferimento = ferido.ferimento;
      regioes = ferido.ferimentosRegioes;
      contador++;
      atacadoPorPredador = true;
      atacouNesteCiclo = true;
      rotacao = Math.atan2(estadoInicial.jogador.x - curX, estadoInicial.jogador.y - curY);

      if (ferimento >= 100) {
        morto = true;
        causaMorte = `Atacado por um ${defPred.nome.toLowerCase()} selvagem.`;
        mensagens.push(`Você sucumbiu aos ferimentos causados por um ${defPred.nome.toLowerCase()}!`);
      } else {
        mensagens.push(
          `${defPred.nome} atacou você (${ROTULO_REGIAO[ferido.regiaoPrincipal]}): +${dano}% ferimento!`,
        );
      }
    };

    const passosMax = Math.min(2, Math.floor(acum + 1e-6));
    if (passosMax > 0) {
      acum -= passosMax;
      for (let p = 0; p < passosMax && !morto; p++) {
        const distCheb = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
        if (distCheb <= 1) {
          tentarAtacar();
          break;
        }

        // Escolhe melhor próximo tile dentro do bioma (ou fallback ao perseguir)
        let melhorX = curX;
        let melhorY = curY;
        let melhorScore = Infinity;

        if (emPerseguicao) {
          const degAtual = degrauTile(mapa, curX, curY);
          const distAtual = Math.hypot(estadoInicial.jogador.x - curX, estadoInicial.jogador.y - curY);
          for (const [dx, dy] of DIRS_PREDADOR) {
            const nx = curX + dx;
            const ny = curY + dy;
            if (nx === estadoInicial.jogador.x && ny === estadoInicial.jogador.y) continue;
            if (
              !tileValidoParaPredador(
                mapa,
                nx,
                ny,
                biomaTerr,
                defPred.podeEntrarAguaPantano,
                defPred.biomasFallback,
              )
            ) {
              continue;
            }
            if (ocupados.has(ny * tam + nx)) continue;
            if (Math.abs(degrauTile(mapa, nx, ny) - degAtual) > LIMITE_RAMPA) continue;
            const dAlvo = Math.hypot(estadoInicial.jogador.x - nx, estadoInicial.jogador.y - ny);
            if (dAlvo < distAtual + 0.45 && dAlvo < melhorScore) {
              melhorScore = dAlvo;
              melhorX = nx;
              melhorY = ny;
            }
          }
        } else {
          // Patrulha aleatória determinística dentro do bioma
          const seedPasso = hash2D(curX + p * 7, curY + Math.floor(estadoInicial.horaTotal * 10), seedNum ^ (idxAnimal * 31));
          const startDir = Math.floor(seedPasso * DIRS_PREDADOR.length);
          const degAtual = degrauTile(mapa, curX, curY);
          for (let k = 0; k < DIRS_PREDADOR.length; k++) {
            const [dx, dy] = DIRS_PREDADOR[(startDir + k) % DIRS_PREDADOR.length];
            const nx = curX + dx;
            const ny = curY + dy;
            if (nx === estadoInicial.jogador.x && ny === estadoInicial.jogador.y) continue;
            if (!tileValidoParaPredador(mapa, nx, ny, biomaTerr, defPred.podeEntrarAguaPantano)) continue;
            if (ocupados.has(ny * tam + nx)) continue;
            if (Math.abs(degrauTile(mapa, nx, ny) - degAtual) > 2) continue;
            melhorX = nx;
            melhorY = ny;
            break;
          }
        }

        if (melhorX !== curX || melhorY !== curY) {
          ocupados.delete(curY * tam + curX);
          ocupados.add(melhorY * tam + melhorX);
          rotacao = Math.atan2(melhorX - curX, melhorY - curY);
          curX = melhorX;
          curY = melhorY;

          const distChebApos = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
          if (distChebApos <= 1 && emPerseguicao) {
            tentarAtacar();
          }
        } else if (emPerseguicao) {
          // Mesmo bloqueado na borda do bioma, encara o jogador
          rotacao = Math.atan2(estadoInicial.jogador.x - curX, estadoInicial.jogador.y - curY);
          break;
        }
      }
    } else if (permitirAtaqueNoContato) {
      const distCheb = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
      if (distCheb <= 1 && acum >= 0.45) {
        tentarAtacar();
        acum = 0;
      }
    }

    return {
      ...animal,
      x: curX,
      y: curY,
      rotacao,
      emPerseguicao,
      acumuladorPasso: acum,
    };
  });

  return {
    estado: {
      ...estadoInicial,
      fauna: novaFauna,
      ferimento,
      ferimentosRegioes: regioes,
      morto,
      causaMorte,
      contadorEventos: contador,
    },
    mensagens,
    atacadoPorPredador,
  };
}

function tileValidoParaCanibal(
  mapa: ResultadoGeracaoWorker,
  x: number,
  y: number,
): boolean {
  const tam = mapa.tamanho;
  if (x < 1 || y < 1 || x >= tam - 1 || y >= tam - 1) return false;
  const idx = y * tam + x;
  if (mapa.tipoAgua[idx] !== AGUA_NENHUMA) return false;
  return LISTA_TILES[mapa.tile[idx]].andavel;
}

/**
 * Atualiza patrulha, detecção (raio de 15 tiles), perseguição e ataques de guerreiros canibais das tribos.
 */
export function atualizarCanibais(
  estadoInicial: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  deltaHoras: number,
  permitirAtaqueNoContato = false,
): { estado: EstadoSobrevivencia; mensagens: string[]; atacadoPorCanibal: boolean } {
  const lista = estadoInicial.canibais ?? [];
  if (estadoInicial.morto || estadoInicial.venceu || deltaHoras <= 0 || lista.length === 0) {
    return { estado: estadoInicial, mensagens: [], atacadoPorCanibal: false };
  }

  const mensagens: string[] = [];
  const seedNum = hashSeed(estadoInicial.seed);
  let ferimento = estadoInicial.ferimento;
  let regioes: FerimentosRegioes = { ...estadoInicial.ferimentosRegioes };
  let morto: boolean = estadoInicial.morto;
  let causaMorte = estadoInicial.causaMorte;
  let atacadoPorCanibal = false;
  let contador = estadoInicial.contadorEventos;

  const tam = mapa.tamanho;
  const ocupados = new Set<number>();
  for (const f of estadoInicial.fauna) {
    if (faunaEstaAtiva(estadoInicial.esgotados, f, estadoInicial.horaTotal)) {
      ocupados.add(f.y * tam + f.x);
    }
  }
  for (const c of lista) {
    if (!c.derrotado && c.vida > 0) {
      ocupados.add(c.y * tam + c.x);
    }
  }
  for (const t of estadoInicial.tribos ?? []) {
    ocupados.add(t.fogueira.y * tam + t.fogueira.x);
    for (const cab of t.cabanas) ocupados.add(cab.y * tam + cab.x);
    for (const tot of t.totens) ocupados.add(tot.y * tam + tot.x);
  }

  const novosCanibais = lista.map((guerreiro, idxG) => {
    if (guerreiro.derrotado || guerreiro.vida <= 0) {
      return { ...guerreiro, emPerseguicao: false };
    }

    const distJog = Math.hypot(estadoInicial.jogador.x - guerreiro.x, estadoInicial.jogador.y - guerreiro.y);
    const distCasa = Math.hypot(guerreiro.x - guerreiro.casa.x, guerreiro.y - guerreiro.casa.y);
    const prevPerseguicao = Boolean(guerreiro.emPerseguicao);
    const dentroTerritorio = distCasa <= 22;
    const detectou = distJog <= RAIO_DETECCAO_CANIBAL && dentroTerritorio;
    const emPerseguicao = detectou;

    if (detectou && !prevPerseguicao) {
      mensagens.push(`Perigo: um guerreiro canibal avistou você (${Math.round(distJog)} tiles) e está perseguindo!`);
    }

    let acum = (guerreiro.acumuladorPasso ?? 0) + deltaHoras * 2;
    let curX = guerreiro.x;
    let curY = guerreiro.y;
    let rotacao = guerreiro.rotacao;
    let atacouNesteCiclo = false;

    const tentarAtacar = () => {
      if (morto || atacouNesteCiclo) return;
      const distCheb = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
      if (distCheb > 1) return;

      const r = hash2D(curX + contador * 5, curY + Math.floor(estadoInicial.horaTotal * 10), seedNum ^ (idxG + 97));
      const dano = 14 + Math.floor(r * 9); // 14..22
      const ferido = aplicarDanoFerimento(
        ferimento,
        regioes,
        dano,
        ['bracos', 'tronco', 'cabeca', 'perna'],
        contador + idxG * 3 + Math.floor(r * 19),
      );
      ferimento = ferido.ferimento;
      regioes = ferido.ferimentosRegioes;
      contador++;
      atacadoPorCanibal = true;
      atacouNesteCiclo = true;
      rotacao = Math.atan2(estadoInicial.jogador.x - curX, estadoInicial.jogador.y - curY);

      if (ferimento >= 100) {
        morto = true;
        causaMorte = 'Abatido por guerreiros canibais da ilha.';
        mensagens.push('Você sucumbiu ao ataque de um guerreiro canibal!');
      } else {
        mensagens.push(
          `Guerreiro canibal acertou você (${ROTULO_REGIAO[ferido.regiaoPrincipal]}): +${dano}% ferimento!`,
        );
      }
    };

    const passosMax = Math.min(2, Math.floor(acum + 1e-6));
    if (passosMax > 0) {
      acum -= passosMax;
      for (let p = 0; p < passosMax && !morto; p++) {
        const distCheb = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
        if (distCheb <= 1) {
          tentarAtacar();
          break;
        }

        let melhorX = curX;
        let melhorY = curY;
        let melhorScore = Infinity;
        const degAtual = degrauTile(mapa, curX, curY);

        if (emPerseguicao) {
          const distAtual = Math.hypot(estadoInicial.jogador.x - curX, estadoInicial.jogador.y - curY);
          for (const [dx, dy] of DIRS_PREDADOR) {
            const nx = curX + dx;
            const ny = curY + dy;
            if (nx === estadoInicial.jogador.x && ny === estadoInicial.jogador.y) continue;
            if (!tileValidoParaCanibal(mapa, nx, ny)) continue;
            if (ocupados.has(ny * tam + nx)) continue;
            if (Math.abs(degrauTile(mapa, nx, ny) - degAtual) > LIMITE_RAMPA) continue;
            if (Math.hypot(nx - guerreiro.casa.x, ny - guerreiro.casa.y) > 23) continue;
            const dAlvo = Math.hypot(estadoInicial.jogador.x - nx, estadoInicial.jogador.y - ny);
            if (dAlvo < distAtual + 0.45 && dAlvo < melhorScore) {
              melhorScore = dAlvo;
              melhorX = nx;
              melhorY = ny;
            }
          }
        } else {
          // Patrulha em volta da aldeia
          const seedPasso = hash2D(curX + p * 11, curY + Math.floor(estadoInicial.horaTotal * 10), seedNum ^ (idxG * 43));
          const startDir = Math.floor(seedPasso * DIRS_PREDADOR.length);
          for (let k = 0; k < DIRS_PREDADOR.length; k++) {
            const [dx, dy] = DIRS_PREDADOR[(startDir + k) % DIRS_PREDADOR.length];
            const nx = curX + dx;
            const ny = curY + dy;
            if (nx === estadoInicial.jogador.x && ny === estadoInicial.jogador.y) continue;
            if (!tileValidoParaCanibal(mapa, nx, ny)) continue;
            if (ocupados.has(ny * tam + nx)) continue;
            if (Math.abs(degrauTile(mapa, nx, ny) - degAtual) > 2) continue;
            const dC = Math.hypot(nx - guerreiro.casa.x, ny - guerreiro.casa.y);
            if (dC > 7.5 && dC > distCasa) continue;
            melhorX = nx;
            melhorY = ny;
            break;
          }
        }

        if (melhorX !== curX || melhorY !== curY) {
          ocupados.delete(curY * tam + curX);
          ocupados.add(melhorY * tam + melhorX);
          rotacao = Math.atan2(melhorX - curX, melhorY - curY);
          curX = melhorX;
          curY = melhorY;
          const distChebApos = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
          if (distChebApos <= 1 && emPerseguicao) {
            tentarAtacar();
          }
        } else if (emPerseguicao) {
          rotacao = Math.atan2(estadoInicial.jogador.x - curX, estadoInicial.jogador.y - curY);
          break;
        }
      }
    } else if (permitirAtaqueNoContato) {
      const distCheb = Math.max(Math.abs(curX - estadoInicial.jogador.x), Math.abs(curY - estadoInicial.jogador.y));
      if (distCheb <= 1 && acum >= 0.45) {
        tentarAtacar();
        acum = 0;
      }
    }

    return {
      ...guerreiro,
      x: curX,
      y: curY,
      rotacao,
      emPerseguicao,
      acumuladorPasso: acum,
    };
  });

  return {
    estado: {
      ...estadoInicial,
      canibais: novosCanibais,
      ferimento,
      ferimentosRegioes: regioes,
      morto,
      causaMorte,
      contadorEventos: contador,
    },
    mensagens,
    atacadoPorCanibal,
  };
}

function danoArmaJogador(ferramentas: IdFerramenta[]): { dano: number; armaNome: string; distancia: boolean } {
  const set = new Set(ferramentas);
  if (set.has('arco_melhorado')) return { dano: 50, armaNome: 'Arco melhorado', distancia: true };
  if (set.has('lanca_silex')) return { dano: 46, armaNome: 'Lança de sílex', distancia: false };
  if (set.has('arco_simples')) return { dano: 38, armaNome: 'Arco simples', distancia: true };
  if (set.has('lanca_pedra')) return { dano: 34, armaNome: 'Lança de pedra', distancia: false };
  if (set.has('facao')) return { dano: 30, armaNome: 'Facão', distancia: false };
  if (set.has('lanca_madeira')) return { dano: 26, armaNome: 'Lança de madeira', distancia: false };
  if (set.has('machado_silex')) return { dano: 28, armaNome: 'Machado de sílex', distancia: false };
  if (set.has('machado_pedra')) return { dano: 22, armaNome: 'Machado de pedra', distancia: false };
  return { dano: 14, armaNome: 'Combate corpo a corpo', distancia: false };
}

export function buscarCanibalAlvo(estado: EstadoSobrevivencia): CanibalTribal | null {
  const { distancia } = danoArmaJogador(estado.ferramentas);
  const alcance = distancia ? 2 : 1;
  let melhor: CanibalTribal | null = null;
  let melhorDist = Infinity;
  for (const c of estado.canibais ?? []) {
    if (c.derrotado || c.vida <= 0) continue;
    const dCheb = Math.max(Math.abs(c.x - estado.jogador.x), Math.abs(c.y - estado.jogador.y));
    if (dCheb > alcance) continue;
    const dEucl = Math.hypot(c.x - estado.jogador.x, c.y - estado.jogador.y);
    if (dEucl < melhorDist) {
      melhorDist = dEucl;
      melhor = c;
    }
  }
  return melhor;
}

export function buscarTriboParaSaquear(estado: EstadoSobrevivencia): TriboIndigena | null {
  for (const t of estado.tribos ?? []) {
    if (t.suprimentosColetados) continue;
    const dCheb = Math.max(Math.abs(t.fogueira.x - estado.jogador.x), Math.abs(t.fogueira.y - estado.jogador.y));
    if (dCheb <= 2) return t;
  }
  return null;
}

export function enfrentarCanibal(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  canibalId: string,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const alvo = (estado.canibais ?? []).find((c) => c.id === canibalId && !c.derrotado && c.vida > 0);
  if (!alvo) {
    return { estado, ok: false, mensagem: 'Nenhum guerreiro canibal ativo neste ponto.' };
  }
  const arma = danoArmaJogador(estado.ferramentas);
  const alcance = arma.distancia ? 2 : 1;
  const distCheb = Math.max(Math.abs(alvo.x - estado.jogador.x), Math.abs(alvo.y - estado.jogador.y));
  if (distCheb > alcance) {
    return {
      estado,
      ok: false,
      mensagem: arma.distancia
        ? 'Aproxime-se a até 2 tiles para acertar o guerreiro.'
        : 'Aproxime-se ao lado do guerreiro (ou fabrique um arco) para atacar.',
    };
  }
  const custo = 4;
  if (estado.energia + 1e-6 < custo) {
    return { estado, ok: false, mensagem: 'Energia insuficiente para combater.' };
  }

  const novaVida = Math.max(0, alvo.vida - arma.dano);
  const derrotado = novaVida <= 0;
  let prox: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - custo),
    canibais: (estado.canibais ?? []).map((c) =>
      c.id === canibalId
        ? {
            ...c,
            vida: novaVida,
            derrotado,
            emPerseguicao: !derrotado,
            rotacao: Math.atan2(estado.jogador.x - c.x, estado.jogador.y - c.y),
          }
        : c,
    ),
    contadorEventos: estado.contadorEventos + 1,
  };

  const mensagensExtras: string[] = [];
  if (derrotado) {
    const maxSlots = capacidadeSlots(prox.estruturas);
    const loot: Ingrediente[] = [
      { recurso: 'couro', quantidade: 1 },
      { recurso: 'fibra', quantidade: 2 },
      { recurso: 'erva', quantidade: 1 },
    ];
    let slots = prox.slots;
    let inventario = prox.inventario;
    const ganhos: string[] = [];
    for (const it of loot) {
      const add = adicionarNosSlots(slots, maxSlots, it.recurso, it.quantidade);
      slots = add.slots;
      inventario = add.inventario;
      if (add.adicionado > 0) ganhos.push(`+${add.adicionado} ${RECURSOS[it.recurso].nome}`);
    }
    prox = { ...prox, slots, inventario };
    mensagensExtras.push(
      ganhos.length > 0
        ? `Guerreiro canibal derrotado! Espólio: ${ganhos.join(', ')}.`
        : 'Guerreiro canibal derrotado!',
    );
  } else if (!arma.distancia) {
    const danoContra = 10;
    const ferido = aplicarDanoFerimento(
      prox.ferimento,
      prox.ferimentosRegioes,
      danoContra,
      ['bracos', 'tronco'],
      prox.contadorEventos,
    );
    prox = {
      ...prox,
      ferimento: ferido.ferimento,
      ferimentosRegioes: ferido.ferimentosRegioes,
      morto: ferido.ferimento >= 100,
      causaMorte: ferido.ferimento >= 100 ? 'Abatido em combate contra um guerreiro canibal.' : prox.causaMorte,
    };
    mensagensExtras.push(`O guerreiro contra-atacou (+${danoContra}% ferimento) · vida restante: ${novaVida}%.`);
  }

  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;

  return {
    estado: prox,
    ok: true,
    mensagem: derrotado
      ? `${arma.armaNome}: guerreiro canibal derrotado (−${custo} energia · +1h).`
      : `${arma.armaNome}: −${arma.dano} vida no guerreiro (${novaVida}% restante · +1h).`,
    mensagensAlerta: [...mensagensExtras, ...tempo.mensagens],
  };
}

export function coletarSuprimentosTribo(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  triboId: string,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const tribo = (estado.tribos ?? []).find((t) => t.id === triboId);
  if (!tribo || tribo.suprimentosColetados) {
    return { estado, ok: false, mensagem: 'Os suprimentos desta aldeia já foram recolhidos.' };
  }
  const distCheb = Math.max(Math.abs(tribo.fogueira.x - estado.jogador.x), Math.abs(tribo.fogueira.y - estado.jogador.y));
  if (distCheb > 2) {
    return { estado, ok: false, mensagem: 'Aproxime-se da fogueira central da aldeia.' };
  }
  const guardaPerto = (estado.canibais ?? []).some(
    (c) =>
      c.triboId === tribo.id &&
      !c.derrotado &&
      c.vida > 0 &&
      Math.max(Math.abs(c.x - estado.jogador.x), Math.abs(c.y - estado.jogador.y)) <= 2,
  );
  if (guardaPerto) {
    return {
      estado,
      ok: false,
      mensagem: 'Derrote ou afaste os guerreiros canibais próximos antes de saquear a aldeia!',
    };
  }

  const recompensas: Ingrediente[] = [
    { recurso: 'carne_assada', quantidade: 2 },
    { recurso: 'bandagem', quantidade: 2 },
    { recurso: 'silex', quantidade: 3 },
    { recurso: 'madeira_nobre', quantidade: 2 },
    { recurso: 'reliquia', quantidade: 1 },
  ];
  const maxSlots = capacidadeSlots(estado.estruturas);
  if (!podeCaberLote(estado.slots, maxSlots, recompensas)) {
    return { estado, ok: false, mensagem: 'Libere espaço nos slots da mochila antes de recolher o estoque tribal.' };
  }

  let slots = estado.slots;
  let inv = estado.inventario;
  const ganhos: string[] = [];
  for (const item of recompensas) {
    const res = adicionarNosSlots(slots, maxSlots, item.recurso, item.quantidade);
    slots = res.slots;
    inv = res.inventario;
    if (res.adicionado > 0) ganhos.push(`+${res.adicionado} ${RECURSOS[item.recurso].nome}`);
  }

  let prox: EstadoSobrevivencia = {
    ...estado,
    inventario: inv,
    slots,
    tribos: (estado.tribos ?? []).map((t) =>
      t.id === tribo.id ? { ...t, descoberta: true, suprimentosColetados: true } : t,
    ),
    estatisticas: {
      ...estado.estatisticas,
      poisAbertos: estado.estatisticas.poisAbertos + 1,
    },
    contadorEventos: estado.contadorEventos + 1,
  };
  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;

  return {
    estado: prox,
    ok: true,
    mensagem: `${tribo.nome}: ${ganhos.join(', ')} (+1h)`,
    mensagensAlerta: tempo.mensagens,
  };
}

function escolherZonaResgateHelicoptero(
  mapa: ResultadoGeracaoWorker,
  jogador: CoordTile,
  seed: string,
): CoordTile {
  const tam = mapa.tamanho;
  const rngSeed = hashSeed(`${seed}::zona-resgate`);
  let melhor: CoordTile = { x: jogador.x, y: jogador.y };
  let melhorScore = -Infinity;

  for (let y = 6; y < tam - 6; y += 2) {
    for (let x = 6; x < tam - 6; x += 2) {
      const i = y * tam + x;
      if (mapa.tipoAgua[i] !== AGUA_NENHUMA) continue;
      const def = LISTA_TILES[mapa.tile[i]];
      if (!def.andavel) continue;
      const dJog = Math.hypot(x - jogador.x, y - jogador.y);
      if (dJog < 16 || dJog > 52) continue;

      // Verifica área razoavelmente aberta ao redor
      let livres = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ni = (y + dy) * tam + (x + dx);
          if (mapa.tipoAgua[ni] === AGUA_NENHUMA && LISTA_TILES[mapa.tile[ni]].andavel) livres++;
        }
      }
      if (livres < 15) continue;

      const distIdeal = 28;
      const proxScore = Math.max(0, 30 - Math.abs(dJog - distIdeal));
      const bonusAberto = livres * 1.4 + (def.prop ? 0 : 8);
      const jitter = hash2D(x, y, rngSeed) * 6;
      const score = proxScore + bonusAberto + jitter;
      if (score > melhorScore) {
        melhorScore = score;
        melhor = { x, y };
      }
    }
  }
  return melhor;
}

/** Calcula a posição de patrulha do helicóptero em torno da zona de resgate. */
export function calcularPosicaoPatrulhaHelicoptero(
  centroZona: CoordTile,
  raioZona: number,
  tempoSec: number,
): { x: number; y: number; rotacao: number } {
  const r = Math.max(4, raioZona * 0.62);
  const ang = tempoSec * 0.42;
  const x = centroZona.x + Math.cos(ang) * r;
  const y = centroZona.y + Math.sin(ang) * r;
  const vx = -Math.sin(ang);
  const vy = Math.cos(ang);
  const rotacao = Math.atan2(vx, vy);
  return { x, y, rotacao };
}

export function atualizarMissaoResgate(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
): { estado: EstadoSobrevivencia; mensagens: string[] } {
  if (!estado.missao || estado.morto || estado.venceu) {
    return { estado, mensagens: [] };
  }
  const mensagens: string[] = [];
  let missao = estado.missao;

  if (missao.etapa === 3 && missao.chamadaFeitaHora !== null) {
    const decorrido = estado.horaTotal - missao.chamadaFeitaHora;
    if (decorrido >= DURACAO_RESGATE_HORAS) {
      const centroZona = escolherZonaResgateHelicoptero(mapa, estado.jogador, estado.seed);
      const posIni = calcularPosicaoPatrulhaHelicoptero(centroZona, RAIO_ZONA_RESGATE, 0);
      missao = {
        ...missao,
        etapa: 4,
        helicoptero: {
          ativo: true,
          centroZona,
          raioZona: RAIO_ZONA_RESGATE,
          raioDeteccao: RAIO_DETECCAO_HELICOPTERO,
          posAtual: { x: posIni.x, y: posIni.y },
          rotacao: posIni.rotacao,
          emExtracao: false,
          extracaoConcluida: false,
        },
      };
      mensagens.push(
        '48 horas completas! O helicóptero de resgate chegou e sobrevoa a zona marcada. Vá até lá!',
      );
    }
  }

  return {
    estado: missao !== estado.missao ? { ...estado, missao } : estado,
    mensagens,
  };
}

export function coletarComunicadorAviao(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const m = estado.missao;
  if (!m || m.comunicadorColetado) {
    return { estado, ok: false, mensagem: 'O comunicador já foi recolhido.' };
  }
  const dist = Math.max(Math.abs(estado.jogador.x - m.aviao.x), Math.abs(estado.jogador.y - m.aviao.y));
  if (dist > 2) {
    return { estado, ok: false, mensagem: 'Aproxime-se dos destroços do avião para pegar o comunicador.' };
  }
  let prox: EstadoSobrevivencia = {
    ...estado,
    missao: {
      ...m,
      etapa: 2,
      aviaoDescoberto: true,
      comunicadorColetado: true,
    },
    contadorEventos: estado.contadorEventos + 1,
  };
  const tempo = avancarTempoMinutos(prox, mapa, 30);
  prox = tempo.estado;
  return {
    estado: prox,
    ok: true,
    mensagem:
      'Comunicador recolhido dos destroços! Agora alcance a torre de sinalização no ponto mais alto da ilha.',
    mensagensAlerta: tempo.mensagens,
  };
}

export function acionarChamadaTorre(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const m = estado.missao;
  if (!m || !m.comunicadorColetado) {
    return {
      estado,
      ok: false,
      mensagem: 'Você precisa encontrar o avião acidentado e pegar o comunicador primeiro.',
    };
  }
  if (m.chamadaFeitaHora !== null || m.etapa >= 3) {
    return { estado, ok: false, mensagem: 'A chamada de emergência já foi enviada.' };
  }
  const dist = Math.max(Math.abs(estado.jogador.x - m.torre.x), Math.abs(estado.jogador.y - m.torre.y));
  if (dist > 2) {
    return { estado, ok: false, mensagem: 'Aproxime-se da torre de sinalização para transmitir.' };
  }
  let prox: EstadoSobrevivencia = {
    ...estado,
    missao: {
      ...m,
      etapa: 3,
      torreDescoberta: true,
      chamadaFeitaHora: estado.horaTotal,
    },
    contadorEventos: estado.contadorEventos + 1,
  };
  const tempo = avancarTempoMinutos(prox, mapa, 30);
  prox = tempo.estado;
  return {
    estado: prox,
    ok: true,
    mensagem:
      'Chamada de emergência enviada! Resgate confirmado em 48 horas. Sobreviva até a chegada do helicóptero!',
    mensagensAlerta: tempo.mensagens,
  };
}

export function iniciarExtracaoHelicoptero(
  estado: EstadoSobrevivencia,
  posHelicoptero?: { x: number; y: number; rotacao?: number },
): EstadoSobrevivencia {
  const m = estado.missao;
  if (!m || m.etapa !== 4 || !m.helicoptero.ativo || m.helicoptero.emExtracao) return estado;
  return {
    ...estado,
    missao: {
      ...m,
      etapa: 5,
      helicoptero: {
        ...m.helicoptero,
        posAtual: posHelicoptero ? { x: posHelicoptero.x, y: posHelicoptero.y } : m.helicoptero.posAtual,
        rotacao: posHelicoptero?.rotacao ?? m.helicoptero.rotacao,
        emExtracao: true,
      },
    },
  };
}

export function concluirExtracaoResgate(estado: EstadoSobrevivencia): EstadoSobrevivencia {
  if (estado.morto || estado.venceu) return estado;
  return {
    ...estado,
    venceu: true,
    missao: {
      ...estado.missao,
      etapa: 5,
      helicoptero: {
        ...estado.missao.helicoptero,
        emExtracao: true,
        extracaoConcluida: true,
      },
    },
  };
}

/** Avança o relógio em `minutos`, dispara regras horárias, predadores e contagem da missão de resgate. */
export function avancarTempoMinutos(
  estadoInicial: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  minutos: number,
  opcoesHora?: OpcoesHora,
): { estado: EstadoSobrevivencia; mensagens: string[]; horasPassadas: number; atacadoPorPredador?: boolean } {
  if (estadoInicial.morto || minutos <= 0) {
    return { estado: estadoInicial, mensagens: [], horasPassadas: 0 };
  }
  const arredondarHora = (h: number) => Math.round(h * 60000) / 60000;
  let estado: EstadoSobrevivencia = { ...estadoInicial };
  const mensagens: string[] = [];
  let atacadoPorPredador = false;
  let horasPassadas = 0;

  // Avança em blocos de até 30 minutos (0.5h) para que predadores persigam e ataquem passo a passo
  let restanteMin = minutos;
  while (restanteMin > 1e-6 && !estado.morto) {
    const horaAtualInt = Math.floor(estado.horaTotal + 1e-7);
    const proxViradaHoraMin = Math.max(
      0.001,
      (horaAtualInt + 1 - estado.horaTotal) * 60,
    );
    const blocoMin = Math.min(restanteMin, 30, proxViradaHoraMin);
    const blocoHoras = blocoMin / 60;
    const horaAntes = estado.horaTotal;
    const horaDepois = arredondarHora(horaAntes + blocoHoras);
    const cruzouHora = Math.floor(horaDepois + 1e-7) > Math.floor(horaAntes + 1e-7);

    const novaHoraDiaBruta = estado.horaDia + blocoHoras;
    const diasExtras = Math.floor((novaHoraDiaBruta + 1e-7) / 24);
    let horaDiaAjustada = arredondarHora(((novaHoraDiaBruta % 24) + 24) % 24);
    if (horaDiaAjustada >= 24) horaDiaAjustada -= 24;
    estado = {
      ...estado,
      horaTotal: horaDepois,
      horaDia: horaDiaAjustada,
      dia: estado.dia + diasExtras,
    };

    if (cruzouHora) {
      const resHora = aplicarHoraJogo(estado, mapa, opcoesHora);
      estado = resHora.estado;
      mensagens.push(...resHora.mensagens);
      horasPassadas++;
      if (estado.morto) break;
    }

    if (Math.floor(horaDepois / PERIODO_CHUVA_HORAS) > Math.floor(horaAntes / PERIODO_CHUVA_HORAS)) {
      const novasZonas = calcularZonasChuva(mapa, horaDepois);
      if (zonaChuvaNoPonto(novasZonas, estado.jogador.x, estado.jogador.y)) {
        mensagens.push('Frente de chuva atingiu esta região pelos próximos 12h.');
      } else {
        mensagens.push('As áreas de chuva mudaram de região na ilha (ciclo de 12h).');
      }
    }

    const resPred = atualizarPredadores(
      estado,
      mapa,
      blocoHoras,
      minutos <= MINUTOS_POR_PASSO + 1e-6,
    );
    estado = resPred.estado;
    mensagens.push(...resPred.mensagens);
    if (resPred.atacadoPorPredador) {
      atacadoPorPredador = true;
    }

    const resCanibal = atualizarCanibais(
      estado,
      mapa,
      blocoHoras,
      minutos <= MINUTOS_POR_PASSO + 1e-6,
    );
    estado = resCanibal.estado;
    mensagens.push(...resCanibal.mensagens);
    if (resCanibal.atacadoPorCanibal) {
      atacadoPorPredador = true;
    }

    const resMissao = atualizarMissaoResgate(estado, mapa);
    estado = resMissao.estado;
    mensagens.push(...resMissao.mensagens);

    // Se estiver dormindo e sofrer ataque de predador ou canibal, acorda imediatamente
    if (opcoesHora?.dormindo && (resPred.atacadoPorPredador || resCanibal.atacadoPorCanibal)) {
      break;
    }

    restanteMin -= blocoMin;
  }

  return { estado, mensagens, horasPassadas, atacadoPorPredador };
}

export function coletarRecurso(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  opcao: OpcaoColeta,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const rDef = RECURSOS[opcao.recurso];
  if (opcao.bloqueado && opcao.ferramentaFaltando) {
    return {
      estado,
      ok: false,
      mensagem: `Requer ${FERRAMENTAS[opcao.ferramentaFaltando].nome} para coletar ${rDef.nome.toLowerCase()}.`,
    };
  }
  const calc = calcularColetaEfetiva(opcao.recurso, estado.ferramentas, Boolean(opcao.ehFaunaViva));
  if (calc.bloqueado && calc.ferramentaFaltando) {
    return {
      estado,
      ok: false,
      mensagem: `Requer ${FERRAMENTAS[calc.ferramentaFaltando].nome} para coletar ${rDef.nome.toLowerCase()}.`,
    };
  }
  const custo = calc.custoEnergia;
  if (estado.energia + 1e-6 < custo) {
    return { estado, ok: false, mensagem: 'Energia insuficiente. Descanse para recuperar.' };
  }

  const maxSlots = capacidadeSlots(estado.estruturas);
  if (espacoLivreParaRecurso(estado.slots, maxSlots, opcao.recurso) <= 0) {
    return {
      estado,
      ok: false,
      mensagem: `Mochila cheia (${maxSlots} slots · máx. ${MAX_PILHA_SLOT} por slot).`,
    };
  }

  const animal = opcao.faunaId ? estado.fauna.find((f) => f.id === opcao.faunaId) : undefined;
  const faixaRend =
    (animal ? INFO_FAUNA[animal.tipo]?.rendimento[opcao.recurso] : undefined) ?? rDef.rendimento;
  const [minQ, maxQ] = faixaRend;
  const r = hash2D(
    opcao.origem.x + estado.contadorEventos * 7,
    opcao.origem.y + Math.floor(estado.horaTotal),
    hashSeed(estado.seed),
  );
  const qtd = minQ + Math.floor(r * (maxQ - minQ + 1)) + calc.bonusRendimento;
  const { slots, inventario, adicionado } = adicionarNosSlots(estado.slots, maxSlots, opcao.recurso, qtd);

  const keyEsg = animal
    ? chaveEsgotamentoFauna(animal.id, opcao.recurso)
    : `${opcao.origem.x},${opcao.origem.y}:${opcao.recurso}`;
  const cargasIniciais = animal ? (animal.ehAgua ? 3 : 1) : 3;
  const regAtual = estado.esgotados[keyEsg];
  const cargas = regAtual ? regAtual.restante : cargasIniciais;
  if (cargas <= 0) {
    return {
      estado,
      ok: false,
      mensagem: `${rDef.nome} já se esgotou neste local.`,
    };
  }
  const regeneraEmHora = 999999999;

  let prox: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - custo),
    inventario,
    slots,
    esgotados: {
      ...estado.esgotados,
      [keyEsg]: { restante: Math.max(0, cargas - 1), regeneraEmHora },
    },
    estatisticas: {
      ...estado.estatisticas,
      coletas: estado.estatisticas.coletas + adicionado,
    },
    contadorEventos: estado.contadorEventos + 1,
  };

  // Caçar um predador de perto (sem arco) gera risco real de contra-ataque antes do abate
  const mensagensExtras: string[] = [];
  if (animal && ehPredador(animal.tipo)) {
    const usaArco = calc.ferramentaUsada === 'arco_simples' || calc.ferramentaUsada === 'arco_melhorado';
    if (!usaArco) {
      const defPred = INFO_PREDADORES[animal.tipo];
      const danoContra = Math.max(8, Math.round(defPred.danoMin * 0.65));
      const ferido = aplicarDanoFerimento(
        prox.ferimento,
        prox.ferimentosRegioes,
        danoContra,
        defPred.regioesAlvo,
        prox.contadorEventos,
      );
      prox = {
        ...prox,
        ferimento: ferido.ferimento,
        ferimentosRegioes: ferido.ferimentosRegioes,
        morto: ferido.ferimento >= 100,
        causaMorte:
          ferido.ferimento >= 100 ? `Morto ao enfrentar um ${defPred.nome.toLowerCase()}.` : prox.causaMorte,
      };
      mensagensExtras.push(`${defPred.nome} contra-atacou no combate corpo a corpo (+${danoContra}% ferimento)!`);
    }
  }

  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;
  const extraVel = calc.ferramentaUsada
    ? ` · +1h · ${FERRAMENTAS[calc.ferramentaUsada].nome}`
    : ' · +1h';
  return {
    estado: prox,
    ok: true,
    mensagem: `+${adicionado} ${rDef.nome} (−${formatarNumeroCompacto(custo)} energia${extraVel})`,
    mensagensAlerta: [...mensagensExtras, ...tempo.mensagens],
  };
}

export function abrirPoi(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  poiId: string,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const poi = estado.pois.find((p) => p.id === poiId);
  if (!poi || poi.coletado) return { estado, ok: false, mensagem: 'Este ponto já foi explorado.' };
  const dist = Math.max(Math.abs(poi.x - estado.jogador.x), Math.abs(poi.y - estado.jogador.y));
  if (dist > RAIO_INTERACAO) return { estado, ok: false, mensagem: 'Aproxime-se mais para abrir.' };

  if (poi.ferramentaNecessaria && !estado.ferramentas.includes(poi.ferramentaNecessaria)) {
    return {
      estado,
      ok: false,
      mensagem: `Requer ${FERRAMENTAS[poi.ferramentaNecessaria].nome} para extrair.`,
    };
  }

  const maxSlots = capacidadeSlots(estado.estruturas);
  if (!podeCaberLote(estado.slots, maxSlots, poi.recompensas)) {
    return { estado, ok: false, mensagem: 'Libere espaço nos slots da mochila antes de abrir.' };
  }

  let slots = estado.slots;
  let inv = estado.inventario;
  const ganhos: string[] = [];
  for (const item of poi.recompensas) {
    const res = adicionarNosSlots(slots, maxSlots, item.recurso, item.quantidade);
    slots = res.slots;
    inv = res.inventario;
    if (res.adicionado > 0) ganhos.push(`+${res.adicionado} ${RECURSOS[item.recurso].nome}`);
  }

  let prox: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - CUSTO_ENERGIA_ABRIR_POI),
    inventario: inv,
    slots,
    pois: estado.pois.map((p) => (p.id === poiId ? { ...p, coletado: true, descoberto: true } : p)),
    estatisticas: {
      ...estado.estatisticas,
      poisAbertos: estado.estatisticas.poisAbertos + 1,
    },
    contadorEventos: estado.contadorEventos + 1,
  };
  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;
  return {
    estado: prox,
    ok: true,
    mensagem: `${poi.nome}: ${ganhos.join(', ')} (+1h)`,
    mensagensAlerta: tempo.mensagens,
  };
}

export function fabricarFerramenta(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  id: IdFerramenta,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const def = FERRAMENTAS[id];
  if (estado.ferramentas.includes(id)) {
    return { estado, ok: false, mensagem: 'Você já possui esta ferramenta.' };
  }
  if (!temIngredientes(estado.inventario, def.custo)) {
    return { estado, ok: false, mensagem: 'Recursos insuficientes.' };
  }
  const custo = custoEnergiaEfetivo(def.custoEnergia);
  if (estado.energia + 1e-6 < custo) {
    return { estado, ok: false, mensagem: 'Energia insuficiente. Descanse para recuperar.' };
  }

  const maxSlots = capacidadeSlots(estado.estruturas);
  const apos = consumirDosSlots(estado.slots, maxSlots, def.custo);
  let prox: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - custo),
    inventario: apos.inventario,
    slots: apos.slots,
    ferramentas: [...estado.ferramentas, id],
    estatisticas: {
      ...estado.estatisticas,
      ferramentasFeitas: estado.estatisticas.ferramentasFeitas + 1,
    },
  };
  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;
  const sufixoVel =
    def.velocidadeColeta && def.velocidadeColeta > 1
      ? ` (${formatarNumeroCompacto(def.velocidadeColeta)}× eficiência).`
      : '.';
  const detalhe = def.desbloqueia
    ? `Coleta ${RECURSOS[def.desbloqueia].nome.toLowerCase()}${sufixoVel}`
    : def.descricao;
  return {
    estado: prox,
    ok: true,
    mensagem: `Você fabricou: ${def.nome} (+1h). ${detalhe}`,
    mensagensAlerta: tempo.mensagens,
  };
}

export function prepararReceita(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  receitaId: string,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const rec = LISTA_RECEITAS.find((r) => r.id === receitaId);
  if (!rec) return { estado, ok: false, mensagem: 'Receita não encontrada.' };
  if (rec.requerEstrutura) {
    const proxEst = buscarEstruturasProximas(estado, 2);
    const tem = proxEst.some((e) => rec.requerEstrutura!.includes(e.tipo));
    if (!tem) {
      return { estado, ok: false, mensagem: 'Fique ao lado de uma fogueira ou fornalha.' };
    }
  }
  if (!temIngredientes(estado.inventario, rec.custo)) {
    return { estado, ok: false, mensagem: 'Ingredientes insuficientes.' };
  }
  const custo = custoEnergiaEfetivo(rec.custoEnergia);
  if (estado.energia + 1e-6 < custo) {
    return { estado, ok: false, mensagem: 'Energia insuficiente. Descanse para recuperar.' };
  }

  const maxSlots = capacidadeSlots(estado.estruturas);
  const aposConsumo = consumirDosSlots(estado.slots, maxSlots, rec.custo);
  const resAdd = adicionarNosSlots(aposConsumo.slots, maxSlots, rec.saida, rec.quantidadeSaida);
  if (resAdd.adicionado < rec.quantidadeSaida) {
    return { estado, ok: false, mensagem: 'Sem slot livre para guardar o item preparado.' };
  }

  let prox: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - custo),
    inventario: resAdd.inventario,
    slots: resAdd.slots,
  };
  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;
  return {
    estado: prox,
    ok: true,
    mensagem: `Preparado: ${rec.nome} (+1h).`,
    mensagensAlerta: tempo.mensagens,
  };
}

export function consumirRecurso(
  estado: EstadoSobrevivencia,
  recurso: IdRecurso,
  indiceSlot?: number,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string } {
  const def = RECURSOS[recurso];
  if (!def.consumo) return { estado, ok: false, mensagem: 'Este item não pode ser consumido.' };
  if ((estado.inventario[recurso] ?? 0) <= 0) {
    return { estado, ok: false, mensagem: 'Item indisponível no inventário.' };
  }

  const maxSlots = capacidadeSlots(estado.estruturas);
  let slots: Array<SlotInventario | null>;
  let inventario: Partial<Record<IdRecurso, number>>;

  if (
    indiceSlot !== undefined &&
    indiceSlot >= 0 &&
    indiceSlot < maxSlots &&
    estado.slots[indiceSlot]?.recurso === recurso
  ) {
    slots = normalizarSlots(estado.slots, maxSlots);
    const s = slots[indiceSlot]!;
    slots[indiceSlot] = s.quantidade > 1 ? { recurso, quantidade: s.quantidade - 1 } : null;
    inventario = sincronizarInventarioDosSlots(slots);
  } else {
    const apos = consumirDosSlots(estado.slots, maxSlots, [{ recurso, quantidade: 1 }]);
    slots = apos.slots;
    inventario = apos.inventario;
  }

  const deltaF = def.consumo.ferimento ?? 0;
  let novoFerimento = estado.ferimento;
  let novasRegioes: FerimentosRegioes = { ...estado.ferimentosRegioes };
  if (deltaF < 0) {
    const curado = aplicarCuraFerimento(estado.ferimento, estado.ferimentosRegioes, -deltaF);
    novoFerimento = curado.ferimento;
    novasRegioes = curado.ferimentosRegioes;
  } else if (deltaF > 0) {
    const dano = aplicarDanoFerimento(
      estado.ferimento,
      estado.ferimentosRegioes,
      deltaF,
      ['tronco'],
      estado.contadorEventos,
    );
    novoFerimento = dano.ferimento;
    novasRegioes = dano.ferimentosRegioes;
  }
  const novaFome = clamp(estado.fome + (def.consumo.fome ?? 0), 0, 100);
  const ganhoEnergia = def.categoria === 'comida' ? 0 : (def.consumo.energia ?? 0);
  const novaEnergia = arredondarEnergia(estado.energia + ganhoEnergia);
  const morto = novoFerimento >= 100;

  return {
    estado: {
      ...estado,
      inventario,
      slots,
      ferimento: novoFerimento,
      ferimentosRegioes: novasRegioes,
      fome: novaFome,
      energia: novaEnergia,
      morto,
      causaMorte: morto ? 'Intoxicação alimentar grave.' : estado.causaMorte,
    },
    ok: true,
    mensagem: def.consumo.mensagem ?? `Você usou ${def.nome.toLowerCase()}.`,
  };
}

export function construirEstrutura(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  tipo: IdEstrutura,
  x: number,
  y: number,
  usarItemInventario = false,
): {
  estado: EstadoSobrevivencia;
  ok: boolean;
  mensagem: string;
  venceuAgora?: boolean;
  mensagensAlerta?: string[];
} {
  const def = ESTRUTURAS[tipo];
  const check = podeColocarEstrutura(mapa, estado, tipo, x, y);
  if (!check.valido) return { estado, ok: false, mensagem: check.motivo ?? 'Local inválido.' };

  const armandoBarracaDobrada = usarItemInventario && tipo === 'barraca';
  const custoMateriais: Ingrediente[] = armandoBarracaDobrada
    ? [{ recurso: 'barraca_portatil', quantidade: 1 }]
    : def.custo;
  if (!temIngredientes(estado.inventario, custoMateriais)) {
    return {
      estado,
      ok: false,
      mensagem: armandoBarracaDobrada ? 'Barraca dobrada indisponível na mochila.' : 'Recursos insuficientes.',
    };
  }
  const custo = custoEnergiaEfetivo(armandoBarracaDobrada ? 4 : def.custoEnergia);
  if (estado.energia + 1e-6 < custo) {
    return { estado, ok: false, mensagem: 'Energia insuficiente. Descanse para recuperar.' };
  }

  const nova: EstruturaConstruida = {
    id: `est-${estado.contadorEventos}-${tipo}`,
    tipo,
    x,
    y,
    construidaEmHora: estado.horaTotal,
    estoque: [],
    horasAcumuladas: 0,
  };

  const novasEstruturas = [...estado.estruturas, nova];
  const maxSlotsNovo = capacidadeSlots(novasEstruturas);
  const apos = consumirDosSlots(estado.slots, maxSlotsNovo, custoMateriais);

  let prox: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - custo),
    inventario: apos.inventario,
    slots: apos.slots,
    estruturas: novasEstruturas,
    estatisticas: {
      ...estado.estatisticas,
      estruturasConstruidas: estado.estatisticas.estruturasConstruidas + 1,
    },
    contadorEventos: estado.contadorEventos + 1,
  };
  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;

  return {
    estado: prox,
    ok: true,
    mensagem: armandoBarracaDobrada
      ? `Você armou a barraca dobrada (+1h).`
      : `Você construiu: ${def.nome} (+1h).`,
    venceuAgora: false,
    mensagensAlerta: tempo.mensagens,
  };
}

/** Desmonta uma barraca construída próxima e a guarda no inventário (consome energia). */
export function desmontarBarraca(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  estruturaId: string,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const est = estado.estruturas.find((e) => e.id === estruturaId && e.tipo === 'barraca');
  if (!est) {
    return { estado, ok: false, mensagem: 'Barraca não encontrada.' };
  }
  const dist = Math.max(Math.abs(est.x - estado.jogador.x), Math.abs(est.y - estado.jogador.y));
  if (dist > 2) {
    return { estado, ok: false, mensagem: 'Aproxime-se da barraca para desmontá-la.' };
  }
  const custo = custoEnergiaEfetivo(CUSTO_ENERGIA_DESMONTAR_BARRACA);
  if (estado.energia + 1e-6 < custo) {
    return {
      estado,
      ok: false,
      mensagem: `Energia insuficiente para desmontar a barraca (precisa de ${formatarNumeroCompacto(custo)}).`,
    };
  }
  const maxSlots = capacidadeSlots(estado.estruturas);
  const addRes = adicionarNosSlots(estado.slots, maxSlots, 'barraca_portatil', 1);
  if (addRes.adicionado < 1) {
    return { estado, ok: false, mensagem: 'Mochila cheia. Libere um slot para guardar a barraca.' };
  }

  const base: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - custo),
    slots: addRes.slots,
    inventario: addRes.inventario,
    estruturas: estado.estruturas.filter((e) => e.id !== estruturaId),
    contadorEventos: estado.contadorEventos + 1,
  };
  const tempo = avancarTempoMinutos(base, mapa, MINUTOS_POR_ACAO);
  return {
    estado: tempo.estado,
    ok: true,
    mensagem: `Barraca desmontada e guardada na mochila (−${formatarNumeroCompacto(custo)} energia · +1h).`,
    mensagensAlerta: tempo.mensagens,
  };
}

/** Produz uma escada ou passarela para construção automática ao atravessar áreas de risco ou água. */
export function produzirEstruturaAcesso(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  tipo: 'escada' | 'ponte',
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const def = ESTRUTURAS[tipo];
  if (!temIngredientes(estado.inventario, def.custo)) {
    return { estado, ok: false, mensagem: 'Recursos insuficientes.' };
  }
  const custo = custoEnergiaEfetivo(def.custoEnergia);
  if (estado.energia + 1e-6 < custo) {
    return { estado, ok: false, mensagem: 'Energia insuficiente. Descanse para recuperar.' };
  }

  const maxSlots = capacidadeSlots(estado.estruturas);
  const apos = consumirDosSlots(estado.slots, maxSlots, def.custo);
  const reservaAtual = estado.reservaAcesso ?? { escada: 0, ponte: 0 };
  const novaQtd = reservaAtual[tipo] + 1;

  let prox: EstadoSobrevivencia = {
    ...estado,
    energia: arredondarEnergia(estado.energia - custo),
    inventario: apos.inventario,
    slots: apos.slots,
    reservaAcesso: {
      ...reservaAtual,
      [tipo]: novaQtd,
    },
    contadorEventos: estado.contadorEventos + 1,
  };
  const tempo = avancarTempoMinutos(prox, mapa, MINUTOS_POR_ACAO);
  prox = tempo.estado;

  return {
    estado: prox,
    ok: true,
    mensagem:
      tipo === 'ponte'
        ? `Passarela produzida (${novaQtd} pronta · +1h). Será construída automaticamente ao cruzar rios/água.`
        : `Escada produzida (${novaQtd} pronta · +1h). Será construída automaticamente em encostas de risco.`,
    mensagensAlerta: tempo.mensagens,
  };
}

export function coletarEstoqueEstrutura(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  estruturaId: string,
): { estado: EstadoSobrevivencia; ok: boolean; mensagem: string; mensagensAlerta?: string[] } {
  const est = estado.estruturas.find((e) => e.id === estruturaId);
  if (!est || est.estoque.length === 0) {
    return { estado, ok: false, mensagem: 'Ainda não há nada capturado.' };
  }
  const maxSlots = capacidadeSlots(estado.estruturas);
  let slots = estado.slots;
  let inv = estado.inventario;
  const ganhos: string[] = [];
  const restante: Ingrediente[] = [];
  for (const it of est.estoque) {
    const res = adicionarNosSlots(slots, maxSlots, it.recurso, it.quantidade);
    slots = res.slots;
    inv = res.inventario;
    if (res.adicionado > 0) ganhos.push(`+${res.adicionado} ${RECURSOS[it.recurso].nome}`);
    if (res.adicionado < it.quantidade) {
      restante.push({ recurso: it.recurso, quantidade: it.quantidade - res.adicionado });
    }
  }
  if (ganhos.length === 0) {
    return { estado, ok: false, mensagem: 'Mochila cheia. Libere um slot para recolher.' };
  }
  const base: EstadoSobrevivencia = {
    ...estado,
    inventario: inv,
    slots,
    estruturas: estado.estruturas.map((e) => (e.id === estruturaId ? { ...e, estoque: restante } : e)),
  };
  const tempo = avancarTempoMinutos(base, mapa, MINUTOS_POR_ACAO);
  return {
    estado: tempo.estado,
    ok: true,
    mensagem:
      restante.length > 0
        ? `${ESTRUTURAS[est.tipo].nome}: ${ganhos.join(', ')} (restante guardado · +1h)`
        : `${ESTRUTURAS[est.tipo].nome}: ${ganhos.join(', ')} (+1h)`,
    mensagensAlerta: tempo.mensagens,
  };
}

export function descansar(
  estado: EstadoSobrevivencia,
  mapa: ResultadoGeracaoWorker,
  modo: 'chao' | 'cama' | 'barraca',
): { estado: EstadoSobrevivencia; mensagem: string; mensagensAlerta?: string[] } {
  // Descansar recupera exatamente 1% (1 ponto) de ferimento por hora em qualquer abrigo
  const cfg =
    modo === 'barraca'
      ? { horas: 5, multFome: 0.35, recE: 20, recF: 1, rotulo: 'na barraca' }
      : modo === 'cama'
        ? { horas: 3, multFome: 0.45, recE: 17, recF: 1, rotulo: 'na cama de palha' }
        : { horas: 1, multFome: 0.65, recE: 16, recF: 1, rotulo: 'no chão' };

  const res = avancarTempoMinutos(estado, mapa, cfg.horas * 60, {
    dormindo: true,
    multFome: cfg.multFome,
    recuperaEnergia: cfg.recE,
    reduzFerimento: cfg.recF,
  });
  const curado = Math.max(0, Math.round(estado.ferimento - res.estado.ferimento));
  const sufixoCura = curado > 0 ? ` (−${curado}% ferimento)` : '';
  return {
    estado: res.estado,
    mensagem: `Você descansou ${cfg.horas}h ${cfg.rotulo}${sufixoCura}.`,
    mensagensAlerta: res.mensagens,
  };
}

export function salvarPartida(parametros: ParametrosGeracao, estado: EstadoSobrevivencia): void {
  try {
    const payload: SavePartida = {
      versao: VERSAO_SAVE,
      salvoEm: Date.now(),
      parametros,
      estado,
    };
    window.localStorage.setItem(CHAVE_SAVE_LOCAL, JSON.stringify(payload));
  } catch {
    // Ignora falha de quota em modo privado
  }
}

export function carregarSave(): SavePartida | null {
  try {
    const bruto = window.localStorage.getItem(CHAVE_SAVE_LOCAL);
    if (!bruto) return null;
    const parsed = JSON.parse(bruto) as SavePartida;
    if (
      !parsed ||
      (parsed.versao !== 1 && parsed.versao !== 2 && parsed.versao !== VERSAO_SAVE) ||
      !parsed.parametros ||
      !parsed.estado
    ) {
      return null;
    }
    const maxSlots = capacidadeSlots(parsed.estado.estruturas ?? []);
    const slots = Array.isArray(parsed.estado.slots)
      ? normalizarSlots(parsed.estado.slots, maxSlots)
      : migrarInventarioParaSlots(parsed.estado.inventario ?? {}, maxSlots);
    parsed.versao = VERSAO_SAVE;
    parsed.estado.slots = slots;
    parsed.estado.inventario = sincronizarInventarioDosSlots(slots);
    parsed.estado.energia = arredondarEnergia(parsed.estado.energia ?? 100);
    parsed.estado.ferramentas = Array.isArray(parsed.estado.ferramentas)
      ? parsed.estado.ferramentas.filter((id) => Boolean(FERRAMENTAS[id]))
      : [];
    parsed.estado.fauna = Array.isArray(parsed.estado.fauna) ? parsed.estado.fauna : [];
    parsed.estado.tribos = Array.isArray(parsed.estado.tribos) ? parsed.estado.tribos : [];
    parsed.estado.canibais = Array.isArray(parsed.estado.canibais) ? parsed.estado.canibais : [];
    parsed.estado.reservaAcesso = {
      escada: Math.max(0, Math.floor(parsed.estado.reservaAcesso?.escada ?? 0)),
      ponte: Math.max(0, Math.floor(parsed.estado.reservaAcesso?.ponte ?? 0)),
    };
    parsed.estado.trajetoriaJogador =
      Array.isArray(parsed.estado.trajetoriaJogador) && parsed.estado.trajetoriaJogador.length > 0
        ? parsed.estado.trajetoriaJogador
        : [{ x: parsed.estado.jogador.x, y: parsed.estado.jogador.y }];
    const f = parsed.estado.ferimento ?? 0;
    if (!parsed.estado.ferimentosRegioes) {
      parsed.estado.ferimentosRegioes =
        f > 0
          ? { cabeca: Math.round(f * 0.5), tronco: f, bracos: Math.round(f * 0.7), perna: Math.round(f * 0.6) }
          : criarFerimentosZerados();
    }
    if (!parsed.estado.missao) {
      const sp = parsed.estado.spawn ?? { x: 64, y: 64 };
      const tam = parsed.parametros.tamanho ?? 256;
      const aviao = { x: Math.max(4, Math.min(tam - 5, tam - sp.x)), y: Math.max(4, Math.min(tam - 5, tam - sp.y)) };
      const torre = { x: Math.floor(tam / 2), y: Math.floor(tam / 2) };
      parsed.estado.missao = {
        etapa: 1,
        aviao,
        rotacaoAviao: 0.8,
        aviaoDescoberto: false,
        comunicadorColetado: false,
        torre,
        torreDescoberta: false,
        chamadaFeitaHora: null,
        helicoptero: {
          ativo: false,
          centroZona: torre,
          raioZona: RAIO_ZONA_RESGATE,
          raioDeteccao: RAIO_DETECCAO_HELICOPTERO,
          posAtual: torre,
          rotacao: 0,
          emExtracao: false,
          extracaoConcluida: false,
        },
      };
    }
    return parsed;
  } catch {
    return null;
  }
}

export function limparSave(): void {
  try {
    window.localStorage.removeItem(CHAVE_SAVE_LOCAL);
  } catch {
    // Ignora
  }
}
