/**
 * Catálogo declarativo dos 9 biomas (regras de clima estilo Whittaker +
 * tabela de 22 a 28 tiles por bioma com condições causais).
 * Adicionar um bioma ou tile exige editar apenas este arquivo e tiles.ts.
 */

import { hexParaRgb } from '../gen/ruido';
import { TEMP_MAX_NEVE, type DefinicaoBioma, type RegraTile } from '../tipos';
import { TILES } from './tiles';

const r = (
  id: string,
  prioridade: number,
  peso: number,
  cond: Omit<RegraTile, 'id' | 'prioridade' | 'peso'> = {},
): RegraTile => ({ id, prioridade, peso, ...cond });

export const LISTA_BIOMAS: DefinicaoBioma[] = [
  // =========================================================================
  // 1. FLORESTA TEMPERADA (26 tiles)
  // =========================================================================
  {
    id: 'floresta_temperada',
    indice: 0,
    nome: 'Floresta Temperada',
    corMapa: '#4e8442',
    corLateral: '#5d4734',
    corCorrecao: [0.98, 1.02, 0.96],
    ventoIntensidade: 0.65,
    particula: 'folhas',
    temp: [0.34, 0.60],
    umid: [0.54, 0.90],
    alt: [0.24, 0.58],
    vegBase: 0.84,
    tiles: [
      r('lama_umida', 95, 1.2, { distAguaMax: 2.2, umid: [0.58, 1], inclinacao: [0, 0.25] }),
      r('afloramento_rochoso', 90, 0.75, { pedra: [0.74, 1], inclinacao: [0.38, 1] }),
      r('pedregulhos_no_chao', 86, 0.70, { pedra: [0.64, 1] }),
      r('floresta_densa', 80, 1.7, { veg: [0.46, 1], fert: [0.24, 1], pedra: [0, 0.56] }),
      r('floresta_de_carvalhos', 80, 1.15, { veg: [0.40, 0.90], fert: [0.22, 1], alt: [0.24, 0.50] }),
      r('terra_humus', 79, 0.22, { veg: [0.44, 1], fert: [0.32, 1] }),
      r('floresta', 74, 2.2, { veg: [0.32, 0.62], fert: [0.15, 1], pedra: [0, 0.58] }),
      r('floresta_jovem', 74, 1.0, { veg: [0.28, 0.54], fert: [0.14, 0.80] }),
      r('tronco_caido', 74, 0.18, { veg: [0.30, 0.85], fert: [0.16, 1], inclinacao: [0, 0.28] }),
      r('clareira_com_cogumelos', 73, 0.22, { veg: [0.32, 0.72], fert: [0.24, 1], umid: [0.56, 1] }),
      r('bosque', 66, 1.8, { veg: [0.22, 0.44], fert: [0.12, 1] }),
      r('bosque_ralo', 66, 1.2, { veg: [0.16, 0.36], fert: [0.08, 0.9], transicao: true }),
      r('moita_densa', 62, 0.9, { veg: [0.20, 0.42], umid: [0.48, 1] }),
      r('arbusto_de_frutas', 61, 1.05, { veg: [0.14, 0.44], fert: [0.12, 1], transicao: true }),
      r('arbusto', 60, 0.95, { veg: [0.14, 0.36], transicao: true }),
      r('samambaias', 56, 1.0, { veg: [0.18, 0.44], umid: [0.58, 1] }),
      r('campo_de_flores', 55, 0.75, { veg: [0.12, 0.34], fert: [0.22, 1], transicao: true }),
      r('mato_alto', 53, 1.3, { veg: [0.14, 0.38] }),
      r('grama_alta', 52, 1.5, { veg: [0.10, 0.36], transicao: true }),
      r('mato_baixo', 51, 1.15, { veg: [0.10, 0.32], transicao: true }),
      r('grama_baixa', 40, 1.5, { veg: [0.04, 0.24], transicao: true }),
      r('trilha_de_terra', 38, 0.24, { veg: [0.06, 0.32], inclinacao: [0, 0.22], transicao: true }),
      r('terra_fertil_escura', 30, 1.2, { fert: [0.42, 1], veg: [0, 0.22] }),
      r('terra_fertil', 26, 1.2, { fert: [0.24, 0.48], veg: [0, 0.20] }),
      r('terra_comum', 20, 1.2, { fert: [0.10, 0.30], veg: [0, 0.18], transicao: true }),
      r('terra_arida', 10, 1.0, { fert: [0, 0.12], veg: [0, 0.12] }),
    ],
  },

  // =========================================================================
  // 2. FLORESTA TROPICAL / SELVA (27 tiles)
  // =========================================================================
  {
    id: 'floresta_tropical',
    indice: 1,
    nome: 'Floresta Tropical',
    corMapa: '#247439',
    corLateral: '#523826',
    corCorrecao: [0.96, 1.04, 0.94],
    ventoIntensidade: 0.48,
    particula: 'folhas',
    temp: [0.54, 1.0],
    umid: [0.54, 1.0],
    alt: [0.24, 0.52],
    vegBase: 1.0,
    tiles: [
      r('lama_tropical', 95, 1.2, { distAguaMax: 2.3, umid: [0.66, 1], inclinacao: [0, 0.22] }),
      r('poca_de_lama', 94, 0.55, { distAguaMax: 3.0, umid: [0.74, 1], inclinacao: [0, 0.14] }),
      r('pedra_coberta_de_musgo', 90, 0.75, { pedra: [0.66, 1] }),
      r('dossel_alto', 82, 1.4, { veg: [0.56, 1], fert: [0.24, 1], pedra: [0, 0.54] }),
      r('selva_fechada', 80, 1.9, { veg: [0.44, 0.74], fert: [0.18, 1], pedra: [0, 0.58] }),
      r('floresta_densa', 78, 1.3, { veg: [0.38, 0.66], fert: [0.15, 1] }),
      r('ruina_coberta_de_vegetacao', 78, 0.08, { veg: [0.35, 0.90], pedra: [0.18, 0.60], inclinacao: [0, 0.24] }),
      r('bambuzal', 76, 0.85, { veg: [0.34, 0.72], umid: [0.64, 1], alt: [0.26, 0.48] }),
      r('palmeiral', 75, 0.9, { veg: [0.26, 0.62], alt: [0.22, 0.38], temp: [0.62, 1] }),
      r('floresta_tropical', 72, 2.0, { veg: [0.30, 0.58], fert: [0.12, 1] }),
      r('floresta_jovem', 70, 0.85, { veg: [0.24, 0.50], fert: [0.10, 0.80] }),
      r('tronco_coberto_de_musgo', 70, 0.22, { veg: [0.30, 0.85], inclinacao: [0, 0.26] }),
      r('raizes_expostas', 68, 0.30, { veg: [0.36, 0.90], inclinacao: [0.14, 0.46] }),
      r('bosque_tropical', 64, 1.5, { veg: [0.20, 0.44], transicao: true }),
      r('moita_densa', 60, 0.9, { veg: [0.18, 0.40], umid: [0.56, 1] }),
      r('arbusto_tropical', 59, 1.4, { veg: [0.12, 0.44], transicao: true }),
      r('samambaias_gigantes', 56, 0.95, { veg: [0.18, 0.46], umid: [0.62, 1] }),
      r('trepadeiras_no_chao', 55, 0.75, { veg: [0.22, 0.52], umid: [0.64, 1] }),
      r('folhagem_larga', 54, 0.85, { veg: [0.16, 0.42] }),
      r('flores_tropicais', 52, 0.65, { veg: [0.14, 0.38], fert: [0.20, 1], transicao: true }),
      r('clareira_de_selva', 50, 0.45, { veg: [0.12, 0.34], inclinacao: [0, 0.20], transicao: true }),
      r('mato_alto', 50, 1.3, { veg: [0.10, 0.36], transicao: true }),
      r('grama_alta_tropical', 50, 1.6, { veg: [0.06, 0.34], transicao: true }),
      r('terra_humus', 32, 0.8, { fert: [0.32, 1], veg: [0, 0.26] }),
      r('terra_fertil_escura', 28, 1.0, { fert: [0.40, 1], veg: [0, 0.22] }),
      r('terra_fertil', 24, 1.1, { fert: [0.20, 0.44], veg: [0, 0.20] }),
      r('terra_vermelha', 12, 1.2, { fert: [0, 0.35], veg: [0, 0.22], transicao: true }),
    ],
  },

  // =========================================================================
  // 3. SAVANA (24 tiles)
  // =========================================================================
  {
    id: 'savana',
    indice: 2,
    nome: 'Savana',
    corMapa: '#c7ae52',
    corLateral: '#947141',
    corCorrecao: [1.05, 1.01, 0.91],
    ventoIntensidade: 0.88,
    particula: 'poeira',
    temp: [0.60, 1.0],
    umid: [0.26, 0.60],
    alt: [0.24, 0.54],
    vegBase: 0.48,
    tiles: [
      r('mata_ciliar', 95, 1.6, { distRioMax: 2.8, fert: [0.20, 1], veg: [0.14, 1] }),
      r('poca_sazonal', 92, 0.55, { distAguaMax: 3.5, umid: [0.42, 1], inclinacao: [0, 0.14] }),
      r('afloramento_rochoso', 88, 0.75, { pedra: [0.72, 1], inclinacao: [0.36, 1] }),
      r('pedregulhos_no_chao', 84, 0.70, { pedra: [0.64, 1] }),
      r('bosque_ralo_de_acacias', 74, 1.4, { veg: [0.20, 1], fert: [0.09, 1] }),
      r('baoba_isolado', 73, 0.22, { veg: [0.14, 0.42], fert: [0.07, 0.45], inclinacao: [0, 0.24] }),
      r('arvore_isolada', 70, 1.0, { veg: [0.16, 0.44], fert: [0.08, 0.65] }),
      r('arbusto_espinhoso', 62, 0.95, { veg: [0.10, 0.32], umid: [0.14, 0.46] }),
      r('moita_seca', 60, 0.9, { veg: [0.10, 0.34], transicao: true }),
      r('formigueiro_gigante', 58, 0.22, { veg: [0.05, 0.28], inclinacao: [0, 0.22] }),
      r('capim_dourado', 54, 1.6, { veg: [0.12, 0.42], transicao: true }),
      r('campo_de_flores_secas', 52, 0.65, { veg: [0.10, 0.38], fert: [0.12, 1] }),
      r('grama_seca_alta', 50, 1.5, { veg: [0.10, 0.36], transicao: true }),
      r('grama_seca_baixa', 46, 1.6, { veg: [0.06, 0.26], transicao: true }),
      r('tufos_de_capim', 44, 1.1, { veg: [0.04, 0.22], transicao: true }),
      r('mato_seco', 42, 1.0, { veg: [0.06, 0.24] }),
      r('trilha_de_animais', 40, 0.30, { veg: [0.04, 0.30], inclinacao: [0, 0.20] }),
      r('osso_no_chao', 38, 0.14, { veg: [0, 0.18], umid: [0, 0.42] }),
      r('terra_fertil', 30, 0.8, { fert: [0.28, 1], distAguaMax: 5.5 }),
      r('terra_comum', 26, 0.9, { fert: [0.14, 0.34], veg: [0, 0.16] }),
      r('terra_vermelha_seca', 22, 1.1, { fert: [0.06, 0.22], veg: [0, 0.16] }),
      r('terra_ocre', 20, 1.4, { fert: [0.04, 0.22], veg: [0, 0.16], transicao: true }),
      r('terra_rachada', 16, 0.9, { umid: [0, 0.30], fert: [0, 0.14] }),
      r('terra_arida', 10, 1.0, { fert: [0, 0.12], veg: [0, 0.12] }),
    ],
  },

  // =========================================================================
  // 4. DESERTO / TERRAS ÁRIDAS (25 tiles — nunca gera terra fértil!)
  // =========================================================================
  {
    id: 'deserto',
    indice: 3,
    nome: 'Deserto e Terras Áridas',
    corMapa: '#e0be78',
    corLateral: '#b89456',
    corCorrecao: [1.08, 1.01, 0.88],
    ventoIntensidade: 1.05,
    particula: 'poeira',
    temp: [0.56, 1.0],
    umid: [0.0, 0.32],
    alt: [0.24, 0.62],
    vegBase: 0.12,
    tiles: [
      r('oasis_agua_rasa', 98, 1.0, { distAguaMax: 1.4, umid: [0.46, 1], alt: [0.22, 0.36] }),
      r('palmeira_de_oasis', 95, 1.0, { distAguaMax: 2.6, umid: [0.38, 1], alt: [0.22, 0.42] }),
      r('oasis_vegetacao_ao_redor', 92, 1.3, { distAguaMax: 3.6, umid: [0.34, 1], alt: [0.22, 0.44] }),
      r('mesa_de_arenito', 82, 0.45, { alt: [0.54, 1], pedra: [0.56, 1] }),
      r('rocha_erodida', 80, 0.75, { pedra: [0.60, 1], inclinacao: [0.28, 1] }),
      r('terreno_rochoso', 76, 0.8, { pedra: [0.52, 1] }),
      r('pedregulhos_no_chao', 72, 0.65, { pedra: [0.44, 0.68] }),
      r('pedras_soltas', 68, 0.8, { pedra: [0.38, 0.58] }),
      r('cascalho', 66, 0.9, { pedra: [0.34, 0.52], transicao: true }),
      r('crista_de_duna', 64, 1.2, { alt: [0.38, 0.64], inclinacao: [0.10, 0.42], pedra: [0, 0.42] }),
      r('duna_alta', 60, 1.5, { alt: [0.34, 0.60], pedra: [0, 0.40] }),
      r('duna_baixa', 56, 1.8, { alt: [0.26, 0.52], pedra: [0, 0.38] }),
      r('vale_entre_dunas', 54, 1.1, { alt: [0.24, 0.38], inclinacao: [0, 0.14] }),
      r('cactos_agrupados', 58, 0.28, { veg: [0.02, 0.30], pedra: [0.06, 0.44] }),
      r('cacto_isolado', 56, 0.48, { veg: [0.01, 0.30], pedra: [0, 0.46] }),
      r('arbusto_seco', 48, 0.65, { veg: [0.05, 0.40], transicao: true }),
      r('mato_seco', 46, 0.72, { veg: [0.04, 0.38], transicao: true }),
      r('terra_salgada', 42, 0.45, { alt: [0.24, 0.33], inclinacao: [0, 0.08], umid: [0.16, 0.38] }),
      r('argila_seca', 38, 0.75, { alt: [0.24, 0.40], umid: [0.14, 0.36] }),
      r('terra_rachada', 34, 0.85, { umid: [0, 0.22], inclinacao: [0, 0.18] }),
      r('areia_vermelha', 30, 1.1, { temp: [0.68, 1], pedra: [0.12, 0.42] }),
      r('terra_arida', 26, 1.0, { pedra: [0.18, 0.44], transicao: true }),
      r('areia_compactada', 22, 1.0, { inclinacao: [0, 0.16], transicao: true }),
      r('areia_dourada', 16, 1.8, { transicao: true }),
      r('areia_clara', 12, 1.5, { transicao: true }),
    ],
  },

  // =========================================================================
  // 5. PLANÍCIE / CAMPOS (24 tiles)
  // =========================================================================
  {
    id: 'planicie',
    indice: 4,
    nome: 'Planície e Campos',
    corMapa: '#83b560',
    corLateral: '#6e573f',
    corCorrecao: [1.01, 1.02, 0.97],
    ventoIntensidade: 0.78,
    particula: 'folhas',
    temp: [0.34, 0.62],
    umid: [0.28, 0.54],
    alt: [0.24, 0.50],
    vegBase: 0.56,
    tiles: [
      r('lama_umida', 94, 1.1, { distAguaMax: 2.0, umid: [0.48, 1], inclinacao: [0, 0.20] }),
      r('pedregulhos_no_chao', 86, 0.70, { pedra: [0.64, 1] }),
      r('pedra_isolada', 82, 0.48, { pedra: [0.50, 0.66] }),
      r('bosque', 74, 1.0, { veg: [0.30, 1], fert: [0.20, 1] }),
      r('bosque_ralo', 70, 1.2, { veg: [0.22, 0.48], fert: [0.14, 1], transicao: true }),
      r('arvore_solitaria', 66, 0.52, { veg: [0.14, 0.42], fert: [0.12, 1], inclinacao: [0, 0.22] }),
      r('arbusto_de_frutas', 62, 1.05, { veg: [0.12, 0.42], fert: [0.12, 1], transicao: true }),
      r('arbusto', 60, 0.85, { veg: [0.14, 0.36], transicao: true }),
      r('moita', 56, 0.65, { veg: [0.12, 0.34], transicao: true }),
      r('grama_alta', 55, 1.85, { veg: [0.10, 0.38], transicao: true }),
      r('capim_ondulante', 55, 1.65, { veg: [0.12, 0.40], transicao: true }),
      r('campo_de_flores_silvestres', 54, 1.05, { veg: [0.14, 0.42], fert: [0.18, 1] }),
      r('mato_alto', 53, 1.2, { veg: [0.14, 0.38] }),
      r('campo_de_flores', 52, 0.95, { veg: [0.12, 0.40], fert: [0.20, 1] }),
      r('mato_baixo', 52, 1.15, { veg: [0.10, 0.30], transicao: true }),
      r('trevo', 50, 0.9, { veg: [0.14, 0.42], umid: [0.38, 1] }),
      r('grama_baixa', 40, 2.0, { veg: [0.05, 0.28], transicao: true }),
      r('trilha_de_terra', 38, 0.24, { veg: [0.04, 0.30], inclinacao: [0, 0.16] }),
      r('toca_de_animal', 36, 0.18, { veg: [0.08, 0.32], inclinacao: [0, 0.18] }),
      r('terra_arada_natural', 30, 0.55, { fert: [0.24, 0.50], inclinacao: [0, 0.14], veg: [0, 0.20] }),
      r('terra_fertil_escura', 28, 0.9, { fert: [0.40, 1], veg: [0, 0.18] }),
      r('terra_fertil', 24, 1.0, { fert: [0.22, 0.44], veg: [0, 0.18] }),
      r('terra_comum', 18, 1.1, { fert: [0.10, 0.28], veg: [0, 0.16], transicao: true }),
      r('terra_arida', 10, 0.9, { fert: [0, 0.12], veg: [0, 0.10] }),
    ],
  },

  // =========================================================================
  // 6. PÂNTANO (24 tiles)
  // =========================================================================
  {
    id: 'pantano',
    indice: 5,
    nome: 'Pântano',
    corMapa: '#4c6d4e',
    corLateral: '#363b2b',
    corCorrecao: [0.92, 1.01, 0.93],
    ventoIntensidade: 0.35,
    particula: 'vagalumes',
    temp: [0.42, 0.80],
    umid: [0.72, 1.0],
    alt: [0.20, 0.34],
    vegBase: 0.74,
    ehPantano: true,
    tiles: [
      r('agua_escura_profunda', 94, 0.8, { alt: [0.20, 0.25], umid: [0.84, 1], inclinacao: [0, 0.10] }),
      r('vitorias_regias_pantano', 92, 0.9, { alt: [0.20, 0.28], umid: [0.80, 1], inclinacao: [0, 0.12] }),
      r('agua_rasa_com_algas', 90, 0.95, { alt: [0.20, 0.29], umid: [0.78, 1], inclinacao: [0, 0.12] }),
      r('agua_rasa_estagnada', 88, 1.0, { alt: [0.20, 0.29], umid: [0.76, 1], inclinacao: [0, 0.12] }),
      r('pedra_coberta_de_musgo', 84, 0.75, { pedra: [0.50, 1] }),
      r('floresta_alagada_densa', 78, 1.35, { veg: [0.42, 1], umid: [0.64, 1] }),
      r('floresta_de_cipreste', 74, 1.65, { veg: [0.30, 0.62], umid: [0.58, 1] }),
      r('bosque_alagado', 70, 1.35, { veg: [0.22, 0.46], transicao: true }),
      r('arvore_morta_em_pe', 68, 0.38, { veg: [0.10, 0.44], fert: [0, 0.45] }),
      r('cogumelos_gigantes', 66, 0.28, { veg: [0.20, 0.58], umid: [0.64, 1] }),
      r('tronco_podre', 64, 0.30, { veg: [0.14, 0.52], inclinacao: [0, 0.20] }),
      r('moita_de_mangue', 60, 0.95, { veg: [0.18, 0.44], distAguaMax: 5 }),
      r('arbusto_alagado', 58, 0.95, { veg: [0.14, 0.40], transicao: true }),
      r('taboa', 54, 1.0, { veg: [0.24, 0.56], umid: [0.70, 1] }),
      r('junco', 52, 1.1, { veg: [0.22, 0.54], umid: [0.66, 1] }),
      r('musgo_espesso', 50, 0.95, { veg: [0.28, 0.60], fert: [0.40, 1], transicao: true }),
      r('mato_alagado', 48, 1.0, { veg: [0.20, 0.46] }),
      r('neblina_baixa', 46, 0.55, { umid: [0.74, 1], inclinacao: [0, 0.14] }),
      r('grama_umida', 42, 1.3, { veg: [0.14, 0.38], transicao: true }),
      r('ilhota_de_terra', 38, 0.65, { alt: [0.28, 0.42], inclinacao: [0, 0.16] }),
      r('lama_com_pocas', 32, 1.1, { umid: [0.72, 1] }),
      r('terra_encharcada', 28, 1.1, { umid: [0.62, 1], transicao: true }),
      r('turfa', 22, 0.95, { fert: [0.34, 1] }),
      r('lama_densa', 12, 1.2, { transicao: true }),
    ],
  },

  // =========================================================================
  // 7. TAIGA / FLORESTA DE PINHEIROS (26 tiles)
  // =========================================================================
  {
    id: 'taiga',
    indice: 6,
    nome: 'Taiga',
    corMapa: '#4a7059',
    corLateral: '#494e4c',
    corCorrecao: [0.94, 0.99, 1.06],
    ventoIntensidade: 0.85,
    particula: 'neve',
    temp: [0.0, 0.40],
    umid: [0.22, 1.0],
    alt: [0.24, 0.66],
    vegBase: 0.72,
    tiles: [
      r('gelo_fino', 95, 0.9, { distAguaMax: 2.2, temp: [0, 0.28] }),
      r('lama_gelada', 92, 0.95, { distAguaMax: 2.5, temp: [0.22, TEMP_MAX_NEVE] }),
      r('neve_acumulada', 88, 1.3, { temp: [0, 0.24], alt: [0.46, 1] }),
      r('toca_de_urso', 80, 0.12, { pedra: [0.44, 0.72], veg: [0.16, 0.52], inclinacao: [0.18, 0.44] }),
      r('pedregulhos_no_chao', 84, 0.72, { pedra: [0.66, 1] }),
      r('neve_rala', 80, 1.0, { temp: [0, 0.28], alt: [0.42, 1] }),
      r('floresta_densa_de_abetos', 76, 1.55, { veg: [0.36, 1], fert: [0.12, 1] }),
      r('floresta_de_pinheiros', 72, 2.05, { veg: [0.24, 0.54], fert: [0.08, 1] }),
      r('floresta_de_betulas', 71, 0.85, { veg: [0.20, 0.50], temp: [0.24, 0.44], alt: [0.24, 0.48] }),
      r('tronco_caido', 70, 0.18, { veg: [0.24, 0.64], inclinacao: [0, 0.26] }),
      r('bosque_de_pinheiros', 64, 1.7, { veg: [0.16, 0.38], transicao: true }),
      r('bosque_de_pinheiros_ralo', 60, 1.25, { veg: [0.12, 0.30], transicao: true }),
      r('moita_densa', 56, 0.75, { veg: [0.14, 0.34], umid: [0.46, 1] }),
      r('arbusto_de_zimbro', 54, 1.15, { veg: [0.10, 0.34], transicao: true }),
      r('mirtilos_silvestres', 52, 0.95, { veg: [0.10, 0.36], fert: [0.10, 1], transicao: true }),
      r('agulhas_de_pinheiro', 50, 0.95, { veg: [0.14, 0.42], fert: [0.08, 0.42] }),
      r('musgo', 48, 0.95, { veg: [0.10, 0.30], umid: [0.48, 1], transicao: true }),
      r('liquen', 46, 0.9, { veg: [0.06, 0.22], pedra: [0.26, 0.58], transicao: true }),
      r('mato_alto_seco', 44, 0.85, { veg: [0.08, 0.24], umid: [0, 0.44] }),
      r('mato_baixo', 42, 0.9, { veg: [0.06, 0.22], transicao: true }),
      r('grama_alta_fria', 40, 1.1, { veg: [0.08, 0.26], transicao: true }),
      r('grama_baixa_fria', 38, 1.4, { veg: [0.04, 0.20], transicao: true }),
      r('terra_congelada', 30, 1.0, { temp: [0, 0.24], veg: [0, 0.14] }),
      r('terra_fertil_fria', 24, 0.95, { fert: [0.20, 1], veg: [0, 0.16] }),
      r('terra_comum', 18, 1.0, { fert: [0.08, 0.24], veg: [0, 0.14], transicao: true }),
      r('terra_arida', 10, 0.9, { fert: [0, 0.10], veg: [0, 0.10] }),
    ],
  },

  // =========================================================================
  // 8. MONTANHA ROCHOSA ROXA (28 tiles)
  // =========================================================================
  {
    id: 'montanha_roxa',
    indice: 7,
    nome: 'Montanha Rochosa Roxa',
    corMapa: '#6d587d',
    corLateral: '#493957',
    corCorrecao: [0.99, 0.96, 1.06],
    ventoIntensidade: 1.15,
    particula: 'neve',
    temp: [0.0, 0.65],
    umid: [0.0, 1.0],
    alt: [0.60, 1.0],
    vegBase: 0.18,
    ehMontanha: true,
    tiles: [
      r('neve_no_pico', 98, 1.6, { alt: [0.80, 1], inclinacao: [0, 0.76], temp: [0, TEMP_MAX_NEVE] }),
      r('gelo_de_altitude', 96, 1.0, { alt: [0.78, 1], umid: [0.44, 1], temp: [0, TEMP_MAX_NEVE] }),
      r('pico_rochoso', 94, 1.2, { alt: [0.80, 1], pedra: [0.46, 1] }),
      r('parede_de_penhasco', 88, 1.2, { inclinacao: [0.74, 1] }),
      r('penhasco', 86, 1.3, { inclinacao: [0.48, 0.76] }),
      r('cristal_roxo', 78, 0.34, { alt: [0.71, 0.94], pedra: [0.56, 1] }),
      r('caverna_entrada', 76, 0.14, { alt: [0.62, 0.80], inclinacao: [0.24, 0.76], pedra: [0.48, 1] }),
      r('crista_rochosa', 84, 1.2, { alt: [0.72, 0.92], inclinacao: [0.20, 0.52] }),
      r('terreno_rochoso_ingreme', 80, 1.2, { inclinacao: [0.48, 0.76], pedra: [0.42, 1] }),
      r('bloco_de_rocha', 76, 0.95, { pedra: [0.64, 1], alt: [0.60, 0.90] }),
      r('veio_de_minerio', 74, 0.38, { pedra: [0.52, 1], alt: [0.58, 0.86] }),
      r('rocha_escura', 72, 1.1, { alt: [0.68, 0.90], pedra: [0.52, 1] }),
      r('rocha_com_veios', 70, 1.1, { pedra: [0.50, 1] }),
      r('pedregulhos_grandes', 68, 1.1, { pedra: [0.54, 1], inclinacao: [0.18, 0.50] }),
      r('rocha_roxa_rachada', 64, 1.4, { pedra: [0.44, 0.86] }),
      r('rocha_roxa_lisa', 62, 1.4, { pedra: [0.38, 0.78] }),
      r('mirante_plano', 60, 0.52, { alt: [0.62, 0.86], inclinacao: [0, 0.14] }),
      r('encosta_de_pedra_solta', 56, 1.1, { inclinacao: [0.24, 0.48], alt: [0.54, 0.78] }),
      r('talude_de_erosao', 54, 0.95, { inclinacao: [0.20, 0.44], alt: [0.52, 0.74] }),
      r('pedregulhos_pequenos', 52, 1.1, { pedra: [0.34, 0.68], transicao: true }),
      r('liquen_roxo', 48, 0.95, { alt: [0.56, 0.80], umid: [0.36, 1] }),
      r('musgo_de_pedra', 46, 0.9, { alt: [0.52, 0.74], umid: [0.52, 1] }),
      r('pinheiro_anao', 44, 0.78, { veg: [0.12, 1], alt: [0.50, 0.72], transicao: true }),
      r('arbusto_de_altitude', 42, 0.8, { veg: [0.10, 1], alt: [0.50, 0.72], transicao: true }),
      r('grama_alpina', 38, 1.1, { veg: [0.08, 1], alt: [0.48, 0.70], transicao: true }),
      r('mato_rasteiro_de_altitude', 36, 1.0, { veg: [0.06, 1], alt: [0.48, 0.70], transicao: true }),
      r('cascalho_roxo', 22, 1.4, { transicao: true }),
      r('terra_rochosa', 14, 1.3, { transicao: true }),
    ],
  },

  // =========================================================================
  // 9. COSTA E DUNAS (22 tiles — faixa de ~6 tiles junto ao mar)
  // =========================================================================
  {
    id: 'costa_dunas',
    indice: 8,
    nome: 'Costa e Dunas',
    corMapa: '#dfd09e',
    corLateral: '#b8a678',
    corCorrecao: [1.02, 1.02, 0.98],
    ventoIntensidade: 0.96,
    particula: 'espuma',
    temp: [0.0, 1.0],
    umid: [0.0, 1.0],
    alt: [0.20, 0.38],
    vegBase: 0.36,
    ehCosteiro: true,
    tiles: [
      r('costao_rochoso', 96, 1.2, { pedra: [0.52, 1], inclinacao: [0.28, 1] }),
      r('pedregulhos_de_praia', 90, 0.9, { pedra: [0.42, 1] }),
      r('mangue_ralo', 86, 1.0, { umid: [0.66, 1], temp: [0.54, 1], alt: [0.20, 0.29], distMarMax: 4 }),
      r('poca_de_mare_seca', 82, 0.55, { distMarMax: 2.4, inclinacao: [0, 0.14] }),
      r('areia_umida', 78, 1.15, { distMarMax: 2.0 }),
      r('areia_com_algas_secas', 76, 0.65, { distMarMax: 2.8, umid: [0.46, 1] }),
      r('tronco_de_deriva', 74, 0.20, { distMarMax: 3.8, inclinacao: [0, 0.20] }),
      r('coqueiral', 70, 1.25, { temp: [0.48, 1], veg: [0.10, 1], distMarMax: 7 }),
      r('restinga_densa', 66, 1.1, { veg: [0.18, 1], fert: [0.12, 1], transicao: true }),
      r('arbusto_costeiro', 62, 0.85, { veg: [0.12, 0.42], transicao: true }),
      r('arbusto_de_frutas', 61, 0.65, { veg: [0.12, 0.44], fert: [0.06, 1], transicao: true }),
      r('mato_de_restinga', 58, 1.2, { veg: [0.09, 0.36], transicao: true }),
      r('duna_com_capim', 54, 1.1, { alt: [0.25, 0.40], veg: [0.10, 0.38], transicao: true }),
      r('capim_de_duna', 52, 1.2, { veg: [0.08, 0.34], transicao: true }),
      r('crista_de_duna', 48, 0.85, { alt: [0.29, 0.42], inclinacao: [0.12, 0.40] }),
      r('duna_alta', 44, 0.95, { alt: [0.27, 0.40] }),
      r('duna_baixa', 40, 1.2, { alt: [0.23, 0.36], transicao: true }),
      r('ninho_de_aves', 38, 0.18, { veg: [0, 0.22], inclinacao: [0, 0.16] }),
      r('trilha_de_praia', 36, 0.30, { inclinacao: [0, 0.14] }),
      r('areia_com_conchas', 32, 0.85, { distMarMax: 4.0 }),
      r('areia_compactada', 26, 1.0, { inclinacao: [0, 0.16], transicao: true }),
      r('areia_dourada', 18, 1.5, { transicao: true }),
      r('areia_clara', 12, 1.5, { transicao: true }),
    ],
  },
];

