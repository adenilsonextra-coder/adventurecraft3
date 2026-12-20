/**
 * Geração determinística de props 3D por chunk (instâncias em lotes InstancedMesh).
 * Tudo depende somente de (seed, gx, gz), respeitando:
 * - Zero árvores em barrancos (Δ >= 5) ou encostas íngremes
 * - Zero árvores acima da linha das árvores do bioma (treeline)
 * - pinheiro_neve somente abaixo de TEMP_MAX_NEVE
 */

import { LISTA_BIOMAS } from '../../dados/biomas';
import {
  ehAncoraCelula,
  LISTA_TILES,
  obterClusterEspecial,
  propInstanciaVisivel,
} from '../../dados/tiles';
import {
  ALTURA_AGUA_MAR,
  ALTURA_LAJE,
  LIMITE_RAMPA,
  TAMANHO_CHUNK,
  TEMP_MAX_NEVE,
  type DadosChunkPuro,
  type LotePropInstancias,
  type TipoProp,
} from '../../tipos';
import { avaliarAlturaNaSuperficie, criarGeometriaTopTileVazia } from '../relevoSuperficie';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_MAR, AGUA_OASIS, AGUA_RIO } from '../rios';
import { clamp, hash2D, hexParaRgb } from '../ruido';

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

/** Linha das árvores (em blocos) por índice de bioma. */
const LINHA_ARVORES_BLOCOS: ReadonlyArray<number> = [
  34, // 0: floresta_temperada
  42, // 1: floresta_tropical
  24, // 2: savana
  26, // 3: deserto
  22, // 4: planicie
  14, // 5: pantano
  52, // 6: taiga
  46, // 7: montanha_roxa
  10, // 8: costa_dunas
];

