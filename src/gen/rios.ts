/**
 * Hidrologia procedural: transformada de distância (2 passadas Chamfer),
 * traçado de rios rumo ao mar analisando os 3 tiles adjacentes (menor altitude;
 * empate segue para o mais próximo ao mar com 10% de chance de gerar lago 4×4),
 * cachoeiras, oásis desérticos e acumulação de fluxo (flow accumulation).
 *
 * Códigos de tipoAgua (Uint8Array):
 *   0 = terra seca
 *   1 = mar (profundo / médio / raso)
 *   2 = rio
 *   3 = lagoa
 *   4 = foz de rio
 *   5 = oásis (lagoa desértica)
 */

import { LIMITE_RAMPA, calcularDegrauAltitude } from '../tipos';
import { clamp, hash2D, mulberry32 } from './ruido';

export const AGUA_NENHUMA = 0;
export const AGUA_MAR = 1;
export const AGUA_RIO = 2;
export const AGUA_LAGOA = 3;
export const AGUA_FOZ = 4;
export const AGUA_OASIS = 5;

const INF = 1e6;
const DX4 = [1, -1, 0, 0];
const DY4 = [0, 0, 1, -1];
const DX8 = [1, -1, 0, 0, 1, -1, 1, -1];
const DY8 = [0, 0, 1, -1, 1, 1, -1, -1];

/** Chance de gerar um lago amplo quando todos os 3 tiles adjacentes têm a mesma altitude. */
const CHANCE_LAGO_EMPATE = 0.08;
/** Dimensão (em tiles) do lago gerado por empate de altitude (8×8 = 64 tiles). */
const TAMANHO_LAGO = 8;

/**
 * Transformada de distância euclidiana aproximada (Chamfer 3-4) em O(N).
 * Retorna a distância em tiles até o pixel mais próximo onde `ehAlvo(i)` é verdadeiro.
 */
export function transformadaDistancia(
  largura: number,
  altura: number,
  ehAlvo: (idx: number) => boolean,
): Float32Array {
  const n = largura * altura;
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    dist[i] = ehAlvo(i) ? 0 : INF;
  }

  // Passada 1: topo-esquerda -> base-direita
  for (let y = 0; y < altura; y++) {
    const row = y * largura;
    for (let x = 0; x < largura; x++) {
      const idx = row + x;
      let d = dist[idx];
      if (d === 0) continue;
      if (x > 0 && dist[idx - 1] + 1 < d) d = dist[idx - 1] + 1;
      if (y > 0) {
        const up = idx - largura;
        if (dist[up] + 1 < d) d = dist[up] + 1;
        if (x > 0 && dist[up - 1] + 1.414 < d) d = dist[up - 1] + 1.414;
        if (x + 1 < largura && dist[up + 1] + 1.414 < d) d = dist[up + 1] + 1.414;
      }
      dist[idx] = d;
    }
  }

  // Passada 2: base-direita -> topo-esquerda
  for (let y = altura - 1; y >= 0; y--) {
    const row = y * largura;
    for (let x = largura - 1; x >= 0; x--) {
      const idx = row + x;
      let d = dist[idx];
      if (d === 0) continue;
      if (x + 1 < largura && dist[idx + 1] + 1 < d) d = dist[idx + 1] + 1;
      if (y + 1 < altura) {
        const dn = idx + largura;
        if (dist[dn] + 1 < d) d = dist[dn] + 1;
        if (x + 1 < largura && dist[dn + 1] + 1.414 < d) d = dist[dn + 1] + 1.414;
        if (x > 0 && dist[dn - 1] + 1.414 < d) d = dist[dn - 1] + 1.414;
      }
      dist[idx] = d;
    }
  }

  return dist;
}

/** Min-heap compacto de pares (indice, prioridade) sem alocações por elemento. */
class MinHeap {
  private idxs: number[] = [];
  private prios: number[] = [];

  get size(): number {
    return this.idxs.length;
  }

