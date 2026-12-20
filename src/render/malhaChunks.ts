/**
 * Construtor de geometria de chunks 64×64 (terreno com chanfros 45° e penhascos 2+ níveis,
 * paredes laterais e água) e coleta de instâncias de props 3D. Executado integralmente dentro
 * do Web Worker para nunca travar a thread principal.
 */

import { BIOMA_LATERAL_LIN, LISTA_BIOMAS } from '../dados/biomas';
import {
  INDICE_TEXTURA_PAREDE,
  LISTA_TILES,
  TILE_LATERAL_LIN,
  obterUvCelula,
  obterUvLadoTile,
  propInstanciaVisivel,
} from '../dados/tiles';
import {
  avaliarAlturaNaSuperficie,
  avaliarBilinear,
  calcularGeometriaTopTile,
  calcularGeometriaTopTileHalo,
  criarGeometriaTopTileVazia,
  type DadosRelevoChunkHalo,
  type DadosRelevoSuperficie,
} from '../gen/relevoSuperficie';
import { gerarPropsChunk } from '../gen/mundo/propsChunk';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_MAR, AGUA_NENHUMA, AGUA_OASIS, AGUA_RIO } from '../gen/rios';
import { clamp, hash2D, hexParaRgb, lerp, type RuidoSimplex2D } from '../gen/ruido';
import {
  ALTURA_AGUA_MAR,
  ALTURA_DEGRAU,
  PARAMETROS_PADRAO,
  TAMANHO_CHUNK,
  TEMP_MAX_NEVE,
  type BufferChunkAgua,
  type BufferChunkTerreno,
  type DadosChunkPuro,
  type LotePropInstancias,
  type ParametrosGeracao,
  type TipoProp,
} from '../tipos';

