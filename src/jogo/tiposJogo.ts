/**
 * Tipos e contratos de dados do modo de sobrevivência de náufrago.
 */

import type { ParametrosGeracao } from '../tipos';

export type FaseJogo = 'preparacao' | 'jogando' | 'vitoria' | 'derrota';

export type AbaMochila = 'inventario' | 'ferramentas' | 'construir';

export type IdRecurso =
  | 'graveto'
  | 'fibra'
  | 'pedra_solta'
  | 'concha'
  | 'fruta'
  | 'coco'
  | 'erva'
  | 'madeira'
  | 'argila'
  | 'peixe_cru'
  | 'silex'
  | 'madeira_nobre'
  | 'couro'
  | 'carne_crua'
  | 'minerio_cobre'
  | 'minerio_ferro'
  | 'cristal_arcano'
  | 'peixe_assado'
  | 'carne_assada'
  | 'mix_frutas'
  | 'compota_frutas'
  | 'cha_silvestre'
  | 'bandagem'
  | 'racao_seca'
  | 'kit_medico'
  | 'reliquia'
  | 'barraca_portatil';

export type CategoriaRecurso = 'base' | 'madeira' | 'mineral' | 'comida' | 'cura' | 'raro';

export type IdFerramenta =
  | 'machado_pedra'
  | 'pa_madeira'
  | 'canico_corda'
  | 'vara_pesca'
  | 'vara_anzol'
  | 'lanca_madeira'
  | 'lanca_pedra'
  | 'picareta_pedra'
  | 'machado_silex'
  | 'lanca_silex'
  | 'arco_simples'
  | 'arco_melhorado'
  | 'picareta_silex'
  | 'picareta_cobre'
  | 'picareta_ferro'
  | 'facao';

export type TipoFauna =
  | 'coelho'
  | 'cervo'
  | 'javali'
  | 'raposa'
  | 'peixe_mar'
  | 'peixe_rio'
  | 'leao'
  | 'onca'
  | 'crocodilo'
  | 'urso';

export interface EntidadeFauna {
  id: string;
  tipo: TipoFauna;
  nome: string;
  x: number;
  y: number;
  ehAgua: boolean;
  rotacao: number;
  escala: number;
  corHex: string;
  /** Bioma restrito do território do predador (undefined = fauna comum). */
  biomaTerritorio?: number;
  agressivo?: boolean;
  emPerseguicao?: boolean;
  /** Acumulador fracionário de deslocamento (máx 2 tiles por hora). */
  acumuladorPasso?: number;
}

export type RegiaoFerimento = 'cabeca' | 'tronco' | 'bracos' | 'perna';

export interface FerimentosRegioes {
  cabeca: number;
  tronco: number;
  bracos: number;
  perna: number;
}

export type EtapaMissaoResgate = 1 | 2 | 3 | 4 | 5;

export interface EstadoHelicopteroResgate {
  ativo: boolean;
  centroZona: CoordTile;
  raioZona: number;
  raioDeteccao: number;
  posAtual: { x: number; y: number };
  rotacao: number;
  emExtracao: boolean;
  extracaoConcluida: boolean;
}

export interface MissaoResgate {
  etapa: EtapaMissaoResgate;
  aviao: CoordTile;
  rotacaoAviao: number;
  aviaoDescoberto: boolean;
  comunicadorColetado: boolean;
  torre: CoordTile;
  torreDescoberta: boolean;
  chamadaFeitaHora: number | null;
  helicoptero: EstadoHelicopteroResgate;
}

export interface ZonaChuva {
  id: string;
  x: number;
  y: number;
  raio: number;
  intensidade: number;
}

export interface CanibalTribal {
  id: string;
  triboId: string;
  nome: string;
  x: number;
  y: number;
  casa: CoordTile;
  rotacao: number;
  vida: number;
  vidaMax: number;
  emPerseguicao: boolean;
  acumuladorPasso: number;
  derrotado: boolean;
}

export interface TriboIndigena {
  id: string;
  nome: string;
  centro: CoordTile;
  raioAldeia: number;
  fogueira: CoordTile;
  cabanas: CoordTile[];
  totens: CoordTile[];
  descoberta: boolean;
  suprimentosColetados: boolean;
}

export type IdEstrutura =
  | 'fogueira'
  | 'cama'
  | 'barraca'
  | 'escada'
  | 'ponte'
  | 'gaiola_pesca'
  | 'armadilha'
  | 'bau_storage'
  | 'fornalha'
  | 'sinalizador'
  | 'jangada';

export type TipoPOI =
  | 'destrocos'
  | 'bau_escondido'
  | 'veio_raro'
  | 'cristal_raro'
  | 'ruina_antiga'
  | 'arvore_antiga'
  | 'acampamento_abandonado';

export type TerrenoEstrutura = 'terra' | 'agua_rasa' | 'agua' | 'encosta' | 'vegetacao';

