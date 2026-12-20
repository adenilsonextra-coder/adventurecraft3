/**
 * Cálculo determinístico da geometria de superfície de cada tile seguindo exatamente a regra
 * de blocos do repositório `knunisonhos-create/criador-de-blocos-e-assets`
 * (`lajesRule.ts` + `blockGeometry.ts`: `resolveCantos` + `sampleBilinear`).
 *
 * Regras aplicadas em 100% dos blocos de superfície (sem blocos subterrâneos):
 *   1. Cada tile possui altura inteira `H` em lajes de 0,25.
 *   2. Vizinhos com `|H₁ - H₂| ≤ LIMITE_RAMPA (4)` formam rampa contínua compartilhando a altura
 *      inteira média do componente conectado no vértice.
 *   3. Vizinhos com `|H₁ - H₂| ≥ 5` são desconectados (barranco vertical 90°).
 *   4. `resolverCantosBloco` (port fiel de `resolveCantos`): enquanto o span total entre os 4
 *      cantos ultrapassar `4` lajes, trava primeiro o(s) maior(es) canto(s) positivo(s) em 0;
 *      sem positivos restantes, trava o(s) menor(es) negativo(s) em 0 — garantindo sempre
 *      `span ≤ 4` lajes (≤ 1,00 = ≤ 45°) em todo bloco!
 *   5. A superfície superior usa interpolação bilinear exata entre os 4 cantos resolvidos.
 */

import { LISTA_TILES } from '../dados/tiles';
import {
  ALTURA_AGUA_MAR,
  ALTURA_LAJE,
  LIMITE_RAMPA,
  calcularDegrauAltitude,
  type ResultadoGeracaoWorker,
} from '../tipos';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_MAR, AGUA_NENHUMA, AGUA_OASIS, AGUA_RIO } from './rios';
import { clamp } from './ruido';

export const MIN_DIF_ADJACENTE = -LIMITE_RAMPA;
export const MAX_DIF_ADJACENTE = LIMITE_RAMPA;
export const MAX_SPAN_RAMPA = LIMITE_RAMPA;

export interface DadosRelevoSuperficie {
  tamanho: number;
  lajes?: Int16Array;
  elevacao: Float32Array;
  altitude: Float32Array;
  tipoAgua: Uint8Array;
  tile: Uint16Array;
  nivelMar: number;
  tamanhoPlanicies: number;
}

export interface GeometriaTopTile {
  yNW: number;
  ySW: number;
  ySE: number;
  yNE: number;
  midN: number;
  midW: number;
  midS: number;
  midE: number;
  yCentro: number;
  usarCentro: boolean;
  diagSWNE: boolean;
  yBase: number;
  degrau: number;
  temAgua: boolean;
}

export interface CantosResolvidosBloco {
  NO: number;
  NE: number;
  SO: number;
  SE: number;
  travado0: boolean;
}

export function criarGeometriaTopTileVazia(): GeometriaTopTile {
  return {
    yNW: 0,
    ySW: 0,
    ySE: 0,
    yNE: 0,
    midN: 0,
    midW: 0,
    midS: 0,
    midE: 0,
    yCentro: 0,
    usarCentro: false,
    diagSWNE: false,
    yBase: 0,
    degrau: -1,
    temAgua: false,
  };
}

export function extrairDadosRelevoMapa(mapa: ResultadoGeracaoWorker): DadosRelevoSuperficie {
  return {
    tamanho: mapa.tamanho,
    lajes: mapa.lajes,
    elevacao: mapa.elevacao,
    altitude: mapa.altitude,
    tipoAgua: mapa.tipoAgua,
    tile: mapa.tile,
    nivelMar: mapa.parametros.nivelMar,
    tamanhoPlanicies: mapa.parametros.tamanhoPlanicies,
  };
}

