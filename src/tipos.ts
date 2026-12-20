/**
 * Tipos, enums e constantes compartilhadas entre o pipeline de geração,
 * Web Worker, renderizador Three.js e interface de usuário.
 */

export type TamanhoMapa = 128 | 256 | 512;

export type FormatoIlha = 'unica' | 'duas' | 'arquipelago';

export type QualidadeGrafica = 'baixa' | 'media' | 'alta';

export enum ModoVisualizacao {
  TilesFinais = 1,
  Altitude = 2,
  Temperatura = 3,
  Umidade = 4,
  Biomas = 5,
  Vegetacao = 6,
  Fertilidade = 7,
  RiosEFluxo = 8,
}

export const ROTULOS_MODOS: Array<{ modo: ModoVisualizacao; tecla: string; curto: string; nome: string }> = [
  { modo: ModoVisualizacao.TilesFinais, tecla: '1', curto: 'Tiles', nome: 'Tiles finais' },
  { modo: ModoVisualizacao.Altitude, tecla: '2', curto: 'Altitude', nome: 'Altitude' },
  { modo: ModoVisualizacao.Temperatura, tecla: '3', curto: 'Temp', nome: 'Temperatura' },
  { modo: ModoVisualizacao.Umidade, tecla: '4', curto: 'Umidade', nome: 'Umidade' },
  { modo: ModoVisualizacao.Biomas, tecla: '5', curto: 'Biomas', nome: 'Biomas' },
  { modo: ModoVisualizacao.Vegetacao, tecla: '6', curto: 'Veg', nome: 'Vegetação' },
  { modo: ModoVisualizacao.Fertilidade, tecla: '7', curto: 'Fert', nome: 'Fertilidade' },
  { modo: ModoVisualizacao.RiosEFluxo, tecla: '8', curto: 'Fluxo', nome: 'Rios e fluxo' },
];

export type TipoDetalhe =
  | 'liso'
  | 'grao'
  | 'grama'
  | 'grama_alta'
  | 'flores'
  | 'flores_tropicais'
  | 'flores_secas'
  | 'samambaias'
  | 'trevo'
  | 'duna_ondas'
  | 'areia_conchas'
  | 'algas'
  | 'rachaduras'
  | 'sal'
  | 'musgo'
  | 'liquen'
  | 'cogumelos'
  | 'mirtilos'
  | 'agulhas'
  | 'neve'
  | 'gelo'
  | 'lama'
  | 'pocas'
  | 'pedras'
  | 'cascalho'
  | 'rocha_veios'
  | 'cristal'
  | 'minerio'
  | 'trilha'
  | 'vitorias_regias'
  | 'juncos'
  | 'espuma'
  | 'recife'
  | 'raizes'
  | 'folhagem'
  | 'trepadeiras'
  | 'tronco'
  | 'osso'
  | 'ruina'
  | 'toca'
  | 'formigueiro'
  | 'ninho'
  | 'caverna'
  | 'arado'
  | 'agua'
  | 'neblina';

export type TipoProp =
  | 'arvore_temperada'
  | 'arvore_carvalho'
  | 'pinheiro'
  | 'pinheiro_neve'
  | 'betula'
  | 'arvore_tropical'
  | 'palmeira'
  | 'bambu'
  | 'acacia'
  | 'baoba'
  | 'cipreste'
  | 'arvore_morta'
  | 'arbusto'
  | 'arbusto_frutas'
  | 'cacto'
  | 'pedra'
  | 'pedra_grande'
  | 'mesa_rocha'
  | 'cristal'
  | 'cogumelo'
  | 'junco'
  | 'tronco'
  | 'ruina'
  | 'vitoria_regia'
  | 'conchas'
  | 'banco_argila'
  | 'erva_medicinal'
  | 'veio_minerio';

export type CamadaAgua =
  | 'mar_profundo'
  | 'mar'
  | 'mar_raso'
  | 'rio_raso'
  | 'rio_fundo'
  | 'corredeira'
  | 'lagoa_rasa'
  | 'lagoa_funda'
  | 'foz'
  | 'cachoeira'
  | 'gelo'
  | 'pantano'
  | 'oasis';

export interface DefinicaoTileBase {
  id: string;
  nome: string;
  cor: string;
  corLateral?: string;
  altura: number;
  andavel: boolean;
  detalhe: TipoDetalhe;
  categoria: string;
  prop?: TipoProp;
  densidadeProp?: number;
  corProp?: string;
  escalaProp?: number;
  qtdPorTile?: number;
  ehAgua?: boolean;
  camadaAgua?: CamadaAgua;
}

