/**
 * Pipeline puro e determinístico de geração de altura, clima, bioma, água e tiles
 * para um único chunk 16×16 calculado sobre uma região expandida com halo H = 12 (40×40).
 *
 * Garantias:
 * - Zero normalização por pico global; amplitudes absolutas em blocos/lajes.
 * - Zero Math.random(); tudo deriva exclusivamente de (seed, gx, gz).
 * - Filtros obrigatórios anti-agulha dentro do halo:
 *     1. Abertura morfológica em escala de cinza (min r=2 -> max r=2) em terra
 *     2. Filtro de esbeltez: h - mediana(r=4) <= 24 lajes fora de mascaraEscarpa
 *     3. Guarda de espigão 1×1 isolado (SEM limiter global Δ <= 4 — barrancos preservados!)
 * - Miolo 16×16 + halo 1 tile (18×18) coincidem bit-for-bit com chunks vizinhos.
 */

import { LISTA_BIOMAS } from '../../dados/biomas';
import { LISTA_TILES, ehTileNeveOuGelo, indiceTile } from '../../dados/tiles';
import {
  ALTURA_LAJE,
  ALTURA_MAX_BLOCOS,
  HALO_CHUNK,
  LIMITE_RAMPA,
  TAMANHO_CHUNK,
  TEMP_MAX_NEVE,
  blocosParaLajes,
  calcularElevacaoMundo,
  calcularNormDeLajes,
  type DadosChunkPuro,
  type ParametrosGeracao,
  type RegraTile,
  type TemposEtapaChunk,
} from '../../tipos';
import { posProcessarChunk } from '../pos-processamento';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_MAR, AGUA_NENHUMA, AGUA_OASIS, AGUA_RIO } from '../rios';
import { RuidoSimplex2D, clamp, hash2D, smoothstep } from '../ruido';
import {
  calcularAguaChunkHalo,
  criarContextoRuidoAgua,
  type AmostraMacroAgua,
  type CampoRiosChunk,
  type ContextoRuidoAgua,
} from './aguaChunk';
import {
  aplicarEscavacaoValeRio,
  avaliarCampoRio,
  calcularNivelRioBlocos,
  criarContextoCampoRios,
  type ContextoCampoRios,
} from './campoRios';
import {
  avaliarBiomaAncoras,
  criarContextoRuidoBiomas,
  refinarClimaEBiomaComRelevo,
  type ContextoRuidoBiomas,
} from './biomasIlha';
import {
  avaliarEnvelopeNoPonto,
  criarContextoRuidoEnvelope,
  type ContextoRuidoEnvelope,
} from './envelope';
import { avaliarIlhasNoPonto, criarContextoRuidoIlhas, type ContextoRuidoIlhas } from './ilhas';
import { CacheMacroCelulas } from './macrocelulas';

export interface ContextoGeracaoMundo {
  seedStr: string;
  seedNum: number;
  cacheMacro: CacheMacroCelulas;
  ctxIlhas: ContextoRuidoIlhas;
  ctxBiomas: ContextoRuidoBiomas;
  ctxEnvelope: ContextoRuidoEnvelope;
  ctxCampoRios: ContextoCampoRios;
  ctxAgua: ContextoRuidoAgua;
  ruidoDetalhe: RuidoSimplex2D;
  ruidoRavina: RuidoSimplex2D;
  ruidoSolo: RuidoSimplex2D;
  ruidoCor: RuidoSimplex2D;
  regrasPorBioma: Array<Array<{ regra: RegraTile; tileIdx: number; restritoFrio: boolean; ehFrio: boolean }>>;
}

interface CacheIndicesTiles {
  idxMarProfundo: number;
  idxMar: number;
  idxMarRaso: number;
  idxRecife: number;
  idxBancoAreia: number;
  idxPocaMare: number;
  idxPraiaClara: number;
  idxPraiaMolhada: number;
  idxPraiaPedregosa: number;
  idxPraiaConchas: number;
  idxRioRaso: number;
  idxRioFundo: number;
  idxCorredeira: number;
  idxFoz: number;
  idxMargemRioLama: number;
  idxMargemRioGrama: number;
  idxLagoaRasa: number;
  idxLagoaFunda: number;
  idxMargemLagoaLama: number;
  idxLagoaVitorias: number;
  idxLagoaJuncos: number;
  idxCachoeiraTopo: number;
  idxCachoeiraBase: number;
  idxRioCongelado: number;
  idxOasisAgua: number;
}

let cacheIdxTiles: CacheIndicesTiles | null = null;

function obterCacheIndicesTiles(): CacheIndicesTiles {
  if (cacheIdxTiles) return cacheIdxTiles;
  cacheIdxTiles = {
    idxMarProfundo: indiceTile('mar_profundo'),
    idxMar: indiceTile('mar'),
    idxMarRaso: indiceTile('mar_raso_costeiro'),
    idxRecife: indiceTile('recife_raso'),
    idxBancoAreia: indiceTile('banco_de_areia_submerso'),
    idxPocaMare: indiceTile('poca_de_mare'),
    idxPraiaClara: indiceTile('praia_areia_clara'),
    idxPraiaMolhada: indiceTile('praia_areia_molhada'),
    idxPraiaPedregosa: indiceTile('praia_pedregosa'),
    idxPraiaConchas: indiceTile('praia_conchas'),
    idxRioRaso: indiceTile('agua_rasa_rio_corrente'),
    idxRioFundo: indiceTile('agua_profunda_rio'),
    idxCorredeira: indiceTile('rio_corredeira'),
    idxFoz: indiceTile('foz_de_rio'),
    idxMargemRioLama: indiceTile('margem_de_rio_lama'),
    idxMargemRioGrama: indiceTile('margem_de_rio_grama'),
    idxLagoaRasa: indiceTile('agua_rasa_lagoa'),
    idxLagoaFunda: indiceTile('agua_profunda_lagoa'),
    idxMargemLagoaLama: indiceTile('margem_lagoa_lama'),
    idxLagoaVitorias: indiceTile('lagoa_com_vitorias_regias'),
    idxLagoaJuncos: indiceTile('lagoa_com_juncos'),
    idxCachoeiraTopo: indiceTile('cachoeira_topo'),
    idxCachoeiraBase: indiceTile('cachoeira_base'),
    idxRioCongelado: indiceTile('rio_congelado'),
    idxOasisAgua: indiceTile('oasis_agua_rasa'),
  };
  return cacheIdxTiles;
}