export function degrauRelevoEm(d: DadosRelevoSuperficie, x: number, z: number): number {
  if (x < 0 || z < 0 || x >= d.tamanho || z >= d.tamanho) return 0;
  const idx = z * d.tamanho + x;
  const ta = d.tipoAgua[idx];
  if (ta === AGUA_MAR || ta === AGUA_FOZ) return 0;
  return d.lajes ? d.lajes[idx] : calcularDegrauAltitude(d.altitude[idx], d.nivelMar, d.tamanhoPlanicies);
}

export function temAguaRelevoEm(d: DadosReficieMin, x: number, z: number): boolean {
  if (x < 0 || z < 0 || x >= d.tamanho || z >= d.tamanho) return true;
  const idx = z * d.tamanho + x;
  if (d.tipoAgua[idx] !== AGUA_NENHUMA) return true;
  return Boolean(LISTA_TILES[d.tile[idx]].ehAgua);
}

type DadosReficieMin = DadosRelevoSuperficie;

export function yAguaRelevoEm(d: DadosRelevoSuperficie, x: number, z: number, _alturaLaje = ALTURA_LAJE): number {
  if (x < 0 || z < 0 || x >= d.tamanho || z >= d.tamanho) return ALTURA_AGUA_MAR;
  const idx = z * d.tamanho + x;
  const ta = d.tipoAgua[idx];
  const def = LISTA_TILES[d.tile[idx]];
  if (ta === AGUA_MAR || ta === AGUA_FOZ) return ALTURA_AGUA_MAR;
  if (ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS) {
    return Math.max(ALTURA_AGUA_MAR + 0.02, d.elevacao[idx] - ALTURA_LAJE);
  }
  if (def.ehAgua) {
    return Math.max(ALTURA_AGUA_MAR + 0.02, d.elevacao[idx] - ALTURA_LAJE * 0.5);
  }
  return -999;
}

export function ySolidoRelevoEm(d: DadosRelevoSuperficie, x: number, z: number, alturaDegrau: number): number {
  if (x < 0 || z < 0 || x >= d.tamanho || z >= d.tamanho) return -3.4;
  const idx = z * d.tamanho + x;
  const ta = d.tipoAgua[idx];
  if (ta === AGUA_MAR) return d.elevacao[idx];
  if (temAguaRelevoEm(d, x, z)) {
    return yAguaRelevoEm(d, x, z, alturaDegrau) - 0.28;
  }
  return d.elevacao[idx];
}

/**
 * Port fiel de `resolveCantos` de `criador-de-blocos-e-assets/src/engine/blockGeometry.ts`.
 * Recebe as diferenças dos 4 cantos (em lajes inteiras relativas ao bloco atual) e garante
 * que cada canto fique em `[-4, +4]` e o span total (`max - min`) seja sempre `<= 4`.
 */
export function resolverCantosBloco(
  difNO: number,
  difNE: number,
  difSO: number,
  difSE: number,
): CantosResolvidosBloco {
  const clampDif = (v: number) =>
    Math.max(MIN_DIF_ADJACENTE, Math.min(MAX_DIF_ADJACENTE, Math.round(v)));

  const vals: [number, number, number, number] = [
    clampDif(difNO),
    clampDif(difNE),
    clampDif(difSO),
    clampDif(difSE),
  ];
  const travados: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  let travado0 = false;

  for (let iter = 0; iter < 4; iter++) {
    const minV = Math.min(vals[0], vals[1], vals[2], vals[3]);
    const maxV = Math.max(vals[0], vals[1], vals[2], vals[3]);
    if (maxV - minV <= MAX_SPAN_RAMPA) break;

    let maxPos = -Infinity;
    for (let k = 0; k < 4; k++) {
      if (!travados[k] && vals[k] > 0 && vals[k] > maxPos) maxPos = vals[k];
    }
    if (maxPos > 0) {
      for (let k = 0; k < 4; k++) {
        if (!travados[k] && vals[k] === maxPos) {
          vals[k] = 0;
          travados[k] = true;
          travado0 = true;
        }
      }
      continue;
    }

    let minNeg = Infinity;
    for (let k = 0; k < 4; k++) {
      if (!travados[k] && vals[k] < 0 && vals[k] < minNeg) minNeg = vals[k];
    }
    if (minNeg < 0) {
      for (let k = 0; k < 4; k++) {
        if (!travados[k] && vals[k] === minNeg) {
          vals[k] = 0;
          travados[k] = true;
          travado0 = true;
        }
      }
      continue;
    }
    break;
  }

  return {
    NO: vals[0],
    NE: vals[1],
    SO: vals[2],
    SE: vals[3],
    travado0,
  };
}

