/**
 * Controlador de câmera ortográfica isométrica (45° de giro, 35,264° de inclinação).
 *
 * Implementa todos os controles da seção 9:
 *   - WASD e setas (em coordenadas de tela: W sobe na tela)
 *   - Arrastar com botão esquerdo ou do meio (pan)
 *   - Shift: velocidade 2×
 *   - Touch: 1 dedo pan, 2 dedos pinça para zoom centrado
 *   - Edge scrolling opcional
 *   - Roda do mouse: zoom centrado no cursor (0.25× a 3×)
 *   - Teclas + e −: zoom
 *   - Inércia/damping exponencial independente de FPS (deltaTime)
 *   - Limites do mapa com margem de 10 tiles
 *   - Home / Espaço: centralizar na ilha · Duplo clique: centralizar no ponto clicado
 *   - Picking exato tela -> tile por marcha de raio no campo de elevação
 *   - Retângulo/quadrilátero da área visível para o minimapa
 */

import * as THREE from 'three';
import { avaliarAlturaSuperficieMapa } from '../gen/relevoSuperficie';
import { clamp } from '../gen/ruido';
import { ALTURA_AGUA_MAR, type ResultadoGeracaoWorker } from '../tipos';

export const DISTANCIA_CAMERA = 900;
/** Raio orbital constante equivalente a (+900, +900, +900) para comportar montanhas de 100 blocos e mapas 10×. */
export const RAIO_ORBITA = DISTANCIA_CAMERA * Math.sqrt(3);
export const FRUSTUM_BASE = 96;
export const ZOOM_MIN = 0.10;
export const ZOOM_MAX = 14.0;
export const YAW_PADRAO = Math.PI / 4; // 45° isométrico clássico
export const PITCH_PADRAO = Math.atan(Math.SQRT1_2); // ~35,264° isométrico clássico
export const PITCH_MIN = THREE.MathUtils.degToRad(24);
export const PITCH_MAX = THREE.MathUtils.degToRad(74);
const MARGEM_TILES = 10;

const _ray = new THREE.Ray();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _planoMar = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ALTURA_AGUA_MAR);
const _planoAux = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();

