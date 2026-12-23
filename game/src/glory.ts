import * as THREE from 'three';
import type { Particles } from '../../src/world/particles.ts';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from '../../src/world/render/frame.ts';

const GOLD = '#ffc05a';
const RISE = 3;

interface Wisp { at: THREE.Vector3; velocity: THREE.Vector3; age: number; last: boolean; land: () => void }

/** Ukończona praca: ogniki lecą od bohatera wyprawy do rycerza. Awans: słup złotego światła. */
export class Glory {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private wisps: Wisp[] = [];
  private age = Infinity;
  private glow: Particles;

  constructor(glow: Particles) {
    this.glow = glow;
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.55, 11, 40, 1, true).translate(0, 5.5, 0), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { ...sceneUniforms(), noiseMap: frame.noise, time: frame.time, k: { value: 0 }, color: { value: new THREE.Color(GOLD) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying float vViewZ, vFacing;
        void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vViewZ = mv.z; vFacing = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        ${SCENE_GLSL}
        uniform sampler2D noiseMap; uniform float time, k; uniform vec3 color; varying vec2 vUv; varying float vViewZ, vFacing;
        void main() {
          float streak = texture2D(noiseMap, vec2(vUv.x * 3.0, vUv.y * 0.22 - time * 0.55)).r;
          float fine = texture2D(noiseMap, vec2(vUv.x * 9.0, vUv.y * 0.5 - time * 1.1)).g;
          float body = smoothstep(0.38, 0.85, streak * 0.75 + fine * 0.4) * pow(1.0 - vUv.y, 1.5) * pow(vFacing, 1.6) * smoothstep(0.0, 0.05, vUv.y);
          // Słup najpierw strzela w górę, a potem rozwiewa się od ziemi.
          float life = smoothstep(0.0, 0.07, k) * smoothstep(1.0, 0.45, k) * smoothstep(vUv.y - 0.12, vUv.y, k * 7.0);
          gl_FragColor = vec4(color * (body * 1.9 + 0.2 * pow(1.0 - vUv.y, 5.0) * vFacing * smoothstep(0.0, 0.05, vUv.y)) * life * softness(vViewZ, 0.5), 1.0);
        }`,
    }));
    this.mesh.visible = false;
    this.mesh.layers.set(FX_LAYER);
  }

  /** `land` woła się raz, gdy doleci ostatni ognik. */
  send(from: THREE.Vector3, count: number, land: () => void): void {
    // Karta w tle nie rysuje klatek, więc ogniki by się w niej zbierały. Wtedy nagroda dociera od razu.
    if (document.hidden || this.wisps.length > 80) return land();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random();
      this.wisps.push({ at: from.clone().setY(1.6), velocity: new THREE.Vector3(Math.cos(a) * 4, 5 + Math.random() * 3, Math.sin(a) * 4), age: -i * 0.07, last: i === count - 1, land });
    }
  }

  ascend(at: THREE.Vector3): void {
    this.age = 0;
    this.mesh.position.copy(at);
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * 6.28;
      const v = 3 + Math.random() * 5;
      this.glow.emit({ position: at.clone().setY(0.3), velocity: new THREE.Vector3(Math.cos(a) * v, 1 + Math.random() * 7, Math.sin(a) * v), color: i % 4 ? GOLD : '#fff2cf', size: 0.06 + Math.random() * 0.12, life: 0.8 + Math.random() * 1.2, gravity: 5, power: 4 });
    }
  }

  update(dt: number, knight: THREE.Vector3): void {
    this.age += dt;
    this.mesh.visible = this.age < RISE;
    if (this.mesh.visible) {
      this.mesh.position.copy(knight);
      this.mesh.material.uniforms.k!.value = this.age / RISE;
      if (Math.random() < dt * 40) {
        const a = Math.random() * 6.28;
        this.glow.emit({ position: new THREE.Vector3(Math.cos(a) * 1.2, 0.1, Math.sin(a) * 1.2).add(knight), velocity: new THREE.Vector3(0, 3 + Math.random() * 3, 0), color: GOLD, size: 0.09, life: 1.1, sway: 0.8, power: 3.4 });
      }
    }
    const goal = knight.clone().setY(1.5);
    for (const wisp of [...this.wisps]) {
      wisp.age += dt;
      if (wisp.age < 0) continue;
      const to = goal.clone().sub(wisp.at);
      const distance = to.length();
      // Najpierw wzlatuje, a potem coraz mocniej ciągnie go do rycerza, więc zawsze doleci.
      wisp.velocity.lerp(to.normalize().multiplyScalar(6 + wisp.age * 13), 1 - Math.exp(-dt * (1.2 + wisp.age * 4.5)));
      wisp.at.addScaledVector(wisp.velocity, dt);
      this.glow.emit({ position: wisp.at.clone(), color: GOLD, size: 0.3, grow: 0.1, life: 0.42, power: 2.4 });
      if (distance > 0.7 && wisp.age < 4) continue;
      this.wisps.splice(this.wisps.indexOf(wisp), 1);
      for (let i = 0; i < 6; i++) this.glow.emit({ position: wisp.at.clone(), velocity: new THREE.Vector3(Math.random() * 4 - 2, Math.random() * 3, Math.random() * 4 - 2), color: '#ffe2a0', size: 0.08, life: 0.4, power: 3 });
      if (wisp.last) wisp.land();
    }
  }
}
