import * as THREE from 'three';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from '../../src/world/render/frame.ts';

/** Klinga rycerza w układzie jego prawej ręki, od jelca do czubka. */
const GUARD = new THREE.Vector3(0, -0.68, 0.25);
const TIP = new THREE.Vector3(0, -0.68, 1.3);
/** Tyle żeber ma wstęga. Klinga między klatkami przelatuje ponad metr, więc łuk wygładza krzywa, a nie same pozycje z klatek. */
const RIBS = 48;
const LIFE = 0.15;
/** Najszerszy kąt, o jaki dłoń obraca się między żebrami. Przy wolnych klatkach bez tego łuk ma rogi. */
const TURN = 0.22;

const PARS = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;

/** Smuga, którą klinga zostawia w powietrzu, i blask samej klingi, gdy rycerz nosi relikt. */
export class Trail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Doczepiany do ręki. */
  readonly blade: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private color = { value: new THREE.Color() };
  private shine = { value: 0 };
  private positions = new Float32Array(RIBS * 2 * 3);
  private ages = new Float32Array(RIBS * 2).fill(1);
  /** Dłoń w poprzedniej klatce tego cięcia. */
  private last: { at: THREE.Vector3; turn: THREE.Quaternion; scale: THREE.Vector3 } | null = null;
  private spine: { guard: THREE.Vector3; tip: THREE.Vector3; age: number }[] = [];

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('age', new THREE.BufferAttribute(this.ages, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(RIBS * 2).map((_, i) => i % 2), 1));
    geometry.setIndex(Array.from({ length: RIBS - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      ...PARS, uniforms: { ...sceneUniforms(), color: this.color, noiseMap: frame.noise },
      vertexShader: /* glsl */ `
        attribute float age, edge; varying float vAge, vEdge, vViewZ;
        void main() { vAge = age; vEdge = edge; vec4 mv = viewMatrix * vec4(position, 1.0); vViewZ = mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        ${SCENE_GLSL}
        uniform vec3 color; uniform sampler2D noiseMap; varying float vAge, vEdge, vViewZ;
        void main() {
          float fresh = 1.0 - vAge;
          // Smugi biegną wzdłuż cięcia, a najjaśniejsza jest cienka linia czubka.
          float streak = 0.35 + 0.9 * texture2D(noiseMap, vec2(vEdge * 1.7, vAge * 0.09)).r;
          float body = pow(vEdge, 2.8) * streak * 0.75, line = smoothstep(0.86, 0.96, vEdge) * smoothstep(1.0, 0.97, vEdge);
          // W widoku z oczu wstęga przechodzi tuż przed kamerą i bez tego zalewałaby światłem cały ekran.
          float clear = smoothstep(0.7, 2.2, -vViewZ);
          gl_FragColor = vec4((color * body * 1.5 + (color + vec3(0.6)) * line * 1.6 * fresh) * fresh * fresh * clear * softness(vViewZ, 0.15), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(FX_LAYER);

    const length = TIP.z - GUARD.z;
    this.blade = new THREE.Mesh(new THREE.PlaneGeometry(0.34, length + 0.3).rotateX(Math.PI / 2).translate(0, GUARD.y, GUARD.z + length / 2), new THREE.ShaderMaterial({
      ...PARS, uniforms: { ...sceneUniforms(), color: this.color, shine: this.shine },
      vertexShader: /* glsl */ `varying vec2 vUv; varying float vViewZ; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vViewZ = mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        ${SCENE_GLSL}
        uniform vec3 color; uniform float shine; varying vec2 vUv; varying float vViewZ;
        void main() {
          float across = 1.0 - abs(vUv.x - 0.5) * 2.0, along = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
          gl_FragColor = vec4(color * pow(across, 2.6) * along * shine * 1.7 * softness(vViewZ - 0.1, 0.2), 1.0);
        }`,
    }));
    this.blade.layers.set(FX_LAYER);
  }

  tint(color: string, shine: number): void {
    this.color.value.set(color);
    this.shine.value = shine;
    this.blade.visible = shine > 0;
  }

  update(dt: number, cutting: boolean): void {
    for (const rib of this.spine) rib.age += dt / LIFE;
    this.spine = this.spine.filter((rib) => rib.age < 1);
    const hand = this.blade.parent;
    if (cutting && hand) {
      hand.updateWorldMatrix(true, false);
      const now = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), scale: new THREE.Vector3() };
      hand.matrixWorld.decompose(now.at, now.turn, now.scale);
      const from = this.last ?? now;
      const steps = THREE.MathUtils.clamp(Math.ceil(from.turn.angleTo(now.turn) / TURN), 1, 8);
      const pose = new THREE.Matrix4();
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        pose.compose(from.at.clone().lerp(now.at, k), from.turn.clone().slerp(now.turn, k), now.scale);
        this.spine.unshift({ guard: GUARD.clone().applyMatrix4(pose), tip: TIP.clone().applyMatrix4(pose), age: (1 - k) * dt / LIFE });
      }
      this.last = now;
    } else this.last = null;
    this.mesh.visible = this.spine.length > 1;
    if (!this.mesh.visible) return;
    const [guards, tips] = [new THREE.CatmullRomCurve3(this.spine.map((rib) => rib.guard)), new THREE.CatmullRomCurve3(this.spine.map((rib) => rib.tip))];
    const point = new THREE.Vector3();
    for (let i = 0; i < RIBS; i++) {
      const u = i / (RIBS - 1);
      guards.getPoint(u, point).toArray(this.positions, i * 6);
      tips.getPoint(u, point).toArray(this.positions, i * 6 + 3);
      const [index, part] = [Math.floor(u * (this.spine.length - 1)), (u * (this.spine.length - 1)) % 1];
      this.ages[i * 2] = this.ages[i * 2 + 1] = THREE.MathUtils.lerp(this.spine[index]!.age, (this.spine[index + 1] ?? this.spine[index]!).age, part);
    }
    const { position, age } = this.mesh.geometry.attributes;
    position!.needsUpdate = age!.needsUpdate = true;
  }
}