export interface Ingrediente {
  recurso: IdRecurso;
  quantidade: number;
}

export interface DefinicaoRecurso {
  id: IdRecurso;
  nome: string;
  categoria: CategoriaRecurso;
  cor: string;
  descricao: string;
  /** Ferramenta exclusiva exigida para coletar no mapa (`null` = mãos livres). */
  ferramentaNecessaria: IdFerramenta | null;
  /** Família de ferramentas equivalentes que coletam este recurso (da mais básica à mais rápida). */
  ferramentasAceitas?: IdFerramenta[];
  custoEnergia: number;
  tempoMinutos: number;
  /** Quantidade obtida por coleta (mínimo e máximo). */
  rendimento: [number, number];
  /** Onde encontrar na ilha (texto curto exibido no catálogo e árvore). */
  ondeEncontrar: string;
  /** Se `true`, o recurso é obtido apenas por preparo ou pontos de interesse. */
  apenasEspecial?: boolean;
  /** Efeitos ao consumir pelo inventário. */
  consumo?: {
    rotulo: string;
    fome?: number;
    energia?: number;
    /** Valor negativo reduz o ferimento; positivo causa dano (ex: carne crua). */
    ferimento?: number;
    mensagem?: string;
  };
  /** Estrutura armada diretamente ao usar o item do inventário (ex: barraca desmontada). */
  usoEstrutura?: IdEstrutura;
}

export interface DefinicaoFerramenta {
  id: IdFerramenta;
  nome: string;
  nivel: number;
  ramo: 'principal' | 'apoio';
  subgrupo?: 'coleta' | 'pesca' | 'caca';
  cor: string;
  descricao: string;
  /** Recurso exclusivo desbloqueado por esta ferramenta (`null` para bônus passivo de travessia). */
  desbloqueia: IdRecurso | null;
  /** Resumo curto do efeito passivo quando `desbloqueia` é `null`. */
  efeitoCurto?: string;
  /** Recurso secundário opcional também coletável com esta ferramenta. */
  desbloqueiaExtra?: IdRecurso;
  /** Multiplicador de velocidade na coleta dos recursos desbloqueados. */
  velocidadeColeta?: number;
  /** Bônus extra de unidades coletadas ao usar esta ferramenta. */
  bonusRendimento?: number;
  custo: Ingrediente[];
  custoEnergia: number;
  tempoMinutos: number;
  /** Ferramenta anterior recomendada na árvore (apenas visual/informativo). */
  anterior?: IdFerramenta;
}

export interface DefinicaoReceita {
  id: string;
  nome: string;
  saida: IdRecurso;
  quantidadeSaida: number;
  descricao: string;
  custo: Ingrediente[];
  custoEnergia: number;
  tempoMinutos: number;
  /** Estrutura adjacente obrigatória (`null` = pode fazer em qualquer lugar). */
  requerEstrutura: IdEstrutura[] | null;
}

export interface DefinicaoEstrutura {
  id: IdEstrutura;
  nome: string;
  categoria: 'abrigo' | 'utilidade' | 'captura' | 'acesso' | 'objetivo';
  cor: string;
  terreno: TerrenoEstrutura;
  regraTerreno: string;
  resumo: string;
  custo: Ingrediente[];
  custoEnergia: number;
  tempoMinutos: number;
  /** Intervalo em horas para produção passiva (gaiola de pesca / armadilha). */
  intervaloHoras?: number;
  capacidadeEstoque?: number;
  bonusSlots?: number;
  objetivoFinal?: boolean;
}

export interface CoordTile {
  x: number;
  y: number;
}

export type TipoCustoPasso = 'normal' | 'floresta' | 'subida' | 'perigo';

export interface PassoCaminho extends CoordTile {
  custo: number;
  tipo: TipoCustoPasso;
  /** Probabilidade (0..1) de sofrer ferimento ao atravessar este tile. */
  riscoDano: number;
  /** Dano mínimo/máximo quando o risco se concretiza. */
  danoMin?: number;
  danoMax?: number;
  /** Regiões anatômicas sujeitas ao risco de ferimento. */
  regioesRisco?: RegiaoFerimento[];
  /** Motivo resumido do custo elevado ou risco de dano. */
  motivo?: string;
  /** Indica que uma escada da reserva será construída automaticamente neste passo. */
  usaEscadaAuto?: boolean;
  /** Indica que uma passarela/ponte da reserva será construída automaticamente neste passo. */
  usaPonteAuto?: boolean;
}

export interface ResumoTrajeto {
  destino: CoordTile;
  passos: number;
  tempoMinutos: number;
  custoTotal: number;
  passosComRisco: number;
  riscoCombinado: number;
  danoMaxTotal: number;
  motivos: string[];
  energiaSuficiente: boolean;
  escadasAutoUsadas?: number;
  pontesAutoUsadas?: number;
}

export type TipoAnimacaoAcao = 'coletar' | 'fabricar';

