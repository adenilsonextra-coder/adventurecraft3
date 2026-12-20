/**
 * Painel lateral recolhível (ancorado à esquerda, sem backdrop-filter para não
 * prejudicar WebGL em software). Organizado em 3 abas limpas: Mundo, Visual e Biomas.
 */

import {
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  Image as ImageIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RefreshCw,
  Shuffle,
} from 'lucide-react';
import { useState } from 'react';
import { LISTA_BIOMAS } from '../dados/biomas';
import { TILES } from '../dados/tiles';
import type { CoordTile } from '../jogo/tiposJogo';
import {
  ESPACAMENTO_FLORESTA_MAX,
  ESPACAMENTO_FLORESTA_MIN,
  normalizarEspacamentoFloresta,
  type EstatisticasMapa,
  type FormatoIlha,
  type ParametrosGeracao,
  type QualidadeGrafica,
} from '../tipos';

type AbaPainel = 'mundo' | 'visual' | 'biomas';

interface PropsPainelControle {
  aberto: boolean;
  onAlternar: () => void;
  parametros: ParametrosGeracao;
  onAtualizarParametros: (parcial: Partial<ParametrosGeracao>, imediato?: boolean) => void;
  onNovaSeed: () => void;
  onGerarAgora: () => void;
  gerando: boolean;
  qualidade: QualidadeGrafica;
  onMudarQualidade: (q: QualidadeGrafica) => void;
  hora: number;
  onMudarHora: (h: number) => void;
  cicloAutomatico: boolean;
  onAlternarCiclo: () => void;
  edgeScrolling: boolean;
  onAlternarEdgeScrolling: () => void;
  mostrarTelemetria: boolean;
  onAlternarTelemetria: () => void;
  onExportarJson: () => void;
  onExportarPng: () => void;
  estatisticas: EstatisticasMapa | null;
  spawn: CoordTile | null;
  totalPois: number;
  onVerSpawn: () => void;
  onIniciarJogo: () => void;
  temSave: boolean;
  resumoSave?: string;
  onContinuarSave: () => void;
}

