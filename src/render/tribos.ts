/**
 * Renderização 3D das aldeias indígenas e guerreiros canibais da ilha.
 *
 * Aldeia:
 *   - Fogueira tribal central com anel de pedras, chamas vivas e cesta de suprimentos
 *   - Cabanas de palha e madeira com entrada e amuleto no topo
 *   - Totens entalhados com caveira e penas coloridas
 *
 * Guerreiros Canibais:
 *   - Corpo articulado com pintura de guerra, cocar de penas, escudo tribal e lança
 *   - Sombra de contato, anel de perseguição vermelho e barra de vida quando feridos
 */

import * as THREE from 'three';
import { alturaSuperficieTile } from '../jogo/logicaJogo';
import type { CanibalTribal, TriboIndigena } from '../jogo/tiposJogo';
import type { ResultadoGeracaoWorker } from '../tipos';

interface InstanciaAldeia {
  triboId: string;
  raiz: THREE.Group;
  chama: THREE.Mesh;
  cestoSuprimentos: THREE.Group;
}

interface InstanciaCanibal {
  id: string;
  raiz: THREE.Group;
  corpo: THREE.Group;
  coxaE: THREE.Group;
  coxaD: THREE.Group;
  canelaE: THREE.Group;
  canelaD: THREE.Group;
  bracoE: THREE.Group;
  bracoD: THREE.Group;
  anelAlerta: THREE.Mesh;
  barraGrupo: THREE.Group;
  barraVida: THREE.Mesh;
  alvoX: number;
  alvoZ: number;
  alvoY: number;
  alvoRot: number;
  xVis: number;
  zVis: number;
  yVis: number;
  rotVis: number;
  emPerseguicao: boolean;
  derrotado: boolean;
  vidaPct: number;
  fase: number;
}

export class GerenciadorTribos {
  readonly grupo = new THREE.Group();

  private mapa: ResultadoGeracaoWorker | null = null;
  private sombrasAtivas = true;
  private aldeias: InstanciaAldeia[] = [];
  private canibais = new Map<string, InstanciaCanibal>();

  private readonly materiais: THREE.Material[] = [];
  private readonly geometrias: THREE.BufferGeometry[] = [];

  private readonly matMadeiraEscura: THREE.MeshStandardMaterial;
  private readonly matPalha: THREE.MeshStandardMaterial;
  private readonly matBarro: THREE.MeshStandardMaterial;
  private readonly matPedra: THREE.MeshStandardMaterial;
  private readonly matChama: THREE.MeshStandardMaterial;
  private readonly matOsso: THREE.MeshStandardMaterial;
  private readonly matPenaVermelha: THREE.MeshStandardMaterial;
  private readonly matPenaAmarela: THREE.MeshStandardMaterial;
  private readonly matPele: THREE.MeshStandardMaterial;
  private readonly matPinturaBranca: THREE.MeshStandardMaterial;
  private readonly matPinturaVermelha: THREE.MeshStandardMaterial;
  private readonly matCabelo: THREE.MeshStandardMaterial;
  private readonly matCouro: THREE.MeshStandardMaterial;
  private readonly matSilex: THREE.MeshStandardMaterial;
  private readonly matSombra: THREE.MeshBasicMaterial;
  private readonly matAlerta: THREE.MeshBasicMaterial;
  private readonly matBarraFundo: THREE.MeshBasicMaterial;
  private readonly matBarraVida: THREE.MeshBasicMaterial;

  private readonly geoSombra: THREE.CircleGeometry;
  private readonly geoAnelAlerta: THREE.RingGeometry;
  private readonly geoBarraFundo: THREE.PlaneGeometry;
  private readonly geoBarraVida: THREE.PlaneGeometry;

  constructor() {
    const regMat = <T extends THREE.Material>(m: T): T => {
      this.materiais.push(m);
      return m;
    };
    const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometrias.push(g);
      return g;
    };

