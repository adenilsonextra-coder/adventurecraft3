import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { preencherMapaCoresModo } from './gen/paletasDebug';
import { gerarIlhaCompleta } from './gen/geracao';
import GeradorMundoWorker from './gen/worker.ts?worker';
import { gerarMundoJogo } from './jogo/gerarMundoJogo';
import {
  calcularZonasChuva,
  carregarSave,
  criarEstadoInicial,
  recursosDoTile,
  salvarPartida,
} from './jogo/logicaJogo';
import { LISTA_TILES } from './dados/tiles';
import {
  RAIO_ZONA_RESGATE,
  type EstadoSobrevivencia,
  type MundoJogoGerado,
} from './jogo/tiposJogo';
import { EngineIlha } from './render/engine';
import {
  ModoVisualizacao,
  PARAMETROS_PADRAO,
  type InfoTileInspecionado,
  type MensagemDoWorker,
  type ParametrosGeracao,
  type QualidadeGrafica,
  type ResultadoGeracaoWorker,
} from './tipos';
import { BarraEnergia } from './ui/BarraEnergia';
import { BarraModos } from './ui/BarraModos';
import { BarraProgresso } from './ui/BarraProgresso';
import { DebugTerrenoOverlay } from './ui/DebugTerrenoOverlay';
import { InspetorTile, type RecursoTileInspecionado } from './ui/InspetorTile';
import { Minimapa, type HandleMinimapa, type MarcadoresMinimapa } from './ui/Minimapa';
import { PainelControle } from './ui/PainelControle';
import type { TelemetriaStreaming } from './render/streamingMundo';

const PREFIXOS_SEED = [
  'tropico',
  'cordilheira',
  'arquipelago',
  'lagoa',
  'canion',
  'serra',
  'neblina',
  'brisa',
  'recife',
  'floresta',
];