export interface DefinicaoTile extends DefinicaoTileBase {
  indice: number;
  corBorda: string;
  corLateralFinal: string;
}

export interface RegraTile {
  id: string;
  prioridade: number;
  peso: number;
  veg?: [number, number];
  fert?: [number, number];
  pedra?: [number, number];
  umid?: [number, number];
  alt?: [number, number];
  inclinacao?: [number, number];
  temp?: [number, number];
  distAguaMax?: number;
  distRioMax?: number;
  distMarMax?: number;
  /** Permite o tile em faixa de transição entre biomas. */
  transicao?: boolean;
}

export type TipoParticulaBioma = 'nenhuma' | 'folhas' | 'poeira' | 'neve' | 'vagalumes' | 'espuma';

export interface DefinicaoBioma {
  id: string;
  indice: number;
  nome: string;
  corMapa: string;
  corLateral: string;
  corCorrecao: [number, number, number];
  ventoIntensidade: number;
  particula: TipoParticulaBioma;
  temp: [number, number];
  umid: [number, number];
  alt: [number, number];
  vegBase: number;
  ehCosteiro?: boolean;
  ehMontanha?: boolean;
  ehPantano?: boolean;
  tiles: RegraTile[];
}

export interface ParametrosGeracao {
  seed: string;
  tamanho: TamanhoMapa;
  formato: FormatoIlha;
  nivelMar: number;         // Padrão 0.20 (faixa 0.10 – 0.36)
  escalaRuido: number;      // Padrão 1.0 (faixa 0.5 – 2.2)
  tamanhoPlanicies: number; // Padrão 0.35 (0 = elevação suave, 1 = grandes planícies, mesas e montanhas altas)
  numRios: number;             // Padrão 7 (faixa 3 – 12)
  espacamentoFloresta: number; // Padrão 7 (1 árvore a cada N×N tiles; faixa 10 rala → 4 limite máximo)
  direcaoVento: number;        // Graus 0 – 360 (0 = leste, 90 = sul, etc.)
  temperaturaGlobal: number;   // Deslocamento -0.30 a +0.30
  umidadeGlobal: number;       // Deslocamento -0.30 a +0.30
  raioRenderChunks?: number;   // Padrão 10 chunks
  uploadsPorFrame?: number;    // Padrão 2 uploads de malha por frame
}

/** Limite máximo de densidade de floresta: 1 árvore a cada 4×4 tiles. */
export const ESPACAMENTO_FLORESTA_MIN = 4;
/** Densidade mínima de floresta: 1 árvore a cada 10×10 tiles. */
export const ESPACAMENTO_FLORESTA_MAX = 10;
/** Densidade padrão de floresta: 1 árvore a cada 7×7 tiles. */
export const ESPACAMENTO_FLORESTA_PADRAO = 7;

/** Normaliza o espaçamento da floresta para um inteiro no intervalo [4, 10]. */
export function normalizarEspacamentoFloresta(valor?: number): number {
  if (valor == null || !Number.isFinite(valor)) return ESPACAMENTO_FLORESTA_PADRAO;
  return Math.min(ESPACAMENTO_FLORESTA_MAX, Math.max(ESPACAMENTO_FLORESTA_MIN, Math.round(valor)));
}

export const PARAMETROS_PADRAO: ParametrosGeracao = {
  seed: 'tropico-415',
  tamanho: 128,
  formato: 'arquipelago',
  nivelMar: 0.20,
  escalaRuido: 1.0,
  tamanhoPlanicies: 0.35,
  numRios: 7,
  espacamentoFloresta: ESPACAMENTO_FLORESTA_PADRAO,
  direcaoVento: 40,
  temperaturaGlobal: 0.0,
  umidadeGlobal: 0.0,
  raioRenderChunks: 10,
  uploadsPorFrame: 2,
};

/** Limiares padrão de altitude (deslocados dinamicamente pelo slider nível do mar). */
export const LIMIARES_ALTITUDE = {
  marProfundo: 0.05,
  mar: 0.15,
  aguaRasa: 0.20,
  praia: 0.24,
  planicie: 0.45,
  colinas: 0.65,
} as const;

