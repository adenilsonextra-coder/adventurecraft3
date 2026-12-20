/**
 * Hidrologia local pura e determinística por chunk (com halo H = 12).
 *
 * Sistema de nascentes, fluxo 4-direcional e blocos 3D de água nivelada:
 * - Nascentes (`2×2`) surgem deterministicamente em macro-células elevadas (fora de deserto).
 * - Todo o anel seco ao redor de cada nascente é marcado em `ehAnelNascente` para receber pedras 3D.
 * - Da saída da nascente, a água segue estritamente pelas 4 direções cardinais (N, S, L, O)
 *   buscando sempre o vizinho mais baixo, escavando o leito abaixo das margens e NUNCA subindo
 *   (sempre mantém nível reto ou desce).
 * - Lagos/oásis e trechos planos tentam nivelar toda a superfície d'água em altura plana;
 *   onde não é possível nivelar (queda/degrau), o desnível é preservado para expor a face
 *   lateral vertical do bloco 3D de água (cachoeira / descida de água).
 */

import { LIMITE_RAMPA } from '../../tipos';
import {
  AGUA_FOZ,
  AGUA_LAGOA,
  AGUA_MAR,
  AGUA_NENHUMA,
  AGUA_OASIS,
  AGUA_RIO,
  transformadaDistancia,
} from '../rios';
import { RuidoSimplex2D, clamp, hash2D } from '../ruido';

export interface AmostraMacroAgua {
  ehTerra: boolean;
  mascara: number;
  lajesBase: number;
  bioma: number;
  gradX: number;
  gradZ: number;
  /** Atração suave para vales de rios principais (drenagem em árvore). */
  atracaoVale?: number;
}

export interface CampoRiosChunk {
  canal: Float32Array;
  nivelLajes: Int16Array;
  tanX: Float32Array;
  tanZ: Float32Array;
  ehPrincipal: Uint8Array;
  gradEnvX: Float32Array;
  gradEnvZ: Float32Array;
}

interface TileRioTracado {
  gx: number;
  gz: number;
  tipo: number;
  aguaLajes: number;
  bedLajes: number;
  dirX: number;
  dirZ: number;
  ehNascente: boolean;
  ehCachoeiraTopo: boolean;
  ehCachoeiraBase: boolean;
}

interface TileAnelPedra {
  gx: number;
  gz: number;
  minLajes: number;
}