/**
 * Calcula a diferença inteira em lajes `[-4, +4]` de um canto de tile usando o componente
 * conectado de vizinhos compatíveis (`|dA - dB| ≤ LIMITE_RAMPA`), conforme `lajesRule.ts`:
 *   - Vizinhos com Δ ≤ 4 compartilham a média inteira arredondada (sem frestas entre blocos).
 *   - Vizinhos com Δ ≥ 5 são ignorados (barranco vertical 90°).
 *   - Tiles de água permanecem planos e só servem como piso 0 para encostas de praia (dP ≤ 4).
 */
function calcularDifCantoTile(
  d: DadosRelevoSuperficie,
  gx: number,
  gz: number,
  dP: number,
  dx1: number,
  dz1: number,
  dx2: number,
  dz2: number,
  dxD: number,
  dzD: number,
): number {
  const x1 = gx + dx1;
  const z1 = gz + dz1;
  const x2 = gx + dx2;
  const z2 = gz + dz2;
  const xD = gx + dxD;
  const zD = gz + dzD;

  const w1 = temAguaRelevoEm(d, x1, z1);
  const w2 = temAguaRelevoEm(d, x2, z2);
  const wD = temAguaRelevoEm(d, xD, zD);

  const d1 = w1 ? 0 : degrauRelevoEm(d, x1, z1);
  const d2 = w2 ? 0 : degrauRelevoEm(d, x2, z2);
  const dD = wD ? 0 : degrauRelevoEm(d, xD, zD);

  // Só terras secas se conectam entre si na média do vértice; mar/água só puxa para baixo se Δ ≤ 4
  const okP1 = !w1 && Math.abs(dP - d1) <= LIMITE_RAMPA;
  const okP2 = !w2 && Math.abs(dP - d2) <= LIMITE_RAMPA;
  const ok1D = !w1 && !wD && Math.abs(d1 - dD) <= LIMITE_RAMPA;
  const ok2D = !w2 && !wD && Math.abs(d2 - dD) <= LIMITE_RAMPA;

  const inD = (okP1 && ok1D) || (okP2 && ok2D);
  const in1 = okP1 || (inD && ok1D);
  const in2 = okP2 || (inD && ok2D);

  let soma = dP;
  let peso = 1;
  if (in1) {
    soma += d1;
    peso += 1;
  }
  if (in2) {
    soma += d2;
    peso += 1;
  }
  if (inD) {
    soma += dD;
    peso += 1;
  }

  // Se encosta diretamente em água e está dentro de LIMITE_RAMPA (ex.: praia/margem baixa), inclina para a água
  const tocaAguaCompat =
    (w1 && dP <= LIMITE_RAMPA) ||
    (w2 && dP <= LIMITE_RAMPA) ||
    (wD && (w1 || w2) && dP <= LIMITE_RAMPA);

  let hCanto = Math.round(soma / peso);
  if (tocaAguaCompat) {
    const hAgua = Math.min(dP, 1);
    if (hAgua < hCanto) hCanto = 0;
  }

  return Math.max(MIN_DIF_ADJACENTE, Math.min(MAX_DIF_ADJACENTE, hCanto - dP));
}