export function criarContextoGeracaoMundo(
  seedStr: string,
  seedNum: number,
  parametros: ParametrosGeracao,
): ContextoGeracaoMundo {
  const regrasPorBioma = LISTA_BIOMAS.map((b) =>
    b.tiles.map((regra) => {
      const tileIdx = indiceTile(regra.id);
      const ehFrio = ehTileNeveOuGelo(LISTA_TILES[tileIdx]);
      const restritoFrio = ehFrio || (regra.temp !== undefined && regra.temp[1] <= TEMP_MAX_NEVE);
      return { regra, tileIdx, ehFrio, restritoFrio };
    }),
  );
  return {
    seedStr,
    seedNum,
    cacheMacro: new CacheMacroCelulas(
      seedNum,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
      parametros.direcaoVento,
      parametros.formato,
      192,
    ),
    ctxIlhas: criarContextoRuidoIlhas(seedNum),
    ctxBiomas: criarContextoRuidoBiomas(seedNum),
    ctxEnvelope: criarContextoRuidoEnvelope(seedNum),
    ctxCampoRios: criarContextoCampoRios(seedNum),
    ctxAgua: criarContextoRuidoAgua(seedNum),
    ruidoDetalhe: new RuidoSimplex2D((seedNum ^ 0x1b873593) >>> 0),
    ruidoRavina: new RuidoSimplex2D((seedNum ^ 0x85ebca6b) >>> 0),
    ruidoSolo: new RuidoSimplex2D((seedNum ^ 0xc2b2ae35) >>> 0),
    ruidoCor: new RuidoSimplex2D((seedNum ^ 0x27d4eb2f) >>> 0),
    regrasPorBioma,
  };
}

function dentroFaixa(valor: number, faixa?: [number, number]): boolean {
  if (!faixa) return true;
  return valor >= faixa[0] && valor <= faixa[1];
}

function agoraMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Abertura morfológica em escala de cinza (erosão r=2 seguida de dilatação r=2) somente em terra. */
function aberturaMorfologicaTerra(
  lajes: Int16Array,
  ehTerra: Uint8Array,
  dim: number,
  raio = 2,
): number {
  const n = dim * dim;
  const erodido = new Int16Array(n);
  erodido.set(lajes);

  for (let lz = raio; lz < dim - raio; lz++) {
    const row = lz * dim;
    for (let lx = raio; lx < dim - raio; lx++) {
      const i = row + lx;
      if (!ehTerra[i]) continue;
      let minH = lajes[i];
      for (let dz = -raio; dz <= raio; dz++) {
        const rz = (lz + dz) * dim;
        for (let dx = -raio; dx <= raio; dx++) {
          if (dx * dx + dz * dz > raio * raio + 1) continue;
          const j = rz + lx + dx;
          if (!ehTerra[j]) continue;
          const v = lajes[j];
          if (v < minH) minH = v;
        }
      }
      erodido[i] = minH;
    }
  }

  let alterados = 0;
  for (let lz = raio * 2; lz < dim - raio * 2; lz++) {
    const row = lz * dim;
    for (let lx = raio * 2; lx < dim - raio * 2; lx++) {
      const i = row + lx;
      if (!ehTerra[i]) continue;
      let maxH = erodido[i];
      for (let dz = -raio; dz <= raio; dz++) {
        const rz = (lz + dz) * dim;
        for (let dx = -raio; dx <= raio; dx++) {
          if (dx * dx + dz * dz > raio * raio + 1) continue;
          const j = rz + lx + dx;
          if (!ehTerra[j]) continue;
          const v = erodido[j];
          if (v > maxH) maxH = v;
        }
      }
      if (maxH !== lajes[i]) {
        lajes[i] = maxH;
        alterados++;
      }
    }
  }
  return alterados;
}

/**
 * Filtro de esbeltez: fora de `mascaraEscarpa`, garante `h - mediana(r=4) <= 24` lajes (6 blocos),
 * eliminando agulhas isoladas sem destruir paredões de mesas/cânions/serras legítimos.
 */
function filtroEsbeltezMediana(
  lajes: Int16Array,
  ehTerra: Uint8Array,
  mascaraEscarpa: Uint8Array,
  dim: number,
  raio = 4,
  limiteLajes = 24,
): number {
  const copia = new Int16Array(lajes);
  const amostras = new Int16Array((raio * 2 + 1) * (raio * 2 + 1));
  let alterados = 0;

  for (let lz = raio + 1; lz < dim - raio - 1; lz++) {
    const row = lz * dim;
    for (let lx = raio + 1; lx < dim - raio - 1; lx++) {
      const i = row + lx;
      if (!ehTerra[i] || mascaraEscarpa[i] === 1) continue;
      const h = copia[i];
      // Se h <= limiteLajes, h - mediana (>=0) nunca pode ultrapassar limiteLajes
      if (h <= limiteLajes) continue;
      let count = 0;
      for (let dz = -raio; dz <= raio; dz++) {
        const rz = (lz + dz) * dim;
        for (let dx = -raio; dx <= raio; dx++) {
          if (dx * dx + dz * dz > raio * raio + 2) continue;
          const j = rz + lx + dx;
          if (!ehTerra[j]) continue;
          amostras[count++] = copia[j];
        }
      }
      if (count < 5) continue;
      // Ordenação rápida de fatia pequena via insertion sort (zero GC)
      for (let a = 1; a < count; a++) {
        const chave = amostras[a];
        let b = a - 1;
        while (b >= 0 && amostras[b] > chave) {
          amostras[b + 1] = amostras[b];
          b--;
        }
        amostras[b + 1] = chave;
      }
      const mediana = amostras[count >> 1];
      if (h - mediana > limiteLajes) {
        lajes[i] = Math.max(1, mediana + limiteLajes);
        alterados++;
      }
    }
  }
  return alterados;
}

