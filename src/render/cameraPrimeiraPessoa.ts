/**
 * Controlador de câmera e física em primeira pessoa (PerspectiveCamera).
 *
 * Física do personagem (1 tile vertical = ALTURA_LAJE = 0.25):
 *   - Pés iniciam no tile 1 (`footY`); altura total = 7 tiles (1.75 u); câmera no tile 6 (1.50 u acima dos pés)
 *   - Na água: pés afundam até metade do tile 5 (4.5 tiles abaixo da água), velocidade muito lenta e gasta energia
 *   - 3 velocidades:
 *       normal (plano / inclinação ≤ 2)
 *       lento (inclinação 3)
 *       muito lento (inclinação 4 ou água)
 *   - Correr (Shift): 1.5× velocidade normal, gasta energia
 *   - Inclinação 4: subir gasta energia; parar de se mover faz escorregar para baixo
 *   - Inclinação > 4: bloqueada a pé (só é possível subir pulando)
 *   - Pulo (Space): altura de 3 tiles (0.75 u), gasta energia
 *   - Colisão 3D cilíndrica contra árvores e objetos sólidos (permite pular/subir em pedras e troncos)
 */

import * as THREE from 'three';
import { avaliarAlturaSuperficieMapa } from '../gen/relevoSuperficie';
import { clamp } from '../gen/ruido';
import { ALTURA_AGUA_MAR, ALTURA_LAJE, type ResultadoGeracaoWorker } from '../tipos';

export const FOV_PRIMEIRA_PESSOA = 70;
/** Altura total do personagem: 7 tiles verticais (1.75 u). */
export const ALTURA_PERSONAGEM = 7 * ALTURA_LAJE;
/** Câmera posicionada no tile 6 acima dos pés (1.50 u). */
export const OLHO_ALTURA = 6 * ALTURA_LAJE;
/** Na água, os pés afundam até metade do tile 5 (4.5 tiles abaixo da superfície). */
const PROFUNDIDADE_AGUA_CORPO = 4.5 * ALTURA_LAJE;
/** Raio horizontal do cilindro do jogador para colisão 3D. */
const RAIO_JOGADOR = 0.34;
export const PITCH_FP_MAX = 1.38;
export const DISTANCIA_INTERACAO_FP = 6.5;

const VEL_NORMAL = 4.6;
const VEL_CORRER = VEL_NORMAL * 1.5;
const VEL_LENTO = 2.75;
const VEL_MUITO_LENTO = 1.55;
const VEL_DESLIZE = 2.65;

const ALTURA_PULO = 3 * ALTURA_LAJE; // 3 tiles verticais (0.75 u)
const ALTURA_MAX_ESCALADA = 6 * ALTURA_LAJE; // até 6 tiles verticais ao escalar pulando (1.50 u)
const DURACAO_ESCALADA = 0.54;
const ENERGIA_MIN_ESCALADA = 25;
const GRAVIDADE = 22.0;
const VEL_PULO = Math.sqrt(2 * GRAVIDADE * ALTURA_PULO);

const CUSTO_ENERGIA_CORRER = 24;   // por segundo
const CUSTO_ENERGIA_PULO = 14;     // por pulo
const CUSTO_ENERGIA_ESCALADA = 18; // por segundo em inclinação 4
const CUSTO_ENERGIA_AGUA = 14;     // por segundo na água
const REGEN_ENERGIA_PARADO = 28;   // por segundo
const REGEN_ENERGIA_ANDANDO = 12;  // por segundo

const _ray = new THREE.Ray();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _planoMar = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ALTURA_AGUA_MAR);
const _hit = new THREE.Vector3();
const _frente = new THREE.Vector3();
const _direita = new THREE.Vector3();

export interface InfoTerrenoFP {
  naAgua: boolean;
  naPonte: boolean;
  naJangada: boolean;
  lentoFloresta: boolean;
  lentoSubida: boolean;
}

export interface CallbacksPrimeiraPessoa {
  onHoverTile: (gx: number, gz: number) => void;
  onCliqueTile: (gx: number, gz: number) => void;
  onTentarCruzarTile: (novoX: number, novoZ: number, antigoX: number, antigoZ: number) => boolean;
  onObterInfoTerreno: (gx: number, gz: number) => InfoTerrenoFP;
  onPointerLockChange: (ativo: boolean) => void;
  onAvaliarAlturaGlobal?: (wx: number, wz: number) => number | null;
  onResolverColisao3D?: (
    x: number,
    z: number,
    footY: number,
    alturaJogador: number,
    raioJogador: number,
  ) => [number, number];
  onObterTopoObjeto3D?: (
    x: number,
    z: number,
    footY: number,
    raioJogador: number,
  ) => number | null;
  onEnergiaChange?: (energia: number) => void;
}

