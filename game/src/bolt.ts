import * as THREE from 'three';
import { FX_LAYER } from '../../src/world/render/frame.ts';

const HEIGHT = 26;
const LIFE = 0.34;

/** Piorun: łamana wstęga z odgałęzieniami, zwrócona do kamery. Gaśnie w jednej trzeciej sekundy. */
export class Bolts {
  readonly group = new THREE.Group();
  private live: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; age: number }[] = [];

  strike(at: THREE.Vector3, camera: THREE.Camera, color = '#a9c4ff'): void {
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    const positions: number[] = [];
    const edges: number[] = [];
    const ribbon = (from: THREE.Vector3, to: THREE.Vector3, width: number, steps: number, branch: boolean) => {
      let last = from.clone();
      for (let i = 1; i <= steps; i++) {
        const next = from.clone().lerp(to, i / steps);
        const loose = i === steps ? 0 : 1 - i / steps * 0.6;
        next.addScaledVector(side, (Math.random() - 0.5) * 2.6 * loose * (width / 0.16)).add(new THREE.Vector3(0, (Math.random() - 0.5) * 0.7 * loose, 0));
        const w = side.clone().multiplyScalar(width * (branch ? 1 - i / steps * 0.8 : 1));
        const [a, b, c, d] = [last.clone().sub(w), last.clone().add(w), next.clone().sub(w), next.clone().add(w)];
        for (const [p, e] of [[a, -1], [b, 1], [c, -1], [b, 1], [d, 1], [c, -1]] as const) {
          positions.push(p.x, p.y, p.z);
          edges.push(e);
        }
        if (!branch && Math.random() < 0.34) ribbon(next, next.clone().add(new THREE.Vector3(0, -2.5 - Math.random() * 3, 0)).addScaledVector(side, (Math.random() - 0.5) * 6), width * 0.45, 5, true);
        last = next;
      }
    };
    ribbon(at.clone().setY(HEIGHT).addScaledVector(side, (Math.random() - 0.5) * 7), at.clone().setY(0), 0.16, 15, false);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('edge', new THREE.Float32BufferAttribute(edges, 1));
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { power: { value: 1 }, color: { value: new THREE.Color(color) } },
      vertexShader: /* glsl */ `attribute float edge; varying float vEdge; void main() { vEdge = edge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float power; uniform vec3 color; varying float vEdge;
        void main() { float x = 1.0 - abs(vEdge); gl_FragColor = vec4((color * x * x * 2.2 + vec3(5.0) * pow(x, 7.0)) * power, 1.0); }`,
    }));
    mesh.frustumCulled = false;
    mesh.layers.set(FX_LAYER);
    mesh.renderOrder = 5;
    this.group.add(mesh);
    this.live.push({ mesh, age: 0 });
  }

  update(dt: number): void {
    for (const bolt of [...this.live]) {
      bolt.age += dt / LIFE;
      // Piorun mruga: dwa krótkie rozbłyski zamiast jednego równego zaniku.
      bolt.mesh.material.uniforms.power!.value = Math.max(0, 1 - bolt.age) * (bolt.age > 0.25 && bolt.age < 0.4 ? 0.25 : 1);
      if (bolt.age < 1) continue;
      bolt.mesh.removeFromParent();
      bolt.mesh.geometry.dispose();
      bolt.mesh.material.dispose();
      this.live.splice(this.live.indexOf(bolt), 1);
    }
  }
}
