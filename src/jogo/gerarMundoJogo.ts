/**
 * Geração determinística do ponto de início na costa (naufrágio) e dos
 * pontos de interesse (baús escondidos, destroços, veios raros, cristais,
 * ruínas antigas, árvores generosas e acampamentos abandonados).
 */

import { LISTA_TILES, tileTemProp3D } from '../dados/tiles';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_MAR, AGUA_NENHUMA, AGUA_OASIS, AGUA_RIO } from '../gen/rios';
import { hashSeed, mulberry32 } from '../gen/ruido';
import { LIMITE_RAMPA, TEMP_MAX_NEVE, calcularDegrauAltitude, type ResultadoGeracaoWorker } from '../tipos';
import { INFO_FAUNA, INFO_POI, INFO_PREDADORES, TIPOS_PREDADORES, type TipoPredador } from './dadosJogo';
import { recursosDoTile } from './logicaJogo';
import type {
  CanibalTribal,
  CoordTile,
  EntidadeFauna,
  Ingrediente,
  MundoJogoGerado,
  PontoInteresse,
  TipoFauna,
  TipoPOI,
  TriboIndigena,
} from './tiposJogo';

const DIRS4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const PRAIAS_PREFERIDAS = new Set([
  'praia_areia_clara',
  'praia_conchas',
  'areia_com_conchas',
  'praia_areia_molhada',
  'areia_umida',
  'trilha_de_praia',
]);

function ehTileTerraAndavel(mapa: ResultadoGeracaoWorker, x: number, y: number): boolean {
  const tam = mapa.tamanho;
  if (x < 1 || y < 1 || x >= tam - 1 || y >= tam - 1) return false;
  const i = y * tam + x;
  if (mapa.tipoAgua[i] !== AGUA_NENHUMA) return false;
  return LISTA_TILES[mapa.tile[i]].andavel;
}

/** Mede rapidamente até `limite` tiles alcançáveis a partir de (sx, sy) respeitando degrau <= 1. */
function contarAlcancaveis(mapa: ResultadoGeracaoWorker, sx: number, sy: number, limite = 260): number {
  const tam = mapa.tamanho;
  const nivelMar = mapa.parametros.nivelMar;
  const pPlan = mapa.parametros.tamanhoPlanicies;
  const visitados = new Uint8Array(tam * tam);
  const filaX = new Int16Array(limite + 4);
  const filaY = new Int16Array(limite + 4);
  let ini = 0;
  let fim = 0;
  filaX[fim] = sx;
  filaY[fim] = sy;
  fim++;
  visitados[sy * tam + sx] = 1;
  let conta = 0;

  while (ini < fim && conta < limite) {
    const x = filaX[ini];
    const y = filaY[ini];
    ini++;
    conta++;
    const iAtual = y * tam + x;
    const dAtual = mapa.lajes ? mapa.lajes[iAtual] : calcularDegrauAltitude(mapa.altitude[iAtual], nivelMar, pPlan);

    for (let k = 0; k < 4; k++) {
      const nx = x + DIRS4[k][0];
      const ny = y + DIRS4[k][1];
      if (!ehTileTerraAndavel(mapa, nx, ny)) continue;
      const ni = ny * tam + nx;
      if (visitados[ni]) continue;
      const dViz = mapa.lajes ? mapa.lajes[ni] : calcularDegrauAltitude(mapa.altitude[ni], nivelMar, pPlan);
      if (Math.abs(dViz - dAtual) > LIMITE_RAMPA) continue;
      visitados[ni] = 1;
      if (fim < filaX.length) {
        filaX[fim] = nx;
        filaY[fim] = ny;
        fim++;
      }
    }
  }
  return conta;
}

/** Avalia se há recursos iniciais reais (graveto, fibra, pedra, concha e comida) perto da costa. */
function pontuarEntornoInicial(mapa: ResultadoGeracaoWorker, cx: number, cy: number): number {
  const tam = mapa.tamanho;
  const seedNum = hashSeed(mapa.parametros.seed);
  let temGraveto = 0;
  let temFibra = 0;
  let temPedra = 0;
  let temConcha = 0;
  let temComida = 0;
  const raio = 11;

  for (let dy = -raio; dy <= raio; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= tam) continue;
    for (let dx = -raio; dx <= raio; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= tam) continue;
      if (Math.hypot(dx, dy) > raio) continue;
      const i = y * tam + x;
      const def = LISTA_TILES[mapa.tile[i]];
      const ehAgua = mapa.tipoAgua[i] !== AGUA_NENHUMA;
      const recs = recursosDoTile(
        def,
        ehAgua,
        mapa.bioma[i],
        tileTemProp3D(def, x, y, tam, seedNum, mapa.parametros.espacamentoFloresta),
      );
      if (recs.includes('graveto')) temGraveto++;
      if (recs.includes('fibra')) temFibra++;
      if (recs.includes('pedra_solta')) temPedra++;
      if (recs.includes('concha')) temConcha++;
      if (recs.includes('coco') || recs.includes('fruta')) temComida++;
    }
  }

  return (
    Math.min(18, temGraveto) * 0.9 +
    Math.min(18, temFibra) * 0.9 +
    Math.min(14, temPedra) * 1.0 +
    Math.min(6, temConcha) * 1.4 +
    Math.min(10, temComida) * 1.5
  );
}