  push(idx: number, prio: number): void {
    this.idxs.push(idx);
    this.prios.push(prio);
    let i = this.idxs.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.prios[p] <= this.prios[i]) break;
      this.trocar(i, p);
      i = p;
    }
  }

  pop(): [number, number] {
    const topIdx = this.idxs[0];
    const topPrio = this.prios[0];
    const lastIdx = this.idxs.pop()!;
    const lastPrio = this.prios.pop()!;
    if (this.idxs.length > 0) {
      this.idxs[0] = lastIdx;
      this.prios[0] = lastPrio;
      let i = 0;
      const len = this.idxs.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let m = i;
        if (l < len && this.prios[l] < this.prios[m]) m = l;
        if (r < len && this.prios[r] < this.prios[m]) m = r;
        if (m === i) break;
        this.trocar(i, m);
        i = m;
      }
    }
    return [topIdx, topPrio];
  }

  private trocar(a: number, b: number): void {
    const ti = this.idxs[a];
    this.idxs[a] = this.idxs[b];
    this.idxs[b] = ti;
    const tp = this.prios[a];
    this.prios[a] = this.prios[b];
    this.prios[b] = tp;
  }
}

export interface ResultadoHidrologia {
  tipoAgua: Uint8Array;
  fluxo: Float32Array;
  fluxoBruto: Float32Array;
  fluxoDirX: Float32Array;
  fluxoDirY: Float32Array;
  ehCachoeiraTopo: Uint8Array;
  ehCachoeiraBase: Uint8Array;
  ehCorredeira: Uint8Array;
  ehMargemRio: Uint8Array;
  ehMargemLagoa: Uint8Array;
  distRio: Float32Array;
  distAgua: Float32Array;
  distMargemLagoa: Float32Array;
}

/**
 * Executa a etapa completa de rios, lagoas, oásis, cachoeiras e acumulação de fluxo.
 * Escava levemente o leito dos rios diretamente em `altitude`.
 */
