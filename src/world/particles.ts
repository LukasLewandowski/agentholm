import * as THREE from 'three';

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

const SPRITES = {
  dot: /* glsl */ `
    void main() {
      float a = smoothstep(1.0, 0.1, length(gl_PointCoord - 0.5) * 2.0) * vColor.a;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vColor.rgb, a);
    }`,
  // Wąski język ognia: szeroki u nasady, wygięty i ostry na czubku.
  flame: /* glsl */ `
    void main() {
      vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;
      float up = p.y * 0.5 + 0.5;
      float phase = vSeed * 40.0 + vColor.a * 5.0;
      p.x += (sin(up * 4.5 + phase) * 0.3 + sin(up * 10.0 - phase * 1.7) * 0.1) * up;
      float width = 0.46 * smoothstep(0.0, 0.22, up) * pow(1.0 - up, 0.85);
      float body = 1.0 - smoothstep(width * 0.35, width + 0.015, abs(p.x));
      float a = body * vColor.a;
      if (a < 0.004) discard;
      vec3 c = mix(vColor.rgb, vec3(1.5, 0.95, 0.4), smoothstep(0.55, 1.0, body) * (1.0 - up) * 0.8);
      gl_FragColor = vec4(c, a);
    }`,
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
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { scale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 color; attribute float size; uniform float scale; varying vec4 vColor; varying float vSeed;
        void main() {
          vSeed = fract(float(gl_VertexID) * 0.618);
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor; varying float vSeed;
        ${SPRITES[sprite]}`,
    }));
    this.points.frustumCulled = false;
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

  update(dt: number, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    const material = this.points.material as THREE.ShaderMaterial;
    material.uniforms.scale!.value = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5]!;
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