function escolherTileBarco(mapa: ResultadoGeracaoWorker, spawn: CoordTile): { barco: CoordTile; rot: number } {
  const tam = mapa.tamanho;
  let melhor: CoordTile = { x: spawn.x, y: spawn.y + 1 };
  let melhorDist = -1;

  // Tenta colocar o casco partido a 1 ou 2 tiles de distância na água do mar
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dist = Math.hypot(dx, dy);
      if (dist < 1 || dist > 2.3) continue;
      const nx = spawn.x + dx;
      const ny = spawn.y + dy;
      if (nx < 1 || ny < 1 || nx >= tam - 1 || ny >= tam - 1) continue;
      if (mapa.tipoAgua[ny * tam + nx] === AGUA_MAR) {
        if (dist > melhorDist) {
          melhorDist = dist;
          melhor = { x: nx, y: ny };
        }
      }
    }
  }
  const rot = Math.atan2(spawn.x - melhor.x, spawn.y - melhor.y) + 0.55;
  return { barco: melhor, rot };
}

function sortearRecompensas(tipo: TipoPOI, rng: () => number, inicial = false): Ingrediente[] {
  const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  switch (tipo) {
    case 'destrocos':
      return inicial
        ? [
            { recurso: 'graveto', quantidade: 4 },
            { recurso: 'fibra', quantidade: 4 },
            { recurso: 'racao_seca', quantidade: 1 },
            { recurso: 'reliquia', quantidade: 1 },
          ]
        : [
            { recurso: 'madeira', quantidade: int(3, 5) },
            { recurso: 'fibra', quantidade: int(3, 5) },
            { recurso: 'racao_seca', quantidade: 1 },
            ...(rng() < 0.55 ? [{ recurso: 'reliquia' as const, quantidade: 1 }] : []),
          ];
    case 'bau_escondido':
      return [
        { recurso: 'racao_seca', quantidade: int(1, 2) },
        { recurso: 'kit_medico', quantidade: 1 },
        { recurso: rng() < 0.5 ? 'silex' : 'minerio_cobre', quantidade: int(2, 4) },
        ...(rng() < 0.7 ? [{ recurso: 'reliquia' as const, quantidade: 1 }] : []),
      ];
    case 'veio_raro':
      return [
        { recurso: 'minerio_cobre', quantidade: int(3, 5) },
        { recurso: 'minerio_ferro', quantidade: int(2, 3) },
        { recurso: 'silex', quantidade: int(2, 3) },
      ];
    case 'cristal_raro':
      return [
        { recurso: 'cristal_arcano', quantidade: int(2, 3) },
        { recurso: 'minerio_ferro', quantidade: int(1, 2) },
      ];
    case 'ruina_antiga':
      return [
        { recurso: 'reliquia', quantidade: 1 },
        { recurso: 'erva', quantidade: int(2, 4) },
        { recurso: 'kit_medico', quantidade: 1 },
        ...(rng() < 0.45 ? [{ recurso: 'cristal_arcano' as const, quantidade: 1 }] : []),
      ];
    case 'arvore_antiga':
      return [
        { recurso: 'fruta', quantidade: int(3, 5) },
        { recurso: 'fibra', quantidade: int(3, 5) },
        { recurso: 'madeira_nobre', quantidade: int(2, 3) },
        { recurso: 'erva', quantidade: int(1, 2) },
      ];
    case 'acampamento_abandonado':
      return [
        { recurso: 'couro', quantidade: int(2, 3) },
        { recurso: 'bandagem', quantidade: int(1, 2) },
        { recurso: 'silex', quantidade: int(2, 3) },
        { recurso: 'racao_seca', quantidade: 1 },
      ];
  }
}

function criarPoi(
  id: string,
  tipo: TipoPOI,
  x: number,
  y: number,
  rng: () => number,
  descoberto = false,
  inicial = false,
): PontoInteresse {
  const info = INFO_POI[tipo];
  return {
    id,
    tipo,
    x,
    y,
    nome: info.nome,
    descoberto,
    coletado: false,
    ferramentaNecessaria:
      tipo === 'cristal_raro'
        ? 'picareta_ferro'
        : tipo === 'veio_raro'
          ? 'picareta_silex'
          : undefined,
    recompensas: sortearRecompensas(tipo, rng, inicial),
  };
}

function temVizinhoAndavel(mapa: ResultadoGeracaoWorker, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (ehTileTerraAndavel(mapa, x + dx, y + dy)) return true;
    }
  }
  return false;
}

