/**
 * Ponto de entrada puro e determinístico da geração INFINITA por chunks (16×16).
 *
 * Substitui completamente o antigo gerador de ilha única global:
 * - Zero arrays tamanho×tamanho de mundo inteiro
 * - Zero normalização por pico global (picoAlvo / maxAlt removidos)
 * - Zero erosão hidráulica/térmica global
 * - Zero centros globais / calcularTamanhoExpandido / limiter global Δ <= 4
 *
 * Tudo é delegado aos módulos puros em `src/gen/mundo/*`, com halo H = 12
 * para bordas exatamente contínuas entre chunks vizinhos.
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import { LISTA_TILES, TILE_RGB, ehTileNeveOuGelo } from '../dados/tiles';
import {
  ALTURA_LAJE,
  ALTURA_MAX_BLOCOS,
  ELEV_MAX_META,
  TAMANHO_CHUNK,
  type BufferChunkAgua,
  type BufferChunkTerreno,
  type EstatisticasMapa,
  type LotePropInstancias,
  type ParametrosGeracao,
  type ResultadoChunkWorker,
  type ResultadoGeracaoWorker,
  type TemposEtapaChunk,
  type TipoProp,
} from '../tipos';
import { construirMalhaChunk } from '../render/malhaChunks';
import { criarContextoGeracaoMundo, gerarDadosChunkPuro, type ContextoGeracaoMundo } from './mundo/alturaChunk';
import { avaliarEnvelopeMacroRapido } from './mundo/envelope';
import { avaliarIlhasNoPonto } from './mundo/ilhas';
import { AGUA_MAR } from './rios';
import { clamp, hashSeed } from './ruido';

export type { ContextoGeracaoMundo } from './mundo/alturaChunk';
export { criarContextoGeracaoMundo } from './mundo/alturaChunk';

function agoraMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Cache leve por worker para reutilizar instâncias de ruído e macrocélulas LRU da mesma seed/parâmetros. */
let _ultimoCtx: { chave: string; ctx: ContextoGeracaoMundo } | null = null;

function chaveParametrosContexto(seed: string, parametros: ParametrosGeracao): string {
  return [
    seed,
    parametros.formato,
    parametros.temperaturaGlobal.toFixed(3),
    parametros.umidadeGlobal.toFixed(3),
    Math.round(parametros.direcaoVento),
  ].join('|');
}

export function obterOuCriarContextoMundo(
  seed: string,
  parametros: ParametrosGeracao,
): ContextoGeracaoMundo {
  const chave = chaveParametrosContexto(seed, parametros);
  if (_ultimoCtx && _ultimoCtx.chave === chave) {
    return _ultimoCtx.ctx;
  }
  const seedNum = hashSeed(seed);
  const ctx = criarContextoGeracaoMundo(seed, seedNum, parametros);
  _ultimoCtx = { chave, ctx };
  return ctx;
}

/**
 * Gera um único chunk infinito (16×16) de forma pura e determinística a partir de (seed, cx, cz, lod).
 * Pode ser executado em qualquer ordem e em qualquer Web Worker com resultado bit-for-bit idêntico.
 */
export function gerarChunk(
  cx: number,
  cz: number,
  seed: string,
  lod: number,
  parametros: ParametrosGeracao,
  ctxExterno?: ContextoGeracaoMundo,
): ResultadoChunkWorker {
  const ctx = ctxExterno ?? obterOuCriarContextoMundo(seed, parametros);
  const t0 = agoraMs();
  const dados = gerarDadosChunkPuro(cx, cz, lod, parametros, ctx);

  const tMalha0 = agoraMs();
  const { malhaTerreno, malhaAgua, lotesProps } = construirMalhaChunk(
    dados,
    ctx.seedNum,
    ctx.ruidoCor,
    parametros,
    lod === 1,
  );
  const malhaMs = agoraMs() - tMalha0;

  dados.estatisticas.tempos.malhaMs = malhaMs;
  dados.estatisticas.tempos.totalMs = agoraMs() - t0;

  return {
    cx,
    cz,
    seed,
    lod,
    dados,
    malhaTerreno,
    malhaAgua,
    lotesProps,
  };
}

/**
 * Amostragem macro ultrarrápida usada pelo terreno de horizonte (LOD 8–16 tiles),
 * minimapa distante e descoberta de spawn sem rodar o pipeline detalhado.
 */
