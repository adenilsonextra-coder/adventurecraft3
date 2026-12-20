/**
 * Pós-processamento determinístico do mapa de tiles (seção 3.12):
 * 1. Garante que mar profundo nunca encosta em terra (sempre mar -> água rasa -> praia).
 * 2. Garante que praia só existe junto à água.
 * 3. Garante que todo rio termine no mar ou em uma lagoa.
 * 4. Executa 2 iterações de autômato celular para eliminar tiles isolados de 1 tile,
 *    preservando feições hidrográficas e marcos especiais.
 * 5. Aplica suavização com tiles de transição nas bordas entre biomas diferentes.
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import { LISTA_TILES, ehTileNeveOuGelo, indiceTile } from '../dados/tiles';
import { TEMP_MAX_NEVE } from '../tipos';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_MAR, AGUA_NENHUMA, AGUA_OASIS, AGUA_RIO, transformadaDistancia } from './rios';
import type { RuidoSimplex2D } from './ruido';

const DX4 = [1, -1, 0, 0];
const DY4 = [0, 0, 1, -1];
const DX8 = [1, -1, 0, 0, 1, -1, 1, -1];
const DY8 = [0, 0, 1, -1, 1, 1, -1, -1];

interface CachePosProcessamento {
  idxMarProfundo: number;
  idxMar: number;
  idxMarRaso: number;
  idxLagoaRasa: number;
  idxAreiaCompactada: number;
  idxGramaBaixa: number;
  praias: Uint8Array;
  preservados: Uint8Array;
  ehTileRestritoFrio: Uint8Array;
  transicoesPorBioma: number[][];
}

let cachePos: CachePosProcessamento | null = null;

function obterCachePosProcessamento(): CachePosProcessamento {
  if (cachePos) return cachePos;
  const nTiles = LISTA_TILES.length;
  const idxMarProfundo = indiceTile('mar_profundo');
  const idxMar = indiceTile('mar');
  const idxMarRaso = indiceTile('mar_raso_costeiro');
  const idxPraiaClara = indiceTile('praia_areia_clara');
  const idxPraiaMolhada = indiceTile('praia_areia_molhada');
  const idxPraiaPedregosa = indiceTile('praia_pedregosa');
  const idxPraiaConchas = indiceTile('praia_conchas');
  const idxLagoaRasa = indiceTile('agua_rasa_lagoa');
  const idxAreiaCompactada = indiceTile('areia_compactada');
  const idxGramaBaixa = indiceTile('grama_baixa');

  const praias = new Uint8Array(nTiles);
  praias[idxPraiaClara] = 1;
  praias[idxPraiaMolhada] = 1;
  praias[idxPraiaPedregosa] = 1;
  praias[idxPraiaConchas] = 1;

  const preservados = new Uint8Array(nTiles);
  const listaPreservados = [
    idxMarProfundo,
    idxMar,
    idxMarRaso,
    indiceTile('recife_raso'),
    indiceTile('banco_de_areia_submerso'),
    indiceTile('poca_de_mare'),
    idxPraiaClara,
    idxPraiaMolhada,
    idxPraiaPedregosa,
    idxPraiaConchas,
    indiceTile('foz_de_rio'),
    idxLagoaRasa,
    indiceTile('agua_profunda_lagoa'),
    indiceTile('agua_rasa_rio_corrente'),
    indiceTile('agua_profunda_rio'),
    indiceTile('rio_corredeira'),
    indiceTile('rio_congelado'),
    indiceTile('cachoeira_topo'),
    indiceTile('cachoeira_base'),
    indiceTile('oasis_agua_rasa'),
    indiceTile('palmeira_de_oasis'),
    indiceTile('ruina_coberta_de_vegetacao'),
    indiceTile('caverna_entrada'),
    indiceTile('cristal_roxo'),
    indiceTile('baoba_isolado'),
    indiceTile('cacto_isolado'),
    indiceTile('arvore_solitaria'),
    indiceTile('formigueiro_gigante'),
    indiceTile('toca_de_urso'),
    indiceTile('toca_de_animal'),
    indiceTile('ninho_de_aves'),
    indiceTile('clareira_com_cogumelos'),
    indiceTile('cogumelos_gigantes'),
    indiceTile('tronco_caido'),
    indiceTile('tronco_coberto_de_musgo'),
    indiceTile('tronco_podre'),
    indiceTile('tronco_de_deriva'),
    indiceTile('lagoa_com_vitorias_regias'),
    indiceTile('lagoa_com_juncos'),
    indiceTile('vitorias_regias_pantano'),
    indiceTile('agua_rasa_estagnada'),
    indiceTile('agua_rasa_com_algas'),
    indiceTile('agua_escura_profunda'),
    indiceTile('margem_de_rio_lama'),
    indiceTile('margem_de_rio_grama'),
    indiceTile('margem_lagoa_lama'),
    indiceTile('trilha_de_terra'),
    indiceTile('trilha_de_animais'),
    indiceTile('trilha_de_praia'),
    indiceTile('osso_no_chao'),
    indiceTile('veio_de_minerio'),
  ];
  for (let i = 0; i < listaPreservados.length; i++) {
    preservados[listaPreservados[i]] = 1;
  }

  const ehTileRestritoFrio = new Uint8Array(nTiles);
  for (const t of LISTA_TILES) {
    if (ehTileNeveOuGelo(t)) ehTileRestritoFrio[t.indice] = 1;
  }
  for (const b of LISTA_BIOMAS) {
    for (const reg of b.tiles) {
      if (reg.temp && reg.temp[1] <= TEMP_MAX_NEVE) {
        ehTileRestritoFrio[indiceTile(reg.id)] = 1;
      }
    }
  }

  const transicoesPorBioma: number[][] = LISTA_BIOMAS.map((b) => {
    const lista = b.tiles
      .filter((reg) => reg.transicao && (b.id === 'deserto' || reg.id !== 'terra_arida'))
      .map((reg) => indiceTile(reg.id));
    return lista.length > 0 ? lista : [indiceTile(b.tiles[b.tiles.length - 1].id)];
  });

  cachePos = {
    idxMarProfundo,
    idxMar,
    idxMarRaso,
    idxLagoaRasa,
    idxAreiaCompactada,
    idxGramaBaixa,
    praias,
    preservados,
    ehTileRestritoFrio,
    transicoesPorBioma,
  };
  return cachePos;
}

export function posProcessarMapa(
  tamanho: number,
  tile: Uint16Array,
  bioma: Uint8Array,
  tipoAgua: Uint8Array,
  altitude: Float32Array,
  temperatura: Float32Array,
  nivelMar: number,
  ruidoDetalhe: RuidoSimplex2D,
): void {
  const n = tamanho * tamanho;

  const idxMarProfundo = indiceTile('mar_profundo');
  const idxMar = indiceTile('mar');
  const idxMarRaso = indiceTile('mar_raso_costeiro');
  const idxRecife = indiceTile('recife_raso');
  const idxBancoAreia = indiceTile('banco_de_areia_submerso');
  const idxPocaMare = indiceTile('poca_de_mare');
  const idxPraiaClara = indiceTile('praia_areia_clara');
  const idxPraiaMolhada = indiceTile('praia_areia_molhada');
  const idxPraiaPedregosa = indiceTile('praia_pedregosa');
  const idxPraiaConchas = indiceTile('praia_conchas');
  const idxLagoaRasa = indiceTile('agua_rasa_lagoa');
  const idxFoz = indiceTile('foz_de_rio');
  const idxAreiaCompactada = indiceTile('areia_compactada');
  const idxGramaBaixa = indiceTile('grama_baixa');

  const praias = new Set([idxPraiaClara, idxPraiaMolhada, idxPraiaPedregosa, idxPraiaConchas]);

  // Tiles especiais intencionais que não devem ser apagados pelo autômato celular
  const preservados = new Set<number>([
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
    idxFoz,
    idxLagoaRasa,
    indiceTile('agua_profunda_lagoa'),
    indiceTile('agua_rasa_rio_corrente'),
    indiceTile('agua_profunda_rio'),
    indiceTile('rio_corredeira'),
    indiceTile('rio_congelado'),
    indiceTile('cachoeira_topo'),
    indiceTile('cachoeira_base'),
    indiceTile('oasis_agua_rasa'),
    indiceTile('palmeira_de_oasis'),
    indiceTile('ruina_coberta_de_vegetacao'),
    indiceTile('caverna_entrada'),
    indiceTile('cristal_roxo'),
    indiceTile('baoba_isolado'),
    indiceTile('cacto_isolado'),
    indiceTile('arvore_solitaria'),
    indiceTile('formigueiro_gigante'),
    indiceTile('toca_de_urso'),
    indiceTile('toca_de_animal'),
    indiceTile('ninho_de_aves'),
    indiceTile('clareira_com_cogumelos'),
    indiceTile('cogumelos_gigantes'),
    indiceTile('tronco_caido'),
    indiceTile('tronco_coberto_de_musgo'),
    indiceTile('tronco_podre'),
    indiceTile('tronco_de_deriva'),
    indiceTile('lagoa_com_vitorias_regias'),
    indiceTile('lagoa_com_juncos'),
    indiceTile('vitorias_regias_pantano'),
    indiceTile('agua_rasa_estagnada'),
    indiceTile('agua_rasa_com_algas'),
    indiceTile('agua_escura_profunda'),
    indiceTile('margem_de_rio_lama'),
    indiceTile('margem_de_rio_grama'),
    indiceTile('margem_lagoa_lama'),
    indiceTile('trilha_de_terra'),
    indiceTile('trilha_de_animais'),
    indiceTile('trilha_de_praia'),
    indiceTile('osso_no_chao'),
    indiceTile('veio_de_minerio'),
  ]);

  // 1. Mar profundo nunca encosta em terra: sempre mar_profundo -> mar -> mar_raso -> praia
  const distTerra = transformadaDistancia(tamanho, tamanho, (i) => tipoAgua[i] !== AGUA_MAR);
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] !== AGUA_MAR) continue;
    const d = distTerra[i];
    if (d <= 2.2) {
      if (tile[i] === idxMarProfundo || tile[i] === idxMar) {
        tile[i] = idxMarRaso;
      }
      // Rebaixa levemente se por acaso estiver alto
      if (altitude[i] >= nivelMar) altitude[i] = nivelMar - 0.01;
    } else if (d <= 4.6) {
      if (tile[i] === idxMarProfundo) {
        tile[i] = idxMar;
      }
    }
  }

  // 2. Garantir que praia só exista junto à água (até 3 tiles do mar ou lagoa)
  const distMar = transformadaDistancia(
    tamanho,
    tamanho,
    (i) => tipoAgua[i] === AGUA_MAR || tipoAgua[i] === AGUA_FOZ,
  );
  for (let i = 0; i < n; i++) {
    if (!praias.has(tile[i])) continue;
    if (distMar[i] > 3.2) {
      const b = LISTA_BIOMAS[bioma[i]];
      tile[i] = b?.ehCosteiro ? idxAreiaCompactada : idxGramaBaixa;
    }
  }

  // 3. Rios já chegam garantidamente ao mar em gerarRiosELagoas (incl. lagos 4×4 em empates).
  //    Mantém apenas guarda de segurança caso algum tile de rio fique isolado sem vizinho de água.
  for (let y = 2; y < tamanho - 2; y++) {
    const row = y * tamanho;
    for (let x = 2; x < tamanho - 2; x++) {
      const idx = row + x;
      if (tipoAgua[idx] !== AGUA_RIO) continue;
      let vizAgua = 0;
      for (let d = 0; d < 8; d++) {
        if (tipoAgua[(y + DY8[d]) * tamanho + (x + DX8[d])] !== AGUA_NENHUMA) {
          vizAgua++;
        }
      }
      if (vizAgua === 0) {
        tipoAgua[idx] = AGUA_LAGOA;
        tile[idx] = idxLagoaRasa;
      }
    }
  }

  // 4. Pré-computa lista de tiles de transição válidos por bioma e tiles restritos a frio (<= 40%)
  const ehTileRestritoFrio = new Uint8Array(LISTA_TILES.length);
  for (const t of LISTA_TILES) {
    if (ehTileNeveOuGelo(t)) ehTileRestritoFrio[t.indice] = 1;
  }
  for (const b of LISTA_BIOMAS) {
    for (const reg of b.tiles) {
      if (reg.temp && reg.temp[1] <= TEMP_MAX_NEVE) {
        ehTileRestritoFrio[indiceTile(reg.id)] = 1;
      }
    }
  }

  const transicoesPorBioma: number[][] = LISTA_BIOMAS.map((b) => {
    const lista = b.tiles
      .filter((reg) => reg.transicao && (b.id === 'deserto' || reg.id !== 'terra_arida'))
      .map((reg) => indiceTile(reg.id));
    return lista.length > 0 ? lista : [indiceTile(b.tiles[b.tiles.length - 1].id)];
  });

  // 5. Transições suaves nas bordas entre biomas diferentes (usando ruído de baixa escala)
  const copiaBorda = new Uint16Array(tile);
  for (let y = 1; y < tamanho - 1; y++) {
    const row = y * tamanho;
    for (let x = 1; x < tamanho - 1; x++) {
      const idx = row + x;
      if (tipoAgua[idx] !== AGUA_NENHUMA || preservados.has(tile[idx])) continue;
      const b0 = bioma[idx];
      let biomaViz = -1;
      for (let d = 0; d < 4; d++) {
        const nIdx = idx + DX4[d] + DY4[d] * tamanho;
        if (tipoAgua[nIdx] === AGUA_NENHUMA && bioma[nIdx] !== b0) {
          biomaViz = bioma[nIdx];
          break;
        }
      }
      if (biomaViz === -1) continue;
      const nVal = ruidoDetalhe.fbm(x * 0.14 + 41.2, y * 0.14 - 19.7, 2);
      if (nVal > 0.56) {
        const opcoes = transicoesPorBioma[b0];
        const escolha = opcoes[Math.floor(((nVal - 0.56) / 0.44) * opcoes.length) % opcoes.length];
        if (!ehTileRestritoFrio[escolha] || temperatura[idx] <= TEMP_MAX_NEVE) {
          copiaBorda[idx] = escolha;
        }
      }
    }
  }
  tile.set(copiaBorda);

  // 6. Autômato celular (2 iterações) para remover tiles isolados de 1 tile
  const buf = new Uint16Array(n);
  const contagem = new Map<number, number>();

  for (let iter = 0; iter < 2; iter++) {
    buf.set(tile);
    for (let y = 1; y < tamanho - 1; y++) {
      const row = y * tamanho;
      for (let x = 1; x < tamanho - 1; x++) {
        const idx = row + x;
        const atual = tile[idx];
        if (tipoAgua[idx] !== AGUA_NENHUMA || preservados.has(atual)) continue;
        const b0 = bioma[idx];
        let iguais = 0;
        contagem.clear();
        let moda = atual;
        let maxC = 0;

        for (let d = 0; d < 8; d++) {
          const nIdx = (y + DY8[d]) * tamanho + (x + DX8[d]);
          if (bioma[nIdx] !== b0 || tipoAgua[nIdx] !== AGUA_NENHUMA) continue;
          const vt = tile[nIdx];
          if (vt === atual) {
            iguais++;
          } else if (
            !preservados.has(vt) &&
            !LISTA_TILES[vt].ehAgua &&
            (!ehTileRestritoFrio[vt] || temperatura[idx] <= TEMP_MAX_NEVE)
          ) {
            const c = (contagem.get(vt) ?? 0) + (d < 4 ? 2 : 1);
            contagem.set(vt, c);
            if (c > maxC) {
              maxC = c;
              moda = vt;
            }
          }
        }

        // Remove tile completamente isolado (0 ou 1 vizinho igual entre 8)
        if (iguais <= 1 && maxC >= 4) {
          buf[idx] = moda;
        }
      }
    }
    tile.set(buf);
  }
}

/**
 * Pós-processamento determinístico para um chunk com halo (dim = 16 + 2 * HALO_CHUNK).
 * Usa coordenadas globais (origemX + x, origemZ + y) no ruído de transição para que
 * chunks vizinhos coincidam exatamente nas bordas.
 */