export function gerarMundoJogo(mapa: ResultadoGeracaoWorker): MundoJogoGerado {
  const tam = mapa.tamanho;
  const rng = mulberry32(hashSeed(`${mapa.parametros.seed}::sobrevivencia-v1`));
  const candidatosCosta: Array<{ x: number; y: number; nota: number }> = [];

  for (let y = 2; y < tam - 2; y++) {
    for (let x = 2; x < tam - 2; x++) {
      if (!ehTileTerraAndavel(mapa, x, y)) continue;
      const i = y * tam + x;
      let tocaMar = false;
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS4[k][0];
        const ny = y + DIRS4[k][1];
        if (mapa.tipoAgua[ny * tam + nx] === AGUA_MAR) {
          tocaMar = true;
          break;
        }
      }
      if (!tocaMar) continue;

      const def = LISTA_TILES[mapa.tile[i]];
      const temp = mapa.temperatura[i];
      let nota = rng() * 6;
      if (PRAIAS_PREFERIDAS.has(def.id)) nota += 22;
      else if (def.categoria === 'Costa' || def.categoria === 'Areia') nota += 12;
      if (temp >= 0.44 && temp <= 0.80) nota += 14;
      else if (temp >= 0.35 && temp <= 0.90) nota += 6;
      else nota -= 12;
      // Prefere a face sul-leste para a câmera isométrica mostrar a praia voltada para o jogador
      nota += ((x + y) / (tam * 2)) * 10;
      candidatosCosta.push({ x, y, nota });
    }
  }

  candidatosCosta.sort((a, b) => b.nota - a.nota);

  // Avalia os 60 melhores candidatos por conectividade e recursos iniciais próximos
  let spawn: CoordTile = {
    x: Math.floor(mapa.centroIlha[0]),
    y: Math.floor(mapa.centroIlha[1]),
  };
  let melhorFinal = -Infinity;
  const topo = candidatosCosta.slice(0, 60);
  for (const c of topo) {
    const alc = contarAlcancaveis(mapa, c.x, c.y, 260);
    if (alc < 80 && topo.length > 10) continue;
    const entorno = pontuarEntornoInicial(mapa, c.x, c.y);
    const total = c.nota + Math.min(260, alc) * 0.25 + entorno;
    if (total > melhorFinal) {
      melhorFinal = total;
      spawn = { x: c.x, y: c.y };
    }
  }
  if (melhorFinal === -Infinity && candidatosCosta.length > 0) {
    spawn = { x: candidatosCosta[0].x, y: candidatosCosta[0].y };
  }

  const { barco, rot: rotacaoBarco } = escolherTileBarco(mapa, spawn);

  // =========================================================================
  // TORRE DE SINALIZAÇÃO (ponto mais alto da ilha) E AVIÃO ACIDENTADO (lado oposto)
  // =========================================================================
  const torre = escolherTorreMaisAlta(mapa, spawn);
  const { aviao, rotacaoAviao } = escolherAviaoLadoOposto(mapa, spawn, torre, rng);

  // =========================================================================
  // PONTOS DE INTERESSE (POIs)
  // =========================================================================
  const pois: PontoInteresse[] = [];
  const espacoMin = tam === 128 ? 14 : tam === 512 ? 36 : 22;
  let seq = 1;

  const longeDosDemais = (x: number, y: number, minDist = espacoMin, minSpawn = 16) => {
    if (Math.hypot(x - spawn.x, y - spawn.y) < minSpawn) return false;
    if (Math.hypot(x - aviao.x, y - aviao.y) < 4) return false;
    if (Math.hypot(x - torre.x, y - torre.y) < 4) return false;
    for (const p of pois) {
      if (Math.hypot(x - p.x, y - p.y) < minDist) return false;
    }
    return true;
  };

  // 1. Caixote inicial do naufrágio próximo ao spawn (6..13 tiles) para descoberta imediata
  let inicialColocado = false;
  for (let tent = 0; tent < 180; tent++) {
    const dx = Math.floor((rng() * 2 - 1) * 12);
    const dy = Math.floor((rng() * 2 - 1) * 12);
    const dist = Math.hypot(dx, dy);
    if (dist < 4.5 || dist > 12.5) continue;
    const x = spawn.x + dx;
    const y = spawn.y + dy;
    if (!ehTileTerraAndavel(mapa, x, y)) continue;
    pois.push(criarPoi(`poi-${seq++}`, 'destrocos', x, y, rng, true, true));
    inicialColocado = true;
    break;
  }
  if (!inicialColocado) {
    for (const [dx, dy] of DIRS4) {
      if (ehTileTerraAndavel(mapa, spawn.x + dx * 2, spawn.y + dy * 2)) {
        pois.push(criarPoi(`poi-${seq++}`, 'destrocos', spawn.x + dx * 2, spawn.y + dy * 2, rng, true, true));
        break;
      }
    }
  }

  // Separa pools de terra por bioma/altitude/costa (amostragem com passo leve para rapidez)
  const poolCosta: CoordTile[] = [];
  const poolRocha: CoordTile[] = [];
  const poolAlto: CoordTile[] = [];
  const poolFloresta: CoordTile[] = [];
  const poolRuina: CoordTile[] = [];
  const poolGeral: CoordTile[] = [];
  const passo = tam >= 512 ? 2 : 1;

  for (let y = 3; y < tam - 3; y += passo) {
    for (let x = 3; x < tam - 3; x += passo) {
      const i = y * tam + x;
      if (mapa.tipoAgua[i] !== AGUA_NENHUMA) continue;
      const def = LISTA_TILES[mapa.tile[i]];
      if (!def.andavel && !temVizinhoAndavel(mapa, x, y)) continue;
      const bioma = mapa.bioma[i];
      const alt = mapa.altitude[i];
      if (def.andavel) poolGeral.push({ x, y });
      if (bioma === 8 && def.andavel) poolCosta.push({ x, y });
      if (bioma === 7 || def.categoria === 'Rocha' || alt > 0.56) poolRocha.push({ x, y });
      if (alt > 0.64 || def.id === 'cristal_roxo' || def.id === 'veio_de_minerio') poolAlto.push({ x, y });
      if ((bioma === 0 || bioma === 1 || bioma === 6) && def.andavel) poolFloresta.push({ x, y });
      if ((bioma === 1 || bioma === 2 || bioma === 3 || bioma === 5) && def.andavel) poolRuina.push({ x, y });
    }
  }

  const tentarAdicionar = (tipo: TipoPOI, pool: CoordTile[], fallback: CoordTile[], minDist = espacoMin) => {
    const lista = pool.length > 0 ? pool : fallback;
    if (lista.length === 0) return;
    for (let tent = 0; tent < 220; tent++) {
      const pt = lista[Math.floor(rng() * lista.length)];
      if (!longeDosDemais(pt.x, pt.y, minDist)) continue;
      pois.push(criarPoi(`poi-${seq++}`, tipo, pt.x, pt.y, rng, false, false));
      return;
    }
  };

  // Quantidades equilibradas pelo tamanho do mapa
  const escala = tam === 128 ? 0.6 : tam === 512 ? 1.55 : 1.0;
  const nBaus = Math.max(3, Math.round(5 * escala));
  const nDestrocos = Math.max(1, Math.round(2 * escala));
  const nVeios = Math.max(2, Math.round(3 * escala));
  const nCristais = Math.max(2, Math.round(2 * escala));
  const nRuinas = Math.max(1, Math.round(2 * escala));
  const nArvores = Math.max(1, Math.round(2 * escala));
  const nAcamp = Math.max(1, Math.round(2 * escala));

  // Garante cristais e veios raros primeiro (evita bloqueio de progressão em qualquer ilha)
  for (let k = 0; k < nCristais; k++) tentarAdicionar('cristal_raro', poolAlto, poolRocha.length ? poolRocha : poolGeral);
  for (let k = 0; k < nVeios; k++) tentarAdicionar('veio_raro', poolRocha, poolGeral);
  for (let k = 0; k < nBaus; k++) tentarAdicionar('bau_escondido', poolGeral, poolCosta);
  for (let k = 0; k < nDestrocos; k++) tentarAdicionar('destrocos', poolCosta, poolGeral);
  for (let k = 0; k < nRuinas; k++) tentarAdicionar('ruina_antiga', poolRuina, poolGeral);
  for (let k = 0; k < nArvores; k++) tentarAdicionar('arvore_antiga', poolFloresta, poolGeral);
  for (let k = 0; k < nAcamp; k++) tentarAdicionar('acampamento_abandonado', poolGeral, poolCosta);

  const { tribos, canibais, extrasTribos } = gerarTribosIndigenas(
    mapa,
    spawn,
    aviao,
    torre,
    pois,
    rng,
  );

  const fauna = gerarFauna(mapa, spawn, barco, pois, [aviao, torre, ...extrasTribos]);

  return {
    spawn,
    barco,
    rotacaoBarco,
    aviao,
    rotacaoAviao,
    torre,
    pois,
    fauna,
    tribos,
    canibais,
  };
}

