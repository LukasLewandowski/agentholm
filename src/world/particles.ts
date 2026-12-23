import * as THREE from 'three';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from './render/frame.ts';

export interface Spark {
  position: THREE.Vector3;
  velocity?: THREE.Vector3;
  color: THREE.ColorRepresentation;
  size: number;
  life: number;
  gravity?: number;
  /** Rozmiar na końcu życia względem początkowego. */
  grow?: number;
  /** Boczne falowanie, np. dla iskier z ogniska i świetlików. */
  sway?: number;
  power?: number;
  alpha?: number;
}

const tint = new THREE.Color();

/** Każdy kształt dostaje p: -1..1 wewnątrz punktu, y w górę, i krycie `a` wyliczone z wieku i głębi. */
const SPRITES = {
  dot: /* glsl */ `
    float body = smoothstep(1.0, 0.1, length(p));
    gl_FragColor = vec4(vColor.rgb, body * a);`,
  // Kłąb dymu: szum obracany inaczej dla każdej cząsteczki, jaśniejszy od góry.
  smoke: /* glsl */ `
    float c = cos(vSeed * 40.0 + time * 0.12), s = sin(vSeed * 40.0 + time * 0.12);
    vec2 q = mat2(c, s, -s, c) * p;
    float n = texture2D(noiseMap, q * 0.17 + vSeed * 7.0).r * 0.7 + texture2D(noiseMap, q * 0.43 - vSeed * 3.0 + time * 0.01).g * 0.3;
    float body = smoothstep(0.32, 0.86, n + 0.42 - dot(p, p) * 0.62) * smoothstep(1.0, 0.6, length(p));
    vec3 lit = vColor.rgb * (1.0 + 0.6 * p.y) + skyColor * 0.35 * (0.6 + 0.4 * p.y);
    gl_FragColor = vec4(lit, body * a);`,
  // Liść wiruje w locie, więc jego szerokość pulsuje.
  leaf: /* glsl */ `
    float spin = vSeed * 40.0 + time * (1.2 + vSeed * 2.0), c = cos(spin), s = sin(spin);
    vec2 q = mat2(c, s, -s, c) * p;
    q.x /= 0.25 + 0.75 * abs(sin(time * 2.7 + vSeed * 20.0));
    float body = smoothstep(0.08, 0.0, abs(q.x) - 0.42 * (1.0 - q.y * q.y));
    gl_FragColor = vec4(vColor.rgb * (0.7 + 0.5 * abs(sin(time * 2.7 + vSeed * 20.0))), body * a);`,
};

/** Pula punktów o stałym rozmiarze. Najstarsze cząsteczki są nadpisywane. */
export class Particles {
  readonly points: THREE.Points;
  private max: number;
  private next = 0;
  private position: Float32Array;
  private color: Float32Array;
  private size: Float32Array;
  private velocity: Float32Array;
  /** wiek, życie, grawitacja, wzrost, falowanie, rozmiar startowy, krycie, faza */
  private data: Float32Array;

  constructor(max: number, additive: boolean, sprite: keyof typeof SPRITES = 'dot') {
    this.max = max;
    this.position = new Float32Array(max * 3);
    this.color = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.velocity = new Float32Array(max * 3);
    this.data = new Float32Array(max * 8);

    const geometry = new THREE.BufferGeometry();
    const attribute = (array: Float32Array, n: number) =>
      new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', attribute(this.position, 3));
    geometry.setAttribute('color', attribute(this.color, 4));
    geometry.setAttribute('size', attribute(this.size, 1));

    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // Głębię sprawdza shader, bo ten przebieg rysuje na obrazie po oświetleniu, bez bufora głębi.
      depthTest: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { ...sceneUniforms(), scale: { value: 1 }, time: frame.time, noiseMap: frame.noise, skyColor: frame.skyColor },
      vertexShader: /* glsl */ `
        attribute vec4 color; attribute float size; uniform float scale; varying vec4 vColor; varying float vSeed, vViewZ, vSize;
        void main() {
          vSeed = fract(float(gl_VertexID) * 0.618);
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewZ = mv.z;
          vSize = size;
          gl_PointSize = size * scale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor; varying float vSeed, vViewZ, vSize;
        uniform float time; uniform sampler2D noiseMap; uniform vec3 skyColor;
        ${SCENE_GLSL}
        void main() {
          vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;
          float a = vColor.a * softness(vViewZ, clamp(vSize * 0.5, 0.06, 1.5));
          if (a < 0.003) discard;
          ${SPRITES[sprite]}
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.layers.set(FX_LAYER);
  }

  emit(spark: Spark): void {
    const i = this.next;
    this.next = (i + 1) % this.max;
    spark.position.toArray(this.position, i * 3);
    if (spark.velocity) spark.velocity.toArray(this.velocity, i * 3);
    else this.velocity.fill(0, i * 3, i * 3 + 3);
    tint.set(spark.color).multiplyScalar(spark.power ?? 1).toArray(this.color, i * 4);
    this.data.set([
      0, spark.life, spark.gravity ?? 0, spark.grow ?? 0, spark.sway ?? 0, spark.size, spark.alpha ?? 1, Math.random() * 6.28,
    ], i * 8);
  }

  update(dt: number, camera: THREE.PerspectiveCamera): void {
    const material = this.points.material as THREE.ShaderMaterial;
    material.uniforms.scale!.value = frame.resolution.value.y * 0.5 * camera.projectionMatrix.elements[5]!;
    for (let i = 0; i < this.max; i++) {
      const d = i * 8;
      const life = this.data[d + 1]!;
      if (life === 0) continue;
      const age = (this.data[d]! += dt);
      const t = age / life;
      if (t >= 1) {
        this.data[d + 1] = 0;
        this.size[i] = 0;
        this.color[i * 4 + 3] = 0;
        continue;
      }
      const sway = Math.sin(age * 3 + this.data[d + 7]!) * this.data[d + 4]!;
      this.velocity[i * 3 + 1]! -= this.data[d + 2]! * dt;
      this.position[i * 3]! += (this.velocity[i * 3]! + sway) * dt;
      this.position[i * 3 + 1]! += this.velocity[i * 3 + 1]! * dt;
      this.position[i * 3 + 2]! += (this.velocity[i * 3 + 2]! + sway * 0.6) * dt;
      this.size[i] = this.data[d + 5]! * (1 + (this.data[d + 3]! - 1) * t);
      this.color[i * 4 + 3] = this.data[d + 6]! * Math.min(t * 8, 1) * (1 - t);
    }
    const { position, color, size } = this.points.geometry.attributes;
    position!.needsUpdate = color!.needsUpdate = size!.needsUpdate = true;
  }
}