// Ordena as regras de cada bioma por prioridade decrescente (imutável após carregamento)
for (const b of LISTA_BIOMAS) {
  b.tiles.sort((a, c) => c.prioridade - a.prioridade);
  // Validação de integridade em tempo de inicialização
  for (const regra of b.tiles) {
    if (!TILES[regra.id]) {
      throw new Error(`Regra do bioma "${b.id}" aponta para tile inexistente: "${regra.id}"`);
    }
  }
}

export const BIOMAS: Record<string, DefinicaoBioma> = Object.fromEntries(
  LISTA_BIOMAS.map((b) => [b.id, b]),
);

export const BIOMA_RGB: Uint8Array = (() => {
  const arr = new Uint8Array(LISTA_BIOMAS.length * 3);
  for (let i = 0; i < LISTA_BIOMAS.length; i++) {
    const [r0, g0, b0] = hexParaRgb(LISTA_BIOMAS[i].corMapa);
    arr[i * 3] = r0;
    arr[i * 3 + 1] = g0;
    arr[i * 3 + 2] = b0;
  }
  return arr;
})();

export const BIOMA_LATERAL_LIN: Float32Array = (() => {
  const arr = new Float32Array(LISTA_BIOMAS.length * 3);
  const srgbToLin = (c: number) => Math.pow(c / 255, 2.2);
  for (let i = 0; i < LISTA_BIOMAS.length; i++) {
    const [r0, g0, b0] = hexParaRgb(LISTA_BIOMAS[i].corLateral);
    arr[i * 3] = srgbToLin(r0);
    arr[i * 3 + 1] = srgbToLin(g0);
    arr[i * 3 + 2] = srgbToLin(b0);
  }
  return arr;
})();
