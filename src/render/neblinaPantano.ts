/**
 * Camada de névoa baixa flutuante sobre tiles de Pântano (seção 8).
 * Lê o canal B da textura metaShaderRgba para restringir a névoa apenas às baixadas úmidas.
 */

import * as THREE from 'three';

export class NeblinaPantano {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(tamanhoMapa: number, mapaMeta: THREE.DataTexture) {
    const geo = new THREE.PlaneGeometry(tamanhoMapa, tamanhoMapa, 1, 1);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTempo: { value: 0 },
        uMapaMeta: { value: mapaMeta },
        uCor: { value: new THREE.Color('#c7dbd0') },
        uOpacidade: { value: 0.34 },
        uVento: { value: new THREE.Vector2(0.7, 0.4) },
        uTamanho: { value: tamanhoMapa },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          // Mapeia UV alinhado com a textura do mapa (x -> u, z -> v)
          vUv = vec2(uv.x, 1.0 - uv.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTempo;
        uniform sampler2D uMapaMeta;
        uniform vec3 uCor;
        uniform float uOpacidade;
        uniform vec2 uVento;
        uniform float uTamanho;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          // Suaviza a borda do pântano com 5 amostras leves
          float px = 2.0 / uTamanho;
          float m = texture2D(uMapaMeta, vUv).b * 0.4;
          m += texture2D(uMapaMeta, vUv + vec2(px, 0.0)).b * 0.15;
          m += texture2D(uMapaMeta, vUv - vec2(px, 0.0)).b * 0.15;
          m += texture2D(uMapaMeta, vUv + vec2(0.0, px)).b * 0.15;
          m += texture2D(uMapaMeta, vUv - vec2(0.0, px)).b * 0.15;
          if (m < 0.05) discard;

          vec2 p = vUv * (uTamanho * 0.085) - uVento * uTempo * 0.18;
          float n1 = noise(p);
          float n2 = noise(p * 1.9 + vec2(uTempo * 0.07, -uTempo * 0.05));
          float wisp = smoothstep(0.32, 0.78, n1 * 0.62 + n2 * 0.38);

          float a = m * wisp * uOpacidade;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uCor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = 0.95;
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
  }

  atualizarTamanho(tamanhoMapa: number, mapaMeta: THREE.DataTexture): void {
    this.mesh.geometry.dispose();
    const geo = new THREE.PlaneGeometry(tamanhoMapa, tamanhoMapa, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh.geometry = geo;
    this.material.uniforms.uTamanho.value = tamanhoMapa;
    this.material.uniforms.uMapaMeta.value = mapaMeta;
  }

  atualizar(tempo: number, ventoX: number, ventoZ: number, fatorNoite: number, visivel: boolean): void {
    this.mesh.visible = visivel;
    if (!visivel) return;
    this.material.uniforms.uTempo.value = tempo;
    this.material.uniforms.uVento.value.set(ventoX, ventoZ);
    this.material.uniforms.uOpacidade.value = 0.28 + fatorNoite * 0.16;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