export interface SlotInventario {
  recurso: IdRecurso;
  quantidade: number;
}

export interface PontoInteresse {
  id: string;
  tipo: TipoPOI;
  x: number;
  y: number;
  nome: string;
  descoberto: boolean;
  coletado: boolean;
  /** Ferramenta opcional exigida para extrair depósitos raros. */
  ferramentaNecessaria?: IdFerramenta;
  recompensas: Ingrediente[];
}

export interface EstruturaConstruida {
  id: string;
  tipo: IdEstrutura;
  x: number;
  y: number;
  construidaEmHora: number;
  /** Itens produzidos aguardando coleta (gaiola de pesca / armadilha). */
  estoque: Ingrediente[];
  horasAcumuladas: number;
}

export interface RegistroEsgotamento {
  restante: number;
  regeneraEmHora: number;
}

export interface MundoJogoGerado {
  spawn: CoordTile;
  /** Tile de água adjacente (ou beira da praia) onde os destroços do barco repousam. */
  barco: CoordTile;
  /** Ângulo do casco voltado para a costa. */
  rotacaoBarco: number;
  /** Localização do avião acidentado no lado oposto da ilha. */
  aviao: CoordTile;
  rotacaoAviao: number;
  /** Localização da torre de sinalização no ponto mais alto da ilha. */
  torre: CoordTile;
  pois: PontoInteresse[];
  fauna: EntidadeFauna[];
  tribos: TriboIndigena[];
  canibais: CanibalTribal[];
}

export interface EstatisticasPartida {
  passos: number;
  coletas: number;
  ferramentasFeitas: number;
  estruturasConstruidas: number;
  poisAbertos: number;
}

export interface ReservaAcesso {
  escada: number;
  ponte: number;
}

export interface EstadoSobrevivencia {
  seed: string;
  jogador: CoordTile;
  spawn: CoordTile;
  barco: CoordTile;
  rotacaoBarco: number;
  /** 0 = ileso, 100 = fatal. */
  ferimento: number;
  /** Ferimentos localizados por região anatômica (0..100). */
  ferimentosRegioes: FerimentosRegioes;
  /** 100 = saciado, 0 = faminto (causa dano por hora). */
  fome: number;
  /** 100 = descansado, 0 = exausto (1 plano, 3 floresta, 5 subida). */
  energia: number;
  dia: number;
  /** Hora dentro do dia (0..23.999). */
  horaDia: number;
  /** Horas totais decorridas desde o início (base para regen e armadilhas). */
  horaTotal: number;
  inventario: Partial<Record<IdRecurso, number>>;
  slots: Array<SlotInventario | null>;
  ferramentas: IdFerramenta[];
  estruturas: EstruturaConstruida[];
  /** Escadas e pontes produzidas prontas para construção automática ao atravessar. */
  reservaAcesso: ReservaAcesso;
  /** Histórico de tiles percorridos pelo jogador na partida. */
  trajetoriaJogador: CoordTile[];
  pois: PontoInteresse[];
  fauna: EntidadeFauna[];
  tribos: TriboIndigena[];
  canibais: CanibalTribal[];
  esgotados: Record<string, RegistroEsgotamento>;
  estatisticas: EstatisticasPartida;
  missao: MissaoResgate;
  venceu: boolean;
  morto: boolean;
  causaMorte: string | null;
  /** Último desconto de fome na virada da hora (para feedback claro ao jogador). */
  ultimoGastoFomeHora: number;
  contadorEventos: number;
}

export interface OpcaoColeta {
  recurso: IdRecurso;
  origem: CoordTile;
  nomeTile: string;
  bloqueado: boolean;
  ferramentaFaltando: IdFerramenta | null;
  custoEnergia: number;
  tempoMinutos: number;
  ferramentaUsada: IdFerramenta | null;
  multiplicadorVelocidade: number;
  ehFaunaViva?: boolean;
  faunaId?: string;
}

export interface AvisoJogo {
  id: number;
  texto: string;
  tom: 'neutro' | 'sucesso' | 'alerta' | 'perigo';
}

export interface SavePartida {
  versao: number;
  salvoEm: number;
  parametros: ParametrosGeracao;
  estado: EstadoSobrevivencia;
}

export const SLOTS_BASE_MOCHILA = 20;
export const MAX_PILHA_SLOT = 19;
export const RAIO_DESCOBERTA_POI = 15;
export const RAIO_INTERACAO = 1;
export const MINUTOS_POR_PASSO = 6;
export const DURACAO_RESGATE_HORAS = 48;
export const RAIO_DETECCAO_PREDADOR = 15;
export const RAIO_DETECCAO_CANIBAL = 15;
export const MAX_TILES_POR_HORA_PREDADOR = 2;
export const PERIODO_CHUVA_HORAS = 12;
export const MAX_ZONAS_CHUVA = 4;
export const RAIO_DETECCAO_HELICOPTERO = 3.5;
export const RAIO_ZONA_RESGATE = 12;