export function posProcessarChunk(
  dim: number,
  origemX: number,
  origemZ: number,
  tile: Uint16Array,
  bioma: Uint8Array,
  tipoAgua: Uint8Array,
  altitude: Float32Array,
  temperatura: Float32Array,
  nivelMar: number,
  ruidoDetalhe: RuidoSimplex2D,
  distMarLocal: Float32Array,
): void {
  const n = dim * dim;

  const {
    idxMarProfundo,
    idxMar,
    idxMarRaso,
    idxLagoaRasa,
    idxAreiaCompactada,
    idxGramaBaixa,
    praias,
    preservados,
    ehTileRestritoFrio,
    transicoesPorBioma,
  } = obterCachePosProcessamento();

  // 1. Mar profundo nunca encosta em terra (distância local no halo)
  const distTerra = transformadaDistancia(dim, dim, (i) => tipoAgua[i] !== AGUA_MAR);
  for (let i = 0; i < n; i++) {
    if (tipoAgua[i] !== AGUA_MAR) continue;
    const d = distTerra[i];
    if (d <= 2.2) {
      if (tile[i] === idxMarProfundo || tile[i] === idxMar) tile[i] = idxMarRaso;
      if (altitude[i] >= nivelMar) altitude[i] = nivelMar - 0.01;
    } else if (d <= 4.6) {
      if (tile[i] === idxMarProfundo) tile[i] = idxMar;
    }
  }

  // 2. Praia apenas junto à água (usando distMarLocal do halo)
  for (let i = 0; i < n; i++) {
    if (!praias[tile[i]]) continue;
    if (distMarLocal[i] > 3.2) {
      const b = LISTA_BIOMAS[bioma[i]];
      tile[i] = b?.ehCosteiro ? idxAreiaCompactada : idxGramaBaixa;
    }
  }

  // 3. Rio isolado -> lagoa rasa
  for (let y = 1; y < dim - 1; y++) {
    const row = y * dim;
    for (let x = 1; x < dim - 1; x++) {
      const idx = row + x;
      if (tipoAgua[idx] !== AGUA_RIO) continue;
      let vizAgua = 0;
      for (let d = 0; d < 8; d++) {
        if (tipoAgua[(y + DY8[d]) * dim + (x + DX8[d])] !== AGUA_NENHUMA) {
          vizAgua++;
        }
      }
      if (vizAgua === 0) {
        tipoAgua[idx] = AGUA_LAGOA;
        tile[idx] = idxLagoaRasa;
      }
    }
  }

  // 4. Transições suaves nas bordas entre biomas (coordenadas globais)
  const copiaBorda = new Uint16Array(tile);
  for (let y = 1; y < dim - 1; y++) {
    const row = y * dim;
    const gz = origemZ + y;
    for (let x = 1; x < dim - 1; x++) {
      const idx = row + x;
      if (tipoAgua[idx] !== AGUA_NENHUMA || preservados[tile[idx]]) continue;
      const b0 = bioma[idx];
      let biomaViz = -1;
      for (let d = 0; d < 4; d++) {
        const nIdx = idx + DX4[d] + DY4[d] * dim;
        if (tipoAgua[nIdx] === AGUA_NENHUMA && bioma[nIdx] !== b0) {
          biomaViz = bioma[nIdx];
          break;
        }
      }
      if (biomaViz === -1) continue;
      const gx = origemX + x;
      const nVal = ruidoDetalhe.fbm(gx * 0.14 + 41.2, gz * 0.14 - 19.7, 2);
      if (nVal > 0.56) {
        const opcoes = transicoesPorBioma[b0];
        const escolha = opcoes[Math.floor(((nVal - 0.56) / 0.44) * opcoes.length) % opcoes.length];
        if (!ehTileRestritoFrio[escolha] || temperatura[idx] <= TEMP_MAX_NEVE) {
          copiaBorda[idx] = escolha;
        }
      }
    }
  }
  tile.set(copiaBorda);

  // 5. Autômato celular (2 iterações) dentro do halo
  const buf = new Uint16Array(n);
  const contagem = new Map<number, number>();
  for (let iter = 0; iter < 2; iter++) {
    buf.set(tile);
    for (let y = 1; y < dim - 1; y++) {
      const row = y * dim;
      for (let x = 1; x < dim - 1; x++) {
        const idx = row + x;
        const atual = tile[idx];
        if (tipoAgua[idx] !== AGUA_NENHUMA || preservados[atual]) continue;
        const b0 = bioma[idx];
        let iguais = 0;
        contagem.clear();
        let moda = atual;
        let maxC = 0;

        for (let d = 0; d < 8; d++) {
          const nIdx = (y + DY8[d]) * dim + (x + DX8[d]);
          if (bioma[nIdx] !== b0 || tipoAgua[nIdx] !== AGUA_NENHUMA) continue;
          const vt = tile[nIdx];
          if (vt === atual) {
            iguais++;
          } else if (
            !preservados[vt] &&
            !LISTA_TILES[vt].ehAgua &&
            (!ehTileRestritoFrio[vt] || temperatura[idx] <= TEMP_MAX_NEVE)
          ) {
            const c = (contagem.get(vt) ?? 0) + (d < 4 ? 2 : 1);
            contagem.set(vt, c);
            if (c > maxC) {
              maxC = c;
              moda = vt;
            }
          }
        }
        if (iguais <= 1 && maxC >= 4) {
          buf[idx] = moda;
        }
      }
    }
    tile.set(buf);
  }
}

