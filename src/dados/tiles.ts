/**
 * Catálogo declarativo de todos os tiles (água global + 9 biomas).
 * Adicionar ou ajustar um tile exige editar apenas este arquivo de dados.
 * O índice numérico (0..N-1) é atribuído deterministicamente para o atlas de texturas.
 */

import { ajustarLuminosidadeHex, hash2D, hexParaRgb } from '../gen/ruido';
import {
  ESPACAMENTO_FLORESTA_PADRAO,
  normalizarEspacamentoFloresta,
  type DefinicaoTile,
  type DefinicaoTileBase,
  type TipoProp,
} from '../tipos';

const DEFINICOES_BASE: DefinicaoTileBase[] = [
  // =========================================================================
  // 1. TILES DE ÁGUA E COSTA (24 globais compartilhados)
  // =========================================================================
  { id: 'mar_profundo', nome: 'Mar profundo', cor: '#123966', corLateral: '#0d2645', altura: -1.0, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'mar_profundo' },
  { id: 'mar', nome: 'Mar', cor: '#1c5794', corLateral: '#143f6b', altura: -0.6, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'mar' },
  { id: 'mar_raso_costeiro', nome: 'Mar raso costeiro', cor: '#2f80c2', corLateral: '#225f91', altura: -0.25, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'mar_raso' },
  { id: 'recife_raso', nome: 'Recife raso', cor: '#56b5a8', corLateral: '#3b8c80', altura: -0.18, andavel: false, detalhe: 'recife', categoria: 'Água', ehAgua: true, camadaAgua: 'mar_raso', prop: 'conchas', densidadeProp: 0.58, corProp: '#f5dfc8', escalaProp: 1.0 },
  { id: 'praia_areia_clara', nome: 'Praia de areia clara', cor: '#e6d6a9', corLateral: '#c4b181', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Costa' },
  { id: 'praia_areia_molhada', nome: 'Praia de areia molhada', cor: '#c8b482', corLateral: '#a69364', altura: -0.04, andavel: true, detalhe: 'grao', categoria: 'Costa' },
  { id: 'praia_pedregosa', nome: 'Praia pedregosa', cor: '#a8a293', corLateral: '#847e71', altura: 0.02, andavel: true, detalhe: 'cascalho', categoria: 'Costa', prop: 'pedra', densidadeProp: 0.35, corProp: '#9e9b93', escalaProp: 0.55 },
  { id: 'praia_conchas', nome: 'Praia com conchas', cor: '#e4d3a6', corLateral: '#c2b082', altura: 0.0, andavel: true, detalhe: 'areia_conchas', categoria: 'Costa', prop: 'conchas', densidadeProp: 0.72, corProp: '#f2dec2', escalaProp: 1.05 },
  { id: 'agua_rasa_rio_corrente', nome: 'Rio raso corrente', cor: '#347fc4', corLateral: '#255d91', altura: -0.12, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'rio_raso' },
  { id: 'agua_profunda_rio', nome: 'Rio profundo', cor: '#22609e', corLateral: '#184673', altura: -0.28, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'rio_fundo' },
  { id: 'rio_corredeira', nome: 'Corredeira de rio', cor: '#3f8cd0', corLateral: '#2c6699', altura: -0.06, andavel: false, detalhe: 'espuma', categoria: 'Água', ehAgua: true, camadaAgua: 'corredeira' },
  { id: 'foz_de_rio', nome: 'Foz de rio', cor: '#2e78bc', corLateral: '#20578a', altura: -0.18, andavel: false, detalhe: 'espuma', categoria: 'Água', ehAgua: true, camadaAgua: 'foz' },
  { id: 'margem_de_rio_lama', nome: 'Margem de rio lamacenta', cor: '#7e6f56', corLateral: '#5f523e', altura: 0.0, andavel: true, detalhe: 'lama', categoria: 'Costa', prop: 'banco_argila', densidadeProp: 0.50, corProp: '#a8704e', escalaProp: 0.95 },
  { id: 'margem_de_rio_grama', nome: 'Margem de rio gramada', cor: '#76a45b', corLateral: '#5c7c48', altura: 0.02, andavel: true, detalhe: 'grama', categoria: 'Costa', prop: 'junco', densidadeProp: 0.28, corProp: '#759d52', escalaProp: 0.72 },
  { id: 'agua_rasa_lagoa', nome: 'Lagoa rasa', cor: '#307cb8', corLateral: '#225b87', altura: -0.12, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'lagoa_rasa' },
  { id: 'agua_profunda_lagoa', nome: 'Lagoa profunda', cor: '#1e588c', corLateral: '#153f66', altura: -0.32, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'lagoa_funda' },
  { id: 'margem_lagoa_lama', nome: 'Margem de lagoa lamacenta', cor: '#73654e', corLateral: '#564b39', altura: -0.02, andavel: true, detalhe: 'lama', categoria: 'Costa', prop: 'banco_argila', densidadeProp: 0.52, corProp: '#a46c4c', escalaProp: 0.95 },
  { id: 'lagoa_com_vitorias_regias', nome: 'Lagoa com vitórias-régias', cor: '#479492', corLateral: '#346f6e', altura: -0.10, andavel: false, detalhe: 'vitorias_regias', categoria: 'Água', ehAgua: true, camadaAgua: 'lagoa_rasa', prop: 'vitoria_regia', densidadeProp: 0.65, corProp: '#589c52', escalaProp: 1.0 },
  { id: 'lagoa_com_juncos', nome: 'Lagoa com juncos', cor: '#4c948f', corLateral: '#386f6b', altura: -0.10, andavel: false, detalhe: 'juncos', categoria: 'Água', ehAgua: true, camadaAgua: 'lagoa_rasa', prop: 'junco', densidadeProp: 0.75, corProp: '#6c914b', escalaProp: 0.95 },
  { id: 'cachoeira_topo', nome: 'Topo de cachoeira', cor: '#4694d8', corLateral: '#316da1', altura: 0.0, andavel: false, detalhe: 'espuma', categoria: 'Água', ehAgua: true, camadaAgua: 'cachoeira' },
  { id: 'cachoeira_base', nome: 'Base de cachoeira', cor: '#3b88cc', corLateral: '#296396', altura: -0.14, andavel: false, detalhe: 'espuma', categoria: 'Água', ehAgua: true, camadaAgua: 'cachoeira' },
  { id: 'poca_de_mare', nome: 'Poça de maré', cor: '#6cb3bc', corLateral: '#4e8a92', altura: -0.08, andavel: true, detalhe: 'pocas', categoria: 'Água', ehAgua: true, camadaAgua: 'mar_raso', prop: 'conchas', densidadeProp: 0.62, corProp: '#efe0c8', escalaProp: 0.95 },
  { id: 'banco_de_areia_submerso', nome: 'Banco de areia submerso', cor: '#9dc4b2', corLateral: '#7da190', altura: -0.12, andavel: true, detalhe: 'grao', categoria: 'Água', ehAgua: true, camadaAgua: 'mar_raso', prop: 'conchas', densidadeProp: 0.54, corProp: '#efe2cb', escalaProp: 0.92 },
  { id: 'rio_congelado', nome: 'Rio congelado', cor: '#b6d9e8', corLateral: '#8bb3c4', altura: -0.04, andavel: true, detalhe: 'gelo', categoria: 'Água', ehAgua: true, camadaAgua: 'gelo' },

  // =========================================================================
  // 2. SOLOS COMPARTILHADOS E FLORESTA TEMPERADA (7.1)
  // =========================================================================
  { id: 'terra_fertil_escura', nome: 'Terra fértil escura', cor: '#5a4332', corLateral: '#413023', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'terra_fertil', nome: 'Terra fértil', cor: '#74563d', corLateral: '#563f2c', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'terra_comum', nome: 'Terra comum', cor: '#8e6e50', corLateral: '#6c523b', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'terra_arida', nome: 'Terra árida', cor: '#b6976c', corLateral: '#917652', altura: 0.0, andavel: true, detalhe: 'rachaduras', categoria: 'Solo' },
  { id: 'terra_humus', nome: 'Terra de húmus', cor: '#4f3e2e', corLateral: '#3a2d21', altura: 0.0, andavel: true, detalhe: 'folhagem', categoria: 'Solo' },
  { id: 'lama_umida', nome: 'Lama úmida', cor: '#695742', corLateral: '#4d3f2f', altura: -0.04, andavel: true, detalhe: 'lama', categoria: 'Solo', prop: 'banco_argila', densidadeProp: 0.45, corProp: '#9e6a4a', escalaProp: 0.90 },
  { id: 'grama_baixa', nome: 'Grama baixa', cor: '#7eb15f', corLateral: '#6c563f', altura: 0.02, andavel: true, detalhe: 'grama', categoria: 'Rasteira' },
  { id: 'grama_alta', nome: 'Grama alta', cor: '#6ea351', corLateral: '#634f3a', altura: 0.05, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.46, corProp: '#6ba84e', escalaProp: 0.72 },
  { id: 'mato_baixo', nome: 'Mato baixo', cor: '#65964b', corLateral: '#5e4b38', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Rasteira' },
  { id: 'mato_alto', nome: 'Mato alto', cor: '#558742', corLateral: '#534332', altura: 0.08, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira', prop: 'arbusto', densidadeProp: 0.24, corProp: '#588c42', escalaProp: 0.60 },
  { id: 'samambaias', nome: 'Samambaias', cor: '#4d8242', corLateral: '#4c3e2f', altura: 0.06, andavel: true, detalhe: 'samambaias', categoria: 'Rasteira', prop: 'arbusto', densidadeProp: 0.32, corProp: '#4a8540', escalaProp: 0.62 },
  { id: 'campo_de_flores', nome: 'Campo de flores', cor: '#83b564', corLateral: '#6a553e', altura: 0.03, andavel: true, detalhe: 'flores', categoria: 'Rasteira', prop: 'erva_medicinal', densidadeProp: 0.58, corProp: '#58b86a', escalaProp: 0.95 },
  { id: 'arbusto', nome: 'Arbusto', cor: '#649449', corLateral: '#5b4835', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Arbustos', prop: 'arbusto', densidadeProp: 0.58, corProp: '#4c7f3b', escalaProp: 0.85 },
  { id: 'arbusto_de_frutas', nome: 'Arbusto de frutas', cor: '#67984b', corLateral: '#5b4835', altura: 0.04, andavel: true, detalhe: 'flores', categoria: 'Arbustos', prop: 'arbusto_frutas', densidadeProp: 0.86, corProp: '#3f7633', escalaProp: 1.04 },
  { id: 'moita_densa', nome: 'Moita densa', cor: '#517e3e', corLateral: '#4d3e2e', altura: 0.08, andavel: false, detalhe: 'folhagem', categoria: 'Arbustos', prop: 'arbusto', densidadeProp: 0.88, corProp: '#3e6e31', escalaProp: 1.12 },
  { id: 'bosque_ralo', nome: 'Bosque ralo', cor: '#68984c', corLateral: '#5c4936', altura: 0.05, andavel: true, detalhe: 'grama', categoria: 'Árvores', prop: 'arvore_temperada', densidadeProp: 0.30, corProp: '#5c9343', escalaProp: 0.9 },
  { id: 'bosque', nome: 'Bosque', cor: '#5c8c44', corLateral: '#544332', altura: 0.06, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_temperada', densidadeProp: 0.48, corProp: '#51863c', escalaProp: 1.0 },
  { id: 'floresta_jovem', nome: 'Floresta jovem', cor: '#598a42', corLateral: '#514030', altura: 0.06, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_temperada', densidadeProp: 0.62, corProp: '#639b48', escalaProp: 0.78 },
  { id: 'floresta', nome: 'Floresta', cor: '#497939', corLateral: '#48392b', altura: 0.08, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_temperada', densidadeProp: 0.78, corProp: '#427634', escalaProp: 1.08 },
  { id: 'floresta_densa', nome: 'Floresta densa', cor: '#3c6830', corLateral: '#3f3225', altura: 0.10, andavel: false, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_temperada', densidadeProp: 0.92, corProp: '#35662b', escalaProp: 1.24, qtdPorTile: 2 },
  { id: 'floresta_de_carvalhos', nome: 'Floresta de carvalhos', cor: '#457135', corLateral: '#443628', altura: 0.10, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_carvalho', densidadeProp: 0.78, corProp: '#4e7e36', escalaProp: 1.26 },
  { id: 'clareira_com_cogumelos', nome: 'Clareira com cogumelos', cor: '#6f9c54', corLateral: '#5c4936', altura: 0.02, andavel: true, detalhe: 'cogumelos', categoria: 'Especiais', prop: 'cogumelo', densidadeProp: 0.7, corProp: '#c95c48', escalaProp: 0.9 },
  { id: 'tronco_caido', nome: 'Tronco caído', cor: '#5f8946', corLateral: '#524130', altura: 0.04, andavel: false, detalhe: 'tronco', categoria: 'Especiais', prop: 'tronco', densidadeProp: 0.78, corProp: '#6c513a', escalaProp: 0.95 },
  { id: 'pedregulhos_no_chao', nome: 'Pedregulhos no chão', cor: '#838374', corLateral: '#646458', altura: 0.08, andavel: true, detalhe: 'pedras', categoria: 'Especiais', prop: 'pedra', densidadeProp: 0.68, corProp: '#85888c', escalaProp: 0.82 },
  { id: 'afloramento_rochoso', nome: 'Afloramento rochoso', cor: '#7d8084', corLateral: '#5c5f63', altura: 0.25, andavel: false, detalhe: 'rocha_veios', categoria: 'Especiais', prop: 'pedra_grande', densidadeProp: 0.72, corProp: '#7a7e84', escalaProp: 1.05 },
  { id: 'trilha_de_terra', nome: 'Trilha de terra', cor: '#a38763', corLateral: '#7c6548', altura: -0.02, andavel: true, detalhe: 'trilha', categoria: 'Especiais' },

  // =========================================================================
  // 3. FLORESTA TROPICAL / SELVA (7.2)
  // =========================================================================
  { id: 'terra_vermelha', nome: 'Terra vermelha', cor: '#9c563a', corLateral: '#743e29', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'lama_tropical', nome: 'Lama tropical', cor: '#5c4632', corLateral: '#423123', altura: -0.05, andavel: true, detalhe: 'lama', categoria: 'Solo', prop: 'banco_argila', densidadeProp: 0.45, corProp: '#925e40', escalaProp: 0.90 },
  { id: 'raizes_expostas', nome: 'Raízes expostas', cor: '#546b39', corLateral: '#483929', altura: 0.04, andavel: true, detalhe: 'raizes', categoria: 'Solo', prop: 'tronco', densidadeProp: 0.48, corProp: '#6b4c34', escalaProp: 0.72 },
  { id: 'grama_alta_tropical', nome: 'Grama alta tropical', cor: '#4d9c4b', corLateral: '#5d402c', altura: 0.06, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.50, corProp: '#46a34c', escalaProp: 0.78 },
  { id: 'samambaias_gigantes', nome: 'Samambaias gigantes', cor: '#3c8c44', corLateral: '#4e3727', altura: 0.08, andavel: true, detalhe: 'samambaias', categoria: 'Rasteira', prop: 'arbusto', densidadeProp: 0.45, corProp: '#338a3f', escalaProp: 0.85 },
  { id: 'folhagem_larga', nome: 'Folhagem larga', cor: '#3b8848', corLateral: '#4c3626', altura: 0.08, andavel: true, detalhe: 'folhagem', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.48, corProp: '#3c964c', escalaProp: 0.80 },
  { id: 'trepadeiras_no_chao', nome: 'Trepadeiras no chão', cor: '#438945', corLateral: '#4e3828', altura: 0.05, andavel: true, detalhe: 'trepadeiras', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.46, corProp: '#46944a', escalaProp: 0.76 },
  { id: 'flores_tropicais', nome: 'Flores tropicais', cor: '#4c984e', corLateral: '#543c2a', altura: 0.05, andavel: true, detalhe: 'flores_tropicais', categoria: 'Rasteira', prop: 'erva_medicinal', densidadeProp: 0.62, corProp: '#44b866', escalaProp: 1.05 },
  { id: 'arbusto_tropical', nome: 'Arbusto tropical', cor: '#398344', corLateral: '#4b3526', altura: 0.06, andavel: true, detalhe: 'folhagem', categoria: 'Arbustos', prop: 'arbusto_frutas', densidadeProp: 0.84, corProp: '#2b7a3a', escalaProp: 1.06 },
  { id: 'bosque_tropical', nome: 'Bosque tropical', cor: '#357e40', corLateral: '#493425', altura: 0.08, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_tropical', densidadeProp: 0.45, corProp: '#2f8540', escalaProp: 1.05 },
  { id: 'floresta_tropical', nome: 'Floresta tropical', cor: '#2b7339', corLateral: '#422f21', altura: 0.10, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_tropical', densidadeProp: 0.72, corProp: '#267839', escalaProp: 1.2 },
  { id: 'selva_fechada', nome: 'Selva fechada', cor: '#216130', corLateral: '#38281c', altura: 0.14, andavel: false, detalhe: 'trepadeiras', categoria: 'Árvores', prop: 'arvore_tropical', densidadeProp: 0.92, corProp: '#1d6931', escalaProp: 1.35, qtdPorTile: 2 },
  { id: 'dossel_alto', nome: 'Dossel alto', cor: '#1c572b', corLateral: '#332419', altura: 0.18, andavel: false, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_tropical', densidadeProp: 0.9, corProp: '#247539', escalaProp: 1.55, qtdPorTile: 2 },
  { id: 'palmeiral', nome: 'Palmeiral', cor: '#4a944a', corLateral: '#5d422e', altura: 0.06, andavel: true, detalhe: 'grama', categoria: 'Árvores', prop: 'palmeira', densidadeProp: 0.68, corProp: '#479441', escalaProp: 1.15 },
  { id: 'bambuzal', nome: 'Bambuzal', cor: '#5a9949', corLateral: '#52402d', altura: 0.08, andavel: false, detalhe: 'grama_alta', categoria: 'Árvores', prop: 'bambu', densidadeProp: 0.85, corProp: '#6aa84a', escalaProp: 1.2 },
  { id: 'clareira_de_selva', nome: 'Clareira de selva', cor: '#5ea452', corLateral: '#5c412d', altura: 0.02, andavel: true, detalhe: 'flores_tropicais', categoria: 'Especiais', prop: 'erva_medicinal', densidadeProp: 0.56, corProp: '#4eb564', escalaProp: 0.98 },
  { id: 'tronco_coberto_de_musgo', nome: 'Tronco coberto de musgo', cor: '#3c773c', corLateral: '#443223', altura: 0.05, andavel: false, detalhe: 'tronco', categoria: 'Especiais', prop: 'tronco', densidadeProp: 0.78, corProp: '#4e633a', escalaProp: 1.0 },
  { id: 'pedra_coberta_de_musgo', nome: 'Pedra coberta de musgo', cor: '#5f7857', corLateral: '#485942', altura: 0.14, andavel: false, detalhe: 'musgo', categoria: 'Especiais', prop: 'pedra', densidadeProp: 0.75, corProp: '#647d5a', escalaProp: 0.95 },
  { id: 'poca_de_lama', nome: 'Poça de lama', cor: '#564734', corLateral: '#3e3224', altura: -0.08, andavel: true, detalhe: 'pocas', categoria: 'Especiais', prop: 'banco_argila', densidadeProp: 0.56, corProp: '#8e6243', escalaProp: 0.95 },
  { id: 'ruina_coberta_de_vegetacao', nome: 'Ruína coberta de vegetação', cor: '#6d7a64', corLateral: '#525c4b', altura: 0.18, andavel: false, detalhe: 'ruina', categoria: 'Especiais', prop: 'ruina', densidadeProp: 0.95, corProp: '#7e8474', escalaProp: 1.15 },

  // =========================================================================
  // 4. SAVANA (7.3)
  // =========================================================================
  { id: 'terra_ocre', nome: 'Terra ocre', cor: '#bd9053', corLateral: '#946e3c', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'terra_rachada', nome: 'Terra rachada', cor: '#ba8f5e', corLateral: '#916d44', altura: -0.02, andavel: true, detalhe: 'rachaduras', categoria: 'Solo' },
  { id: 'terra_vermelha_seca', nome: 'Terra vermelha seca', cor: '#b46f48', corLateral: '#8a5233', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'grama_seca_baixa', nome: 'Grama seca baixa', cor: '#c3b25d', corLateral: '#947343', altura: 0.02, andavel: true, detalhe: 'grama', categoria: 'Rasteira' },
  { id: 'grama_seca_alta', nome: 'Grama seca alta', cor: '#b8a54e', corLateral: '#8c6c3e', altura: 0.05, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira' },
  { id: 'capim_dourado', nome: 'Capim dourado', cor: '#d1b95c', corLateral: '#9c7946', altura: 0.06, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.24, corProp: '#d4ba55', escalaProp: 0.7 },
  { id: 'mato_seco', nome: 'Mato seco', cor: '#ad9c57', corLateral: '#876940', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Rasteira' },
  { id: 'tufos_de_capim', nome: 'Tufos de capim', cor: '#bfab5e', corLateral: '#917042', altura: 0.03, andavel: true, detalhe: 'grama', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.16, corProp: '#bfa650', escalaProp: 0.58 },
  { id: 'campo_de_flores_secas', nome: 'Campo de flores secas', cor: '#c8b461', corLateral: '#967444', altura: 0.03, andavel: true, detalhe: 'flores_secas', categoria: 'Rasteira', prop: 'erva_medicinal', densidadeProp: 0.50, corProp: '#9ab054', escalaProp: 0.90 },
  { id: 'arbusto_espinhoso', nome: 'Arbusto espinhoso', cor: '#a4954f', corLateral: '#80643d', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Arbustos', prop: 'arbusto', densidadeProp: 0.48, corProp: '#858042', escalaProp: 0.78 },
  { id: 'moita_seca', nome: 'Moita seca', cor: '#9f8f4d', corLateral: '#7c603a', altura: 0.05, andavel: true, detalhe: 'grama', categoria: 'Arbustos', prop: 'arbusto', densidadeProp: 0.55, corProp: '#948844', escalaProp: 0.85 },
  { id: 'arvore_isolada', nome: 'Árvore isolada', cor: '#bfb059', corLateral: '#907041', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Árvores', prop: 'acacia', densidadeProp: 0.32, corProp: '#839142', escalaProp: 1.05 },
  { id: 'bosque_ralo_de_acacias', nome: 'Bosque ralo de acácias', cor: '#b2a650', corLateral: '#86693d', altura: 0.05, andavel: true, detalhe: 'grama', categoria: 'Árvores', prop: 'acacia', densidadeProp: 0.52, corProp: '#7c8d3e', escalaProp: 1.15 },
  { id: 'baoba_isolado', nome: 'Baobá isolado', cor: '#c0ae5a', corLateral: '#906f40', altura: 0.08, andavel: false, detalhe: 'grama', categoria: 'Árvores', prop: 'baoba', densidadeProp: 0.72, corProp: '#6d823b', escalaProp: 1.4 },
  { id: 'mata_ciliar', nome: 'Mata ciliar', cor: '#7d9e4d', corLateral: '#6b5336', altura: 0.06, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'arvore_temperada', densidadeProp: 0.52, corProp: '#6c9642', escalaProp: 0.92 },
  { id: 'formigueiro_gigante', nome: 'Formigueiro gigante', cor: '#b87a4b', corLateral: '#8d5b36', altura: 0.16, andavel: false, detalhe: 'formigueiro', categoria: 'Especiais', prop: 'mesa_rocha', densidadeProp: 0.65, corProp: '#b56e40', escalaProp: 0.55 },
  { id: 'poca_sazonal', nome: 'Poça sazonal', cor: '#8e9670', corLateral: '#6b6f51', altura: -0.08, andavel: true, detalhe: 'pocas', categoria: 'Especiais', prop: 'banco_argila', densidadeProp: 0.52, corProp: '#987250', escalaProp: 0.90 },
  { id: 'osso_no_chao', nome: 'Osso no chão', cor: '#c4b068', corLateral: '#937345', altura: 0.0, andavel: true, detalhe: 'osso', categoria: 'Especiais' },
  { id: 'trilha_de_animais', nome: 'Trilha de animais', cor: '#ba9a66', corLateral: '#8e7348', altura: -0.02, andavel: true, detalhe: 'trilha', categoria: 'Especiais' },

  // =========================================================================
  // 5. DESERTO / TERRAS ÁRIDAS (7.4)
  // =========================================================================
  { id: 'areia_clara', nome: 'Areia clara', cor: '#ead9ae', corLateral: '#c7b487', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'areia_dourada', nome: 'Areia dourada', cor: '#e2c27e', corLateral: '#be9d5b', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'areia_vermelha', nome: 'Areia vermelha', cor: '#d18b5d', corLateral: '#a86a42', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'areia_compactada', nome: 'Areia compactada', cor: '#d4be8e', corLateral: '#b09a6c', altura: -0.02, andavel: true, detalhe: 'liso', categoria: 'Solo' },
  { id: 'terra_salgada', nome: 'Terra salgada', cor: '#e3e0d5', corLateral: '#bfbcb0', altura: -0.04, andavel: true, detalhe: 'sal', categoria: 'Solo' },
  { id: 'argila_seca', nome: 'Argila seca', cor: '#c39068', corLateral: '#996d4b', altura: -0.02, andavel: true, detalhe: 'rachaduras', categoria: 'Solo', prop: 'banco_argila', densidadeProp: 0.65, corProp: '#c9885e', escalaProp: 1.05 },
  { id: 'duna_baixa', nome: 'Duna baixa', cor: '#e6c989', corLateral: '#c2a467', altura: 0.22, andavel: true, detalhe: 'duna_ondas', categoria: 'Dunas' },
  { id: 'duna_alta', nome: 'Duna alta', cor: '#ebd093', corLateral: '#c7ab70', altura: 0.55, andavel: true, detalhe: 'duna_ondas', categoria: 'Dunas' },
  { id: 'crista_de_duna', nome: 'Crista de duna', cor: '#f0d89f', corLateral: '#ccb27b', altura: 0.78, andavel: true, detalhe: 'duna_ondas', categoria: 'Dunas' },
  { id: 'vale_entre_dunas', nome: 'Vale entre dunas', cor: '#d5b777', corLateral: '#b09358', altura: -0.10, andavel: true, detalhe: 'grao', categoria: 'Dunas' },
  { id: 'cascalho', nome: 'Cascalho', cor: '#b9aa8e', corLateral: '#94866d', altura: 0.02, andavel: true, detalhe: 'cascalho', categoria: 'Rocha', prop: 'pedra', densidadeProp: 0.42, corProp: '#aba08a', escalaProp: 0.56 },
  { id: 'pedras_soltas', nome: 'Pedras soltas', cor: '#c4ae86', corLateral: '#9d8964', altura: 0.04, andavel: true, detalhe: 'pedras', categoria: 'Rocha', prop: 'pedra', densidadeProp: 0.36, corProp: '#b89a70', escalaProp: 0.6 },
  { id: 'terreno_rochoso', nome: 'Terreno rochoso', cor: '#b89672', corLateral: '#917353', altura: 0.14, andavel: true, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'pedra', densidadeProp: 0.48, corProp: '#ad845e', escalaProp: 0.85 },
  { id: 'mesa_de_arenito', nome: 'Mesa de arenito', cor: '#c27b50', corLateral: '#965a36', altura: 0.85, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'mesa_rocha', densidadeProp: 0.72, corProp: '#bd754a', escalaProp: 1.25 },
  { id: 'rocha_erodida', nome: 'Rocha erodida', cor: '#c48c60', corLateral: '#9a6a44', altura: 0.38, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'pedra_grande', densidadeProp: 0.62, corProp: '#ba8256', escalaProp: 1.0 },
  { id: 'arbusto_seco', nome: 'Arbusto seco', cor: '#ccb47b', corLateral: '#a68f5c', altura: 0.02, andavel: true, detalhe: 'grao', categoria: 'Vegetação', prop: 'arbusto', densidadeProp: 0.38, corProp: '#8e844e', escalaProp: 0.62 },
  { id: 'cacto_isolado', nome: 'Cacto isolado', cor: '#dfc180', corLateral: '#b99c5f', altura: 0.02, andavel: true, detalhe: 'grao', categoria: 'Vegetação', prop: 'cacto', densidadeProp: 0.55, corProp: '#5d8e52', escalaProp: 0.95 },
  { id: 'cactos_agrupados', nome: 'Cactos agrupados', cor: '#d7b878', corLateral: '#b19458', altura: 0.04, andavel: false, detalhe: 'grao', categoria: 'Vegetação', prop: 'cacto', densidadeProp: 0.85, corProp: '#54854a', escalaProp: 1.0, qtdPorTile: 2 },
  { id: 'palmeira_de_oasis', nome: 'Palmeira de oásis', cor: '#95b26a', corLateral: '#8c7a52', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Vegetação', prop: 'palmeira', densidadeProp: 0.78, corProp: '#519948', escalaProp: 1.15 },
  { id: 'oasis_agua_rasa', nome: 'Água rasa de oásis', cor: '#4cc2bd', corLateral: '#369490', altura: -0.14, andavel: false, detalhe: 'agua', categoria: 'Especiais', ehAgua: true, camadaAgua: 'oasis' },
  { id: 'oasis_vegetacao_ao_redor', nome: 'Vegetação de oásis', cor: '#76a85c', corLateral: '#8c7b54', altura: 0.02, andavel: true, detalhe: 'grama_alta', categoria: 'Especiais', prop: 'arbusto', densidadeProp: 0.35, corProp: '#589444', escalaProp: 0.7 },

  // =========================================================================
  // 6. PLANÍCIE / CAMPOS (7.5)
  // =========================================================================
  { id: 'terra_arada_natural', nome: 'Terra arada natural', cor: '#806144', corLateral: '#604831', altura: 0.0, andavel: true, detalhe: 'arado', categoria: 'Solo' },
  { id: 'trevo', nome: 'Campo de trevo', cor: '#77ad5c', corLateral: '#66513b', altura: 0.03, andavel: true, detalhe: 'trevo', categoria: 'Rasteira', prop: 'erva_medicinal', densidadeProp: 0.45, corProp: '#62b85c', escalaProp: 0.85 },
  { id: 'campo_de_flores_silvestres', nome: 'Flores silvestres', cor: '#88ba66', corLateral: '#6b563f', altura: 0.04, andavel: true, detalhe: 'flores', categoria: 'Rasteira', prop: 'erva_medicinal', densidadeProp: 0.58, corProp: '#5ec26e', escalaProp: 0.95 },
  { id: 'capim_ondulante', nome: 'Capim ondulante', cor: '#92bc61', corLateral: '#735c43', altura: 0.06, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.16, corProp: '#8ab858', escalaProp: 0.62 },
  { id: 'moita', nome: 'Moita', cor: '#6c9d50', corLateral: '#5d4a36', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Arbustos', prop: 'arbusto', densidadeProp: 0.52, corProp: '#548940', escalaProp: 0.8 },
  { id: 'arvore_solitaria', nome: 'Árvore solitária', cor: '#7cae5d', corLateral: '#68533d', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Árvores', prop: 'arvore_carvalho', densidadeProp: 0.42, corProp: '#5a9142', escalaProp: 1.15 },
  { id: 'pedra_isolada', nome: 'Pedra isolada', cor: '#82a765', corLateral: '#67533d', altura: 0.04, andavel: true, detalhe: 'pedras', categoria: 'Especiais', prop: 'pedra', densidadeProp: 0.52, corProp: '#8e9296', escalaProp: 0.72 },
  { id: 'toca_de_animal', nome: 'Toca de animal', cor: '#7ea259', corLateral: '#634f39', altura: -0.02, andavel: true, detalhe: 'toca', categoria: 'Especiais' },

  // =========================================================================
  // 7. PÂNTANO (7.6)
  // =========================================================================
  { id: 'lama_densa', nome: 'Lama densa', cor: '#4d4635', corLateral: '#363124', altura: -0.06, andavel: true, detalhe: 'lama', categoria: 'Solo', prop: 'banco_argila', densidadeProp: 0.42, corProp: '#846548', escalaProp: 0.92 },
  { id: 'lama_com_pocas', nome: 'Lama com poças', cor: '#4b4e3c', corLateral: '#35382a', altura: -0.08, andavel: true, detalhe: 'pocas', categoria: 'Solo', prop: 'banco_argila', densidadeProp: 0.42, corProp: '#88684a', escalaProp: 0.90 },
  { id: 'turfa', nome: 'Turfa', cor: '#453b2d', corLateral: '#30291e', altura: -0.03, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'terra_encharcada', nome: 'Terra encharcada', cor: '#56553e', corLateral: '#3d3c2b', altura: -0.04, andavel: true, detalhe: 'lama', categoria: 'Solo', prop: 'banco_argila', densidadeProp: 0.42, corProp: '#8e6b4c', escalaProp: 0.88 },
  { id: 'agua_rasa_estagnada', nome: 'Água rasa estagnada', cor: '#4b6b59', corLateral: '#354d3f', altura: -0.14, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'pantano' },
  { id: 'agua_rasa_com_algas', nome: 'Água rasa com algas', cor: '#4f7351', corLateral: '#385239', altura: -0.14, andavel: false, detalhe: 'algas', categoria: 'Água', ehAgua: true, camadaAgua: 'pantano' },
  { id: 'agua_escura_profunda', nome: 'Água escura profunda', cor: '#2e4940', corLateral: '#20332d', altura: -0.32, andavel: false, detalhe: 'agua', categoria: 'Água', ehAgua: true, camadaAgua: 'pantano' },
  { id: 'grama_umida', nome: 'Grama úmida', cor: '#587849', corLateral: '#404531', altura: 0.0, andavel: true, detalhe: 'grama', categoria: 'Rasteira' },
  { id: 'junco', nome: 'Junco', cor: '#53734a', corLateral: '#3b422e', altura: -0.02, andavel: true, detalhe: 'juncos', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.72, corProp: '#5e7e46', escalaProp: 1.05 },
  { id: 'taboa', nome: 'Taboa', cor: '#4f6e49', corLateral: '#383f2d', altura: -0.02, andavel: true, detalhe: 'juncos', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.8, corProp: '#6b7e44', escalaProp: 1.18 },
  { id: 'mato_alagado', nome: 'Mato alagado', cor: '#4d6c4d', corLateral: '#364131', altura: -0.05, andavel: true, detalhe: 'pocas', categoria: 'Rasteira' },
  { id: 'musgo_espesso', nome: 'Musgo espesso', cor: '#577a42', corLateral: '#3f472e', altura: 0.04, andavel: true, detalhe: 'musgo', categoria: 'Rasteira', prop: 'erva_medicinal', densidadeProp: 0.48, corProp: '#4e9e5c', escalaProp: 0.88 },
  { id: 'vitorias_regias_pantano', nome: 'Vitórias-régias do pântano', cor: '#476b53', corLateral: '#314c3a', altura: -0.14, andavel: false, detalhe: 'vitorias_regias', categoria: 'Rasteira', ehAgua: true, camadaAgua: 'pantano', prop: 'vitoria_regia', densidadeProp: 0.75, corProp: '#4f8248', escalaProp: 1.05 },
  { id: 'arbusto_alagado', nome: 'Arbusto alagado', cor: '#4a6846', corLateral: '#343c2c', altura: -0.02, andavel: true, detalhe: 'folhagem', categoria: 'Arbustos', prop: 'arbusto', densidadeProp: 0.58, corProp: '#43643d', escalaProp: 0.88 },
  { id: 'moita_de_mangue', nome: 'Moita de mangue', cor: '#426042', corLateral: '#2e3829', altura: 0.0, andavel: false, detalhe: 'raizes', categoria: 'Arbustos', prop: 'arbusto', densidadeProp: 0.78, corProp: '#3a5c38', escalaProp: 1.05 },
  { id: 'bosque_alagado', nome: 'Bosque alagado', cor: '#435f42', corLateral: '#2f3728', altura: 0.0, andavel: true, detalhe: 'pocas', categoria: 'Árvores', prop: 'cipreste', densidadeProp: 0.45, corProp: '#4b6d43', escalaProp: 1.05 },
  { id: 'floresta_de_cipreste', nome: 'Floresta de ciprestes', cor: '#3c573c', corLateral: '#2a3224', altura: 0.04, andavel: true, detalhe: 'musgo', categoria: 'Árvores', prop: 'cipreste', densidadeProp: 0.72, corProp: '#45683e', escalaProp: 1.25 },
  { id: 'floresta_alagada_densa', nome: 'Floresta alagada densa', cor: '#334d36', corLateral: '#242c20', altura: 0.04, andavel: false, detalhe: 'raizes', categoria: 'Árvores', prop: 'cipreste', densidadeProp: 0.88, corProp: '#3c5e36', escalaProp: 1.32, qtdPorTile: 2 },
  { id: 'arvore_morta_em_pe', nome: 'Árvore morta em pé', cor: '#535643', corLateral: '#3b3c2e', altura: 0.02, andavel: false, detalhe: 'lama', categoria: 'Árvores', prop: 'arvore_morta', densidadeProp: 0.65, corProp: '#6e6559', escalaProp: 1.1 },
  { id: 'tronco_podre', nome: 'Tronco podre', cor: '#504e3b', corLateral: '#383628', altura: 0.0, andavel: false, detalhe: 'tronco', categoria: 'Especiais', prop: 'tronco', densidadeProp: 0.78, corProp: '#574c3b', escalaProp: 0.95 },
  { id: 'neblina_baixa', nome: 'Baixada enevoada', cor: '#5c7260', corLateral: '#414f43', altura: -0.04, andavel: true, detalhe: 'neblina', categoria: 'Especiais' },
  { id: 'ilhota_de_terra', nome: 'Ilhota de terra', cor: '#656948', corLateral: '#494b33', altura: 0.14, andavel: true, detalhe: 'grama', categoria: 'Especiais' },
  { id: 'cogumelos_gigantes', nome: 'Cogumelos gigantes', cor: '#4d6245', corLateral: '#364430', altura: 0.04, andavel: false, detalhe: 'cogumelos', categoria: 'Especiais', prop: 'cogumelo', densidadeProp: 0.78, corProp: '#8f6b9e', escalaProp: 1.38 },

  // =========================================================================
  // 8. TAIGA / FLORESTA DE PINHEIROS (7.7)
  // =========================================================================
  { id: 'terra_fertil_fria', nome: 'Terra fértil fria', cor: '#5c5347', corLateral: '#433c33', altura: 0.0, andavel: true, detalhe: 'grao', categoria: 'Solo' },
  { id: 'terra_congelada', nome: 'Terra congelada', cor: '#7d888f', corLateral: '#5d666c', altura: 0.0, andavel: true, detalhe: 'gelo', categoria: 'Solo' },
  { id: 'agulhas_de_pinheiro', nome: 'Agulhas de pinheiro', cor: '#7b5f43', corLateral: '#5c4630', altura: 0.02, andavel: true, detalhe: 'agulhas', categoria: 'Solo' },
  { id: 'lama_gelada', nome: 'Lama gelada', cor: '#646b6e', corLateral: '#494f52', altura: -0.03, andavel: true, detalhe: 'lama', categoria: 'Solo' },
  { id: 'grama_baixa_fria', nome: 'Grama baixa fria', cor: '#63896b', corLateral: '#53574f', altura: 0.02, andavel: true, detalhe: 'grama', categoria: 'Rasteira' },
  { id: 'grama_alta_fria', nome: 'Grama alta fria', cor: '#587d62', corLateral: '#4c5048', altura: 0.05, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.42, corProp: '#558762', escalaProp: 0.70 },
  { id: 'mato_alto_seco', nome: 'Mato alto seco', cor: '#788463', corLateral: '#5b5b49', altura: 0.05, andavel: true, detalhe: 'grama_alta', categoria: 'Rasteira', prop: 'junco', densidadeProp: 0.40, corProp: '#858e5e', escalaProp: 0.68 },
  { id: 'musgo', nome: 'Musgo boreal', cor: '#5c8258', corLateral: '#4a5244', altura: 0.03, andavel: true, detalhe: 'musgo', categoria: 'Rasteira', prop: 'erva_medicinal', densidadeProp: 0.44, corProp: '#54a664', escalaProp: 0.82 },
  { id: 'liquen', nome: 'Líquen', cor: '#8ba18d', corLateral: '#677568', altura: 0.02, andavel: true, detalhe: 'liquen', categoria: 'Rasteira' },
  { id: 'mirtilos_silvestres', nome: 'Mirtilos silvestres', cor: '#5f8468', corLateral: '#4f544b', altura: 0.04, andavel: true, detalhe: 'mirtilos', categoria: 'Rasteira', prop: 'arbusto_frutas', densidadeProp: 0.72, corProp: '#3f6850', escalaProp: 0.90 },
  { id: 'arbusto_de_zimbro', nome: 'Arbusto de zimbro', cor: '#4f735a', corLateral: '#454a43', altura: 0.04, andavel: true, detalhe: 'agulhas', categoria: 'Arbustos', prop: 'arbusto_frutas', densidadeProp: 0.78, corProp: '#365e4a', escalaProp: 0.98 },
  { id: 'bosque_de_pinheiros_ralo', nome: 'Bosque de pinheiros ralo', cor: '#5b7e62', corLateral: '#4e4f47', altura: 0.04, andavel: true, detalhe: 'agulhas', categoria: 'Árvores', prop: 'pinheiro', densidadeProp: 0.36, corProp: '#335c47', escalaProp: 0.98 },
  { id: 'bosque_de_pinheiros', nome: 'Bosque de pinheiros', cor: '#517357', corLateral: '#47473f', altura: 0.06, andavel: true, detalhe: 'agulhas', categoria: 'Árvores', prop: 'pinheiro', densidadeProp: 0.56, corProp: '#2c5340', escalaProp: 1.08 },
  { id: 'floresta_de_pinheiros', nome: 'Floresta de pinheiros', cor: '#43644c', corLateral: '#3f4039', altura: 0.08, andavel: true, detalhe: 'agulhas', categoria: 'Árvores', prop: 'pinheiro', densidadeProp: 0.78, corProp: '#264b3a', escalaProp: 1.18 },
  { id: 'floresta_densa_de_abetos', nome: 'Floresta densa de abetos', cor: '#395744', corLateral: '#373934', altura: 0.10, andavel: false, detalhe: 'agulhas', categoria: 'Árvores', prop: 'pinheiro_neve', densidadeProp: 0.9, corProp: '#244637', escalaProp: 1.3, qtdPorTile: 2 },
  { id: 'floresta_de_betulas', nome: 'Floresta de bétulas', cor: '#6c8c62', corLateral: '#575245', altura: 0.06, andavel: true, detalhe: 'folhagem', categoria: 'Árvores', prop: 'betula', densidadeProp: 0.65, corProp: '#9bb356', escalaProp: 1.05 },
  { id: 'neve_rala', nome: 'Neve rala', cor: '#c8d6dc', corLateral: '#8e9ca3', altura: 0.06, andavel: true, detalhe: 'neve', categoria: 'Neve' },
  { id: 'neve_acumulada', nome: 'Neve acumulada', cor: '#e3ecf0', corLateral: '#a9b7be', altura: 0.16, andavel: true, detalhe: 'neve', categoria: 'Neve', prop: 'pinheiro_neve', densidadeProp: 0.22, corProp: '#2b5040', escalaProp: 1.05 },
  { id: 'gelo_fino', nome: 'Gelo fino', cor: '#b4d3e0', corLateral: '#82a3b2', altura: 0.02, andavel: true, detalhe: 'gelo', categoria: 'Neve' },
  { id: 'toca_de_urso', nome: 'Toca de urso', cor: '#5a605d', corLateral: '#424744', altura: 0.2, andavel: false, detalhe: 'caverna', categoria: 'Especiais', prop: 'pedra_grande', densidadeProp: 0.85, corProp: '#6a6f75', escalaProp: 1.1 },

  // =========================================================================
  // 9. MONTANHA ROCHOSA ROXA (7.8) — paleta ametista/ardósia refinada
  // =========================================================================
  { id: 'terra_rochosa', nome: 'Terra rochosa', cor: '#6e6473', corLateral: '#524957', altura: 0.06, andavel: true, detalhe: 'cascalho', categoria: 'Encosta', prop: 'pedra', densidadeProp: 0.42, corProp: '#7a6f82', escalaProp: 0.58 },
  { id: 'cascalho_roxo', nome: 'Cascalho roxo', cor: '#7d6c87', corLateral: '#5d4f66', altura: 0.08, andavel: true, detalhe: 'cascalho', categoria: 'Encosta', prop: 'pedra', densidadeProp: 0.45, corProp: '#83728f', escalaProp: 0.58 },
  { id: 'pedregulhos_pequenos', nome: 'Pedregulhos pequenos', cor: '#766782', corLateral: '#574b61', altura: 0.12, andavel: true, detalhe: 'pedras', categoria: 'Encosta', prop: 'pedra', densidadeProp: 0.55, corProp: '#7b6a8a', escalaProp: 0.68 },
  { id: 'pedregulhos_grandes', nome: 'Pedregulhos grandes', cor: '#6c5c78', corLateral: '#4f4259', altura: 0.22, andavel: false, detalhe: 'pedras', categoria: 'Encosta', prop: 'pedra_grande', densidadeProp: 0.72, corProp: '#705e80', escalaProp: 1.08 },
  { id: 'terreno_rochoso_ingreme', nome: 'Terreno rochoso íngreme', cor: '#61516e', corLateral: '#463952', altura: 0.28, andavel: false, detalhe: 'rocha_veios', categoria: 'Encosta', prop: 'pedra_grande', densidadeProp: 0.45, corProp: '#6c5a7a', escalaProp: 0.85 },
  { id: 'encosta_de_pedra_solta', nome: 'Encosta de pedra solta', cor: '#73617f', corLateral: '#54465e', altura: 0.16, andavel: true, detalhe: 'cascalho', categoria: 'Encosta', prop: 'pedra', densidadeProp: 0.4, corProp: '#7a6887', escalaProp: 0.62 },
  { id: 'talude_de_erosao', nome: 'Talude de erosão', cor: '#685970', corLateral: '#4c4052', altura: 0.10, andavel: true, detalhe: 'rachaduras', categoria: 'Encosta' },
  { id: 'rocha_roxa_lisa', nome: 'Rocha roxa lisa', cor: '#6f5b7e', corLateral: '#50405c', altura: 0.18, andavel: true, detalhe: 'liso', categoria: 'Rocha' },
  { id: 'rocha_roxa_rachada', nome: 'Rocha roxa rachada', cor: '#645173', corLateral: '#483954', altura: 0.22, andavel: true, detalhe: 'rachaduras', categoria: 'Rocha', prop: 'veio_minerio', densidadeProp: 0.48, corProp: '#725d82', escalaProp: 0.86 },
  { id: 'rocha_escura', nome: 'Rocha escura', cor: '#4d4159', corLateral: '#362c40', altura: 0.28, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'veio_minerio', densidadeProp: 0.52, corProp: '#635670', escalaProp: 0.92 },
  { id: 'rocha_com_veios', nome: 'Rocha com veios', cor: '#69567a', corLateral: '#4b3c59', altura: 0.24, andavel: true, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'veio_minerio', densidadeProp: 0.65, corProp: '#7a668a', escalaProp: 0.92 },
  { id: 'bloco_de_rocha', nome: 'Bloco de rocha', cor: '#5d4b6c', corLateral: '#42344f', altura: 0.48, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'mesa_rocha', densidadeProp: 0.65, corProp: '#665378', escalaProp: 0.9 },
  { id: 'pico_rochoso', nome: 'Pico rochoso', cor: '#7d698c', corLateral: '#594966', altura: 0.85, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'mesa_rocha', densidadeProp: 0.58, corProp: '#857096', escalaProp: 1.2 },
  { id: 'crista_rochosa', nome: 'Crista rochosa', cor: '#756185', corLateral: '#534361', altura: 0.62, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha' },
  { id: 'penhasco', nome: 'Penhasco', cor: '#554463', corLateral: '#3c2e47', altura: 0.42, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha' },
  { id: 'parede_de_penhasco', nome: 'Parede de penhasco', cor: '#473954', corLateral: '#31263b', altura: 0.52, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha' },
  { id: 'grama_alpina', nome: 'Grama alpina', cor: '#6f856b', corLateral: '#584e5e', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Vegetação' },
  { id: 'mato_rasteiro_de_altitude', nome: 'Mato rasteiro de altitude', cor: '#6b7766', corLateral: '#544a59', altura: 0.04, andavel: true, detalhe: 'grama', categoria: 'Vegetação' },
  { id: 'liquen_roxo', nome: 'Líquen roxo', cor: '#8c729c', corLateral: '#644f73', altura: 0.06, andavel: true, detalhe: 'liquen', categoria: 'Vegetação' },
  { id: 'musgo_de_pedra', nome: 'Musgo de pedra', cor: '#697468', corLateral: '#4f4657', altura: 0.08, andavel: true, detalhe: 'musgo', categoria: 'Vegetação' },
  { id: 'arbusto_de_altitude', nome: 'Arbusto de altitude', cor: '#62735f', corLateral: '#4e4554', altura: 0.06, andavel: true, detalhe: 'grama', categoria: 'Vegetação', prop: 'arbusto', densidadeProp: 0.42, corProp: '#556e57', escalaProp: 0.65 },
  { id: 'pinheiro_anao', nome: 'Pinheiro-anão', cor: '#5d6e5e', corLateral: '#4a4152', altura: 0.08, andavel: true, detalhe: 'agulhas', categoria: 'Vegetação', prop: 'pinheiro', densidadeProp: 0.48, corProp: '#3d5e4d', escalaProp: 0.68 },
  { id: 'cristal_roxo', nome: 'Cristal roxo', cor: '#7d6296', corLateral: '#554169', altura: 0.26, andavel: false, detalhe: 'cristal', categoria: 'Especiais', prop: 'cristal', densidadeProp: 0.92, corProp: '#c28cf0', escalaProp: 1.15 },
  { id: 'veio_de_minerio', nome: 'Veio de minério', cor: '#615370', corLateral: '#443952', altura: 0.24, andavel: true, detalhe: 'minerio', categoria: 'Especiais', prop: 'veio_minerio', densidadeProp: 0.88, corProp: '#887294', escalaProp: 1.05 },
  { id: 'caverna_entrada', nome: 'Entrada de caverna', cor: '#3c3147', corLateral: '#292030', altura: 0.24, andavel: false, detalhe: 'caverna', categoria: 'Especiais', prop: 'pedra_grande', densidadeProp: 0.72, corProp: '#4a3b5c', escalaProp: 1.05 },
  { id: 'mirante_plano', nome: 'Mirante plano', cor: '#837091', corLateral: '#5e4e6b', altura: 0.14, andavel: true, detalhe: 'liso', categoria: 'Especiais' },
  { id: 'neve_no_pico', nome: 'Neve no pico', cor: '#e5e6f0', corLateral: '#867896', altura: 0.42, andavel: true, detalhe: 'neve', categoria: 'Especiais' },
  { id: 'gelo_de_altitude', nome: 'Gelo de altitude', cor: '#c3d0e6', corLateral: '#736f8c', altura: 0.36, andavel: true, detalhe: 'gelo', categoria: 'Especiais' },

  // =========================================================================
  // 10. COSTA E DUNAS (7.9)
  // =========================================================================
  { id: 'areia_umida', nome: 'Areia úmida', cor: '#cbb788', corLateral: '#a89568', altura: -0.02, andavel: true, detalhe: 'grao', categoria: 'Areia' },
  { id: 'areia_com_conchas', nome: 'Areia com conchas', cor: '#e7d7ab', corLateral: '#c5b488', altura: 0.0, andavel: true, detalhe: 'areia_conchas', categoria: 'Areia', prop: 'conchas', densidadeProp: 0.72, corProp: '#f2dec2', escalaProp: 1.05 },
  { id: 'areia_com_algas_secas', nome: 'Areia com algas secas', cor: '#d1c290', corLateral: '#ad9e70', altura: 0.0, andavel: true, detalhe: 'algas', categoria: 'Areia' },
  { id: 'duna_com_capim', nome: 'Duna com capim', cor: '#decb8e', corLateral: '#baa66d', altura: 0.24, andavel: true, detalhe: 'grama', categoria: 'Dunas', prop: 'junco', densidadeProp: 0.36, corProp: '#8ba35c', escalaProp: 0.68 },
  { id: 'capim_de_duna', nome: 'Capim de duna', cor: '#d7c88a', corLateral: '#b3a36a', altura: 0.06, andavel: true, detalhe: 'grama', categoria: 'Vegetação', prop: 'junco', densidadeProp: 0.42, corProp: '#8da65d', escalaProp: 0.72 },
  { id: 'mato_de_restinga', nome: 'Mato de restinga', cor: '#a8b072', corLateral: '#94865c', altura: 0.06, andavel: true, detalhe: 'grama_alta', categoria: 'Vegetação', prop: 'junco', densidadeProp: 0.45, corProp: '#8ba35e', escalaProp: 0.74 },
  { id: 'arbusto_costeiro', nome: 'Arbusto costeiro', cor: '#b4b578', corLateral: '#96875e', altura: 0.06, andavel: true, detalhe: 'grama', categoria: 'Vegetação', prop: 'arbusto', densidadeProp: 0.48, corProp: '#6c9054', escalaProp: 0.78 },
  { id: 'coqueiral', nome: 'Coqueiral', cor: '#d9c990', corLateral: '#b5a46f', altura: 0.04, andavel: true, detalhe: 'grao', categoria: 'Vegetação', prop: 'palmeira', densidadeProp: 0.56, corProp: '#5b9e4b', escalaProp: 1.08 },
  { id: 'restinga_densa', nome: 'Restinga densa', cor: '#839e5d', corLateral: '#7e7351', altura: 0.10, andavel: false, detalhe: 'folhagem', categoria: 'Vegetação', prop: 'arbusto', densidadeProp: 0.82, corProp: '#588246', escalaProp: 1.02 },
  { id: 'mangue_ralo', nome: 'Mangue ralo', cor: '#6f7e55', corLateral: '#53583c', altura: -0.02, andavel: true, detalhe: 'raizes', categoria: 'Vegetação', prop: 'cipreste', densidadeProp: 0.36, corProp: '#4e7545', escalaProp: 0.8 },
  { id: 'pedregulhos_de_praia', nome: 'Pedregulhos de praia', cor: '#c5bc9e', corLateral: '#9e967b', altura: 0.04, andavel: true, detalhe: 'pedras', categoria: 'Rocha', prop: 'pedra', densidadeProp: 0.42, corProp: '#9e9c95', escalaProp: 0.6 },
  { id: 'costao_rochoso', nome: 'Costão rochoso', cor: '#85898d', corLateral: '#62666a', altura: 0.38, andavel: false, detalhe: 'rocha_veios', categoria: 'Rocha', prop: 'pedra_grande', densidadeProp: 0.62, corProp: '#7b8085', escalaProp: 1.05 },
  { id: 'tronco_de_deriva', nome: 'Tronco de deriva', cor: '#d8c99c', corLateral: '#b4a57b', altura: 0.04, andavel: false, detalhe: 'tronco', categoria: 'Especiais', prop: 'tronco', densidadeProp: 0.78, corProp: '#a89a84', escalaProp: 0.88 },
  { id: 'poca_de_mare_seca', nome: 'Poça de maré seca', cor: '#bdb495', corLateral: '#989074', altura: -0.06, andavel: true, detalhe: 'pocas', categoria: 'Especiais', prop: 'conchas', densidadeProp: 0.65, corProp: '#e8d4b8', escalaProp: 0.95 },
  { id: 'trilha_de_praia', nome: 'Trilha de praia', cor: '#dfd0a2', corLateral: '#bbac80', altura: -0.02, andavel: true, detalhe: 'trilha', categoria: 'Especiais' },
  { id: 'ninho_de_aves', nome: 'Ninho de aves', cor: '#e2d2a3', corLateral: '#beae81', altura: 0.04, andavel: true, detalhe: 'ninho', categoria: 'Especiais' },
];

/** Lista ordenada de todos os tiles, indexada por tile.indice. */
export const LISTA_TILES: DefinicaoTile[] = DEFINICOES_BASE.map((def, indice) => ({
  ...def,
  indice,
  corBorda: ajustarLuminosidadeHex(def.cor, 0.82),
  corLateralFinal: def.corLateral ?? ajustarLuminosidadeHex(def.cor, 0.72),
}));

/** Mapa de acesso rápido por ID textual do tile. */
export const TILES: Record<string, DefinicaoTile> = Object.fromEntries(
  LISTA_TILES.map((t) => [t.id, t]),
);

/** Indica se o tile representa neve ou gelo (restrito a temperatura <= TEMP_MAX_NEVE). */
export function ehTileNeveOuGelo(def: DefinicaoTile): boolean {
  return def.categoria === 'Neve' || def.detalhe === 'neve' || def.detalhe === 'gelo';
}

/** Índice numérico do tile por ID textual. */
export function indiceTile(id: string): number {
  const t = TILES[id];
  if (!t) {
    throw new Error(`Tile desconhecido no catálogo: "${id}"`);
  }
  return t.indice;
}

/** Limite de tipo para pontos especiais 15×15 de concentração de recursos. */
export type TipoClusterEspecial =
  | 'bosque'
  | 'mina_ouro'
  | 'pedreira'
  | 'cristais'
  | 'cactal'
  | 'pomar';

export interface InfoClusterEspecial {
  tipo: TipoClusterEspecial;
  prop: TipoProp;
  corHex?: string;
  escala: number;
  densidade: number;
  /** Espaçamento mínimo dentro do cluster 15×15 (em tiles). */
  espaco: number;
}

const CELULA_CLUSTER = 48;
const RAIO_CLUSTER = 7; // 15×15 blocos (-7..+7)

/**
 * Retorna se `(gx, gz)` pertence a um ponto especial 15×15 de concentração
 * de um único recurso (bosque denso, mina de ouro, pedreira, cristais, cactal ou pomar).
 * Totalmente determinístico a partir de `(seedNum, gx, gz)`.
 */
export function obterClusterEspecial(
  gx: number,
  gz: number,
  seedNum: number,
  biomaIdx = -1,
): InfoClusterEspecial | null {
  const cx = Math.floor(gx / CELULA_CLUSTER);
  const cz = Math.floor(gz / CELULA_CLUSTER);

  // ~42% das macrocélulas 48×48 recebem um ponto especial 15×15
  const chance = hash2D(cx * 13 + 7, cz * 17 + 11, seedNum ^ 0x2a7f3c91);
  if (chance > 0.42) return null;

  const margem = RAIO_CLUSTER + 2;
  const faixa = CELULA_CLUSTER - margem * 2;
  const centroX = cx * CELULA_CLUSTER + margem + Math.floor(hash2D(cx, cz, seedNum ^ 0x6b43a9d5) * faixa);
  const centroZ = cz * CELULA_CLUSTER + margem + Math.floor(hash2D(cx, cz, seedNum ^ 0x19d8f247) * faixa);

  if (Math.abs(gx - centroX) > RAIO_CLUSTER || Math.abs(gz - centroZ) > RAIO_CLUSTER) {
    return null;
  }

  // Sorteio determinístico do tipo de ponto especial (ajustado levemente ao bioma quando disponível)
  const r = hash2D(cx * 29 + 3, cz * 31 + 5, seedNum ^ 0x5c3e81ab);
  let tipo: TipoClusterEspecial;
  if (biomaIdx === 3) {
    // Deserto: forte chance de cactal ou mina de ouro
    tipo = r < 0.45 ? 'cactal' : r < 0.72 ? 'mina_ouro' : r < 0.88 ? 'pedreira' : 'cristais';
  } else if (biomaIdx === 7) {
    // Montanha: forte chance de mina de ouro, cristais ou pedreira
    tipo = r < 0.36 ? 'mina_ouro' : r < 0.66 ? 'cristais' : r < 0.88 ? 'pedreira' : 'bosque';
  } else if (biomaIdx === 8) {
    // Costa/dunas: pedreira, bosque (palmeiras) ou pomar
    tipo = r < 0.42 ? 'bosque' : r < 0.72 ? 'pedreira' : r < 0.88 ? 'pomar' : 'mina_ouro';
  } else {
    tipo =
      r < 0.28
        ? 'bosque'
        : r < 0.48
          ? 'mina_ouro'
          : r < 0.66
            ? 'pedreira'
            : r < 0.80
              ? 'pomar'
              : r < 0.91
                ? 'cristais'
                : 'cactal';
  }

  switch (tipo) {
    case 'bosque': {
      const propArvore: TipoProp =
        biomaIdx === 1
          ? 'arvore_tropical'
          : biomaIdx === 2
            ? 'acacia'
            : biomaIdx === 3 || biomaIdx === 8
              ? 'palmeira'
              : biomaIdx === 5
                ? 'cipreste'
                : biomaIdx === 6
                  ? 'pinheiro'
                  : biomaIdx === 7
                    ? 'pinheiro_neve'
                    : r < 0.14
                      ? 'arvore_carvalho'
                      : 'arvore_temperada';
      return {
        tipo,
        prop: propArvore,
        escala: 1.0,
        densidade: 0.88,
        espaco: 3, // Bosque muito mais denso que a floresta normal
      };
    }
    case 'mina_ouro':
      return {
        tipo,
        prop: 'veio_minerio',
        corHex: '#f5c242',
        escala: 1.18,
        densidade: 0.76,
        espaco: 2,
      };
    case 'pedreira':
      return {
        tipo,
        prop: 'pedra_grande',
        corHex: '#868b96',
        escala: 1.15,
        densidade: 0.78,
        espaco: 2,
      };
    case 'cristais':
      return {
        tipo,
        prop: 'cristal',
        corHex: '#c68cf5',
        escala: 1.12,
        densidade: 0.74,
        espaco: 2,
      };
    case 'cactal':
      return {
        tipo,
        prop: 'cacto',
        corHex: '#4f8f47',
        escala: 1.15,
        densidade: 0.74,
        espaco: 2,
      };
    case 'pomar':
      return {
        tipo,
        prop: 'arbusto_frutas',
        corHex: '#4a8a43',
        escala: 1.12,
        densidade: 0.80,
        espaco: 2,
      };
  }
}

/** Verifica se `(x, y)` é a âncora única dentro de uma célula N×N (regra compartilhada por todos os recursos). */
export function ehAncoraCelula(
  x: number,
  y: number,
  esp: number,
  seedNum: number,
  salX = 0x4f1b2c3d,
  salY = 0x7a2d5e1f,
): boolean {
  const n = Math.max(2, Math.round(esp));
  const cx = Math.floor(x / n);
  const cy = Math.floor(y / n);
  // Faixa [0 .. n-2] garante ao menos 1 tile livre entre objetos vizinhos
  const faixa = Math.max(1, n - 1);
  const ax = cx * n + Math.floor(hash2D(cx, cy, seedNum ^ salX) * faixa);
  const ay = cy * n + Math.floor(hash2D(cx, cy, seedNum ^ salY) * faixa);
  return x === ax && y === ay;
}

/** Conjunto único de props tratados como árvore para aplicar a regra de densidade N×N. */
export const TIPOS_ARVORE_PROP = new Set<TipoProp>([
  'arvore_temperada',
  'arvore_carvalho',
  'pinheiro',
  'pinheiro_neve',
  'betula',
  'arvore_tropical',
  'palmeira',
  'bambu',
  'acacia',
  'baoba',
  'cipreste',
  'arvore_morta',
]);

/** Indica se a definição de tile usa um prop de árvore sujeito à densidade N×N. */
export function ehPropArvore(prop?: TipoProp): boolean {
  return prop !== undefined && TIPOS_ARVORE_PROP.has(prop);
}

/** Fator de densidade de props 3D por tamanho do mapa (mantido para compatibilidade). */
export function fatorDensidadeProps(tamanho: number): number {
  return tamanho === 512 ? 0.75 : tamanho === 256 ? 0.95 : 1.0;
}

/**
 * Indica deterministicamente se a instância `q` do prop 3D de um tile é renderizada.
 * TODOS os objetos de recurso agora seguem a mesma regra de espaçamento N×N das árvores
 * (1 único objeto por célula N×N), salvo nos pontos especiais 15×15.
 */
export function propInstanciaVisivel(
  def: DefinicaoTile,
  x: number,
  y: number,
  q: number,
  tamanho: number,
  seedNum: number,
  espacamentoFloresta: number = ESPACAMENTO_FLORESTA_PADRAO,
): boolean {
  if (!def.prop || !def.densidadeProp) return false;
  if (q !== 0) return false;

  const esp = normalizarEspacamentoFloresta(espacamentoFloresta);
  // Pequena variação de sal para evitar que recursos diferentes sempre disputem a mesma célula
  const ehArvore = TIPOS_ARVORE_PROP.has(def.prop);
  const salX = ehArvore ? 0x4f1b2c3d : 0x3b8e5a71;
  const salY = ehArvore ? 0x7a2d5e1f : 0x62f4c193;
  if (!ehAncoraCelula(x, y, esp, seedNum, salX, salY)) return false;

  const hRand = hash2D(x * 3, y * 5 + def.indice, seedNum ^ 0x9e3779b9);
  const fator = ehArvore ? 1.0 : fatorDensidadeProps(tamanho);
  return hRand <= def.densidadeProp * fator;
}

/** Indica se o tile `(x, y)` possui ao menos um prop 3D visível (ex.: coqueiro, árvore, arbusto). */
export function tileTemProp3D(
  def: DefinicaoTile,
  x: number,
  y: number,
  tamanho: number,
  seedNum: number,
  espacamentoFloresta: number = ESPACAMENTO_FLORESTA_PADRAO,
): boolean {
  if (!def.prop || !def.densidadeProp) return false;
  return propInstanciaVisivel(def, x, y, 0, tamanho, seedNum, espacamentoFloresta);
}

/** Cache RGB pré-computado para acesso ultrarrápido no worker. */
export const TILE_RGB: Uint8Array = (() => {
  const arr = new Uint8Array(LISTA_TILES.length * 3);
  for (let i = 0; i < LISTA_TILES.length; i++) {
    const [r, g, b] = hexParaRgb(LISTA_TILES[i].cor);
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  return arr;
})();

/** Cache RGB linear [0..1] para paredes laterais de cada tile. */
export const TILE_LATERAL_LIN: Float32Array = (() => {
  const arr = new Float32Array(LISTA_TILES.length * 3);
  const srgbToLin = (c: number) => Math.pow(c / 255, 2.2);
  for (let i = 0; i < LISTA_TILES.length; i++) {
    const [r, g, b] = hexParaRgb(LISTA_TILES[i].corLateralFinal);
    arr[i * 3] = srgbToLin(r);
    arr[i * 3 + 1] = srgbToLin(g);
    arr[i * 3 + 2] = srgbToLin(b);
  }
  return arr;
})();

/** Índice da célula extra reservada no atlas para a textura estratificada neutra (fallback/rocha). */
export const INDICE_TEXTURA_PAREDE = LISTA_TILES.length * 2;

/** Dimensão dinâmica (colunas = linhas) do atlas de texturas: N topos + N lados + 1 parede extra. */
export const ATLAS_COLUNAS = Math.ceil(Math.sqrt(LISTA_TILES.length * 2 + 1));

/** Tamanho em pixels de cada célula do atlas procedural (32px úteis + 4px de sangria por lado). */
export const ATLAS_CELULA_PX = 40;
export const ATLAS_SANGRIA_PX = 4;

/** Retorna [u0, v0, u1, v1] com recuo interno para evitar vazamento de mipmap entre células. */
export function obterUvCelula(indice: number): [number, number, number, number] {
  const col = indice % ATLAS_COLUNAS;
  const lin = (indice / ATLAS_COLUNAS) | 0;
  const passo = 1 / ATLAS_COLUNAS;
  const pad = ((ATLAS_SANGRIA_PX + 0.5) / ATLAS_CELULA_PX) * passo;
  const u0 = col * passo + pad;
  const u1 = (col + 1) * passo - pad;
  // CanvasTexture do Three.js usa flipY = true por padrão (linha 0 fica em v = 1)
  const v0 = 1 - (lin + 1) * passo + pad;
  const v1 = 1 - lin * passo - pad;
  return [u0, v0, u1, v1];
}

/** Retorna [u0, v0, u1, v1] da face lateral de superfície exclusiva do tile. */
export function obterUvLadoTile(indiceTile: number): [number, number, number, number] {
  return obterUvCelula(LISTA_TILES.length + indiceTile);
}