/**
 * Guarda de espigão 1×1 isolado: NÃO é um limiter global Δ <= 4!
 * Corrige apenas:
 *  - um único tile cercado por 4 vizinhos mais baixos em > 4 lajes
 *  - um único buraco de 1 tile cercado por 4 vizinhos mais altos em <= 2 lajes
 */
function guardaEspigaoIsolado(
  lajes: Int16Array,
  ehTerra: Uint8Array,
  dim: number,
): number {
  const copia = new Int16Array(lajes);
  let alterados = 0;
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      if (!ehTerra[i]) continue;
      const h = copia[i];
      const hN = copia[i - dim];
      const hS = copia[i + dim];
      const hO = copia[i - 1];
      const hL = copia[i + 1];

      let menores = 0;
      let altos = 0;
      let maxViz = hN;
      let minViz = hN;

      if (hN < h) menores++; else if (hN > h) altos++;
      if (hS < h) menores++; else if (hS > h) altos++;
      if (hO < h) menores++; else if (hO > h) altos++;
      if (hL < h) menores++; else if (hL > h) altos++;
      if (hS > maxViz) maxViz = hS;
      if (hO > maxViz) maxViz = hO;
      if (hL > maxViz) maxViz = hL;
      if (hS < minViz) minViz = hS;
      if (hO < minViz) minViz = hO;
      if (hL < minViz) minViz = hL;

      if (menores === 4 && h - maxViz > LIMITE_RAMPA) {
        lajes[i] = Math.max(1, maxViz + LIMITE_RAMPA);
        alterados++;
      } else if (altos === 4 && minViz - h <= 2) {
        lajes[i] = Math.max(1, minViz);
        alterados++;
      } else if (menores === 4 && h - maxViz >= 2) {
        // Saliência isolada de 1×1 que não faz parte de crista
        lajes[i] = Math.max(1, maxViz);
        alterados++;
      }
    }
  }
  return alterados;
}

/** Suavização térmica leve (1 passagem) controlada pela dureza local da rocha. */
function suavizacaoTermicaLocal(
  alturaBlocos: Float32Array,
  ehTerra: Uint8Array,
  dureza: Float32Array,
  mascaraEscarpa: Uint8Array,
  dim: number,
): void {
  const copia = new Float32Array(alturaBlocos);
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      if (!ehTerra[i] || mascaraEscarpa[i] === 1) continue;
      const h0 = copia[i];
      // Tálus varia com a dureza da rocha: rocha mole suaviza mais, dura segura escarpa
      const talus = 0.75 + dureza[i] * 1.45;
      let delta = 0;
      const d1 = copia[i - 1] - h0;
      const d2 = copia[i + 1] - h0;
      const d3 = copia[i - dim] - h0;
      const d4 = copia[i + dim] - h0;
      if (d1 > talus || d1 < -talus) delta += d1 * 0.12;
      if (d2 > talus || d2 < -talus) delta += d2 * 0.12;
      if (d3 > talus || d3 < -talus) delta += d3 * 0.12;
      if (d4 > talus || d4 < -talus) delta += d4 * 0.12;
      if (delta !== 0) {
        alturaBlocos[i] = clamp(h0 + delta, 0.25, ALTURA_MAX_BLOCOS);
      }
    }
  }
}

/**
 * Gera integralmente os dados puros de um chunk (16×16) + halo 1 tile (18×18)
 * executando todo o pipeline em (16 + 2 * HALO_CHUNK)² = 40×40.
 */
