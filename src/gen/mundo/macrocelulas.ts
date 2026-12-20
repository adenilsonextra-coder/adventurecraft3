/**
 * Grade infinita de macrocélulas (512×512 tiles = 32×32 chunks) com cache LRU leve.
 * Cada macrocélula armazena apenas structs compactas de ilhas, âncoras de bioma e
 * maciços tectônicos (nunca mapas de altura), garantindo uso mínimo e estável de RAM.
 *
 * 100% puro e determinístico: tudo deriva de hash(seed, mx, mz).
 */

import { TAMANHO_MACROCELULA } from '../../tipos';
import { RuidoSimplex2D, clamp, hash2D, hashSeed } from '../ruido';

export type TipoMacroCelula = 'mar_aberto' | 'ilha_pequena' | 'ilha_grande' | 'arquipelago';

export type PerfilMacico =
  | 'serra_crista'        // (a) Serra com crista afiada em V assimétrico (sotavento mais íngreme)
  | 'macico_arredondado'  // (b) Maciço arredondado em sino com ombro largo
  | 'mesa_plato'          // (c) Mesa/platô com patamares quantizados e paredão (Δ >= 5)
  | 'cordilheira_degraus' // (d) Cordilheira em 2–3 patamares separados por faixas de barranco
  | 'canion_fendido'      // (e) Planalto alto fendido por cânions/vales verticais
  | 'pico_vulcanico';     // (f) Pico vulcânico com cratera no cume

export const PERFIS_MACICO_TODOS: readonly PerfilMacico[] = [
  'serra_crista',
  'macico_arredondado',
  'mesa_plato',
  'cordilheira_degraus',
  'canion_fendido',
  'pico_vulcanico',
];

export const PERFIS_COM_BARRANCO = new Set<PerfilMacico>([
  'mesa_plato',
  'cordilheira_degraus',
  'canion_fendido',
]);

/** Faixas de altura máxima (em blocos) por índice de bioma (item 4.2). */
export const LIMITES_ALTURA_BIOMA: ReadonlyArray<readonly [number, number, number]> = [
  // [minPico, maxPicoBase, maxRaroMesaOuPico]
  [15, 42, 45],  // 0: floresta_temperada
  [20, 50, 55],  // 1: floresta_tropical
  [8, 25, 32],   // 2: savana (mesas até 32)
  [10, 38, 45],  // 3: deserto (mesas e cânions até 45)
  [4, 12, 14],   // 4: planicie (colinas)
  [2, 5, 6],     // 5: pantano
  [25, 65, 70],  // 6: taiga
  [50, 92, 100], // 7: montanha_roxa
  [3, 8, 10],    // 8: costa_dunas
];

/** Matriz de compatibilidade climática entre os 8 biomas interiores (evita taiga × savana/deserto). */
export const COMPATIBILIDADE_BIOMAS: Readonly<Record<number, readonly number[]>> = {
  0: [4, 6, 1, 5, 7], // floresta_temperada -> planicie, taiga, tropical, pantano, montanha_roxa
  1: [0, 5, 2, 4, 7], // floresta_tropical -> temperada, pantano, savana, planicie, montanha_roxa
  2: [4, 3, 1, 0],    // savana -> planicie, deserto, tropical, temperada (sem taiga!)
  3: [2, 4, 7],       // deserto -> savana, planicie, montanha_roxa (sem taiga/pantano!)
  4: [0, 2, 6, 5, 3, 7], // planicie -> hub de transição universal
  5: [1, 0, 4],       // pantano -> tropical, temperada, planicie
  6: [0, 4, 7],       // taiga -> temperada, planicie, montanha_roxa (sem savana/deserto!)
  7: [6, 0, 4, 3, 1], // montanha_roxa -> taiga, temperada, planicie, deserto, tropical
};

export interface AncoraBioma {
  x: number;
  z: number;
  bioma: number;
  tempOffset: number;
  umidOffset: number;
}