interface RioNascente {
  tiles: TileRioTracado[];
  anelPedras: TileAnelPedra[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ContextoRuidoAgua {
  ruidoLago: RuidoSimplex2D;
  ruidoDetalheRio: RuidoSimplex2D;
  cacheNascentes: Map<string, RioNascente | null>;
  ultimoNumRios: number;
}

export function criarContextoRuidoAgua(seedNum: number): ContextoRuidoAgua {
  return {
    ruidoLago: new RuidoSimplex2D((seedNum ^ 0x54f2a6c3) >>> 0),
    ruidoDetalheRio: new RuidoSimplex2D((seedNum ^ 0x7314a9b1) >>> 0),
    cacheNascentes: new Map(),
    ultimoNumRios: -1,
  };
}

export interface ResultadoAguaChunk {
  tipoAgua: Uint8Array;
  /** Altura da superfície do bloco 3D de água em lajes (-1 = seco, 0 = mar/foz, >= 1 = água doce). */
  aguaLajes: Int16Array;
  /** Leito escavado desejado (-1 = não alterar). */
  leitoLajes: Int16Array;
  /** Altura mínima de margem/anel da nascente (-1 = não alterar). */
  rimMinLajes: Int16Array;
  /** 1 nos tiles da bacia da nascente. */
  ehNascente: Uint8Array;
  /** 1 nos tiles secos ao redor de toda a nascente (pedras 3D obrigatórias). */
  ehAnelNascente: Uint8Array;
  fluxo: Float32Array;
  fluxoDirX: Float32Array;
  fluxoDirY: Float32Array;
  ehCachoeiraTopo: Uint8Array;
  ehCachoeiraBase: Uint8Array;
  ehCorredeira: Uint8Array;
  ehMargemRio: Uint8Array;
  ehMargemLagoa: Uint8Array;
  distMar: Float32Array;
  distAgua: Float32Array;
  distRio: Float32Array;
  distMargemLagoa: Float32Array;
}

const DX4 = [1, -1, 0, 0];
const DZ4 = [0, 0, 1, -1];
const CELULA_NASCENTE = 36;
const MAX_PASSOS_RIO = 72;
const PROF_CANAL_LAJES = 2;
const MAX_CACHE_NASCENTES = 256;

function chaveCelulaNascente(mx: number, mz: number): string {
  return `${mx},${mz}`;
}

function chaveCoord(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function gerarRioNascenteMacro(
  mx: number,
  mz: number,
  numRios: number,
  seedNum: number,
  amostrar: (gx: number, gz: number) => AmostraMacroAgua,
): RioNascente | null {
  const chance = clamp(0.45 + numRios * 0.05, 0.45, 0.96);
  const hSpawn = hash2D(mx * 13 + 7, mz * 17 + 11, (seedNum ^ 0x6c8e9cf5) >>> 0);
  if (hSpawn > chance) return null;

  const baseX = mx * CELULA_NASCENTE;
  const baseZ = mz * CELULA_NASCENTE;

  // Escolhe o ponto elevado mais adequado entre 12 amostras determinísticas na macro-célula
  let melhorX = 0;
  let melhorZ = 0;
  let melhorAlt = -1;
  let achou = false;

  for (let s = 0; s < 12; s++) {
    const ox = 4 + Math.floor(hash2D(mx * 31 + s, mz * 23 + 3, (seedNum ^ 0x2f19a3d7) >>> 0) * (CELULA_NASCENTE - 8));
    const oz = 4 + Math.floor(hash2D(mx * 19 + 5, mz * 29 + s, (seedNum ^ 0x8a47c15b) >>> 0) * (CELULA_NASCENTE - 8));
    const gx = baseX + ox;
    const gz = baseZ + oz;
    const am = amostrar(gx, gz);
    if (!am.ehTerra || am.bioma === 3 || am.mascara < 0.36) continue;
    if (am.lajesBase < 12) continue;
    if (am.lajesBase > melhorAlt) {
      melhorAlt = am.lajesBase;
      melhorX = gx;
      melhorZ = gz;
      achou = true;
    }
  }
  if (!achou) return null;

  // Verifica bacia 2×2 da nascente em terra
  const bacia: Array<[number, number]> = [
    [melhorX, melhorZ],
    [melhorX + 1, melhorZ],
    [melhorX, melhorZ + 1],
    [melhorX + 1, melhorZ + 1],
  ];
  let minBaseBacia = melhorAlt;
  let maxBaseBacia = melhorAlt;
  for (const [bx, bz] of bacia) {
    const am = amostrar(bx, bz);
    if (!am.ehTerra) return null;
    if (am.lajesBase < minBaseBacia) minBaseBacia = am.lajesBase;
    if (am.lajesBase > maxBaseBacia) maxBaseBacia = am.lajesBase;
  }
  // Evita nascentes em pináculos estreitos ou barrancos íngremes
  if (maxBaseBacia - minBaseBacia > 4) return null;

  // Coleta todo o anel 4×4 externo (12 tiles) ao redor da bacia 2×2
  const anelCoords: Array<{ gx: number; gz: number; am: AmostraMacroAgua; ehDiagonal: boolean }> = [];
  let minRimBase = 9999;
  let maxRimBase = -1;
  let exitIdx = -1;
  let exitScore = 999999;

  for (let dz = -1; dz <= 2; dz++) {
    for (let dx = -1; dx <= 2; dx++) {
      if (dx >= 0 && dx <= 1 && dz >= 0 && dz <= 1) continue;
      const gx = melhorX + dx;
      const gz = melhorZ + dz;
      const ehDiagonal = (dx === -1 || dx === 2) && (dz === -1 || dz === 2);
      const am = amostrar(gx, gz);
      const idx = anelCoords.length;
      anelCoords.push({ gx, gz, am, ehDiagonal });
      if (am.ehTerra) {
        if (am.lajesBase < minRimBase) minRimBase = am.lajesBase;
        if (am.lajesBase > maxRimBase) maxRimBase = am.lajesBase;
      }
      // Somente saídas cardinais da bacia 2×2 iniciam o rio
      if (!ehDiagonal) {
        const altOrd = am.ehTerra ? am.lajesBase : -100;
        const score = altOrd + hash2D(gx, gz, seedNum ^ 0x91e10da5) * 0.25;
        if (score < exitScore) {
          exitScore = score;
          exitIdx = idx;
        }
      }
    }
  }
  if (exitIdx === -1 || minRimBase >= 9999) return null;
  if (maxRimBase - minRimBase > 8 || minRimBase < minBaseBacia - 4) return null;

  const aguaNascente = Math.max(2, Math.min(minBaseBacia - 1, minRimBase - 1));
  const bedNascente = Math.max(0, aguaNascente - PROF_CANAL_LAJES);

  const saida = anelCoords[exitIdx];
  // Direção inicial saindo da bacia 2×2
  let initDirX = 0;
  let initDirZ = 0;
  if (saida.gx < melhorX) initDirX = -1;
  else if (saida.gx > melhorX + 1) initDirX = 1;
  if (saida.gz < melhorZ) initDirZ = -1;
  else if (saida.gz > melhorZ + 1) initDirZ = 1;

  const visitado = new Set<string>();
  const tiles: TileRioTracado[] = [];
  let minX = melhorX - 1;
  let maxX = melhorX + 2;
  let minZ = melhorZ - 1;
  let maxZ = melhorZ + 2;

  for (const [bx, bz] of bacia) {
    visitado.add(chaveCoord(bx, bz));
    tiles.push({
      gx: bx,
      gz: bz,
      tipo: AGUA_RIO,
      aguaLajes: aguaNascente,
      bedLajes: bedNascente,
      dirX: initDirX,
      dirZ: initDirZ,
      ehNascente: true,
      ehCachoeiraTopo: false,
      ehCachoeiraBase: false,
    });
  }

  // Anel de pedras 3D em TODOS os tiles secos ao redor da nascente (exceto a boca de saída do rio)
  const anelPedras: TileAnelPedra[] = [];
  for (let i = 0; i < anelCoords.length; i++) {
    if (i === exitIdx) continue;
    const c = anelCoords[i];
    if (!c.am.ehTerra) continue;
    anelPedras.push({
      gx: c.gx,
      gz: c.gz,
      minLajes: aguaNascente + 1,
    });
  }

  // Traçado estrito nas 4 direções cardinais, sempre descendo ou seguindo reto (NUNCA sobe!)
  let cx = saida.gx;
  let cz = saida.gz;
  let curAgua = Math.min(aguaNascente, Math.max(1, saida.am.ehTerra ? saida.am.lajesBase - 1 : 0));
  if (!saida.am.ehTerra) {
    return { tiles, anelPedras, minX, maxX, minZ, maxZ };
  }
  let curBed = Math.max(0, curAgua - PROF_CANAL_LAJES);
  const quedaInicial = aguaNascente - curAgua;
  tiles.push({
    gx: cx,
    gz: cz,
    tipo: AGUA_RIO,
    aguaLajes: curAgua,
    bedLajes: curBed,
    dirX: initDirX,
    dirZ: initDirZ,
    ehNascente: false,
    ehCachoeiraTopo: false,
    ehCachoeiraBase: quedaInicial >= 2,
  });
  visitado.add(chaveCoord(cx, cz));

  if (cx < minX) minX = cx;
  if (cx > maxX) maxX = cx;
  if (cz < minZ) minZ = cz;
  if (cz > maxZ) maxZ = cz;

  for (let passo = 0; passo < MAX_PASSOS_RIO; passo++) {
    // 1. Verifica se algum vizinho cardinal é mar -> marca foz e encerra
    let tocouMar = false;
    let dirMarX = 0;
    let dirMarZ = 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX4[d];
      const nz = cz + DZ4[d];
      const am = amostrar(nx, nz);
      if (!am.ehTerra) {
        tocouMar = true;
        dirMarX = DX4[d];
        dirMarZ = DZ4[d];
        break;
      }
    }
    if (tocouMar) {
      const ultimo = tiles[tiles.length - 1];
      ultimo.tipo = AGUA_FOZ;
      ultimo.aguaLajes = 0;
      ultimo.bedLajes = 0;
      ultimo.dirX = dirMarX;
      ultimo.dirZ = dirMarZ;
      break;
    }

    // 2. Avalia os 4 vizinhos cardinais ainda não visitados, priorizando o mais baixo
    let melhorNx = 0;
    let melhorNz = 0;
    let melhorScore = Infinity;
    let melhorBase = 0;
    let melhorDx = 0;
    let melhorDz = 0;
    let achouViz = false;

    const amCur = amostrar(cx, cz);
    const gxDown = -amCur.gradX;
    const gzDown = -amCur.gradZ;
    const gLen = Math.hypot(gxDown, gzDown);
    const uxDown = gLen > 0.01 ? gxDown / gLen : 0;
    const uzDown = gLen > 0.01 ? gzDown / gLen : 0;

    for (let d = 0; d < 4; d++) {
      const nx = cx + DX4[d];
      const nz = cz + DZ4[d];
      if (visitado.has(chaveCoord(nx, nz))) continue;
      const am = amostrar(nx, nz);
      // Prioriza menor altura; desempate segue o gradiente descendente, vales de rios principais e leve ruído estável
      const alinhamento = DX4[d] * uxDown + DZ4[d] * uzDown;
      const atracaoVale = am.atracaoVale ?? 0;
      const jitter = (hash2D(nx, nz, (seedNum ^ 0x4b91d2e3) >>> 0) - 0.5) * 0.35;
      const score = am.lajesBase - alinhamento * 0.65 - atracaoVale * 3.2 + jitter;
      if (score < melhorScore) {
        melhorScore = score;
        melhorNx = nx;
        melhorNz = nz;
        melhorBase = am.lajesBase;
        melhorDx = DX4[d];
        melhorDz = DZ4[d];
        achouViz = true;
      }
    }

    if (!achouViz) break;

    // Atualiza direção de fluxo do tile anterior para apontar para o próximo tile
    const prevTile = tiles[tiles.length - 1];
    prevTile.dirX = melhorDx;
    prevTile.dirZ = melhorDz;

    // Regra rígida: nunca sobe! Mantém nível plano ou desce.
    const proxAgua = Math.min(curAgua, Math.max(1, melhorBase - 1));
    const proxBed = Math.max(0, proxAgua - PROF_CANAL_LAJES);
    const queda = curAgua - proxAgua;

    if (queda >= 2) {
      prevTile.ehCachoeiraTopo = true;
    }

    const novoTile: TileRioTracado = {
      gx: melhorNx,
      gz: melhorNz,
      tipo: AGUA_RIO,
      aguaLajes: proxAgua,
      bedLajes: proxBed,
      dirX: melhorDx,
      dirZ: melhorDz,
      ehNascente: false,
      ehCachoeiraTopo: false,
      ehCachoeiraBase: queda >= 2,
    };
    tiles.push(novoTile);
    visitado.add(chaveCoord(melhorNx, melhorNz));

    if (melhorNx < minX) minX = melhorNx;
    if (melhorNx > maxX) maxX = melhorNx;
    if (melhorNz < minZ) minZ = melhorNz;
    if (melhorNz > maxZ) maxZ = melhorNz;

    cx = melhorNx;
    cz = melhorNz;
    curAgua = proxAgua;
    curBed = proxBed;

    // Evita alargar demais para fora da bacia da nascente; largura extra fica contida ao nível da água
    if (passo >= 12 && passo % 2 === 0 && curAgua >= 1) {
      const perpX = -melhorDz;
      const perpZ = melhorDx;
      for (const sinal of [1, -1]) {
        const wx = cx + perpX * sinal;
        const wz = cz + perpZ * sinal;
        const wk = chaveCoord(wx, wz);
        if (visitado.has(wk)) continue;
        const amW = amostrar(wx, wz);
        // Só expande a largura quando a margem comporta o canal sem transbordar para abismo
        if (amW.ehTerra && amW.lajesBase >= curAgua + 1 && amW.lajesBase <= curAgua + 5) {
          visitado.add(wk);
          tiles.push({
            gx: wx,
            gz: wz,
            tipo: AGUA_RIO,
            aguaLajes: curAgua,
            bedLajes: curBed,
            dirX: melhorDx,
            dirZ: melhorDz,
            ehNascente: false,
            ehCachoeiraTopo: false,
            ehCachoeiraBase: false,
          });
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wz < minZ) minZ = wz;
          if (wz > maxZ) maxZ = wz;
          break;
        }
      }
    }
  }

  return { tiles, anelPedras, minX, maxX, minZ, maxZ };
}

function obterRioNascenteCache(
  mx: number,
  mz: number,
  numRios: number,
  seedNum: number,
  ctx: ContextoRuidoAgua,
  amostrar: (gx: number, gz: number) => AmostraMacroAgua,
): RioNascente | null {
  if (ctx.ultimoNumRios !== numRios) {
    ctx.cacheNascentes.clear();
    ctx.ultimoNumRios = numRios;
  }
  const k = chaveCelulaNascente(mx, mz);
  if (ctx.cacheNascentes.has(k)) {
    return ctx.cacheNascentes.get(k)!;
  }
  const rio = gerarRioNascenteMacro(mx, mz, numRios, seedNum, amostrar);
  if (ctx.cacheNascentes.size >= MAX_CACHE_NASCENTES) {
    const oldest = ctx.cacheNascentes.keys().next().value;
    if (oldest !== undefined) ctx.cacheNascentes.delete(oldest);
  }
  ctx.cacheNascentes.set(k, rio);
  return rio;
}

/**
 * Avalia água, nascentes, fluxo 4-direcional, nivelamento plano de superfície,
 * leito escavado, anel de pedras da nascente e distâncias locais no buffer dim×dim.
 */
export function calcularAguaChunkHalo(
  origemX: number,
  origemZ: number,
  dim: number,
  mascaraTerra: Float32Array,
  ehTerra: Uint8Array,
  lajes: Int16Array,
  envelopeBlocos: Float32Array,
  bioma: Uint8Array,
  umidade: Float32Array,
  numRios: number,
  seedNum: number,
  ctx: ContextoRuidoAgua,
  amostrarMacro: (gx: number, gz: number) => AmostraMacroAgua,
  campoRios?: CampoRiosChunk,
): ResultadoAguaChunk {
  const n = dim * dim;
  const lajesOrig = new Int16Array(lajes);
  const ehRioCampo = new Uint8Array(n);
  const tipoAgua = new Uint8Array(n);
  const aguaLajes = new Int16Array(n);
  aguaLajes.fill(-1);
  const leitoLajes = new Int16Array(n);
  leitoLajes.fill(-1);
  const rimMinLajes = new Int16Array(n);
  rimMinLajes.fill(-1);
  const ehNascente = new Uint8Array(n);
  const ehAnelNascente = new Uint8Array(n);
  const fluxo = new Float32Array(n);
  const fluxoDirX = new Float32Array(n);
  const fluxoDirY = new Float32Array(n);
  const ehCachoeiraTopo = new Uint8Array(n);
  const ehCachoeiraBase = new Uint8Array(n);
  const ehCorredeira = new Uint8Array(n);
  const ehMargemRio = new Uint8Array(n);
  const ehMargemLagoa = new Uint8Array(n);

  // 1. Oceano e lagoas/oásis de baixa frequência
  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const i = row + lx;

      if (!ehTerra[i]) {
        tipoAgua[i] = AGUA_MAR;
        aguaLajes[i] = 0;
        continue;
      }

      const b = bioma[i];
      const u = umidade[i];
      const env = envelopeBlocos[i];
      const m = mascaraTerra[i];

      const nLago = ctx.ruidoLago.fbm(gx * 0.018 + 3.1, gz * 0.018 - 7.7, 2, 2.0, 0.5);
      const baciaX = Math.floor(gx / 64);
      const baciaZ = Math.floor(gz / 64);
      const hBacia = hash2D(baciaX, baciaZ, (seedNum ^ 0x3b4d2a1f) >>> 0);

      if (b === 3 && env < 12 && m > 0.48 && nLago > 0.805 && hBacia > 0.58) {
        tipoAgua[i] = AGUA_OASIS;
        fluxo[i] = 0.35;
        continue;
      }

      const ehPantano = b === 5;
      const limiarLago = ehPantano ? 0.68 : b === 3 ? 0.99 : env > 24 ? 0.79 : 0.755;
      if (m > 0.42 && nLago > limiarLago && (ehPantano || (u > 0.38 && hBacia > 0.30))) {
        tipoAgua[i] = AGUA_LAGOA;
        fluxo[i] = clamp((nLago - limiarLago) * 8, 0.25, 0.7);
      }
    }
  }

  // 2. Níveis planos para cada componente conectada de lagoa/oásis (superfície 100% plana)
  const visLago = new Uint8Array(n);
  for (let lz = 0; lz < dim; lz++) {
    for (let lx = 0; lx < dim; lx++) {
      const start = lz * dim + lx;
      if (visLago[start]) continue;
      const taStart = tipoAgua[start];
      if (taStart !== AGUA_LAGOA && taStart !== AGUA_OASIS) continue;

      const comp: number[] = [];
      const fila: number[] = [start];
      visLago[start] = 1;
      let minBorda = 9999;
      let somaBorda = 0;
      let contBorda = 0;
      let cab = 0;

      while (cab < fila.length) {
        const cur = fila[cab++];
        comp.push(cur);
        const cx = cur % dim;
        const cz = (cur / dim) | 0;
        for (let d = 0; d < 4; d++) {
          const nx = cx + DX4[d];
          const nz = cz + DZ4[d];
          if (nx < 0 || nz < 0 || nx >= dim || nz >= dim) continue;
          const ni = nz * dim + nx;
          if (tipoAgua[ni] === taStart) {
            if (!visLago[ni]) {
              visLago[ni] = 1;
              fila.push(ni);
            }
          } else if (tipoAgua[ni] === AGUA_NENHUMA) {
            const hl = lajes[ni];
            if (hl < minBorda) minBorda = hl;
            somaBorda += hl;
            contBorda++;
          }
        }
      }

      const baseLago = contBorda > 0 ? Math.min(minBorda, Math.round(somaBorda / contBorda)) : lajes[start];
      const nivelLago = Math.max(1, baseLago - 1);
      const bedLago = Math.max(0, nivelLago - PROF_CANAL_LAJES);

      for (let k = 0; k < comp.length; k++) {
        const idx = comp[k];
        aguaLajes[idx] = nivelLago;
        leitoLajes[idx] = bedLago;
        fluxoDirX[idx] = 0.7;
        fluxoDirY[idx] = 0.7;
      }
    }
  }

  // 2b. Rede hidrográfica global multi-escala (rios principais e afluentes contínuos entre chunks)
  if (campoRios) {
    for (let lz = 0; lz < dim; lz++) {
      const row = lz * dim;
      for (let lx = 0; lx < dim; lx++) {
        const i = row + lx;
        if (!ehTerra[i]) continue;
        const infCanal = campoRios.canal[i];
        if (infCanal <= 0) continue;

        const ehPrinc = campoRios.ehPrincipal[i] === 1;
        const nivelL = campoRios.nivelLajes[i];

        // Orienta a tangente do canal na direção de descida (-gradEnv)
        let fx = campoRios.tanX[i];
        let fz = campoRios.tanZ[i];
        const gxD = -campoRios.gradEnvX[i];
        const gzD = -campoRios.gradEnvZ[i];
        if (fx * gxD + fz * gzD < 0) {
          fx = -fx;
          fz = -fz;
        }
        const fLen = Math.hypot(fx, fz);
        if (fLen > 0.01) {
          fx /= fLen;
          fz /= fLen;
        } else {
          fx = 0.707;
          fz = 0.707;
        }

        if (nivelL <= 0) {
          tipoAgua[i] = AGUA_FOZ;
          aguaLajes[i] = 0;
          leitoLajes[i] = 0;
        } else {
          tipoAgua[i] = AGUA_RIO;
          aguaLajes[i] = nivelL;
          const prof = ehPrinc ? (infCanal > 0.5 ? 2 : 1) : 1;
          const bed = Math.max(0, nivelL - prof);
          leitoLajes[i] = leitoLajes[i] >= 0 ? Math.min(leitoLajes[i], bed) : bed;
        }
        ehRioCampo[i] = 1;
        fluxoDirX[i] = fx;
        fluxoDirY[i] = fz;
        fluxo[i] = Math.max(fluxo[i], (ehPrinc ? 3.2 : 2.1) + infCanal * 1.1);
      }
    }
  }

  // 3. Nascentes determinísticas e rios 4-direcionais que drenam para os vales principais (cache macro)
  const chunkMinX = origemX;
  const chunkMaxX = origemX + dim - 1;
  const chunkMinZ = origemZ;
  const chunkMaxZ = origemZ + dim - 1;

  const mx0 = Math.floor((chunkMinX - MAX_PASSOS_RIO) / CELULA_NASCENTE);
  const mx1 = Math.floor((chunkMaxX + MAX_PASSOS_RIO) / CELULA_NASCENTE);
  const mz0 = Math.floor((chunkMinZ - MAX_PASSOS_RIO) / CELULA_NASCENTE);
  const mz1 = Math.floor((chunkMaxZ + MAX_PASSOS_RIO) / CELULA_NASCENTE);

  for (let mz = mz0; mz <= mz1; mz++) {
    for (let mx = mx0; mx <= mx1; mx++) {
      const rio = obterRioNascenteCache(mx, mz, numRios, seedNum, ctx, amostrarMacro);
      if (!rio) continue;
      if (
        rio.maxX < chunkMinX ||
        rio.minX > chunkMaxX ||
        rio.maxZ < chunkMinZ ||
        rio.minZ > chunkMaxZ
      ) {
        continue;
      }

      for (let k = 0; k < rio.tiles.length; k++) {
        const t = rio.tiles[k];
        if (t.gx < chunkMinX || t.gx > chunkMaxX || t.gz < chunkMinZ || t.gz > chunkMaxZ) continue;
        const lx = t.gx - origemX;
        const lz = t.gz - origemZ;
        const i = lz * dim + lx;
        if (!ehTerra[i]) continue;

        // Trava estrita: rios vindos de nascentes NUNCA flutuam acima do terreno real do chunk!
        const hRealMax = Math.max(1, lajesOrig[i] - 1);
        const aguaReal = t.tipo === AGUA_FOZ ? 0 : Math.min(t.aguaLajes, hRealMax);
        const bedReal = t.tipo === AGUA_FOZ ? 0 : Math.max(0, aguaReal - PROF_CANAL_LAJES);

        // Se o tile já tiver um rio ou lago mais baixo, mantém o nível mais baixo (fluindo para baixo!)
        const jaTemRio = tipoAgua[i] === AGUA_RIO || tipoAgua[i] === AGUA_FOZ;
        if (jaTemRio && aguaLajes[i] >= 0 && aguaReal > aguaLajes[i]) continue;

        tipoAgua[i] = t.tipo;
        aguaLajes[i] = aguaReal;
        leitoLajes[i] = bedReal;
        fluxoDirX[i] = t.dirX;
        fluxoDirY[i] = t.dirZ;
        fluxo[i] = Math.max(fluxo[i], 2.2 + (t.ehNascente ? 0.6 : 1.4));
        if (t.ehNascente) ehNascente[i] = 1;
        if (t.ehCachoeiraTopo) ehCachoeiraTopo[i] = 1;
        if (t.ehCachoeiraBase) ehCachoeiraBase[i] = 1;
      }

      // Aplica anel de pedras 3D em toda a volta da nascente (sem jamais erguer torre de pedra!)
      for (let k = 0; k < rio.anelPedras.length; k++) {
        const p = rio.anelPedras[k];
        if (p.gx < chunkMinX || p.gx > chunkMaxX || p.gz < chunkMinZ || p.gz > chunkMaxZ) continue;
        const lx = p.gx - origemX;
        const lz = p.gz - origemZ;
        const i = lz * dim + lx;
        if (!ehTerra[i] || tipoAgua[i] !== AGUA_NENHUMA) continue;
        ehAnelNascente[i] = 1;
        // Só ajusta a margem em até +1 laje acima do solo real; nunca constrói coluna vertical
        const hAtual = lajesOrig[i];
        if (hAtual >= p.minLajes - 3 && hAtual < p.minLajes) {
          const alvoRim = Math.min(hAtual + 1, p.minLajes);
          if (alvoRim > rimMinLajes[i]) {
            rimMinLajes[i] = alvoRim;
          }
        }
      }
    }
  }

  // 4. Escava o leito dos rios/lagoas e eleva o anel de rocha da nascente (garante rio < margem)
  for (let i = 0; i < n; i++) {
    if (leitoLajes[i] >= 0) {
      lajes[i] = Math.min(lajes[i], leitoLajes[i]);
    } else if (rimMinLajes[i] >= 0 && tipoAgua[i] === AGUA_NENHUMA) {
      lajes[i] = Math.max(lajes[i], rimMinLajes[i]);
    }
  }

  // 5. Nivelamento plano de superfície entre tiles de água conectados nas 4 direções
  //    - Remove calombos isolados (1 tile mais alto que todos os vizinhos d'água)
  //    - Diferenças pequenas (1 laje) são niveladas para formar espelho plano contínuo
  //    - Diferenças maiores (>= 2 lajes) ficam preservadas, expondo a lateral vertical do bloco 3D
  for (let iter = 0; iter < 6; iter++) {
    for (let lz = 1; lz < dim - 1; lz++) {
      const row = lz * dim;
      for (let lx = 1; lx < dim - 1; lx++) {
        const i = row + lx;
        const ta = tipoAgua[i];
        if (ta !== AGUA_RIO && ta !== AGUA_LAGOA && ta !== AGUA_OASIS) continue;
        const hA = aguaLajes[i];
        if (hA <= 0) continue;

        let minVizSeco = 9999;
        let maxVizAgua = -1;
        let contVizAgua = 0;
        for (let d = 0; d < 4; d++) {
          const ni = i + DX4[d] + DZ4[d] * dim;
          const taV = tipoAgua[ni];
          if (taV === AGUA_NENHUMA) {
            if (lajes[ni] < minVizSeco) minVizSeco = lajes[ni];
          } else {
            const hV = taV === AGUA_MAR || taV === AGUA_FOZ ? 0 : aguaLajes[ni];
            if (hV > maxVizAgua) maxVizAgua = hV;
            contVizAgua++;
          }
        }

        // Abaixa calombos isolados que ficaram acima de toda a água vizinha
        if (contVizAgua >= 2 && maxVizAgua >= 0 && hA > maxVizAgua && hA - maxVizAgua <= 2) {
          aguaLajes[i] = maxVizAgua;
          continue;
        }

        // Procura nivelar para cima em até 1 laje se a margem comportar e não ultrapassar o solo real
        for (let d = 0; d < 4; d++) {
          const ni = i + DX4[d] + DZ4[d] * dim;
          const taV = tipoAgua[ni];
          if (taV !== AGUA_RIO && taV !== AGUA_LAGOA && taV !== AGUA_OASIS) continue;
          const hV = aguaLajes[ni];
          const cabeNoSolo = ehRioCampo[i] === 1 || hV <= Math.max(1, lajesOrig[i] - 1);
          if (hV === hA + 1 && minVizSeco >= hV && cabeNoSolo) {
            aguaLajes[i] = hV;
            break;
          }
        }
      }
    }
  }

  // Garante leito sempre abaixo da superfície final da água e rios de nascente sempre colados ao solo
  for (let i = 0; i < n; i++) {
    const ta = tipoAgua[i];
    if (ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS) {
      if (ta === AGUA_RIO && ehRioCampo[i] === 0) {
        const tetoReal = Math.max(1, lajesOrig[i] - 1);
        if (aguaLajes[i] > tetoReal) aguaLajes[i] = tetoReal;
      }
      if (aguaLajes[i] < 1) aguaLajes[i] = 1;
      const maxBed = Math.max(0, aguaLajes[i] - 1);
      if (lajes[i] > maxBed) lajes[i] = maxBed;
    }
  }

  // 6. Contenção suave de margem imediata onde um banco seco ficou exatamente na mesma laje da água
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      if (tipoAgua[i] !== AGUA_NENHUMA) continue;
      let maxRioViz = -1;
      let pertoRio = false;
      let pertoLagoa = false;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX4[d] + DZ4[d] * dim;
        const taV = tipoAgua[ni];
        if (taV === AGUA_RIO || taV === AGUA_FOZ) {
          pertoRio = true;
          if (aguaLajes[ni] > maxRioViz) maxRioViz = aguaLajes[ni];
        }
        if (taV === AGUA_LAGOA || taV === AGUA_OASIS) {
          pertoLagoa = true;
          if (aguaLajes[ni] > maxRioViz) maxRioViz = aguaLajes[ni];
        }
      }
      if (maxRioViz >= 1 && lajes[i] === maxRioViz) {
        lajes[i] = maxRioViz + 1;
      }
      if (pertoRio) ehMargemRio[i] = 1;
      if (pertoLagoa) ehMargemLagoa[i] = 1;
    }
  }

  // 7. Marca fozes adicionais e classifica corredeiras / cachoeiras pela diferença real de blocos de água
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      const ta = tipoAgua[i];
      if (ta !== AGUA_RIO && ta !== AGUA_LAGOA && ta !== AGUA_OASIS) continue;

      const hA = aguaLajes[i];
      let tocaMar = false;
      let maiorQueda = 0;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX4[d] + DZ4[d] * dim;
        const taV = tipoAgua[ni];
        if (taV === AGUA_MAR) {
          tocaMar = true;
        }
        if (taV !== AGUA_NENHUMA) {
          const queda = hA - (taV === AGUA_MAR ? 0 : aguaLajes[ni]);
          if (queda > maiorQueda) maiorQueda = queda;
        }
      }
      if (ta === AGUA_RIO && tocaMar) {
        tipoAgua[i] = AGUA_FOZ;
        aguaLajes[i] = 0;
      } else if (maiorQueda >= LIMITE_RAMPA) {
        ehCachoeiraTopo[i] = 1;
      } else if (maiorQueda >= 2) {
        ehCorredeira[i] = 1;
      }
    }
  }

  // 8. Transformadas de distância estritamente LOCAIS no halo (16 + 2H)²
  const distMar = transformadaDistancia(dim, dim, (i) => tipoAgua[i] === AGUA_MAR || tipoAgua[i] === AGUA_FOZ);
  const distRio = transformadaDistancia(dim, dim, (i) => tipoAgua[i] === AGUA_RIO || tipoAgua[i] === AGUA_FOZ);
  const distAgua = transformadaDistancia(dim, dim, (i) => tipoAgua[i] !== AGUA_NENHUMA);
  const distMargemLagoa = transformadaDistancia(
    dim,
    dim,
    (i) => tipoAgua[i] !== AGUA_LAGOA && tipoAgua[i] !== AGUA_OASIS,
  );

  return {
    tipoAgua,
    aguaLajes,
    leitoLajes,
    rimMinLajes,
    ehNascente,
    ehAnelNascente,
    fluxo,
    fluxoDirX,
    fluxoDirY,
    ehCachoeiraTopo,
    ehCachoeiraBase,
    ehCorredeira,
    ehMargemRio,
    ehMargemLagoa,
    distMar,
    distAgua,
    distRio,
    distMargemLagoa,
  };
}