export function gerarDadosChunkPuro(
  cx: number,
  cz: number,
  lod: number,
  parametros: ParametrosGeracao,
  ctx: ContextoGeracaoMundo,
): DadosChunkPuro {
  const tInicio = agoraMs();
  const H = HALO_CHUNK;
  const dim = TAMANHO_CHUNK + H * 2; // 40
  const n = dim * dim;
  const origemX = cx * TAMANHO_CHUNK - H;
  const origemZ = cz * TAMANHO_CHUNK - H;
  const nivelMar = parametros.nivelMar;
  const escalaRuido = parametros.escalaRuido;

  // 1. Macrocélulas e ilhas que tocam a região
  const tMacro0 = agoraMs();
  const ilhas = ctx.cacheMacro.coletarIlhasNaRegiao(origemX, origemZ, origemX + dim, origemZ + dim);
  const macroMs = agoraMs() - tMacro0;

  // 2. Máscara de ilha + âncoras de bioma preliminares
  const tBiomas0 = agoraMs();
  const mascaraTerra = new Float32Array(n);
  const ehTerra = new Uint8Array(n);
  const profMar = new Float32Array(n);
  const margemCosta = new Float32Array(n);
  const bioma = new Uint8Array(n);
  const temperatura = new Float32Array(n);
  const umidade = new Float32Array(n);
  const tetoBioma = new Float32Array(n);
  const amostrasBioma = new Array(n);
  const ilhaPrincipalArr = new Array(n);

  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const i = row + lx;
      const amIlha = avaliarIlhasNoPonto(ilhas, ctx.ctxIlhas, gx, gz, escalaRuido, nivelMar);
      mascaraTerra[i] = amIlha.mascara;
      ehTerra[i] = amIlha.ehTerra ? 1 : 0;
      profMar[i] = amIlha.profMar;
      margemCosta[i] = amIlha.margemCosta;
      ilhaPrincipalArr[i] = amIlha.ilhaPrincipal;

      if (!amIlha.ehTerra) {
        bioma[i] = 8;
        temperatura[i] = clamp(0.55 + parametros.temperaturaGlobal, 0, 1);
        umidade[i] = clamp(0.65 + parametros.umidadeGlobal, 0, 1);
        tetoBioma[i] = 10;
        continue;
      }

      const amB = avaliarBiomaAncoras(
        amIlha.ilhaPrincipal,
        ctx.ctxBiomas,
        gx,
        gz,
        amIlha.mascara,
        amIlha.margemCosta,
        parametros.temperaturaGlobal,
        parametros.umidadeGlobal,
      );
      amostrasBioma[i] = amB;
      bioma[i] = amB.bioma;
      temperatura[i] = amB.temperatura;
      umidade[i] = amB.umidade;
      tetoBioma[i] = amB.altMaxRaroBioma;
    }
  }
  const biomasMs = agoraMs() - tBiomas0;

  // 3. Envelope tectônico E(x, z) + dureza + máscara de escarpa + gradiente
  const tEnv0 = agoraMs();
  const envelopeBlocos = new Float32Array(n);
  const mascaraEscarpa = new Uint8Array(n);
  const durezaRocha = new Float32Array(n);
  const gradEnvX = new Float32Array(n);
  const gradEnvZ = new Float32Array(n);

  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const i = row + lx;
      if (!ehTerra[i]) continue;
      const env = avaliarEnvelopeNoPonto(
        ilhaPrincipalArr[i],
        ctx.ctxEnvelope,
        gx,
        gz,
        mascaraTerra[i],
        escalaRuido,
        tetoBioma[i],
      );
      envelopeBlocos[i] = env.envelopeBlocos;
      mascaraEscarpa[i] = env.mascaraEscarpa;
      durezaRocha[i] = env.durezaRocha;
      gradEnvX[i] = env.gradX;
      gradEnvZ[i] = env.gradZ;
    }
  }
  const envelopeMs = agoraMs() - tEnv0;

  // 4. Altura final dentro do envelope + erosão analítica + escavação de vales de rios + quantização
  const tAlt0 = agoraMs();
  const alturaBlocos = new Float32Array(n);
  const rioCampoCanal = new Float32Array(n);
  const rioCampoNivelLajes = new Int16Array(n);
  rioCampoNivelLajes.fill(-1);
  const rioCampoTanX = new Float32Array(n);
  const rioCampoTanZ = new Float32Array(n);
  const rioCampoPrincipal = new Uint8Array(n);
  const pedregosidade = new Float32Array(n);
  const fertilidade = new Float32Array(n);
  const vegetacao = new Float32Array(n);

  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const i = row + lx;
      if (!ehTerra[i]) {
        alturaBlocos[i] = 0;
        continue;
      }

      const E = envelopeBlocos[i];
      const magGrad = Math.hypot(gradEnvX[i], gradEnvZ[i]);
      const atenEncosta = 1.0 - smoothstep(0.35, 1.15, magGrad) * 0.55;

      // Detalhe fBm proporcional ao envelope (8–18% de E, com teto estrito E + 6 blocos)
      const fDet = 0.022 * escalaRuido;
      const oitavasDet = E > 10 ? 3 : 2;
      const nDet = ctx.ruidoDetalhe.fbmSigned(gx * fDet + 3.7, gz * fDet - 5.1, oitavasDet, 2.0, 0.5);
      const ampDet = clamp(E * 0.14 + 0.45, 0.35, 7.5) * atenEncosta;
      let h = E + nDet * ampDet;

      // Ravinas/sulcos dendríticos analíticos nas encostas médias
      if (E > 8 && magGrad > 0.15) {
        const fRav = 0.045 * escalaRuido;
        const sulco = Math.abs(ctx.ruidoRavina.fbmSigned(gx * fRav - 11.2, gz * fRav + 8.3, 3, 2.0, 0.5));
        const profSulco = (1 - smoothstep(0.0, 0.16, sulco)) * (1 - durezaRocha[i] * 0.55);
        h -= profSulco * Math.min(3.8, E * 0.08);
      }

      // Estratos/escarpas sutis onde dureza da rocha é alta em encostas
      if (E > 14 && durezaRocha[i] > 0.58 && mascaraEscarpa[i] === 0 && magGrad > 0.25) {
        const degrauEstrato = 3.0; // 12 lajes
        const q = Math.round(h / degrauEstrato) * degrauEstrato;
        h = h + (q - h) * (durezaRocha[i] - 0.58) * 1.15;
      }

      // Teto absoluto dentro do envelope (E + 6 blocos) e praia suave junto à costa
      h = Math.min(h, E + 6.0, ALTURA_MAX_BLOCOS);
      if (margemCosta[i] >= 0 && margemCosta[i] < 10) {
        const tP = smoothstep(0, 10, margemCosta[i]);
        h = Math.max(0.25, h * (0.22 + 0.78 * tP));
      }

      // Escavação estrutural dos rios estilo Minecraft (vale amplo -> margens suaves -> leito profundo)
      const amRio = avaliarCampoRio(
        ctx.ctxCampoRios,
        gx,
        gz,
        E,
        margemCosta[i],
        bioma[i],
        parametros.numRios,
      );
      if (amRio.influenciaVale > 0.001) {
        const nivelRioB = calcularNivelRioBlocos(E, margemCosta[i]);
        h = aplicarEscavacaoValeRio(h, nivelRioB, amRio);
        if (amRio.ehRioPrincipal || amRio.ehAfluente) {
          rioCampoCanal[i] = amRio.influenciaCanal;
          rioCampoNivelLajes[i] = nivelRioB <= 0 ? 0 : Math.max(1, Math.round(nivelRioB / ALTURA_LAJE));
          rioCampoTanX[i] = amRio.tanX;
          rioCampoTanZ[i] = amRio.tanZ;
          rioCampoPrincipal[i] = amRio.ehRioPrincipal ? 1 : 0;
        }
      }

      alturaBlocos[i] = Math.max(0.25, h);
    }
  }

  // Suavização térmica leve (1 passagem)
  suavizacaoTermicaLocal(alturaBlocos, ehTerra, durezaRocha, mascaraEscarpa, dim);

  // Quantização simples e monótona para lajes inteiras (0 = mar, 1..400 = terra)
  const lajes = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    lajes[i] = ehTerra[i] ? blocosParaLajes(alturaBlocos[i]) : 0;
  }

  // Filtros obrigatórios anti-agulha dentro do halo (16 + 2H)²:
  // 1. Abertura morfológica (min r=2 -> max r=2)
  const tilesAlteradosAbertura = aberturaMorfologicaTerra(lajes, ehTerra, dim, 2);
  // 2. Filtro de esbeltez (h - mediana r=4 <= 24 lajes fora de mascaraEscarpa)
  const tilesAlteradosEsbeltez = filtroEsbeltezMediana(lajes, ehTerra, mascaraEscarpa, dim, 4, 24);
  // 3. Guarda de espigão 1×1 isolado (sem limiter global Δ <= 4)
  const tilesAlteradosEspigao = guardaEspigaoIsolado(lajes, ehTerra, dim);

  // Refinamento físico final de clima e bioma após altura real definida
  for (let i = 0; i < n; i++) {
    if (!ehTerra[i]) continue;
    const ref = refinarClimaEBiomaComRelevo(
      amostrasBioma[i],
      ilhaPrincipalArr[i],
      lajes[i] * ALTURA_LAJE,
      gradEnvX[i],
      gradEnvZ[i],
      margemCosta[i],
    );
    bioma[i] = ref.bioma;
    temperatura[i] = ref.temperatura;
    umidade[i] = ref.umidade;
  }

  // Calcula altitude normalizada compatível com o restante do jogo/regras de bioma
  const altitude = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!ehTerra[i]) {
      altitude[i] = Math.max(0.01, nivelMar - profMar[i] * Math.max(0.08, nivelMar - 0.01));
    } else {
      const norm = calcularNormDeLajes(lajes[i]);
      altitude[i] = clamp(nivelMar + norm * (1 - nivelMar), nivelMar + 0.002, 1.0);
    }
  }
  const alturaMs = agoraMs() - tAlt0;

  // 5. Hidrologia local no halo (rede global multi-escala + nascentes 2×2 drenando para vales + lagoas niveladas)
  const tAgua0 = agoraMs();
  const cacheAmostraMacro = new Map<string, AmostraMacroAgua>();
  const avaliarAlturaBrutaMacro = (gx: number, gz: number): {
    ehTerra: boolean;
    mascara: number;
    hBlocos: number;
    bioma: number;
    margemCosta: number;
    atracaoVale: number;
  } => {
    const ilhasPt = ctx.cacheMacro.coletarIlhasNaRegiao(gx - 12, gz - 12, gx + 12, gz + 12);
    const amIlha = avaliarIlhasNoPonto(ilhasPt, ctx.ctxIlhas, gx, gz, escalaRuido, nivelMar);
    if (!amIlha.ehTerra || !amIlha.ilhaPrincipal) {
      return { ehTerra: false, mascara: amIlha.mascara, hBlocos: 0, bioma: 8, margemCosta: amIlha.margemCosta, atracaoVale: 0 };
    }
    const amB = avaliarBiomaAncoras(
      amIlha.ilhaPrincipal,
      ctx.ctxBiomas,
      gx,
      gz,
      amIlha.mascara,
      amIlha.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const envPt = avaliarEnvelopeNoPonto(
      amIlha.ilhaPrincipal,
      ctx.ctxEnvelope,
      gx,
      gz,
      amIlha.mascara,
      escalaRuido,
      amB.altMaxRaroBioma,
    );
    const E = envPt.envelopeBlocos;
    let hBlocos = Math.max(0.25, Math.min(E, ALTURA_MAX_BLOCOS));
    if (amIlha.margemCosta >= 0 && amIlha.margemCosta < 10) {
      const tP = smoothstep(0, 10, amIlha.margemCosta);
      hBlocos = Math.max(0.25, hBlocos * (0.22 + 0.78 * tP));
    }
    const amRioPt = avaliarCampoRio(
      ctx.ctxCampoRios,
      gx,
      gz,
      E,
      amIlha.margemCosta,
      amB.bioma,
      parametros.numRios,
    );
    if (amRioPt.influenciaVale > 0.001) {
      hBlocos = aplicarEscavacaoValeRio(hBlocos, calcularNivelRioBlocos(E, amIlha.margemCosta), amRioPt);
    }
    return {
      ehTerra: true,
      mascara: amIlha.mascara,
      hBlocos,
      bioma: amB.bioma,
      margemCosta: amIlha.margemCosta,
      atracaoVale: amRioPt.atracaoVale,
    };
  };
  const amostrarMacroAgua = (gx: number, gz: number): AmostraMacroAgua => {
    const k = `${gx},${gz}`;
    const cached = cacheAmostraMacro.get(k);
    if (cached) return cached;
    const base = avaliarAlturaBrutaMacro(gx, gz);
    let gradX = 0;
    let gradZ = 0;
    if (base.ehTerra) {
      const hE = avaliarAlturaBrutaMacro(gx + 3, gz).hBlocos;
      const hW = avaliarAlturaBrutaMacro(gx - 3, gz).hBlocos;
      const hS = avaliarAlturaBrutaMacro(gx, gz + 3).hBlocos;
      const hN = avaliarAlturaBrutaMacro(gx, gz - 3).hBlocos;
      gradX = (hE - hW) / 6;
      gradZ = (hS - hN) / 6;
    }
    const res: AmostraMacroAgua = {
      ehTerra: base.ehTerra,
      mascara: base.mascara,
      lajesBase: base.ehTerra ? blocosParaLajes(base.hBlocos) : 0,
      bioma: base.bioma,
      gradX,
      gradZ,
      atracaoVale: base.atracaoVale,
    };
    cacheAmostraMacro.set(k, res);
    return res;
  };

  const campoRiosChunk: CampoRiosChunk = {
    canal: rioCampoCanal,
    nivelLajes: rioCampoNivelLajes,
    tanX: rioCampoTanX,
    tanZ: rioCampoTanZ,
    ehPrincipal: rioCampoPrincipal,
    gradEnvX,
    gradEnvZ,
  };

  const hidro = calcularAguaChunkHalo(
    origemX,
    origemZ,
    dim,
    mascaraTerra,
    ehTerra,
    lajes,
    envelopeBlocos,
    bioma,
    umidade,
    parametros.numRios,
    ctx.seedNum,
    ctx.ctxAgua,
    amostrarMacroAgua,
    campoRiosChunk,
  );

  // Atualiza altitude normalizada após escavação de leitos de rios/lagoas e elevação do anel de nascentes
  for (let i = 0; i < n; i++) {
    if (!ehTerra[i]) continue;
    if (hidro.tipoAgua[i] === AGUA_MAR) continue;
    const norm = calcularNormDeLajes(lajes[i]);
    altitude[i] = clamp(nivelMar + norm * (1 - nivelMar), nivelMar + 0.002, 1.0);
  }
  const aguaMs = agoraMs() - tAgua0;

  // 6. Calcula inclinação, pedregosidade, fertilidade e vegetação e seleciona tiles
  const tTiles0 = agoraMs();
  const inclinacao = new Float32Array(n);
  for (let lz = 0; lz < dim; lz++) {
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const i = row + lx;
      if (!ehTerra[i]) continue;
      const h0 = lajes[i];
      const dX = Math.max(
        lx > 0 ? Math.abs(h0 - lajes[i - 1]) : 0,
        lx + 1 < dim ? Math.abs(h0 - lajes[i + 1]) : 0,
      );
      const dZ = Math.max(
        lz > 0 ? Math.abs(h0 - lajes[i - dim]) : 0,
        lz + 1 < dim ? Math.abs(h0 - lajes[i + dim]) : 0,
      );
      inclinacao[i] = clamp(Math.max(dX, dZ) / 6.0, 0, 1);
    }
  }

  const tile = new Uint16Array(n);
  const {
    idxMarProfundo,
    idxMar,
    idxMarRaso,
    idxRecife,
    idxBancoAreia,
    idxPocaMare,
    idxPraiaClara,
    idxPraiaMolhada,
    idxPraiaPedregosa,
    idxPraiaConchas,
    idxRioRaso,
    idxRioFundo,
    idxCorredeira,
    idxFoz,
    idxMargemRioLama,
    idxMargemRioGrama,
    idxLagoaRasa,
    idxLagoaFunda,
    idxMargemLagoaLama,
    idxLagoaVitorias,
    idxLagoaJuncos,
    idxCachoeiraTopo,
    idxCachoeiraBase,
    idxRioCongelado,
    idxOasisAgua,
  } = obterCacheIndicesTiles();

  const candidatas: Array<{ tileIdx: number; peso: number }> = [];
  const scaleAlt = 0.8 / Math.max(0.15, 1 - nivelMar);

  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const i = row + lx;
      const ta = hidro.tipoAgua[i];
      const a = altitude[i];
      const ae = a <= nivelMar
        ? clamp((a / Math.max(0.05, nivelMar)) * 0.2, 0, 0.2)
        : clamp(0.2 + (a - nivelMar) * scaleAlt, 0.2, 1.0);
      const t = temperatura[i];
      const u = umidade[i];
      const inc = inclinacao[i];

      // Atalho rápido para água do mar e foz (evita ruídos de solo/fertilidade desnecessários)
      if (ta === AGUA_MAR) {
        if (ae < 0.06) {
          tile[i] = idxMarProfundo;
        } else if (ae < 0.15) {
          tile[i] = idxMar;
        } else {
          const nDetMar = ctx.ruidoDetalhe.fbm(gx * 0.08, gz * 0.08, 2, 2.0, 0.5);
          if (t > 0.54 && nDetMar > 0.68 && ae > 0.16 && ae < 0.19) {
            tile[i] = idxRecife;
          } else if (hidro.distMar[i] <= 2.5 && ae > 0.175 && ctx.ruidoDetalhe.fbm(gx * 0.065 + 73.1, gz * 0.065 - 41.9, 2) > 0.74) {
            tile[i] = idxBancoAreia;
          } else if (nDetMar < 0.24 && ae > 0.188 && inc < 0.15) {
            tile[i] = idxPocaMare;
          } else {
            tile[i] = idxMarRaso;
          }
        }
        continue;
      }

      if (ta === AGUA_FOZ) {
        tile[i] = idxFoz;
        continue;
      }

      if (ta === AGUA_RIO) {
        if (t < 0.24) tile[i] = idxRioCongelado;
        else if (hidro.ehCachoeiraTopo[i]) tile[i] = idxCachoeiraTopo;
        else if (hidro.ehCachoeiraBase[i]) tile[i] = idxCachoeiraBase;
        else if (hidro.ehCorredeira[i]) tile[i] = idxCorredeira;
        else if (hidro.fluxo[i] > 4.2) tile[i] = idxRioFundo;
        else tile[i] = idxRioRaso;
        continue;
      }

      if (ta === AGUA_OASIS) {
        tile[i] = idxOasisAgua;
        continue;
      }

      const nDet = ctx.ruidoDetalhe.fbm(gx * 0.08, gz * 0.08, 2, 2.0, 0.5);
      const nDet2 = ctx.ruidoDetalhe.fbm(gx * 0.065 + 73.1, gz * 0.065 - 41.9, 2);

      if (ta === AGUA_LAGOA) {
        if (hidro.distMargemLagoa[i] > 2.0) tile[i] = idxLagoaFunda;
        else if (t > 0.44 && nDet > 0.68) tile[i] = idxLagoaVitorias;
        else if (nDet2 > 0.66) tile[i] = idxLagoaJuncos;
        else tile[i] = idxLagoaRasa;
        continue;
      }

      const nSolo = ctx.ruidoSolo.ruido(gx * 0.045 - 12.1, gz * 0.045 + 19.7);
      const pedra = clamp(inc * 0.72 + durezaRocha[i] * 0.35 + (ae > 0.55 ? (ae - 0.55) * 0.9 : 0) + (nSolo - 0.5) * 0.18, 0, 1);
      const fert = clamp(u * 0.65 + (1 - inc) * 0.25 + (hidro.distAgua[i] < 4 ? 0.22 : 0) - pedra * 0.45 + (nSolo - 0.5) * 0.16, 0, 1);
      const bInfo = LISTA_BIOMAS[bioma[i]];
      const veg = clamp((bInfo ? bInfo.vegBase : 0.45) * 0.6 + fert * 0.45 - inc * 0.55 - (t < 0.20 ? 0.4 : 0) + (nDet - 0.5) * 0.2, 0, 1);
      pedregosidade[i] = pedra;
      fertilidade[i] = fert;
      vegetacao[i] = veg;

      // Praia imediata junto ao mar
      if (ae < 0.238 && hidro.distMar[i] <= 3.0) {
        if (pedra > 0.45 || inc >= 0.50) tile[i] = idxPraiaPedregosa;
        else if (hidro.distMar[i] <= 1.25) tile[i] = idxPraiaMolhada;
        else if (nDet > 0.68) tile[i] = idxPraiaConchas;
        else tile[i] = idxPraiaClara;
        continue;
      }

      // Margens imediatas de rios e lagoas
      if (bioma[i] !== 3 && bioma[i] !== 7) {
        if (hidro.ehMargemRio[i] && nDet > 0.36) {
          tile[i] = fert > 0.48 && nDet2 > 0.46 ? idxMargemRioGrama : idxMargemRioLama;
          continue;
        }
        if (hidro.ehMargemLagoa[i] && nDet > 0.44) {
          tile[i] = idxMargemLagoaLama;
          continue;
        }
      }

      // Regras causais do bioma
      const regras = ctx.regrasPorBioma[bioma[i]];
      candidatas.length = 0;
      let melhorPrio = -999;
      let banda = 10;

      for (let k = 0; k < regras.length; k++) {
        const item = regras[k];
        const rg = item.regra;
        if (melhorPrio !== -999 && rg.prioridade < melhorPrio - banda) break;
        if (t > TEMP_MAX_NEVE && item.ehFrio) continue;

        if (!dentroFaixa(veg, rg.veg)) continue;
        if (!dentroFaixa(fert, rg.fert)) continue;
        if (!dentroFaixa(pedra, rg.pedra)) continue;
        if (!dentroFaixa(u, rg.umid)) continue;
        if (!dentroFaixa(ae, rg.alt)) continue;
        if (!dentroFaixa(inc, rg.inclinacao)) continue;
        if (!dentroFaixa(t, rg.temp)) continue;
        if (rg.distAguaMax !== undefined && hidro.distAgua[i] > rg.distAguaMax) continue;
        if (rg.distRioMax !== undefined && hidro.distRio[i] > rg.distRioMax) continue;
        if (rg.distMarMax !== undefined && hidro.distMar[i] > rg.distMarMax) continue;

        if (melhorPrio === -999) {
          melhorPrio = rg.prioridade;
          banda = melhorPrio >= 90 ? 4 : 11;
        }
        candidatas.push({ tileIdx: item.tileIdx, peso: rg.peso });
      }

      if (candidatas.length === 0) {
        let melhorFb = regras[regras.length - 1].tileIdx;
        let menorDist = 999;
        for (let k = 0; k < regras.length; k++) {
          const item = regras[k];
          const rg = item.regra;
          if (rg.distAguaMax !== undefined || rg.distRioMax !== undefined || rg.distMarMax !== undefined) continue;
          if (rg.prioridade >= 90) continue;
          if (t > TEMP_MAX_NEVE && item.restritoFrio) continue;
          let d = 0;
          if (rg.veg) d += (veg < rg.veg[0] ? rg.veg[0] - veg : veg > rg.veg[1] ? veg - rg.veg[1] : 0) * 2.4;
          if (rg.fert) d += (fert < rg.fert[0] ? rg.fert[0] - fert : fert > rg.fert[1] ? fert - rg.fert[1] : 0) * 1.6;
          if (rg.pedra) d += (pedra < rg.pedra[0] ? rg.pedra[0] - pedra : pedra > rg.pedra[1] ? pedra - rg.pedra[1] : 0) * 1.4;
          if (rg.umid) d += (u < rg.umid[0] ? rg.umid[0] - u : u > rg.umid[1] ? u - rg.umid[1] : 0) * 1.0;
          if (rg.alt) d += (ae < rg.alt[0] ? rg.alt[0] - ae : ae > rg.alt[1] ? ae - rg.alt[1] : 0) * 1.2;
          if (rg.inclinacao) d += (inc < rg.inclinacao[0] ? rg.inclinacao[0] - inc : inc > rg.inclinacao[1] ? inc - rg.inclinacao[1] : 0) * 1.0;
          if (rg.temp) d += (t < rg.temp[0] ? rg.temp[0] - t : t > rg.temp[1] ? t - rg.temp[1] : 0) * 2.8;
          if (d < menorDist) {
            menorDist = d;
            melhorFb = item.tileIdx;
          }
        }
        tile[i] = melhorFb;
      } else if (candidatas.length === 1) {
        tile[i] = candidatas[0].tileIdx;
      } else {
        let somaPesos = 0;
        for (let k = 0; k < candidatas.length; k++) somaPesos += candidatas[k].peso;
        const seletor = clamp(nDet * 0.68 + nDet2 * 0.24 + hash2D(gx, gz, ctx.seedNum ^ 617) * 0.08, 0, 0.9999);
        let alvo = seletor * somaPesos;
        let escolhido = candidatas[candidatas.length - 1].tileIdx;
        for (let k = 0; k < candidatas.length; k++) {
          alvo -= candidatas[k].peso;
          if (alvo <= 0) {
            escolhido = candidatas[k].tileIdx;
            break;
          }
        }
        tile[i] = escolhido;
      }
    }
  }
  const tilesMs = agoraMs() - tTiles0;

  // 7. Pós-processamento local sobre o buffer com halo (16 + 2H)²
  const tPos0 = agoraMs();
  posProcessarChunk(
    dim,
    origemX,
    origemZ,
    tile,
    bioma,
    hidro.tipoAgua,
    altitude,
    temperatura,
    nivelMar,
    ctx.ruidoDetalhe,
    hidro.distMar,
  );
  const posProcMs = agoraMs() - tPos0;

  // 8. Extrai miolo 16×16 e halo de 1 tile (18×18)
  const coreN = TAMANHO_CHUNK * TAMANHO_CHUNK; // 256
  const dimHalo1 = TAMANHO_CHUNK + 2; // 18
  const haloN = dimHalo1 * dimHalo1; // 324

  const cAlt = new Float32Array(coreN);
  const cLajes = new Int16Array(coreN);
  const cElev = new Float32Array(coreN);
  const cInc = new Float32Array(coreN);
  const cTemp = new Float32Array(coreN);
  const cUmid = new Float32Array(coreN);
  const cBioma = new Uint8Array(coreN);
  const cVeg = new Float32Array(coreN);
  const cFert = new Float32Array(coreN);
  const cPedra = new Float32Array(coreN);
  const cFluxo = new Float32Array(coreN);
  const cTipoAgua = new Uint8Array(coreN);
  const cTile = new Uint16Array(coreN);
  const cEscarpa = new Uint8Array(coreN);
  const cFluxoX = new Float32Array(coreN);
  const cFluxoY = new Float32Array(coreN);
  const cAguaLajes = new Int16Array(coreN);
  const cEhNascente = new Uint8Array(coreN);
  const cEhAnelNascente = new Uint8Array(coreN);

  const haloLajes = new Int16Array(haloN);
  const haloElevacao = new Float32Array(haloN);
  const haloAltitude = new Float32Array(haloN);
  const haloTipoAgua = new Uint8Array(haloN);
  const haloTile = new Uint16Array(haloN);
  const haloAguaLajes = new Int16Array(haloN);

  for (let hz = 0; hz < dimHalo1; hz++) {
    const srcZ = H - 1 + hz;
    const srcRow = srcZ * dim;
    const dstRow = hz * dimHalo1;
    for (let hx = 0; hx < dimHalo1; hx++) {
      const srcX = H - 1 + hx;
      const si = srcRow + srcX;
      const di = dstRow + hx;
      const ta = hidro.tipoAgua[si];
      const lj = ta === AGUA_MAR || ta === AGUA_FOZ ? 0 : lajes[si];
      const ev =
        ta === AGUA_MAR || ta === AGUA_FOZ
          ? calcularElevacaoMundo(Math.min(altitude[si], nivelMar - 0.001), nivelMar, 0)
          : lj * ALTURA_LAJE;
      const al = ta === AGUA_MAR || ta === AGUA_FOZ ? 0 : hidro.aguaLajes[si];

      haloLajes[di] = lj;
      haloElevacao[di] = ev;
      haloAltitude[di] = altitude[si];
      haloTipoAgua[di] = ta;
      haloTile[di] = tile[si];
      haloAguaLajes[di] = al;

      if (hz >= 1 && hz <= TAMANHO_CHUNK && hx >= 1 && hx <= TAMANHO_CHUNK) {
        const ci = (hz - 1) * TAMANHO_CHUNK + (hx - 1);
        cAlt[ci] = altitude[si];
        cLajes[ci] = lj;
        cElev[ci] = ev;
        cInc[ci] = inclinacao[si];
        cTemp[ci] = temperatura[si];
        cUmid[ci] = umidade[si];
        cBioma[ci] = bioma[si];
        cVeg[ci] = vegetacao[si];
        cFert[ci] = fertilidade[si];
        cPedra[ci] = pedregosidade[si];
        cFluxo[ci] = hidro.fluxo[si];
        cTipoAgua[ci] = ta;
        cTile[ci] = tile[si];
        cEscarpa[ci] = mascaraEscarpa[si];
        cFluxoX[ci] = hidro.fluxoDirX[si];
        cFluxoY[ci] = hidro.fluxoDirY[si];
        cAguaLajes[ci] = al;
        cEhNascente[ci] = hidro.ehNascente[si];
        cEhAnelNascente[ci] = hidro.ehAnelNascente[si];
      }
    }
  }

  // Histograma de Δ nas bordas cardinais em terra do miolo 16×16
  const histogramaDelta = new Uint32Array(8);
  let bordasTerra = 0;
  let bordasBarranco = 0;
  const registrarBorda = (hA: number, tA: number, hB: number, tB: number) => {
    if (tA !== AGUA_NENHUMA || tB !== AGUA_NENHUMA) return;
    if (hA <= 0 || hB <= 0) return;
    const d = Math.abs(hA - hB);
    bordasTerra++;
    if (d >= LIMITE_RAMPA + 1) bordasBarranco++;
    if (d === 0) histogramaDelta[0]++;
    else if (d === 1) histogramaDelta[1]++;
    else if (d === 2) histogramaDelta[2]++;
    else if (d === 3) histogramaDelta[3]++;
    else if (d === 4) histogramaDelta[4]++;
    else if (d <= 8) histogramaDelta[5]++;
    else if (d <= 16) histogramaDelta[6]++;
    else histogramaDelta[7]++;
  };

  for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
    const hz = lz + 1;
    for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
      const hx = lx + 1;
      const hi = hz * dimHalo1 + hx;
      const h0 = haloLajes[hi];
      const t0 = haloTipoAgua[hi];
      // Leste e sul (inclui borda com chunk vizinho usando halo18)
      registrarBorda(h0, t0, haloLajes[hi + 1], haloTipoAgua[hi + 1]);
      registrarBorda(h0, t0, haloLajes[hi + dimHalo1], haloTipoAgua[hi + dimHalo1]);
    }
  }

  const tempos: TemposEtapaChunk = {
    macroMs,
    biomasMs,
    envelopeMs,
    alturaMs,
    aguaMs,
    tilesMs,
    posProcMs,
    malhaMs: 0,
    propsMs: 0,
    totalMs: agoraMs() - tInicio,
  };

  return {
    cx,
    cz,
    seed: ctx.seedStr,
    lod,
    dimHalo1,
    altitude: cAlt,
    lajes: cLajes,
    elevacao: cElev,
    inclinacao: cInc,
    temperatura: cTemp,
    umidade: cUmid,
    bioma: cBioma,
    vegetacao: cVeg,
    fertilidade: cFert,
    pedregosidade: cPedra,
    fluxo: cFluxo,
    tipoAgua: cTipoAgua,
    tile: cTile,
    escarpa: cEscarpa,
    fluxoDirX: cFluxoX,
    fluxoDirY: cFluxoY,
    aguaLajes: cAguaLajes,
    ehNascente: cEhNascente,
    ehAnelNascente: cEhAnelNascente,
    haloLajes,
    haloElevacao,
    haloAltitude,
    haloTipoAgua,
    haloTile,
    haloAguaLajes,
    estatisticas: {
      tempos,
      histogramaDelta,
      bordasTerra,
      bordasBarranco,
      tilesAlteradosAbertura,
      tilesAlteradosEsbeltez,
      tilesAlteradosEspigao,
    },
  };
}