/** Interpolação bilinear idêntica a `sampleBilinear` de `criador-de-blocos-e-assets`. */
export function avaliarBilinear(
  u: number,
  v: number,
  yNW: number,
  yNE: number,
  ySW: number,
  ySE: number,
): number {
  const top = yNW * (1 - u) + yNE * u;
  const bot = ySW * (1 - u) + ySE * u;
  return top * (1 - v) + bot * v;
}

/**
 * Preenche `out` com a geometria exata da face superior do tile `(gx, gz)` (zero GC),
 * aplicando integralmente `resolverCantosBloco` (span ≤ 4 lajes, zero inclinação > 45°).
 */
export function calcularGeometriaTopTile(
  d: DadosRelevoSuperficie,
  gx: number,
  gz: number,
  out: GeometriaTopTile,
  alturaDegrau = ALTURA_LAJE,
): GeometriaTopTile {
  const dP = degrauRelevoEm(d, gx, gz);
  const ehAgua = temAguaRelevoEm(d, gx, gz);
  const yBase = ySolidoRelevoEm(d, gx, gz, alturaDegrau);

  out.degrau = dP;
  out.temAgua = ehAgua;
  out.yBase = yBase;
  out.usarCentro = false;
  out.diagSWNE = false;

  if (ehAgua || dP <= 0) {
    out.yNW = yBase;
    out.ySW = yBase;
    out.ySE = yBase;
    out.yNE = yBase;
    out.midN = yBase;
    out.midW = yBase;
    out.midS = yBase;
    out.midE = yBase;
    out.yCentro = yBase;
    return out;
  }

  const difNO = calcularDifCantoTile(d, gx, gz, dP, -1, 0, 0, -1, -1, -1);
  const difNE = calcularDifCantoTile(d, gx, gz, dP, 1, 0, 0, -1, 1, -1);
  const difSO = calcularDifCantoTile(d, gx, gz, dP, -1, 0, 0, 1, -1, 1);
  const difSE = calcularDifCantoTile(d, gx, gz, dP, 1, 0, 0, 1, 1, 1);

  const res = resolverCantosBloco(difNO, difNE, difSO, difSE);

  const yNW = Math.max(0, (dP + res.NO) * ALTURA_LAJE);
  const yNE = Math.max(0, (dP + res.NE) * ALTURA_LAJE);
  const ySW = Math.max(0, (dP + res.SO) * ALTURA_LAJE);
  const ySE = Math.max(0, (dP + res.SE) * ALTURA_LAJE);

  out.yNW = yNW;
  out.yNE = yNE;
  out.ySW = ySW;
  out.ySE = ySE;
  out.midN = (yNW + yNE) * 0.5;
  out.midW = (yNW + ySW) * 0.5;
  out.midS = (ySW + ySE) * 0.5;
  out.midE = (yNE + ySE) * 0.5;
  out.yCentro = (yNW + yNE + ySW + ySE) * 0.25;

  return out;
}

/**
 * Avalia a altura exata da superfície do tile nas coordenadas locais `(u, v)` em `[0, 1] × [0, 1]`,
 * usando interpolação bilinear idêntica à malha renderizada.
 */
export function avaliarAlturaNaSuperficie(g: GeometriaTopTile, u: number, v: number): number {
  const uu = clamp(u, 0, 1);
  const vv = clamp(v, 0, 1);
  return avaliarBilinear(uu, vv, g.yNW, g.yNE, g.ySW, g.ySE);
}

const _auxGeo = criarGeometriaTopTileVazia();
const _auxDados: DadosRelevoSuperficie = {
  tamanho: 0,
  elevacao: new Float32Array(0),
  altitude: new Float32Array(0),
  tipoAgua: new Uint8Array(0),
  tile: new Uint16Array(0),
  nivelMar: 0.2,
  tamanhoPlanicies: 0.35,
};