export function gerarPropsChunk(
  dados: DadosChunkPuro,
  seedNum: number,
  espacamentoFloresta: number,
  getCanto: (lx: number, lz: number, cIdx: number) => number,
): LotePropInstancias[] {
  const { cx, cz, dimHalo1, tile, bioma, tipoAgua, temperatura, lajes, elevacao, haloLajes } = dados;
  const origemX = cx * TAMANHO_CHUNK;
  const origemZ = cz * TAMANHO_CHUNK;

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

  const auxGeo = criarGeometriaTopTileVazia();

  for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
    const gz = origemZ + lz;
    const hz = lz + 1;
    for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
      const gx = origemX + lx;
      const hx = lx + 1;
      const i = lz * TAMANHO_CHUNK + lx;
      const def = LISTA_TILES[tile[i]];
      const bIdx = bioma[i];
      const hLajes = lajes[i];
      const hBlocos = hLajes * ALTURA_LAJE;
      const ta = tipoAgua[i];
      const temAgua = ta !== AGUA_NENHUMA_LOCAL || def.ehAgua;

      // 0) Anel de pedras 3D obrigatório ao redor de toda nascente
      if (!temAgua && dados.ehAnelNascente[i] === 1) {
        const yNW = getCanto(lx, lz, 0);
        const ySW = getCanto(lx, lz, 1);
        const ySE = getCanto(lx, lz, 2);
        const yNE = getCanto(lx, lz, 3);
        auxGeo.yNW = yNW;
        auxGeo.ySW = ySW;
        auxGeo.ySE = ySE;
        auxGeo.yNE = yNE;
        const jx = (hash2D(gx + 5, gz + 17, seedNum ^ 0x319a11) - 0.5) * 0.22;
        const jz = (hash2D(gx + 13, gz + 7, seedNum ^ 0x71c32d) - 0.5) * 0.22;
        const rot = hash2D(gx + 21, gz + 9, seedNum ^ 0x9934b1) * Math.PI * 2;
        const grande = hash2D(gx + 3, gz + 29, seedNum ^ 0x4512ef) > 0.42;
        const esc = grande
          ? 0.92 + hash2D(gx + 11, gz + 19, seedNum ^ 0x55a1c9) * 0.36
          : 1.05 + hash2D(gx + 11, gz + 19, seedNum ^ 0x55a1c9) * 0.38;
        const corVar = 0.86 + hash2D(gx + 19, gz + 3, seedNum ^ 0x11bc8e) * 0.24;
        const [pr0, pg0, pb0] = hexParaRgb(grande ? '#6e737b' : '#858b94');
        const py = avaliarAlturaNaSuperficie(auxGeo, 0.5 + jx, 0.5 + jz) - 0.06;
        addProp(
          grande ? 'pedra_grande' : 'pedra',
          gx + 0.5 + jx,
          py,
          gz + 0.5 + jz,
          esc,
          rot,
          clamp((pr0 / 255) * corVar, 0, 1),
          clamp((pg0 / 255) * corVar, 0, 1),
          clamp((pb0 / 255) * corVar, 0, 1),
          0,
        );
        continue;
      }

      // 1) Verifica se (gx, gz) faz parte de um ponto especial 15×15 de recurso concentrado
      const cluster = !temAgua && hLajes > 0 ? obterClusterEspecial(gx, gz, seedNum, bIdx) : null;
      if (cluster) {
        if (dados.escarpa[i] === 1) continue;
        const hN = haloLajes[(hz - 1) * dimHalo1 + hx];
        const hS = haloLajes[(hz + 1) * dimHalo1 + hx];
        const hO = haloLajes[hz * dimHalo1 + (hx - 1)];
        const hL = haloLajes[hz * dimHalo1 + (hx + 1)];
        const maxDelta = Math.max(
          Math.abs(hLajes - hN),
          Math.abs(hLajes - hS),
          Math.abs(hLajes - hO),
          Math.abs(hLajes - hL),
        );
        if (maxDelta > LIMITE_RAMPA) continue;
        if (!ehAncoraCelula(gx, gz, cluster.espaco, seedNum, 0x517cc1b7, 0x9b5a3e21)) continue;
        const hRandC = hash2D(gx * 7 + 3, gz * 11 + 5, seedNum ^ 0x44f12a8d);
        if (hRandC > cluster.densidade) continue;

        const yNW = getCanto(lx, lz, 0);
        const ySW = getCanto(lx, lz, 1);
        const ySE = getCanto(lx, lz, 2);
        const yNE = getCanto(lx, lz, 3);
        const ehArvC = TIPOS_ARVORE_EXATA.has(cluster.prop);
        if (ehArvC && Math.max(yNW, ySW, ySE, yNE) - Math.min(yNW, ySW, ySE, yNE) > 0.78) continue;

        auxGeo.yNW = yNW;
        auxGeo.ySW = ySW;
        auxGeo.ySE = ySE;
        auxGeo.yNE = yNE;
        const inclinado = Math.max(Math.abs(yNW - ySE), Math.abs(ySW - yNE)) > 0.12;
        const afundarTerra = ehArvC ? (inclinado ? 0.25 : 0.05) : (inclinado ? 0.08 : 0.02);
        const jx = ehArvC ? 0 : (hash2D(gx + 17, gz + 3, seedNum ^ 101) - 0.5) * 0.42;
        const jz = ehArvC ? 0 : (hash2D(gx + 7, gz + 29, seedNum ^ 211) - 0.5) * 0.42;
        const rot = ehArvC
          ? Math.floor(hash2D(gx + 11, gz + 13, seedNum ^ 307) * 6) * (Math.PI / 3)
          : hash2D(gx + 11, gz + 13, seedNum ^ 307) * Math.PI * 2;
        const alturaArvoreBlocos = 6 + Math.floor(hash2D(gx + 19, gz + 31, seedNum ^ 409) * 5);
        const escVar = 0.88 + hash2D(gx + 19, gz + 31, seedNum ^ 409) * 0.30;
        const esc = ehArvC ? alturaArvoreBlocos / 8.0 : cluster.escala * escVar;
        const corVar = 0.90 + hash2D(gx + 23, gz + 37, seedNum ^ 503) * 0.20;
        const [cr0, cg0, cb0] = hexParaRgb(cluster.corHex ?? def.corProp ?? def.cor);
        const py = avaliarAlturaNaSuperficie(auxGeo, 0.5 + jx, 0.5 + jz) - afundarTerra;
        const bInfo = LISTA_BIOMAS[bIdx];
        const tipoClusterProp: TipoProp =
          cluster.prop === 'pinheiro_neve' && temperatura[i] > TEMP_MAX_NEVE ? 'pinheiro' : cluster.prop;

        addProp(
          tipoClusterProp,
          gx + 0.5 + jx,
          py,
          gz + 0.5 + jz,
          esc,
          rot,
          clamp((cr0 / 255) * corVar, 0, 1),
          clamp((cg0 / 255) * corVar, 0, 1),
          clamp((cb0 / 255) * corVar, 0, 1),
          bInfo ? bInfo.ventoIntensidade : 0.6,
        );
        continue;
      }

      // 2) Fora de cluster especial: todos os recursos seguem o espaçamento N×N das árvores
      if (!def.prop || !def.densidadeProp) continue;

      const ehArvore = TIPOS_ARVORE_EXATA.has(def.prop);

      // Checagem de barranco e treeline para árvores
      if (ehArvore) {
        if (temAgua || hLajes <= 0) continue;
        const treeline = LINHA_ARVORES_BLOCOS[bIdx] ?? 32;
        if (hBlocos > treeline) continue;

        const hN = haloLajes[(hz - 1) * dimHalo1 + hx];
        const hS = haloLajes[(hz + 1) * dimHalo1 + hx];
        const hO = haloLajes[hz * dimHalo1 + (hx - 1)];
        const hL = haloLajes[hz * dimHalo1 + (hx + 1)];
        const maxDelta = Math.max(
          Math.abs(hLajes - hN),
          Math.abs(hLajes - hS),
          Math.abs(hLajes - hO),
          Math.abs(hLajes - hL),
        );
        // Proíbe árvores em barrancos (Δ >= 5) ou escarpas
        if (maxDelta > LIMITE_RAMPA || dados.escarpa[i] === 1) continue;
      }

      if (!propInstanciaVisivel(def, gx, gz, 0, 256, seedNum, espacamentoFloresta)) continue;

      const yNW = getCanto(lx, lz, 0);
      const ySW = getCanto(lx, lz, 1);
      const ySE = getCanto(lx, lz, 2);
      const yNE = getCanto(lx, lz, 3);

      // Rejeita árvores em inclinação muito forte mesmo dentro de rampa
      if (ehArvore) {
        const span = Math.max(yNW, ySW, ySE, yNE) - Math.min(yNW, ySW, ySE, yNE);
        if (span > 0.78) continue;
      }

      const bInfo = LISTA_BIOMAS[bIdx];
      const ventoBioma = bInfo ? bInfo.ventoIntensidade : 0.6;
      const [pr0, pg0, pb0] = hexParaRgb(def.corProp ?? def.cor);
      const baseEsc = def.escalaProp ?? 1.0;

      auxGeo.yNW = yNW;
      auxGeo.ySW = ySW;
      auxGeo.ySE = ySE;
      auxGeo.yNE = yNE;

      const inclinado = Math.max(Math.abs(yNW - ySE), Math.abs(ySW - yNE)) > 0.12;
      const afundarTerra = ehArvore ? (inclinado ? 0.25 : 0.05) : (inclinado ? 0.08 : 0.02);

      const yAgua =
        ta === AGUA_MAR || ta === AGUA_FOZ
          ? ALTURA_AGUA_MAR
          : ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS
            ? Math.max(ALTURA_AGUA_MAR + 0.02, elevacao[i] - ALTURA_LAJE)
            : def.ehAgua
              ? Math.max(ALTURA_AGUA_MAR + 0.02, elevacao[i] - ALTURA_LAJE * 0.5)
              : -999;

      const jx = ehArvore ? 0 : (hash2D(gx + 17, gz + 3, seedNum ^ 101) - 0.5) * 0.56;
      const jz = ehArvore ? 0 : (hash2D(gx + 7, gz + 29, seedNum ^ 211) - 0.5) * 0.56;
      const rot = ehArvore
        ? Math.floor(hash2D(gx + 11, gz + 13, seedNum ^ 307) * 6) * (Math.PI / 3)
        : hash2D(gx + 11, gz + 13, seedNum ^ 307) * Math.PI * 2;

      const alturaArvoreBlocos = 6 + Math.floor(hash2D(gx + 19, gz + 31, seedNum ^ 409) * 5);
      const escVar = 0.84 + hash2D(gx + 19, gz + 31, seedNum ^ 409) * 0.34;
      const esc = ehArvore ? alturaArvoreBlocos / 8.0 : baseEsc * escVar;
      const corVar = 0.88 + hash2D(gx + 23, gz + 37, seedNum ^ 503) * 0.24;

      const py = !temAgua
        ? avaliarAlturaNaSuperficie(auxGeo, 0.5 + jx, 0.5 + jz) - afundarTerra
        : def.prop === 'vitoria_regia'
          ? yAgua + 0.025
          : def.prop === 'conchas'
            ? yAgua + 0.015
            : yAgua - 0.12;

      // Neve em pinheiros somente abaixo de TEMP_MAX_NEVE
      const tipoProp: TipoProp =
        def.prop === 'pinheiro_neve' && temperatura[i] > TEMP_MAX_NEVE
          ? 'pinheiro'
          : def.prop;

      addProp(
        tipoProp,
        gx + 0.5 + jx,
        py,
        gz + 0.5 + jz,
        esc,
        rot,
        clamp((pr0 / 255) * corVar, 0, 1),
        clamp((pg0 / 255) * corVar, 0, 1),
        clamp((pb0 / 255) * corVar, 0, 1),
        ventoBioma,
      );
    }
  }

  const lotes: LotePropInstancias[] = [];
  for (const [tipo, arr] of propsMap.entries()) {
    lotes.push({
      tipo,
      quantidade: arr.length / 9,
      dados: new Float32Array(arr),
    });
  }
  return lotes;
}

const AGUA_NENHUMA_LOCAL = 0;