const TIPOS_ARVORE_EXATA = new Set<TipoProp>([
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

function codigoAguaShader(camada?: string): number {
  switch (camada) {
    case 'mar_profundo':
    case 'mar':
    case 'mar_raso':
      return 0;
    case 'rio_raso':
    case 'rio_fundo':
    case 'foz':
      return 1;
    case 'corredeira':
    case 'cachoeira':
      return 2;
    case 'lagoa_rasa':
    case 'lagoa_funda':
    case 'oasis':
      return 3;
    case 'pantano':
      return 4;
    case 'gelo':
      return 5;
    default:
      return 0;
  }
}

export interface ResultadoMalhas {
  chunksTerreno: BufferChunkTerreno[];
  chunksAgua: BufferChunkAgua[];
  lotesProps: LotePropInstancias[];
}

interface CacheUvsAtlas {
  uvTiles: Array<[number, number, number, number]>;
  uvLados: Array<[number, number, number, number]>;
  uvParede: [number, number, number, number];
}

let cacheUvsAtlas: CacheUvsAtlas | null = null;

function obterCacheUvsAtlas(): CacheUvsAtlas {
  if (cacheUvsAtlas) return cacheUvsAtlas;
  cacheUvsAtlas = {
    uvTiles: LISTA_TILES.map((t) => obterUvCelula(t.indice)),
    uvLados: LISTA_TILES.map((t) => obterUvLadoTile(t.indice)),
    uvParede: obterUvCelula(INDICE_TEXTURA_PAREDE),
  };
  return cacheUvsAtlas;
}

export function construirMalhasEProps(
  tamanho: number,
  elevacao: Float32Array,
  altitude: Float32Array,
  bioma: Uint8Array,
  tipoAgua: Uint8Array,
  tile: Uint16Array,
  fluxoDirX: Float32Array,
  fluxoDirY: Float32Array,
  nivelMar: number,
  seedNum: number,
  ruidoCor: RuidoSimplex2D,
  alturaDegrau = ALTURA_DEGRAU,
  temperatura?: Float32Array,
  tamanhoPlanicies = PARAMETROS_PADRAO.tamanhoPlanicies,
  lajes?: Int16Array,
  espacamentoFloresta = PARAMETROS_PADRAO.espacamentoFloresta,
): ResultadoMalhas {
  const metade = tamanho * 0.5;
  const numChunks = Math.ceil(tamanho / TAMANHO_CHUNK);

  // Pré-calcula UVs do atlas para todos os tiles (topo + lado de superfície exclusivo) e rocha inferior
  const { uvTiles, uvLados, uvParede } = obterCacheUvsAtlas();

  // Pré-calcula nível da superfície da água em cada tile (para continuidade, rampas de rio e cachoeiras)
  const n = tamanho * tamanho;
  const yAguaMapa = new Float32Array(n);
  const temAgua = new Uint8Array(n);

  const rebaixoRio = alturaDegrau;
  const rebaixoPantano = alturaDegrau * 0.5;

  for (let i = 0; i < n; i++) {
    const def = LISTA_TILES[tile[i]];
    const ta = tipoAgua[i];
    if (ta === AGUA_MAR || ta === AGUA_FOZ) {
      temAgua[i] = 1;
      yAguaMapa[i] = ALTURA_AGUA_MAR;
    } else if (ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS) {
      temAgua[i] = 1;
      yAguaMapa[i] = Math.max(ALTURA_AGUA_MAR + 0.02, elevacao[i] - rebaixoRio);
    } else if (def.ehAgua) {
      temAgua[i] = 1;
      yAguaMapa[i] = Math.max(ALTURA_AGUA_MAR + 0.02, elevacao[i] - rebaixoPantano);
    }
  }

  // Elevação visual do sólido (leito abaixo da água para profundidade e margens fechadas sem frestas)
  const ySolido = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] === AGUA_MAR) {
      ySolido[i] = elevacao[i];
    } else if (temAgua[i]) {
      ySolido[i] = yAguaMapa[i] - 0.28;
    } else {
      ySolido[i] = elevacao[i];
    }
  }

  // Pré-calcula cantos, pontos médios e centro de cada tile usando o módulo compartilhado
  const dadosRelevo: DadosRelevoSuperficie = {
    tamanho,
    lajes,
    elevacao,
    altitude,
    tipoAgua,
    tile,
    nivelMar,
    tamanhoPlanicies,
  };
  // cantos: [yNW, ySW, ySE, yNE], mids: [midN, midW, midS, midE]
  const cantos = new Float32Array(n * 4);
  const mids = new Float32Array(n * 4);
  const yCentros = new Float32Array(n);
  const flagsTop = new Uint8Array(n); // bit 0: usarCentro, bit 1: diagSWNE
  const auxGeo = criarGeometriaTopTileVazia();

  for (let gz = 0; gz < tamanho; gz++) {
    const row = gz * tamanho;
    for (let gx = 0; gx < tamanho; gx++) {
      const i = row + gx;
      calcularGeometriaTopTile(dadosRelevo, gx, gz, auxGeo, alturaDegrau);
      const o = i * 4;
      cantos[o] = auxGeo.yNW;
      cantos[o + 1] = auxGeo.ySW;
      cantos[o + 2] = auxGeo.ySE;
      cantos[o + 3] = auxGeo.yNE;
      mids[o] = auxGeo.midN;
      mids[o + 1] = auxGeo.midW;
      mids[o + 2] = auxGeo.midS;
      mids[o + 3] = auxGeo.midE;
      yCentros[i] = auxGeo.yCentro;
      flagsTop[i] = (auxGeo.usarCentro ? 1 : 0) | (auxGeo.diagSWNE ? 2 : 0);
    }
  }

  const getCanto = (x: number, z: number, cantoIdx: number): number => {
    if (x < 0 || z < 0 || x >= tamanho || z >= tamanho) return -3.4;
    return cantos[(z * tamanho + x) * 4 + cantoIdx];
  };

  /** Oclusão ambiente simétrica por vértice de canto (0.745 a 1.0) sem emendas entre rampa e base. */
  const aoVerticeCanto = (vx: number, vz: number, yV: number): number => {
    let occ = 0;
    const checar = (tx: number, tz: number, cIdx: number) => {
      if (tx < 0 || tz < 0 || tx >= tamanho || tz >= tamanho) return;
      const idx = tz * tamanho + tx;
      const yc = cantos[idx * 4 + cIdx];
      if (yc > yV + 0.25) {
        occ += 1.0;
      } else if (ySolido[idx] > yV + 0.25) {
        occ += 0.35;
      }
    };
    checar(vx - 1, vz - 1, 2); // SE de (vx-1, vz-1)
    checar(vx, vz - 1, 1);     // SW de (vx, vz-1)
    checar(vx - 1, vz, 3);     // NE de (vx-1, vz)
    checar(vx, vz, 0);         // NW de (vx, vz)
    return 1.0 - Math.min(3.0, occ) * 0.085;
  };

  const getYAgua = (x: number, z: number): number => {
    if (x < 0 || z < 0 || x >= tamanho || z >= tamanho) return ALTURA_AGUA_MAR;
    const idx = z * tamanho + x;
    return temAgua[idx] ? yAguaMapa[idx] : -999;
  };

  const chunksTerreno: BufferChunkTerreno[] = [];
  const chunksAgua: BufferChunkAgua[] = [];

  // Acumuladores dinâmicos para instâncias de props (stride = 9)
  const propsMap = new Map<TipoProp, number[]>();
  const addProp = (
    tipo: TipoProp,
    x: number,
    y: number,
    z: number,
    escala: number,
    rotY: number,
    r: number,
    g: number,
    b: number,
    vento: number,
  ) => {
    let arr = propsMap.get(tipo);
    if (!arr) {
      arr = [];
      propsMap.set(tipo, arr);
    }
    arr.push(x, y, z, escala, rotY, r, g, b, vento);
  };

  for (let cz = 0; cz < numChunks; cz++) {
    for (let cx = 0; cx < numChunks; cx++) {
      const startX = cx * TAMANHO_CHUNK;
      const startZ = cz * TAMANHO_CHUNK;
      const endX = Math.min(tamanho, startX + TAMANHO_CHUNK);
      const endZ = Math.min(tamanho, startZ + TAMANHO_CHUNK);

      const pos: number[] = [];
      const norm: number[] = [];
      const uv: number[] = [];
      const col: number[] = [];
      const idxArr: number[] = [];
      let vCount = 0;
      let minY = 999;
      let maxY = -999;

      const wPos: number[] = [];
      const wTipo: number[] = [];
      const wProf: number[] = [];
      const wFluxo: number[] = [];
      const wEspuma: number[] = [];
      const wIdx: number[] = [];
      let wCount = 0;
      let wMinY = 999;
      let wMaxY = -999;

      const emitirTriTop = (
        ax: number, ay: number, az: number, au: number, av: number, ar: number, ag: number, ab: number,
        bx: number, by: number, bz: number, bu: number, bv: number, br: number, bg: number, bb: number,
        cx0: number, cy0: number, cz0: number, cu: number, cv: number, cr: number, cg: number, cb: number,
      ) => {
        const ux = bx - ax;
        const uy = by - ay;
        const uz = bz - az;
        const vx = cx0 - ax;
        const vy = cy0 - ay;
        const vz = cz0 - az;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-6) {
          const inv = 1 / len;
          nx *= inv;
          ny *= inv;
          nz *= inv;
        } else {
          nx = 0;
          ny = 1;
          nz = 0;
        }

        pos.push(ax, ay, az, bx, by, bz, cx0, cy0, cz0);
        norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
        uv.push(au, av, bu, bv, cu, cv);
        col.push(ar, ag, ab, br, bg, bb, cr, cg, cb);
        idxArr.push(vCount, vCount + 1, vCount + 2);
        vCount += 3;

        if (ay < minY) minY = ay;
        if (by < minY) minY = by;
        if (cy0 < minY) minY = cy0;
        if (ay > maxY) maxY = ay;
        if (by > maxY) maxY = by;
        if (cy0 > maxY) maxY = cy0;
      };

      const emitirFaixaParedeQuad = (
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        nx: number, ny: number, nz: number,
        baseYA: number, baseYB: number,
        lr: number, lg: number, lb: number,
        sombraFace: number,
        aoTopoBase: number,
        aoBaseRef: number,
        uvRect: [number, number, number, number],
        ancorarNoTopo: boolean,
      ) => {
        const [u0, v0, u1, v1] = uvRect;
        const hA = Math.max(0, ay - baseYA);
        const hB = Math.max(0, by - baseYB);
        const temA = hA > 1e-4;
        const temB = hB > 1e-4;
        if (!temA && !temB) return;

        // Regra `sideVBottom(y)` de criador-de-blocos-e-assets: ancora o topo da textura lateral
        // (borda granulada de 4 px) em v1 para nunca esticar a grama/neve na parede;
        // em barrancos inferiores altos, mapeia [v0, v1] normalmente.
        const vSpan = v1 - v0;
        const vBotA = ancorarNoTopo ? v1 - vSpan * clamp(hA, 0.05, 1.0) : v0;
        const vBotB = ancorarNoTopo ? v1 - vSpan * clamp(hB, 0.05, 1.0) : v0;

        const aoTA = aoTopoBase * sombraFace;
        const aoBA = aoBaseRef * sombraFace;

        if (temA && temB) {
          pos.push(ax, ay, az, ax, baseYA, az, bx, baseYB, bz, bx, by, bz);
          norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
          uv.push(u0, v1, u0, vBotA, u1, vBotB, u1, v1);
          col.push(
            lr * aoTA, lg * aoTA, lb * aoTA,
            lr * aoBA, lg * aoBA, lb * aoBA,
            lr * aoBA, lg * aoBA, lb * aoBA,
            lr * aoTA, lg * aoTA, lb * aoTA,
          );
          idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
          vCount += 4;
        } else if (temA) {
          pos.push(ax, ay, az, ax, baseYA, az, bx, by, bz);
          norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
          uv.push(u0, v1, u0, vBotA, u1, v1);
          col.push(
            lr * aoTA, lg * aoTA, lb * aoTA,
            lr * aoBA, lg * aoBA, lb * aoBA,
            lr * aoTA, lg * aoTA, lb * aoTA,
          );
          idxArr.push(vCount, vCount + 1, vCount + 2);
          vCount += 3;
        } else {
          pos.push(ax, ay, az, bx, baseYB, bz, bx, by, bz);
          norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
          uv.push(u0, v1, u1, vBotB, u1, v1);
          col.push(
            lr * aoTA, lg * aoTA, lb * aoTA,
            lr * aoBA, lg * aoBA, lb * aoBA,
            lr * aoTA, lg * aoTA, lb * aoTA,
          );
          idxArr.push(vCount, vCount + 1, vCount + 2);
          vCount += 3;
        }

        const bMin = Math.min(baseYA, baseYB);
        const tMax = Math.max(ay, by);
        if (bMin < minY) minY = bMin;
        if (tMax > maxY) maxY = tMax;
      };

      const emitirParedeQuad = (
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        nx: number, ny: number, nz: number,
        baseYA: number, baseYB: number,
        lr: number, lg: number, lb: number,
        sombraFace: number,
        uvLado: [number, number, number, number],
        variacaoTopo: number,
      ) => {
        const hA = Math.max(0, ay - baseYA);
        const hB = Math.max(0, by - baseYB);
        const maxH = Math.max(hA, hB);
        if (maxH <= 1e-4) return;

        // Somente a faixa superior de 1,0 bloco usa a textura lateral de superfície (com borda do topo);
        // abaixo dela, barrancos altos exibem rocha estratificada neutra sem esticar a grama.
        const limiarBloco = 1.0;
        const aoBaseGeral = lerp(0.88, 0.68, clamp(maxH / 2.2, 0, 1));

        if (maxH <= limiarBloco + 1e-4) {
          emitirFaixaParedeQuad(
            ax, ay, az, bx, by, bz, nx, ny, nz,
            baseYA, baseYB,
            variacaoTopo, variacaoTopo, variacaoTopo,
            sombraFace, 1.0, aoBaseGeral, uvLado, true,
          );
          return;
        }

        const midBaseA = Math.max(baseYA, ay - limiarBloco);
        const midBaseB = Math.max(baseYB, by - limiarBloco);
        const aoMid = lerp(1.0, aoBaseGeral, clamp(limiarBloco / maxH, 0, 1));

        emitirFaixaParedeQuad(
          ax, ay, az, bx, by, bz, nx, ny, nz,
          midBaseA, midBaseB,
          variacaoTopo, variacaoTopo, variacaoTopo,
          sombraFace, 1.0, aoMid, uvLado, true,
        );
        emitirFaixaParedeQuad(
          ax, midBaseA, az, bx, midBaseB, bz, nx, ny, nz,
          baseYA, baseYB,
          lr, lg, lb,
          sombraFace, aoMid, aoBaseGeral, uvParede, false,
        );
      };

      const emitirParedeBorda = (
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        nx: number, ny: number, nz: number,
        baseYA: number, baseYB: number,
        lr: number, lg: number, lb: number,
        sombraFace: number,
        uvLado: [number, number, number, number],
        variacaoTopo: number,
      ) => {
        const eps = 0.008;
        const dA = ay - baseYA;
        const dB = by - baseYB;
        if (dA <= eps && dB <= eps) return;

        if (dA > eps && dB < -eps) {
          const t = dA / (dA - dB);
          const mx = lerp(ax, bx, t);
          const my = lerp(ay, by, t);
          const mz = lerp(az, bz, t);
          emitirParedeQuad(ax, ay, az, mx, my, mz, nx, ny, nz, baseYA, my, lr, lg, lb, sombraFace, uvLado, variacaoTopo);
        } else if (dB > eps && dA < -eps) {
          const t = dA / (dA - dB);
          const mx = lerp(ax, bx, t);
          const my = lerp(ay, by, t);
          const mz = lerp(az, bz, t);
          emitirParedeQuad(mx, my, mz, bx, by, bz, nx, ny, nz, my, baseYB, lr, lg, lb, sombraFace, uvLado, variacaoTopo);
        } else {
          emitirParedeQuad(
            ax, ay, az,
            bx, by, bz,
            nx, ny, nz,
            Math.min(ay, baseYA),
            Math.min(by, baseYB),
            lr, lg, lb, sombraFace, uvLado, variacaoTopo,
          );
        }
      };

      const emitirQuadAgua = (
        x0: number,
        z0: number,
        x1: number,
        z1: number,
        yNWw: number,
        ySWw: number,
        ySEw: number,
        yNEw: number,
        codigo: number,
        prof: number,
        fx: number,
        fz: number,
        espuma: number,
      ) => {
        wPos.push(x0, yNWw, z0, x0, ySWw, z1, x1, ySEw, z1, x1, yNEw, z0);
        wTipo.push(codigo, codigo, codigo, codigo);
        wProf.push(prof, prof, prof, prof);
        wFluxo.push(fx, fz, fx, fz, fx, fz, fx, fz);
        wEspuma.push(espuma, espuma, espuma, espuma);
        wIdx.push(wCount, wCount + 1, wCount + 2, wCount, wCount + 2, wCount + 3);
        wCount += 4;
        const yMinQ = Math.min(yNWw, ySWw, ySEw, yNEw);
        const yMaxQ = Math.max(yNWw, ySWw, ySEw, yNEw);
        if (yMinQ < wMinY) wMinY = yMinQ;
        if (yMaxQ > wMaxY) wMaxY = yMaxQ;
      };

      const limiarRampaAgua = alturaDegrau * 2.0 + 0.02; // rampa suave para quedas de 1 a 2 lajes (<= 0,50)
      const cantoAguaSuave = (vx: number, vz: number, yRef: number): number => {
        let soma = yRef;
        let cont = 1;
        const somar = (tx: number, tz: number) => {
          const v = getYAgua(tx, tz);
          if (v > -50 && Math.abs(v - yRef) <= limiarRampaAgua) {
            soma += v;
            cont++;
          }
        };
        somar(vx - 1, vz - 1);
        somar(vx, vz - 1);
        somar(vx - 1, vz);
        somar(vx, vz);
        return soma / cont;
      };

      const emitirCachoeira = (
        ax: number,
        ay: number,
        az: number,
        bx: number,
        by: number,
        bz: number,
        baseY: number,
      ) => {
        wPos.push(ax, ay, az, ax, baseY, az, bx, baseY, bz, bx, by, bz);
        wTipo.push(6, 6, 6, 6);
        wProf.push(0.25, 0.25, 0.25, 0.25);
        wFluxo.push(0, 1.0, 0, 1.0, 0, 1.0, 0, 1.0);
        wEspuma.push(0.0, 0.0, 0.0, 0.0);
        wIdx.push(wCount, wCount + 1, wCount + 2, wCount, wCount + 2, wCount + 3);
        wCount += 4;
        if (baseY < wMinY) wMinY = baseY;
        if (ay > wMaxY) wMaxY = ay;
      };

      for (let gz = startZ; gz < endZ; gz++) {
        const row = gz * tamanho;
        const z0 = gz - metade;
        const z1 = z0 + 1;
        const zc = z0 + 0.5;
        for (let gx = startX; gx < endX; gx++) {
          const i = row + gx;
          const x0 = gx - metade;
          const x1 = x0 + 1;
          const xc = x0 + 0.5;
          const y = ySolido[i];
          const tIdx = tile[i];
          const bIdx = bioma[i];
          const def = LISTA_TILES[tIdx];

          const o = i * 4;
          const yNW = cantos[o];
          const ySW = cantos[o + 1];
          const ySE = cantos[o + 2];
          const yNE = cantos[o + 3];
          const midN = mids[o];
          const midW = mids[o + 1];
          const midS = mids[o + 2];
          const midE = mids[o + 3];
          const yC = yCentros[i];
          const flag = flagsTop[i];
          const usarCentro = (flag & 1) !== 0;
          const diagSWNE = (flag & 2) !== 0;

          // Variação sutil de cor por tile (ruído de baixa frequência) para quebrar repetição
          const macro = ruidoCor.fbmSigned(gx * 0.045, gz * 0.045, 2) * 0.075;
          const micro = (hash2D(gx, gz, seedNum ^ 313) - 0.5) * 0.032;
          const variacao = 1.0 + macro + micro;
          const tintR = clamp(variacao, 0.84, 1.16);
          const tintG = clamp(variacao + macro * 0.15, 0.84, 1.16);
          const tintB = clamp(variacao - macro * 0.12, 0.84, 1.16);

          const [u0, v0, u1, v1] = uvTiles[tIdx];
          const ao0 = aoVerticeCanto(gx, gz, yNW);
          const ao1 = aoVerticeCanto(gx, gz + 1, ySW);
          const ao2 = aoVerticeCanto(gx + 1, gz + 1, ySE);
          const ao3 = aoVerticeCanto(gx + 1, gz, yNE);

          const r0 = tintR * ao0, g0 = tintG * ao0, b0 = tintB * ao0;
          const r1 = tintR * ao1, g1 = tintG * ao1, b1 = tintB * ao1;
          const r2 = tintR * ao2, g2 = tintG * ao2, b2 = tintB * ao2;
          const r3 = tintR * ao3, g3 = tintG * ao3, b3 = tintB * ao3;

          const plano =
            Math.abs(yNW - ySW) < 1e-4 &&
            Math.abs(yNW - ySE) < 1e-4 &&
            Math.abs(yNW - yNE) < 1e-4;

          const normalBilinear = (su: number, sv: number): [number, number, number] => {
            const dyDu = (yNE - yNW) * (1 - sv) + (ySE - ySW) * sv;
            const dyDv = (ySW - yNW) * (1 - su) + (ySE - yNE) * su;
            const len = Math.hypot(-dyDu, 1, -dyDv) || 1;
            return [-dyDu / len, 1 / len, -dyDv / len];
          };

          if (plano) {
            pos.push(x0, yNW, z0, x0, ySW, z1, x1, ySE, z1, x1, yNE, z0);
            norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
            uv.push(u0, v1, u0, v0, u1, v0, u1, v1);
            col.push(r0, g0, b0, r1, g1, b1, r2, g2, b2, r3, g3, b3);
            if (ao0 + ao2 < ao1 + ao3) {
              idxArr.push(vCount + 1, vCount + 2, vCount + 3, vCount + 1, vCount + 3, vCount);
            } else {
              idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
            }
            vCount += 4;
            if (yNW < minY) minY = yNW;
            if (yNW > maxY) maxY = yNW;
          } else {
            const twist = Math.abs(yNW + ySE - (yNE + ySW));
            const segs = twist < 1e-4 ? 1 : 2;
            for (let sz = 0; sz < segs; sz++) {
              const sv0 = sz / segs;
              const sv1 = (sz + 1) / segs;
              const za = z0 + sv0;
              const zb = z0 + sv1;
              const tv0 = lerp(v1, v0, sv0);
              const tv1 = lerp(v1, v0, sv1);
              for (let sx = 0; sx < segs; sx++) {
                const su0 = sx / segs;
                const su1 = (sx + 1) / segs;
                const xa = x0 + su0;
                const xb = x0 + su1;
                const tu0 = lerp(u0, u1, su0);
                const tu1 = lerp(u0, u1, su1);

                const p00y = avaliarBilinear(su0, sv0, yNW, yNE, ySW, ySE);
                const p10y = avaliarBilinear(su1, sv0, yNW, yNE, ySW, ySE);
                const p11y = avaliarBilinear(su1, sv1, yNW, yNE, ySW, ySE);
                const p01y = avaliarBilinear(su0, sv1, yNW, yNE, ySW, ySE);

                const n00 = normalBilinear(su0, sv0);
                const n10 = normalBilinear(su1, sv0);
                const n11 = normalBilinear(su1, sv1);
                const n01 = normalBilinear(su0, sv1);

                const a00 = avaliarBilinear(su0, sv0, ao0, ao3, ao1, ao2);
                const a10 = avaliarBilinear(su1, sv0, ao0, ao3, ao1, ao2);
                const a11 = avaliarBilinear(su1, sv1, ao0, ao3, ao1, ao2);
                const a01 = avaliarBilinear(su0, sv1, ao0, ao3, ao1, ao2);

                pos.push(xa, p00y, za, xa, p01y, zb, xb, p11y, zb, xb, p10y, za);
                norm.push(
                  n00[0], n00[1], n00[2],
                  n01[0], n01[1], n01[2],
                  n11[0], n11[1], n11[2],
                  n10[0], n10[1], n10[2],
                );
                uv.push(tu0, tv0, tu0, tv1, tu1, tv1, tu1, tv0);
                col.push(
                  tintR * a00, tintG * a00, tintB * a00,
                  tintR * a01, tintG * a01, tintB * a01,
                  tintR * a11, tintG * a11, tintB * a11,
                  tintR * a10, tintG * a10, tintB * a10,
                );
                idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
                vCount += 4;

                const lo = Math.min(p00y, p01y, p11y, p10y);
                const hi = Math.max(p00y, p01y, p11y, p10y);
                if (lo < minY) minY = lo;
                if (hi > maxY) maxY = hi;
              }
            }
          }

          // Cor lateral da rocha inferior em barrancos altos (mistura sutil com o bioma)
          const tl = tIdx * 3;
          const bl = bIdx * 3;
          const lr = lerp(TILE_LATERAL_LIN[tl], BIOMA_LATERAL_LIN[bl], 0.45) * variacao;
          const lg = lerp(TILE_LATERAL_LIN[tl + 1], BIOMA_LATERAL_LIN[bl + 1], 0.45) * variacao;
          const lb = lerp(TILE_LATERAL_LIN[tl + 2], BIOMA_LATERAL_LIN[bl + 2], 0.45) * variacao;
          const uvLado = uvLados[tIdx];

          // Paredes laterais (usando as alturas exatas dos cantos dos vizinhos; apenas faces expostas)
          emitirParedeBorda(
            x0, ySW, z1, x1, ySE, z1, 0, 0, 1,
            getCanto(gx, gz + 1, 0), getCanto(gx, gz + 1, 3),
            lr, lg, lb, 0.98, uvLado, variacao,
          );
          emitirParedeBorda(
            x1, ySE, z1, x1, yNE, z0, 1, 0, 0,
            getCanto(gx + 1, gz, 1), getCanto(gx + 1, gz, 0),
            lr, lg, lb, 0.84, uvLado, variacao,
          );
          emitirParedeBorda(
            x1, yNE, z0, x0, yNW, z0, 0, 0, -1,
            getCanto(gx, gz - 1, 2), getCanto(gx, gz - 1, 1),
            lr, lg, lb, 0.78, uvLado, variacao,
          );
          emitirParedeBorda(
            x0, yNW, z0, x0, ySW, z1, -1, 0, 0,
            getCanto(gx - 1, gz, 3), getCanto(gx - 1, gz, 2),
            lr, lg, lb, 0.88, uvLado, variacao,
          );

          // Superfície de água animada
          if (temAgua[i]) {
            const ya = yAguaMapa[i];
            const codigo = codigoAguaShader(def.camadaAgua);
            let prof = 0.5;
            if (tipoAgua[i] === AGUA_MAR) {
              prof = clamp((nivelMar - altitude[i]) / Math.max(0.08, nivelMar), 0.04, 1.0);
              if (def.id === 'recife_raso' || def.id === 'banco_de_areia_submerso') {
                prof = Math.min(prof, 0.14);
              }
            } else if (def.camadaAgua === 'rio_fundo' || def.camadaAgua === 'lagoa_funda' || def.id === 'agua_escura_profunda') {
              prof = 0.78;
            } else if (def.camadaAgua === 'rio_raso' || def.camadaAgua === 'lagoa_rasa' || def.camadaAgua === 'oasis') {
              prof = 0.24;
            } else if (def.camadaAgua === 'pantano') {
              prof = 0.42;
            } else if (def.camadaAgua === 'corredeira' || def.camadaAgua === 'cachoeira') {
              prof = 0.18;
            } else if (def.camadaAgua === 'gelo') {
              prof = 0.3;
            }

            let encostaTerra = false;
            if (
              (gx > 0 && !temAgua[i - 1]) ||
              (gx + 1 < tamanho && !temAgua[i + 1]) ||
              (gz > 0 && !temAgua[i - tamanho]) ||
              (gz + 1 < tamanho && !temAgua[i + tamanho])
            ) {
              encostaTerra = true;
            }
            let espuma = 0.0;
            if (encostaTerra && codigo !== 4 && codigo !== 5) espuma = 0.78;
            if (codigo === 2 || def.camadaAgua === 'foz') espuma = Math.max(espuma, 0.92);
            if (tipoAgua[i] === AGUA_MAR && prof < 0.22) {
              espuma = Math.max(espuma, (1 - prof / 0.22) * 0.48);
            }

            const fx = fluxoDirX[i];
            const fz = fluxoDirY[i];
            const ehRioRampa = tipoAgua[i] === AGUA_RIO;
            const ywNW = ehRioRampa ? cantoAguaSuave(gx, gz, ya) : ya;
            const ywSW = ehRioRampa ? cantoAguaSuave(gx, gz + 1, ya) : ya;
            const ywSE = ehRioRampa ? cantoAguaSuave(gx + 1, gz + 1, ya) : ya;
            const ywNE = ehRioRampa ? cantoAguaSuave(gx + 1, gz, ya) : ya;
            emitirQuadAgua(x0, z0, x1, z1, ywNW, ywSW, ywSE, ywNE, codigo, prof, fx, fz, espuma);

            if (tipoAgua[i] === AGUA_RIO || tipoAgua[i] === AGUA_LAGOA || tipoAgua[i] === AGUA_OASIS) {
              const limiarQueda = limiarRampaAgua;
              const yaS = getYAgua(gx, gz + 1);
              const yaL = getYAgua(gx + 1, gz);
              const yaN = getYAgua(gx, gz - 1);
              const yaO = getYAgua(gx - 1, gz);
              if (yaS > -50 && ya > yaS + limiarQueda) emitirCachoeira(x0, ywSW, z1, x1, ywSE, z1, yaS);
              if (yaL > -50 && ya > yaL + limiarQueda) emitirCachoeira(x1, ywSE, z1, x1, ywNE, z0, yaL);
              if (yaN > -50 && ya > yaN + limiarQueda) emitirCachoeira(x1, ywNE, z0, x0, ywNW, z0, yaN);
              if (yaO > -50 && ya > yaO + limiarQueda) emitirCachoeira(x0, ywNW, z0, x0, ywSW, z1, yaO);
            }
          }

          // Coleta determinística de props 3D (ancorados exatamente na superfície inclinada ou plana)
          if (def.prop && def.densidadeProp) {
            const ehArvore = TIPOS_ARVORE_EXATA.has(def.prop);
            // Troncos de árvore têm exatamente 1 tile de diâmetro: no máximo 1 árvore centrada por tile
            const qtd = ehArvore ? 1 : (def.qtdPorTile ?? 1);
            const bInfo = LISTA_BIOMAS[bIdx];
            const ventoBioma = bInfo ? bInfo.ventoIntensidade : 0.6;
            const [pr0, pg0, pb0] = hexParaRgb(def.corProp ?? def.cor);
            const baseEsc = def.escalaProp ?? 1.0;

            auxGeo.yNW = yNW;
            auxGeo.ySW = ySW;
            auxGeo.ySE = ySE;
            auxGeo.yNE = yNE;
            auxGeo.midN = midN;
            auxGeo.midW = midW;
            auxGeo.midS = midS;
            auxGeo.midE = midE;
            auxGeo.yCentro = yC;
            auxGeo.usarCentro = usarCentro;
            auxGeo.diagSWNE = diagSWNE;
            auxGeo.yBase = y;
            const inclinado =
              Math.max(Math.abs(yNW - ySE), Math.abs(ySW - yNE), Math.abs(yC - yNW)) > 0.12;
            const afundarTerra = ehArvore ? (inclinado ? 0.25 : 0.05) : (inclinado ? 0.08 : 0.02);

            for (let q = 0; q < qtd; q++) {
              if (!propInstanciaVisivel(def, gx, gz, q, tamanho, seedNum, espacamentoFloresta)) continue;

              const jx = ehArvore ? 0 : (hash2D(gx + q * 17, gz + 3, seedNum ^ 101) - 0.5) * 0.66;
              const jz = ehArvore ? 0 : (hash2D(gx + 7, gz + q * 29, seedNum ^ 211) - 0.5) * 0.66;
              const rot = ehArvore
                ? Math.floor(hash2D(gx + q * 11, gz + 13, seedNum ^ 307) * 6) * (Math.PI / 3)
                : hash2D(gx + q * 11, gz + 13, seedNum ^ 307) * Math.PI * 2;

              // Árvores variam entre 6 e 10 blocos inteiros (modelos base têm exatamente 8.0 blocos)
              const alturaArvoreBlocos = 6 + Math.floor(hash2D(gx + 19, gz + q * 31, seedNum ^ 409) * 5);
              const escVar = 0.82 + hash2D(gx + 19, gz + q * 31, seedNum ^ 409) * 0.36;
              const esc = ehArvore ? alturaArvoreBlocos / 8.0 : baseEsc * escVar * (q === 0 ? 1 : 0.84);
              const corVar = 0.88 + hash2D(gx + 23, gz + q * 37, seedNum ^ 503) * 0.24;

              const py = !temAgua[i]
                ? avaliarAlturaNaSuperficie(auxGeo, 0.5 + jx, 0.5 + jz) - afundarTerra
                : def.prop === 'vitoria_regia'
                  ? yAguaMapa[i] + 0.025
                  : def.prop === 'conchas'
                    ? yAguaMapa[i] + 0.015
                    : yAguaMapa[i] - 0.12;

              const tipoProp: TipoProp =
                def.prop === 'pinheiro_neve' && temperatura && temperatura[i] > TEMP_MAX_NEVE
                  ? 'pinheiro'
                  : def.prop;

              addProp(
                tipoProp,
                x0 + 0.5 + jx,
                py,
                z0 + 0.5 + jz,
                esc,
                rot,
                clamp((pr0 / 255) * corVar, 0, 1),
                clamp((pg0 / 255) * corVar, 0, 1),
                clamp((pb0 / 255) * corVar, 0, 1),
                ventoBioma,
              );
            }
          }
        }
      }

      if (vCount > 0) {
        chunksTerreno.push({
          cx,
          cz,
          positions: new Float32Array(pos),
          normals: new Float32Array(norm),
          uvs: new Float32Array(uv),
          colors: new Float32Array(col),
          indices: new Uint32Array(idxArr),
          minY,
          maxY,
        });
      }

      if (wCount > 0) {
        chunksAgua.push({
          cx,
          cz,
          positions: new Float32Array(wPos),
          tipos: new Float32Array(wTipo),
          profundidades: new Float32Array(wProf),
          fluxos: new Float32Array(wFluxo),
          espumas: new Float32Array(wEspuma),
          indices: new Uint32Array(wIdx),
          minY: wMinY,
          maxY: wMaxY,
        });
      }
    }
  }

  const lotesProps: LotePropInstancias[] = [];
  for (const [tipo, arr] of propsMap.entries()) {
    lotesProps.push({
      tipo,
      quantidade: arr.length / 9,
      dados: new Float32Array(arr),
    });
  }

  return { chunksTerreno, chunksAgua, lotesProps };
}