/** Tamanho horizontal de cada chunk (16×16 blocos, seguindo o padrão do Minecraft). */
export const TAMANHO_CHUNK = 16;
/** Raio do halo usado no pipeline puro por chunk para filtros morfológicos, rios e bordas. */
export const HALO_CHUNK = 12;
/** Tamanho da macrocélula do mundo infinito (512×512 tiles = 32×32 chunks). */
export const TAMANHO_MACROCELULA = 512;
/** Altura unitária de uma laje de terreno (0,25 bloco). */
export const ALTURA_LAJE = 0.25;
/** Quantidade de lajes em 1 nível/bloco inteiro (1 nível = 4 lajes = 1,00). */
export const LAJES_POR_NIVEL = 4;
/** Diferença máxima em lajes que forma rampa contínua andável (Δ ≤ 4 = 45°; Δ ≥ 5 = barranco 90°). */
export const LIMITE_RAMPA = 4;
/** Altura máxima da montanha mais alta do jogo (em blocos inteiros). */
export const ALTURA_MAX_BLOCOS = 100;
/** Altura máxima em lajes de 0,25 (100 blocos × 4 lajes = 400 lajes). */
export const ALTURA_MAX_LAJES = ALTURA_MAX_BLOCOS * LAJES_POR_NIVEL;
/** Subníveis fracionários exatos de cada bloco em múltiplos de laje (0,25; 0,50; 0,75; 1,00). */
export const SUBNIVEIS_BLOCO = [0.25, 0.5, 0.75, 1.0] as const;
export const DEGRAUS_TERRENO = ALTURA_MAX_LAJES;
export const ALTURA_DEGRAU = ALTURA_LAJE;
/** Nível 0 é exatamente o nível do mar. */
export const ALTURA_AGUA_MAR = 0.0;
/** Temperatura máxima normalizada (40%) em que neve e gelo podem ocorrer. */
export const TEMP_MAX_NEVE = 0.40;
/** Elevação máxima (em blocos/unidades de mundo) codificada no canal A de metaShaderRgba. */
export const ELEV_MAX_META = ALTURA_MAX_BLOCOS;

export type EstadoChunk =
  | 'NAO_GERADO'
  | 'GERANDO'
  | 'PRONTO_DADOS'
  | 'PRONTO_MALHA'
  | 'ATIVO'
  | 'DESCARREGANDO';

export interface PerfilRelevo {
  expoente: number;
}

/**
 * Quantiza uma altura bruta em blocos usando sempre lajes fixas de 0,25
 * (0 = mar; terra em múltiplos de 0,25 até ALTURA_MAX_BLOCOS).
 */
export function quantizarSubnivelBloco(valorBruto: number): number {
  if (valorBruto <= 0) return 0;
  if (valorBruto >= ALTURA_MAX_BLOCOS) return ALTURA_MAX_BLOCOS;
  return Math.min(ALTURA_MAX_LAJES, Math.max(1, Math.round(valorBruto * LAJES_POR_NIVEL))) * ALTURA_LAJE;
}

/**
 * Calcula um expoente suave de moldagem em função de `tamanhoPlanicies` (0..1).
 */
export function obterPerfilRelevo(_tamanhoPlanicies = PARAMETROS_PADRAO.tamanhoPlanicies): PerfilRelevo {
  return { expoente: 1.0 };
}

/**
 * Curva simples e monótona (sem spline extrema que concentra 220 lajes nos últimos 20%):
 * converte diretamente a altura em blocos [0..ALTURA_MAX_BLOCOS] em lajes inteiras [0..400].
 */
export function blocosParaLajes(blocos: number): number {
  if (blocos <= 0) return 0;
  return Math.min(ALTURA_MAX_LAJES, Math.max(1, Math.round(blocos * LAJES_POR_NIVEL)));
}

/** Inversa linear da conversão de altitude normalizada (lajes inteiras → norm em [0, 1]). */
export function calcularNormDeLajes(lajes: number): number {
  const l = Math.max(0, Math.min(ALTURA_MAX_LAJES, lajes));
  return l / ALTURA_MAX_LAJES;
}

/**
 * Converte altitude normalizada [0, 1] em altura inteira em lajes de 0,25
 * usando curva linear e monótona (0 = mar; terra = 1..ALTURA_MAX_LAJES).
 */
export function calcularLajesAltitude(
  altitude: number,
  nivelMar: number,
  _tamanhoPlanicies = PARAMETROS_PADRAO.tamanhoPlanicies,
): number {
  const rel = altitude - nivelMar;
  if (rel <= 0) return 0;
  const norm = Math.min(1, rel / Math.max(0.15, 1 - nivelMar));
  return Math.min(ALTURA_MAX_LAJES, Math.max(1, Math.round(norm * ALTURA_MAX_LAJES)));
}