const NOMES_TRIBOS = [
  'Tribo Tapuia',
  'Clã Tupinambá',
  'Aldeia Aimoré',
  'Tribo Goitacá',
];

function gerarTribosIndigenas(
  mapa: ResultadoGeracaoWorker,
  spawn: CoordTile,
  aviao: CoordTile,
  torre: CoordTile,
  pois: PontoInteresse[],
  rng: () => number,
): { tribos: TriboIndigena[]; canibais: CanibalTribal[]; extrasTribos: CoordTile[] } {
  const tam = mapa.tamanho;
  const nivelMar = mapa.parametros.nivelMar;
  const pPlan = mapa.parametros.tamanhoPlanicies;
  const alvoTribos = tam === 128 ? 2 : tam === 512 ? 4 : 3;
  const minDistSpawn = tam === 128 ? 18 : 26;
  const minDistEntreTribos = Math.max(24, tam * 0.14);

  const candidatos: Array<{ x: number; y: number; score: number }> = [];
  const passo = tam >= 512 ? 2 : 1;

  for (let y = 6; y < tam - 6; y += passo) {
    for (let x = 6; x < tam - 6; x += passo) {
      if (!ehTileTerraAndavel(mapa, x, y)) continue;
      if (Math.hypot(x - spawn.x, y - spawn.y) < minDistSpawn) continue;
      if (Math.hypot(x - aviao.x, y - aviao.y) < 12) continue;
      if (Math.hypot(x - torre.x, y - torre.y) < 12) continue;
      if (pois.some((p) => Math.hypot(p.x - x, p.y - y) < 8)) continue;

      const i = y * tam + x;
      const bioma = mapa.bioma[i];
      const temp = mapa.temperatura[i];
      if (temp <= TEMP_MAX_NEVE + 0.05) continue;
      // Prefere floresta tropical, savana, temperada e planície
      const biomaBom = bioma === 1 || bioma === 2 || bioma === 0 || bioma === 4 || bioma === 5;
      if (!biomaBom) continue;

      const degCentro = mapa.lajes ? mapa.lajes[i] : calcularDegrauAltitude(mapa.altitude[i], nivelMar, pPlan);
      let livresPlano = 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!ehTileTerraAndavel(mapa, nx, ny)) continue;
          const ni = ny * tam + nx;
          const d = mapa.lajes ? mapa.lajes[ni] : calcularDegrauAltitude(mapa.altitude[ni], nivelMar, pPlan);
          if (Math.abs(d - degCentro) <= 2) livresPlano++;
        }
      }
      if (livresPlano < 18) continue;

      const bonusBioma = bioma === 1 || bioma === 2 ? 12 : bioma === 0 ? 8 : 4;
      candidatos.push({ x, y, score: livresPlano * 1.3 + bonusBioma + rng() * 8 });
    }
  }

  candidatos.sort((a, b) => b.score - a.score);

  const tribos: TriboIndigena[] = [];
  const canibais: CanibalTribal[] = [];
  const extrasTribos: CoordTile[] = [];
  const ocupados = new Set<number>();
  ocupados.add(spawn.y * tam + spawn.x);
  ocupados.add(aviao.y * tam + aviao.x);
  ocupados.add(torre.y * tam + torre.x);
  for (const p of pois) {
    ocupados.add(p.y * tam + p.x);
  }

  for (const cand of candidatos) {
    if (tribos.length >= alvoTribos) break;
    if (tribos.some((t) => Math.hypot(t.centro.x - cand.x, t.centro.y - cand.y) < minDistEntreTribos)) {
      continue;
    }

    const triboIdx = tribos.length;
    const triboId = `tribo-${triboIdx + 1}`;
    const centro: CoordTile = { x: cand.x, y: cand.y };
    const fogueira: CoordTile = { x: cand.x, y: cand.y };
    ocupados.add(fogueira.y * tam + fogueira.x);
    extrasTribos.push(fogueira);

    const idxCentro = cand.y * tam + cand.x;
    const degCentro = mapa.lajes ? mapa.lajes[idxCentro] : calcularDegrauAltitude(mapa.altitude[idxCentro], nivelMar, pPlan);
    const aneisInternos: CoordTile[] = [];
    const aneisExternos: CoordTile[] = [];
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cand.x + dx;
        const ny = cand.y + dy;
        if (!ehTileTerraAndavel(mapa, nx, ny)) continue;
        const ni = ny * tam + nx;
        if (ocupados.has(ni)) continue;
        const d = Math.hypot(dx, dy);
        const deg = mapa.lajes ? mapa.lajes[ni] : calcularDegrauAltitude(mapa.altitude[ni], nivelMar, pPlan);
        if (Math.abs(deg - degCentro) > 2) continue;
        if (d >= 1.8 && d <= 3.4) aneisInternos.push({ x: nx, y: ny });
        else if (d > 3.4 && d <= 5.2) aneisExternos.push({ x: nx, y: ny });
      }
    }

    const embaralhar = (arr: CoordTile[]) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    };
    embaralhar(aneisInternos);
    embaralhar(aneisExternos);

    const cabanas: CoordTile[] = [];
    for (const pt of aneisInternos) {
      if (cabanas.length >= 3) break;
      if (cabanas.some((c) => Math.hypot(c.x - pt.x, c.y - pt.y) < 1.9)) continue;
      cabanas.push(pt);
      ocupados.add(pt.y * tam + pt.x);
      extrasTribos.push(pt);
    }

    const totens: CoordTile[] = [];
    for (const pt of [...aneisInternos, ...aneisExternos]) {
      if (totens.length >= 2) break;
      const ni = pt.y * tam + pt.x;
      if (ocupados.has(ni)) continue;
      if (totens.some((t) => Math.hypot(t.x - pt.x, t.y - pt.y) < 2.2)) continue;
      totens.push(pt);
      ocupados.add(ni);
      extrasTribos.push(pt);
    }

    const numGuerreiros = tam === 128 ? 2 : 3;
    let criados = 0;
    for (const pt of [...aneisInternos, ...aneisExternos]) {
      if (criados >= numGuerreiros) break;
      const ni = pt.y * tam + pt.x;
      if (ocupados.has(ni)) continue;
      ocupados.add(ni);
      extrasTribos.push(pt);
      criados++;
      canibais.push({
        id: `${triboId}-g-${criados}`,
        triboId,
        nome: 'Guerreiro Canibal',
        x: pt.x,
        y: pt.y,
        casa: { x: centro.x, y: centro.y },
        rotacao: Math.atan2(pt.x - centro.x, pt.y - centro.y),
        vida: 100,
        vidaMax: 100,
        emPerseguicao: false,
        acumuladorPasso: 0,
        derrotado: false,
      });
    }

    tribos.push({
      id: triboId,
      nome: NOMES_TRIBOS[triboIdx % NOMES_TRIBOS.length],
      centro,
      raioAldeia: 6,
      fogueira,
      cabanas,
      totens,
      descoberta: false,
      suprimentosColetados: false,
    });
  }

  return { tribos, canibais, extrasTribos };
}

