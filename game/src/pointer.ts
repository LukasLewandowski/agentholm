import * as THREE from 'three';
import type { Figure } from '../../src/world/figure.ts';
import { FX_LAYER, SCENE_GLSL, sceneUniforms } from '../../src/world/render/frame.ts';
import type { Stage } from '../../src/world/stage.ts';

/** Dłuższe naciśnięcie albo ruch to obrót kamery, a nie klik. */
const CLICK_MS = 350;
const CLICK_PX = 7;
const PING_TIME = 0.55;

/** Odległość promienia od pionowego słupka, który stoi w `at`, i odległość tego miejsca od kamery. */
export function rayToPost(ray: THREE.Ray, at: THREE.Vector3, height: number): { aside: number; far: number } {
  const near = new THREE.Vector3();
  const aside = Math.sqrt(ray.distanceSqToSegment(new THREE.Vector3(at.x, 0.2, at.z), new THREE.Vector3(at.x, height, at.z), near));
  return { aside, far: near.distanceTo(ray.origin) };
}

/** Mysz na scenie: krótki klik wskazuje miejsce, a przeciąganie zostaje kamerze. */
export class Pointer {
  /** Krąg, który rozchodzi się po ziemi tam, gdzie padł klik. */
  readonly mark: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private stage: Stage;
  private age = Infinity;

  constructor(stage: Stage, onClick: (ray: THREE.Ray, e: PointerEvent) => void) {
    this.stage = stage;
    this.mark = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...sceneUniforms(), k: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vP; varying float vViewZ;
        void main() { vP = position.xz / 0.75; vec4 mv = modelViewMatrix * vec4(position, 1.0); vViewZ = mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        ${SCENE_GLSL}
        uniform float k; varying vec2 vP; varying float vViewZ;
        void main() {
          float r = length(vP), at = 0.25 + 0.65 * k;
          float ring = smoothstep(0.14, 0.0, abs(r - at)) * (1.0 - k) + smoothstep(0.22, 0.0, r) * (1.0 - k) * 0.7;
          gl_FragColor = vec4(vec3(1.0, 0.72, 0.32) * ring * 1.3 * softness(vViewZ + 0.35, 0.3), 1.0);
        }`,
    }));
    this.mark.visible = false;
    this.mark.layers.set(FX_LAYER);

    const canvas = stage.renderer.domElement;
    let down: { x: number; y: number; at: number; id: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      // Klik w scenę wychodzi z pola tekstowego, tak samo jak na każdej stronie.
      (document.activeElement as HTMLElement | null)?.blur();
      // Przejęta mysz nie ma kursora i jej klikami zajmuje się widok z oczu.
      down = e.isPrimary && e.button === 0 && !document.pointerLockElement ? { x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId } : null;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!down || down.id !== e.pointerId) return;
      const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < CLICK_PX && e.timeStamp - down.at < CLICK_MS;
      down = null;
      if (still) onClick(this.rayAt(e.clientX, e.clientY), e);
    });
  }

  /** Postać pod kursorem. */
  nearestTo(ray: THREE.Ray, figures: Map<string, Figure>): string | null {
    let best: string | null = null;
    let closest = Infinity;
    for (const [id, figure] of figures) {
      const { aside, far } = rayToPost(ray, figure.root.position, figure.view.height);
      if (aside < 0.75 && far < closest) [best, closest] = [id, far];
    }
    return best;
  }

  ground(ray: THREE.Ray): THREE.Vector3 | null {
    const at = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0)), new THREE.Vector3());
    return at && at.length() < 40 ? at : null;
  }

  ping(at: THREE.Vector3): void {
    this.age = 0;
    this.mark.position.set(at.x, 0.07, at.z);
  }

  update(dt: number): void {
    this.age += dt / PING_TIME;
    this.mark.visible = this.age < 1;
    this.mark.material.uniforms.k!.value = Math.min(this.age, 1);
  }

  private rayAt(x: number, y: number): THREE.Ray {
    const caster = new THREE.Raycaster();
    caster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.stage.camera);
    return caster.ray;
  }
}