    this.matMadeiraEscura = regMat(new THREE.MeshStandardMaterial({ color: '#4d311f', roughness: 0.88 }));
    this.matPalha = regMat(new THREE.MeshStandardMaterial({ color: '#b8944c', roughness: 0.94 }));
    this.matBarro = regMat(new THREE.MeshStandardMaterial({ color: '#6b4d38', roughness: 0.92 }));
    this.matPedra = regMat(new THREE.MeshStandardMaterial({ color: '#666b70', roughness: 0.9 }));
    this.matChama = regMat(
      new THREE.MeshStandardMaterial({
        color: '#ff9030',
        emissive: '#ff520e',
        emissiveIntensity: 1.85,
        roughness: 0.45,
      }),
    );
    this.matOsso = regMat(new THREE.MeshStandardMaterial({ color: '#e8e0cf', roughness: 0.42 }));
    this.matPenaVermelha = regMat(new THREE.MeshStandardMaterial({ color: '#c43428', roughness: 0.72 }));
    this.matPenaAmarela = regMat(new THREE.MeshStandardMaterial({ color: '#dfb136', roughness: 0.72 }));
    this.matPele = regMat(new THREE.MeshStandardMaterial({ color: '#7a4b32', roughness: 0.78 }));
    this.matPinturaBranca = regMat(new THREE.MeshStandardMaterial({ color: '#ece7dc', roughness: 0.75 }));
    this.matPinturaVermelha = regMat(new THREE.MeshStandardMaterial({ color: '#b32820', roughness: 0.75 }));
    this.matCabelo = regMat(new THREE.MeshStandardMaterial({ color: '#1a1514', roughness: 0.85 }));
    this.matCouro = regMat(new THREE.MeshStandardMaterial({ color: '#5c3923', roughness: 0.72 }));
    this.matSilex = regMat(new THREE.MeshStandardMaterial({ color: '#535860', roughness: 0.45, metalness: 0.25 }));
    this.matSombra = regMat(
      new THREE.MeshBasicMaterial({ color: '#0b0e14', transparent: true, opacity: 0.36, depthWrite: false }),
    );
    this.matAlerta = regMat(
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.matBarraFundo = regMat(
      new THREE.MeshBasicMaterial({ color: '#11161d', side: THREE.DoubleSide }),
    );
    this.matBarraVida = regMat(
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide }),
    );

    this.geoSombra = regGeo(new THREE.CircleGeometry(0.32, 14));
    this.geoSombra.rotateX(-Math.PI / 2);
    this.geoAnelAlerta = regGeo(new THREE.RingGeometry(0.37, 0.46, 20));
    this.geoAnelAlerta.rotateX(-Math.PI / 2);
    this.geoBarraFundo = regGeo(new THREE.PlaneGeometry(0.68, 0.08));
    this.geoBarraVida = regGeo(new THREE.PlaneGeometry(0.62, 0.055));
  }

  definirMapa(mapa: ResultadoGeracaoWorker): void {
    this.mapa = mapa;
    this.limpar();
  }

  definirSombras(ativo: boolean): void {
    this.sombrasAtivas = ativo;
    this.grupo.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material !== this.matSombra && obj.material !== this.matAlerta) {
        obj.castShadow = ativo;
        obj.receiveShadow = ativo;
      }
    });
  }

  private limpar(): void {
    for (const a of this.aldeias) {
      this.grupo.remove(a.raiz);
    }
    for (const c of this.canibais.values()) {
      this.grupo.remove(c.raiz);
    }
    this.aldeias = [];
    this.canibais.clear();
  }

  private regBox(w: number, h: number, d: number): THREE.BoxGeometry {
    const g = new THREE.BoxGeometry(w, h, d);
    this.geometrias.push(g);
    return g;
  }

  private regCyl(rt: number, rb: number, h: number, seg = 8): THREE.CylinderGeometry {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    this.geometrias.push(g);
    return g;
  }

  private regCone(r: number, h: number, seg = 8): THREE.ConeGeometry {
    const g = new THREE.ConeGeometry(r, h, seg);
    this.geometrias.push(g);
    return g;
  }

  private criarAldeia(tribo: TriboIndigena, mapa: ResultadoGeracaoWorker): InstanciaAldeia {
    const tam = mapa.tamanho;
    const metade = tam * 0.5;
    const raiz = new THREE.Group();

    const posMundo = (tx: number, ty: number) => ({
      x: tx - metade + 0.5,
      y: alturaSuperficieTile(mapa, tx, ty),
      z: ty - metade + 0.5,
    });

    // 1. Fogueira central + cesta de suprimentos tribal
    const pf = posMundo(tribo.fogueira.x, tribo.fogueira.y);
    const fogGrupo = new THREE.Group();
    fogGrupo.position.set(pf.x, pf.y, pf.z);

    const geoPedra = this.regCyl(0.08, 0.1, 0.09, 6);
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2;
      const pedra = new THREE.Mesh(geoPedra, this.matPedra);
      pedra.position.set(Math.cos(ang) * 0.28, 0.045, Math.sin(ang) * 0.28);
      pedra.castShadow = this.sombrasAtivas;
      fogGrupo.add(pedra);
    }

    const geoLenha = this.regCyl(0.045, 0.05, 0.48, 6);
    for (let k = 0; k < 3; k++) {
      const lenha = new THREE.Mesh(geoLenha, this.matMadeiraEscura);
      lenha.position.y = 0.08;
      lenha.rotation.z = Math.PI / 2.2;
      lenha.rotation.y = (k * Math.PI) / 3;
      lenha.castShadow = this.sombrasAtivas;
      fogGrupo.add(lenha);
    }

    const chama = new THREE.Mesh(this.regCone(0.16, 0.44, 7), this.matChama);
    chama.position.y = 0.24;
    fogGrupo.add(chama);

    // Cesto de suprimentos saqueável ao lado da fogueira
    const cesto = new THREE.Group();
    cesto.position.set(0.36, 0, 0.24);
    const corpoCesto = new THREE.Mesh(this.regCyl(0.17, 0.14, 0.24, 8), this.matPalha);
    corpoCesto.position.y = 0.12;
    corpoCesto.castShadow = this.sombrasAtivas;
    const aroCesto = new THREE.Mesh(this.regCyl(0.185, 0.185, 0.045, 8), this.matCouro);
    aroCesto.position.y = 0.24;
    const panoCesto = new THREE.Mesh(this.regBox(0.18, 0.08, 0.16), this.matPinturaVermelha);
    panoCesto.position.set(0, 0.26, 0);
    cesto.add(corpoCesto, aroCesto, panoCesto);
    cesto.visible = !tribo.suprimentosColetados;
    fogGrupo.add(cesto);
    raiz.add(fogGrupo);

    // 2. Cabanas tribais
    const geoParede = this.regCyl(0.42, 0.45, 0.48, 8);
    const geoTelhado = this.regCone(0.56, 0.56, 8);
    const geoPorta = this.regBox(0.2, 0.34, 0.12);
    const geoMastro = this.regCyl(0.025, 0.03, 0.26, 5);
    for (const cab of tribo.cabanas) {
      const pc = posMundo(cab.x, cab.y);
      const gCab = new THREE.Group();
      gCab.position.set(pc.x, pc.y, pc.z);
      gCab.rotation.y = Math.atan2(tribo.fogueira.x - cab.x, tribo.fogueira.y - cab.y);

      const sombra = new THREE.Mesh(this.geoSombra, this.matSombra);
      sombra.scale.set(1.5, 1, 1.5);
      sombra.position.y = 0.012;
      gCab.add(sombra);

      const parede = new THREE.Mesh(geoParede, this.matBarro);
      parede.position.y = 0.24;
      parede.castShadow = this.sombrasAtivas;
      parede.receiveShadow = this.sombrasAtivas;

      const porta = new THREE.Mesh(geoPorta, this.matMadeiraEscura);
      porta.position.set(0, 0.17, 0.39);

      const telhado = new THREE.Mesh(geoTelhado, this.matPalha);
      telhado.position.y = 0.72;
      telhado.castShadow = this.sombrasAtivas;

      const mastro = new THREE.Mesh(geoMastro, this.matMadeiraEscura);
      mastro.position.y = 1.03;

      gCab.add(parede, porta, telhado, mastro);
      raiz.add(gCab);
    }

    // 3. Totens com caveira e penas
    const geoPoste = this.regCyl(0.09, 0.11, 1.05, 7);
    const geoBraco = this.regBox(0.56, 0.08, 0.08);
    const geoCranio = this.regBox(0.18, 0.18, 0.18);
    const geoPena = this.regBox(0.04, 0.2, 0.02);
    for (const tot of tribo.totens) {
      const pt = posMundo(tot.x, tot.y);
      const gTot = new THREE.Group();
      gTot.position.set(pt.x, pt.y, pt.z);
      gTot.rotation.y = Math.atan2(tribo.fogueira.x - tot.x, tribo.fogueira.y - tot.y);

      const poste = new THREE.Mesh(geoPoste, this.matMadeiraEscura);
      poste.position.y = 0.52;
      poste.castShadow = this.sombrasAtivas;

      const travessa = new THREE.Mesh(geoBraco, this.matPinturaVermelha);
      travessa.position.y = 0.74;
      travessa.castShadow = this.sombrasAtivas;

      const cranio = new THREE.Mesh(geoCranio, this.matOsso);
      cranio.position.y = 1.08;
      cranio.castShadow = this.sombrasAtivas;

      const penaE = new THREE.Mesh(geoPena, this.matPenaVermelha);
      penaE.position.set(-0.24, 0.64, 0);
      penaE.rotation.z = 0.22;

      const penaD = new THREE.Mesh(geoPena, this.matPenaAmarela);
      penaD.position.set(0.24, 0.64, 0);
      penaD.rotation.z = -0.22;

      gTot.add(poste, travessa, cranio, penaE, penaD);
      raiz.add(gTot);
    }

    this.grupo.add(raiz);
    return { triboId: tribo.id, raiz, chama, cestoSuprimentos: cesto };
  }

  private criarCanibal(c: CanibalTribal, mapa: ResultadoGeracaoWorker, idx: number): InstanciaCanibal {
    const metade = mapa.tamanho * 0.5;
    const raiz = new THREE.Group();

    const sombra = new THREE.Mesh(this.geoSombra, this.matSombra);
    sombra.position.y = 0.012;
    raiz.add(sombra);

    const anelAlerta = new THREE.Mesh(this.geoAnelAlerta, this.matAlerta);
    anelAlerta.position.y = 0.02;
    anelAlerta.visible = c.emPerseguicao;
    raiz.add(anelAlerta);

    const corpo = new THREE.Group();
    raiz.add(corpo);

    // Pernas (pivô no quadril y = 0.44)
    const geoCoxa = this.regBox(0.11, 0.22, 0.11);
    const geoCanela = this.regBox(0.095, 0.22, 0.095);
    const fazerPerna = (dx: number) => {
      const coxa = new THREE.Group();
      coxa.position.set(dx, 0.44, 0);
      const mCoxa = new THREE.Mesh(geoCoxa, this.matPele);
      mCoxa.position.y = -0.11;
      mCoxa.castShadow = this.sombrasAtivas;
      coxa.add(mCoxa);

      const canela = new THREE.Group();
      canela.position.y = -0.22;
      const mCanela = new THREE.Mesh(geoCanela, this.matPele);
      mCanela.position.y = -0.11;
      mCanela.castShadow = this.sombrasAtivas;
      canela.add(mCanela);
      coxa.add(canela);
      corpo.add(coxa);
      return { coxa, canela };
    };
    const pernaE = fazerPerna(-0.085);
    const pernaD = fazerPerna(0.085);

    // Tanga + tronco com pintura de guerra
    const tanga = new THREE.Mesh(this.regBox(0.28, 0.14, 0.18), this.matCouro);
    tanga.position.y = 0.46;
    const torso = new THREE.Mesh(this.regBox(0.27, 0.34, 0.16), this.matPele);
    torso.position.y = 0.67;
    torso.castShadow = this.sombrasAtivas;

    const faixaPeito = new THREE.Mesh(this.regBox(0.285, 0.055, 0.172), this.matPinturaBranca);
    faixaPeito.position.y = 0.72;
    const faixaPeito2 = new THREE.Mesh(this.regBox(0.285, 0.045, 0.172), this.matPinturaVermelha);
    faixaPeito2.position.y = 0.63;
    corpo.add(tanga, torso, faixaPeito, faixaPeito2);

    // Cabeça + pintura facial + cocar de penas
    const cabecaGrupo = new THREE.Group();
    cabecaGrupo.position.y = 0.96;
    const cranio = new THREE.Mesh(this.regBox(0.22, 0.22, 0.22), this.matPele);
    cranio.castShadow = this.sombrasAtivas;
    const cabelo = new THREE.Mesh(this.regBox(0.23, 0.08, 0.23), this.matCabelo);
    cabelo.position.y = 0.085;
    const mascara = new THREE.Mesh(this.regBox(0.23, 0.05, 0.04), this.matPinturaBranca);
    mascara.position.set(0, 0.01, 0.095);
    cabecaGrupo.add(cranio, cabelo, mascara);

    const geoPenaCocar = this.regBox(0.035, 0.17, 0.02);
    for (let k = 0; k < 5; k++) {
      const ang = (k - 2) * 0.28;
      const pena = new THREE.Mesh(geoPenaCocar, k % 2 === 0 ? this.matPenaVermelha : this.matPenaAmarela);
      pena.position.set(Math.sin(ang) * 0.08, 0.16, -0.04);
      pena.rotation.z = -ang;
      pena.rotation.x = -0.25;
      cabecaGrupo.add(pena);
    }
    corpo.add(cabecaGrupo);

    // Braço esquerdo com escudo tribal
    const bracoE = new THREE.Group();
    bracoE.position.set(-0.2, 0.79, 0);
    const mBracoE = new THREE.Mesh(this.regBox(0.09, 0.28, 0.09), this.matPele);
    mBracoE.position.y = -0.12;
    mBracoE.castShadow = this.sombrasAtivas;
    const escudo = new THREE.Mesh(this.regCyl(0.18, 0.18, 0.03, 10), this.matCouro);
    escudo.rotation.z = Math.PI / 2;
    escudo.position.set(-0.07, -0.18, 0.08);
    escudo.castShadow = this.sombrasAtivas;
    const marcaEscudo = new THREE.Mesh(this.regBox(0.04, 0.2, 0.04), this.matPinturaBranca);
    marcaEscudo.position.set(-0.085, -0.18, 0.08);
    bracoE.add(mBracoE, escudo, marcaEscudo);
    corpo.add(bracoE);

    // Braço direito com lança
    const bracoD = new THREE.Group();
    bracoD.position.set(0.2, 0.79, 0);
    const mBracoD = new THREE.Mesh(this.regBox(0.09, 0.28, 0.09), this.matPele);
    mBracoD.position.y = -0.12;
    mBracoD.castShadow = this.sombrasAtivas;
    const haste = new THREE.Mesh(this.regCyl(0.02, 0.02, 1.05, 6), this.matMadeiraEscura);
    haste.rotation.x = Math.PI / 2.3;
    haste.position.set(0.03, -0.22, 0.22);
    haste.castShadow = this.sombrasAtivas;
    const ponta = new THREE.Mesh(this.regCone(0.045, 0.14, 4), this.matSilex);
    ponta.rotation.x = Math.PI / 2.3;
    ponta.position.set(0.03, -0.1, 0.72);
    bracoD.add(mBracoD, haste, ponta);
    corpo.add(bracoD);

    // Barra de vida (visível apenas quando ferido)
    const barraGrupo = new THREE.Group();
    barraGrupo.position.y = 1.38;
    const barraFundo = new THREE.Mesh(this.geoBarraFundo, this.matBarraFundo);
    const barraVida = new THREE.Mesh(this.geoBarraVida, this.matBarraVida);
    barraVida.position.z = 0.005;
    barraGrupo.add(barraFundo, barraVida);
    barraGrupo.visible = false;
    raiz.add(barraGrupo);

    const wx = c.x - metade + 0.5;
    const wz = c.y - metade + 0.5;
    const wy = alturaSuperficieTile(mapa, c.x, c.y);
    raiz.position.set(wx, wy, wz);
    corpo.rotation.y = c.rotacao;
    raiz.visible = !c.derrotado;

    this.grupo.add(raiz);

    return {
      id: c.id,
      raiz,
      corpo,
      coxaE: pernaE.coxa,
      coxaD: pernaD.coxa,
      canelaE: pernaE.canela,
      canelaD: pernaD.canela,
      bracoE,
      bracoD,
      anelAlerta,
      barraGrupo,
      barraVida,
      alvoX: wx,
      alvoZ: wz,
      alvoY: wy,
      alvoRot: c.rotacao,
      xVis: wx,
      zVis: wz,
      yVis: wy,
      rotVis: c.rotacao,
      emPerseguicao: c.emPerseguicao,
      derrotado: c.derrotado,
      vidaPct: c.vida / Math.max(1, c.vidaMax),
      fase: idx * 1.37,
    };
  }

  sincronizar(tribos: TriboIndigena[], canibais: CanibalTribal[]): void {
    const mapa = this.mapa;
    if (!mapa) return;
    const metade = mapa.tamanho * 0.5;

    if (this.aldeias.length === 0 && tribos.length > 0) {
      this.aldeias = tribos.map((t) => this.criarAldeia(t, mapa));
    } else {
      for (const a of this.aldeias) {
        const t = tribos.find((it) => it.id === a.triboId);
        if (t) {
          a.cestoSuprimentos.visible = !t.suprimentosColetados;
        }
      }
    }

    for (let i = 0; i < canibais.length; i++) {
      const c = canibais[i];
      let inst = this.canibais.get(c.id);
      if (!inst) {
        inst = this.criarCanibal(c, mapa, i);
        this.canibais.set(c.id, inst);
      }
      inst.alvoX = c.x - metade + 0.5;
      inst.alvoZ = c.y - metade + 0.5;
      inst.alvoY = alturaSuperficieTile(mapa, c.x, c.y);
      inst.alvoRot = c.rotacao;
      inst.emPerseguicao = c.emPerseguicao;
      inst.derrotado = c.derrotado || c.vida <= 0;
      inst.vidaPct = Math.max(0, Math.min(1, c.vida / Math.max(1, c.vidaMax)));
      inst.raiz.visible = !inst.derrotado;
      inst.anelAlerta.visible = !inst.derrotado && inst.emPerseguicao;

      const mostrarBarra = !inst.derrotado && inst.vidaPct < 0.999;
      inst.barraGrupo.visible = mostrarBarra;
      if (mostrarBarra) {
        const s = Math.max(0.05, inst.vidaPct);
        inst.barraVida.scale.x = s;
        inst.barraVida.position.x = -0.31 * (1 - s);
      }
    }
  }

  atualizar(dt: number, tempo: number, modoNormal: boolean, animar: boolean): void {
    this.grupo.visible = modoNormal;
    if (!modoNormal) return;

    // Tremular sutil nas chamas das fogueiras tribais
    if (animar) {
      for (let i = 0; i < this.aldeias.length; i++) {
        const a = this.aldeias[i];
        const s = 0.88 + Math.sin(tempo * 9.5 + i * 2.1) * 0.14;
        a.chama.scale.set(0.95 + Math.cos(tempo * 7.2 + i) * 0.08, s, 0.95 + Math.sin(tempo * 8.1 + i) * 0.08);
      }
    }

    const alpha = Math.min(1, dt * 8);
    for (const c of this.canibais.values()) {
      if (c.derrotado) continue;

      const dx = c.alvoX - c.xVis;
      const dz = c.alvoZ - c.zVis;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.005) {
        c.xVis += dx * alpha;
        c.zVis += dz * alpha;
        c.yVis += (c.alvoY - c.yVis) * alpha;
      } else {
        c.xVis = c.alvoX;
        c.zVis = c.alvoZ;
        c.yVis = c.alvoY;
      }

      let diffRot = c.alvoRot - c.rotVis;
      while (diffRot > Math.PI) diffRot -= Math.PI * 2;
      while (diffRot < -Math.PI) diffRot += Math.PI * 2;
      c.rotVis += diffRot * Math.min(1, dt * 10);

      c.raiz.position.set(c.xVis, c.yVis, c.zVis);
      c.corpo.rotation.y = c.rotVis;

      if (c.barraGrupo.visible) {
        c.barraGrupo.rotation.y = Math.PI * 0.25;
      }

      if (animar) {
        const movendo = dist > 0.03;
        if (movendo || c.emPerseguicao) {
          const vel = c.emPerseguicao ? 8.5 : 5.2;
          const passo = Math.sin(tempo * vel + c.fase);
          c.coxaE.rotation.x = passo * 0.55;
          c.coxaD.rotation.x = -passo * 0.55;
          c.canelaE.rotation.x = Math.max(0, -passo * 0.45);
          c.canelaD.rotation.x = Math.max(0, passo * 0.45);
          c.bracoE.rotation.x = -passo * 0.35;
          c.bracoD.rotation.x = c.emPerseguicao
            ? -0.55 + Math.sin(tempo * 10 + c.fase) * 0.28
            : passo * 0.35;
        } else {
          const resp = Math.sin(tempo * 2.2 + c.fase) * 0.06;
          c.coxaE.rotation.x = 0;
          c.coxaD.rotation.x = 0;
          c.canelaE.rotation.x = 0;
          c.canelaD.rotation.x = 0;
          c.bracoE.rotation.x = resp;
          c.bracoD.rotation.x = -resp;
        }
      }
    }
  }

  dispose(): void {
    this.limpar();
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
  }
}