function escolherTorreMaisAlta(mapa: ResultadoGeracaoWorker, spawn: CoordTile): CoordTile {
  const tam = mapa.tamanho;
  const seedNum = hashSeed(mapa.parametros.seed);
  let melhor: CoordTile = {
    x: Math.floor(mapa.centroIlha[0]),
    y: Math.floor(mapa.centroIlha[1]),
  };
  let melhorScore = -Infinity;

  for (let y = 2; y < tam - 2; y++) {
    for (let x = 2; x < tam - 2; x++) {
      const i = y * tam + x;
      if (mapa.tipoAgua[i] !== AGUA_NENHUMA) continue;
      const def = LISTA_TILES[mapa.tile[i]];
      const andavel = def.andavel;
      if (!andavel && !temVizinhoAndavel(mapa, x, y)) continue;
      const distSpawn = Math.hypot(x - spawn.x, y - spawn.y);
      if (distSpawn < 10) continue;

      const alt = mapa.altitude[i];
      const temProp = tileTemProp3D(def, x, y, tam, seedNum, mapa.parametros.espacamentoFloresta);
      // Prioriza o ponto de maior altitude; desempata a favor de piso andável e sem prop alto cobrindo a torre
      const bonusAndavel = andavel ? 0.018 : 0;
      const bonusAberto = !temProp ? 0.008 : 0;
      const score = alt + bonusAndavel + bonusAberto;
      if (score > melhorScore) {
        melhorScore = score;
        melhor = { x, y };
      }
    }
  }
  return melhor;
}