export function amostrarEnvelopeMacro(
  x: number,
  z: number,
  ctx: ContextoGeracaoMundo,
  parametros: ParametrosGeracao,
): { alturaBlocos: number; mascara: number; ehTerra: boolean; biomaDom: number } {
  const ilhas = ctx.cacheMacro.coletarIlhasNaRegiao(x - 16, z - 16, x + 16, z + 16);
  const am = avaliarIlhasNoPonto(ilhas, ctx.ctxIlhas, x, z, parametros.escalaRuido, parametros.nivelMar);
  if (!am.ehTerra || !am.ilhaPrincipal) {
    return { alturaBlocos: -2.6 * am.profMar, mascara: am.mascara, ehTerra: false, biomaDom: 8 };
  }
  const E = avaliarEnvelopeMacroRapido(
    ilhas,
    am.ilhaPrincipal,
    am.mascara,
    x,
    z,
    parametros.escalaRuido,
    ctx.ctxEnvelope,
  );
  return {
    alturaBlocos: clamp(E, 0.25, ALTURA_MAX_BLOCOS),
    mascara: am.mascara,
    ehTerra: true,
    biomaDom: am.ilhaPrincipal.biomaDominante,
  };
}

/** Retorna o centro aproximado em tiles da ilha principal da macrocélula (0, 0). */
export function obterCentroIlhaInicial(parametros: ParametrosGeracao): [number, number] {
  const ctx = obterOuCriarContextoMundo(parametros.seed, parametros);
  const cel = ctx.cacheMacro.obter(0, 0);
  if (cel.ilhas.length > 0) {
    return [Math.round(cel.ilhas[0].cx), Math.round(cel.ilhas[0].cz)];
  }
  return [256, 256];
}

/**
 * Constrói uma janela contígua de `(2*raioChunks + 1)²` chunks costurando EXCLUSIVAMENTE
 * chamadas independentes de `gerarChunk` — usado como snapshot inicial compatível com
 * o modo sobrevivência, minimapa e painéis de debug sem recorrer a nenhum gerador global.
 */