/** Calcula a altura exata da superfície do tile `(gx, gz)` nas coordenadas locais `(u, v)`. */
export function avaliarAlturaSuperficieMapa(
  mapa: ResultadoGeracaoWorker,
  gx: number,
  gz: number,
  u = 0.5,
  v = 0.5,
): number {
  _auxDados.tamanho = mapa.tamanho;
  _auxDados.lajes = mapa.lajes;
  _auxDados.elevacao = mapa.elevacao;
  _auxDados.altitude = mapa.altitude;
  _auxDados.tipoAgua = mapa.tipoAgua;
  _auxDados.tile = mapa.tile;
  _auxDados.nivelMar = mapa.parametros.nivelMar;
  _auxDados.tamanhoPlanicies = mapa.parametros.tamanhoPlanicies;
  calcularGeometriaTopTile(_auxDados, gx, gz, _auxGeo);
  return avaliarAlturaNaSuperficie(_auxGeo, u, v);
}

/** Preenche `out` com a geometria superior do tile `(gx, gz)` a partir de `ResultadoGeracaoWorker`. */
export function obterGeometriaTopTileMapa(
  mapa: ResultadoGeracaoWorker,
  gx: number,
  gz: number,
  out: GeometriaTopTile,
): GeometriaTopTile {
  _auxDados.tamanho = mapa.tamanho;
  _auxDados.lajes = mapa.lajes;
  _auxDados.elevacao = mapa.elevacao;
  _auxDados.altitude = mapa.altitude;
  _auxDados.tipoAgua = mapa.tipoAgua;
  _auxDados.tile = mapa.tile;
  _auxDados.nivelMar = mapa.parametros.nivelMar;
  _auxDados.tamanhoPlanicies = mapa.parametros.tamanhoPlanicies;
  return calcularGeometriaTopTile(_auxDados, gx, gz, out);
}

/**
 * Interface de acesso direto a um chunk 16×16 com halo de 1 tile (18×18),
 * permitindo reutilizar exatamente as mesmas regras de rampa/barranco (LIMITE_RAMPA = 4)
 * sem qualquer alteração em resolverCantosBloco ou calcularDifCantoTile.
 */
export interface DadosRelevoChunkHalo {
  dimHalo1: number;
  haloLajes: Int16Array;
  haloElevacao: Float32Array;
  haloAltitude: Float32Array;
  haloTipoAgua: Uint8Array;
  haloTile: Uint16Array;
  nivelMar: number;
  tamanhoPlanicies: number;
}

const _haloDadosRef: DadosRelevoSuperficie = {
  tamanho: 18,
  elevacao: new Float32Array(0),
  altitude: new Float32Array(0),
  tipoAgua: new Uint8Array(0),
  tile: new Uint16Array(0),
  nivelMar: 0.2,
  tamanhoPlanicies: 0.35,
};

/**
 * Calcula a geometria superior do tile local `(lx, lz)` de um chunk 16×16 usando o
 * buffer com halo de 1 tile (18×18). O tile `(lx, lz)` corresponde a `(lx + 1, lz + 1)`
 * no buffer halo, garantindo bordas idênticas entre chunks vizinhos.
 */
export function calcularGeometriaTopTileHalo(
  halo: DadosRelevoChunkHalo,
  lx: number,
  lz: number,
  out: GeometriaTopTile,
  alturaDegrau = ALTURA_LAJE,
): GeometriaTopTile {
  _haloDadosRef.tamanho = halo.dimHalo1;
  _haloDadosRef.lajes = halo.haloLajes;
  _haloDadosRef.elevacao = halo.haloElevacao;
  _haloDadosRef.altitude = halo.haloAltitude;
  _haloDadosRef.tipoAgua = halo.haloTipoAgua;
  _haloDadosRef.tile = halo.haloTile;
  _haloDadosRef.nivelMar = halo.nivelMar;
  _haloDadosRef.tamanhoPlanicies = halo.tamanhoPlanicies;
  return calcularGeometriaTopTile(_haloDadosRef, lx + 1, lz + 1, out, alturaDegrau);
}