function escolherAviaoLadoOposto(
  mapa: ResultadoGeracaoWorker,
  spawn: CoordTile,
  torre: CoordTile,
  rng: () => number,
): { aviao: CoordTile; rotacaoAviao: number } {
  const tam = mapa.tamanho;
  const cx = mapa.centroIlha[0];
  const cy = mapa.centroIlha[1];
  const sx = spawn.x - cx;
  const sy = spawn.y - cy;
  const ox = -sx;
  const oy = -sy;
  const normOposto = Math.hypot(ox, oy) || 1;
  const dirOx = ox / normOposto;
  const dirOy = oy / normOposto;

  const candidatos: Array<{ x: number; y: number; nota: number }> = [];
  const passo = tam >= 512 ? 2 : 1;
  const seedNum = hashSeed(mapa.parametros.seed);

  for (let y = 3; y < tam - 3; y += passo) {
    for (let x = 3; x < tam - 3; x += passo) {
      if (!ehTileTerraAndavel(mapa, x, y)) continue;
      const distSpawn = Math.hypot(x - spawn.x, y - spawn.y);
      if (distSpawn < tam * 0.25) continue;
      if (Math.hypot(x - torre.x, y - torre.y) < 10) continue;

      const vx = x - cx;
      const vy = y - cy;
      const normV = Math.hypot(vx, vy) || 1;
      const alinhamento = (vx * dirOx + vy * dirOy) / normV;
      // Exige que esteja no hemisfério oposto da ilha em relação ao spawn
      if (alinhamento < 0.35) continue;

      const i = y * tam + x;
      const def = LISTA_TILES[mapa.tile[i]];
      const temProp = tileTemProp3D(def, x, y, tam, seedNum, mapa.parametros.espacamentoFloresta);
      let semAgua = true;
      for (const [dx, dy] of DIRS4) {
        if (mapa.tipoAgua[(y + dy) * tam + (x + dx)] !== AGUA_NENHUMA) {
          semAgua = false;
          break;
        }
      }
      const bonusAberto = !temProp ? 26 : !def.prop ? 14 : 0;
      const bonusSeco = semAgua ? 8 : 0;
      const nota = alinhamento * 30 + (distSpawn / tam) * 20 + bonusAberto + bonusSeco + rng() * 6;
      candidatos.push({ x, y, nota });
    }
  }

  candidatos.sort((a, b) => b.nota - a.nota);
  const top = candidatos.slice(0, Math.min(28, candidatos.length)).filter((c) => {
    return contarAlcancaveis(mapa, c.x, c.y, 70) >= 35;
  });

  let aviao: CoordTile;
  if (top.length > 0) {
    aviao = top[Math.floor(rng() * top.length)];
  } else if (candidatos.length > 0) {
    aviao = { x: candidatos[0].x, y: candidatos[0].y };
  } else {
    // Fallback extremo: tile andável mais distante do spawn
    let melhor: CoordTile = { x: Math.floor(cx), y: Math.floor(cy) };
    let maxD = -1;
    for (let y = 3; y < tam - 3; y += 2) {
      for (let x = 3; x < tam - 3; x += 2) {
        if (!ehTileTerraAndavel(mapa, x, y)) continue;
        const d = Math.hypot(x - spawn.x, y - spawn.y);
        if (d > maxD && Math.hypot(x - torre.x, y - torre.y) >= 6) {
          maxD = d;
          melhor = { x, y };
        }
      }
    }
    aviao = melhor;
  }

  return {
    aviao: { x: aviao.x, y: aviao.y },
    rotacaoAviao: rng() * Math.PI * 2,
  };
}

function criarAnimal(
  id: string,
  tipo: TipoFauna,
  x: number,
  y: number,
  temp: number,
  rng: () => number,
  biomaTerritorio?: number,
): EntidadeFauna {
  const info = INFO_FAUNA[tipo];
  let corHex = info.cor;
  if (tipo === 'coelho' && temp <= TEMP_MAX_NEVE) corHex = '#ece8e1';
  else if (tipo === 'raposa' && temp <= TEMP_MAX_NEVE) corHex = '#e6e2dc';
  else if (tipo === 'peixe_mar' && temp >= 0.72) corHex = '#62e0d4';
  const escala =
    tipo === 'urso'
      ? 1.02 + rng() * 0.14
      : tipo === 'leao' || tipo === 'onca'
        ? 0.94 + rng() * 0.14
        : tipo === 'crocodilo'
          ? 0.96 + rng() * 0.16
          : 0.88 + rng() * 0.24;
  const ehPred = tipo === 'leao' || tipo === 'onca' || tipo === 'crocodilo' || tipo === 'urso';
  return {
    id,
    tipo,
    nome: info.nome,
    x,
    y,
    ehAgua: info.ehAgua,
    rotacao: rng() * Math.PI * 2,
    escala,
    corHex,
    ...(ehPred
      ? {
          biomaTerritorio,
          agressivo: true,
          emPerseguicao: false,
          acumuladorPasso: 0,
        }
      : {}),
  };
}