export class ControladorPrimeiraPessoa {
  readonly camera: THREE.PerspectiveCamera;
  readonly dirParaCamera = new THREE.Vector3(0, 0.35, 1).normalize();
  readonly posicao = new THREE.Vector3(0, OLHO_ALTURA, 0);

  ativo = false;
  permitirPointerLock = true;
  pointerLockAtivo = false;
  yaw = 0;
  pitch = -0.06;
  energia = 100;

  private readonly dom: HTMLElement;
  private readonly callbacks: CallbacksPrimeiraPessoa;
  private mapa: ResultadoGeracaoWorker | null = null;
  private tamanhoMapa = 256;
  private elevacao: Float32Array | null = null;
  private largura = 1280;
  private altura = 720;

  private footY = 0;
  private velY = 0;
  private noChao = true;
  private naAguaAtual = false;
  private eyeYAtual = OLHO_ALTURA;
  private yawInicial = 0;
  private tempoAcum = 0;
  private fasePasso = 0;
  private pesoMovimento = 0;
  private pesoAgua = 0;
  private ultimaEnergiaEmitida = 100;

  private escalando = false;
  private escaladaT = 0;
  private escInicioX = 0;
  private escInicioZ = 0;
  private escInicioFootY = 0;
  private escAlvoX = 0;
  private escAlvoZ = 0;
  private escAlvoFootY = 0;
  private escPitchOffset = 0;
  private escRollOffset = 0;

  private readonly teclas = new Set<string>();
  private arrastando = false;
  private moveuNoArraste = false;
  private inicioDragX = 0;
  private inicioDragY = 0;
  private ultimoPointerX = 0;
  private ultimoPointerY = 0;
  private ultimoCursorX = 0;
  private ultimoCursorY = 0;
  private ultimoPickMs = 0;
  private toqueIdAtivo: number | null = null;