export function gerarJanelaMapa(
  cxCentro: number,
  czCentro: number,
  raioChunks: number,
  parametros: ParametrosGeracao,
  aoProgresso?: (fracao: number, etapa: string) => void,
): ResultadoGeracaoWorker {
  const tInicio = agoraMs();
  const ctx = obterOuCriarContextoMundo(parametros.seed, parametros);
  const ladoChunks = raioChunks * 2 + 1;
  const tamanho = ladoChunks * TAMANHO_CHUNK;
  const n = tamanho * tamanho;

  const cxMin = cxCentro - raioChunks;
  const czMin = czCentro - raioChunks;
  const origemX = cxMin * TAMANHO_CHUNK;
  const origemZ = czMin * TAMANHO_CHUNK;

  const altitude = new Float32Array(n);
  const lajes = new Int16Array(n);
  const elevacao = new Float32Array(n);
  const inclinacao = new Float32Array(n);
  const temperatura = new Float32Array(n);
  const umidade = new Float32Array(n);
  const bioma = new Uint8Array(n);
  const vegetacao = new Float32Array(n);
  const fertilidade = new Float32Array(n);
  const pedregosidade = new Float32Array(n);
  const fluxo = new Float32Array(n);
  const tipoAgua = new Uint8Array(n);
  const tile = new Uint16Array(n);

  const chunksTerreno: BufferChunkTerreno[] = [];
  const chunksAgua: BufferChunkAgua[] = [];
  const propsMap = new Map<TipoProp, number[]>();

  const totalChunks = ladoChunks * ladoChunks;
  let concluidos = 0;

  const histGlobal = new Uint32Array(8);
  let bordasTerra = 0;
  let bordasBarranco = 0;
  let tilesAlteradosAbertura = 0;
  let tilesAlteradosEsbeltez = 0;
  let tilesAlteradosEspigao = 0;
  let somaTempoChunk = 0;
  const temposAcc: TemposEtapaChunk = {
    macroMs: 0,
    biomasMs: 0,
    envelopeMs: 0,
    alturaMs: 0,
    aguaMs: 0,
    tilesMs: 0,
    posProcMs: 0,
    malhaMs: 0,
    propsMs: 0,
    totalMs: 0,
  };

  for (let dz = 0; dz < ladoChunks; dz++) {
    const cz = czMin + dz;
    for (let dx = 0; dx < ladoChunks; dx++) {
      const cx = cxMin + dx;
      const res = gerarChunk(cx, cz, parametros.seed, 1, parametros, ctx);
      const d = res.dados;
      const est = d.estatisticas;

      somaTempoChunk += est.tempos.totalMs;
      temposAcc.macroMs += est.tempos.macroMs;
      temposAcc.biomasMs += est.tempos.biomasMs;
      temposAcc.envelopeMs += est.tempos.envelopeMs;
      temposAcc.alturaMs += est.tempos.alturaMs;
      temposAcc.aguaMs += est.tempos.aguaMs;
      temposAcc.tilesMs += est.tempos.tilesMs;
      temposAcc.posProcMs += est.tempos.posProcMs;
      temposAcc.malhaMs += est.tempos.malhaMs;
      temposAcc.propsMs += est.tempos.propsMs;
      temposAcc.totalMs += est.tempos.totalMs;

      bordasTerra += est.bordasTerra;
      bordasBarranco += est.bordasBarranco;
      tilesAlteradosAbertura += est.tilesAlteradosAbertura;
      tilesAlteradosEsbeltez += est.tilesAlteradosEsbeltez;
      tilesAlteradosEspigao += est.tilesAlteradosEspigao;
      for (let b = 0; b < 8; b++) histGlobal[b] += est.histogramaDelta[b];

      const baseX = dx * TAMANHO_CHUNK;
      const baseZ = dz * TAMANHO_CHUNK;
      for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
        const dstRow = (baseZ + lz) * tamanho + baseX;
        const srcRow = lz * TAMANHO_CHUNK;
        for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
          const si = srcRow + lx;
          const di = dstRow + lx;
          altitude[di] = d.altitude[si];
          lajes[di] = d.lajes[si];
          elevacao[di] = d.elevacao[si];
          inclinacao[di] = d.inclinacao[si];
          temperatura[di] = d.temperatura[si];
          umidade[di] = d.umidade[si];
          bioma[di] = d.bioma[si];
          vegetacao[di] = d.vegetacao[si];
          fertilidade[di] = d.fertilidade[si];
          pedregosidade[di] = d.pedregosidade[si];
          fluxo[di] = d.fluxo[si];
          tipoAgua[di] = d.tipoAgua[si];
          tile[di] = d.tile[si];
        }
      }

      if (res.malhaTerreno) chunksTerreno.push(res.malhaTerreno);
      if (res.malhaAgua) chunksAgua.push(res.malhaAgua);
      for (const lp of res.lotesProps) {
        let arr = propsMap.get(lp.tipo);
        if (!arr) {
          arr = [];
          propsMap.set(lp.tipo, arr);
        }
        for (let k = 0; k < lp.dados.length; k++) arr.push(lp.dados[k]);
      }

      concluidos++;
      if (aoProgresso && (concluidos % 8 === 0 || concluidos === totalChunks)) {
        aoProgresso(concluidos / totalChunks, `Gerando chunks (${concluidos}/${totalChunks})...`);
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

  // Minimapa e textura auxiliar metaShaderRgba
  const minimapRgba = new Uint8ClampedArray(n * 4);
  const metaShaderRgba = new Uint8Array(n * 4);
  const porBioma: EstatisticasMapa['porBioma'] = {};
  const porBiomaETile: EstatisticasMapa['porBiomaETile'] = {};
  for (const b of LISTA_BIOMAS) {
    porBioma[b.id] = { total: 0, tiposDistintos: 0, definidos: b.tiles.length };
    porBiomaETile[b.id] = {};
  }
  const porTile: Record<string, number> = {};
  let aguaTotal = 0;
  let somaX = 0;
  let somaZ = 0;
  let contaTerra = 0;

  for (let z = 0; z < tamanho; z++) {
    const row = z * tamanho;
    for (let x = 0; x < tamanho; x++) {
      const i = row + x;
      const tIdx = tile[i];
      const def = LISTA_TILES[tIdx];
      porTile[def.id] = (porTile[def.id] ?? 0) + 1;

      const ta = tipoAgua[i];
      const bIdx = bioma[i];
      const p4 = i * 4;
      minimapRgba[p4] = TILE_RGB[tIdx * 3];
      minimapRgba[p4 + 1] = TILE_RGB[tIdx * 3 + 1];
      minimapRgba[p4 + 2] = TILE_RGB[tIdx * 3 + 2];
      minimapRgba[p4 + 3] = 255;

      const ehNeve = ehTileNeveOuGelo(def) ? 128 : 0;
      metaShaderRgba[p4] = (bIdx & 0x7f) | ehNeve;
      metaShaderRgba[p4 + 1] = clamp(Math.round(temperatura[i] * 255), 0, 255);
      metaShaderRgba[p4 + 2] = bIdx === 5 ? 255 : 0;
      metaShaderRgba[p4 + 3] =
        ta === AGUA_MAR ? 0 : clamp(Math.round((lajes[i] * ALTURA_LAJE / ELEV_MAX_META) * 254) + 1, 1, 255);

      if (ta === AGUA_MAR) {
        aguaTotal++;
      } else {
        const b = LISTA_BIOMAS[bIdx];
        porBioma[b.id].total++;
        porBiomaETile[b.id][def.id] = (porBiomaETile[b.id][def.id] ?? 0) + 1;
        somaX += x;
        somaZ += z;
        contaTerra++;
      }
    }
  }

  for (const b of LISTA_BIOMAS) {
    const defSet = new Set(b.tiles.map((rg) => rg.id));
    let nat = 0;
    for (const tid of Object.keys(porBiomaETile[b.id])) {
      if (defSet.has(tid)) nat++;
    }
    porBioma[b.id].tiposDistintos = nat;
  }

  const centroIlha: [number, number] =
    contaTerra > 0 ? [somaX / contaTerra, somaZ / contaTerra] : [tamanho * 0.5, tamanho * 0.5];

  const invC = 1 / Math.max(1, totalChunks);
  const estatisticas: EstatisticasMapa = {
    porBioma,
    porTile,
    porBiomaETile,
    aguaTotal,
    terraTotal: n - aguaTotal,
    tempoMs: Math.round(agoraMs() - tInicio),
    chunksAtivos: totalChunks,
    chunksGerando: 0,
    tempoMedioChunkMs: Number((somaTempoChunk * invC).toFixed(2)),
    histogramaDelta: Array.from(histGlobal),
    bordasTerra,
    bordasBarranco,
    tilesAlteradosAbertura,
    tilesAlteradosEsbeltez,
    tilesAlteradosEspigao,
    temposEtapas: {
      macroMs: Number((temposAcc.macroMs * invC).toFixed(2)),
      biomasMs: Number((temposAcc.biomasMs * invC).toFixed(2)),
      envelopeMs: Number((temposAcc.envelopeMs * invC).toFixed(2)),
      alturaMs: Number((temposAcc.alturaMs * invC).toFixed(2)),
      aguaMs: Number((temposAcc.aguaMs * invC).toFixed(2)),
      tilesMs: Number((temposAcc.tilesMs * invC).toFixed(2)),
      posProcMs: Number((temposAcc.posProcMs * invC).toFixed(2)),
      malhaMs: Number((temposAcc.malhaMs * invC).toFixed(2)),
      propsMs: Number((temposAcc.propsMs * invC).toFixed(2)),
      totalMs: Number((temposAcc.totalMs * invC).toFixed(2)),
    },
  };

  return {
    tamanho,
    origemX,
    origemZ,
    parametros,
    altitude,
    lajes,
    elevacao,
    inclinacao,
    temperatura,
    umidade,
    bioma,
    vegetacaoPot: vegetacao,
    fertilidade,
    vegetacao,
    pedregosidade,
    fluxo,
    tipoAgua,
    tile,
    minimapRgba,
    metaShaderRgba,
    chunksTerreno,
    chunksAgua,
    lotesProps,
    estatisticas,
    centroIlha,
  };
}

/**
 * Adaptador de compatibilidade para requisições iniciais `{ tipo: 'gerar' }`:
 * monta a janela inicial em torno da ilha principal da macrocélula (0,0)
 * usando estritamente o pipeline infinito por chunks.
 */
export function gerarIlhaCompleta(
  parametros: ParametrosGeracao,
  aoProgresso?: (fracao: number, etapa: string) => void,
): ResultadoGeracaoWorker {
  const [cx0, cz0] = obterCentroIlhaInicial(parametros);
  const ccx = Math.floor(cx0 / TAMANHO_CHUNK);
  const ccz = Math.floor(cz0 / TAMANHO_CHUNK);
  // Janela inicial compacta costurada por chunks (raio 4 = 9×9 chunks = 144×144 tiles);
  // o streaming carrega o resto continuamente ao redor da câmera!
  const raioInicial = 4;
  return gerarJanelaMapa(ccx, ccz, raioInicial, parametros, aoProgresso);
}
