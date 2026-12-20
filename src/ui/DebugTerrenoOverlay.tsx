/**
 * Overlay compacto de depuração do gerador infinito por chunks:
 * - Histograma de Δ (0, 1, 2, 3, 4, 5–8, 9–16, 17+) em bordas de terra
 * - % de bordas de barranco (Δ >= 5)
 * - Contagens de tiles alterados por filtro (abertura morfológica, esbeltez, espigão)
 * - Tempo médio por etapa e total/chunk
 * - Chunks ativos, em geração, cache LRU (MB) e BufferGeometry vivas
 */

import { ROTULOS_HISTOGRAMA_DELTA, type TemposEtapaChunk } from '../tipos';
import type { TelemetriaStreaming } from '../render/streamingMundo';

interface PropsDebugTerrenoOverlay {
  fps: number;
  camX: number;
  camY: number;
  zoom: number;
  telemetriaStreaming: TelemetriaStreaming | null;
  temposFallback?: TemposEtapaChunk;
  histogramaFallback?: number[];
  bordasTerraFallback?: number;
  bordasBarrancoFallback?: number;
  aberturaFallback?: number;
  esbeltezFallback?: number;
  espigaoFallback?: number;
  tempoMedioFallback?: number;
}

export function DebugTerrenoOverlay({
  fps,
  camX,
  camY,
  zoom,
  telemetriaStreaming,
  temposFallback,
  histogramaFallback,
  bordasTerraFallback = 0,
  bordasBarrancoFallback = 0,
  aberturaFallback = 0,
  esbeltezFallback = 0,
  espigaoFallback = 0,
  tempoMedioFallback = 0,
}: PropsDebugTerrenoOverlay) {
  const s = telemetriaStreaming;
  const hist = s && s.bordasTerra > 0 ? s.histogramaDelta : histogramaFallback ?? [0, 0, 0, 0, 0, 0, 0, 0];
  const maxH = Math.max(1, ...hist);
  const bTerra = s && s.bordasTerra > 0 ? s.bordasTerra : bordasTerraFallback;
  const bBarr = s && s.bordasTerra > 0 ? s.bordasBarranco : bordasBarrancoFallback;
  const pctBarr = bTerra > 0 ? ((bBarr / bTerra) * 100).toFixed(1) : '0.0';
  const tempos = s && s.temposEtapas.totalMs > 0 ? s.temposEtapas : temposFallback;
  const tempoMedio = s && s.tempoMedioChunkMs > 0 ? s.tempoMedioChunkMs : tempoMedioFallback;
  const abert = s ? s.tilesAlteradosAbertura : aberturaFallback;
  const esbel = s ? s.tilesAlteradosEsbeltez : esbeltezFallback;
  const espig = s ? s.tilesAlteradosEspigao : espigaoFallback;

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-20 w-72 space-y-2 rounded-lg border border-slate-200/15 bg-[#0d151d]/95 p-3 font-mono text-[10px] text-slate-300 shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-200/10 pb-1.5 text-[11px]">
        <span className="font-semibold text-[#f1cb7d]">{fps} FPS</span>
        <span className="tabular-nums text-slate-400">
          {camX.toFixed(0)}, {camY.toFixed(0)} · {zoom.toFixed(2)}×
        </span>
      </div>

      {/* Streaming e memória */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums">
        <span className="text-slate-400">Chunks ativos</span>
        <span className="text-right text-slate-100">{s ? s.chunksAtivos : 0}</span>
        <span className="text-slate-400">Gerando / Fila</span>
        <span className="text-right text-slate-100">
          {s ? `${s.chunksGerando} / ${s.chunksFila}` : '0 / 0'}
        </span>
        <span className="text-slate-400">LRU / Geometrias</span>
        <span className="text-right text-slate-100">
          {s ? `${s.memoriaLruMb.toFixed(1)} MB · ${s.geometriasVivas}` : '0.0 MB · 0'}
        </span>
        <span className="text-slate-400">Média / chunk</span>
        <span className="text-right text-emerald-300">{tempoMedio.toFixed(2)} ms</span>
      </div>

      {/* Histograma Δ */}
      <div className="space-y-1 border-t border-slate-200/10 pt-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-slate-400">Histograma Δ (lajes)</span>
          <span className="tabular-nums text-amber-300">Δ≥5: {pctBarr}%</span>
        </div>
        <svg viewBox="0 0 160 44" className="h-11 w-full overflow-visible" role="img" aria-label="Histograma de diferenças de lajes">
          {hist.map((val, i) => {
            const h = Math.max(2, Math.round((val / maxH) * 40));
            const ehBarranco = i >= 5;
            return (
              <rect
                key={ROTULOS_HISTOGRAMA_DELTA[i]}
                x={i * 20 + 2}
                y={42 - h}
                width={16}
                height={h}
                rx={1.5}
                className={ehBarranco ? 'fill-amber-400/85' : 'fill-sky-400/75'}
              />
            );
          })}
        </svg>
        <div className="grid grid-cols-8 gap-1 text-center text-[8px] text-slate-500">
          {ROTULOS_HISTOGRAMA_DELTA.map((rot) => (
            <span key={rot}>{rot}</span>
          ))}
        </div>
      </div>

      {/* Contadores de filtros anti-agulha */}
      <div className="grid grid-cols-3 gap-1 border-t border-slate-200/10 pt-1.5 text-center tabular-nums">
        <div className="rounded bg-slate-800/70 px-1 py-0.5">
          <div className="text-[8px] text-slate-400">Abert.</div>
          <div className="text-[10px] text-slate-100">{abert}</div>
        </div>
        <div className="rounded bg-slate-800/70 px-1 py-0.5">
          <div className="text-[8px] text-slate-400">Esbelt.</div>
          <div className="text-[10px] text-slate-100">{esbel}</div>
        </div>
        <div className="rounded bg-slate-800/70 px-1 py-0.5">
          <div className="text-[8px] text-slate-400">Espig.</div>
          <div className="text-[10px] text-slate-100">{espig}</div>
        </div>
      </div>

      {/* Tempos por etapa */}
      {tempos && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 border-t border-slate-200/10 pt-1.5 tabular-nums text-[9px] text-slate-400">
          <span>macro/bioma</span>
          <span className="text-right text-slate-200">
            {tempos.macroMs.toFixed(1)} / {tempos.biomasMs.toFixed(1)} ms
          </span>
          <span>env/altura</span>
          <span className="text-right text-slate-200">
            {tempos.envelopeMs.toFixed(1)} / {tempos.alturaMs.toFixed(1)} ms
          </span>
          <span>água/tiles</span>
          <span className="text-right text-slate-200">
            {tempos.aguaMs.toFixed(1)} / {tempos.tilesMs.toFixed(1)} ms
          </span>
          <span>pós/malha</span>
          <span className="text-right text-slate-200">
            {tempos.posProcMs.toFixed(1)} / {tempos.malhaMs.toFixed(1)} ms
          </span>
        </div>
      )}
    </div>
  );
}