  private readonly cantosVisiveis: Array<[number, number]> = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ];

  private readonly infoPadrao: InfoTerrenoFP = {
    naAgua: false,
    naPonte: false,
    naJangada: false,
    lentoFloresta: false,
    lentoSubida: false,
  };

  constructor(
    dom: HTMLElement,
    largura: number,
    altura: number,
    callbacks: CallbacksPrimeiraPessoa,
  ) {
    this.dom = dom;
    this.largura = Math.max(1, largura);
    this.altura = Math.max(1, altura);
    this.callbacks = callbacks;

    this.camera = new THREE.PerspectiveCamera(
      FOV_PRIMEIRA_PESSOA,
      this.largura / this.altura,
      0.05,
      1200,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(this.posicao);
    this.aplicarOrientacao();

    this.vincularEventos();
  }

  configurarMapa(tamanho: number, mapa: ResultadoGeracaoWorker): void {
    this.tamanhoMapa = tamanho;
    this.mapa = mapa;
    this.elevacao = mapa.elevacao;
    const metade = tamanho * 0.5;
    this.posicionarNoTile(Math.floor(metade), Math.floor(metade), this.yaw);
  }

  definirAtivo(ativo: boolean): void {
    if (this.ativo === ativo) return;
    this.ativo = ativo;
    this.teclas.clear();
    this.arrastando = false;
    this.toqueIdAtivo = null;
    if (!ativo) {
      this.sairPointerLock();
      this.dom.style.cursor = 'grab';
    } else {
      this.dom.style.cursor = 'crosshair';
      this.escalando = false;
      this.escPitchOffset = 0;
      this.escRollOffset = 0;
      this.energia = 100;
      this.emitirEnergia(true);
      this.aplicarOrientacao();
    }
  }

  definirPermitirPointerLock(permitir: boolean): void {
    this.permitirPointerLock = permitir;
    if (!permitir && this.pointerLockAtivo) {
      this.sairPointerLock();
    }
  }

  sairPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.dom) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignora erro caso navegador/iframe impeça saída
      }
    }
  }

  solicitarPointerLock(): void {
    if (!this.ativo || !this.permitirPointerLock) return;
    if (typeof document === 'undefined' || document.pointerLockElement === this.dom) return;
    try {
      const req = this.dom.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (req && typeof req.catch === 'function') {
        req.catch(() => {
          // Iframe ou navegador pode bloquear pointer lock; drag-to-look continua ativo
        });
      }
    } catch {
      // Fallback silencioso para drag-to-look
    }
  }

  private emitirEnergia(forcar = false): void {
    if (forcar || Math.abs(this.energia - this.ultimaEnergiaEmitida) >= 0.4 || (this.energia >= 99.9 && this.ultimaEnergiaEmitida < 100)) {
      this.ultimaEnergiaEmitida = this.energia;
      this.callbacks.onEnergiaChange?.(this.energia);
    }
  }

  posicionarNoTile(gx: number, gz: number, yawOpcional?: number, pitchOpcional?: number): void {
    const metade = this.tamanhoMapa * 0.5;
    this.posicao.x = gx - metade + 0.5;
    this.posicao.z = gz - metade + 0.5;
    if (yawOpcional !== undefined) {
      this.yaw = yawOpcional;
      this.yawInicial = yawOpcional;
    }
    if (pitchOpcional !== undefined) {
      this.pitch = clamp(pitchOpcional, -PITCH_FP_MAX, PITCH_FP_MAX);
    }
    const hSolo = this.avaliarAlturaSolo(this.posicao.x, this.posicao.z);
    const naAgua = hSolo < ALTURA_AGUA_MAR - 0.02;
    this.footY = naAgua ? Math.max(hSolo, ALTURA_AGUA_MAR - PROFUNDIDADE_AGUA_CORPO) : Math.max(ALTURA_AGUA_MAR, hSolo);
    this.velY = 0;
    this.noChao = true;
    this.naAguaAtual = naAgua;
    this.pesoAgua = naAgua ? 1 : 0;
    this.escalando = false;
    this.escPitchOffset = 0;
    this.escRollOffset = 0;
    this.eyeYAtual = this.footY + OLHO_ALTURA;
    this.posicao.y = this.eyeYAtual;
    this.energia = 100;
    this.emitirEnergia(true);
    this.aplicarOrientacao();
  }

  obterTileAtual(): [number, number] {
    const metade = this.tamanhoMapa * 0.5;
    return [
      Math.floor(this.posicao.x + metade),
      Math.floor(this.posicao.z + metade),
    ];
  }

  obterFrenteHorizontal(out: THREE.Vector3): THREE.Vector3 {
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return out;
  }

  girar(deltaYawRad: number): void {
    this.yaw += deltaYawRad;
    this.aplicarOrientacao();
  }

  resetarOrientacao(): void {
    this.yaw = this.yawInicial;
    this.pitch = -0.05;
    this.aplicarOrientacao();
  }

  redimensionar(largura: number, altura: number): void {
    this.largura = Math.max(1, largura);
    this.altura = Math.max(1, altura);
    this.camera.aspect = this.largura / this.altura;
    this.camera.updateProjectionMatrix();
  }

  private avaliarAlturaSolo(wx: number, wz: number): number {
    if (!this.mapa || !this.elevacao) return ALTURA_AGUA_MAR;
    const tam = this.tamanhoMapa;
    const metade = tam * 0.5;
    const fx = wx + metade;
    const fz = wz + metade;
    if (fx < 0 || fz < 0 || fx >= tam - 0.001 || fz >= tam - 0.001) {
      return this.callbacks.onAvaliarAlturaGlobal?.(wx, wz) ?? ALTURA_AGUA_MAR;
    }
    const gx = Math.floor(fx);
    const gz = Math.floor(fz);
    const u = clamp(fx - gx, 0, 1);
    const v = clamp(fz - gz, 0, 1);
    return avaliarAlturaSuperficieMapa(this.mapa, gx, gz, u, v);
  }

  /** Estima o gradiente contínuo (dh/dx, dh/dz) ao redor de (wx, wz). */
  private avaliarGradiente(wx: number, wz: number): [number, number, number] {
    const eps = 0.28;
    const hE = this.avaliarAlturaSolo(wx + eps, wz);
    const hW = this.avaliarAlturaSolo(wx - eps, wz);
    const hS = this.avaliarAlturaSolo(wx, wz + eps);
    const hN = this.avaliarAlturaSolo(wx, wz - eps);
    const dhdx = (hE - hW) / (2 * eps);
    const dhdz = (hS - hN) / (2 * eps);
    const inclLajes = Math.hypot(dhdx, dhdz) / ALTURA_LAJE;
    return [dhdx, dhdz, inclLajes];
  }

  private aplicarOrientacao(): void {
    // Empurra a posição visual da câmera para fora de paredes próximas (suspenso durante a escalada para subir suave)
    let cx = this.posicao.x;
    let cz = this.posicao.z;
    const hCentro = this.avaliarAlturaSolo(cx, cz);
    const cy = Math.max(this.posicao.y, hCentro + 0.36);

    if (!this.escalando) {
      const rClip = 0.22;
      const limY = cy - 0.06;
      const diag = rClip * 0.7071;
      let pushX = 0;
      let pushZ = 0;
      const checarParede = (ox: number, oz: number) => {
        const h = this.avaliarAlturaSolo(cx + ox, cz + oz);
        if (h > limY) {
          const len = Math.hypot(ox, oz) || 1;
          pushX -= (ox / len) * 0.09;
          pushZ -= (oz / len) * 0.09;
        }
      };
      checarParede(rClip, 0);
      checarParede(-rClip, 0);
      checarParede(0, rClip);
      checarParede(0, -rClip);
      checarParede(diag, diag);
      checarParede(-diag, diag);
      checarParede(diag, -diag);
      checarParede(-diag, -diag);

      const pLen = Math.hypot(pushX, pushZ);
      if (pLen > 1e-4) {
        const maxPush = 0.22;
        const esc = pLen > maxPush ? maxPush / pLen : 1;
        const nx = cx + pushX * esc;
        const nz = cz + pushZ * esc;
        if (this.avaliarAlturaSolo(nx, nz) <= cy - 0.08) {
          cx = nx;
          cz = nz;
        }
      }
    }

    const pitchEfetivo = clamp(this.pitch + this.escPitchOffset, -PITCH_FP_MAX, PITCH_FP_MAX);
    this.camera.position.set(cx, cy, cz);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = pitchEfetivo;
    this.camera.rotation.z = this.escRollOffset;
    this.camera.updateMatrixWorld();

    const cosP = Math.cos(pitchEfetivo);
    this.dirParaCamera.set(
      Math.sin(this.yaw) * cosP,
      Math.max(0.15, -Math.sin(pitchEfetivo)),
      Math.cos(this.yaw) * cosP,
    ).normalize();
  }

  obterTileNaTela(clientX: number, clientY: number, usarCentro = false): [number, number] | null {
    if (!this.elevacao) return null;
    if (usarCentro) {
      _ndc.set(0, 0);
    } else {
      const rect = this.dom.getBoundingClientRect();
      _ndc.set(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      );
    }
    _raycaster.setFromCamera(_ndc, this.camera);
    _ray.copy(_raycaster.ray);

    const tam = this.tamanhoMapa;
    const metade = tam * 0.5;
    const maxDist = 28;
    const passo = 0.22;

    for (let t = 0.4; t <= maxDist; t += passo) {
      const px = _ray.origin.x + _ray.direction.x * t;
      const py = _ray.origin.y + _ray.direction.y * t;
      const pz = _ray.origin.z + _ray.direction.z * t;
      const gx = Math.floor(px + metade);
      const gz = Math.floor(pz + metade);
      let h: number;
      if (gx < 0 || gz < 0 || gx >= tam || gz >= tam) {
        const hg = this.callbacks.onAvaliarAlturaGlobal?.(px, pz);
        if (hg === null || hg === undefined) continue;
        h = Math.max(ALTURA_AGUA_MAR, hg);
      } else {
        const u = clamp(px + metade - gx, 0, 1);
        const v = clamp(pz + metade - gz, 0, 1);
        h = this.mapa
          ? Math.max(ALTURA_AGUA_MAR, avaliarAlturaSuperficieMapa(this.mapa, gx, gz, u, v))
          : Math.max(ALTURA_AGUA_MAR, this.elevacao[gz * tam + gx]);
      }
      if (py <= h + 0.08) {
        return [gx, gz];
      }
    }

    if (_ray.direction.y < -0.02 && _ray.intersectPlane(_planoMar, _hit)) {
      const dist = _hit.distanceTo(_ray.origin);
      if (dist <= 40) {
        const gx = Math.floor(_hit.x + metade);
        const gz = Math.floor(_hit.z + metade);
        return [gx, gz];
      }
    }
    return null;
  }

  obterCantosVisiveis(): Array<[number, number]> {
    const metade = this.tamanhoMapa * 0.5;
    const inv = 1 / this.tamanhoMapa;
    const alcance = Math.min(28, this.tamanhoMapa * 0.22);
    const meiaAbertura = 0.62;

    const px = this.posicao.x;
    const pz = this.posicao.z;

    const fx0 = px - Math.sin(this.yaw - meiaAbertura) * alcance;
    const fz0 = pz - Math.cos(this.yaw - meiaAbertura) * alcance;
    const fx1 = px - Math.sin(this.yaw + meiaAbertura) * alcance;
    const fz1 = pz - Math.cos(this.yaw + meiaAbertura) * alcance;

    const bx0 = px + Math.cos(this.yaw) * 1.4;
    const bz0 = pz - Math.sin(this.yaw) * 1.4;
    const bx1 = px - Math.cos(this.yaw) * 1.4;
    const bz1 = pz + Math.sin(this.yaw) * 1.4;

    this.cantosVisiveis[0][0] = (fx0 + metade) * inv;
    this.cantosVisiveis[0][1] = (fz0 + metade) * inv;
    this.cantosVisiveis[1][0] = (fx1 + metade) * inv;
    this.cantosVisiveis[1][1] = (fz1 + metade) * inv;
    this.cantosVisiveis[2][0] = (bx1 + metade) * inv;
    this.cantosVisiveis[2][1] = (bz1 + metade) * inv;
    this.cantosVisiveis[3][0] = (bx0 + metade) * inv;
    this.cantosVisiveis[3][1] = (bz0 + metade) * inv;
    return this.cantosVisiveis;
  }

  private podeSubirPara(nx: number, nz: number, baseFootY: number): boolean {
    const limite = this.noChao
      ? baseFootY + 4.0 * ALTURA_LAJE + 0.08
      : baseFootY + 2.5 * ALTURA_LAJE + 0.05;

    // Testa o centro e 8 pontos ao redor do corpo para manter margem contra paredes (impede clipping)
    const r = 0.26;
    const d = r * 0.7071;
    if (this.avaliarAlturaSolo(nx, nz) > limite) return false;
    if (this.avaliarAlturaSolo(nx + r, nz) > limite) return false;
    if (this.avaliarAlturaSolo(nx - r, nz) > limite) return false;
    if (this.avaliarAlturaSolo(nx, nz + r) > limite) return false;
    if (this.avaliarAlturaSolo(nx, nz - r) > limite) return false;
    if (this.avaliarAlturaSolo(nx + d, nz + d) > limite) return false;
    if (this.avaliarAlturaSolo(nx - d, nz + d) > limite) return false;
    if (this.avaliarAlturaSolo(nx + d, nz - d) > limite) return false;
    if (this.avaliarAlturaSolo(nx - d, nz - d) > limite) return false;
    return true;
  }

  private tentarIniciarEscalada(baseFootY: number): boolean {
    if (this.energia < ENERGIA_MIN_ESCALADA) return false;
    _frente.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    const minSubida = ALTURA_PULO + 0.02;
    const maxSubida = ALTURA_MAX_ESCALADA + 0.14;
    const distancias = [0.65, 0.95, 1.25];

    for (let k = 0; k < distancias.length; k++) {
      const d = distancias[k];
      const ax = this.posicao.x + _frente.x * d;
      const az = this.posicao.z + _frente.z * d;
      const hAlvo = this.avaliarAlturaSolo(ax, az);
      const subida = hAlvo - baseFootY;
      if (subida > minSubida && subida <= maxSubida) {
        // Garante que o topo do tile adjacente superior seja relativamente apoiável
        const alvoFinalX = this.posicao.x + _frente.x * Math.max(d, 0.85);
        const alvoFinalZ = this.posicao.z + _frente.z * Math.max(d, 0.85);
        const hFinal = this.avaliarAlturaSolo(alvoFinalX, alvoFinalZ);
        if (hFinal - hAlvo > 0.38) continue;

        this.escalando = true;
        this.escaladaT = 0;
        this.escInicioX = this.posicao.x;
        this.escInicioZ = this.posicao.z;
        this.escInicioFootY = this.footY;
        this.escAlvoX = alvoFinalX;
        this.escAlvoZ = alvoFinalZ;
        this.escAlvoFootY = Math.max(hAlvo, hFinal);
        this.velY = 0;
        this.noChao = false;
        // Escalada sempre consome toda a barra de energia
        this.energia = 0;
        this.emitirEnergia(true);
        return true;
      }
    }
    return false;
  }

  atualizar(dt: number, desabilitarDamping = false): void {
    if (!this.ativo) return;
    const dtLim = Math.min(dt, 0.06);
    this.tempoAcum += dtLim;

    // Animação contínua de escalada (sobe inclinando a câmera suavemente para cima e se alinha no topo)
    if (this.escalando) {
      this.escaladaT = Math.min(1, this.escaladaT + dtLim / DURACAO_ESCALADA);
      const t = this.escaladaT;

      const faseSubida = 0.56;
      let horizFrac: number;
      let vertFrac: number;
      if (t <= faseSubida) {
        const u = t / faseSubida;
        vertFrac = 1 - Math.pow(1 - u, 3); // easeOutCubic rápido para cima
        horizFrac = u * 0.24;
      } else {
        const u = (t - faseSubida) / (1 - faseSubida);
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        vertFrac = 1.0 + Math.sin(u * Math.PI) * 0.04;
        horizFrac = 0.24 + ease * 0.76;
      }

      this.posicao.x = THREE.MathUtils.lerp(this.escInicioX, this.escAlvoX, horizFrac);
      this.posicao.z = THREE.MathUtils.lerp(this.escInicioZ, this.escAlvoZ, horizFrac);
      this.footY = THREE.MathUtils.lerp(this.escInicioFootY, this.escAlvoFootY, vertFrac);
      this.eyeYAtual = this.footY + OLHO_ALTURA;
      this.posicao.y = this.eyeYAtual;

      // Balanço suave: inclina para cima ao subir e realinha exatamente para frente ao pousar
      this.escPitchOffset = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.36;
      this.escRollOffset = Math.sin(t * Math.PI * 2) * 0.042;
      this.energia = 0;
      this.emitirEnergia();
      this.aplicarOrientacao();

      if (t >= 1) {
        this.escalando = false;
        this.escPitchOffset = 0;
        this.escRollOffset = 0;
        this.footY = this.escAlvoFootY;
        this.eyeYAtual = this.footY + OLHO_ALTURA;
        this.posicao.y = this.eyeYAtual;
        this.velY = 0;
        this.noChao = true;
        this.aplicarOrientacao();
      }
      return;
    }

    let fwd = 0;
    let strafe = 0;
    if (this.teclas.has('KeyW') || this.teclas.has('ArrowUp')) fwd += 1;
    if (this.teclas.has('KeyS') || this.teclas.has('ArrowDown')) fwd -= 1;
    if (this.teclas.has('KeyD') || this.teclas.has('ArrowRight')) strafe += 1;
    if (this.teclas.has('KeyA') || this.teclas.has('ArrowLeft')) strafe -= 1;
    const querPular = this.teclas.has('Space');
    const querCorrer = this.teclas.has('ShiftLeft') || this.teclas.has('ShiftRight');
    const tentandoMover = fwd !== 0 || strafe !== 0;

    // 1. Amostra relevo e água atuais
    const hSoloAtual = this.avaliarAlturaSolo(this.posicao.x, this.posicao.z);
    const [dhdx, dhdz, inclLajes] = this.avaliarGradiente(this.posicao.x, this.posicao.z);
    const [gxAtual, gzAtual] = this.obterTileAtual();
    const dentro = gxAtual >= 0 && gzAtual >= 0 && gxAtual < this.tamanhoMapa && gzAtual < this.tamanhoMapa;
    const info = dentro ? (this.callbacks.onObterInfoTerreno(gxAtual, gzAtual) ?? this.infoPadrao) : this.infoPadrao;

    const naAgua = hSoloAtual < ALTURA_AGUA_MAR - 0.03 && !info.naPonte && !info.naJangada;
    this.naAguaAtual = naAgua;

    const emInclinacao3 = !naAgua && inclLajes >= 2.55 && inclLajes < 3.55;
    const emInclinacao4 = !naAgua && inclLajes >= 3.55;

    // 2. Energia e velocidade efetiva
    let gastandoEnergia = false;
    let correndo = false;
    let vel = VEL_NORMAL;

    if (naAgua) {
      vel = VEL_MUITO_LENTO;
      gastandoEnergia = true;
      this.energia = Math.max(0, this.energia - CUSTO_ENERGIA_AGUA * dtLim);
    } else if (emInclinacao4) {
      vel = VEL_MUITO_LENTO;
      if (tentandoMover) {
        if (this.energia > 0.5) {
          gastandoEnergia = true;
          this.energia = Math.max(0, this.energia - CUSTO_ENERGIA_ESCALADA * dtLim);
        } else {
          // Sem energia em inclinação 4: perde tração e escorrega
          vel = 0;
        }
      }
    } else if (emInclinacao3) {
      vel = VEL_LENTO;
    } else if (tentandoMover && querCorrer && this.energia > 1) {
      correndo = true;
      vel = VEL_CORRER;
      gastandoEnergia = true;
      this.energia = Math.max(0, this.energia - CUSTO_ENERGIA_CORRER * dtLim);
    }

    // 3. Escalada ao saltar + frente em paredes de até 6 tiles (consome toda a energia)
    if (querPular && fwd > 0 && this.tentarIniciarEscalada(this.footY)) {
      return;
    }

    // 3b. Pulo normal (Space): altura = 3 tiles, gasta energia (também impulsiona na água)
    if (querPular && (this.noChao || naAgua) && this.energia >= CUSTO_ENERGIA_PULO * 0.45 && this.velY <= 0.25) {
      this.velY = naAgua ? VEL_PULO * 0.88 : VEL_PULO;
      this.noChao = false;
      this.energia = Math.max(0, this.energia - CUSTO_ENERGIA_PULO);
      gastandoEnergia = true;
    }

    if (!gastandoEnergia) {
      const regen = tentandoMover ? REGEN_ENERGIA_ANDANDO : REGEN_ENERGIA_PARADO;
      this.energia = Math.min(100, this.energia + regen * dtLim);
    }
    this.emitirEnergia();

    // 4. Deslocamento horizontal (inclui deslize para baixo quando parado em inclinação 4)
    let moveX = 0;
    let moveZ = 0;
    if (tentandoMover && vel > 0) {
      const mag = Math.hypot(fwd, strafe);
      fwd /= mag;
      strafe /= mag;
      _frente.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      _direita.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      moveX = (_frente.x * fwd + _direita.x * strafe) * vel * dtLim;
      moveZ = (_frente.z * fwd + _direita.z * strafe) * vel * dtLim;
    } else if (emInclinacao4 && this.noChao) {
      // Parou de se mover na inclinação 4: cai escorregando na direção da descida
      const gLen = Math.hypot(dhdx, dhdz);
      if (gLen > 0.01) {
        moveX = (-dhdx / gLen) * VEL_DESLIZE * dtLim;
        moveZ = (-dhdz / gLen) * VEL_DESLIZE * dtLim;
      }
    }

    const limInfinito = 100000;
    let candX = clamp(this.posicao.x + moveX, -limInfinito, limInfinito);
    let candZ = clamp(this.posicao.z + moveZ, -limInfinito, limInfinito);

    // Bloqueia subir inclinação > 4 tiles no chão (deslizando nos eixos independentemente)
    const oldX = this.posicao.x;
    const oldZ = this.posicao.z;
    if (candX !== oldX && !this.podeSubirPara(candX, oldZ, this.footY)) {
      candX = oldX;
    }
    if (candZ !== oldZ && !this.podeSubirPara(candX, candZ, this.footY)) {
      candZ = oldZ;
    }

    // Colisão 3D real contra árvores, pedras, cactos, cristais, minérios, ruínas e troncos
    if (this.callbacks.onResolverColisao3D) {
      const [rx, rz] = this.callbacks.onResolverColisao3D(
        candX,
        candZ,
        this.footY,
        ALTURA_PERSONAGEM,
        RAIO_JOGADOR,
      );
      candX = rx;
      candZ = rz;
    }

    this.posicao.x = candX;
    this.posicao.z = candZ;

    // 5. Física vertical (gravidade, superfície do terreno, topo de pedras 3D e afundamento na água)
    const hSoloNovo = this.avaliarAlturaSolo(this.posicao.x, this.posicao.z);
    const topoObjeto = this.callbacks.onObterTopoObjeto3D?.(
      this.posicao.x,
      this.posicao.z,
      this.footY,
      RAIO_JOGADOR,
    ) ?? null;

    const naAguaNova = hSoloNovo < ALTURA_AGUA_MAR - 0.03 && !info.naPonte && !info.naJangada;
    const pisoTerreno = naAguaNova
      ? Math.max(hSoloNovo, ALTURA_AGUA_MAR - PROFUNDIDADE_AGUA_CORPO)
      : hSoloNovo;
    const pisoFinal = topoObjeto !== null ? Math.max(pisoTerreno, topoObjeto) : pisoTerreno;

    if (this.noChao && pisoFinal <= this.footY + 0.08 && this.footY - pisoFinal <= 0.48 && !naAguaNova) {
      // Acompanha suavemente rampas e descidas sem ficar "flutuando"
      this.footY = pisoFinal;
      this.velY = 0;
    } else {
      const grav = naAguaNova ? GRAVIDADE * 0.42 : GRAVIDADE;
      this.velY -= grav * dtLim;
      this.footY += this.velY * dtLim;
      if (this.footY <= pisoFinal) {
        this.footY = pisoFinal;
        this.velY = 0;
        this.noChao = true;
      } else {
        this.noChao = false;
      }
    }

    // 6. Animação de passo e altura final da câmera (tile 6 acima dos pés)
    const alvoMov = tentandoMover && vel > 0 ? 1 : 0;
    this.pesoMovimento = desabilitarDamping
      ? alvoMov
      : THREE.MathUtils.lerp(this.pesoMovimento, alvoMov, 1 - Math.exp(-10 * dtLim));
    const alvoAgua = naAguaNova ? 1 : 0;
    this.pesoAgua = desabilitarDamping
      ? alvoAgua
      : THREE.MathUtils.lerp(this.pesoAgua, alvoAgua, 1 - Math.exp(-7 * dtLim));

    if (this.pesoMovimento > 0.02 && this.noChao) {
      const freq = correndo ? 11.4 : naAguaNova ? 4.0 : emInclinacao4 ? 5.2 : 8.2;
      this.fasePasso += dtLim * freq;
    }

    const bobPasso =
      (1 - this.pesoAgua) * (this.noChao ? 1 : 0) * this.pesoMovimento * Math.sin(this.fasePasso) * 0.044;
    const bobAgua = this.pesoAgua * Math.sin(this.tempoAcum * 2.8) * 0.035;

    const alturaAlvoOlho = this.footY + OLHO_ALTURA;
    this.eyeYAtual = desabilitarDamping
      ? alturaAlvoOlho
      : THREE.MathUtils.lerp(this.eyeYAtual, alturaAlvoOlho, 1 - Math.exp(-16 * dtLim));

    this.posicao.y = this.eyeYAtual + bobPasso + bobAgua;
    this.aplicarOrientacao();

    if (this.pointerLockAtivo) {
      const agora = performance.now();
      if (agora - this.ultimoPickMs > 55) {
        this.ultimoPickMs = agora;
        const tile = this.obterTileNaTela(0, 0, true);
        if (tile) {
          this.callbacks.onHoverTile(tile[0], tile[1]);
        } else {
          this.callbacks.onHoverTile(-1, -1);
        }
      }
    }
  }

  private digitandoEmInput(alvo: EventTarget | null): boolean {
    if (!(alvo instanceof HTMLElement)) return false;
    const tag = alvo.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || alvo.isContentEditable;
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (!this.ativo) return;
    if (this.digitandoEmInput(e.target) || e.metaKey || e.ctrlKey) return;
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    this.teclas.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.teclas.delete(e.code);
  };

  private readonly onBlur = () => {
    this.teclas.clear();
    this.arrastando = false;
    this.toqueIdAtivo = null;
  };

  private readonly onPointerLockChange = () => {
    const travado = typeof document !== 'undefined' && document.pointerLockElement === this.dom;
    this.pointerLockAtivo = travado;
    this.callbacks.onPointerLockChange(travado);
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    if (!this.ativo || !this.pointerLockAtivo) return;
    const sens = 0.0023;
    this.yaw -= e.movementX * sens;
    this.pitch = clamp(this.pitch - e.movementY * sens, -PITCH_FP_MAX, PITCH_FP_MAX);
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (!this.ativo) return;

    if (this.pointerLockAtivo) {
      if (e.button === 0) {
        const tile = this.obterTileNaTela(0, 0, true);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
      }
      return;
    }

    if (e.pointerType === 'touch') {
      if (this.toqueIdAtivo === null) {
        this.toqueIdAtivo = e.pointerId;
        this.arrastando = true;
        this.moveuNoArraste = false;
        this.inicioDragX = e.clientX;
        this.inicioDragY = e.clientY;
        this.ultimoPointerX = e.clientX;
        this.ultimoPointerY = e.clientY;
        this.dom.setPointerCapture(e.pointerId);
      }
      return;
    }

    if (e.button === 0 || e.button === 2 || e.button === 1) {
      if (e.button === 2 || e.button === 1) e.preventDefault();
      this.arrastando = true;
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
    if (!this.ativo || this.pointerLockAtivo) return;
    this.ultimoCursorX = e.clientX;
    this.ultimoCursorY = e.clientY;

    if (e.pointerType === 'touch' && this.toqueIdAtivo !== e.pointerId) return;

    if (this.arrastando) {
      const dx = e.clientX - this.ultimoPointerX;
      const dy = e.clientY - this.ultimoPointerY;
      this.ultimoPointerX = e.clientX;
      this.ultimoPointerY = e.clientY;
      if (Math.hypot(e.clientX - this.inicioDragX, e.clientY - this.inicioDragY) > 5) {
        this.moveuNoArraste = true;
      }
      const sens = e.pointerType === 'touch' ? 0.0052 : 0.0042;
      this.yaw -= dx * sens;
      this.pitch = clamp(this.pitch - dy * sens, -PITCH_FP_MAX, PITCH_FP_MAX);
      return;
    }

    const agora = performance.now();
    if (agora - this.ultimoPickMs > 45) {
      this.ultimoPickMs = agora;
      const tile = this.obterTileNaTela(e.clientX, e.clientY, false);
      if (tile) this.callbacks.onHoverTile(tile[0], tile[1]);
      else this.callbacks.onHoverTile(-1, -1);
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (!this.ativo) return;
    if (e.pointerType === 'touch' && this.toqueIdAtivo === e.pointerId) {
      this.toqueIdAtivo = null;
      this.arrastando = false;
      if (!this.moveuNoArraste) {
        const tile = this.obterTileNaTela(e.clientX, e.clientY, false);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
      }
      return;
    }
    if (this.arrastando) {
      this.arrastando = false;
      if (this.dom.hasPointerCapture(e.pointerId)) {
        this.dom.releasePointerCapture(e.pointerId);
      }
      this.dom.style.cursor = 'crosshair';
      if (!this.moveuNoArraste && e.button === 0) {
        const tile = this.obterTileNaTela(this.ultimoCursorX || e.clientX, this.ultimoCursorY || e.clientY, false);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
        if (this.permitirPointerLock) {
          this.solicitarPointerLock();
        }
      }
    }
  };

  private vincularEventos(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousemove', this.onMouseMove);
    this.dom.addEventListener('pointerdown', this.onPointerDown);
    this.dom.addEventListener('pointermove', this.onPointerMove);
    this.dom.addEventListener('pointerup', this.onPointerUp);
    this.dom.addEventListener('pointercancel', this.onPointerUp);
  }

  dispose(): void {
    this.sairPointerLock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.dom.removeEventListener('pointerdown', this.onPointerDown);
    this.dom.removeEventListener('pointermove', this.onPointerMove);
    this.dom.removeEventListener('pointerup', this.onPointerUp);
    this.dom.removeEventListener('pointercancel', this.onPointerUp);
  }
}

export { DISTANCIA_INTERACAO_FP as ALCANCE_INTERACAO_FP };