/**
 * Converte a altitude normalizada [0, 1] na altura exata em blocos (lajes × 0,25).
 */
export function calcularAlturaBlocos(
  altitude: number,
  nivelMar: number,
  tamanhoPlanicies = PARAMETROS_PADRAO.tamanhoPlanicies,
): number {
  return calcularLajesAltitude(altitude, nivelMar, tamanhoPlanicies) * ALTURA_LAJE;
}

/** Retorna a altura inteira em lajes de 0,25 (fonte única para rios, rampas, barrancos e jogabilidade). */
export function calcularDegrauAltitude(
  altitude: number,
  nivelMar: number,
  tamanhoPlanicies = PARAMETROS_PADRAO.tamanhoPlanicies,
): number {
  return calcularLajesAltitude(altitude, nivelMar, tamanhoPlanicies);
}

/** Converte a altitude normalizada [0, 1] em altura de mundo 3D em blocos (0 = mar, máx 100 = 400 lajes). */
export function calcularElevacaoMundo(
  altitude: number,
  nivelMar: number,
  _microAlturaTile = 0,
  tamanhoPlanicies = PARAMETROS_PADRAO.tamanhoPlanicies,
): number {
  const rel = altitude - nivelMar;
  if (rel <= 0) {
    const t = Math.max(-1, rel / Math.max(0.08, nivelMar));
    return -0.25 + t * 3.55;
  }
  return calcularLajesAltitude(altitude, nivelMar, tamanhoPlanicies) * ALTURA_LAJE;
}

/**
 * Histograma de diferença absoluta de lajes (Δ) entre tiles cardinais adjacentes em terra:
 *   [0] Δ = 0, [1] Δ = 1, [2] Δ = 2, [3] Δ = 3, [4] Δ = 4,
 *   [5] Δ = 5..8, [6] Δ = 9..16, [7] Δ >= 17
 */
export const ROTULOS_HISTOGRAMA_DELTA = ['0', '1', '2', '3', '4', '5–8', '9–16', '17+'] as const;

export interface TemposEtapaChunk {
  macroMs: number;
  biomasMs: number;
  envelopeMs: number;
  alturaMs: number;
  aguaMs: number;
  tilesMs: number;
  posProcMs: number;
  malhaMs: number;
  propsMs: number;
  totalMs: number;
}

export interface EstatisticasChunk {
  tempos: TemposEtapaChunk;
  histogramaDelta: Uint32Array;
  bordasTerra: number;
  bordasBarranco: number;
  tilesAlteradosAbertura: number;
  tilesAlteradosEsbeltez: number;
  tilesAlteradosEspigao: number;
}

export interface BufferChunkTerreno {
  cx: number;
  cz: number;
  lod?: number;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  minY: number;
  maxY: number;
}

export interface BufferChunkAgua {
  cx: number;
  cz: number;
  lod?: number;
  positions: Float32Array;
  tipos: Float32Array;
  profundidades: Float32Array;
  fluxos: Float32Array;
  espumas: Float32Array;
  indices: Uint32Array;
  minY: number;
  maxY: number;
}

export interface LotePropInstancias {
  tipo: TipoProp;
  quantidade: number;
  /** [x, y, z, escala, rotY, r, g, b, vento] por instância (stride = 9). */
  dados: Float32Array;
}

/** Dados puros 16×16 + halo de 1 tile (18×18) de um chunk infinito. */
export interface DadosChunkPuro {
  cx: number;
  cz: number;
  seed: string;
  lod: number;
  /** Dimensão com halo de 1 tile em cada lado = TAMANHO_CHUNK + 2 (18). */
  dimHalo1: number;
  // Campos 16×16 (miolo, índice = lz * 16 + lx)
  altitude: Float32Array;
  lajes: Int16Array;
  elevacao: Float32Array;
  inclinacao: Float32Array;
  temperatura: Float32Array;
  umidade: Float32Array;
  bioma: Uint8Array;
  vegetacao: Float32Array;
  fertilidade: Float32Array;
  pedregosidade: Float32Array;
  fluxo: Float32Array;
  tipoAgua: Uint8Array;
  tile: Uint16Array;
  escarpa: Uint8Array;
  fluxoDirX: Float32Array;
  fluxoDirY: Float32Array;
  /** Altura da superfície do bloco 3D de água em lajes (-1 = seco, 0 = mar/foz, >= 1 = água doce). */
  aguaLajes: Int16Array;
  /** 1 nos tiles que compõem uma bacia de nascente. */
  ehNascente: Uint8Array;
  /** 1 nos tiles secos do anel imediato ao redor de uma nascente (pedras 3D obrigatórias). */
  ehAnelNascente: Uint8Array;
  // Campos 18×18 (halo de 1 tile para relevoSuperficie e bordas exatas)
  haloLajes: Int16Array;
  haloElevacao: Float32Array;
  haloAltitude: Float32Array;
  haloTipoAgua: Uint8Array;
  haloTile: Uint16Array;
  haloAguaLajes: Int16Array;
  estatisticas: EstatisticasChunk;
}