export function gerarRiosELagoas(
  tamanho: number,
  altitude: Float32Array,
  umidade: Float32Array,
  temperatura: Float32Array,
  bioma: Uint8Array,
  nivelMar: number,
  numRios: number,
  seedNum: number,
  indiceDeserto: number,
  indicePantano: number,
  tamanhoPlanicies = 0.35,
): ResultadoHidrologia {
  const n = tamanho * tamanho;
  const rng = mulberry32(seedNum ^ 0x51f15e3d);

  const tipoAgua = new Uint8Array(n);
  const fluxoBruto = new Float32Array(n);
  const fluxoDirX = new Float32Array(n);
  const fluxoDirY = new Float32Array(n);
  const ehCachoeiraTopo = new Uint8Array(n);
  const ehCachoeiraBase = new Uint8Array(n);
  const ehCorredeira = new Uint8Array(n);

  // Marca o mar inicial
  for (let i = 0; i < n; i++) {
    if (altitude[i] < nivelMar) {
      tipoAgua[i] = AGUA_MAR;
    }
  }

  // 1. Escolher nascentes em altitude alta + umidade alta, espaçadas entre si
  const altMinNascente = nivelMar + (1 - nivelMar) * 0.44;
  interface Candidato {
    x: number;
    y: number;
    score: number;
  }
  const candidatos: Candidato[] = [];
  const passo = Math.max(2, Math.floor(tamanho / 128));
  for (let y = 6; y < tamanho - 6; y += passo) {
    const row = y * tamanho;
    for (let x = 6; x < tamanho - 6; x += passo) {
      const idx = row + x;
      const a = altitude[idx];
      if (a < altMinNascente) continue;
      const u = umidade[idx];
      if (u < 0.24) continue;
      // Score favorece cumes úmidos com leve variação determinística
      const score = a * 1.15 + u * 0.95 + hash2D(x, y, seedNum ^ 991) * 0.14;
      candidatos.push({ x, y, score });
    }
  }
  candidatos.sort((a, b) => b.score - a.score);

  const nascentes: Array<{ x: number; y: number }> = [];
  const distMin = tamanho * 0.10;
  const distMinSq = distMin * distMin;

  for (const c of candidatos) {
    if (nascentes.length >= numRios) break;
    let longe = true;
    for (const s of nascentes) {
      const dx = c.x - s.x;
      const dy = c.y - s.y;
      if (dx * dx + dy * dy < distMinSq) {
        longe = false;
        break;
      }
    }
    if (longe) nascentes.push({ x: c.x, y: c.y });
  }

  // Fallback caso o nível do mar esteja muito alto e existam poucos picos
  if (nascentes.length < Math.min(3, numRios)) {
    const altFallback = nivelMar + (1 - nivelMar) * 0.24;
    for (let y = 8; y < tamanho - 8 && nascentes.length < Math.min(3, numRios); y += 6) {
      for (let x = 8; x < tamanho - 8 && nascentes.length < Math.min(3, numRios); x += 6) {
        if (altitude[y * tamanho + x] > altFallback && umidade[y * tamanho + x] > 0.35) {
          nascentes.push({ x, y });
        }
      }
    }
  }

  // Auxiliar: preenche uma depressão local com priority-flood simplificado até achar vertedouro
  const preencherLagoa = (
    inicioX: number,
    inicioY: number,
    visitadoRio: Uint8Array,
    maxTiles: number,
    ehOasis = false,
  ): { x: number; y: number; nivel: number } | null => {
    const heap = new MinHeap();
    const fechado = new Set<number>();
    const startIdx = inicioY * tamanho + inicioX;
    heap.push(startIdx, altitude[startIdx]);
    fechado.add(startIdx);

    const bacia: number[] = [];
    let nivelAgua = altitude[startIdx];
    let vertedouro: { x: number; y: number; nivel: number } | null = null;

    while (heap.size > 0 && bacia.length < maxTiles) {
      const [idx, h] = heap.pop();
      const x = idx % tamanho;
      const y = (idx / tamanho) | 0;

      // Achou mar, foz ou ponto mais baixo fora da depressão -> transbordamento!
      if (bacia.length > 4 && (tipoAgua[idx] === AGUA_MAR || (h < nivelAgua - 0.004 && !visitadoRio[idx]))) {
        vertedouro = { x, y, nivel: nivelAgua };
        break;
      }

      if (h > nivelAgua) nivelAgua = h;
      bacia.push(idx);

      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d];
        const ny = y + DY4[d];
        if (nx < 1 || ny < 1 || nx >= tamanho - 1 || ny >= tamanho - 1) continue;
        const nIdx = ny * tamanho + nx;
        if (fechado.has(nIdx)) continue;
        fechado.add(nIdx);
        heap.push(nIdx, altitude[nIdx]);
      }
    }

    // Nivelar e marcar lagoa (no mínimo 6 tiles para ficar legível)
    const codigo = ehOasis ? AGUA_OASIS : AGUA_LAGOA;
    const nivelFinal = Math.max(nivelMar + 0.008, nivelAgua);
    for (const idx of bacia) {
      if (tipoAgua[idx] !== AGUA_MAR) {
        tipoAgua[idx] = codigo;
        altitude[idx] = Math.min(altitude[idx], nivelFinal);
        fluxoBruto[idx] = Math.max(fluxoBruto[idx], 3.5);
        visitadoRio[idx] = 1;
      }
    }

    return vertedouro;
  };

  // 2. Traçar cada rio sempre em direção ao mar:
  //    - Analisa os 3 tiles adjacentes (cardinais) voltados para o mar
  //    - Escolhe o de menor altitude (degrau)
  //    - Se todos os 3 forem iguais, escolhe o mais próximo ao mar e, com 10%
  //      de chance determinística, gera um lago preenchendo uma área 4×4
  //    - Continua a partir do lago até alcançar o mar ou outro rio que já vai ao mar
  const distMar = transformadaDistancia(tamanho, tamanho, (i) => tipoAgua[i] === AGUA_MAR);
  const altOriginal = new Float32Array(altitude);
  const maxPassos = tamanho * 4;

  interface VizinhoRio {
    nx: number;
    ny: number;
    nIdx: number;
    dMar: number;
    deg: number;
    alt: number;
  }

  interface RegistroLago {
    caminhoIdx: number;
    tiles: number[];
    alt: number;
  }

  interface RioTracado {
    caminho: number[];
    lagoas: RegistroLago[];
  }

  const riosTracados: RioTracado[] = [];
  const visitadoGlobal = new Uint8Array(n);
  const lagoaParaMar = new Uint8Array(n);

  // Busca por BFS a borda externa não visitada mais próxima ao mar caso o rio fique cercado
  const acharSaidaMaisProximaMar = (
    origens: number[],
    visitado: Uint8Array,
  ): { nx: number; ny: number; nIdx: number; ox: number; oy: number } | null => {
    const fila = [...origens];
    const visto = new Uint8Array(n);
    for (const o of origens) visto[o] = 1;
    let melhor: { nx: number; ny: number; nIdx: number; ox: number; oy: number; dMar: number; alt: number } | null =
      null;
    let cabeca = 0;

    while (cabeca < fila.length) {
      const cur = fila[cabeca++];
      const x = cur % tamanho;
      const y = (cur / tamanho) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d];
        const ny = y + DY4[d];
        if (nx < 0 || ny < 0 || nx >= tamanho || ny >= tamanho) continue;
        const nIdx = ny * tamanho + nx;
        if (visto[nIdx]) continue;
        visto[nIdx] = 1;

        if (!visitado[nIdx]) {
          const dMar = tipoAgua[nIdx] === AGUA_MAR ? -1 : distMar[nIdx];
          const alt = altOriginal[nIdx];
          if (
            !melhor ||
            dMar < melhor.dMar - 1e-4 ||
            (Math.abs(dMar - melhor.dMar) <= 1e-4 && alt < melhor.alt)
          ) {
            melhor = { nx, ny, nIdx, ox: x, oy: y, dMar, alt };
          }
        } else {
          fila.push(nIdx);
        }
      }
    }

    return melhor ? { nx: melhor.nx, ny: melhor.ny, nIdx: melhor.nIdx, ox: melhor.ox, oy: melhor.oy } : null;
  };

  for (let r = 0; r < nascentes.length; r++) {
    let cx = nascentes[r].x;
    let cy = nascentes[r].y;
    const inicioIdx = cy * tamanho + cx;
    if (distMar[inicioIdx] >= INF) continue;

    const caminho: number[] = [];
    const lagoasDesteRio: RegistroLago[] = [];
    const visitado = new Uint8Array(n);
    let tetoAltRio = altitude[inicioIdx];

    for (let p = 0; p < maxPassos; p++) {
      const idx = cy * tamanho + cx;
      if (tipoAgua[idx] === AGUA_MAR) {
        if (caminho.length > 0) {
          tipoAgua[caminho[caminho.length - 1]] = AGUA_FOZ;
        }
        break;
      }

      // Confluência: alcançou um rio ou lago já conectado ao mar
      if (visitadoGlobal[idx] || lagoaParaMar[idx]) {
        caminho.push(idx);
        break;
      }

      visitado[idx] = 1;
      caminho.push(idx);
      tetoAltRio = Math.min(tetoAltRio, altitude[idx]);

      // Coleta os 4 vizinhos cardinais e ordena do mais próximo ao mais distante do mar
      const viz4: VizinhoRio[] = [];
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX4[d];
        const ny = cy + DY4[d];
        if (nx < 0 || ny < 0 || nx >= tamanho || ny >= tamanho) continue;
        const nIdx = ny * tamanho + nx;
        const ehMar = tipoAgua[nIdx] === AGUA_MAR;
        viz4.push({
          nx,
          ny,
          nIdx,
          dMar: ehMar ? -1 : distMar[nIdx],
          deg: ehMar ? -1 : calcularDegrauAltitude(altOriginal[nIdx], nivelMar, tamanhoPlanicies),
          alt: ehMar ? -1 : altOriginal[nIdx],
        });
      }

      viz4.sort((a, b) => {
        if (Math.abs(a.dMar - b.dMar) > 1e-4) return a.dMar - b.dMar;
        if (Math.abs(a.alt - b.alt) > 1e-5) return a.alt - b.alt;
        return hash2D(a.nx, a.ny, seedNum ^ (r * 7919)) - hash2D(b.nx, b.ny, seedNum ^ (r * 7919));
      });

      // Os 3 tiles adjacentes voltados para o mar (descarta apenas o que mais se afasta)
      const tresVizinhos = viz4.slice(0, 3);
      let cands = tresVizinhos.filter((v) => !visitado[v.nIdx]);
      let usouTresVizinhos = true;

      if (cands.length === 0) {
        // Fallback: se todos os 3 já foram visitados, tenta o 4º cardinal ou sai pela borda da área visitada
        usouTresVizinhos = false;
        const quarto = viz4.slice(3).filter((v) => !visitado[v.nIdx]);
        if (quarto.length > 0) {
          cands = quarto;
        } else {
          const saida = acharSaidaMaisProximaMar([idx], visitado);
          if (!saida) break;
          fluxoDirX[saida.oy * tamanho + saida.ox] = saida.nx - saida.ox;
          fluxoDirY[saida.oy * tamanho + saida.ox] = saida.ny - saida.oy;
          cx = saida.nx;
          cy = saida.ny;
          continue;
        }
      }

      // Verifica se já toca o mar diretamente
      const marDireto = cands.find((v) => tipoAgua[v.nIdx] === AGUA_MAR);
      let escolhido: VizinhoRio;
      let todosIguais = false;

      if (marDireto) {
        escolhido = marDireto;
      } else {
        // Regra: verifica se todos os 3 tiles adjacentes têm a mesma altitude (degrau)
        let minDegTres = Infinity;
        let maxDegTres = -Infinity;
        for (const v of tresVizinhos) {
          if (v.deg < minDegTres) minDegTres = v.deg;
          if (v.deg > maxDegTres) maxDegTres = v.deg;
        }
        todosIguais = usouTresVizinhos && tresVizinhos.length === 3 && minDegTres === maxDegTres;

        if (todosIguais) {
          // Todos iguais: segue para o mais próximo ao mar (cands já está ordenado por dMar)
          escolhido = cands[0];
        } else {
          // Escolhe o de menor altitude; em empate parcial, prefere o mais próximo ao mar
          let melhor = cands[0];
          for (let k = 1; k < cands.length; k++) {
            const v = cands[k];
            if (v.deg < melhor.deg) {
              melhor = v;
            }
          }
          escolhido = melhor;
        }
      }

      const stepX = escolhido.nx - cx;
      const stepY = escolhido.ny - cy;
      fluxoDirX[idx] = stepX;
      fluxoDirY[idx] = stepY;

      // Se todos os 3 tiles adjacentes tinham a mesma altitude e o rio seguiu rumo ao mar,
      // há 10% de chance determinística de gerar um lago preenchendo uma área 4×4
      const podeGerarLago =
        todosIguais &&
        escolhido.dMar > 1.5 &&
        p >= 2 &&
        tipoAgua[escolhido.nIdx] === AGUA_NENHUMA &&
        !visitadoGlobal[escolhido.nIdx] &&
        !lagoaParaMar[escolhido.nIdx];

      if (podeGerarLago && rng() < CHANCE_LAGO_EMPATE) {
        const startX = clamp(
          stepX < 0 ? escolhido.nx - 2 : escolhido.nx - 1,
          1,
          tamanho - TAMANHO_LAGO - 1,
        );
        const startY = clamp(
          stepY < 0 ? escolhido.ny - 2 : escolhido.ny - 1,
          1,
          tamanho - TAMANHO_LAGO - 1,
        );

        let nivelLago = Math.max(nivelMar + 0.008, Math.min(tetoAltRio, altitude[escolhido.nIdx]));
        const tilesLago: number[] = [];
        let tocouMar = false;
        let tocouRede = false;

        // Mantém o lago nivelado abaixo/igual a qualquer trecho já existente tocado
        for (let dy = 0; dy < TAMANHO_LAGO; dy++) {
          for (let dx = 0; dx < TAMANHO_LAGO; dx++) {
            const lIdx = (startY + dy) * tamanho + (startX + dx);
            if (tipoAgua[lIdx] === AGUA_MAR) {
              tocouMar = true;
            } else if (visitadoGlobal[lIdx] || lagoaParaMar[lIdx]) {
              tocouRede = true;
              nivelLago = Math.min(nivelLago, Math.max(nivelMar + 0.008, altitude[lIdx]));
            }
          }
        }

        let idxFozLago = -1;
        for (let dy = 0; dy < TAMANHO_LAGO; dy++) {
          for (let dx = 0; dx < TAMANHO_LAGO; dx++) {
            const lx = startX + dx;
            const ly = startY + dy;
            const lIdx = ly * tamanho + lx;
            if (tipoAgua[lIdx] === AGUA_MAR) continue;
            tipoAgua[lIdx] = AGUA_LAGOA;
            altitude[lIdx] = nivelLago;
            fluxoBruto[lIdx] = Math.max(fluxoBruto[lIdx], 4.0);
            visitado[lIdx] = 1;
            tilesLago.push(lIdx);

            // Verifica se a borda do lago já encosta no mar
            if (idxFozLago === -1) {
              for (let d = 0; d < 4; d++) {
                const bx = lx + DX4[d];
                const by = ly + DY4[d];
                if (bx >= 0 && by >= 0 && bx < tamanho && by < tamanho) {
                  if (tipoAgua[by * tamanho + bx] === AGUA_MAR) {
                    tocouMar = true;
                    idxFozLago = lIdx;
                    break;
                  }
                }
              }
            }
          }
        }

        if (idxFozLago !== -1) {
          tipoAgua[idxFozLago] = AGUA_FOZ;
        }

        tetoAltRio = nivelLago;
        if (tilesLago.length > 0) {
          lagoasDesteRio.push({ caminhoIdx: caminho.length - 1, tiles: tilesLago, alt: nivelLago });
        }

        if (tocouMar || tocouRede) break;

        // Sai do lago pela borda externa mais próxima ao mar para continuar o curso do rio
        const saida = acharSaidaMaisProximaMar(tilesLago, visitado);
        if (!saida) break;
        fluxoDirX[saida.oy * tamanho + saida.ox] = saida.nx - saida.ox;
        fluxoDirY[saida.oy * tamanho + saida.ox] = saida.ny - saida.oy;
        cx = saida.nx;
        cy = saida.ny;
        continue;
      }

      // Marca corredeiras (Δ 2..4 lajes) e cachoeiras (Δ ≥ 5 lajes = barranco)
      const degAtual = calcularDegrauAltitude(altOriginal[idx], nivelMar, tamanhoPlanicies);
      if (tipoAgua[escolhido.nIdx] !== AGUA_MAR) {
        const quedaLajes = degAtual - escolhido.deg;
        if (quedaLajes >= LIMITE_RAMPA + 1) {
          ehCachoeiraTopo[idx] = 1;
          ehCachoeiraBase[escolhido.nIdx] = 1;
        } else if (quedaLajes >= 2) {
          ehCorredeira[idx] = 1;
        }
      }

      cx = escolhido.nx;
      cy = escolhido.ny;
    }

    if (caminho.length >= 2) {
      riosTracados.push({ caminho, lagoas: lagoasDesteRio });
      for (const cIdx of caminho) {
        if (tipoAgua[cIdx] !== AGUA_MAR) visitadoGlobal[cIdx] = 1;
      }
      for (const lago of lagoasDesteRio) {
        for (const lIdx of lago.tiles) {
          lagoaParaMar[lIdx] = 1;
        }
      }
    }
  }

  // 3. Acumular descarga, escavar leito monotonicamente até o mar e alargar trechos caudalosos
  for (const rio of riosTracados) {
    const { caminho, lagoas } = rio;
    const len = caminho.length;
    let tetoAlt = altitude[caminho[0]];
    let ptrLago = 0;

    for (let i = 0; i < len; i++) {
      const idx = caminho[i];
      const progresso = i / Math.max(1, len - 1);
      const vazao = 1.0 + progresso * 7.5;
      fluxoBruto[idx] += vazao;

      if (tipoAgua[idx] === AGUA_NENHUMA) {
        tipoAgua[idx] = AGUA_RIO;
      }

      if (tipoAgua[idx] === AGUA_RIO || tipoAgua[idx] === AGUA_FOZ) {
        const escavacao = clamp(0.012 + fluxoBruto[idx] * 0.0022, 0.010, 0.036);
        const alvo = Math.max(nivelMar + 0.004, altitude[idx] - escavacao);
        // Garante leito monotonicamente decrescente/plano (nunca sobe colinas)
        const altFinal = Math.min(tetoAlt, alvo);
        altitude[idx] = altFinal;
        tetoAlt = altFinal;
      } else if (tipoAgua[idx] === AGUA_LAGOA) {
        tetoAlt = Math.min(tetoAlt, altitude[idx]);
      }

      // Alinha eventuais lagos 4×4 gerados neste trecho ao teto de altitude do rio
      while (ptrLago < lagoas.length && lagoas[ptrLago].caminhoIdx <= i) {
        const lago = lagoas[ptrLago++];
        const nivelFinal = Math.max(nivelMar + 0.006, Math.min(lago.alt, tetoAlt));
        for (const lIdx of lago.tiles) {
          if (tipoAgua[lIdx] !== AGUA_MAR) {
            altitude[lIdx] = nivelFinal;
          }
        }
        tetoAlt = nivelFinal;
      }
    }

    // Alargamento real do leito: rios com largura média entre 4 e 10 tiles (1 tile é apenas uma vala)
    for (let i = 0; i < len; i++) {
      const idx = caminho[i];
      if (tipoAgua[idx] !== AGUA_RIO && tipoAgua[idx] !== AGUA_FOZ) continue;
      if (ehCachoeiraTopo[idx]) continue;
      const progresso = i / Math.max(1, len - 1);
      const vazao = 1.0 + progresso * 7.5;
      const larguraAlvo = 4.0 + Math.pow(progresso, 0.65) * 6.0; // 4 tiles na nascente até ~10 tiles perto da foz
      const raioF = clamp(larguraAlvo * 0.5, 1.9, 4.9);
      const raio = Math.ceil(raioF);
      const raioSq = raioF * raioF;
      const x = idx % tamanho;
      const y = (idx / tamanho) | 0;
      const altLeito = altitude[idx];
      const fdx = fluxoDirX[idx];
      const fdy = fluxoDirY[idx];

      for (let dy = -raio; dy <= raio; dy++) {
        const ny = y + dy;
        if (ny < 1 || ny >= tamanho - 1) continue;
        const row = ny * tamanho;
        for (let dx = -raio; dx <= raio; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (dx * dx + dy * dy > raioSq) continue;
          const nx = x + dx;
          if (nx < 1 || nx >= tamanho - 1) continue;
          const nIdx = row + nx;
          if (tipoAgua[nIdx] === AGUA_NENHUMA && altitude[nIdx] < altLeito + 0.085) {
            tipoAgua[nIdx] = AGUA_RIO;
            altitude[nIdx] = Math.min(altitude[nIdx], altLeito);
            fluxoBruto[nIdx] = Math.max(fluxoBruto[nIdx], vazao * 0.80);
            fluxoDirX[nIdx] = fdx;
            fluxoDirY[nIdx] = fdy;
          }
        }
      }
    }
  }

  // Marca foz em todo trecho de rio que encosta diretamente no mar
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] === AGUA_RIO) {
      const x = i % tamanho;
      const y = (i / tamanho) | 0;
      if (x > 0 && y > 0 && x < tamanho - 1 && y < tamanho - 1) {
        for (let d = 0; d < 4; d++) {
          if (tipoAgua[i + DX4[d] + DY4[d] * tamanho] === AGUA_MAR) {
            tipoAgua[i] = AGUA_FOZ;
            break;
          }
        }
      }
    }
  }

  // 4. Oásis naturais em depressões de deserto (lagos de rio já foram gerados pela regra 4×4)
  const dummyVis = new Uint8Array(n);

  // Oásis naturais em depressões de deserto
  let oasisCriados = 0;
  for (let tentativa = 0; tentativa < 280 && oasisCriados < 2; tentativa++) {
    const x = 12 + Math.floor(rng() * (tamanho - 24));
    const y = 12 + Math.floor(rng() * (tamanho - 24));
    const idx = y * tamanho + x;
    if (tipoAgua[idx] !== AGUA_NENHUMA) continue;
    if (bioma[idx] === indiceDeserto && altitude[idx] > nivelMar + 0.05 && altitude[idx] < nivelMar + 0.24) {
      const tam = 10 + Math.floor(rng() * 14);
      preencherLagoa(x, y, dummyVis, tam, true);
      oasisCriados++;
    }
  }

  // 5. Flow accumulation D8 global (bucket sort O(N) para alta velocidade em mapas expandidos)
  const BUCKETS = 4096;
  const contagem = new Int32Array(BUCKETS);
  for (let i = 0; i < n; i++) {
    const b = clamp(Math.floor((1 - altitude[i]) * (BUCKETS - 1)), 0, BUCKETS - 1);
    contagem[b]++;
  }
  const inicioBucket = new Int32Array(BUCKETS);
  let somaB = 0;
  for (let b = 0; b < BUCKETS; b++) {
    inicioBucket[b] = somaB;
    somaB += contagem[b];
  }
  const ordem = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const b = clamp(Math.floor((1 - altitude[i]) * (BUCKETS - 1)), 0, BUCKETS - 1);
    ordem[inicioBucket[b]++] = i;
  }

  const acum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    acum[i] = tipoAgua[i] === AGUA_MAR ? 0 : 0.4 + umidade[i] * 0.8 + fluxoBruto[i] * 1.4;
  }

  for (let k = 0; k < n; k++) {
    const idx = ordem[k];
    if (tipoAgua[idx] === AGUA_MAR) continue;
    const x = idx % tamanho;
    const y = (idx / tamanho) | 0;
    if (x === 0 || y === 0 || x === tamanho - 1 || y === tamanho - 1) continue;
    const h0 = altitude[idx];
    let alvo = -1;
    let menor = h0;
    for (let d = 0; d < 8; d++) {
      const nIdx = (y + DY8[d]) * tamanho + (x + DX8[d]);
      if (altitude[nIdx] < menor) {
        menor = altitude[nIdx];
        alvo = nIdx;
      }
    }
    if (alvo !== -1) {
      acum[alvo] += acum[idx];
    }
  }

  // Normalização logarítmica para o mapa de fluxo [0, 1]
  const fluxo = new Float32Array(n);
  let maxLog = 0.001;
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] !== AGUA_MAR) {
      const v = Math.log1p(acum[i]);
      if (v > maxLog) maxLog = v;
    }
  }
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] === AGUA_MAR) {
      fluxo[i] = 0;
    } else if (tipoAgua[i] === AGUA_RIO || tipoAgua[i] === AGUA_FOZ) {
      fluxo[i] = clamp(0.58 + clamp(fluxoBruto[i] / 12, 0, 0.42), 0, 1);
    } else if (tipoAgua[i] === AGUA_LAGOA || tipoAgua[i] === AGUA_OASIS) {
      fluxo[i] = 0.72;
    } else {
      fluxo[i] = clamp((Math.log1p(acum[i]) / maxLog) * 0.56, 0, 1);
    }
  }

  // 6. Distâncias a rios, água total e margem de lagoas
  const distRio = transformadaDistancia(
    tamanho,
    tamanho,
    (i) => tipoAgua[i] === AGUA_RIO || tipoAgua[i] === AGUA_FOZ,
  );
  const distAgua = transformadaDistancia(tamanho, tamanho, (i) => tipoAgua[i] !== AGUA_NENHUMA);
  const distMargemLagoa = transformadaDistancia(
    tamanho,
    tamanho,
    (i) => tipoAgua[i] !== AGUA_LAGOA && tipoAgua[i] !== AGUA_OASIS,
  );

  // Margens imediatas de rio e lagoa (úteis para tiles de margem)
  const ehMargemRio = new Uint8Array(n);
  const ehMargemLagoa = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] !== AGUA_NENHUMA) continue;
    if (temperatura[i] < 0.12) continue;
    const x = i % tamanho;
    const y = (i / tamanho) | 0;
    if (x === 0 || y === 0 || x === tamanho - 1 || y === tamanho - 1) continue;
    for (let d = 0; d < 4; d++) {
      const viz = tipoAgua[i + DX4[d] + DY4[d] * tamanho];
      if (viz === AGUA_RIO) ehMargemRio[i] = 1;
      if (viz === AGUA_LAGOA || viz === AGUA_OASIS) ehMargemLagoa[i] = 1;
    }
  }

  // Reforço de umidade ao redor de oásis para que as palmeiras e vegetação brotem causalmente
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] === AGUA_OASIS) {
      const ox = i % tamanho;
      const oy = (i / tamanho) | 0;
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.hypot(dx, dy);
          if (d > 4.2) continue;
          const nx = ox + dx;
          const ny = oy + dy;
          if (nx < 0 || ny < 0 || nx >= tamanho || ny >= tamanho) continue;
          const nIdx = ny * tamanho + nx;
          umidade[nIdx] = clamp(Math.max(umidade[nIdx], 0.68 - d * 0.1), 0, 1);
        }
      }
    }
  }

  return {
    tipoAgua,
    fluxo,
    fluxoBruto,
    fluxoDirX,
    fluxoDirY,
    ehCachoeiraTopo,
    ehCachoeiraBase,
    ehCorredeira,
    ehMargemRio,
    ehMargemLagoa,
    distRio,
    distAgua,
    distMargemLagoa,
  };
}