function sortearSeed(): string {
  const p = PREFIXOS_SEED[Math.floor(Math.random() * PREFIXOS_SEED.length)];
  const n = Math.floor(100 + Math.random() * 899);
  return `${p}-${n}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EngineIlha | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const minimapRef = useRef<HandleMinimapa | null>(null);
  const reqIdRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);
  const continuarAposSaveRef = useRef<EstadoSobrevivencia | null>(null);

  const [parametros, setParametros] = useState<ParametrosGeracao>(() => {
    const save = carregarSave();
    return save ? { ...PARAMETROS_PADRAO, ...save.parametros } : { ...PARAMETROS_PADRAO };
  });
  const [mapa, setMapa] = useState<ResultadoGeracaoWorker | null>(null);
  const [mundoJogo, setMundoJogo] = useState<MundoJogoGerado | null>(null);
  const [estadoJogo, setEstadoJogo] = useState<EstadoSobrevivencia | null>(null);
  const [modoJogo, setModoJogo] = useState(false);

  const [gerando, setGerando] = useState(true);
  const [progresso, setProgresso] = useState(0.05);
  const [etapa, setEtapa] = useState('Iniciando gerador de blocos...');
  const [erro, setErro] = useState<string | null>(null);
  const [contextoPerdido, setContextoPerdido] = useState(false);

  const [painelAberto, setPainelAberto] = useState(true);
  const [modoVis, setModoVis] = useState<ModoVisualizacao>(ModoVisualizacao.TilesFinais);
  const [qualidade, setQualidade] = useState<QualidadeGrafica>('media');
  const [hora, setHora] = useState(10.5);
  const [cicloAutomatico, setCicloAutomatico] = useState(false);
  const [edgeScrolling, setEdgeScrolling] = useState(false);
  const [mostrarTelemetria, setMostrarTelemetria] = useState(false);
  const [telemetria, setTelemetria] = useState({ fps: 0, camX: 0, camY: 0, zoom: 1 });
  const [telStreaming, setTelStreaming] = useState<TelemetriaStreaming | null>(null);

  const [hoverTile, setHoverTile] = useState<InfoTileInspecionado | null>(null);
  const [tileFixo, setTileFixo] = useState<InfoTileInspecionado | null>(null);
  const [saveExistente, setSaveExistente] = useState(() => carregarSave());
  const [energiaFP, setEnergiaFP] = useState(100);

  const mapaRef = useRef<ResultadoGeracaoWorker | null>(null);
  const estadoRef = useRef<EstadoSobrevivencia | null>(null);
  const modoJogoRef = useRef(false);

  useEffect(() => { mapaRef.current = mapa; }, [mapa]);
  useEffect(() => { estadoRef.current = estadoJogo; }, [estadoJogo]);
  useEffect(() => { modoJogoRef.current = modoJogo; }, [modoJogo]);

  const ultimoParamsRef = useRef<ParametrosGeracao>(parametros);
  const fallbackGeracaoRef = useRef<((params: ParametrosGeracao, idRequisicao: number) => void) | null>(null);

  const solicitarGeracao = useCallback((params: ParametrosGeracao) => {
    ultimoParamsRef.current = params;
    reqIdRef.current += 1;
    const idRequisicao = reqIdRef.current;
    setGerando(true);
    setProgresso(0.04);
    setEtapa('Preparando chunks e ruído...');
    setErro(null);
    const worker = workerRef.current;
    if (worker) {
      try {
        worker.postMessage({ tipo: 'gerar', idRequisicao, parametros: params });
        return;
      } catch {
        workerRef.current = null;
      }
    }
    fallbackGeracaoRef.current?.(params, idRequisicao);
  }, []);

  // Inicializa engine Three.js + Web Worker uma única vez
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let worker: Worker | null = null;
    try {
      worker = new GeradorMundoWorker();
    } catch {
      worker = null;
    }
    workerRef.current = worker;

    const engine = new EngineIlha(mount, {
      onHoverTile: (info) => {
        setHoverTile(info);
      },
      onCliqueTile: (info) => {
        if (!info || !mapaRef.current) {
          setTileFixo(null);
          return;
        }
        if (!modoJogoRef.current) {
          setTileFixo(info);
        }
      },
      onTelemetria: (fps, camX, camY, zoom) => {
        setTelemetria({ fps, camX, camY, zoom });
        if (engineRef.current) {
          setTelStreaming(engineRef.current.obterTelemetriaStreaming());
        }
      },
      onCantosMinimap: (cantos) => {
        minimapRef.current?.atualizarCantos(cantos);
      },
      onContextoPerdido: (perdido) => setContextoPerdido(perdido),
      onHoraAuto: (h) => setHora(h),
    });
    engineRef.current = engine;

    engine.definirCallbacksPrimeiraPessoa({
      onTentarCruzarTile: () => true,
      onObterInfoTerreno: () => ({
        naAgua: false,
        naPonte: false,
        naJangada: false,
        lentoFloresta: false,
        lentoSubida: false,
      }),
      onPointerLockChange: () => {},
      onEnergiaChange: (energia) => setEnergiaFP(energia),
    });

    const aplicarResultado = (res: ResultadoGeracaoWorker) => {
      setMapa(res);
      mapaRef.current = res;
      const mundo = gerarMundoJogo(res);
      setMundoJogo(mundo);
      engine.carregarMapa(res, true);
      setGerando(false);
      setProgresso(1);
      setErro(null);

      if (continuarAposSaveRef.current) {
        const salvo = continuarAposSaveRef.current;
        continuarAposSaveRef.current = null;
        setEstadoJogo(salvo);
        estadoRef.current = salvo;
        setHora(salvo.horaDia);
        setModoJogo(true);
        engine.definirModoJogo(true);
        engine.sincronizarPosicaoPrimeiraPessoa(salvo.jogador.x, salvo.jogador.y);
        engine.cameraCtrl.irParaTile(salvo.jogador.x, salvo.jogador.y, true, 1.3);
      } else if (modoJogoRef.current) {
        const novoEst = criarEstadoInicial(res, mundo);
        setEstadoJogo(novoEst);
        estadoRef.current = novoEst;
        setHora(novoEst.horaDia);
        salvarPartida(res.parametros, novoEst);
        engine.sincronizarPosicaoPrimeiraPessoa(novoEst.jogador.x, novoEst.jogador.y);
        engine.cameraCtrl.irParaTile(novoEst.jogador.x, novoEst.jogador.y, true, 1.3);
      }
    };

    const executarFallback = (params: ParametrosGeracao, idRequisicao: number) => {
      window.setTimeout(() => {
        if (idRequisicao !== reqIdRef.current || !engineRef.current) return;
        try {
          const res = gerarIlhaCompleta(params, (fracao, etapaAtual) => {
            if (idRequisicao === reqIdRef.current) {
              setProgresso(fracao);
              setEtapa(etapaAtual);
            }
          });
          if (idRequisicao === reqIdRef.current) {
            aplicarResultado(res);
          }
        } catch (err) {
          if (idRequisicao === reqIdRef.current) {
            setGerando(false);
            setErro(err instanceof Error ? err.message : 'Falha ao gerar o terreno.');
          }
        }
      }, 0);
    };
    fallbackGeracaoRef.current = executarFallback;

    if (worker) {
      worker.onmessage = (ev: MessageEvent<MensagemDoWorker>) => {
        const msg = ev.data;
        if (msg.idRequisicao !== reqIdRef.current) return;
        if (msg.tipo === 'progresso') {
          setProgresso(msg.fracao);
          setEtapa(msg.etapa);
        } else if (msg.tipo === 'erro') {
          setGerando(false);
          setErro(msg.mensagem);
        } else if (msg.tipo === 'concluido') {
          aplicarResultado(msg.resultado);
        }
      };

      worker.onerror = (e) => {
        e.preventDefault();
        if (!workerRef.current || workerRef.current !== worker) return;
        try {
          worker.terminate();
        } catch {
          // ignora erro ao encerrar worker
        }
        workerRef.current = null;
        executarFallback(ultimoParamsRef.current, reqIdRef.current);
      };
    }

    solicitarGeracao(parametros);

    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      fallbackGeracaoRef.current = null;
      workerRef.current?.terminate();
      workerRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sincroniza configurações visuais no engine
  useEffect(() => { engineRef.current?.definirModo(modoVis); }, [modoVis]);
  useEffect(() => { engineRef.current?.definirQualidade(qualidade); }, [qualidade]);
  useEffect(() => { engineRef.current?.definirHora(hora); }, [hora]);
  useEffect(() => { engineRef.current?.definirCicloAutomatico(cicloAutomatico); }, [cicloAutomatico]);
  useEffect(() => { engineRef.current?.definirEdgeScrolling(edgeScrolling); }, [edgeScrolling]);
  useEffect(() => {
    engineRef.current?.definirMargemEsquerda(!modoJogo && painelAberto ? 292 : 0);
  }, [modoJogo, painelAberto]);

  // Sincroniza entidades, fauna, tribos, chuva e props esgotados no engine
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !mapa) return;
    if (modoJogo && estadoJogo) {
      engine.sincronizarEntidades(
        true,
        estadoJogo.jogador,
        estadoJogo.barco,
        estadoJogo.rotacaoBarco,
        estadoJogo.pois,
        estadoJogo.estruturas,
        estadoJogo.ferimento,
        estadoJogo.ferimentosRegioes,
        estadoJogo.missao,
      );
      engine.sincronizarFauna(estadoJogo.fauna, estadoJogo.esgotados, estadoJogo.horaTotal);
      engine.sincronizarPropsEsgotados(estadoJogo.esgotados);
      engine.sincronizarTribos(estadoJogo.tribos, estadoJogo.canibais);
      engine.definirTrajetoriaJogador([], false);
      engine.definirZonasChuva(calcularZonasChuva(mapa, estadoJogo.horaTotal));
    } else if (mundoJogo) {
      engine.sincronizarEntidades(
        false,
        mundoJogo.spawn,
        mundoJogo.barco,
        mundoJogo.rotacaoBarco,
        mundoJogo.pois,
        [],
        0,
        undefined,
        null,
        { torre: mundoJogo.torre, aviao: mundoJogo.aviao, rotacaoAviao: mundoJogo.rotacaoAviao },
      );
      engine.sincronizarFauna(mundoJogo.fauna, {}, 0);
      engine.sincronizarPropsEsgotados({});
      engine.sincronizarTribos(mundoJogo.tribos ?? [], mundoJogo.canibais ?? []);
      engine.definirTrajetoriaJogador([], false);
      engine.definirZonasChuva([]);
    }
  }, [mapa, mundoJogo, estadoJogo, modoJogo]);

  // Atalhos de teclado (1..8 modos no explorador)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 8 && !modoJogo) {
        setModoVis(num as ModoVisualizacao);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modoJogo]);

  const atualizarParametros = useCallback((parcial: Partial<ParametrosGeracao>, imediato = false) => {
    setParametros((prev) => {
      const prox = { ...prev, ...parcial };
      const chaves = Object.keys(parcial) as Array<keyof ParametrosGeracao>;
      const soStreaming =
        chaves.length > 0 &&
        chaves.every((k) => k === 'raioRenderChunks' || k === 'uploadsPorFrame');
      if (soStreaming) {
        engineRef.current?.definirParametrosStreaming(
          prox.raioRenderChunks ?? 10,
          prox.uploadsPorFrame ?? 2,
        );
        return prox;
      }
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      if (imediato) {
        solicitarGeracao(prox);
      } else {
        debounceTimerRef.current = window.setTimeout(() => solicitarGeracao(prox), 360);
      }
      return prox;
    });
  }, [solicitarGeracao]);

  const handleNovaSeed = useCallback(() => {
    atualizarParametros({ seed: sortearSeed() }, true);
  }, [atualizarParametros]);

  const handleIniciarJogo = useCallback(() => {
    if (!mapa || !mundoJogo) return;
    const novo = criarEstadoInicial(mapa, mundoJogo);
    setEstadoJogo(novo);
    estadoRef.current = novo;
    setHora(novo.horaDia);
    setEnergiaFP(100);
    setModoJogo(true);
    setModoVis(ModoVisualizacao.TilesFinais);
    setTileFixo(null);
    salvarPartida(mapa.parametros, novo);
    engineRef.current?.definirModoJogo(true);
    engineRef.current?.sincronizarPosicaoPrimeiraPessoa(novo.jogador.x, novo.jogador.y);
    engineRef.current?.cameraCtrl.irParaTile(novo.jogador.x, novo.jogador.y, false, 1.4);
  }, [mapa, mundoJogo]);

  const handleContinuarSave = useCallback(() => {
    const salvo = carregarSave();
    if (!salvo) return;
    setSaveExistente(salvo);
    if (mapa && mapa.parametros.seed === salvo.parametros.seed && mapa.parametros.tamanho === salvo.parametros.tamanho) {
      setEstadoJogo(salvo.estado);
      estadoRef.current = salvo.estado;
      setHora(salvo.estado.horaDia);
      setEnergiaFP(100);
      setModoJogo(true);
      setModoVis(ModoVisualizacao.TilesFinais);
      engineRef.current?.definirModoJogo(true);
      engineRef.current?.sincronizarPosicaoPrimeiraPessoa(salvo.estado.jogador.x, salvo.estado.jogador.y);
      engineRef.current?.cameraCtrl.irParaTile(salvo.estado.jogador.x, salvo.estado.jogador.y, false, 1.4);
    } else {
      continuarAposSaveRef.current = salvo.estado;
      const proxParams = { ...PARAMETROS_PADRAO, ...salvo.parametros };
      setParametros(proxParams);
      solicitarGeracao(proxParams);
    }
  }, [mapa, solicitarGeracao]);

  const handleVoltarGerador = useCallback(() => {
    setModoJogo(false);
    setSaveExistente(carregarSave());
    engineRef.current?.definirModoJogo(false);
    engineRef.current?.definirPreviewConstrucao(null, false, []);
    engineRef.current?.cameraCtrl.centralizarNaIlha(false);
  }, []);

  const handleExportarJson = useCallback(() => {
    if (!mapa) return;
    const payload = {
      parametros: mapa.parametros,
      tamanho: mapa.tamanho,
      estatisticas: mapa.estatisticas,
      centroIlha: mapa.centroIlha,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arquipelago-${mapa.parametros.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [mapa]);

  const rgbaMinimapa = useMemo(() => {
    if (!mapa) return null;
    if (modoVis === ModoVisualizacao.TilesFinais) return mapa.minimapRgba;
    const buf = new Uint8Array(mapa.tamanho * mapa.tamanho * 4);
    preencherMapaCoresModo(mapa, modoVis, buf);
    return new Uint8ClampedArray(buf.buffer);
  }, [mapa, modoVis]);

  const tileInspecionado = tileFixo ?? hoverTile;
  const recursosInspecionados = useMemo<RecursoTileInspecionado[] | null>(() => {
    if (!mapa || !tileInspecionado) return null;
    const idx = tileInspecionado.y * mapa.tamanho + tileInspecionado.x;
    const tDef = LISTA_TILES[mapa.tile[idx]];
    const ehAgua = Boolean(tDef?.ehAgua || mapa.tipoAgua[idx] !== 0);
    const lista = tDef ? recursosDoTile(tDef, ehAgua, mapa.bioma[idx], Boolean(tDef.prop)) : [];
    return lista.map((id) => ({ id, bloqueado: false }));
  }, [mapa, tileInspecionado]);

  const zonasChuva = useMemo(() => {
    if (!modoJogo || !mapa || !estadoJogo) return [];
    return calcularZonasChuva(mapa, estadoJogo.horaTotal);
  }, [modoJogo, mapa, estadoJogo]);

  const marcadoresMinimapa = useMemo<MarcadoresMinimapa>(() => {
    if (modoJogo && estadoJogo) {
      return {
        modoJogo: true,
        spawn: estadoJogo.spawn,
        jogador: estadoJogo.jogador,
        pois: estadoJogo.pois,
        estruturas: estadoJogo.estruturas,
        aviao: estadoJogo.missao?.aviao ?? null,
        torre: estadoJogo.missao?.torre ?? null,
        zonaResgate: estadoJogo.missao && estadoJogo.missao.etapa >= 3
          ? { centro: estadoJogo.missao.torre, raio: RAIO_ZONA_RESGATE }
          : null,
        helicoptero: estadoJogo.missao?.helicoptero.ativo
          ? estadoJogo.missao.helicoptero.posAtual
          : null,
        trajetoria: estadoJogo.trajetoriaJogador,
        zonasChuva,
        tribos: estadoJogo.tribos,
        canibais: estadoJogo.canibais,
      };
    }
    return {
      modoJogo: false,
      spawn: mundoJogo?.spawn ?? null,
      jogador: null,
      pois: mundoJogo?.pois ?? [],
      estruturas: [],
      aviao: mundoJogo?.aviao ?? null,
      torre: mundoJogo?.torre ?? null,
      tribos: mundoJogo?.tribos ?? [],
      canibais: mundoJogo?.canibais ?? [],
    };
  }, [modoJogo, estadoJogo, mundoJogo, zonasChuva]);

  const resumoSave = useMemo(() => {
    if (!saveExistente) return undefined;
    return `Dia ${saveExistente.estado.dia} · ${saveExistente.parametros.seed}`;
  }, [saveExistente]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0a1118] text-slate-100 select-none">
      {/* Canvas Three.js 100% isolado */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Banners de erro ou perda de contexto WebGL */}
      {(erro || contextoPerdido) && (
        <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
          <div className="rounded-lg border border-red-400/35 bg-[#1a0f12] px-4 py-2.5 text-xs text-red-100 shadow-2xl">
            {contextoPerdido ? 'Contexto WebGL perdido. Tentando restaurar...' : erro}
          </div>
        </div>
      )}

      {/* Barra de progresso do Web Worker */}
      <BarraProgresso visivel={gerando} fracao={progresso} etapa={etapa} />

      {/* MODO GERADOR / EXPLORADOR DE BLOCOS */}
      {!modoJogo && (
        <>
          <PainelControle
            aberto={painelAberto}
            onAlternar={() => setPainelAberto((v) => !v)}
            parametros={parametros}
            onAtualizarParametros={atualizarParametros}
            onNovaSeed={handleNovaSeed}
            onGerarAgora={() => solicitarGeracao(parametros)}
            gerando={gerando}
            qualidade={qualidade}
            onMudarQualidade={setQualidade}
            hora={hora}
            onMudarHora={(h) => {
              setCicloAutomatico(false);
              setHora(h);
            }}
            cicloAutomatico={cicloAutomatico}
            onAlternarCiclo={() => setCicloAutomatico((v) => !v)}
            edgeScrolling={edgeScrolling}
            onAlternarEdgeScrolling={() => setEdgeScrolling((v) => !v)}
            mostrarTelemetria={mostrarTelemetria}
            onAlternarTelemetria={() => setMostrarTelemetria((v) => !v)}
            onExportarJson={handleExportarJson}
            onExportarPng={() => minimapRef.current?.exportarPng(parametros.seed)}
            estatisticas={mapa?.estatisticas ?? null}
            spawn={mundoJogo?.spawn ?? null}
            totalPois={mundoJogo?.pois.length ?? 0}
            onVerSpawn={() => {
              if (mundoJogo) engineRef.current?.cameraCtrl.irParaTile(mundoJogo.spawn.x, mundoJogo.spawn.y, false, 1.4);
            }}
            onIniciarJogo={handleIniciarJogo}
            temSave={Boolean(saveExistente)}
            resumoSave={resumoSave}
            onContinuarSave={handleContinuarSave}
          />

          <BarraModos modo={modoVis} onMudarModo={setModoVis} painelAberto={painelAberto} />

          <InspetorTile
            info={tileInspecionado}
            fixado={tileFixo !== null}
            onDesafixar={() => {
              setTileFixo(null);
              engineRef.current?.limparSelecao();
            }}
            mostrarTelemetria={mostrarTelemetria}
            recursos={recursosInspecionados}
          />

          {mostrarTelemetria && (
            <DebugTerrenoOverlay
              fps={telemetria.fps}
              camX={telemetria.camX}
              camY={telemetria.camY}
              zoom={telemetria.zoom}
              telemetriaStreaming={telStreaming}
              temposFallback={mapa?.estatisticas.temposEtapas}
              histogramaFallback={mapa?.estatisticas.histogramaDelta}
              bordasTerraFallback={mapa?.estatisticas.bordasTerra}
              bordasBarrancoFallback={mapa?.estatisticas.bordasBarranco}
              aberturaFallback={mapa?.estatisticas.tilesAlteradosAbertura}
              esbeltezFallback={mapa?.estatisticas.tilesAlteradosEsbeltez}
              espigaoFallback={mapa?.estatisticas.tilesAlteradosEspigao}
              tempoMedioFallback={mapa?.estatisticas.tempoMedioChunkMs}
            />
          )}
        </>
      )}

      {/* MODO PRIMEIRA PESSOA (HUD limpo: mira sutil, barra de energia e botão voltar) */}
      {modoJogo && estadoJogo && (
        <>
          <button
            type="button"
            onClick={handleVoltarGerador}
            className="fixed left-4 top-4 z-30 rounded-md border border-white/15 bg-slate-950/60 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-sm transition hover:bg-slate-900/80"
          >
            Voltar
          </button>

          <div
            className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
            aria-hidden="true"
          >
            <div className="h-1.5 w-1.5 rounded-full bg-white/80 shadow-[0_0_4px_rgba(0,0,0,0.85)]" />
          </div>

          <BarraEnergia energia={energiaFP} />
        </>
      )}

      {/* Minimapa sempre disponível no canto inferior direito */}
      <Minimapa
        ref={minimapRef}
        rgba={rgbaMinimapa}
        tamanhoMapa={mapa?.tamanho ?? 128}
        onIrParaTile={(gx, gz) => engineRef.current?.cameraCtrl.irParaTile(gx, gz, false)}
        onCentralizar={() => {
          if (modoJogo && estadoJogo) {
            engineRef.current?.cameraCtrl.irParaTile(estadoJogo.jogador.x, estadoJogo.jogador.y, false);
          } else {
            engineRef.current?.cameraCtrl.centralizarNaIlha(false);
          }
        }}
        onZoom={(fator) => engineRef.current?.cameraCtrl.ajustarZoom(fator)}
        onGirar={(delta) => engineRef.current?.cameraCtrl.girar(delta)}
        marcadores={marcadoresMinimapa}
      />
    </div>
  );
}