export interface ResultadoChunkWorker {
  cx: number;
  cz: number;
  seed: string;
  lod: number;
  dados: DadosChunkPuro;
  malhaTerreno: BufferChunkTerreno | null;
  malhaAgua: BufferChunkAgua | null;
  lotesProps: LotePropInstancias[];
}

export interface EstatisticasMapa {
  porBioma: Record<string, { total: number; tiposDistintos: number; definidos: number }>;
  porTile: Record<string, number>;
  porBiomaETile: Record<string, Record<string, number>>;
  aguaTotal: number;
  terraTotal: number;
  tempoMs: number;
  chunksAtivos?: number;
  chunksGerando?: number;
  memoriaLruMb?: number;
  geometriasVivas?: number;
  tempoMedioChunkMs?: number;
  histogramaDelta?: number[];
  bordasTerra?: number;
  bordasBarranco?: number;
  tilesAlteradosAbertura?: number;
  tilesAlteradosEsbeltez?: number;
  tilesAlteradosEspigao?: number;
  temposEtapas?: TemposEtapaChunk;
}

export interface ResultadoGeracaoWorker {
  tamanho: number;
  /** Origem global em tiles do canto (0,0) desta janela (usado no mundo infinito). */
  origemX?: number;
  origemZ?: number;
  parametros: ParametrosGeracao;
  altitude: Float32Array;
  /** Fonte única da verdade para altura discreta em lajes de 0,25 (0 = mar; terra = 1..400). */
  lajes: Int16Array;
  elevacao: Float32Array;
  inclinacao: Float32Array;
  temperatura: Float32Array;
  umidade: Float32Array;
  bioma: Uint8Array;
  vegetacaoPot: Float32Array;
  fertilidade: Float32Array;
  vegetacao: Float32Array;
  pedregosidade: Float32Array;
  fluxo: Float32Array;
  tipoAgua: Uint8Array;
  tile: Uint16Array;
  minimapRgba: Uint8ClampedArray;
  /** Textura auxiliar (R=bioma|128*neve, G=temperatura, B=pantano, A=0 água ou 1..255 elevação). */
  metaShaderRgba: Uint8Array;
  chunksTerreno: BufferChunkTerreno[];
  chunksAgua: BufferChunkAgua[];
  lotesProps: LotePropInstancias[];
  estatisticas: EstatisticasMapa;
  centroIlha: [number, number];
}

export interface InfoTileInspecionado {
  x: number;
  y: number;
  tileId: string;
  tileNome: string;
  tileCor: string;
  andavel: boolean;
  ehAgua: boolean;
  biomaId: string;
  biomaNome: string;
  biomaCor: string;
  altitude: number;
  lajes: number;
  elevacao: number;
  inclinacao: number;
  temperatura: number;
  umidade: number;
  vegetacao: number;
  fertilidade: number;
  pedregosidade: number;
  fluxo: number;
}

export type EdicaoTileSalva = {
  lx: number;
  lz: number;
  lajes?: number;
  tile?: number;
  tipoAgua?: number;
};

export type MensagemParaWorker =
  | {
      tipo: 'gerarChunk';
      idRequisicao: number;
      cx: number;
      cz: number;
      seed: string;
      lod: number;
      parametros: ParametrosGeracao;
    }
  | {
      tipo: 'gerar';
      idRequisicao: number;
      parametros: ParametrosGeracao;
    };

export type MensagemDoWorker =
  | {
      tipo: 'chunkPronto';
      idRequisicao: number;
      resultado: ResultadoChunkWorker;
    }
  | {
      tipo: 'progresso';
      idRequisicao: number;
      fracao: number;
      etapa: string;
    }
  | {
      tipo: 'concluido';
      idRequisicao: number;
      resultado: ResultadoGeracaoWorker;
    }
  | {
      tipo: 'erro';
      idRequisicao: number;
      cx?: number;
      cz?: number;
      mensagem: string;
    };
