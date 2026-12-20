/**
 * Pipeline de pós-processamento leve com Three.js EffectComposer:
 *   1. RenderPass
 *   2. UnrealBloomPass (meia resolução, sutil para brilhos na água, cristais e vaga-lumes)
 *   3. ShaderPass customizado: vinheta discreta + correção de cor adaptada ao bioma central
 *   4. OutputPass (ACESFilmic + conversão sRGB oficial)
 *   5. FXAAShader (anti-aliasing final)
 *
 * Ignorado automaticamente em software WebGL e na qualidade "Baixa".
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import type { QualidadeGrafica } from '../tipos';

const ShaderCorrecaoEVinheta = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTintBioma: { value: new THREE.Vector3(1, 1, 1) },
    uVinheta: { value: 0.24 },
    uSaturacao: { value: 1.06 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uTintBioma;
    uniform float uVinheta;
    uniform float uSaturacao;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb * uTintBioma;

      // Leve ajuste de saturação preservando luminância
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, uSaturacao);

      // Vinheta suave nas bordas da tela
      vec2 d = vUv - 0.5;
      float vig = smoothstep(0.86, 0.26, dot(d, d) * 1.45);
      col *= mix(1.0 - uVinheta, 1.0, vig);

      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `,
};

export class PipelinePosProcessamento {
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly correcaoPass: ShaderPass;
  private readonly fxaaPass: ShaderPass;
  private readonly tintAlvo = new THREE.Vector3(1, 1, 1);

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    largura: number,
    altura: number,
  ) {
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(largura / 2)), Math.max(1, Math.floor(altura / 2))),
      0.24,
      0.45,
      0.92,
    );
    this.composer.addPass(this.bloomPass);

    this.correcaoPass = new ShaderPass(ShaderCorrecaoEVinheta);
    this.composer.addPass(this.correcaoPass);

    this.composer.addPass(new OutputPass());

    this.fxaaPass = new ShaderPass(FXAAShader);
    this.atualizarResolucaoFxaa(largura, altura, renderer.getPixelRatio());
    this.composer.addPass(this.fxaaPass);
  }

  definirCamera(camera: THREE.Camera): void {
    this.renderPass.camera = camera;
  }

  private atualizarResolucaoFxaa(largura: number, altura: number, pr: number): void {
    const res = this.fxaaPass.material.uniforms['resolution'];
    if (res) {
      res.value.set(1 / Math.max(1, largura * pr), 1 / Math.max(1, altura * pr));
    }
  }

  redimensionar(largura: number, altura: number, pr: number): void {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(largura, altura);
    this.bloomPass.resolution.set(Math.max(1, Math.floor(largura / 2)), Math.max(1, Math.floor(altura / 2)));
    this.atualizarResolucaoFxaa(largura, altura, pr);
  }

  configurarQualidade(qualidade: QualidadeGrafica): void {
    this.bloomPass.enabled = qualidade === 'alta';
    this.correcaoPass.enabled = qualidade !== 'baixa';
    this.fxaaPass.enabled = qualidade === 'alta';
  }

  atualizarTintBioma(rgb: [number, number, number], dt: number, fatorNoite: number, modoNormal: boolean): void {
    if (modoNormal) {
      this.tintAlvo.set(rgb[0], rgb[1], rgb[2]);
      this.correcaoPass.uniforms['uSaturacao'].value = 1.07 - fatorNoite * 0.08;
      this.bloomPass.strength = 0.22 + fatorNoite * 0.26;
    } else {
      this.tintAlvo.set(1, 1, 1);
      this.correcaoPass.uniforms['uSaturacao'].value = 1.0;
      this.bloomPass.strength = 0.0;
    }
    const atual = this.correcaoPass.uniforms['uTintBioma'].value as THREE.Vector3;
    atual.lerp(this.tintAlvo, 1 - Math.exp(-3.5 * dt));
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