export interface MacicoTectonico {
  id: number;
  ilhaId: number;
  perfil: PerfilMacico;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Comprimento da espinha em tiles. */
  comprimento: number;
  /** Altura de pico absoluta em blocos (nunca normalizada globalmente). */
  alturaBlocos: number;
  /** Raio de base em tiles (garante R >= 1.2*H com barranco ou R >= 2.0*H contínuo). */
  raioBase: number;
  /** True para maciços raros de ~100 blocos (apenas montanha_roxa e taiga). */
  ehGigante100: boolean;
  /** Seed determinística para ruído 1D ao longo da espinha (picos, selas e largura variável). */
  seedMacico: number;
  /** Número de patamares em mesas/cordilheiras em degraus (2 ou 3). */
  patamares: number;
  /** Ângulo perpendicular normalizado da espinha (para assimetria barlavento/sotavento). */
  perpX: number;
  perpZ: number;
  /** Caixa envolvente rápida para culling por tile/chunk. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface IlhaMacro {
  id: number;
  mx: number;
  mz: number;
  cx: number;
  cz: number;
  /** Raio médio em tiles (sem contar warp). */
  raio: number;
  /** Alongamento suave para evitar formato circular puro. */
  escalaX: number;
  escalaZ: number;
  cosRot: number;
  sinRot: number;
  ehGrande: boolean;
  tempBase: number;
  umidBase: number;
  ventoCos: number;
  ventoSin: number;
  fatorRelevo: number; // 0.5 – 1.0
  biomaDominante: number;
  biomasSecundarios: number[];
  ancoras: AncoraBioma[];
  macicos: MacicoTectonico[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  seedIlha: number;
}

export interface PresetRegiaoMacro {
  id: string;
  nome: string;
  tempMin: number;
  tempMax: number;
  umidMin: number;
  umidMax: number;
  relevoMin: number;
  relevoMax: number;
  biomaDom: number;
  tipoPreferido: Exclude<TipoMacroCelula, 'mar_aberto'>;
  ventoOffsetGraus: number;
}

export const PRESETS_REGIAO_MACRO: readonly PresetRegiaoMacro[] = [
  { id: 'temperada_planicie', nome: 'Terras Temperadas', tempMin: 0.40, tempMax: 0.56, umidMin: 0.48, umidMax: 0.70, relevoMin: 0.58, relevoMax: 0.85, biomaDom: 0, tipoPreferido: 'ilha_grande', ventoOffsetGraus: 0 },
  { id: 'deserto_mesas', nome: 'Mesas e Dunas Áridas', tempMin: 0.72, tempMax: 0.92, umidMin: 0.08, umidMax: 0.28, relevoMin: 0.68, relevoMax: 0.94, biomaDom: 3, tipoPreferido: 'ilha_grande', ventoOffsetGraus: 115 },
  { id: 'polar_taiga', nome: 'Cordilheira Boreal', tempMin: 0.08, tempMax: 0.28, umidMin: 0.42, umidMax: 0.68, relevoMin: 0.78, relevoMax: 1.0, biomaDom: 6, tipoPreferido: 'ilha_grande', ventoOffsetGraus: 205 },
  { id: 'tropical_arquipelago', nome: 'Arquipélago Tropical', tempMin: 0.66, tempMax: 0.86, umidMin: 0.66, umidMax: 0.90, relevoMin: 0.60, relevoMax: 0.88, biomaDom: 1, tipoPreferido: 'arquipelago', ventoOffsetGraus: 65 },
  { id: 'savana_plato', nome: 'Savanas e Chapadas', tempMin: 0.62, tempMax: 0.78, umidMin: 0.30, umidMax: 0.48, relevoMin: 0.55, relevoMax: 0.82, biomaDom: 2, tipoPreferido: 'ilha_grande', ventoOffsetGraus: 160 },
  { id: 'pantano_mangue', nome: 'Pântanos e Lagunas', tempMin: 0.52, tempMax: 0.68, umidMin: 0.78, umidMax: 0.96, relevoMin: 0.46, relevoMax: 0.66, biomaDom: 5, tipoPreferido: 'arquipelago', ventoOffsetGraus: 245 },
  { id: 'vulcanico_roxo', nome: 'Picos Roxos e Vulcões', tempMin: 0.22, tempMax: 0.48, umidMin: 0.40, umidMax: 0.72, relevoMin: 0.86, relevoMax: 1.0, biomaDom: 7, tipoPreferido: 'ilha_grande', ventoOffsetGraus: 300 },
];

export interface MacroCelula {
  mx: number;
  mz: number;
  tipo: TipoMacroCelula;
  presetId: string;
  presetNome: string;
  ilhas: IlhaMacro[];
  /** Estimativa de memória ocupada em bytes para contabilização LRU. */
  bytesAprox: number;
}

/** Hash determinístico inteiro de 3 componentes -> [0, 1). */
export function hash3D(a: number, b: number, c: number, seed: number): number {
  let h =
    Math.imul(a | 0, 374761393) +
    Math.imul(b | 0, 668265263) +
    Math.imul(c | 0, 2147483647) +
    Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ruído 1D determinístico suave (value noise) para modular H(t) e R(t) ao longo da espinha. */
export function ruido1DSuave(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hash2D(i, seed, seed ^ 0x2c1b3c6d);
  const b = hash2D(i + 1, seed, seed ^ 0x2c1b3c6d);
  return a + (b - a) * u;
}

function escolherBiomaDominante(
  tempBase: number,
  umidBase: number,
  fatorRelevo: number,
  ehGrande: boolean,
  r: number,
): number {
  if (ehGrande && fatorRelevo > 0.78 && r > 0.56) return 7; // montanha_roxa
  if (tempBase < 0.36) return r > 0.62 && ehGrande ? 7 : 6; // taiga / montanha_roxa
  if (tempBase > 0.64 && umidBase < 0.34) return 3; // deserto
  if (tempBase > 0.60 && umidBase < 0.54) return 2; // savana
  if (tempBase > 0.58 && umidBase >= 0.54) return r > 0.76 ? 5 : 1; // tropical / pantano
  if (umidBase > 0.72) return 5; // pantano
  if (umidBase > 0.52) return 0; // floresta_temperada
  return 4; // planicie
}

function gerarAncorasBioma(
  cx: number,
  cz: number,
  raio: number,
  ehGrande: boolean,
  biomaDom: number,
  seedIlha: number,
  tempShift: number,
  umidShift: number,
): { ancoras: AncoraBioma[]; secundarios: number[] } {
  const numAncoras = ehGrande ? (hash3D(1, 2, 3, seedIlha) > 0.25 ? 3 : 2) : 2;
  const compat = COMPATIBILIDADE_BIOMAS[biomaDom] ?? [4, 0];
  const secundarios: number[] = [];

  for (let s = 0; s < numAncoras - 1; s++) {
    const idx = Math.floor(hash3D(10 + s, 7, 13, seedIlha) * compat.length) % compat.length;
    let cand = compat[idx];
    if (secundarios.includes(cand) || cand === biomaDom) {
      cand = compat[(idx + 1) % compat.length];
    }
    if (!secundarios.includes(cand) && cand !== biomaDom) {
      secundarios.push(cand);
    }
  }

  // Garante compatibilidade mútua entre os 2 secundários (nunca taiga ao lado de savana/deserto)
  if (secundarios.length === 2) {
    const a = secundarios[0];
    const b = secundarios[1];
    const conflito =
      (a === 6 && (b === 2 || b === 3)) ||
      (b === 6 && (a === 2 || a === 3));
    if (conflito) {
      secundarios[1] = 4; // planicie como zona intermediária
    }
  }

  const ancoras: AncoraBioma[] = [];
  const baseAng = hash3D(21, 5, 9, seedIlha) * Math.PI * 2;
  const todosBiomas = [biomaDom, ...secundarios];

  for (let k = 0; k < todosBiomas.length; k++) {
    const ang = baseAng + (k / todosBiomas.length) * Math.PI * 2 + (hash3D(k, 31, 41, seedIlha) - 0.5) * 0.6;
    const dist = raio * (k === 0 ? 0.18 + hash3D(k, 19, 23, seedIlha) * 0.14 : 0.34 + hash3D(k, 29, 37, seedIlha) * 0.18);
    ancoras.push({
      x: cx + Math.cos(ang) * dist,
      z: cz + Math.sin(ang) * dist,
      bioma: todosBiomas[k],
      tempOffset: (hash3D(k, 51, 61, seedIlha) - 0.5) * 0.12 + tempShift,
      umidOffset: (hash3D(k, 71, 81, seedIlha) - 0.5) * 0.14 + umidShift,
    });
  }

  return { ancoras, secundarios };
}

function escolherPerfilMacico(biomaLocal: number, seedM: number, idx: number): PerfilMacico {
  const r = hash3D(idx, 103, 199, seedM);
  // Todos os 6 perfis têm presença real, com viés geológico por bioma
  if (biomaLocal === 3 || biomaLocal === 2) {
    // Deserto/Savana: mesas, cânions, degraus e vulcões ocasionais
    if (r < 0.28) return 'mesa_plato';
    if (r < 0.50) return 'canion_fendido';
    if (r < 0.66) return 'cordilheira_degraus';
    if (r < 0.80) return 'macico_arredondado';
    if (r < 0.89) return 'serra_crista';
    return 'pico_vulcanico';
  }
  if (biomaLocal === 7) {
    // Montanha roxa: mistura rica com todos os 6 perfis
    if (r < 0.22) return 'serra_crista';
    if (r < 0.39) return 'cordilheira_degraus';
    if (r < 0.54) return 'macico_arredondado';
    if (r < 0.69) return 'canion_fendido';
    if (r < 0.83) return 'mesa_plato';
    return 'pico_vulcanico';
  }
  if (biomaLocal === 1) {
    // Floresta tropical: serras, maciços arredondados, cânions e vulcões
    if (r < 0.25) return 'macico_arredondado';
    if (r < 0.46) return 'serra_crista';
    if (r < 0.62) return 'cordilheira_degraus';
    if (r < 0.76) return 'canion_fendido';
    if (r < 0.86) return 'mesa_plato';
    return 'pico_vulcanico';
  }
  if (biomaLocal === 6) {
    // Taiga: serra, maciço, degraus, cânion, mesa, vulcão raro
    if (r < 0.25) return 'serra_crista';
    if (r < 0.48) return 'macico_arredondado';
    if (r < 0.67) return 'cordilheira_degraus';
    if (r < 0.81) return 'canion_fendido';
    if (r < 0.92) return 'mesa_plato';
    return 'pico_vulcanico';
  }
  // Temperada / planície / pântano
  if (r < 0.28) return 'macico_arredondado';
  if (r < 0.48) return 'serra_crista';
  if (r < 0.65) return 'cordilheira_degraus';
  if (r < 0.81) return 'mesa_plato';
  if (r < 0.92) return 'canion_fendido';
  return 'pico_vulcanico';
}

function gerarMacicosIlha(
  ilhaId: number,
  cx: number,
  cz: number,
  raio: number,
  ehGrande: boolean,
  fatorRelevo: number,
  ancoras: AncoraBioma[],
  seedIlha: number,
): MacicoTectonico[] {
  const macicos: MacicoTectonico[] = [];
  const qtdBase = ehGrande
    ? 4 + Math.floor(hash3D(11, 22, 33, seedIlha) * 5) // 4..8 maciços por ilha grande
    : 1 + Math.floor(hash3D(11, 22, 33, seedIlha) * 2); // 1..2 colinas/maciços baixos

  for (let i = 0; i < qtdBase; i++) {
    const seedM = (seedIlha ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
    const ancora = ancoras[i % ancoras.length];
    const bLocal = ancora.bioma;
    const [minH, maxHBase, maxHRaro] = LIMITES_ALTURA_BIOMA[bLocal] ?? [8, 24, 30];

    // Posição ao redor da âncora (mantida no interior da ilha)
    const angPos = hash3D(i, 43, 53, seedM) * Math.PI * 2;
    const distAnc = hash3D(i, 67, 79, seedM) * raio * 0.22;
    const mx0 = ancora.x + Math.cos(angPos) * distAnc;
    const mz0 = ancora.z + Math.sin(angPos) * distAnc;

    const perfil = escolherPerfilMacico(bLocal, seedM, i);
    const temBarranco = PERFIS_COM_BARRANCO.has(perfil);

    // Maciços gigantes (~100 blocos): ~5% dos maciços totais, apenas em montanha_roxa e taiga em ilhas grandes
    const rGig = hash3D(i, 211, 307, seedM);
    const podeGigante = ehGrande && (bLocal === 7 || bLocal === 6) && raio >= 260;
    const ehGigante100 = podeGigante && rGig < (bLocal === 7 ? 0.14 : 0.08);

    let H: number;
    if (ehGigante100) {
      H = 88 + hash3D(i, 401, 509, seedM) * 12; // 88..100 blocos
    } else if (!ehGrande) {
      // Ilhas pequenas recebem apenas planícies e colinas suaves (no máximo ~18 blocos)
      H = Math.min(18, minH * 0.45 + hash3D(i, 127, 131, seedM) * (maxHBase * 0.35)) * fatorRelevo;
    } else {
      const tH = hash3D(i, 127, 131, seedM);
      H = (minH + Math.pow(tH, 1.15) * (maxHBase - minH)) * (0.68 + fatorRelevo * 0.32);
      H = Math.min(H, maxHRaro);
      // Nunca deixar um maciço não-gigante passar de 84 blocos
      if (H > 84 && bLocal === 7) H = 84;
    }

    // Regra anti-agulha: R >= 1.2 * H com bandas de barranco; R >= 2.0 * H contínuo
    const fatorRaioMin = temBarranco ? 1.32 : 2.08;
    // Se a ilha for pequena demais, reduz H para respeitar R <= raio * 0.62
    const raioMaxPermitido = Math.max(26, raio * 0.62);
    const hMaxPorIlha = raioMaxPermitido / fatorRaioMin;
    if (H > hMaxPorIlha) {
      H = Math.max(4, hMaxPorIlha);
    }

    const rExtra = 1.0 + hash3D(i, 149, 163, seedM) * 0.42;
    const raioBase = Math.max(24, Math.min(raioMaxPermitido * 1.15, H * fatorRaioMin * rExtra));

    // Espinha (segmento com orientação determinística)
    const angEsp = hash3D(i, 173, 181, seedM) * Math.PI * 2;
    const comprimento =
      perfil === 'pico_vulcanico' || perfil === 'macico_arredondado'
        ? raioBase * (0.20 + hash3D(i, 191, 197, seedM) * 0.45)
        : raioBase * (0.55 + hash3D(i, 191, 197, seedM) * 0.85);
    const halfL = comprimento * 0.5;
    const dx = Math.cos(angEsp) * halfL;
    const dz = Math.sin(angEsp) * halfL;

    const x0 = mx0 - dx;
    const z0 = mz0 - dz;
    const x1 = mx0 + dx;
    const z1 = mz0 + dz;

    // Margem extra pela variação de R(t) along spine (até 1.25x)
    const pad = raioBase * 1.3;
    const patamares = hash3D(i, 227, 233, seedM) > 0.45 ? 3 : 2;

    macicos.push({
      id: i,
      ilhaId,
      perfil,
      x0,
      z0,
      x1,
      z1,
      comprimento,
      alturaBlocos: Math.max(3, Math.min(100, H)),
      raioBase,
      ehGigante100,
      seedMacico: seedM,
      patamares,
      perpX: -Math.sin(angEsp),
      perpZ: Math.cos(angEsp),
      minX: Math.min(x0, x1) - pad,
      maxX: Math.max(x0, x1) + pad,
      minZ: Math.min(z0, z1) - pad,
      maxZ: Math.max(z0, z1) + pad,
    });
  }

  return macicos;
}

export class CacheMacroCelulas {
  readonly seedNum: number;
  readonly ruidoMacro: RuidoSimplex2D;
  private readonly maxEntradas: number;
  private readonly cache = new Map<string, MacroCelula>();
  private readonly tempGlobal: number;
  private readonly umidGlobal: number;
  private readonly direcaoVento: number;
  private readonly modoFormato: string;

  constructor(
    seedNum: number,
    tempGlobal = 0,
    umidGlobal = 0,
    direcaoVento = 40,
    modoFormato = 'arquipelago',
    maxEntradas = 160,
  ) {
    this.seedNum = seedNum;
    this.ruidoMacro = new RuidoSimplex2D((seedNum ^ 0x41a7e291) >>> 0);
    this.tempGlobal = tempGlobal;
    this.umidGlobal = umidGlobal;
    this.direcaoVento = direcaoVento;
    this.modoFormato = modoFormato;
    this.maxEntradas = maxEntradas;
  }

  get tamanhoCache(): number {
    return this.cache.size;
  }

  obter(mx: number, mz: number): MacroCelula {
    const key = `${mx},${mz}`;
    const hit = this.cache.get(key);
    if (hit) {
      // Atualiza recência LRU
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }

    const cel = this.gerarCelula(mx, mz);
    this.cache.set(key, cel);
    if (this.cache.size > this.maxEntradas) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    return cel;
  }

  private escolherPresetRegiao(mx: number, mz: number): PresetRegiaoMacro {
    const n = PRESETS_REGIAO_MACRO.length;
    const base = Math.floor(hash2D(mx, mz, (this.seedNum ^ 0x71c92a4b) >>> 0) * n);
    // Garante que células adjacentes tenham sempre tema/bioma e configuração distintos (determinístico por coordenada)
    const idx = ((mx * 3 + mz * 5 + base) % n + n) % n;
    return PRESETS_REGIAO_MACRO[idx];
  }

  private gerarCelula(mx: number, mz: number): MacroCelula {
    const s = this.seedNum;
    const baseWX = mx * TAMANHO_MACROCELULA;
    const baseWZ = mz * TAMANHO_MACROCELULA;
    const preset = this.escolherPresetRegiao(mx, mz);

    // Ruído de baixa frequência decide tipo da célula (mar aberto, ilha pequena, grande ou arquipélago)
    const nTipo = this.ruidoMacro.fbm(mx * 0.42 + 7.3, mz * 0.42 - 11.9, 3, 2.0, 0.5);
    const rTipo = hash2D(mx, mz, (s ^ 0x5f3759df) >>> 0);

    let tipo: TipoMacroCelula;
    const distOrigem = Math.hypot(mx, mz);
    if (mx === 0 && mz === 0) {
      tipo = 'ilha_grande';
    } else if (distOrigem <= 1.5) {
      // Ao redor do mapa inicial, sempre há novos mapas/ilhas com biomas diferentes ao alcance
      tipo = rTipo > 0.52 ? preset.tipoPreferido : rTipo > 0.22 ? 'arquipelago' : 'ilha_grande';
    } else if (nTipo < 0.16 && rTipo < 0.65) {
      tipo = 'mar_aberto';
    } else if (this.modoFormato === 'unica' && nTipo > 0.50) {
      tipo = 'ilha_grande';
    } else if (rTipo > 0.35) {
      tipo = preset.tipoPreferido;
    } else if (rTipo > 0.15) {
      tipo = 'arquipelago';
    } else {
      tipo = 'ilha_pequena';
    }

    const ilhas: IlhaMacro[] = [];
    if (tipo === 'mar_aberto') {
      return { mx, mz, tipo, presetId: 'oceano', presetNome: 'Mar Aberto', ilhas, bytesAprox: 128 };
    }

    const ventoRadBase = ((this.direcaoVento + preset.ventoOffsetGraus) * Math.PI) / 180;
    const criarIlha = (
      localIdx: number,
      cx: number,
      cz: number,
      diametro: number,
      ehGrande: boolean,
    ): IlhaMacro => {
      const seedIlha = (hashSeed(`${s}:${mx}:${mz}:${localIdx}`) ^ 0x85ebca6b) >>> 0;
      const raio = diametro * 0.5;
      const rot = hash3D(localIdx, 13, 29, seedIlha) * Math.PI * 2;
      const escalaX = 0.80 + hash3D(localIdx, 31, 47, seedIlha) * 0.45;
      const escalaZ = 0.80 + hash3D(localIdx, 53, 59, seedIlha) * 0.45;
      const tempBase = clamp(
        preset.tempMin + hash3D(localIdx, 71, 83, seedIlha) * (preset.tempMax - preset.tempMin) + this.tempGlobal * 0.55,
        0.04,
        0.96,
      );
      const umidBase = clamp(
        preset.umidMin + hash3D(localIdx, 89, 97, seedIlha) * (preset.umidMax - preset.umidMin) + this.umidGlobal * 0.55,
        0.06,
        0.96,
      );
      const ventoAng = ventoRadBase + (hash3D(localIdx, 101, 107, seedIlha) - 0.5) * 0.75;
      const fatorRelevo = ehGrande
        ? preset.relevoMin + hash3D(localIdx, 109, 113, seedIlha) * (preset.relevoMax - preset.relevoMin)
        : clamp(preset.relevoMin * 0.72 + hash3D(localIdx, 109, 113, seedIlha) * 0.24, 0.45, 0.78);

      const usarPresetBioma = mx !== 0 || mz !== 0;
      const biomaDom = usarPresetBioma && (localIdx === 0 || hash3D(localIdx, 137, 139, seedIlha) > 0.38)
        ? preset.biomaDom
        : escolherBiomaDominante(
          tempBase,
          umidBase,
          fatorRelevo,
          ehGrande,
          hash3D(localIdx, 137, 139, seedIlha),
        );
      const { ancoras, secundarios } = gerarAncorasBioma(
        cx,
        cz,
        raio,
        ehGrande,
        biomaDom,
        seedIlha,
        this.tempGlobal * 0.35,
        this.umidGlobal * 0.35,
      );
      const ilhaId = ((mx & 0x3ff) << 20) | ((mz & 0x3ff) << 10) | (localIdx & 0x3ff);
      const macicos = gerarMacicosIlha(ilhaId, cx, cz, raio, ehGrande, fatorRelevo, ancoras, seedIlha);

      const pad = raio * Math.max(escalaX, escalaZ) * 1.48 + 90;
      return {
        id: ilhaId,
        mx,
        mz,
        cx,
        cz,
        raio,
        escalaX,
        escalaZ,
        cosRot: Math.cos(rot),
        sinRot: Math.sin(rot),
        ehGrande,
        tempBase,
        umidBase,
        ventoCos: Math.cos(ventoAng),
        ventoSin: Math.sin(ventoAng),
        fatorRelevo,
        biomaDominante: biomaDom,
        biomasSecundarios: secundarios,
        ancoras,
        macicos,
        minX: cx - pad,
        maxX: cx + pad,
        minZ: cz - pad,
        maxZ: cz + pad,
        seedIlha,
      };
    };

    const jx = (hash2D(mx, mz, (s ^ 0x11aa22bb) >>> 0) - 0.5) * 200;
    const jz = (hash2D(mx, mz, (s ^ 0x33cc44dd) >>> 0) - 0.5) * 200;
    const cxP = baseWX + TAMANHO_MACROCELULA * 0.5 + (mx === 0 && mz === 0 ? jx * 0.3 : jx);
    const czP = baseWZ + TAMANHO_MACROCELULA * 0.5 + (mx === 0 && mz === 0 ? jz * 0.3 : jz);

    if (tipo === 'ilha_grande') {
      const diam = mx === 0 && mz === 0
        ? 440 + hash2D(mx, mz, (s ^ 0x77ee88ff) >>> 0) * 140 // inicial compacta para alcançar rápido novas regiões
        : 540 + hash2D(mx, mz, (s ^ 0x77ee88ff) >>> 0) * 460; // 540–1000
      ilhas.push(criarIlha(0, cxP, czP, diam, true));
    } else if (tipo === 'ilha_pequena') {
      const diam = 260 + hash2D(mx, mz, (s ^ 0x66dd55cc) >>> 0) * 240; // 260–500
      ilhas.push(criarIlha(0, cxP, czP, diam, false));
    } else {
      // Arquipélago: 3–6 ilhas menores bem distribuídas
      const qtd = 3 + Math.floor(hash2D(mx, mz, (s ^ 0x99887766) >>> 0) * 4);
      for (let i = 0; i < qtd; i++) {
        const ang = (i / qtd) * Math.PI * 2 + (hash3D(mx, mz, i, s ^ 0x123456) - 0.5) * 0.8;
        const dist = 105 + hash3D(mx, mz, i + 17, s ^ 0x654321) * 145;
        const diam = 180 + hash3D(mx, mz, i + 31, s ^ 0xabcdef) * 220;
        ilhas.push(criarIlha(i, cxP + Math.cos(ang) * dist, czP + Math.sin(ang) * dist, diam, diam >= 360));
      }
    }

    const numMacicos = ilhas.reduce((acc, il) => acc + il.macicos.length, 0);
    return {
      mx,
      mz,
      tipo,
      presetId: preset.id,
      presetNome: preset.nome,
      ilhas,
      bytesAprox: 256 + ilhas.length * 384 + numMacicos * 128,
    };
  }

  /** Coleta todas as ilhas cujos bounds tocam a região [minX..maxX, minZ..maxZ] (consulta até 5×5 macrocélulas). */
  coletarIlhasNaRegiao(minX: number, minZ: number, maxX: number, maxZ: number): IlhaMacro[] {
    // Raio máximo possível de ilha grande + warp ≈ 950 -> ±2 macrocélulas garante 0 cortes de fronteira
    const pad = 760;
    const mMinX = Math.floor((minX - pad) / TAMANHO_MACROCELULA);
    const mMaxX = Math.floor((maxX + pad) / TAMANHO_MACROCELULA);
    const mMinZ = Math.floor((minZ - pad) / TAMANHO_MACROCELULA);
    const mMaxZ = Math.floor((maxZ + pad) / TAMANHO_MACROCELULA);

    const out: IlhaMacro[] = [];
    for (let mz = mMinZ; mz <= mMaxZ; mz++) {
      for (let mx = mMinX; mx <= mMaxX; mx++) {
        const cel = this.obter(mx, mz);
        for (let i = 0; i < cel.ilhas.length; i++) {
          const il = cel.ilhas[i];
          if (il.maxX < minX || il.minX > maxX || il.maxZ < minZ || il.minZ > maxZ) continue;
          out.push(il);
        }
      }
    }
    return out;
  }
}