/**
 * Constrói uma única BufferGeometry de terreno e uma de água para um chunk 16×16
 * em coordenadas globais de mundo `(cx*16 + lx, cz*16 + lz)`, usando o halo 18×18
 * para garantir emendas perfeitas entre chunks vizinhos.
 *
 * Suporta `lod = 1` (completo), `lod = 2` (2×2) e `lod = 4` (4×4) com saias (skirts)
 * nas bordas para eliminar frestas entre níveis de detalhe adjacentes.
 */
export function construirMalhaChunk(
  dados: DadosChunkPuro,
  seedNum: number,
  ruidoCor: RuidoSimplex2D,
  parametros: ParametrosGeracao,
  gerarProps = true,
): {
  malhaTerreno: BufferChunkTerreno | null;
  malhaAgua: BufferChunkAgua | null;
  lotesProps: LotePropInstancias[];
} {
  const { cx, cz, lod: lodRaw, dimHalo1, haloLajes, haloElevacao, haloAltitude, haloTipoAgua, haloAguaLajes, haloTile } = dados;
  const lod = lodRaw === 4 ? 4 : lodRaw === 2 ? 2 : 1;
  const origemX = cx * TAMANHO_CHUNK;
  const origemZ = cz * TAMANHO_CHUNK;
  const nivelMar = parametros.nivelMar;
  const alturaDegrau = ALTURA_DEGRAU;

  const { uvTiles, uvLados, uvParede } = obterCacheUvsAtlas();

  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idxArr: number[] = [];
  let vCount = 0;
  let minY = 999;
  let maxY = -999;

  const wPos: number[] = [];
  const wTipo: number[] = [];
  const wProf: number[] = [];
  const wFluxo: number[] = [];
  const wEspuma: number[] = [];
  const wIdx: number[] = [];
  let wCount = 0;
  let wMinY = 999;
  let wMaxY = -999;

  const emitirFaixaParedeQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    nx: number, ny: number, nz: number,
    baseYA: number, baseYB: number,
    lr: number, lg: number, lb: number,
    sombraFace: number,
    aoTopoBase: number,
    aoBaseRef: number,
    uvRect: [number, number, number, number],
    ancorarNoTopo: boolean,
  ) => {
    const [u0, v0, u1, v1] = uvRect;
    const hA = Math.max(0, ay - baseYA);
    const hB = Math.max(0, by - baseYB);
    const temA = hA > 1e-4;
    const temB = hB > 1e-4;
    if (!temA && !temB) return;

    const vSpan = v1 - v0;
    const vBotA = ancorarNoTopo ? v1 - vSpan * clamp(hA, 0.05, 1.0) : v0;
    const vBotB = ancorarNoTopo ? v1 - vSpan * clamp(hB, 0.05, 1.0) : v0;
    const aoTA = aoTopoBase * sombraFace;
    const aoBA = aoBaseRef * sombraFace;

    if (temA && temB) {
      pos.push(ax, ay, az, ax, baseYA, az, bx, baseYB, bz, bx, by, bz);
      norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uv.push(u0, v1, u0, vBotA, u1, vBotB, u1, v1);
      col.push(
        lr * aoTA, lg * aoTA, lb * aoTA,
        lr * aoBA, lg * aoBA, lb * aoBA,
        lr * aoBA, lg * aoBA, lb * aoBA,
        lr * aoTA, lg * aoTA, lb * aoTA,
      );
      idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
      vCount += 4;
    } else if (temA) {
      pos.push(ax, ay, az, ax, baseYA, az, bx, by, bz);
      norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uv.push(u0, v1, u0, vBotA, u1, v1);
      col.push(
        lr * aoTA, lg * aoTA, lb * aoTA,
        lr * aoBA, lg * aoBA, lb * aoBA,
        lr * aoTA, lg * aoTA, lb * aoTA,
      );
      idxArr.push(vCount, vCount + 1, vCount + 2);
      vCount += 3;
    } else {
      pos.push(ax, ay, az, bx, baseYB, bz, bx, by, bz);
      norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uv.push(u0, v1, u1, vBotB, u1, v1);
      col.push(
        lr * aoTA, lg * aoTA, lb * aoTA,
        lr * aoBA, lg * aoBA, lb * aoBA,
        lr * aoTA, lg * aoTA, lb * aoTA,
      );
      idxArr.push(vCount, vCount + 1, vCount + 2);
      vCount += 3;
    }
    const bMin = Math.min(baseYA, baseYB);
    const tMax = Math.max(ay, by);
    if (bMin < minY) minY = bMin;
    if (tMax > maxY) maxY = tMax;
  };

  const emitirParedeQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    nx: number, ny: number, nz: number,
    baseYA: number, baseYB: number,
    lr: number, lg: number, lb: number,
    sombraFace: number,
    uvLado: [number, number, number, number],
    variacaoTopo: number,
  ) => {
    const maxH = Math.max(Math.max(0, ay - baseYA), Math.max(0, by - baseYB));
    if (maxH <= 1e-4) return;
    const limiarBloco = 1.0;
    const aoBaseGeral = lerp(0.88, 0.68, clamp(maxH / 2.2, 0, 1));
    if (maxH <= limiarBloco + 1e-4) {
      emitirFaixaParedeQuad(
        ax, ay, az, bx, by, bz, nx, ny, nz, baseYA, baseYB,
        variacaoTopo, variacaoTopo, variacaoTopo,
        sombraFace, 1.0, aoBaseGeral, uvLado, true,
      );
      return;
    }
    const midBaseA = Math.max(baseYA, ay - limiarBloco);
    const midBaseB = Math.max(baseYB, by - limiarBloco);
    const aoMid = lerp(1.0, aoBaseGeral, clamp(limiarBloco / maxH, 0, 1));
    emitirFaixaParedeQuad(
      ax, ay, az, bx, by, bz, nx, ny, nz, midBaseA, midBaseB,
      variacaoTopo, variacaoTopo, variacaoTopo,
      sombraFace, 1.0, aoMid, uvLado, true,
    );
    emitirFaixaParedeQuad(
      ax, midBaseA, az, bx, midBaseB, bz, nx, ny, nz, baseYA, baseYB,
      lr, lg, lb, sombraFace, aoMid, aoBaseGeral, uvParede, false,
    );
  };

  const emitirParedeBorda = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    nx: number, ny: number, nz: number,
    baseYA: number, baseYB: number,
    lr: number, lg: number, lb: number,
    sombraFace: number,
    uvLado: [number, number, number, number],
    variacaoTopo: number,
  ) => {
    const eps = 0.008;
    const dA = ay - baseYA;
    const dB = by - baseYB;
    if (dA <= eps && dB <= eps) return;
    if (dA > eps && dB < -eps) {
      const t = dA / (dA - dB);
      const mx = lerp(ax, bx, t), my = lerp(ay, by, t), mz = lerp(az, bz, t);
      emitirParedeQuad(ax, ay, az, mx, my, mz, nx, ny, nz, baseYA, my, lr, lg, lb, sombraFace, uvLado, variacaoTopo);
    } else if (dB > eps && dA < -eps) {
      const t = dA / (dA - dB);
      const mx = lerp(ax, bx, t), my = lerp(ay, by, t), mz = lerp(az, bz, t);
      emitirParedeQuad(mx, my, mz, bx, by, bz, nx, ny, nz, my, baseYB, lr, lg, lb, sombraFace, uvLado, variacaoTopo);
    } else {
      emitirParedeQuad(
        ax, ay, az, bx, by, bz, nx, ny, nz,
        Math.min(ay, baseYA), Math.min(by, baseYB),
        lr, lg, lb, sombraFace, uvLado, variacaoTopo,
      );
    }
  };

  // LOD 1: malha completa com cantos resolvidos pela regra oficial (relevoSuperficie.ts)
  if (lod === 1) {
    const haloRef: DadosRelevoChunkHalo = {
      dimHalo1,
      haloLajes,
      haloElevacao,
      haloAltitude,
      haloTipoAgua,
      haloTile,
      nivelMar,
      tamanhoPlanicies: parametros.tamanhoPlanicies,
    };

    const haloN = dimHalo1 * dimHalo1;
    const cantosH = new Float32Array(haloN * 4);
    const yAguaH = new Float32Array(haloN);
    const yFundoH = new Float32Array(haloN);
    const temAguaH = new Uint8Array(haloN);
    const ySolidoH = new Float32Array(haloN);
    const auxGeo = criarGeometriaTopTileVazia();

    // Calcula blocos de água 3D no halo 18×18 usando a altura nivelada em lajes (`haloAguaLajes`)
    for (let i = 0; i < haloN; i++) {
      const def = LISTA_TILES[haloTile[i]];
      const ta = haloTipoAgua[i];
      if (ta === AGUA_MAR || ta === AGUA_FOZ) {
        temAguaH[i] = 1;
        yAguaH[i] = ALTURA_AGUA_MAR;
        yFundoH[i] = Math.min(ALTURA_AGUA_MAR - alturaDegrau, haloElevacao[i]);
        ySolidoH[i] = ta === AGUA_MAR ? haloElevacao[i] : ALTURA_AGUA_MAR - 0.28;
      } else if (ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS) {
        temAguaH[i] = 1;
        const hLaje = haloAguaLajes[i];
        const yTopo = hLaje >= 1
          ? hLaje * alturaDegrau
          : Math.max(ALTURA_AGUA_MAR + alturaDegrau, haloElevacao[i]);
        yAguaH[i] = yTopo;
        yFundoH[i] = Math.min(yTopo - alturaDegrau, haloElevacao[i]);
        ySolidoH[i] = yFundoH[i];
      } else if (def.ehAgua) {
        temAguaH[i] = 1;
        const yTopo = Math.max(ALTURA_AGUA_MAR + 0.05, haloElevacao[i]);
        yAguaH[i] = yTopo;
        yFundoH[i] = Math.min(yTopo - alturaDegrau, haloElevacao[i] - 0.25);
        ySolidoH[i] = yFundoH[i];
      } else {
        ySolidoH[i] = haloElevacao[i];
      }
    }

    // Calcula cantos 18×18 usando exatamente calcularGeometriaTopTileHalo (regra intacta!)
    for (let hz = 0; hz < dimHalo1; hz++) {
      for (let hx = 0; hx < dimHalo1; hx++) {
        calcularGeometriaTopTileHalo(haloRef, hx - 1, hz - 1, auxGeo, alturaDegrau);
        const o = (hz * dimHalo1 + hx) * 4;
        cantosH[o] = auxGeo.yNW;
        cantosH[o + 1] = auxGeo.ySW;
        cantosH[o + 2] = auxGeo.ySE;
        cantosH[o + 3] = auxGeo.yNE;
      }
    }

    // Água de simulação apenas visual nas margens secas vizinhas de blocos d'água
    // (sem física — apenas preenche espaços secos e se sobrepõe suavemente ao bloco de terra/margem)
    const ehAguaSimH = new Uint8Array(haloN);
    const yAguaSimH = new Float32Array(haloN);
    const codAguaSimH = new Float32Array(haloN);
    for (let hz = 0; hz < dimHalo1; hz++) {
      for (let hx = 0; hx < dimHalo1; hx++) {
        const hi = hz * dimHalo1 + hx;
        if (temAguaH[hi]) continue;
        let melhorY = -999;
        let melhorCod = 0;
        const checar = (nx: number, nz: number) => {
          if (nx < 0 || nz < 0 || nx >= dimHalo1 || nz >= dimHalo1) return;
          const ni = nz * dimHalo1 + nx;
          if (!temAguaH[ni]) return;
          const yv = yAguaH[ni];
          if (yv > melhorY) {
            melhorY = yv;
            const codV = codigoAguaShader(LISTA_TILES[haloTile[ni]].camadaAgua);
            melhorCod = codV === 4 || codV === 5 ? codV : codV === 1 || codV === 2 ? 1 : 0;
          }
        };
        checar(hx + 1, hz);
        checar(hx - 1, hz);
        checar(hx, hz + 1);
        checar(hx, hz - 1);
        if (melhorY > -900) {
          const o = hi * 4;
          const yMinTile = Math.min(cantosH[o], cantosH[o + 1], cantosH[o + 2], cantosH[o + 3]);
          const yMaxTile = Math.max(cantosH[o], cantosH[o + 1], cantosH[o + 2], cantosH[o + 3]);
          if (
            yMinTile <= melhorY + alturaDegrau * 1.15 &&
            yMaxTile >= melhorY - alturaDegrau * 2.5
          ) {
            ehAguaSimH[hi] = 1;
            yAguaSimH[hi] = melhorY;
            codAguaSimH[hi] = melhorCod;
          }
        }
      }
    }

    const getCantoH = (hx: number, hz: number, cIdx: number): number => {
      const cxClamped = clamp(hx, 0, dimHalo1 - 1);
      const czClamped = clamp(hz, 0, dimHalo1 - 1);
      return cantosH[(czClamped * dimHalo1 + cxClamped) * 4 + cIdx];
    };

    const aoVerticeCanto = (vhx: number, vhz: number, yV: number): number => {
      let occ = 0;
      const checar = (tx: number, tz: number, cIdx: number) => {
        if (tx < 0 || tz < 0 || tx >= dimHalo1 || tz >= dimHalo1) return;
        const idx = tz * dimHalo1 + tx;
        const yc = cantosH[idx * 4 + cIdx];
        if (yc > yV + 0.25) occ += 1.0;
        else if (ySolidoH[idx] > yV + 0.25) occ += 0.35;
      };
      checar(vhx - 1, vhz - 1, 2);
      checar(vhx, vhz - 1, 1);
      checar(vhx - 1, vhz, 3);
      checar(vhx, vhz, 0);
      return 1.0 - Math.min(3.0, occ) * 0.085;
    };

    const emitirQuadAgua = (
      x0: number, z0: number, x1: number, z1: number,
      yTopo: number,
      codigo: number, prof: number, fx: number, fz: number, espuma: number,
    ) => {
      wPos.push(x0, yTopo, z0, x0, yTopo, z1, x1, yTopo, z1, x1, yTopo, z0);
      wTipo.push(codigo, codigo, codigo, codigo);
      wProf.push(prof, prof, prof, prof);
      wFluxo.push(fx, fz, fx, fz, fx, fz, fx, fz);
      wEspuma.push(espuma, espuma, espuma, espuma);
      wIdx.push(wCount, wCount + 1, wCount + 2, wCount, wCount + 2, wCount + 3);
      wCount += 4;
      if (yTopo < wMinY) wMinY = yTopo;
      if (yTopo > wMaxY) wMaxY = yTopo;
    };

    const emitirFaceLadoAgua = (
      ax: number, az: number, bx: number, bz: number,
      yTopo: number, baseYA: number, baseYB: number,
      codigo: number, prof: number, fx: number, fz: number,
    ) => {
      const eps = 0.004;
      const dA = yTopo - baseYA;
      const dB = yTopo - baseYB;
      if (dA <= eps && dB <= eps) return;

      const emitirTriOuQuad = (
        pAx: number, pAz: number, pAyBase: number,
        pBx: number, pBz: number, pByBase: number,
      ) => {
        const temA = yTopo - pAyBase > eps;
        const temB = yTopo - pByBase > eps;
        if (!temA && !temB) return;
        if (temA && temB) {
          wPos.push(pAx, yTopo, pAz, pAx, pAyBase, pAz, pBx, pByBase, pBz, pBx, yTopo, pBz);
          wTipo.push(codigo, codigo, codigo, codigo);
          wProf.push(prof, prof, prof, prof);
          wFluxo.push(fx, fz, fx, fz, fx, fz, fx, fz);
          wEspuma.push(0, 0, 0, 0);
          wIdx.push(wCount, wCount + 1, wCount + 2, wCount, wCount + 2, wCount + 3);
          wCount += 4;
        } else if (temA) {
          wPos.push(pAx, yTopo, pAz, pAx, pAyBase, pAz, pBx, yTopo, pBz);
          wTipo.push(codigo, codigo, codigo);
          wProf.push(prof, prof, prof);
          wFluxo.push(fx, fz, fx, fz, fx, fz);
          wEspuma.push(0, 0, 0);
          wIdx.push(wCount, wCount + 1, wCount + 2);
          wCount += 3;
        } else {
          wPos.push(pAx, yTopo, pAz, pBx, pByBase, pBz, pBx, yTopo, pBz);
          wTipo.push(codigo, codigo, codigo);
          wProf.push(prof, prof, prof);
          wFluxo.push(fx, fz, fx, fz, fx, fz);
          wEspuma.push(0, 0, 0);
          wIdx.push(wCount, wCount + 1, wCount + 2);
          wCount += 3;
        }
        const lo = Math.min(pAyBase, pByBase);
        if (lo < wMinY) wMinY = lo;
        if (yTopo > wMaxY) wMaxY = yTopo;
      };

      if (dA > eps && dB < -eps) {
        const t = dA / (dA - dB);
        emitirTriOuQuad(ax, az, baseYA, lerp(ax, bx, t), lerp(az, bz, t), yTopo);
      } else if (dB > eps && dA < -eps) {
        const t = dA / (dA - dB);
        emitirTriOuQuad(lerp(ax, bx, t), lerp(az, bz, t), yTopo, bx, bz, baseYB);
      } else {
        emitirTriOuQuad(ax, az, Math.min(yTopo, baseYA), bx, bz, Math.min(yTopo, baseYB));
      }
    };

    for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
      const gz = origemZ + lz;
      const hz = lz + 1;
      const z0 = gz;
      const z1 = gz + 1;
      for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
        const gx = origemX + lx;
        const hx = lx + 1;
        const x0 = gx;
        const x1 = gx + 1;
        const ci = lz * TAMANHO_CHUNK + lx;
        const hi = hz * dimHalo1 + hx;
        const tIdx = dados.tile[ci];
        const bIdx = dados.bioma[ci];
        const def = LISTA_TILES[tIdx];

        const o = hi * 4;
        const yNW = cantosH[o];
        const ySW = cantosH[o + 1];
        const ySE = cantosH[o + 2];
        const yNE = cantosH[o + 3];

        const macro = ruidoCor.fbmSigned(gx * 0.045, gz * 0.045, 2) * 0.075;
        const micro = (hash2D(gx, gz, seedNum ^ 313) - 0.5) * 0.032;
        const variacao = 1.0 + macro + micro;
        const tintR = clamp(variacao, 0.84, 1.16);
        const tintG = clamp(variacao + macro * 0.15, 0.84, 1.16);
        const tintB = clamp(variacao - macro * 0.12, 0.84, 1.16);

        const [u0, v0, u1, v1] = uvTiles[tIdx];
        const ao0 = aoVerticeCanto(hx, hz, yNW);
        const ao1 = aoVerticeCanto(hx, hz + 1, ySW);
        const ao2 = aoVerticeCanto(hx + 1, hz + 1, ySE);
        const ao3 = aoVerticeCanto(hx + 1, hz, yNE);

        const plano =
          Math.abs(yNW - ySW) < 1e-4 &&
          Math.abs(yNW - ySE) < 1e-4 &&
          Math.abs(yNW - yNE) < 1e-4;

        if (plano) {
          pos.push(x0, yNW, z0, x0, ySW, z1, x1, ySE, z1, x1, yNE, z0);
          norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          uv.push(u0, v1, u0, v0, u1, v0, u1, v1);
          col.push(
            tintR * ao0, tintG * ao0, tintB * ao0,
            tintR * ao1, tintG * ao1, tintB * ao1,
            tintR * ao2, tintG * ao2, tintB * ao2,
            tintR * ao3, tintG * ao3, tintB * ao3,
          );
          if (ao0 + ao2 < ao1 + ao3) {
            idxArr.push(vCount + 1, vCount + 2, vCount + 3, vCount + 1, vCount + 3, vCount);
          } else {
            idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
          }
          vCount += 4;
          if (yNW < minY) minY = yNW;
          if (yNW > maxY) maxY = yNW;
        } else {
          const twist = Math.abs(yNW + ySE - (yNE + ySW));
          const segs = twist < 1e-4 ? 1 : 2;
          const normalBilinear = (su: number, sv: number): [number, number, number] => {
            const dyDu = (yNE - yNW) * (1 - sv) + (ySE - ySW) * sv;
            const dyDv = (ySW - yNW) * (1 - su) + (ySE - yNE) * su;
            const len = Math.hypot(-dyDu, 1, -dyDv) || 1;
            return [-dyDu / len, 1 / len, -dyDv / len];
          };
          for (let sz = 0; sz < segs; sz++) {
            const sv0 = sz / segs, sv1 = (sz + 1) / segs;
            const za = z0 + sv0, zb = z0 + sv1;
            const tv0 = lerp(v1, v0, sv0), tv1 = lerp(v1, v0, sv1);
            for (let sx = 0; sx < segs; sx++) {
              const su0 = sx / segs, su1 = (sx + 1) / segs;
              const xa = x0 + su0, xb = x0 + su1;
              const tu0 = lerp(u0, u1, su0), tu1 = lerp(u0, u1, su1);
              const p00y = avaliarBilinear(su0, sv0, yNW, yNE, ySW, ySE);
              const p10y = avaliarBilinear(su1, sv0, yNW, yNE, ySW, ySE);
              const p11y = avaliarBilinear(su1, sv1, yNW, yNE, ySW, ySE);
              const p01y = avaliarBilinear(su0, sv1, yNW, yNE, ySW, ySE);
              const n00 = normalBilinear(su0, sv0);
              const n10 = normalBilinear(su1, sv0);
              const n11 = normalBilinear(su1, sv1);
              const n01 = normalBilinear(su0, sv1);
              const a00 = avaliarBilinear(su0, sv0, ao0, ao3, ao1, ao2);
              const a10 = avaliarBilinear(su1, sv0, ao0, ao3, ao1, ao2);
              const a11 = avaliarBilinear(su1, sv1, ao0, ao3, ao1, ao2);
              const a01 = avaliarBilinear(su0, sv1, ao0, ao3, ao1, ao2);
              pos.push(xa, p00y, za, xa, p01y, zb, xb, p11y, zb, xb, p10y, za);
              norm.push(n00[0], n00[1], n00[2], n01[0], n01[1], n01[2], n11[0], n11[1], n11[2], n10[0], n10[1], n10[2]);
              uv.push(tu0, tv0, tu0, tv1, tu1, tv1, tu1, tv0);
              col.push(
                tintR * a00, tintG * a00, tintB * a00,
                tintR * a01, tintG * a01, tintB * a01,
                tintR * a11, tintG * a11, tintB * a11,
                tintR * a10, tintG * a10, tintB * a10,
              );
              idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
              vCount += 4;
              const lo = Math.min(p00y, p01y, p11y, p10y);
              const hi = Math.max(p00y, p01y, p11y, p10y);
              if (lo < minY) minY = lo;
              if (hi > maxY) maxY = hi;
            }
          }
        }

        // Paredes laterais (ocultando faces internas, incluindo emenda correta na borda via halo18)
        const tl = tIdx * 3;
        const bl = bIdx * 3;
        const lr = lerp(TILE_LATERAL_LIN[tl], BIOMA_LATERAL_LIN[bl], 0.45) * variacao;
        const lg = lerp(TILE_LATERAL_LIN[tl + 1], BIOMA_LATERAL_LIN[bl + 1], 0.45) * variacao;
        const lb = lerp(TILE_LATERAL_LIN[tl + 2], BIOMA_LATERAL_LIN[bl + 2], 0.45) * variacao;
        const uvLado = uvLados[tIdx];

        emitirParedeBorda(x0, ySW, z1, x1, ySE, z1, 0, 0, 1, getCantoH(hx, hz + 1, 0), getCantoH(hx, hz + 1, 3), lr, lg, lb, 0.98, uvLado, variacao);
        emitirParedeBorda(x1, ySE, z1, x1, yNE, z0, 1, 0, 0, getCantoH(hx + 1, hz, 1), getCantoH(hx + 1, hz, 0), lr, lg, lb, 0.84, uvLado, variacao);
        emitirParedeBorda(x1, yNE, z0, x0, yNW, z0, 0, 0, -1, getCantoH(hx, hz - 1, 2), getCantoH(hx, hz - 1, 1), lr, lg, lb, 0.78, uvLado, variacao);
        emitirParedeBorda(x0, yNW, z0, x0, ySW, z1, -1, 0, 0, getCantoH(hx - 1, hz, 3), getCantoH(hx - 1, hz, 2), lr, lg, lb, 0.88, uvLado, variacao);

        // Bloco de água 3D: face superior plana + apenas faces laterais expostas (culling 4 direções)
        if (temAguaH[hi]) {
          const ya = yAguaH[hi];
          const yFundo = yFundoH[hi];
          const ta = dados.tipoAgua[ci];
          const codigo = codigoAguaShader(def.camadaAgua);
          const fx = dados.fluxoDirX[ci];
          const fz = dados.fluxoDirY[ci];
          let prof = 0.5;
          if (ta === AGUA_MAR) {
            prof = clamp((nivelMar - dados.altitude[ci]) / Math.max(0.08, nivelMar), 0.04, 1.0);
            if (def.id === 'recife_raso' || def.id === 'banco_de_areia_submerso') prof = Math.min(prof, 0.14);
          } else if (def.camadaAgua === 'rio_fundo' || def.camadaAgua === 'lagoa_funda' || def.id === 'agua_escura_profunda') {
            prof = 0.78;
          } else if (def.camadaAgua === 'rio_raso' || def.camadaAgua === 'lagoa_rasa' || def.camadaAgua === 'oasis') {
            prof = 0.24;
          } else if (def.camadaAgua === 'pantano') prof = 0.42;
          else if (def.camadaAgua === 'corredeira' || def.camadaAgua === 'cachoeira') prof = 0.18;
          else if (def.camadaAgua === 'gelo') prof = 0.3;

          const encostaTerra =
            !temAguaH[hi - 1] || !temAguaH[hi + 1] || !temAguaH[hi - dimHalo1] || !temAguaH[hi + dimHalo1];
          let espuma = encostaTerra && codigo !== 4 && codigo !== 5 ? 0.78 : 0.0;
          if (codigo === 2 || def.camadaAgua === 'foz') espuma = Math.max(espuma, 0.92);
          if (ta === AGUA_MAR && prof < 0.22) {
            espuma = Math.max(espuma, (1 - prof / 0.22) * 0.48);
          }

          // Face superior (+Y) perfeitamente plana para encaixar sem frestas nas laterais verticais
          emitirQuadAgua(x0, z0, x1, z1, ya, codigo, prof, fx, fz, espuma);

          // Emite cada uma das 4 faces laterais (+Z, +X, -Z, -X) somente quando exposta
          const emitirVizinho = (
            nx: number, nz: number,
            ax: number, az: number, bx: number, bz: number,
            cA: number, cB: number,
          ) => {
            const ni = nz * dimHalo1 + nx;
            if (temAguaH[ni]) {
              const yViz = yAguaH[ni];
              if (ya > yViz + 0.005) {
                emitirFaceLadoAgua(ax, az, bx, bz, ya, yViz, yViz, 6, prof, fx, fz);
              }
            } else if (ehAguaSimH[ni]) {
              // Se a margem vizinha já recebe água simulada no mesmo nível, evita parede flutuante interna
              const yViz = yAguaSimH[ni];
              if (ya > yViz + 0.005) {
                emitirFaceLadoAgua(ax, az, bx, bz, ya, yViz, yViz, 6, prof, fx, fz);
              }
            } else {
              const yVizA = getCantoH(nx, nz, cA);
              const yVizB = getCantoH(nx, nz, cB);
              if (ya > Math.min(yVizA, yVizB) + 0.005) {
                const baseA = Math.max(yFundo, Math.min(ya, yVizA));
                const baseB = Math.max(yFundo, Math.min(ya, yVizB));
                const quedaSeca = ya - Math.min(baseA, baseB);
                const codLado = ta === AGUA_RIO && quedaSeca >= alturaDegrau * 1.5 ? 6 : 7;
                emitirFaceLadoAgua(ax, az, bx, bz, ya, baseA, baseB, codLado, prof, fx, fz);
              }
            }
          };

          emitirVizinho(hx, hz + 1, x0, z1, x1, z1, 0, 3); // Sul (+Z)
          emitirVizinho(hx + 1, hz, x1, z1, x1, z0, 1, 0); // Leste (+X)
          emitirVizinho(hx, hz - 1, x1, z0, x0, z0, 2, 1); // Norte (-Z)
          emitirVizinho(hx - 1, hz, x0, z0, x0, z1, 3, 2); // Oeste (-X)
        } else if (ehAguaSimH[hi]) {
          // Água de simulação apenas visual na margem seca (terra e água ocupam o mesmo espaço)
          const yaBase = yAguaSimH[hi];
          const yMaxTile = Math.max(yNW, ySW, ySE, yNE);
          const ya = Math.abs(yMaxTile - yaBase) < 0.015 ? yaBase + 0.006 : yaBase;
          const yMinTile = Math.min(yNW, ySW, ySE, yNE);
          const yFundoSim = Math.min(yaBase - alturaDegrau, yMinTile);
          const codSim = codAguaSimH[hi];
          emitirQuadAgua(x0, z0, x1, z1, ya, codSim, 0.16, 0, 0, 0.0);

          const emitirVizSim = (
            nx: number, nz: number,
            ax: number, az: number, bx: number, bz: number,
            cA: number, cB: number,
          ) => {
            const ni = nz * dimHalo1 + nx;
            if (temAguaH[ni]) {
              const yViz = yAguaH[ni];
              if (yaBase > yViz + 0.005) {
                emitirFaceLadoAgua(ax, az, bx, bz, yaBase, yViz, yViz, 6, 0.16, 0, 1);
              }
            } else if (ehAguaSimH[ni]) {
              const yViz = yAguaSimH[ni];
              if (yaBase > yViz + 0.005) {
                emitirFaceLadoAgua(ax, az, bx, bz, yaBase, yViz, yViz, 7, 0.16, 0, 1);
              }
            } else {
              const yVizA = getCantoH(nx, nz, cA);
              const yVizB = getCantoH(nx, nz, cB);
              if (yaBase > Math.min(yVizA, yVizB) + 0.005) {
                const baseA = Math.max(yFundoSim, Math.min(yaBase, yVizA));
                const baseB = Math.max(yFundoSim, Math.min(yaBase, yVizB));
                emitirFaceLadoAgua(ax, az, bx, bz, yaBase, baseA, baseB, 7, 0.16, 0, 1);
              }
            }
          };

          emitirVizSim(hx, hz + 1, x0, z1, x1, z1, 0, 3);
          emitirVizSim(hx + 1, hz, x1, z1, x1, z0, 1, 0);
          emitirVizSim(hx, hz - 1, x1, z0, x0, z0, 2, 1);
          emitirVizSim(hx - 1, hz, x0, z0, x0, z1, 3, 2);
        }
      }
    }

    const lotesProps = gerarProps
      ? gerarPropsChunk(dados, seedNum, parametros.espacamentoFloresta, (lx, lz, cIdx) =>
          getCantoH(lx + 1, lz + 1, cIdx),
        )
      : [];

    const malhaTerreno: BufferChunkTerreno | null = vCount > 0
      ? {
          cx,
          cz,
          lod: 1,
          positions: new Float32Array(pos),
          normals: new Float32Array(norm),
          uvs: new Float32Array(uv),
          colors: new Float32Array(col),
          indices: new Uint32Array(idxArr),
          minY,
          maxY,
        }
      : null;

    const malhaAgua: BufferChunkAgua | null = wCount > 0
      ? {
          cx,
          cz,
          lod: 1,
          positions: new Float32Array(wPos),
          tipos: new Float32Array(wTipo),
          profundidades: new Float32Array(wProf),
          fluxos: new Float32Array(wFluxo),
          espumas: new Float32Array(wEspuma),
          indices: new Uint32Array(wIdx),
          minY: wMinY,
          maxY: wMaxY,
        }
      : null;

    return { malhaTerreno, malhaAgua, lotesProps };
  }

  // LOD 2 ou 4: amostragem simplificada com saias (skirts) nas 4 bordas para esconder frestas
  const passo = lod;
  const skirtDrop = lod === 4 ? 4.5 : 2.5;
  const emitirSaia = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    nx: number, nz: number,
    u0: number, v0: number, u1: number, v1: number,
  ) => {
    const ba = ay - skirtDrop;
    const bb = by - skirtDrop;
    pos.push(ax, ay, az, ax, ba, az, bx, bb, bz, bx, by, bz);
    norm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uv.push(u0, v1, u0, v0, u1, v0, u1, v1);
    col.push(0.76, 0.76, 0.76, 0.56, 0.56, 0.56, 0.56, 0.56, 0.56, 0.76, 0.76, 0.76);
    idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
    vCount += 4;
    if (ba < minY) minY = ba;
    if (bb < minY) minY = bb;
  };

  for (let lz = 0; lz < TAMANHO_CHUNK; lz += passo) {
    for (let lx = 0; lx < TAMANHO_CHUNK; lx += passo) {
      const ci = lz * TAMANHO_CHUNK + lx;
      const tIdx = dados.tile[ci];
      const [u0, v0, u1, v1] = uvTiles[tIdx];
      const y = dados.tipoAgua[ci] === AGUA_MAR ? dados.elevacao[ci] : dados.elevacao[ci];
      const x0 = origemX + lx;
      const z0 = origemZ + lz;
      const x1 = x0 + passo;
      const z1 = z0 + passo;

      pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
      norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uv.push(u0, v1, u0, v0, u1, v0, u1, v1);
      col.push(0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95);
      idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
      vCount += 4;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      // Saias externas nas bordas do chunk
      if (lz === 0) emitirSaia(x1, y, z0, x0, y, z0, 0, -1, u0, v0, u1, v1);
      if (lz + passo >= TAMANHO_CHUNK) emitirSaia(x0, y, z1, x1, y, z1, 0, 1, u0, v0, u1, v1);
      if (lx === 0) emitirSaia(x0, y, z0, x0, y, z1, -1, 0, u0, v0, u1, v1);
      if (lx + passo >= TAMANHO_CHUNK) emitirSaia(x1, y, z1, x1, y, z0, 1, 0, u0, v0, u1, v1);

      if (dados.tipoAgua[ci] !== 0) {
        const ta = dados.tipoAgua[ci];
        const yAguaLod = (lxCur: number, lzCur: number): number | null => {
          if (lxCur < 0 || lzCur < 0 || lxCur >= TAMANHO_CHUNK || lzCur >= TAMANHO_CHUNK) return null;
          const idx = lzCur * TAMANHO_CHUNK + lxCur;
          const taV = dados.tipoAgua[idx];
          if (taV === 0) return null;
          if (taV === AGUA_MAR || taV === AGUA_FOZ) return ALTURA_AGUA_MAR;
          const alV = dados.aguaLajes[idx];
          return alV >= 1 ? alV * alturaDegrau : Math.max(ALTURA_AGUA_MAR + alturaDegrau, dados.elevacao[idx]);
        };
        const ya = ta === AGUA_MAR || ta === AGUA_FOZ
          ? ALTURA_AGUA_MAR
          : dados.aguaLajes[ci] >= 1
            ? dados.aguaLajes[ci] * alturaDegrau
            : Math.max(ALTURA_AGUA_MAR + alturaDegrau, y);
        const codTopo = ta === AGUA_MAR || ta === AGUA_FOZ ? 0 : ta === AGUA_RIO ? 1 : 3;
        wPos.push(x0, ya, z0, x0, ya, z1, x1, ya, z1, x1, ya, z0);
        wTipo.push(codTopo, codTopo, codTopo, codTopo);
        wProf.push(0.45, 0.45, 0.45, 0.45);
        wFluxo.push(dados.fluxoDirX[ci], dados.fluxoDirY[ci], dados.fluxoDirX[ci], dados.fluxoDirY[ci], dados.fluxoDirX[ci], dados.fluxoDirY[ci], dados.fluxoDirX[ci], dados.fluxoDirY[ci]);
        wEspuma.push(0, 0, 0, 0);
        wIdx.push(wCount, wCount + 1, wCount + 2, wCount, wCount + 2, wCount + 3);
        wCount += 4;
        if (ya < wMinY) wMinY = ya;
        if (ya > wMaxY) wMaxY = ya;

        // Faces laterais expostas para água em LOD 2/4
        const emitirLadoLod = (nlx: number, nlz: number, ax: number, az: number, bx: number, bz: number) => {
          const ywViz = yAguaLod(nlx, nlz);
          let baseY: number;
          let codLado = 7;
          if (ywViz !== null) {
            if (ya <= ywViz + 0.005) return;
            baseY = ywViz;
            codLado = 6;
          } else if (nlx >= 0 && nlz >= 0 && nlx < TAMANHO_CHUNK && nlz < TAMANHO_CHUNK) {
            const yTerraViz = dados.elevacao[nlz * TAMANHO_CHUNK + nlx];
            if (ya <= yTerraViz + 0.005) return;
            baseY = Math.max(ALTURA_AGUA_MAR, Math.min(ya - alturaDegrau * 2, yTerraViz));
            codLado = ta === AGUA_RIO ? 6 : 7;
          } else if (ya > ALTURA_AGUA_MAR + alturaDegrau * 0.5) {
            baseY = Math.max(ALTURA_AGUA_MAR, ya - alturaDegrau * 2);
          } else {
            return;
          }
          wPos.push(ax, ya, az, ax, baseY, az, bx, baseY, bz, bx, ya, bz);
          wTipo.push(codLado, codLado, codLado, codLado);
          wProf.push(0.45, 0.45, 0.45, 0.45);
          wFluxo.push(0, 1, 0, 1, 0, 1, 0, 1);
          wEspuma.push(0, 0, 0, 0);
          wIdx.push(wCount, wCount + 1, wCount + 2, wCount, wCount + 2, wCount + 3);
          wCount += 4;
          if (baseY < wMinY) wMinY = baseY;
        };
        emitirLadoLod(lx, lz + passo, x0, z1, x1, z1);
        emitirLadoLod(lx + passo, lz, x1, z1, x1, z0);
        emitirLadoLod(lx, lz - passo, x1, z0, x0, z0);
        emitirLadoLod(lx - passo, lz, x0, z0, x0, z1);
      }
    }
  }

  return {
    malhaTerreno: vCount > 0
      ? {
          cx, cz, lod,
          positions: new Float32Array(pos),
          normals: new Float32Array(norm),
          uvs: new Float32Array(uv),
          colors: new Float32Array(col),
          indices: new Uint32Array(idxArr),
          minY, maxY,
        }
      : null,
    malhaAgua: wCount > 0
      ? {
          cx, cz, lod,
          positions: new Float32Array(wPos),
          tipos: new Float32Array(wTipo),
          profundidades: new Float32Array(wProf),
          fluxos: new Float32Array(wFluxo),
          espumas: new Float32Array(wEspuma),
          indices: new Uint32Array(wIdx),
          minY: wMinY, maxY: wMaxY,
        }
      : null,
    lotesProps: [],
  };
}