/**
 * Distribui animais silvestres, predadores territoriais e cardumes de forma determinística
 * respeitando vegetação, bioma, temperatura, costa marítima e rios/lagoas.
 */
export function gerarFauna(
  mapa: ResultadoGeracaoWorker,
  spawn: CoordTile,
  barco: CoordTile,
  pois: PontoInteresse[],
  extrasOcupados: CoordTile[] = [],
): EntidadeFauna[] {
  const tam = mapa.tamanho;
  const rng = mulberry32(hashSeed(`${mapa.parametros.seed}::fauna-v1`));
  const fauna: EntidadeFauna[] = [];
  const ocupados = new Set<number>();
  ocupados.add(spawn.y * tam + spawn.x);
  ocupados.add(barco.y * tam + barco.x);
  for (const ex of extrasOcupados) {
    ocupados.add(ex.y * tam + ex.x);
  }
  for (const p of pois) {
    if (!p.coletado) ocupados.add(p.y * tam + p.x);
  }

  const poolPeixeMar: CoordTile[] = [];
  const poolPeixeRio: CoordTile[] = [];
  const poolCoelho: CoordTile[] = [];
  const poolCervo: CoordTile[] = [];
  const poolJavali: CoordTile[] = [];
  const poolRaposa: CoordTile[] = [];
  const poolsPorBioma = new Map<number, CoordTile[]>();
  const poolsPantanoCroc: CoordTile[] = [];

  for (let y = 2; y < tam - 2; y++) {
    for (let x = 2; x < tam - 2; x++) {
      const i = y * tam + x;
      if (ocupados.has(i)) continue;
      const ta = mapa.tipoAgua[i];
      const def = LISTA_TILES[mapa.tile[i]];
      const bioma = mapa.bioma[i];

      if (ta !== AGUA_NENHUMA) {
        if (!temVizinhoAndavel(mapa, x, y)) continue;
        if (ta === AGUA_MAR || ta === AGUA_FOZ) {
          if (def.id !== 'mar_profundo' && def.id !== 'poca_de_mare') {
            poolPeixeMar.push({ x, y });
          }
        } else if (ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS) {
          if (def.id !== 'rio_congelado' && def.id !== 'cachoeira_topo') {
            poolPeixeRio.push({ x, y });
          }
        }
        continue;
      }

      if (bioma === 5 && (def.andavel || def.camadaAgua === 'pantano')) {
        if (def.id !== 'agua_escura_profunda') {
          poolsPantanoCroc.push({ x, y });
        }
      }

      if (!def.andavel) continue;
      let listaBioma = poolsPorBioma.get(bioma);
      if (!listaBioma) {
        listaBioma = [];
        poolsPorBioma.set(bioma, listaBioma);
      }
      listaBioma.push({ x, y });

      const veg = mapa.vegetacao[i];
      const temp = mapa.temperatura[i];
      const tid = def.id;

      const ehFloresta =
        tid.includes('floresta') ||
        tid.includes('bosque') ||
        tid.includes('mata_ciliar') ||
        tid.includes('clareira') ||
        veg >= 0.52;
      const ehSelvaOuPantano =
        bioma === 1 ||
        bioma === 2 ||
        bioma === 5 ||
        tid.includes('selva') ||
        tid.includes('pantano') ||
        tid.includes('bambu') ||
        tid.includes('grama_alta') ||
        tid.includes('moita_densa') ||
        tid.includes('acacia');
      const ehCampoAberto =
        veg >= 0.14 &&
        def.categoria !== 'Rocha' &&
        def.categoria !== 'Areia' &&
        !tid.includes('areia') &&
        !tid.includes('duna') &&
        !tid.includes('lama');

      if (ehFloresta && temp > 0.24) poolCervo.push({ x, y });
      if (ehSelvaOuPantano && veg >= 0.3 && temp >= 0.34) poolJavali.push({ x, y });
      if ((temp <= 0.56 || bioma === 6 || bioma === 0) && veg >= 0.18 && def.categoria !== 'Areia') {
        poolRaposa.push({ x, y });
      }
      if (ehCampoAberto) poolCoelho.push({ x, y });
    }
  }

  let seq = 1;
  const podeColocar = (x: number, y: number, tipo: TipoFauna, minMesmo: number, minOutro: number) => {
    const idx = y * tam + x;
    if (ocupados.has(idx)) return false;
    for (const f of fauna) {
      const d = Math.hypot(x - f.x, y - f.y);
      if (d < (f.tipo === tipo ? minMesmo : minOutro)) return false;
    }
    return true;
  };

  const adicionar = (tipo: TipoFauna, pt: CoordTile, biomaTerritorio?: number) => {
    const idx = pt.y * tam + pt.x;
    ocupados.add(idx);
    fauna.push(criarAnimal(`fauna-${seq++}`, tipo, pt.x, pt.y, mapa.temperatura[idx], rng, biomaTerritorio));
  };

  const embaralharAmostra = (pool: CoordTile[]): CoordTile[] => {
    const copia = pool.slice();
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copia[i];
      copia[i] = copia[j];
      copia[j] = tmp;
    }
    return copia;
  };

  const tentarPerto = (
    tipo: TipoFauna,
    pool: CoordTile[],
    alvo: number,
    distMin: number,
    distMax: number,
    minMesmo: number,
  ) => {
    if (pool.length === 0) return;
    const perto = pool.filter((p) => {
      const d = Math.hypot(p.x - spawn.x, p.y - spawn.y);
      return d >= distMin && d <= distMax;
    });
    const ord = embaralharAmostra(perto);
    let colocados = 0;
    for (const pt of ord) {
      if (colocados >= alvo) break;
      if (!podeColocar(pt.x, pt.y, tipo, minMesmo, 3)) continue;
      adicionar(tipo, pt);
      colocados++;
    }
  };

  const preencher = (tipo: TipoFauna, pool: CoordTile[], alvo: number, minMesmo: number) => {
    if (pool.length === 0) return;
    let colocados = 0;
    const tentativas = Math.min(pool.length * 2, Math.max(400, alvo * 60));
    for (let t = 0; t < tentativas && colocados < alvo; t++) {
      const pt = pool[Math.floor(rng() * pool.length)];
      if (Math.hypot(pt.x - spawn.x, pt.y - spawn.y) < 3.5) continue;
      if (!podeColocar(pt.x, pt.y, tipo, minMesmo, 4)) continue;
      adicionar(tipo, pt);
      colocados++;
    }
  };

  // Garante cardumes costeiros e animais silvestres visíveis perto do ponto inicial
  tentarPerto('peixe_mar', poolPeixeMar, 3, 2, 14, 3);
  const poolTerraPerto = [...poolCoelho, ...poolCervo, ...poolRaposa, ...poolJavali];
  tentarPerto('coelho', poolCoelho.length ? poolCoelho : poolTerraPerto, 2, 3.5, 14, 4);
  if (poolCervo.length > 0) tentarPerto('cervo', poolCervo, 1, 6, 19, 6);
  else if (poolJavali.length > 0) tentarPerto('javali', poolJavali, 1, 6, 19, 6);
  else if (poolRaposa.length > 0) tentarPerto('raposa', poolRaposa, 1, 6, 19, 6);

  // Predadores territoriais por bioma (leão, onça, crocodilo, urso)
  const escalaPred = tam === 128 ? 0.6 : tam === 512 ? 1.65 : 1.0;
  const alvoPred = Math.max(2, Math.round(4 * escalaPred));

  const escolherPoolPredador = (tipo: TipoPredador): { pool: CoordTile[]; bioma: number } => {
    const def = INFO_PREDADORES[tipo];
    if (tipo === 'crocodilo' && poolsPantanoCroc.length >= 8) {
      return { pool: poolsPantanoCroc, bioma: 5 };
    }
    const principal = poolsPorBioma.get(def.biomaPrincipal);
    if (principal && principal.length >= 12) {
      return { pool: principal, bioma: def.biomaPrincipal };
    }
    for (const fb of def.biomasFallback) {
      const lista = poolsPorBioma.get(fb);
      if (lista && lista.length >= 12) {
        return { pool: lista, bioma: fb };
      }
    }
    // Último recurso: maior bioma andável disponível
    let melhorBioma = def.biomaPrincipal;
    let melhorPool: CoordTile[] = [];
    for (const [bIdx, lista] of poolsPorBioma.entries()) {
      if (lista.length > melhorPool.length) {
        melhorPool = lista;
        melhorBioma = bIdx;
      }
    }
    return { pool: melhorPool, bioma: melhorBioma };
  };

  for (const tipoPred of TIPOS_PREDADORES) {
    const { pool, bioma } = escolherPoolPredador(tipoPred);
    if (pool.length === 0) continue;
    let colocados = 0;
    const tentativas = Math.min(pool.length * 2, Math.max(450, alvoPred * 90));
    for (let t = 0; t < tentativas && colocados < alvoPred; t++) {
      const pt = pool[Math.floor(rng() * pool.length)];
      if (Math.hypot(pt.x - spawn.x, pt.y - spawn.y) < 16) continue;
      if (!podeColocar(pt.x, pt.y, tipoPred, 15, 6)) continue;
      adicionar(tipoPred, pt, bioma);
      colocados++;
    }
  }

  const escala = tam === 128 ? 0.55 : tam === 512 ? 1.8 : 1.0;
  preencher('peixe_mar', poolPeixeMar, Math.max(10, Math.round(34 * escala)), 7);
  preencher('peixe_rio', poolPeixeRio, Math.max(8, Math.round(26 * escala)), 6);
  preencher('coelho', poolCoelho, Math.max(7, Math.round(24 * escala)), 9);
  preencher('cervo', poolCervo, Math.max(5, Math.round(18 * escala)), 12);
  preencher('javali', poolJavali, Math.max(4, Math.round(14 * escala)), 13);
  preencher('raposa', poolRaposa, Math.max(4, Math.round(12 * escala)), 14);

  return fauna;
}