function normalizarDeltaAngulo(rad: number): number {
  let d = (rad + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

export interface CallbacksCamera {
  onHoverTile: (gx: number, gz: number) => void;
  onCliqueTile: (gx: number, gz: number) => void;
  onAvaliarAlturaGlobal?: (wx: number, wz: number) => number | null;
}

export class ControladorCameraIsometrica {
  readonly camera: THREE.OrthographicCamera;
  readonly alvo = new THREE.Vector3(0, 0, 0);
  readonly alvoDesejado = new THREE.Vector3(0, 0, 0);
  /** Vetor unitário apontando do alvo para a câmera (usado pelo shader de água). */
  readonly dirParaCamera = new THREE.Vector3(1, 1, 1).normalize();
  zoomAtual = 0.44;
  zoomDesejado = 0.44;
  yawAtual = YAW_PADRAO;
  yawDesejado = YAW_PADRAO;
  pitchAtual = PITCH_PADRAO;
  pitchDesejado = PITCH_PADRAO;
  edgeScrolling = false;
  margemEsquerdaPx = 0;
  modoJogo = false;
  ativo = true;
  onCentralizarCustom: (() => void) | null = null;

  private readonly dom: HTMLElement;
  private readonly callbacks: CallbacksCamera;
  private tamanhoMapa = 256;
  private centroIlha: [number, number] = [128, 128];
  private elevacao: Float32Array | null = null;
  private mapa: ResultadoGeracaoWorker | null = null;
  private largura = 1280;
  private altura = 720;

  private readonly teclas = new Set<string>();
  private modoArraste: 'nenhum' | 'pan' | 'girar' = 'nenhum';
  private moveuNoArraste = false;
  private inicioDragX = 0;
  private inicioDragY = 0;
  private ultimoPointerX = 0;
  private ultimoPointerY = 0;
  private mouseDentro = false;
  private mouseX = -1;
  private mouseY = -1;
  private ultimoPickMs = 0;

  // Estado multi-touch
  private readonly toques = new Map<number, { x: number; y: number }>();
  private distPincaAnterior = 0;
  private anguloPincaAnterior = 0;

  // Buffer pré-alocado para os 4 cantos visíveis no minimapa
  private readonly cantosVisiveis: Array<[number, number]> = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ];

  constructor(dom: HTMLElement, largura: number, altura: number, callbacks: CallbacksCamera) {
    this.dom = dom;
    this.largura = Math.max(1, largura);
    this.altura = Math.max(1, altura);
    this.callbacks = callbacks;

    const aspect = this.largura / this.altura;
    this.camera = new THREE.OrthographicCamera(
      (-FRUSTUM_BASE * aspect) / 2,
      (FRUSTUM_BASE * aspect) / 2,
      FRUSTUM_BASE / 2,
      -FRUSTUM_BASE / 2,
      10,
      4800,
    );
    this.camera.zoom = this.zoomAtual;
    this.camera.updateProjectionMatrix();
    this.aplicarTransformacaoCamera();

    this.vincularEventos();
  }

  configurarMapa(
    tamanho: number,
    centroIlha: [number, number],
    elevacao: Float32Array,
    centralizar = true,
    mapa?: ResultadoGeracaoWorker,
  ): void {
    this.tamanhoMapa = tamanho;
    this.centroIlha = centroIlha;
    this.elevacao = elevacao;
    this.mapa = mapa ?? null;
    if (centralizar) {
      this.centralizarNaIlha(true);
    } else {
      this.limitarAlvo(this.alvoDesejado);
      this.limitarAlvo(this.alvo);
    }
  }

  centralizarNaIlha(imediato = false): void {
    const metade = this.tamanhoMapa * 0.5;
    const wx = this.centroIlha[0] - metade;
    const wz = this.centroIlha[1] - metade;
    this.alvoDesejado.set(wx, 0, wz);

    // Restaura a orientação isométrica padrão pelo menor arco
    this.yawDesejado = this.yawAtual + normalizarDeltaAngulo(YAW_PADRAO - this.yawAtual);
    this.pitchDesejado = PITCH_PADRAO;

    // Zoom inicial enquadra toda a ilha confortavelmente na área livre ao lado do painel
    const zoomIdeal = clamp(102 / Math.max(128, this.tamanhoMapa), ZOOM_MIN, 0.80);
    this.zoomDesejado = clamp(zoomIdeal, ZOOM_MIN, ZOOM_MAX);

    // Compensa a largura do painel lateral esquerdo para centralizar visualmente a ilha na área visível
    if (this.margemEsquerdaPx > 0 && this.largura > this.margemEsquerdaPx + 200) {
      const unidadesPorPx = FRUSTUM_BASE / (this.altura * this.zoomDesejado);
      const deslocDir = -(this.margemEsquerdaPx * 0.5) * unidadesPorPx;
      this.alvoDesejado.x += deslocDir * Math.cos(YAW_PADRAO);
      this.alvoDesejado.z -= deslocDir * Math.sin(YAW_PADRAO);
    }
    this.limitarAlvo(this.alvoDesejado);

    if (imediato) {
      this.alvo.copy(this.alvoDesejado);
      this.zoomAtual = this.zoomDesejado;
      this.yawAtual = YAW_PADRAO;
      this.yawDesejado = YAW_PADRAO;
      this.pitchAtual = PITCH_PADRAO;
      this.camera.zoom = this.zoomAtual;
      this.camera.updateProjectionMatrix();
      this.aplicarTransformacaoCamera();
    }
  }

  irParaTile(gx: number, gz: number, imediato = false, zoomOpcional?: number): void {
    const metade = this.tamanhoMapa * 0.5;
    this.alvoDesejado.set(gx - metade + 0.5, 0, gz - metade + 0.5);
    this.limitarAlvo(this.alvoDesejado);
    if (zoomOpcional !== undefined) {
      this.zoomDesejado = clamp(zoomOpcional, ZOOM_MIN, ZOOM_MAX);
    }
    if (imediato) {
      this.alvo.copy(this.alvoDesejado);
      if (zoomOpcional !== undefined) {
        this.zoomAtual = this.zoomDesejado;
        this.camera.zoom = this.zoomAtual;
        this.camera.updateProjectionMatrix();
      }
      this.aplicarTransformacaoCamera();
    }
  }

  /** Converte um vetor em tela (dx direita, dy baixo) no passo cardinal de grade mais próximo. */
  direcaoTelaParaPasso(dxTela: number, dyTela: number): [number, number] {
    const cosY = Math.cos(this.yawAtual);
    const sinY = Math.sin(this.yawAtual);
    const wx = dxTela * cosY + dyTela * sinY;
    const wz = -dxTela * sinY + dyTela * cosY;
    if (Math.abs(wx) >= Math.abs(wz)) {
      return [wx >= 0 ? 1 : -1, 0];
    }
    return [0, wz >= 0 ? 1 : -1];
  }

  ajustarZoom(fator: number): void {
    this.zoomDesejado = clamp(this.zoomDesejado * fator, ZOOM_MIN, ZOOM_MAX);
  }

  /** Gira a câmera horizontalmente (em radianos) ao redor do alvo atual. */
  girar(deltaYawRad: number): void {
    this.yawDesejado += deltaYawRad;
  }

  /** Restaura o ângulo isométrico padrão mantendo posição e zoom atuais. */
  resetarOrientacao(): void {
    this.yawDesejado = this.yawAtual + normalizarDeltaAngulo(YAW_PADRAO - this.yawAtual);
    this.pitchDesejado = PITCH_PADRAO;
  }

  redimensionar(largura: number, altura: number): void {
    this.largura = Math.max(1, largura);
    this.altura = Math.max(1, altura);
    const aspect = this.largura / this.altura;
    this.camera.left = (-FRUSTUM_BASE * aspect) / 2;
    this.camera.right = (FRUSTUM_BASE * aspect) / 2;
    this.camera.top = FRUSTUM_BASE / 2;
    this.camera.bottom = -FRUSTUM_BASE / 2;
    this.camera.updateProjectionMatrix();
  }

  private limitarAlvo(v: THREE.Vector3): void {
    // Mundo infinito por chunks: mantém apenas limite amplo de segurança numérica
    const limiteInfinito = 100000;
    v.x = clamp(v.x, -limiteInfinito, limiteInfinito);
    v.z = clamp(v.z, -limiteInfinito, limiteInfinito);
    v.y = 0;
  }

  private aplicarTransformacaoCamera(): void {
    const cosP = Math.cos(this.pitchAtual);
    const sinP = Math.sin(this.pitchAtual);
    const sinY = Math.sin(this.yawAtual);
    const cosY = Math.cos(this.yawAtual);

    this.dirParaCamera.set(sinY * cosP, sinP, cosY * cosP);
    this.camera.position.set(
      this.alvo.x + this.dirParaCamera.x * RAIO_ORBITA,
      this.alvo.y + this.dirParaCamera.y * RAIO_ORBITA,
      this.alvo.z + this.dirParaCamera.z * RAIO_ORBITA,
    );
    this.camera.lookAt(this.alvo);
    this.camera.updateMatrixWorld();
  }

  /** Move o alvo em coordenadas de tela (dx > 0 = direita, dy > 0 = baixo) respeitando giro e inclinação. */
  private deslocarTela(dxPx: number, dyPx: number): void {
    const unidadesPorPx = FRUSTUM_BASE / (this.altura * this.zoomAtual);
    const sinP = Math.max(0.25, Math.sin(this.pitchAtual));
    const cosY = Math.cos(this.yawAtual);
    const sinY = Math.sin(this.yawAtual);

    const mundoDir = dxPx * unidadesPorPx;
    const mundoBaixo = (dyPx * unidadesPorPx) / sinP;

    this.alvoDesejado.x += mundoDir * cosY + mundoBaixo * sinY;
    this.alvoDesejado.z += -mundoDir * sinY + mundoBaixo * cosY;
    this.limitarAlvo(this.alvoDesejado);
  }

  /** Aplica zoom mantendo o ponto do terreno sob (clientX, clientY) fixo na tela. */
  private zoomNoPonto(clientX: number, clientY: number, novoZoom: number): void {
    const zClamped = clamp(novoZoom, ZOOM_MIN, ZOOM_MAX);
    if (Math.abs(zClamped - this.zoomDesejado) < 1e-4) return;

    // Ancora na elevação real do tile sob o cursor (evita deriva ao aproximar montanhas)
    let alturaAncora = ALTURA_AGUA_MAR;
    const tile = this.telaParaTile(clientX, clientY);
    if (tile) {
      if (this.mapa) {
        alturaAncora = Math.max(ALTURA_AGUA_MAR, avaliarAlturaSuperficieMapa(this.mapa, tile[0], tile[1], 0.5, 0.5));
      } else if (this.elevacao) {
        alturaAncora = Math.max(ALTURA_AGUA_MAR, this.elevacao[tile[1] * this.tamanhoMapa + tile[0]]);
      }
    }

    const zoomAntigo = this.camera.zoom;
    this.camera.zoom = this.zoomDesejado;
    this.camera.updateProjectionMatrix();
    const antes = this.projetarNoPlanoAltura(clientX, clientY, alturaAncora);
    this.camera.zoom = zClamped;
    this.camera.updateProjectionMatrix();
    const depois = this.projetarNoPlanoAltura(clientX, clientY, alturaAncora);
    this.camera.zoom = zoomAntigo;
    this.camera.updateProjectionMatrix();

    if (antes && depois) {
      this.alvoDesejado.x += antes.x - depois.x;
      this.alvoDesejado.z += antes.z - depois.z;
      this.limitarAlvo(this.alvoDesejado);
    }
    this.zoomDesejado = zClamped;
  }

  private projetarNoPlanoAltura(
    clientX: number,
    clientY: number,
    alturaY = ALTURA_AGUA_MAR,
  ): { x: number; z: number } | null {
    const rect = this.dom.getBoundingClientRect();
    _ndc.set(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
    );
    _raycaster.setFromCamera(_ndc, this.camera);
    _planoAux.constant = -alturaY;
    if (_raycaster.ray.intersectPlane(_planoAux, _hit)) {
      return { x: _hit.x, z: _hit.z };
    }
    return null;
  }

  /**
   * Converte coordenadas de tela em tile (gx, gz) considerando a altura real das colunas 3D.
   * Usa marcha rápida ao longo do raio ortográfico (O(~60), < 0.02 ms, zero GC).
   */
  telaParaTile(clientX: number, clientY: number): [number, number] | null {
    if (!this.elevacao) return null;
    const rect = this.dom.getBoundingClientRect();
    _ndc.set(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
    );
    _raycaster.setFromCamera(_ndc, this.camera);
    _ray.copy(_raycaster.ray);

    const dy = _ray.direction.y;
    if (Math.abs(dy) < 1e-4) return null;

    // Interseção com o plano máximo (y = 120, acima dos picos de 100 blocos) e mínimo (y = -4.2)
    const tInicio = Math.max(0, (120 - _ray.origin.y) / dy);
    const tFim = Math.max(tInicio, (-4.2 - _ray.origin.y) / dy);
    const passo = clamp(0.45 / Math.max(0.45, this.zoomAtual * 0.45), 0.12, 0.55);
    const tam = this.tamanhoMapa;
    const metade = tam * 0.5;
    const elev = this.elevacao;

    for (let t = tInicio; t <= tFim; t += passo) {
      const px = _ray.origin.x + _ray.direction.x * t;
      const py = _ray.origin.y + _ray.direction.y * t;
      const pz = _ray.origin.z + _ray.direction.z * t;
      const gx = Math.floor(px + metade);
      const gz = Math.floor(pz + metade);
      let h: number;
      if (gx >= 0 && gz >= 0 && gx < tam && gz < tam) {
        const u = clamp(px + metade - gx, 0, 1);
        const v = clamp(pz + metade - gz, 0, 1);
        h = this.mapa
          ? Math.max(ALTURA_AGUA_MAR, avaliarAlturaSuperficieMapa(this.mapa, gx, gz, u, v))
          : Math.max(ALTURA_AGUA_MAR, elev[gz * tam + gx]);
      } else {
        const hExt = this.callbacks.onAvaliarAlturaGlobal?.(px, pz);
        if (hExt === null || hExt === undefined) continue;
        h = Math.max(ALTURA_AGUA_MAR, hExt);
      }
      if (py <= h) {
        // Refinamento binário curto para precisão exata em paredes íngremes
        let tMin = Math.max(tInicio, t - passo);
        let tMax = t;
        for (let k = 0; k < 4; k++) {
          const tm = (tMin + tMax) * 0.5;
          const mpx = _ray.origin.x + _ray.direction.x * tm;
          const mpy = _ray.origin.y + _ray.direction.y * tm;
          const mpz = _ray.origin.z + _ray.direction.z * tm;
          const mgx = Math.floor(mpx + metade);
          const mgz = Math.floor(mpz + metade);
          let mh: number;
          if (mgx >= 0 && mgz >= 0 && mgx < tam && mgz < tam) {
            const mu = clamp(mpx + metade - mgx, 0, 1);
            const mv = clamp(mpz + metade - mgz, 0, 1);
            mh = this.mapa
              ? Math.max(ALTURA_AGUA_MAR, avaliarAlturaSuperficieMapa(this.mapa, mgx, mgz, mu, mv))
              : Math.max(ALTURA_AGUA_MAR, elev[mgz * tam + mgx]);
          } else {
            const mhExt = this.callbacks.onAvaliarAlturaGlobal?.(mpx, mpz);
            if (mhExt === null || mhExt === undefined) {
              tMin = tm;
              continue;
            }
            mh = Math.max(ALTURA_AGUA_MAR, mhExt);
          }
          if (mpy <= mh) {
            tMax = tm;
          } else {
            tMin = tm;
          }
        }
        const fx = Math.floor(_ray.origin.x + _ray.direction.x * tMax + metade);
        const fz = Math.floor(_ray.origin.z + _ray.direction.z * tMax + metade);
        return [fx, fz];
      }
    }

    // Fallback no plano do mar
    const p = this.projetarNoPlanoAltura(clientX, clientY, ALTURA_AGUA_MAR);
    if (!p) return null;
    const gx = Math.floor(p.x + metade);
    const gz = Math.floor(p.z + metade);
    return [gx, gz];
  }

  /** Retorna as 4 coordenadas normalizadas [0..1] da área visível para desenhar no minimapa. */
  obterCantosVisiveis(): Array<[number, number]> {
    const metade = this.tamanhoMapa * 0.5;
    const inv = 1 / this.tamanhoMapa;
    const ndcs: ReadonlyArray<readonly [number, number]> = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ];
    for (let i = 0; i < 4; i++) {
      _ndc.set(ndcs[i][0], ndcs[i][1]);
      _raycaster.setFromCamera(_ndc, this.camera);
      if (_raycaster.ray.intersectPlane(_planoMar, _hit)) {
        this.cantosVisiveis[i][0] = (_hit.x + metade) * inv;
        this.cantosVisiveis[i][1] = (_hit.z + metade) * inv;
      }
    }
    return this.cantosVisiveis;
  }

  /** Atualiza posição, rotação e zoom com damping exponencial independente de FPS. */
  atualizar(dt: number, desabilitarDamping = false): void {
    if (!this.ativo) return;
    const dtLim = Math.min(dt, 0.08);
    const rapido = this.teclas.has('ShiftLeft') || this.teclas.has('ShiftRight') ? 2.0 : 1.0;
    // Velocidade em pixels de tela/s (deslocarTela já divide pelo zoomAtual)
    const velBase = 620 * rapido;

    let moveX = 0;
    let moveY = 0;
    if (!this.modoJogo) {
      if (this.teclas.has('KeyA') || this.teclas.has('ArrowLeft')) moveX -= 1;
      if (this.teclas.has('KeyD') || this.teclas.has('ArrowRight')) moveX += 1;
      if (this.teclas.has('KeyW') || this.teclas.has('ArrowUp')) moveY -= 1;
      if (this.teclas.has('KeyS') || this.teclas.has('ArrowDown')) moveY += 1;
    }

    // Edge scrolling opcional
    if (this.edgeScrolling && this.mouseDentro && this.modoArraste === 'nenhum') {
      const margem = 26;
      if (this.mouseX < margem) moveX -= 1 - this.mouseX / margem;
      else if (this.mouseX > this.largura - margem) moveX += 1 - (this.largura - this.mouseX) / margem;
      if (this.mouseY < margem) moveY -= 1 - this.mouseY / margem;
      else if (this.mouseY > this.altura - margem) moveY += 1 - (this.altura - this.mouseY) / margem;
    }

    if (moveX !== 0 || moveY !== 0) {
      const mag = Math.hypot(moveX, moveY);
      if (mag > 1) {
        moveX /= mag;
        moveY /= mag;
      }
      this.deslocarTela(moveX * velBase * dtLim, moveY * velBase * dtLim);
    }

    // Rotação horizontal suave pelas teclas Q e E (no modo jogo, E é usado para interagir/coletar)
    const velYaw = 1.65 * (rapido > 1 ? 1.5 : 1.0);
    if (this.teclas.has('KeyQ')) {
      this.yawDesejado -= velYaw * dtLim;
    }
    if (!this.modoJogo && this.teclas.has('KeyE')) {
      this.yawDesejado += velYaw * dtLim;
    }

    // Zoom suave pelas teclas + e -
    if (this.teclas.has('Equal') || this.teclas.has('NumpadAdd')) {
      this.zoomDesejado = clamp(this.zoomDesejado * Math.pow(3.4, dtLim), ZOOM_MIN, ZOOM_MAX);
    }
    if (this.teclas.has('Minus') || this.teclas.has('NumpadSubtract')) {
      this.zoomDesejado = clamp(this.zoomDesejado * Math.pow(3.4, -dtLim), ZOOM_MIN, ZOOM_MAX);
    }

    const alpha = desabilitarDamping ? 1.0 : 1 - Math.exp(-12.0 * dtLim);
    const alphaAlvo = desabilitarDamping
      ? 1.0
      : this.modoJogo && this.modoArraste === 'nenhum'
        ? 1 - Math.exp(-6.5 * dtLim)
        : alpha;
    this.alvo.lerp(this.alvoDesejado, alphaAlvo);
    this.yawAtual = THREE.MathUtils.lerp(this.yawAtual, this.yawDesejado, alpha);
    this.pitchAtual = THREE.MathUtils.lerp(this.pitchAtual, this.pitchDesejado, alpha);

    // Interpolação logarítmica para sensação uniforme entre 0.25× e 14×
    const novoZoom = desabilitarDamping
      ? this.zoomDesejado
      : this.zoomAtual * Math.pow(this.zoomDesejado / this.zoomAtual, alpha);
    if (Math.abs(novoZoom - this.zoomAtual) > 1e-5) {
      this.zoomAtual = novoZoom;
      this.camera.zoom = this.zoomAtual;
      this.camera.updateProjectionMatrix();
    }
    this.aplicarTransformacaoCamera();
  }

  private digitandoEmInput(alvo: EventTarget | null): boolean {
    if (!(alvo instanceof HTMLElement)) return false;
    const tag = alvo.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || alvo.isContentEditable;
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (!this.ativo) return;
    if (this.digitandoEmInput(e.target)) return;
    if (e.metaKey || e.ctrlKey) return;
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    if (e.code === 'Home' || e.code === 'Space') {
      if (this.onCentralizarCustom) this.onCentralizarCustom();
      else this.centralizarNaIlha(false);
      return;
    }
    if (e.code === 'KeyR') {
      this.resetarOrientacao();
      return;
    }
    this.teclas.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.teclas.delete(e.code);
  };

  private readonly onBlur = () => {
    this.teclas.clear();
    this.modoArraste = 'nenhum';
    this.dom.style.cursor = 'grab';
    this.mouseDentro = false;
    this.toques.clear();
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (!this.ativo) return;
    if (e.pointerType === 'touch') {
      this.toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dom.setPointerCapture(e.pointerId);
      if (this.toques.size === 2) {
        const pts = Array.from(this.toques.values());
        this.distPincaAnterior = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.anguloPincaAnterior = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        this.modoArraste = 'nenhum';
      } else if (this.toques.size === 1) {
        this.modoArraste = 'pan';
        this.moveuNoArraste = false;
        this.inicioDragX = e.clientX;
        this.inicioDragY = e.clientY;
        this.ultimoPointerX = e.clientX;
        this.ultimoPointerY = e.clientY;
      }
      return;
    }

    // Botão direito (2) ou Alt/Ctrl + esquerdo gira e inclina a câmera
    if (e.button === 2 || (e.button === 0 && (e.altKey || e.ctrlKey))) {
      e.preventDefault();
      this.modoArraste = 'girar';
      this.moveuNoArraste = false;
      this.inicioDragX = e.clientX;
      this.inicioDragY = e.clientY;
      this.ultimoPointerX = e.clientX;
      this.ultimoPointerY = e.clientY;
      this.dom.setPointerCapture(e.pointerId);
      this.dom.style.cursor = 'move';
      return;
    }

    // Botão esquerdo (0) ou do meio (1) inicia pan
    if (e.button === 0 || e.button === 1) {
      if (e.button === 1) e.preventDefault();
      this.modoArraste = 'pan';
      this.moveuNoArraste = false;
      this.inicioDragX = e.clientX;
      this.inicioDragY = e.clientY;
      this.ultimoPointerX = e.clientX;
      this.ultimoPointerY = e.clientY;
      this.dom.setPointerCapture(e.pointerId);
      this.dom.style.cursor = 'grabbing';
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (!this.ativo) return;
    const rect = this.dom.getBoundingClientRect();
    this.mouseX = e.clientX - rect.left;
    this.mouseY = e.clientY - rect.top;
    this.mouseDentro = true;

    if (e.pointerType === 'touch' && this.toques.has(e.pointerId)) {
      const ant = this.toques.get(e.pointerId)!;
      const dx = e.clientX - ant.x;
      const dy = e.clientY - ant.y;
      this.toques.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.toques.size === 2) {
        const pts = Array.from(this.toques.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        if (this.distPincaAnterior > 10) {
          const fator = dist / this.distPincaAnterior;
          const midX = (pts[0].x + pts[1].x) * 0.5;
          const midY = (pts[0].y + pts[1].y) * 0.5;
          this.zoomNoPonto(midX, midY, this.zoomDesejado * fator);
          const dAng = normalizarDeltaAngulo(ang - this.anguloPincaAnterior);
          if (Math.abs(dAng) < 0.35) {
            this.yawDesejado += dAng;
          }
        }
        this.distPincaAnterior = dist;
        this.anguloPincaAnterior = ang;
        return;
      }
      if (this.toques.size === 1 && this.modoArraste === 'pan') {
        if (Math.hypot(e.clientX - this.inicioDragX, e.clientY - this.inicioDragY) > 6) {
          this.moveuNoArraste = true;
        }
        this.deslocarTela(-dx, -dy);
      }
      return;
    }

    if (this.modoArraste !== 'nenhum') {
      const dx = e.clientX - this.ultimoPointerX;
      const dy = e.clientY - this.ultimoPointerY;
      this.ultimoPointerX = e.clientX;
      this.ultimoPointerY = e.clientY;
      if (Math.hypot(e.clientX - this.inicioDragX, e.clientY - this.inicioDragY) > 4) {
        this.moveuNoArraste = true;
      }
      if (this.modoArraste === 'girar') {
        this.yawDesejado -= dx * 0.0068;
        this.pitchDesejado = clamp(this.pitchDesejado + dy * 0.0052, PITCH_MIN, PITCH_MAX);
      } else {
        this.deslocarTela(-dx, -dy);
      }
      return;
    }

    // Hover picking com throttle (~45 ms)
    const agora = performance.now();
    if (agora - this.ultimoPickMs > 45) {
      this.ultimoPickMs = agora;
      const tile = this.telaParaTile(e.clientX, e.clientY);
      if (tile) {
        this.callbacks.onHoverTile(tile[0], tile[1]);
      } else {
        this.callbacks.onHoverTile(-1, -1);
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (!this.ativo) return;
    if (e.pointerType === 'touch') {
      this.toques.delete(e.pointerId);
      if (this.toques.size === 0 && this.modoArraste === 'pan' && !this.moveuNoArraste) {
        const tile = this.telaParaTile(e.clientX, e.clientY);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
      }
      if (this.toques.size < 2) this.distPincaAnterior = 0;
      if (this.toques.size === 0) this.modoArraste = 'nenhum';
      return;
    }

    if (this.modoArraste !== 'nenhum') {
      const eraPan = this.modoArraste === 'pan';
      this.modoArraste = 'nenhum';
      this.dom.style.cursor = 'grab';
      if (this.dom.hasPointerCapture(e.pointerId)) {
        this.dom.releasePointerCapture(e.pointerId);
      }
      if (eraPan && !this.moveuNoArraste && e.button === 0) {
        const tile = this.telaParaTile(e.clientX, e.clientY);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
      }
    }
  };

  private readonly onPointerLeave = () => {
    this.mouseDentro = false;
    if (this.modoArraste === 'nenhum') {
      this.callbacks.onHoverTile(-1, -1);
    }
  };

  private readonly onWheel = (e: WheelEvent) => {
    if (!this.ativo) return;
    e.preventDefault();
    const passo = Math.abs(e.deltaY) < 40 ? 1.07 : 1.18;
    const fator = e.deltaY < 0 ? passo : 1 / passo;
    this.zoomNoPonto(e.clientX, e.clientY, this.zoomDesejado * fator);
  };

  private readonly onDblClick = (e: MouseEvent) => {
    if (!this.ativo) return;
    const tile = this.telaParaTile(e.clientX, e.clientY);
    if (tile) {
      const metade = this.tamanhoMapa * 0.5;
      this.alvoDesejado.set(tile[0] - metade + 0.5, 0, tile[1] - metade + 0.5);
      this.limitarAlvo(this.alvoDesejado);
      return;
    }
    const p = this.projetarNoPlanoAltura(e.clientX, e.clientY, ALTURA_AGUA_MAR);
    if (p) {
      this.alvoDesejado.set(p.x, 0, p.z);
      this.limitarAlvo(this.alvoDesejado);
    }
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private vincularEventos(): void {
    this.dom.style.cursor = 'grab';
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.dom.addEventListener('pointerdown', this.onPointerDown);
    this.dom.addEventListener('pointermove', this.onPointerMove);
    this.dom.addEventListener('pointerup', this.onPointerUp);
    this.dom.addEventListener('pointercancel', this.onPointerUp);
    this.dom.addEventListener('pointerleave', this.onPointerLeave);
    this.dom.addEventListener('wheel', this.onWheel, { passive: false });
    this.dom.addEventListener('dblclick', this.onDblClick);
    this.dom.addEventListener('contextmenu', this.onContextMenu);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.dom.removeEventListener('pointerdown', this.onPointerDown);
    this.dom.removeEventListener('pointermove', this.onPointerMove);
    this.dom.removeEventListener('pointerup', this.onPointerUp);
    this.dom.removeEventListener('pointercancel', this.onPointerUp);
    this.dom.removeEventListener('pointerleave', this.onPointerLeave);
    this.dom.removeEventListener('wheel', this.onWheel);
    this.dom.removeEventListener('dblclick', this.onDblClick);
    this.dom.removeEventListener('contextmenu', this.onContextMenu);
  }
}
