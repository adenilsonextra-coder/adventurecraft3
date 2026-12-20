/**
 * Motor principal de renderização WebGL com Three.js.
 *
 * Coordena:
 *   - WebGLRenderer (guarda software WebGL + afterDraw via fenceSync, ACESFilmic, RoomEnvironment)
 *   - Chunks 32×32 de terreno com atlas procedural e shader de troca instantânea dos modos 1–8
 *   - Chunks de água + plano infinito de oceano
 *   - Props compostos em InstancedMesh com vento e LOD
 *   - Partículas por bioma e névoa baixa no pântano
 *   - Iluminação 3-pontos e ciclo de dia/noite
 *   - Pós-processamento (EffectComposer com bloom, vinheta, correção por bioma e FXAA)
 *   - Câmera ortográfica isométrica e destaque visual do tile sob o mouse/selecionado
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LISTA_BIOMAS } from '../dados/biomas';
import { LISTA_TILES } from '../dados/tiles';
import { preencherMapaCoresModo } from '../gen/paletasDebug';
import { criarGeometriaTopTileVazia, obterGeometriaTopTileMapa } from '../gen/relevoSuperficie';
import { clamp } from '../gen/ruido';
import {
  ALTURA_AGUA_MAR,
  ModoVisualizacao,
  TAMANHO_CHUNK,
  type InfoTileInspecionado,
  type QualidadeGrafica,
  type ResultadoGeracaoWorker,
} from '../tipos';
import { criarMaterialAgua, criarOceanoInfinito, type UniformsAgua } from './agua';
import { criarAtlasTexturas } from './atlas';
import { MATERIAL_BLOCO_PADRAO } from './texturasBlocos';
import { ControladorCameraIsometrica, FRUSTUM_BASE } from './camera';
import {
  ControladorPrimeiraPessoa,
  type InfoTerrenoFP,
} from './cameraPrimeiraPessoa';
import {
  MAX_ZONAS_CHUVA,
  type CanibalTribal,
  type CoordTile,
  type EntidadeFauna,
  type EstruturaConstruida,
  type FerimentosRegioes,
  type MissaoResgate,
  type PassoCaminho,
  type PontoInteresse,
  type RegistroEsgotamento,
  type TipoAnimacaoAcao,
  type TipoCustoPasso,
  type TriboIndigena,
  type ZonaChuva,
} from '../jogo/tiposJogo';
import { ControladorCeuELuz } from './ceu';
import { SistemaChuva } from './chuva';
import { CoberturaGrama, alturaCoberturaGramaTile } from './coberturaGrama';
import { ColisaoProps3D } from './colisaoProps';
import { EntidadesJogo, type CallbacksResgateEngine } from './entidadesJogo';
import { GerenciadorFauna } from './fauna';
import { NeblinaPantano } from './neblinaPantano';
import { SistemaParticulas } from './particulas';
import { PipelinePosProcessamento } from './posProcessamento';
import { GerenciadorProps } from './props';
import { StreamingMundo, type TelemetriaStreaming } from './streamingMundo';
import { GerenciadorTribos } from './tribos';

export interface CallbacksPrimeiraPessoaEngine {
  onTentarCruzarTile: (novoX: number, novoZ: number, antigoX: number, antigoZ: number) => boolean;
  onObterInfoTerreno: (gx: number, gz: number) => InfoTerrenoFP;
  onPointerLockChange: (ativo: boolean) => void;
  onEnergiaChange?: (energia: number) => void;
}

export interface CallbacksEngine {
  onHoverTile: (info: InfoTileInspecionado | null) => void;
  onCliqueTile: (info: InfoTileInspecionado | null) => void;
  onTelemetria: (fps: number, camX: number, camY: number, zoom: number) => void;
  onCantosMinimap: (cantos: Array<[number, number]>) => void;
  onContextoPerdido: (perdido: boolean) => void;
  onHoraAuto?: (hora: number) => void;
}

function detectarSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface UniformsTerreno {
  uMapaDebug: { value: THREE.DataTexture };
  uUsarDebug: { value: number };
  uTamanhoMapa: { value: number };
  uLodDistante: { value: number };
  uNumZonasChuva: { value: number };
  uZonasChuva: { value: THREE.Vector4[] };
}

function criarMaterialTerreno(
  atlas: THREE.CanvasTexture,
  bumpMap: THREE.CanvasTexture,
  mapaDebug: THREE.DataTexture,
  tamanhoMapa: number,
): { material: THREE.MeshStandardMaterial; uniforms: UniformsTerreno } {
  const uniforms: UniformsTerreno = {
    uMapaDebug: { value: mapaDebug },
    uUsarDebug: { value: 0 },
    uTamanhoMapa: { value: tamanhoMapa },
    uLodDistante: { value: 0 },
    uNumZonasChuva: { value: 0 },
    uZonasChuva: {
      value: Array.from({ length: MAX_ZONAS_CHUVA }, () => new THREE.Vector4(0, 0, 0, 0)),
    },
  };

  const material = new THREE.MeshStandardMaterial({
    map: atlas,
    bumpMap,
    bumpScale: MATERIAL_BLOCO_PADRAO.bumpScale,
    vertexColors: true,
    roughness: MATERIAL_BLOCO_PADRAO.roughness,
    metalness: MATERIAL_BLOCO_PADRAO.metalness,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMapaDebug = uniforms.uMapaDebug;
    shader.uniforms.uUsarDebug = uniforms.uUsarDebug;
    shader.uniforms.uTamanhoMapa = uniforms.uTamanhoMapa;
    shader.uniforms.uLodDistante = uniforms.uLodDistante;
    shader.uniforms.uNumZonasChuva = uniforms.uNumZonasChuva;
    shader.uniforms.uZonasChuva = uniforms.uZonasChuva;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vWorldXZ;
        varying float vNormalY;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vec4 wpTerreno = modelMatrix * vec4(transformed, 1.0);
        vWorldXZ = wpTerreno.xz;
        vNormalY = normal.y;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uMapaDebug;
        uniform float uUsarDebug;
        uniform float uTamanhoMapa;
        uniform float uLodDistante;
        uniform float uNumZonasChuva;
        uniform vec4 uZonasChuva[4];
        varying vec2 vWorldXZ;
        varying float vNormalY;
        `,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          // Em zoom muito distante, suaviza levemente para a cor média do mapa
          if (uLodDistante > 0.01 && vNormalY > 0.2 && uUsarDebug < 0.5) {
            vec2 uvLod = clamp((vWorldXZ + uTamanhoMapa * 0.5) / uTamanhoMapa, 0.0, 1.0);
            vec3 corLod = pow(texture2D(uMapaDebug, uvLod).rgb, vec3(2.2));
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, corLod, uLodDistante * 0.55);
          }
          diffuseColor *= sampledDiffuseColor;
        #endif
        if (uUsarDebug < 0.5 && uNumZonasChuva > 0.5) {
          float maskChuva = 0.0;
          for (int k = 0; k < 4; k++) {
            if (float(k) < uNumZonasChuva && uZonasChuva[k].z > 0.5) {
              float d = distance(vWorldXZ, uZonasChuva[k].xy);
              float m = smoothstep(uZonasChuva[k].z, uZonasChuva[k].z * 0.78, d) * uZonasChuva[k].w;
              maskChuva = max(maskChuva, m);
            }
          }
          if (maskChuva > 0.005) {
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.68, 0.75, 0.85), maskChuva * 0.65);
          }
        }
        if (uUsarDebug > 0.5) {
          vec2 uvDbg = clamp((vWorldXZ + uTamanhoMapa * 0.5) / uTamanhoMapa, 0.0, 1.0);
          vec3 dbgLin = pow(texture2D(uMapaDebug, uvDbg).rgb, vec3(2.2));
          if (vNormalY < 0.2) dbgLin *= 0.76;
          diffuseColor.rgb = mix(diffuseColor.rgb, dbgLin, uUsarDebug);
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #if defined( USE_COLOR_ALPHA )
          diffuseColor *= vColor;
        #elif defined( USE_COLOR )
          float aoProxy = clamp(dot(vColor.rgb, vec3(0.3333)) * 0.48 + 0.56, 0.55, 1.05);
          diffuseColor.rgb *= mix(vColor.rgb, vec3(aoProxy), uUsarDebug);
        #endif
        `,
      );
  };
  material.customProgramCacheKey = () => 'terreno-atlas-debug-v3';
  return { material, uniforms };
}

function criarDestaqueTile(): THREE.LineSegments {
  const r = 0.51;
  // 8 segmentos de borda acompanhando os 4 cantos + 4 pontos médios do tile
  const verts = new Float32Array([
    -r, 0, -r,  0, 0, -r,
     0, 0, -r,  r, 0, -r,
     r, 0, -r,  r, 0,  0,
     r, 0,  0,  r, 0,  r,
     r, 0,  r,  0, 0,  r,
     0, 0,  r, -r, 0,  r,
    -r, 0,  r, -r, 0,  0,
    -r, 0,  0, -r, 0, -r,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: '#f7cf78',
    transparent: true,
    opacity: 0.95,
    depthTest: true,
  });
  const seg = new THREE.LineSegments(geo, mat);
  seg.visible = false;
  seg.frustumCulled = false;
  seg.renderOrder = 6;
  return seg;
}

export class EngineIlha {
  readonly isSoftwareGl: boolean;
  readonly cameraCtrl: ControladorCameraIsometrica;
  readonly cameraFP: ControladorPrimeiraPessoa;

  private readonly container: HTMLElement;
  private readonly callbacks: CallbacksEngine;
  private callbacksFP: CallbacksPrimeiraPessoaEngine | null = null;
  private readonly frenteFPTemp = new THREE.Vector3();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly ceu: ControladorCeuELuz;
  private readonly atlas: THREE.CanvasTexture;
  private readonly atlasBump: THREE.CanvasTexture;
  private readonly grupoTerreno = new THREE.Group();
  private readonly grupoAgua = new THREE.Group();
  private readonly props: GerenciadorProps;
  private readonly colisaoProps = new ColisaoProps3D();
  private readonly coberturaGrama: CoberturaGrama;
  private readonly entidades: EntidadesJogo;
  private readonly fauna: GerenciadorFauna;
  private readonly tribos: GerenciadorTribos;
  private readonly particulas: SistemaParticulas;
  private readonly chuva: SistemaChuva;
  private readonly neblinaPantano: NeblinaPantano;
  private readonly posProc: PipelinePosProcessamento;
  private readonly destaqueHover: THREE.LineSegments;
  private readonly destaqueFixo: THREE.LineSegments;
  private readonly auxGeoDestaque = criarGeometriaTopTileVazia();
  private modoJogo = false;

  private mapaDebugTex: THREE.DataTexture;
  private mapaDebugBuf: Uint8Array;
  private mapaMetaTex: THREE.DataTexture;
  private readonly matTerreno: THREE.MeshStandardMaterial;
  private readonly uniformsTerreno: UniformsTerreno;
  private readonly matAgua: THREE.ShaderMaterial;
  private readonly uniformsAgua: UniformsAgua;
  private oceanoInfinito: THREE.Mesh;
  private readonly streaming: StreamingMundo;
  private origemJanelaX = 0;
  private origemJanelaZ = 0;
  private offsetCenaX = 0;
  private offsetCenaZ = 0;
  private raioRenderAtual = 10;
  private readonly fwdTempStreaming = new THREE.Vector3();

  private mapaAtual: ResultadoGeracaoWorker | null = null;
  private modo: ModoVisualizacao = ModoVisualizacao.TilesFinais;
  private qualidade: QualidadeGrafica = 'media';
  private hora = 10.5;
  private cicloAutomatico = false;
  private reduzMovimento = false;
  private ventoX = Math.cos((38 * Math.PI) / 180);
  private ventoZ = Math.sin((38 * Math.PI) / 180);
  private tileFixo: [number, number] | null = null;
  private ultimoHoverKey = -1;

  private destruido = false;
  private contextoPerdido = false;
  private frameId = 0;
  private tempoAnteriorMs = 0;
  private tempoAcumulado = 0;
  private framesJanela = 0;
  private inicioJanelaFps = 0;
  private ultimoSyncHoraMs = 0;
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: CallbacksEngine) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectarSoftwareWebGL();
    this.reduzMovimento =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

    const largura = Math.max(1, container.clientWidth || window.innerWidth);
    const altura = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(largura, altura);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Ambiente PBR procedural (RoomEnvironment) em todos os dispositivos
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envRT = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.envRT.texture;
    room.dispose();
    pmrem.dispose();

    this.ceu = new ControladorCeuELuz(this.scene);

    // Texturas placeholder 1×1 até o primeiro mapa chegar do Web Worker
    this.mapaDebugBuf = new Uint8Array([20, 56, 92, 255]);
    this.mapaDebugTex = new THREE.DataTexture(this.mapaDebugBuf, 1, 1, THREE.RGBAFormat);
    this.mapaDebugTex.needsUpdate = true;

    this.mapaMetaTex = new THREE.DataTexture(new Uint8Array([0, 255, 0, 0]), 1, 1, THREE.RGBAFormat);
    this.mapaMetaTex.magFilter = THREE.NearestFilter;
    this.mapaMetaTex.minFilter = THREE.NearestFilter;
    this.mapaMetaTex.needsUpdate = true;

    const atlasRes = criarAtlasTexturas(this.renderer.capabilities.getMaxAnisotropy());
    this.atlas = atlasRes.map;
    this.atlasBump = atlasRes.bumpMap;
    const terreno = criarMaterialTerreno(this.atlas, this.atlasBump, this.mapaDebugTex, 256);
    this.matTerreno = terreno.material;
    this.uniformsTerreno = terreno.uniforms;

    const agua = criarMaterialAgua(this.mapaDebugTex, 256);
    this.matAgua = agua.material;
    this.uniformsAgua = agua.uniforms;

    this.oceanoInfinito = criarOceanoInfinito(256, this.matAgua);
    this.scene.add(this.oceanoInfinito);
    this.scene.add(this.grupoTerreno);
    this.scene.add(this.grupoAgua);

    this.props = new GerenciadorProps();
    this.scene.add(this.props.grupo);

    this.streaming = new StreamingMundo(
      this.matTerreno,
      this.matAgua,
      (lotes, sombras) => this.props.criarGrupoPropsChunk(lotes, sombras),
      {
        criarGramaChunk: (dados, seedNum) => this.coberturaGrama.criarMeshChunkStreaming(dados, seedNum),
        aoCarregarPropsChunk: (chave, lotes, ox, oz) => this.colisaoProps.registrarChunk(chave, lotes, ox, oz),
        aoRemoverChunk: (chave) => this.colisaoProps.removerGrupo(chave),
      },
    );
    this.scene.add(this.streaming.grupo);

    this.coberturaGrama = new CoberturaGrama();
    this.scene.add(this.coberturaGrama.grupo);

    this.entidades = new EntidadesJogo(this.isSoftwareGl);
    this.scene.add(this.entidades.grupo);

    this.fauna = new GerenciadorFauna();
    this.scene.add(this.fauna.grupo);

    this.tribos = new GerenciadorTribos();
    this.scene.add(this.tribos.grupo);

    this.neblinaPantano = new NeblinaPantano(256, this.mapaMetaTex);
    this.scene.add(this.neblinaPantano.mesh);

    this.particulas = new SistemaParticulas(256, this.mapaMetaTex, 850);
    this.scene.add(this.particulas.pontos);

    this.chuva = new SistemaChuva(256, this.mapaMetaTex, 1800);
    this.scene.add(this.chuva.pontos);

    this.destaqueHover = criarDestaqueTile();
    this.destaqueFixo = criarDestaqueTile();
    (this.destaqueFixo.material as THREE.LineBasicMaterial).color.set('#ffffff');
    this.scene.add(this.destaqueHover);
    this.scene.add(this.destaqueFixo);

    this.cameraCtrl = new ControladorCameraIsometrica(
      this.renderer.domElement,
      largura,
      altura,
      {
        onHoverTile: (gx, gz) => this.tratarHover(gx, gz),
        onCliqueTile: (gx, gz) => this.tratarClique(gx, gz),
        onAvaliarAlturaGlobal: (wx, wz) =>
          this.streaming.obterElevacaoInterpoladaGlobal(wx - this.offsetCenaX, wz - this.offsetCenaZ),
      },
    );

    this.cameraFP = new ControladorPrimeiraPessoa(
      this.renderer.domElement,
      largura,
      altura,
      {
        onHoverTile: (gx, gz) => this.tratarHover(gx, gz),
        onCliqueTile: (gx, gz) => this.tratarClique(gx, gz),
        onTentarCruzarTile: (nx, nz, ox, oz) =>
          this.callbacksFP?.onTentarCruzarTile(nx, nz, ox, oz) ?? true,
        onObterInfoTerreno: (gx, gz) =>
          this.callbacksFP?.onObterInfoTerreno(gx, gz) ?? {
            naAgua: false,
            naPonte: false,
            naJangada: false,
            lentoFloresta: false,
            lentoSubida: false,
          },
        onPointerLockChange: (ativo) => this.callbacksFP?.onPointerLockChange(ativo),
        onAvaliarAlturaGlobal: (wx, wz) =>
          this.streaming.obterElevacaoInterpoladaGlobal(wx - this.offsetCenaX, wz - this.offsetCenaZ),
        onResolverColisao3D: (x, z, footY, alturaJogador, raioJogador) =>
          this.colisaoProps.resolverColisaoHorizontal(x, z, footY, alturaJogador, raioJogador),
        onObterTopoObjeto3D: (x, z, footY, raioJogador) =>
          this.colisaoProps.obterTopoSobPonto(x, z, footY, raioJogador),
        onEnergiaChange: (energia) => this.callbacksFP?.onEnergiaChange?.(energia),
      },
    );

    this.posProc = new PipelinePosProcessamento(
      this.renderer,
      this.scene,
      this.cameraCtrl.camera,
      largura,
      altura,
    );
    this.definirQualidade('media');

    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => this.redimensionar());
    this.resizeObserver.observe(container);

    this.tempoAnteriorMs = performance.now();
    this.inicioJanelaFps = this.tempoAnteriorMs;
    this.iniciarLoop();
  }

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextoPerdido = true;
    this.callbacks.onContextoPerdido(true);
  };

  private readonly onContextRestored = () => {
    this.contextoPerdido = false;
    this.callbacks.onContextoPerdido(false);
    this.agendarProximoFrame();
  };

  private montarInfoTile(gx: number, gz: number): InfoTileInspecionado | null {
    const m = this.mapaAtual;
    if (!m || gx < 0 || gz < 0 || gx >= m.tamanho || gz >= m.tamanho) {
      if (m) {
        return this.streaming.obterInfoTileGlobal(gx + this.origemJanelaX, gz + this.origemJanelaZ);
      }
      return null;
    }
    const i = gz * m.tamanho + gx;
    const tDef = LISTA_TILES[m.tile[i]];
    const bDef = LISTA_BIOMAS[m.bioma[i]];
    return {
      x: gx,
      y: gz,
      tileId: tDef.id,
      tileNome: tDef.nome,
      tileCor: tDef.cor,
      andavel: tDef.andavel,
      ehAgua: Boolean(tDef.ehAgua || m.tipoAgua[i] !== 0),
      biomaId: bDef.id,
      biomaNome: m.tipoAgua[i] === 1 ? 'Oceano' : bDef.nome,
      biomaCor: m.tipoAgua[i] === 1 ? tDef.cor : bDef.corMapa,
      altitude: m.altitude[i],
      lajes: m.lajes[i],
      elevacao: m.elevacao[i],
      inclinacao: m.inclinacao[i],
      temperatura: m.temperatura[i],
      umidade: m.umidade[i],
      vegetacao: m.vegetacao[i],
      fertilidade: m.fertilidade[i],
      pedregosidade: m.pedregosidade[i],
      fluxo: m.fluxo[i],
    };
  }

  private posicionarDestaque(mesh: THREE.LineSegments, gx: number, gz: number): void {
    const m = this.mapaAtual;
    if (!m || gx < 0 || gz < 0 || gx >= m.tamanho || gz >= m.tamanho) {
      mesh.visible = false;
      return;
    }
    const metade = m.tamanho * 0.5;
    const cob =
      this.modo === ModoVisualizacao.TilesFinais && (this.modoJogo || this.cameraCtrl.zoomAtual >= 0.56)
        ? alturaCoberturaGramaTile(m, gx, gz)
        : 0;
    const offset = cob > 0 ? cob + 0.04 : 0.05;
    const g = obterGeometriaTopTileMapa(m, gx, gz, this.auxGeoDestaque);
    const yNW = Math.max(ALTURA_AGUA_MAR, g.yNW) + offset;
    const ySW = Math.max(ALTURA_AGUA_MAR, g.ySW) + offset;
    const ySE = Math.max(ALTURA_AGUA_MAR, g.ySE) + offset;
    const yNE = Math.max(ALTURA_AGUA_MAR, g.yNE) + offset;
    const midN = Math.max(ALTURA_AGUA_MAR, g.midN) + offset;
    const midW = Math.max(ALTURA_AGUA_MAR, g.midW) + offset;
    const midS = Math.max(ALTURA_AGUA_MAR, g.midS) + offset;
    const midE = Math.max(ALTURA_AGUA_MAR, g.midE) + offset;

    const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.setY(0, yNW); posAttr.setY(1, midN);
    posAttr.setY(2, midN); posAttr.setY(3, yNE);
    posAttr.setY(4, yNE); posAttr.setY(5, midE);
    posAttr.setY(6, midE); posAttr.setY(7, ySE);
    posAttr.setY(8, ySE); posAttr.setY(9, midS);
    posAttr.setY(10, midS); posAttr.setY(11, ySW);
    posAttr.setY(12, ySW); posAttr.setY(13, midW);
    posAttr.setY(14, midW); posAttr.setY(15, yNW);
    posAttr.needsUpdate = true;

    mesh.position.set(gx - metade + 0.5, 0, gz - metade + 0.5);
    mesh.visible = true;
  }

  private tratarHover(gx: number, gz: number): void {
    const key = gx < 0 ? -1 : gz * 2048 + gx;
    if (key === this.ultimoHoverKey) return;
    this.ultimoHoverKey = key;
    this.posicionarDestaque(this.destaqueHover, gx, gz);
    this.callbacks.onHoverTile(this.montarInfoTile(gx, gz));
  }

  private tratarClique(gx: number, gz: number): void {
    if (gx < 0) {
      this.limparSelecao();
      return;
    }
    if (!this.modoJogo) {
      this.tileFixo = [gx, gz];
      this.posicionarDestaque(this.destaqueFixo, gx, gz);
    }
    this.callbacks.onCliqueTile(this.montarInfoTile(gx, gz));
  }

  limparSelecao(): void {
    this.tileFixo = null;
    this.destaqueFixo.visible = false;
    this.callbacks.onCliqueTile(null);
  }

  private limparGrupo(grupo: THREE.Group): void {
    while (grupo.children.length > 0) {
      const obj = grupo.children[grupo.children.length - 1];
      grupo.remove(obj);
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    }
  }

  /** Carrega na GPU os chunks 32×32, água, props e texturas retornados pelo Web Worker. */
  carregarMapa(resultado: ResultadoGeracaoWorker, centralizarCamera = true): void {
    this.mapaAtual = resultado;
    this.tileFixo = null;
    this.destaqueFixo.visible = false;
    this.destaqueHover.visible = false;
    this.ultimoHoverKey = -1;

    const tam = resultado.tamanho;
    const metade = tam * 0.5;
    const origX = resultado.origemX ?? 0;
    const origZ = resultado.origemZ ?? 0;
    this.origemJanelaX = origX;
    this.origemJanelaZ = origZ;
    const offsetCenaX = -origX - metade;
    const offsetCenaZ = -origZ - metade;
    this.offsetCenaX = offsetCenaX;
    this.offsetCenaZ = offsetCenaZ;
    const rad = (resultado.parametros.direcaoVento * Math.PI) / 180;
    this.ventoX = Math.cos(rad);
    this.ventoZ = Math.sin(rad);

    // Recria textura de metadados para partículas e névoa do pântano
    this.mapaMetaTex.dispose();
    this.mapaMetaTex = new THREE.DataTexture(resultado.metaShaderRgba, tam, tam, THREE.RGBAFormat);
    this.mapaMetaTex.magFilter = THREE.NearestFilter;
    this.mapaMetaTex.minFilter = THREE.NearestFilter;
    this.mapaMetaTex.needsUpdate = true;

    // Recria textura de cores de depuração / LOD
    this.mapaDebugTex.dispose();
    this.mapaDebugBuf = new Uint8Array(tam * tam * 4);
    this.mapaDebugTex = new THREE.DataTexture(this.mapaDebugBuf, tam, tam, THREE.RGBAFormat);
    this.mapaDebugTex.magFilter = THREE.NearestFilter;
    this.mapaDebugTex.minFilter = THREE.LinearFilter;
    this.uniformsTerreno.uMapaDebug.value = this.mapaDebugTex;
    this.uniformsTerreno.uTamanhoMapa.value = tam;
    this.uniformsAgua.uMapaDebug.value = this.mapaDebugTex;
    this.uniformsAgua.uTamanhoMapa.value = tam;
    this.atualizarTexturaDebug();

    // Reconstrói oceano infinito amplo e centralizado sob a câmera ao longo da exploração
    this.scene.remove(this.oceanoInfinito);
    this.oceanoInfinito.geometry.dispose();
    this.oceanoInfinito = criarOceanoInfinito(Math.max(tam, 1600), this.matAgua);
    this.scene.add(this.oceanoInfinito);

    // Alinha grupos da janela central ao espaço de cena (chunks usam coordenadas globais de mundo)
    this.grupoTerreno.position.set(offsetCenaX, 0, offsetCenaZ);
    this.grupoAgua.position.set(offsetCenaX, 0, offsetCenaZ);

    // Monta malhas dos chunks 16×16 de terreno com bounding box em coordenadas globais
    this.limparGrupo(this.grupoTerreno);
    const usarSombras = !this.isSoftwareGl && this.qualidade !== 'baixa';
    for (const c of resultado.chunksTerreno) {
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
      mesh.castShadow = usarSombras;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      mesh.userData.cx = x0 + TAMANHO_CHUNK * 0.5 + offsetCenaX;
      mesh.userData.cz = z0 + TAMANHO_CHUNK * 0.5 + offsetCenaZ;
      this.grupoTerreno.add(mesh);
    }

    // Monta malhas dos chunks 16×16 de água em coordenadas globais
    this.limparGrupo(this.grupoAgua);
    for (const w of resultado.chunksAgua) {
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
      mesh.userData.cx = x0 + TAMANHO_CHUNK * 0.5 + offsetCenaX;
      mesh.userData.cz = z0 + TAMANHO_CHUNK * 0.5 + offsetCenaZ;
      this.grupoAgua.add(mesh);
    }

    // Ajusta lotes de props da janela central para o espaço de cena
    const lotesCena = resultado.lotesProps.map((lp) => {
      const copia = new Float32Array(lp.dados.length);
      for (let i = 0; i < lp.dados.length; i += 9) {
        copia[i] = lp.dados[i] + offsetCenaX;
        copia[i + 1] = lp.dados[i + 1];
        copia[i + 2] = lp.dados[i + 2] + offsetCenaZ;
        copia[i + 3] = lp.dados[i + 3];
        copia[i + 4] = lp.dados[i + 4];
        copia[i + 5] = lp.dados[i + 5];
        copia[i + 6] = lp.dados[i + 6];
        copia[i + 7] = lp.dados[i + 7];
        copia[i + 8] = lp.dados[i + 8];
      }
      return { tipo: lp.tipo, quantidade: lp.quantidade, dados: copia };
    });

    // Configura streaming infinito para chunks ao redor da janela central (zero sobreposição/z-fighting)
    const cxMinJan = Math.floor(origX / TAMANHO_CHUNK);
    const czMinJan = Math.floor(origZ / TAMANHO_CHUNK);
    const ladoChunksJan = Math.floor(tam / TAMANHO_CHUNK);
    this.streaming.configurarMundo(
      resultado.parametros,
      offsetCenaX,
      offsetCenaZ,
      usarSombras,
      {
        cxMin: cxMinJan,
        cxMax: cxMinJan + ladoChunksJan - 1,
        czMin: czMinJan,
        czMax: czMinJan + ladoChunksJan - 1,
      },
    );

    // Carrega props instanciados, colisão 3D, cobertura 3D de grama e reinicia entidades de jogo
    this.colisaoProps.definirJanelaInicial(lotesCena);
    this.props.carregarLotes(lotesCena, usarSombras, tam, resultado.parametros.seed);
    this.coberturaGrama.carregarMapa(resultado);
    this.entidades.definirMapa(resultado);
    this.entidades.definirSombras(usarSombras);
    this.fauna.definirMapa(resultado);
    this.fauna.definirSombras(usarSombras);
    this.tribos.definirMapa(resultado);
    this.tribos.definirSombras(usarSombras);

    // Atualiza névoa do pântano, chuva e partículas
    this.neblinaPantano.atualizarTamanho(tam, this.mapaMetaTex);
    this.particulas.atualizarMapa(tam, this.mapaMetaTex);
    this.chuva.atualizarMapa(tam, this.mapaMetaTex);

    // Configura câmeras
    this.cameraCtrl.configurarMapa(tam, resultado.centroIlha, resultado.elevacao, centralizarCamera, resultado);
    this.cameraFP.configurarMapa(tam, resultado);
    this.ceu.definirModoPrimeiraPessoa(this.modoJogo, tam);
    if (this.modoJogo) {
      // Neblina sincronizada ao raio de carregamento LOD dos chunks 16×16
      this.uniformsAgua.uFogNear.value = 84.0;
      this.uniformsAgua.uFogFar.value = TAMANHO_CHUNK * Math.max(10, this.raioRenderAtual + 1);
    } else {
      this.uniformsAgua.uFogNear.value = 1900.0;
      this.uniformsAgua.uFogFar.value = 4200.0;
    }

    // Pré-aquecimento de shaders em GPU real (ignorado em software WebGL)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.modoJogo ? this.cameraFP.camera : this.cameraCtrl.camera);
    }
  }

  private atualizarTexturaDebug(): void {
    const m = this.mapaAtual;
    if (!m) return;
    // No modo 1 (Tiles finais), preenche com cores médias de tile para o LOD de zoom distante
    preencherMapaCoresModo(m, this.modo, this.mapaDebugBuf);
    this.mapaDebugTex.needsUpdate = true;
    const usarDbg = this.modo === ModoVisualizacao.TilesFinais ? 0 : 1;
    this.uniformsTerreno.uUsarDebug.value = usarDbg;
    this.uniformsAgua.uUsarDebug.value = usarDbg;
  }

  definirModo(modo: ModoVisualizacao): void {
    if (this.modo === modo) return;
    this.modo = modo;
    this.atualizarTexturaDebug();
  }

  definirQualidade(qualidade: QualidadeGrafica): void {
    this.qualidade = qualidade;
    const prMax = qualidade === 'alta' ? 2 : qualidade === 'media' ? 1.5 : 1;
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, prMax);
    this.renderer.setPixelRatio(pr);

    const sombras = !this.isSoftwareGl && qualidade !== 'baixa';
    this.renderer.shadowMap.enabled = sombras;
    this.ceu.sol.castShadow = sombras;
    for (const c of this.grupoTerreno.children) {
      if (c instanceof THREE.Mesh) c.castShadow = sombras;
    }
    this.props.definirSombras(sombras);
    this.entidades.definirSombras(sombras);
    this.fauna.definirSombras(sombras);
    this.tribos.definirSombras(sombras);
    this.posProc.configurarQualidade(qualidade);

    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.posProc.redimensionar(w, h, pr);
  }

  definirParametrosStreaming(raioRenderChunks: number, uploadsPorFrame: number): void {
    this.raioRenderAtual = Math.max(4, Math.min(14, Math.round(raioRenderChunks)));
    const usarSombras = !this.isSoftwareGl && this.qualidade !== 'baixa';
    this.streaming.definirParametrosStreaming(this.raioRenderAtual, uploadsPorFrame, usarSombras);
    if (this.modoJogo) {
      this.uniformsAgua.uFogFar.value = TAMANHO_CHUNK * Math.max(10, this.raioRenderAtual + 1);
    }
  }

  obterTelemetriaStreaming(): TelemetriaStreaming {
    return this.streaming.obterTelemetria();
  }

  definirMargemEsquerda(px: number): void {
    this.cameraCtrl.margemEsquerdaPx = px;
  }

  definirHora(hora: number): void {
    this.hora = ((hora % 24) + 24) % 24;
  }

  definirCicloAutomatico(ativo: boolean): void {
    this.cicloAutomatico = ativo;
  }

  definirEdgeScrolling(ativo: boolean): void {
    this.cameraCtrl.edgeScrolling = ativo;
  }

  definirCallbacksPrimeiraPessoa(callbacks: CallbacksPrimeiraPessoaEngine): void {
    this.callbacksFP = callbacks;
  }

  definirPermitirPointerLock(permitir: boolean): void {
    this.cameraFP.definirPermitirPointerLock(permitir);
  }

  sairPointerLock(): void {
    this.cameraFP.sairPointerLock();
  }

  sincronizarPosicaoPrimeiraPessoa(gx: number, gz: number, yawOpcional?: number): void {
    this.cameraFP.posicionarNoTile(gx, gz, yawOpcional);
  }

  definirModoJogo(ativo: boolean): void {
    this.modoJogo = ativo;
    this.cameraCtrl.modoJogo = ativo;
    this.cameraCtrl.ativo = !ativo;
    this.cameraFP.definirAtivo(ativo);
    this.entidades.definirPrimeiraPessoa(ativo);

    const tam = this.mapaAtual?.tamanho ?? 256;
    const cameraAtiva = ativo ? this.cameraFP.camera : this.cameraCtrl.camera;
    this.posProc.definirCamera(cameraAtiva);
    this.ceu.definirModoPrimeiraPessoa(ativo, tam);

    if (ativo) {
      this.uniformsAgua.uFogNear.value = 90.0;
      this.uniformsAgua.uFogFar.value = TAMANHO_CHUNK * Math.max(10, this.raioRenderAtual + 1);
      this.tileFixo = null;
      this.destaqueFixo.visible = false;
    } else {
      this.uniformsAgua.uFogNear.value = 1900.0;
      this.uniformsAgua.uFogFar.value = 4200.0;
      this.cameraFP.sairPointerLock();
    }
  }

  sincronizarEntidades(
    modoJogo: boolean,
    jogadorTile: CoordTile,
    barcoTile: CoordTile,
    rotacaoBarco: number,
    pois: PontoInteresse[],
    estruturas: EstruturaConstruida[],
    ferimento = 0,
    ferimentosRegioes?: FerimentosRegioes,
    missao: MissaoResgate | null = null,
    marcosPreview: { torre: CoordTile; aviao: CoordTile; rotacaoAviao: number } | null = null,
  ): void {
    this.entidades.sincronizar(
      modoJogo,
      jogadorTile,
      barcoTile,
      rotacaoBarco,
      pois,
      estruturas,
      ferimento,
      ferimentosRegioes,
      missao,
      marcosPreview,
    );
  }

  definirCallbacksResgate(callbacks: CallbacksResgateEngine): void {
    this.entidades.definirCallbacksResgate(callbacks);
  }

  sincronizarFauna(
    fauna: EntidadeFauna[],
    esgotados: Record<string, RegistroEsgotamento>,
    horaTotal: number,
  ): void {
    this.fauna.sincronizar(fauna, esgotados, horaTotal);
  }

  sincronizarPropsEsgotados(esgotados: Record<string, RegistroEsgotamento>): void {
    this.props.sincronizarEsgotados(this.mapaAtual, esgotados);
  }

  sincronizarTribos(tribos: TriboIndigena[], canibais: CanibalTribal[]): void {
    this.tribos.sincronizar(tribos, canibais);
  }

  definirZonasChuva(zonas: ZonaChuva[]): void {
    const tam = this.mapaAtual?.tamanho ?? 256;
    const metade = tam * 0.5;
    const n = Math.min(MAX_ZONAS_CHUVA, zonas.length);
    this.uniformsTerreno.uNumZonasChuva.value = n;
    for (let i = 0; i < MAX_ZONAS_CHUVA; i++) {
      if (i < n) {
        const z = zonas[i];
        this.uniformsTerreno.uZonasChuva.value[i].set(
          z.x - metade + 0.5,
          z.y - metade + 0.5,
          z.raio,
          z.intensidade,
        );
      } else {
        this.uniformsTerreno.uZonasChuva.value[i].set(0, 0, 0, 0);
      }
    }
    this.chuva.definirZonas(zonas, tam);
  }

  definirPreviewCaminho(_caminho: PassoCaminho[]): void {
    this.entidades.definirPreviewCaminho([]);
  }

  definirTrajetoriaJogador(caminho: CoordTile[], visivel: boolean): void {
    this.entidades.definirTrajetoriaJogador(caminho, visivel);
  }

  notificarPasso(tipo: TipoCustoPasso): void {
    this.entidades.notificarPasso(tipo);
  }

  iniciarAnimacaoAcao(tipo: TipoAnimacaoAcao, alvoTile?: CoordTile, duracao?: number): void {
    this.entidades.iniciarAnimacaoAcao(tipo, alvoTile, duracao);
  }

  definirPreviewConstrucao(cursor: CoordTile | null, valido: boolean, validosAlcance: CoordTile[]): void {
    this.entidades.definirPreviewConstrucao(cursor, valido, validosAlcance);
  }

  redimensionar(): void {
    if (this.destruido) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.cameraCtrl.redimensionar(w, h);
    this.cameraFP.redimensionar(w, h);
    this.renderer.setSize(w, h);
    this.posProc.redimensionar(w, h, this.renderer.getPixelRatio());
  }

  private iniciarLoop(): void {
    this.agendarProximoFrame();
  }

  private agendarProximoFrame(): void {
    if (this.destruido || this.contextoPerdido) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  /**
   * Em software WebGL (SwiftShader/llvmpipe), aguarda a conclusão real dos comandos GL
   * via fenceSync antes de pausar 80 ms para não travar a thread principal.
   */
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 85);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destruido) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.destruido || this.contextoPerdido) return;

    const agora = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (agora - this.tempoAnteriorMs) / 1000));
    this.tempoAnteriorMs = agora;

    const animar = !this.reduzMovimento;
    if (animar) {
      this.tempoAcumulado += dt;
    }

    // Ciclo automático de dia e noite (somente no modo preparação; no jogo avança por ação)
    if (this.cicloAutomatico && !this.modoJogo && animar) {
      this.hora = (this.hora + dt * 0.42) % 24;
      if (agora - this.ultimoSyncHoraMs > 250) {
        this.ultimoSyncHoraMs = agora;
        this.callbacks.onHoraAuto?.(this.hora);
      }
    }

    // Atualiza câmera ativa (primeira pessoa em tempo real no jogo; isométrica na preparação)
    const emFP = this.modoJogo;
    if (emFP) {
      this.cameraFP.atualizar(dt, this.isSoftwareGl);
    } else {
      this.cameraCtrl.atualizar(dt, this.isSoftwareGl);
    }
    const zoom = emFP ? 4.6 : this.cameraCtrl.zoomAtual;
    const alvoX = emFP ? this.cameraFP.posicao.x : this.cameraCtrl.alvo.x;
    const alvoZ = emFP ? this.cameraFP.posicao.z : this.cameraCtrl.alvo.z;
    const dirVisao = emFP ? this.cameraFP.dirParaCamera : this.cameraCtrl.dirParaCamera;
    const modoNormal = this.modo === ModoVisualizacao.TilesFinais;

    // Atualiza iluminação e neblina (mantém frustum de sombra nítido perto do jogador em FP)
    let sombraX = alvoX;
    let sombraZ = alvoZ;
    let raioSombra = (FRUSTUM_BASE / Math.max(0.25, zoom)) * 1.15;
    if (emFP) {
      this.cameraFP.obterFrenteHorizontal(this.frenteFPTemp);
      sombraX = alvoX + this.frenteFPTemp.x * 16;
      sombraZ = alvoZ + this.frenteFPTemp.z * 16;
      raioSombra = 42;
    }
    this.ceu.atualizarHora(this.hora, sombraX, sombraZ, raioSombra);
    this.renderer.toneMappingExposure = this.ceu.estado.exposicao;

    // Sincroniza uniforms de água e terreno
    this.uniformsAgua.uTempo.value = this.tempoAcumulado;
    this.uniformsAgua.uAnimar.value = animar ? 1 : 0;
    this.uniformsAgua.uDirSol.value.copy(this.ceu.dirSol);
    this.uniformsAgua.uDirVisao.value.copy(dirVisao);
    this.uniformsAgua.uCorSol.value.copy(this.ceu.estado.corSol);
    this.uniformsAgua.uCorCeu.value.copy(this.ceu.estado.corCeu);
    this.uniformsAgua.uCorNeblina.value.copy(this.ceu.estado.corNeblina);
    this.uniformsAgua.uBrilhoSol.value = this.ceu.estado.brilhoAgua;

    // LOD distante no terreno (nunca ativado em primeira pessoa)
    this.uniformsTerreno.uLodDistante.value = emFP ? 0 : clamp((0.18 - zoom) / 0.08, 0, 1);

    // Atualiza vento, cristais e LOD dos props
    this.props.atualizar(
      this.tempoAcumulado,
      this.ventoX,
      this.ventoZ,
      this.ceu.estado.fatorNoite,
      zoom,
      modoNormal,
      animar,
    );

    // Atualiza streaming infinito de chunks 16×16 + horizonte macro com prioridade na frente da câmera
    const cameraParaFwd = emFP ? this.cameraFP.camera : this.cameraCtrl.camera;
    cameraParaFwd.getWorldDirection(this.fwdTempStreaming);
    this.streaming.atualizar(alvoX, alvoZ, this.fwdTempStreaming.x, this.fwdTempStreaming.z);
    // Mantém o plano do oceano infinito sempre centralizado sob a câmera (encaixe de 32 tiles evita cintilação)
    this.oceanoInfinito.position.set(Math.floor(alvoX / 32) * 32, 0, Math.floor(alvoZ / 32) * 32);

    // LOD e carregamento por proximidade dos chunks 16×16 (próximo: completo + sombra; médio: sem sombra; distante: oculto)
    const usarSombras = !this.isSoftwareGl && this.qualidade !== 'baixa';
    const raioPertoSq = (TAMANHO_CHUNK * 4.5) ** 2;
    const raioMedioSq = (TAMANHO_CHUNK * Math.max(this.raioRenderAtual + 1.5, 11.5)) ** 2;
    for (let i = 0; i < this.grupoTerreno.children.length; i++) {
      const m = this.grupoTerreno.children[i] as THREE.Mesh;
      const dx = (m.userData.cx as number) - alvoX;
      const dz = (m.userData.cz as number) - alvoZ;
      const d2 = dx * dx + dz * dz;
      if (emFP) {
        m.visible = d2 <= raioMedioSq;
        m.castShadow = usarSombras && d2 <= raioPertoSq;
      } else {
        m.visible = true;
        m.castShadow = usarSombras && d2 <= (TAMANHO_CHUNK * 9) ** 2;
      }
    }
    for (let i = 0; i < this.grupoAgua.children.length; i++) {
      const m = this.grupoAgua.children[i] as THREE.Mesh;
      if (emFP) {
        const dx = (m.userData.cx as number) - alvoX;
        const dz = (m.userData.cz as number) - alvoZ;
        m.visible = dx * dx + dz * dz <= raioMedioSq;
      } else {
        m.visible = true;
      }
    }

    this.coberturaGrama.atualizar(
      this.tempoAcumulado,
      this.ventoX,
      this.ventoZ,
      modoNormal && (emFP || zoom >= 0.56),
      animar,
      alvoX,
      alvoZ,
      emFP,
    );

    this.entidades.atualizar(
      dt,
      this.tempoAcumulado,
      this.ceu.estado.fatorNoite,
      modoNormal,
      animar,
    );

    this.fauna.atualizar(dt, this.tempoAcumulado, zoom, modoNormal, animar);
    this.tribos.atualizar(dt, this.tempoAcumulado, modoNormal, animar);

    // Névoa baixa do pântano, partículas e chuva localizada (desligadas na qualidade Baixa ou modos 2–8)
    const mostrarEfeitos = modoNormal && this.qualidade !== 'baixa';
    this.neblinaPantano.atualizar(
      this.tempoAcumulado,
      this.ventoX,
      this.ventoZ,
      this.ceu.estado.fatorNoite,
      mostrarEfeitos,
    );
    this.particulas.atualizar(
      this.tempoAcumulado,
      alvoX,
      alvoZ,
      this.ventoX,
      this.ventoZ,
      dirVisao,
      this.ceu.estado.fatorNoite,
      zoom,
      this.renderer.getPixelRatio(),
      mostrarEfeitos && animar,
    );
    this.chuva.atualizar(
      this.tempoAcumulado,
      this.ventoX,
      this.ventoZ,
      zoom,
      this.renderer.getPixelRatio(),
      mostrarEfeitos && animar,
    );

    // Correção de cor sutil pelo bioma no centro da câmera
    let tintBioma: [number, number, number] = [1, 1, 1];
    if (this.mapaAtual) {
      const m = this.mapaAtual;
      const cx = clamp(Math.floor(alvoX + m.tamanho * 0.5), 0, m.tamanho - 1);
      const cz = clamp(Math.floor(alvoZ + m.tamanho * 0.5), 0, m.tamanho - 1);
      const idx = cz * m.tamanho + cx;
      if (m.tipoAgua[idx] !== 1) {
        tintBioma = LISTA_BIOMAS[m.bioma[idx]].corCorrecao;
      }
      // Atualiza quadrilátero / cone de visão no minimapa
      this.callbacks.onCantosMinimap(
        emFP ? this.cameraFP.obterCantosVisiveis() : this.cameraCtrl.obterCantosVisiveis(),
      );
    }

    // Renderização (pós-processamento apenas em GPU real e qualidade Média/Alta)
    const cameraAtiva = emFP ? this.cameraFP.camera : this.cameraCtrl.camera;
    const usarComposer = !this.isSoftwareGl && this.qualidade !== 'baixa';
    if (usarComposer) {
      this.posProc.atualizarTintBioma(tintBioma, dt, this.ceu.estado.fatorNoite, modoNormal);
      this.posProc.render();
    } else {
      this.renderer.render(this.scene, cameraAtiva);
    }

    // Telemetria (FPS e coordenadas da câmera atualizados a cada 350 ms)
    this.framesJanela++;
    if (agora - this.inicioJanelaFps >= 350) {
      const fps = Math.round((this.framesJanela * 1000) / (agora - this.inicioJanelaFps));
      const metade = this.mapaAtual ? this.mapaAtual.tamanho * 0.5 : 128;
      this.callbacks.onTelemetria(
        fps,
        Math.round(alvoX + metade),
        Math.round(alvoZ + metade),
        zoom,
      );
      this.framesJanela = 0;
      this.inicioJanelaFps = agora;
    }

    void this.tileFixo;
    this.agendarProximoFrame();
  }

  dispose(): void {
    this.destruido = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.cameraCtrl.dispose();
    this.cameraFP.dispose();
    this.limparGrupo(this.grupoTerreno);
    this.limparGrupo(this.grupoAgua);
    this.streaming.dispose();
    this.colisaoProps.limparTudo();
    this.oceanoInfinito.geometry.dispose();
    this.props.dispose();
    this.coberturaGrama.dispose();
    this.entidades.dispose();
    this.fauna.dispose();
    this.tribos.dispose();
    this.particulas.dispose();
    this.chuva.dispose();
    this.neblinaPantano.dispose();
    this.posProc.dispose();
    this.destaqueHover.geometry.dispose();
    (this.destaqueHover.material as THREE.Material).dispose();
    this.destaqueFixo.geometry.dispose();
    (this.destaqueFixo.material as THREE.Material).dispose();
    this.atlas.dispose();
    this.atlasBump.dispose();
    this.mapaDebugTex.dispose();
    this.mapaMetaTex.dispose();
    this.matTerreno.dispose();
    this.matAgua.dispose();
    this.envRT.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