function formatarHora(h: number): string {
  const norm = ((h % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function direcaoCardinal(graus: number): string {
  const dirs = ['L', 'SE', 'S', 'SO', 'O', 'NO', 'N', 'NE'];
  const idx = Math.round((((graus % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function formatarSinal(v: number): string {
  const n = Math.round(v * 100);
  if (n > 0) return `+${n}%`;
  return `${n}%`;
}

function formatarPlanicies(v: number): string {
  const pct = Math.round(v * 100);
  if (pct <= 20) return `${pct}% Suave`;
  if (pct <= 50) return `${pct}% Médio`;
  if (pct <= 80) return `${pct}% Amplo`;
  return `${pct}% Mesas`;
}

interface PropsSlider {
  id: string;
  rotulo: string;
  valorTexto: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  dicaMin?: string;
  dicaMax?: string;
}

function CampoSlider({
  id,
  rotulo,
  valorTexto,
  min,
  max,
  step,
  value,
  onChange,
  dicaMin,
  dicaMax,
}: PropsSlider) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="font-medium text-slate-300">
          {rotulo}
        </label>
        <span className="font-mono text-[11px] tabular-nums text-slate-200 whitespace-nowrap">
          {valorTexto}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="slider-atlas"
      />
      {(dicaMin || dicaMax) && (
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>{dicaMin}</span>
          <span>{dicaMax}</span>
        </div>
      )}
    </div>
  );
}

export function PainelControle({
  aberto,
  onAlternar,
  parametros,
  onAtualizarParametros,
  onNovaSeed,
  onGerarAgora,
  gerando,
  qualidade,
  onMudarQualidade,
  hora,
  onMudarHora,
  cicloAutomatico,
  onAlternarCiclo,
  edgeScrolling,
  onAlternarEdgeScrolling,
  mostrarTelemetria,
  onAlternarTelemetria,
  onExportarJson,
  onExportarPng,
  estatisticas,
  spawn,
  totalPois,
  onVerSpawn,
  onIniciarJogo,
  temSave,
  resumoSave,
  onContinuarSave,
}: PropsPainelControle) {
  const [aba, setAba] = useState<AbaPainel>('mundo');
  const [biomaExpandido, setBiomaExpandido] = useState<string | null>(null);

  if (!aberto) {
    return (
      <div className="pointer-events-auto fixed top-4 left-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={onAlternar}
          aria-label="Abrir painel de controle"
          title="Abrir painel (H)"
          className="flex items-center gap-2 rounded-lg border border-slate-200/14 bg-[#0e161e]/95 px-3 py-2 text-sm font-semibold text-white shadow-xl transition-colors hover:bg-[#16222e] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
        >
          <PanelLeftOpen className="h-4 w-4 text-[#e7b963]" />
          <span className="font-display tracking-tight whitespace-nowrap">Arquipélago</span>
        </button>
        <button
          type="button"
          onClick={onIniciarJogo}
          disabled={gerando || !spawn}
          className="flex items-center gap-1.5 rounded-lg bg-[#d9a441] px-4 py-2 text-sm font-semibold text-[#0c1218] shadow-xl transition-colors hover:bg-[#e7b963] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span className="whitespace-nowrap">Iniciar</span>
        </button>
      </div>
    );
  }

  const formatos: Array<{ id: FormatoIlha; rotulo: string }> = [
    { id: 'unica', rotulo: '1 ilha' },
    { id: 'duas', rotulo: '2 ilhas' },
    { id: 'arquipelago', rotulo: 'Arquipélago' },
  ];
  const qualidades: Array<{ id: QualidadeGrafica; rotulo: string }> = [
    { id: 'baixa', rotulo: 'Baixa' },
    { id: 'media', rotulo: 'Média' },
    { id: 'alta', rotulo: 'Alta' },
  ];

  const totalTerra = estatisticas?.terraTotal ?? 0;

  return (
    <aside
      aria-label="Controles do gerador de ilhas"
      className="pointer-events-auto fixed inset-y-0 left-0 z-20 flex w-[308px] max-w-[88vw] flex-col border-r border-slate-200/12 bg-[#0e161e] text-slate-100 shadow-2xl"
    >
      {/* Cabeçalho com marca e botão recolher */}
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200/10 px-4 py-3.5">
        <h1 className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
          Arquipélago
        </h1>
        <button
          type="button"
          onClick={onAlternar}
          aria-label="Recolher painel de controle"
          title="Recolher painel (H)"
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-[#1b2937] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </header>

      {/* Navegação em 3 abas */}
      <div className="shrink-0 border-b border-slate-200/10 px-4 py-2.5">
        <div role="tablist" className="grid grid-cols-3 gap-1 rounded-md bg-[#141f2a] p-1">
          {(
            [
              { id: 'mundo', rotulo: 'Mundo' },
              { id: 'visual', rotulo: 'Visual' },
              { id: 'biomas', rotulo: 'Biomas' },
            ] as const
          ).map((item) => {
            const ativo = aba === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setAba(item.id)}
                className={`whitespace-nowrap rounded px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                  ativo
                    ? 'bg-[#213243] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.rotulo}
              </button>
            );
          })}
        </div>
      </div>

      {/* Corpo rolável */}
      <div className="scroll-fino flex-1 overflow-y-auto px-4 py-4">
        {aba === 'mundo' && (
          <div className="space-y-5">
            {/* Seed */}
            <section className="space-y-2.5">
              <label htmlFor="campo-seed" className="block text-xs font-medium text-slate-300">
                Seed determinística
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="campo-seed"
                  type="text"
                  value={parametros.seed}
                  onChange={(e) => onAtualizarParametros({ seed: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onGerarAgora();
                  }}
                  placeholder="Digite uma seed..."
                  className="min-w-0 flex-1 rounded-md border border-slate-200/12 bg-[#141f2a] px-2.5 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#e7b963] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={onNovaSeed}
                  title="Sortear nova seed"
                  aria-label="Nova seed"
                  className="shrink-0 rounded-md border border-slate-200/12 bg-[#141f2a] p-2 text-slate-300 transition-colors hover:bg-[#1e2d3d] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <Shuffle className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={onGerarAgora}
                disabled={gerando}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-200/16 bg-[#182532] px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-[#223446] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${gerando ? 'animate-spin' : ''}`} />
                <span className="whitespace-nowrap">{gerando ? 'Gerando...' : 'Gerar ilha'}</span>
              </button>
            </section>

            {/* Streaming do mundo infinito */}
            <section className="space-y-2 border-t border-slate-200/10 pt-4">
              <div className="flex items-center justify-between">
                <span className="block text-xs font-medium text-slate-300">Raio de chunks (16×16)</span>
                <span className="font-mono text-[10px] tabular-nums text-emerald-300">
                  Mundo infinito
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-md bg-[#141f2a] p-1">
                {([6, 8, 10, 12] as const).map((raio) => {
                  const ativo = (parametros.raioRenderChunks ?? 10) === raio;
                  return (
                    <button
                      key={raio}
                      type="button"
                      onClick={() => onAtualizarParametros({ raioRenderChunks: raio }, false)}
                      className={`whitespace-nowrap rounded px-1.5 py-1.5 font-mono text-[11px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                        ativo ? 'bg-[#213243] font-medium text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {raio}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="block text-[11px] text-slate-400">Uploads / frame</span>
                <div className="flex gap-1 rounded-md bg-[#141f2a] p-0.5">
                  {([1, 2, 4] as const).map((up) => {
                    const ativo = (parametros.uploadsPorFrame ?? 2) === up;
                    return (
                      <button
                        key={up}
                        type="button"
                        onClick={() => onAtualizarParametros({ uploadsPorFrame: up }, false)}
                        className={`rounded px-2 py-0.5 font-mono text-[10px] tabular-nums transition-colors ${
                          ativo ? 'bg-[#213243] font-medium text-white' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {up}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Formato */}
            <section className="space-y-2 border-t border-slate-200/10 pt-4">
              <span className="block text-xs font-medium text-slate-300">Formato</span>
              <div className="grid grid-cols-3 gap-1 rounded-md bg-[#141f2a] p-1">
                {formatos.map((fmt) => {
                  const ativo = parametros.formato === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => onAtualizarParametros({ formato: fmt.id }, true)}
                      className={`whitespace-nowrap rounded px-1.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                        ativo ? 'bg-[#213243] text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {fmt.rotulo}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Parâmetros climáticos e de relevo */}
            <section className="space-y-3.5 border-t border-slate-200/10 pt-4">
              <CampoSlider
                id="sl-mar"
                rotulo="Nível do mar"
                valorTexto={`${Math.round(parametros.nivelMar * 100)}%`}
                min={0.10}
                max={0.36}
                step={0.01}
                value={parametros.nivelMar}
                onChange={(v) => onAtualizarParametros({ nivelMar: v })}
              />
              <CampoSlider
                id="sl-escala"
                rotulo="Escala do ruído"
                valorTexto={`${parametros.escalaRuido.toFixed(2)}×`}
                min={0.55}
                max={2.0}
                step={0.05}
                value={parametros.escalaRuido}
                onChange={(v) => onAtualizarParametros({ escalaRuido: v })}
              />
              <CampoSlider
                id="sl-planicies"
                rotulo="Tamanho das planícies"
                valorTexto={formatarPlanicies(parametros.tamanhoPlanicies)}
                min={0}
                max={1}
                step={0.05}
                value={parametros.tamanhoPlanicies}
                onChange={(v) => onAtualizarParametros({ tamanhoPlanicies: v })}
                dicaMin="Elevação suave"
                dicaMax="Mesas e montanhas altas"
              />
              <CampoSlider
                id="sl-rios"
                rotulo="Número de rios"
                valorTexto={String(parametros.numRios)}
                min={3}
                max={12}
                step={1}
                value={parametros.numRios}
                onChange={(v) => onAtualizarParametros({ numRios: Math.round(v) })}
              />
              <CampoSlider
                id="sl-floresta"
                rotulo="Densidade da floresta"
                valorTexto={`1 árvore / ${normalizarEspacamentoFloresta(parametros.espacamentoFloresta)}×${normalizarEspacamentoFloresta(parametros.espacamentoFloresta)}`}
                min={ESPACAMENTO_FLORESTA_MIN}
                max={ESPACAMENTO_FLORESTA_MAX}
                step={1}
                value={
                  ESPACAMENTO_FLORESTA_MIN +
                  ESPACAMENTO_FLORESTA_MAX -
                  normalizarEspacamentoFloresta(parametros.espacamentoFloresta)
                }
                onChange={(v) =>
                  onAtualizarParametros({
                    espacamentoFloresta: normalizarEspacamentoFloresta(
                      ESPACAMENTO_FLORESTA_MIN + ESPACAMENTO_FLORESTA_MAX - Math.round(v),
                    ),
                  })
                }
                dicaMin="1 / 10×10 (rala)"
                dicaMax="1 / 4×4 (limite)"
              />
              <CampoSlider
                id="sl-vento"
                rotulo="Direção do vento"
                valorTexto={`${Math.round(parametros.direcaoVento)}° ${direcaoCardinal(parametros.direcaoVento)}`}
                min={0}
                max={355}
                step={5}
                value={parametros.direcaoVento}
                onChange={(v) => onAtualizarParametros({ direcaoVento: v })}
              />
              <CampoSlider
                id="sl-temp"
                rotulo="Temperatura global"
                valorTexto={formatarSinal(parametros.temperaturaGlobal)}
                min={-0.30}
                max={0.30}
                step={0.02}
                value={parametros.temperaturaGlobal}
                onChange={(v) => onAtualizarParametros({ temperaturaGlobal: v })}
              />
              <CampoSlider
                id="sl-umid"
                rotulo="Umidade global"
                valorTexto={formatarSinal(parametros.umidadeGlobal)}
                min={-0.30}
                max={0.30}
                step={0.02}
                value={parametros.umidadeGlobal}
                onChange={(v) => onAtualizarParametros({ umidadeGlobal: v })}
              />
            </section>
          </div>
        )}

        {aba === 'visual' && (
          <div className="space-y-5">
            {/* Qualidade gráfica */}
            <section className="space-y-2">
              <span className="block text-xs font-medium text-slate-300">Qualidade gráfica</span>
              <div className="grid grid-cols-3 gap-1 rounded-md bg-[#141f2a] p-1">
                {qualidades.map((q) => {
                  const ativo = qualidade === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onMudarQualidade(q.id)}
                      className={`whitespace-nowrap rounded px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#e7b963] ${
                        ativo ? 'bg-[#213243] text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {q.rotulo}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Ajusta sombras dinâmicas, partículas por bioma, névoa do pântano e pós-processamento.
              </p>
            </section>

            {/* Ciclo de dia e noite */}
            <section className="space-y-3 border-t border-slate-200/10 pt-4">
              <div className="flex items-center justify-between">
                <label htmlFor="sl-hora" className="text-xs font-medium text-slate-300">
                  Hora do dia
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs tabular-nums text-slate-200">
                    {formatarHora(hora)}
                  </span>
                  <button
                    type="button"
                    onClick={onAlternarCiclo}
                    aria-label={cicloAutomatico ? 'Pausar ciclo de dia e noite' : 'Iniciar ciclo de dia e noite'}
                    title={cicloAutomatico ? 'Pausar ciclo' : 'Animar dia e noite'}
                    className="rounded border border-slate-200/12 bg-[#141f2a] p-1 text-slate-200 hover:bg-[#1e2d3d] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                  >
                    {cicloAutomatico ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              <input
                id="sl-hora"
                type="range"
                min={0}
                max={23.9}
                step={0.1}
                value={hora}
                onChange={(e) => onMudarHora(parseFloat(e.target.value))}
                className="slider-atlas"
              />
            </section>

            {/* Opções de câmera e HUD */}
            <section className="space-y-3 border-t border-slate-200/10 pt-4">
              <span className="block text-xs font-medium text-slate-300">Câmera e interface</span>
              <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
                <span id="lbl-edge-scroll">Rolagem nas bordas</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={edgeScrolling}
                  aria-labelledby="lbl-edge-scroll"
                  onClick={onAlternarEdgeScrolling}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963] ${
                    edgeScrolling
                      ? 'border-[#e7b963]/50 bg-[#d9a441]'
                      : 'border-slate-200/16 bg-[#141f2a]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                      edgeScrolling ? 'translate-x-4.5 bg-[#0c1218]' : 'translate-x-0.5 bg-slate-400'
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
                <span id="lbl-telemetria">Mostrar FPS e coordenadas</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={mostrarTelemetria}
                  aria-labelledby="lbl-telemetria"
                  onClick={onAlternarTelemetria}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963] ${
                    mostrarTelemetria
                      ? 'border-[#e7b963]/50 bg-[#d9a441]'
                      : 'border-slate-200/16 bg-[#141f2a]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                      mostrarTelemetria ? 'translate-x-4.5 bg-[#0c1218]' : 'translate-x-0.5 bg-slate-400'
                    }`}
                  />
                </button>
              </div>
            </section>

            {/* Exportação */}
            <section className="space-y-2.5 border-t border-slate-200/10 pt-4">
              <span className="block text-xs font-medium text-slate-300">Exportar</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onExportarJson}
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200/14 bg-[#141f2a] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1e2d3d] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  onClick={onExportarPng}
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200/14 bg-[#141f2a] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1e2d3d] hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>PNG mapa</span>
                </button>
              </div>
            </section>

            {/* Atalhos */}
            <section className="space-y-1.5 border-t border-slate-200/10 pt-4 text-[11px] text-slate-400">
              <p className="font-medium text-slate-300">Atalhos</p>
              <div className="flex justify-between gap-2">
                <span>Mover câmera</span>
                <span className="font-mono text-slate-300">WASD / Arrastar</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Girar / inclinar</span>
                <span className="font-mono text-slate-300">Botão dir. / Q E</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Correr</span>
                <span className="font-mono text-slate-300">Shift</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Zoom</span>
                <span className="font-mono text-slate-300">Roda / + −</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Restaurar ângulo</span>
                <span className="font-mono text-slate-300">R</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Centralizar</span>
                <span className="font-mono text-slate-300">Espaço / Home</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Modos de visão</span>
                <span className="font-mono text-slate-300">1 a 8</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Ocultar painel</span>
                <span className="font-mono text-slate-300">H</span>
              </div>
            </section>
          </div>
        )}

        {aba === 'biomas' && (
          <div className="space-y-3">
            {estatisticas && (
              <p className="text-xs text-slate-400 tabular-nums">
                {totalTerra.toLocaleString('pt-BR')} tiles de terra ·{' '}
                {estatisticas.aguaTotal.toLocaleString('pt-BR')} mar · {estatisticas.tempoMs} ms
              </p>
            )}

            <div className="divide-y divide-slate-200/10">
              {LISTA_BIOMAS.map((b) => {
                const stats = estatisticas?.porBioma[b.id];
                const qtd = stats?.total ?? 0;
                const pct = totalTerra > 0 ? ((qtd / totalTerra) * 100).toFixed(1) : '0.0';
                const abertoItem = biomaExpandido === b.id;
                const tilesDoBioma = estatisticas?.porBiomaETile[b.id] ?? {};
                const ordenados = Object.entries(tilesDoBioma).sort((a, c) => c[1] - a[1]);

                return (
                  <div key={b.id} className="py-2">
                    <button
                      type="button"
                      onClick={() => setBiomaExpandido(abertoItem ? null : b.id)}
                      className="flex w-full items-center gap-2 text-left text-xs hover:text-white focus-visible:outline-2 focus-visible:outline-[#e7b963]"
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-xs border border-white/15"
                        style={{ backgroundColor: b.corMapa }}
                      />
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-200">
                        {b.nome}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                        {pct}%
                      </span>
                      {abertoItem ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      )}
                    </button>

                    <div className="mt-1 flex items-center justify-between pl-5 text-[11px] text-slate-500 tabular-nums">
                      <span>{qtd.toLocaleString('pt-BR')} tiles</span>
                      <span>
                        {stats?.tiposDistintos ?? 0} ativos / {b.tiles.length} definidos
                      </span>
                    </div>

                    {abertoItem && (
                      <div className="mt-2 space-y-1 pl-5">
                        {ordenados.length === 0 ? (
                          <p className="text-[11px] text-slate-500">
                            Ausente com o clima atual.
                          </p>
                        ) : (
                          ordenados.map(([tid, cont]) => {
                            const tDef = TILES[tid];
                            return (
                              <div
                                key={tid}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="flex min-w-0 items-center gap-1.5 text-slate-300">
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-[1px]"
                                    style={{ backgroundColor: tDef?.cor ?? '#888' }}
                                  />
                                  <span className="truncate">{tDef?.nome ?? tid}</span>
                                </span>
                                <span className="shrink-0 font-mono tabular-nums text-slate-400">
                                  {cont.toLocaleString('pt-BR')}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Rodapé fixo com ponto de início e botão Iniciar */}
      <footer className="shrink-0 space-y-2.5 border-t border-slate-200/12 bg-[#0b1219] px-4 py-3.5">
        {spawn && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="truncate tabular-nums">
              Costa {spawn.x}, {spawn.y} · {totalPois} pontos ocultos
            </span>
            <button
              type="button"
              onClick={onVerSpawn}
              className="flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-[#e7b963] hover:text-[#f6d38b] focus-visible:outline-2 focus-visible:outline-[#e7b963]"
            >
              <Compass className="h-3 w-3" />
              <span>Ver início</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={onIniciarJogo}
          disabled={gerando || !spawn}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#d9a441] px-4 py-2.5 text-sm font-semibold text-[#0c1218] transition-colors hover:bg-[#e7b963] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7b963]"
        >
          <Play className="h-4 w-4 fill-current" />
          <span className="whitespace-nowrap">Iniciar</span>
        </button>
        {temSave && (
          <button
            type="button"
            onClick={onContinuarSave}
            disabled={gerando}
            className="w-full truncate rounded-md border border-slate-200/14 bg-[#141f2a] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1e2d3d] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#e7b963]"
          >
            {resumoSave ? `Continuar (${resumoSave})` : 'Continuar partida salva'}
          </button>
        )}
        <p className="text-[11px] leading-snug text-slate-500">
          Ao iniciar, a ilha fica bloqueada para a partida.
        </p>
      </footer>
    </aside>
  );
}
