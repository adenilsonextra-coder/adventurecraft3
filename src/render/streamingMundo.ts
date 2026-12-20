/**
 * Sistema de streaming infinito por chunks (16×16) com:
 * - Pool de Web Workers (navigator.hardwareConcurrency - 1, mín 1, máx 6)
 * - Fila de prioridade ordenada por distância + alinhamento com a frente da câmera
 * - Cancelamento automático de requisições que saíram do alcance
 * - Máquina de estados explícita:
 *     NAO_GERADO -> GERANDO -> PRONTO_DADOS -> PRONTO_MALHA -> ATIVO -> DESCARREGANDO
 * - Cache LRU em memória com teto em MB (default 64 MB)
 * - Descarte explícito de GPU (`geometry.dispose()`) fora de raioRender + 2
 * - Orçamento configurável de uploads de malha por frame (default 2)
 * - LOD por distância (1 próximo, 2 médio, 4 externo com saias/skirts)
 * - Terreno macro de horizonte barato (passo 12 tiles via amostrarEnvelopeMacro)
 * - Telemetria agregada em tempo real (histograma Δ, contagens de filtros, tempos/etapa)
 */

import * as THREE from 'three';
import { LISTA_BIOMAS } from '../dados/biomas';
import { LISTA_TILES } from '../dados/tiles';
import { criarContextoGeracaoMundo, amostrarEnvelopeMacro, gerarChunk } from '../gen/geracao';
import GeradorMundoWorker from '../gen/worker.ts?worker';
import type { ContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { carregarEdicoesChunk } from '../mundo/edicoesIndexedDB';
import { hashSeed, lerp } from '../gen/ruido';
import {
  ALTURA_AGUA_MAR,
  TAMANHO_CHUNK,
  type BufferChunkAgua,
  type BufferChunkTerreno,
  type DadosChunkPuro,
  type EdicaoTileSalva,
  type EstadoChunk,
  type InfoTileInspecionado,
  type LotePropInstancias,
  type MensagemDoWorker,
  type MensagemParaWorker,
  type ParametrosGeracao,
  type ResultadoChunkWorker,
  type TemposEtapaChunk,
} from '../tipos';

export interface TelemetriaStreaming {
  chunksAtivos: number;
  chunksGerando: number;
  chunksFila: number;
  chunksLru: number;
  memoriaLruMb: number;
  geometriasVivas: number;
  tempoMedioChunkMs: number;
  histogramaDelta: number[];
  bordasTerra: number;
  bordasBarranco: number;
  tilesAlteradosAbertura: number;
  tilesAlteradosEsbeltez: number;
  tilesAlteradosEspigao: number;
  temposEtapas: TemposEtapaChunk;
}

interface EntradaChunk {
  cx: number;
  cz: number;
  chave: string;
  estado: EstadoChunk;
  lodAtual: number;
  dados: DadosChunkPuro | null;
  malhaTerreno: THREE.Mesh | null;
  malhaAgua: THREE.Mesh | null;
  malhaGrama: THREE.InstancedMesh | null;
  grupoProps: THREE.Group | null;
  propsDisposables: THREE.BufferGeometry[];
  pendenteTerreno: BufferChunkTerreno | null;
  pendenteAgua: BufferChunkAgua | null;
  pendenteProps: LotePropInstancias[] | null;
  bytesDados: number;
  ultimoAcessoMs: number;
  falhas: number;
}

interface RequisicaoFila {
  cx: number;
  cz: number;
  chave: string;
  lod: number;
  prioridade: number;
}

interface EmVoo {
  id: number;
  chave: string;
  cx: number;
  cz: number;
  lod: number;
  workerIdx: number;
}

function chaveChunk(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function estimarBytesDados(d: DadosChunkPuro): number {
  return (
    d.altitude.byteLength +
    d.lajes.byteLength +
    d.elevacao.byteLength +
    d.inclinacao.byteLength +
    d.temperatura.byteLength +
    d.umidade.byteLength +
    d.bioma.byteLength +
    d.vegetacao.byteLength +
    d.fertilidade.byteLength +
    d.pedregosidade.byteLength +
    d.fluxo.byteLength +
    d.tipoAgua.byteLength +
    d.tile.byteLength +
    d.escarpa.byteLength +
    d.fluxoDirX.byteLength +
    d.fluxoDirY.byteLength +
    d.aguaLajes.byteLength +
    d.ehNascente.byteLength +
    d.ehAnelNascente.byteLength +
    d.haloLajes.byteLength +
    d.haloElevacao.byteLength +
    d.haloAltitude.byteLength +
    d.haloTipoAgua.byteLength +
    d.haloTile.byteLength +
    d.haloAguaLajes.byteLength
  );
}

export class StreamingMundo {
  readonly grupo = new THREE.Group();
  readonly grupoTerreno = new THREE.Group();
  readonly grupoAgua = new THREE.Group();
  private meshHorizonte: THREE.Mesh | null = null;
  private matHorizonte: THREE.MeshStandardMaterial;

  private readonly matTerreno: THREE.MeshStandardMaterial;
  private readonly matAgua: THREE.ShaderMaterial;
  private readonly workers: Worker[] = [];
  private readonly workerOcupado: boolean[] = [];
  private readonly workerMorto: boolean[] = [];
  private readonly workerReqId: Array<number | null> = [];
  private fallbackAgendado = false;
  private fallbackTimer: number | null = null;
  private avisouFallback = false;

  private readonly chunks = new Map<string, EntradaChunk>();
  private readonly lruDados = new Map<string, { dados: DadosChunkPuro; bytes: number }>();
  private bytesLruTotal = 0;
  private readonly maxBytesLru = 64 * 1024 * 1024; // 64 MB

  private readonly fila: RequisicaoFila[] = [];
  private readonly filaMap = new Map<string, RequisicaoFila>();
  private readonly emVoo = new Map<number, EmVoo>();
  private readonly emVooPorChave = new Map<string, number>();
  private nextReqId = 1;

  private parametros: ParametrosGeracao | null = null;
  private seedAtual = '';
  private ctxHorizonte: ContextoGeracaoMundo | null = null;
  private ultimoHorizonteCx = Number.NaN;
  private ultimoHorizonteCz = Number.NaN;
  private ultimoCamCx = Number.NaN;
  private ultimoCamCz = Number.NaN;
  private ultimoFwdX = 0;
  private ultimoFwdZ = 0;

  private offsetMundoX = 0;
  private offsetMundoZ = 0;
  private raioRender = 10;
  private uploadsPorFrame = 2;
  private usarSombras = false;
  private geometriasVivas = 0;

  // Caixa de exclusão opcional (usada quando a janela inicial fixa já desenha os chunks centrais)
  private caixaExclusao: { cxMin: number; cxMax: number; czMin: number; czMax: number } | null = null;

  // Telemetria rolante dos chunks carregados/gerados
  private amostrasTempo = 0;
  private somaTempoMs = 0;
  private readonly somaEtapas: TemposEtapaChunk = {
    macroMs: 0, biomasMs: 0, envelopeMs: 0, alturaMs: 0, aguaMs: 0,
    tilesMs: 0, posProcMs: 0, malhaMs: 0, propsMs: 0, totalMs: 0,
  };
  private readonly histogramaDelta = new Uint32Array(8);
  private bordasTerra = 0;
  private bordasBarranco = 0;
  private tilesAlteradosAbertura = 0;
  private tilesAlteradosEsbeltez = 0;
  private tilesAlteradosEspigao = 0;

  private destruido = false;
  private readonly edicoesCache = new Map<string, EdicaoTileSalva[]>();

  constructor(
    matTerreno: THREE.MeshStandardMaterial,
    matAgua: THREE.ShaderMaterial,
    private readonly criarGrupoProps?: (
      lotes: LotePropInstancias[],
      sombras: boolean,
    ) => { grupo: THREE.Group; disposables: THREE.BufferGeometry[] },
    private readonly callbacksMundo?: {
      criarGramaChunk?: (dados: DadosChunkPuro, seedNum: number) => THREE.InstancedMesh | null;
      aoCarregarPropsChunk?: (chave: string, lotes: LotePropInstancias[], offsetX: number, offsetZ: number) => void;
      aoRemoverChunk?: (chave: string) => void;
    },
  ) {
    this.matTerreno = matTerreno;
    this.matAgua = matAgua;
    this.matHorizonte = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    });
    this.grupo.add(this.grupoTerreno);
    this.grupo.add(this.grupoAgua);

    // Inicializa pool limitado de Web Workers (mín 1, máx 3) com fallback automático
    const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 2;
    const qtdWorkers = Math.max(1, Math.min(3, cores - 1));
    for (let i = 0; i < qtdWorkers; i++) {
      try {
        const w = new GeradorMundoWorker();
        w.onmessage = (ev: MessageEvent<MensagemDoWorker>) => this.aoMensagemWorker(i, ev.data);
        w.onmessageerror = () => {
          this.desativarWorker(i, 'erro ao desserializar mensagem do worker');
        };
        w.onerror = (ev) => {
          ev.preventDefault();
          const detalhe = ev.message
            ? `${ev.message}${ev.filename ? ` (${ev.filename}:${ev.lineno})` : ''}`
            : 'falha ao carregar módulo do worker';
          this.desativarWorker(i, detalhe);
        };
        this.workers.push(w);
        this.workerOcupado.push(false);
        this.workerMorto.push(false);
        this.workerReqId.push(null);
      } catch (err) {
        this.avisarFallbackUmaVez(err instanceof Error ? err.message : 'indisponível');
        break;
      }
    }
    if (!this.temWorkerVivo()) {
      this.avisarFallbackUmaVez('nenhum worker disponível');
    }
  }

  private temWorkerVivo(): boolean {
    for (let i = 0; i < this.workers.length; i++) {
      if (!this.workerMorto[i]) return true;
    }
    return false;
  }

  private avisarFallbackUmaVez(motivo: string): void {
    if (this.avisouFallback) return;
    this.avisouFallback = true;
    console.warn(`[StreamingMundo] Usando geração na thread principal (${motivo}).`);
  }

  private desativarWorker(workerIdx: number, motivo: string): void {
    if (this.workerMorto[workerIdx]) return;
    this.workerMorto[workerIdx] = true;
    this.workerOcupado[workerIdx] = false;
    const w = this.workers[workerIdx];
    try {
      w?.terminate();
    } catch {
      // ignora erro ao encerrar worker já falho
    }
    const reqId = this.workerReqId[workerIdx];
    this.workerReqId[workerIdx] = null;
    if (reqId !== null) {
      this.tratarFalhaRequisicao(reqId, false);
    }
    if (!this.temWorkerVivo()) {
      this.avisarFallbackUmaVez(motivo);
    }
  }

  configurarMundo(
    parametros: ParametrosGeracao,
    offsetCenaX: number,
    offsetCenaZ: number,
    usarSombras: boolean,
    caixaExclusao: { cxMin: number; cxMax: number; czMin: number; czMax: number } | null = null,
  ): void {
    const mudouSeed = this.seedAtual !== parametros.seed || !this.parametros ||
      this.parametros.nivelMar !== parametros.nivelMar ||
      this.parametros.escalaRuido !== parametros.escalaRuido ||
      this.parametros.numRios !== parametros.numRios ||
      this.parametros.direcaoVento !== parametros.direcaoVento ||
      this.parametros.temperaturaGlobal !== parametros.temperaturaGlobal ||
      this.parametros.umidadeGlobal !== parametros.umidadeGlobal ||
      this.parametros.formato !== parametros.formato ||
      this.parametros.espacamentoFloresta !== parametros.espacamentoFloresta;

    this.parametros = { ...parametros };
    this.seedAtual = parametros.seed;
    this.raioRender = Math.max(4, Math.min(14, Math.round(parametros.raioRenderChunks ?? 10)));
    this.uploadsPorFrame = Math.max(1, Math.min(8, Math.round(parametros.uploadsPorFrame ?? 2)));
    this.usarSombras = usarSombras;
    this.offsetMundoX = offsetCenaX;
    this.offsetMundoZ = offsetCenaZ;
    this.caixaExclusao = caixaExclusao;
    this.grupo.position.set(offsetCenaX, 0, offsetCenaZ);

    if (mudouSeed) {
      this.limparTudo();
      this.ctxHorizonte = criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
      this.ultimoHorizonteCx = Number.NaN;
      this.ultimoHorizonteCz = Number.NaN;
    }
  }

  definirParametrosStreaming(raioRenderChunks: number, uploadsPorFrame: number, usarSombras: boolean): void {
    this.raioRender = Math.max(4, Math.min(14, Math.round(raioRenderChunks)));
    this.uploadsPorFrame = Math.max(1, Math.min(8, Math.round(uploadsPorFrame)));
    this.usarSombras = usarSombras;
    for (const c of this.chunks.values()) {
      if (c.malhaTerreno) c.malhaTerreno.castShadow = usarSombras && c.lodAtual === 1;
    }
  }

  limparTudo(): void {
    for (const c of this.chunks.values()) {
      this.descartarMalhasEntrada(c);
    }
    this.chunks.clear();
    this.lruDados.clear();
    this.bytesLruTotal = 0;
    this.fila.length = 0;
    this.filaMap.clear();
    this.emVoo.clear();
    this.emVooPorChave.clear();
    for (let i = 0; i < this.workerReqId.length; i++) this.workerReqId[i] = null;
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.fallbackAgendado = false;
    this.edicoesCache.clear();
    this.ultimoCamCx = Number.NaN;
    this.ultimoCamCz = Number.NaN;
    if (this.meshHorizonte) {
      this.grupo.remove(this.meshHorizonte);
      this.meshHorizonte.geometry.dispose();
      this.meshHorizonte = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    this.amostrasTempo = 0;
    this.somaTempoMs = 0;
    this.histogramaDelta.fill(0);
    this.bordasTerra = 0;
    this.bordasBarranco = 0;
    this.tilesAlteradosAbertura = 0;
    this.tilesAlteradosEsbeltez = 0;
    this.tilesAlteradosEspigao = 0;
    for (const k of Object.keys(this.somaEtapas) as Array<keyof TemposEtapaChunk>) {
      this.somaEtapas[k] = 0;
    }
  }

  private descartarMalhasEntrada(c: EntradaChunk, limparPendentes = true): void {
    if (c.malhaTerreno) {
      this.grupoTerreno.remove(c.malhaTerreno);
      c.malhaTerreno.geometry.dispose();
      c.malhaTerreno = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    if (c.malhaAgua) {
      this.grupoAgua.remove(c.malhaAgua);
      c.malhaAgua.geometry.dispose();
      c.malhaAgua = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    if (c.malhaGrama) {
      this.grupo.remove(c.malhaGrama);
      c.malhaGrama.geometry.dispose();
      c.malhaGrama.dispose();
      c.malhaGrama = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    if (c.grupoProps) {
      this.grupo.remove(c.grupoProps);
      c.grupoProps.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      for (let i = 0; i < c.propsDisposables.length; i++) {
        c.propsDisposables[i].dispose();
        this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
      }
      c.grupoProps = null;
      c.propsDisposables = [];
    }
    if (limparPendentes) {
      c.pendenteTerreno = null;
      c.pendenteAgua = null;
      c.pendenteProps = null;
      this.callbacksMundo?.aoRemoverChunk?.(c.chave);
    }
  }

  private inserirLru(chave: string, dados: DadosChunkPuro, bytes: number): void {
    const prev = this.lruDados.get(chave);
    if (prev) {
      this.bytesLruTotal -= prev.bytes;
      this.lruDados.delete(chave);
    }
    this.lruDados.set(chave, { dados, bytes });
    this.bytesLruTotal += bytes;
    while (this.bytesLruTotal > this.maxBytesLru && this.lruDados.size > 0) {
      const oldestKey = this.lruDados.keys().next().value;
      if (oldestKey === undefined) break;
      const old = this.lruDados.get(oldestKey);
      if (old) this.bytesLruTotal -= old.bytes;
      this.lruDados.delete(oldestKey);
    }
  }

  private aplicarEdicoesLocais(dados: DadosChunkPuro, edicoes: EdicaoTileSalva[]): void {
    if (edicoes.length === 0) return;
    for (let i = 0; i < edicoes.length; i++) {
      const e = edicoes[i];
      if (e.lx < 0 || e.lz < 0 || e.lx >= TAMANHO_CHUNK || e.lz >= TAMANHO_CHUNK) continue;
      const ci = e.lz * TAMANHO_CHUNK + e.lx;
      const hi = (e.lz + 1) * dados.dimHalo1 + (e.lx + 1);
      if (e.lajes !== undefined) {
        dados.lajes[ci] = e.lajes;
        dados.haloLajes[hi] = e.lajes;
      }
      if (e.tile !== undefined) {
        dados.tile[ci] = e.tile;
        dados.haloTile[hi] = e.tile;
      }
      if (e.tipoAgua !== undefined) {
        dados.tipoAgua[ci] = e.tipoAgua;
        dados.haloTipoAgua[hi] = e.tipoAgua;
      }
    }
  }

  private tratarFalhaRequisicao(reqId: number, contarFalha = true): void {
    const req = this.emVoo.get(reqId);
    if (!req) return;
    this.emVoo.delete(reqId);
    if (this.emVooPorChave.get(req.chave) === reqId) {
      this.emVooPorChave.delete(req.chave);
    }
    const entrada = this.chunks.get(req.chave);
    if (!entrada || entrada.estado === 'DESCARREGANDO') return;
    if (contarFalha) entrada.falhas++;
    if (entrada.falhas <= 3) {
      entrada.estado = entrada.malhaTerreno ? 'ATIVO' : 'NAO_GERADO';
    }
  }

  private aoMensagemWorker(workerIdx: number, msg: MensagemDoWorker): void {
    this.workerOcupado[workerIdx] = false;
    if (this.workerReqId[workerIdx] === msg.idRequisicao) {
      this.workerReqId[workerIdx] = null;
    }
    if (msg.tipo !== 'chunkPronto') {
      this.tratarFalhaRequisicao(msg.idRequisicao);
      return;
    }
    this.processarChunkPronto(msg.idRequisicao, msg.resultado);
  }

  private processarChunkPronto(idRequisicao: number, res: ResultadoChunkWorker): void {
    const req = this.emVoo.get(idRequisicao);
    if (!req) return; // Requisição cancelada por sair do alcance

    this.emVoo.delete(idRequisicao);
    if (this.emVooPorChave.get(req.chave) === idRequisicao) {
      this.emVooPorChave.delete(req.chave);
    }

    if (this.destruido) return;
    if (res.seed !== this.seedAtual) return;

    const entrada = this.chunks.get(req.chave);
    if (!entrada || entrada.estado === 'DESCARREGANDO') return;
    entrada.falhas = 0;

    // Aplica edições do jogador carregadas do IndexedDB (nunca terreno procedural)
    const edits = this.edicoesCache.get(req.chave);
    if (edits && edits.length > 0) {
      this.aplicarEdicoesLocais(res.dados, edits);
    }

    const bytes = estimarBytesDados(res.dados);
    entrada.dados = res.dados;
    entrada.bytesDados = bytes;
    entrada.lodAtual = res.lod;
    entrada.estado = 'PRONTO_DADOS';
    entrada.pendenteTerreno = res.malhaTerreno;
    entrada.pendenteAgua = res.malhaAgua;
    entrada.pendenteProps = res.lotesProps;
    entrada.ultimoAcessoMs = performance.now();
    entrada.estado = 'PRONTO_MALHA';
    this.inserirLru(req.chave, res.dados, bytes);

    // Acumula telemetria de geração
    const est = res.dados.estatisticas;
    this.amostrasTempo++;
    this.somaTempoMs += est.tempos.totalMs;
    this.somaEtapas.macroMs += est.tempos.macroMs;
    this.somaEtapas.biomasMs += est.tempos.biomasMs;
    this.somaEtapas.envelopeMs += est.tempos.envelopeMs;
    this.somaEtapas.alturaMs += est.tempos.alturaMs;
    this.somaEtapas.aguaMs += est.tempos.aguaMs;
    this.somaEtapas.tilesMs += est.tempos.tilesMs;
    this.somaEtapas.posProcMs += est.tempos.posProcMs;
    this.somaEtapas.malhaMs += est.tempos.malhaMs;
    this.somaEtapas.propsMs += est.tempos.propsMs;
    this.somaEtapas.totalMs += est.tempos.totalMs;
    for (let b = 0; b < 8; b++) this.histogramaDelta[b] += est.histogramaDelta[b];
    this.bordasTerra += est.bordasTerra;
    this.bordasBarranco += est.bordasBarranco;
    this.tilesAlteradosAbertura += est.tilesAlteradosAbertura;
    this.tilesAlteradosEsbeltez += est.tilesAlteradosEsbeltez;
    this.tilesAlteradosEspigao += est.tilesAlteradosEspigao;
  }

  private dentroExclusao(cx: number, cz: number): boolean {
    const ex = this.caixaExclusao;
    if (!ex) return false;
    return cx >= ex.cxMin && cx <= ex.cxMax && cz >= ex.czMin && cz <= ex.czMax;
  }

  /**
   * Atualiza o streaming por frame com base na posição e direção da câmera em coordenadas de cena.
   */
  atualizar(cenaCamX: number, cenaCamZ: number, fwdX: number, fwdZ: number): void {
    if (!this.parametros || this.destruido) return;

    const mundoX = cenaCamX - this.offsetMundoX;
    const mundoZ = cenaCamZ - this.offsetMundoZ;
    const camCx = Math.floor(mundoX / TAMANHO_CHUNK);
    const camCz = Math.floor(mundoZ / TAMANHO_CHUNK);
    const raioGen = this.raioRender + 2;
    const raioDescarteSq = (raioGen + 0.6) * (raioGen + 0.6);

    const flen = Math.hypot(fwdX, fwdZ) || 1;
    const fnx = fwdX / flen;
    const fnz = fwdZ / flen;
    const mudouCelula = camCx !== this.ultimoCamCx || camCz !== this.ultimoCamCz;
    const mudouDirecao = fnx * this.ultimoFwdX + fnz * this.ultimoFwdZ < 0.94;
    const recalcularFila = mudouCelula || mudouDirecao;
    if (recalcularFila) {
      this.ultimoCamCx = camCx;
      this.ultimoCamCz = camCz;
      this.ultimoFwdX = fnx;
      this.ultimoFwdZ = fnz;
    }

    const calcularPrioridade = (dx: number, dz: number, dist: number, lod: number): number => {
      const dirDot = dist > 0.5 ? (dx * fnx + dz * fnz) / dist : 1;
      const bonusFrente = dirDot * 2.5;
      const bonusLod = lod === 1 ? 0 : lod === 2 ? 1.5 : 3.0;
      return dist - bonusFrente + bonusLod;
    };

    // 1. Agenda chunks ausentes ou que mudaram de LOD dentro do raio de geração
    //    (e atualiza imediatamente LOD/prioridade de chunks que ainda estão na fila)
    const limLod1 = this.raioRender * 0.62;
    const limLod2 = this.raioRender * 0.88;
    const histereseLod = 0.75;

    for (let dz = -raioGen; dz <= raioGen; dz++) {
      for (let dx = -raioGen; dx <= raioGen; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > raioDescarteSq) continue;
        const cx = camCx + dx;
        const cz = camCz + dz;
        if (this.dentroExclusao(cx, cz)) continue;

        const dist = Math.sqrt(d2);
        const chave = chaveChunk(cx, cz);
        let entrada = this.chunks.get(chave);

        if (!entrada) {
          entrada = {
            cx,
            cz,
            chave,
            estado: 'NAO_GERADO',
            lodAtual: 0,
            dados: null,
            malhaTerreno: null,
            malhaAgua: null,
            malhaGrama: null,
            grupoProps: null,
            propsDisposables: [],
            pendenteTerreno: null,
            pendenteAgua: null,
            pendenteProps: null,
            bytesDados: 0,
            ultimoAcessoMs: performance.now(),
            falhas: 0,
          };
          this.chunks.set(chave, entrada);
          // Pré-carrega edições salvas do IndexedDB de forma assíncrona (não bloqueante)
          void carregarEdicoesChunk(this.seedAtual, cx, cz).then((edits) => {
            if (edits.length > 0 && !this.destruido) {
              this.edicoesCache.set(chave, edits);
            }
          });
        }

        // LOD por distância com pequena histerese ao reduzir detalhe (evita thrashing em bordas)
        let lodAlvo: number;
        if (dist <= limLod1) {
          lodAlvo = 1;
        } else if (entrada.lodAtual === 1 && dist <= limLod1 + histereseLod) {
          lodAlvo = 1;
        } else if (dist <= limLod2) {
          lodAlvo = 2;
        } else if (entrada.lodAtual === 2 && dist <= limLod2 + histereseLod) {
          lodAlvo = 2;
        } else {
          lodAlvo = 4;
        }

        const itemFila = this.filaMap.get(chave);
        if (itemFila) {
          if (lodAlvo < itemFila.lod || recalcularFila) {
            itemFila.lod = lodAlvo;
            itemFila.prioridade = calcularPrioridade(dx, dz, dist, lodAlvo);
          }
          continue;
        }

        const precisaGerar =
          entrada.falhas <= 3 &&
          (entrada.estado === 'NAO_GERADO' ||
            (entrada.estado === 'ATIVO' && entrada.lodAtual !== lodAlvo));

        if (precisaGerar && !this.emVooPorChave.has(chave)) {
          const item: RequisicaoFila = {
            cx,
            cz,
            chave,
            lod: lodAlvo,
            prioridade: calcularPrioridade(dx, dz, dist, lodAlvo),
          };
          this.fila.push(item);
          this.filaMap.set(chave, item);
        }
      }
    }

    // 2. Cancela requisições fora do alcance e descarrega chunks antigos com dispose()
    for (let i = this.fila.length - 1; i >= 0; i--) {
      const item = this.fila[i];
      const dx = item.cx - camCx;
      const dz = item.cz - camCz;
      if (dx * dx + dz * dz > raioDescarteSq || this.dentroExclusao(item.cx, item.cz)) {
        this.filaMap.delete(item.chave);
        this.fila.splice(i, 1);
      } else if (recalcularFila) {
        item.prioridade = calcularPrioridade(dx, dz, Math.hypot(dx, dz), item.lod);
      }
    }

    for (const [id, v] of this.emVoo.entries()) {
      const dx = v.cx - camCx;
      const dz = v.cz - camCz;
      if (dx * dx + dz * dz > (raioGen + 2) ** 2) {
        this.emVoo.delete(id);
        this.emVooPorChave.delete(v.chave);
      }
    }

    for (const [chave, entrada] of this.chunks.entries()) {
      const dx = entrada.cx - camCx;
      const dz = entrada.cz - camCz;
      if (dx * dx + dz * dz > (raioGen + 1.5) ** 2 || this.dentroExclusao(entrada.cx, entrada.cz)) {
        entrada.estado = 'DESCARREGANDO';
        this.descartarMalhasEntrada(entrada);
        this.chunks.delete(chave);
      }
    }

    // 3. Ordena fila e despacha para workers livres (ou fallback assíncrono na thread principal)
    if (this.fila.length > 1) {
      this.fila.sort((a, b) => a.prioridade - b.prioridade);
    }

    if (this.temWorkerVivo()) {
      for (let wi = 0; wi < this.workers.length && this.fila.length > 0; wi++) {
        if (this.workerMorto[wi] || this.workerOcupado[wi]) continue;
        const prox = this.fila.shift()!;
        this.filaMap.delete(prox.chave);
        const entrada = this.chunks.get(prox.chave);
        if (!entrada || entrada.estado === 'DESCARREGANDO') continue;

        const id = this.nextReqId++;
        this.workerOcupado[wi] = true;
        this.workerReqId[wi] = id;
        this.emVoo.set(id, { id, chave: prox.chave, cx: prox.cx, cz: prox.cz, lod: prox.lod, workerIdx: wi });
        this.emVooPorChave.set(prox.chave, id);
        entrada.estado = 'GERANDO';

        const msg: MensagemParaWorker = {
          tipo: 'gerarChunk',
          idRequisicao: id,
          cx: prox.cx,
          cz: prox.cz,
          seed: this.seedAtual,
          lod: prox.lod,
          parametros: this.parametros,
        };
        try {
          this.workers[wi].postMessage(msg);
        } catch (err) {
          this.desativarWorker(wi, err instanceof Error ? err.message : 'erro ao enviar mensagem');
        }
      }
    } else if (this.fila.length > 0 && !this.fallbackAgendado) {
      const prox = this.fila.shift()!;
      this.filaMap.delete(prox.chave);
      const entrada = this.chunks.get(prox.chave);
      if (entrada && entrada.estado !== 'DESCARREGANDO') {
        const id = this.nextReqId++;
        const paramsSnap = this.parametros;
        const seedSnap = this.seedAtual;
        const ctxSnap = this.ctxHorizonte ?? undefined;
        this.emVoo.set(id, { id, chave: prox.chave, cx: prox.cx, cz: prox.cz, lod: prox.lod, workerIdx: -1 });
        this.emVooPorChave.set(prox.chave, id);
        entrada.estado = 'GERANDO';
        this.fallbackAgendado = true;
        this.fallbackTimer = window.setTimeout(() => {
          this.fallbackAgendado = false;
          this.fallbackTimer = null;
          if (this.destruido || seedSnap !== this.seedAtual) {
            this.emVoo.delete(id);
            if (this.emVooPorChave.get(prox.chave) === id) {
              this.emVooPorChave.delete(prox.chave);
            }
            return;
          }
          try {
            const res = gerarChunk(prox.cx, prox.cz, seedSnap, prox.lod, paramsSnap, ctxSnap);
            this.processarChunkPronto(id, res);
          } catch (err) {
            console.warn('[StreamingMundo] Falha ao gerar chunk:', err);
            this.tratarFalhaRequisicao(id);
          }
        }, 0);
      }
    }

    // 4. Upload para GPU priorizando chunks mais próximos / à frente da câmera
    const prontos: Array<{ entrada: EntradaChunk; dist: number; prio: number }> = [];
    for (const entrada of this.chunks.values()) {
      if (entrada.estado !== 'PRONTO_MALHA') continue;
      const dx = entrada.cx - camCx;
      const dz = entrada.cz - camCz;
      const dist = Math.hypot(dx, dz);
      prontos.push({
        entrada,
        dist,
        prio: calcularPrioridade(dx, dz, dist, entrada.lodAtual),
      });
    }
    if (prontos.length > 1) {
      prontos.sort((a, b) => a.prio - b.prio);
    }

    let uploads = 0;
    for (let i = 0; i < prontos.length; i++) {
      const { entrada, dist } = prontos[i];
      // Respeita o orçamento por frame, mas libera chunks colados ao jogador para evitar buracos
      const urgenteProximo = dist <= 2.5 && uploads < this.uploadsPorFrame + 4;
      if (uploads >= this.uploadsPorFrame && !urgenteProximo) break;

      // Remove malhas antigas (ex.: troca de LOD), mas preserva os buffers pendentes para upload logo abaixo
      this.descartarMalhasEntrada(entrada, false);

      if (entrada.pendenteTerreno) {
        const c = entrada.pendenteTerreno;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(c.positions, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(c.normals, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(c.uvs, 2));
        geo.setAttribute('color', new THREE.BufferAttribute(c.colors, 3));
        geo.setIndex(new THREE.BufferAttribute(c.indices, 1));
        const x0 = c.cx * TAMANHO_CHUNK;
        const z0 = c.cz * TAMANHO_CHUNK;
        geo.boundingBox = new THREE.Box3(
          new THREE.Vector3(x0, c.minY, z0),
          new THREE.Vector3(x0 + TAMANHO_CHUNK, c.maxY, z0 + TAMANHO_CHUNK),
        );
        geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
        const mesh = new THREE.Mesh(geo, this.matTerreno);
        mesh.castShadow = this.usarSombras && entrada.lodAtual === 1;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
        entrada.malhaTerreno = mesh;
        this.grupoTerreno.add(mesh);
        this.geometriasVivas++;
      }

      if (entrada.pendenteAgua) {
        const w = entrada.pendenteAgua;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(w.positions, 3));
        geo.setAttribute('aTipo', new THREE.BufferAttribute(w.tipos, 1));
        geo.setAttribute('aProfundidade', new THREE.BufferAttribute(w.profundidades, 1));
        geo.setAttribute('aFluxo', new THREE.BufferAttribute(w.fluxos, 2));
        geo.setAttribute('aEspuma', new THREE.BufferAttribute(w.espumas, 1));
        geo.setIndex(new THREE.BufferAttribute(w.indices, 1));
        const x0 = w.cx * TAMANHO_CHUNK;
        const z0 = w.cz * TAMANHO_CHUNK;
        geo.boundingBox = new THREE.Box3(
          new THREE.Vector3(x0, w.minY - 0.2, z0),
          new THREE.Vector3(x0 + TAMANHO_CHUNK, w.maxY + 0.2, z0 + TAMANHO_CHUNK),
        );
        geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
        const mesh = new THREE.Mesh(geo, this.matAgua);
        mesh.renderOrder = 1;
        mesh.frustumCulled = true;
        entrada.malhaAgua = mesh;
        this.grupoAgua.add(mesh);
        this.geometriasVivas++;
      }

      if (entrada.pendenteProps && entrada.pendenteProps.length > 0) {
        this.callbacksMundo?.aoCarregarPropsChunk?.(
          entrada.chave,
          entrada.pendenteProps,
          this.offsetMundoX,
          this.offsetMundoZ,
        );
        if (this.criarGrupoProps) {
          const resProps = this.criarGrupoProps(entrada.pendenteProps, this.usarSombras);
          entrada.grupoProps = resProps.grupo;
          entrada.propsDisposables = resProps.disposables;
          this.grupo.add(resProps.grupo);
          this.geometriasVivas += resProps.disposables.length;
        }
      } else {
        this.callbacksMundo?.aoRemoverChunk?.(entrada.chave);
      }

      if (entrada.lodAtual === 1 && entrada.dados && this.callbacksMundo?.criarGramaChunk) {
        const meshGrama = this.callbacksMundo.criarGramaChunk(
          entrada.dados,
          hashSeed(this.seedAtual) ^ 0x51a7c3d1,
        );
        if (meshGrama) {
          entrada.malhaGrama = meshGrama;
          this.grupo.add(meshGrama);
          this.geometriasVivas++;
        }
      }

      entrada.pendenteTerreno = null;
      entrada.pendenteAgua = null;
      entrada.pendenteProps = null;
      entrada.estado = 'ATIVO';
      uploads++;
    }

    // 5. Atualiza malha macro de horizonte (amostragem barata a cada 16 tiles, usando só E(x,z))
    if (
      !Number.isFinite(this.ultimoHorizonteCx) ||
      Math.hypot(camCx - this.ultimoHorizonteCx, camCz - this.ultimoHorizonteCz) >= 2
    ) {
      this.ultimoHorizonteCx = camCx;
      this.ultimoHorizonteCz = camCz;
      this.reconstruirHorizonte(camCx * TAMANHO_CHUNK, camCz * TAMANHO_CHUNK);
    }
  }

  private reconstruirHorizonte(centroX: number, centroZ: number): void {
    if (!this.parametros || !this.ctxHorizonte) return;
    if (this.meshHorizonte) {
      this.grupo.remove(this.meshHorizonte);
      this.meshHorizonte.geometry.dispose();
      this.meshHorizonte = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }

    const passo = 16;
    const raioTiles = 560;
    const internoMin = (this.raioRender + 1.0) * TAMANHO_CHUNK;
    const lado = Math.floor((raioTiles * 2) / passo);
    const baseX = Math.floor((centroX - raioTiles) / passo) * passo;
    const baseZ = Math.floor((centroZ - raioTiles) / passo) * passo;

    const verts = (lado + 1) * (lado + 1);
    const pos = new Float32Array(verts * 3);
    const col = new Float32Array(verts * 3);
    const coresBioma = new THREE.Color();

    for (let gz = 0; gz <= lado; gz++) {
      const wz = baseZ + gz * passo;
      for (let gx = 0; gx <= lado; gx++) {
        const wx = baseX + gx * passo;
        const idx = gz * (lado + 1) + gx;
        const am = amostrarEnvelopeMacro(wx, wz, this.ctxHorizonte, this.parametros);
        pos[idx * 3] = wx;
        pos[idx * 3 + 1] = am.ehTerra ? am.alturaBlocos : ALTURA_AGUA_MAR - 0.8;
        pos[idx * 3 + 2] = wz;

        if (!am.ehTerra) {
          coresBioma.set('#1f5a7a');
        } else if (am.alturaBlocos >= 56) {
          coresBioma.set('#d8e2eb');
        } else if (am.alturaBlocos >= 32) {
          coresBioma.set('#6d6a7c');
        } else {
          const b = LISTA_BIOMAS[am.biomaDom];
          coresBioma.set(b ? b.corMapa : '#5a7f4c');
        }
        const fAlt = am.ehTerra ? lerp(0.84, 1.08, Math.min(1, am.alturaBlocos / 70)) : 0.9;
        col[idx * 3] = coresBioma.r * fAlt;
        col[idx * 3 + 1] = coresBioma.g * fAlt;
        col[idx * 3 + 2] = coresBioma.b * fAlt;
      }
    }

    const idxArr: number[] = [];
    for (let gz = 0; gz < lado; gz++) {
      const wz = baseZ + (gz + 0.5) * passo;
      for (let gx = 0; gx < lado; gx++) {
        const wx = baseX + (gx + 0.5) * passo;
        if (Math.hypot(wx - centroX, wz - centroZ) < internoMin) continue;
        const a = gz * (lado + 1) + gx;
        const b = a + 1;
        const c = a + (lado + 1);
        const d = c + 1;
        // Só desenha se houver terra acima do mar para não cobrir o oceano animado
        if (pos[a * 3 + 1] < 0 && pos[b * 3 + 1] < 0 && pos[c * 3 + 1] < 0 && pos[d * 3 + 1] < 0) continue;
        idxArr.push(a, c, b, b, c, d);
      }
    }

    if (idxArr.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idxArr);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    this.meshHorizonte = new THREE.Mesh(geo, this.matHorizonte);
    this.meshHorizonte.frustumCulled = false;
    this.grupo.add(this.meshHorizonte);
    this.geometriasVivas++;
  }

  /** Consulta informações de um tile em qualquer chunk carregado no LRU/ativos. */
  obterInfoTileGlobal(gx: number, gz: number): InfoTileInspecionado | null {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (!dados) return null;
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    const tDef = LISTA_TILES[dados.tile[i]];
    const bDef = LISTA_BIOMAS[dados.bioma[i]];
    return {
      x: gx,
      y: gz,
      tileId: tDef.id,
      tileNome: tDef.nome,
      tileCor: tDef.cor,
      andavel: tDef.andavel,
      ehAgua: Boolean(tDef.ehAgua || dados.tipoAgua[i] !== 0),
      biomaId: bDef.id,
      biomaNome: dados.tipoAgua[i] === 1 ? 'Oceano' : bDef.nome,
      biomaCor: dados.tipoAgua[i] === 1 ? tDef.cor : bDef.corMapa,
      altitude: dados.altitude[i],
      lajes: dados.lajes[i],
      elevacao: dados.elevacao[i],
      inclinacao: dados.inclinacao[i],
      temperatura: dados.temperatura[i],
      umidade: dados.umidade[i],
      vegetacao: dados.vegetacao[i],
      fertilidade: dados.fertilidade[i],
      pedregosidade: dados.pedregosidade[i],
      fluxo: dados.fluxo[i],
    };
  }

  /** Retorna a elevação em coordenadas globais de tile a partir dos chunks carregados/LRU. */
  obterElevacaoGlobal(gx: number, gz: number): number | null {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (!dados) return null;
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    return dados.elevacao[lz * TAMANHO_CHUNK + lx];
  }

  /** Retorna elevação bilinear suave em coordenadas globais de mundo (com fallback macro). */
  obterElevacaoInterpoladaGlobal(mundoX: number, mundoZ: number): number | null {
    const gx0 = Math.floor(mundoX);
    const gz0 = Math.floor(mundoZ);
    const h00 = this.obterElevacaoGlobal(gx0, gz0);
    if (h00 !== null) {
      const fx = mundoX - gx0;
      const fz = mundoZ - gz0;
      const h10 = this.obterElevacaoGlobal(gx0 + 1, gz0) ?? h00;
      const h01 = this.obterElevacaoGlobal(gx0, gz0 + 1) ?? h00;
      const h11 = this.obterElevacaoGlobal(gx0 + 1, gz0 + 1) ?? h00;
      const top = h00 + (h10 - h00) * fx;
      const bot = h01 + (h11 - h01) * fx;
      return top + (bot - top) * fz;
    }
    if (this.ctxHorizonte && this.parametros) {
      const am = amostrarEnvelopeMacro(mundoX, mundoZ, this.ctxHorizonte, this.parametros);
      return am.ehTerra ? am.alturaBlocos : ALTURA_AGUA_MAR;
    }
    return null;
  }

  obterTelemetria(): TelemetriaStreaming {
    let ativos = 0;
    for (const c of this.chunks.values()) {
      if (c.estado === 'ATIVO') ativos++;
    }
    const inv = this.amostrasTempo > 0 ? 1 / this.amostrasTempo : 0;
    return {
      chunksAtivos: ativos,
      chunksGerando: this.emVoo.size,
      chunksFila: this.fila.length,
      chunksLru: this.lruDados.size,
      memoriaLruMb: Number((this.bytesLruTotal / (1024 * 1024)).toFixed(2)),
      geometriasVivas: this.geometriasVivas,
      tempoMedioChunkMs: Number((this.somaTempoMs * inv).toFixed(2)),
      histogramaDelta: Array.from(this.histogramaDelta),
      bordasTerra: this.bordasTerra,
      bordasBarranco: this.bordasBarranco,
      tilesAlteradosAbertura: this.tilesAlteradosAbertura,
      tilesAlteradosEsbeltez: this.tilesAlteradosEsbeltez,
      tilesAlteradosEspigao: this.tilesAlteradosEspigao,
      temposEtapas: {
        macroMs: Number((this.somaEtapas.macroMs * inv).toFixed(2)),
        biomasMs: Number((this.somaEtapas.biomasMs * inv).toFixed(2)),
        envelopeMs: Number((this.somaEtapas.envelopeMs * inv).toFixed(2)),
        alturaMs: Number((this.somaEtapas.alturaMs * inv).toFixed(2)),
        aguaMs: Number((this.somaEtapas.aguaMs * inv).toFixed(2)),
        tilesMs: Number((this.somaEtapas.tilesMs * inv).toFixed(2)),
        posProcMs: Number((this.somaEtapas.posProcMs * inv).toFixed(2)),
        malhaMs: Number((this.somaEtapas.malhaMs * inv).toFixed(2)),
        propsMs: Number((this.somaEtapas.propsMs * inv).toFixed(2)),
        totalMs: Number((this.somaEtapas.totalMs * inv).toFixed(2)),
      },
    };
  }

  dispose(): void {
    this.destruido = true;
    this.limparTudo();
    for (const w of this.workers) {
      try {
        w.terminate();
      } catch {
        // ignora erro ao encerrar worker
      }
    }
    this.workers.length = 0;
    this.workerMorto.length = 0;
    this.workerOcupado.length = 0;
    this.workerReqId.length = 0;
    this.matHorizonte.dispose();
  }
}
