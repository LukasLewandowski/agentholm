import * as THREE from 'three';
import { buildCreature } from '../../src/world/creatures/index.ts';
import { PERIOD, STRIKE_AT } from '../../src/world/creatures/motion.ts';
import type { Action, CreatureView } from '../../src/world/creatures/rig.ts';
import type { Particles } from '../../src/world/particles.ts';
import { FX_LAYER, HEARTH_LAYER, SCENE_GLSL, frame, sceneUniforms } from '../../src/world/render/frame.ts';
import { surfaceMaterial } from '../../src/world/render/surface.ts';
import { BREEDS, type Battle, type Foe, type FoeKind, type Orb } from './battle.ts';

/** Barwa duszy: iskry po trafieniu, krąg pod nogami i błysk przy śmierci. */
export const SOUL: Record<FoeKind, string> = { imp: '#ff6a2c', skeleton: '#9ff0c8', hound: '#ff4a1f', wraith: '#8fb6ff', golem: '#ffb04a', dragon: '#ff3b2a' };
const SIZE: Partial<Record<FoeKind, number>> = { imp: 0.82, golem: 1.18, dragon: 1.75 };
const CLOTH = '#2b0d10';
/** Tyle po ciosie ciało jeszcze go kończy, zanim odpocznie. */
const FOLLOW_THROUGH = 0.25;
const ADDITIVE = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending } as const;

interface Body {
  kind: FoeKind;
  view: CreatureView;
  root: THREE.Group;
  flash: { value: THREE.Vector4 };
  decay: { value: number };
  /** Trafienie rozświetla na ułamek sekundy, więc widać, że cios doszedł. */
  lit: number;
  bar: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  mark: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  halo: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

/** Wygląd wrogów i pocisków. Zasady zna Battle, a tu tylko rysujemy to, co się w nim dzieje. */
export class Foes {
  readonly group = new THREE.Group();
  private bodies = new Map<number, Body>();
  private spare: Body[] = [];
  private orbs = new Map<number, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>();
  private battle: Battle;
  private sparks: Particles;
  private smoke: Particles;
  private ember = 0;

  constructor(battle: Battle, sparks: Particles, smoke: Particles) {
    this.battle = battle;
    this.sparks = sparks;
    this.smoke = smoke;
  }

  /** Wysokość nad ziemią, na której pokazać liczbę obrażeń. */
  crown(foe: Foe): THREE.Vector3 {
    const body = this.bodies.get(foe.id);
    return foe.at.clone().setY((body?.view.height ?? 2) * (SIZE[foe.kind] ?? 1) + 0.3);
  }

  hit(foe: Foe, power: number): void {
    const body = this.bodies.get(foe.id);
    if (body) {
      body.lit = 1;
      body.view.jolt?.(foe.push.clone().setLength((BREEDS[foe.kind].heavy ? 5 : 10) * power));
    }
    const at = foe.at.clone().setY(1.2 * (SIZE[foe.kind] ?? 1));
    for (let i = 0; i < 7 + power * 7; i++) {
      const a = Math.random() * 6.28;
      const v = 2.5 + Math.random() * 5;
      this.sparks.emit({ position: at.clone(), velocity: new THREE.Vector3(Math.cos(a) * v, 1 + Math.random() * 4.5, Math.sin(a) * v), color: i % 3 ? SOUL[foe.kind] : '#fff0c8', size: 0.05 + Math.random() * 0.08, life: 0.3 + Math.random() * 0.35, gravity: 13, power: 4 });
    }
  }

  kill(foe: Foe): void {
    const height = (this.bodies.get(foe.id)?.view.height ?? 2) * (SIZE[foe.kind] ?? 1);
    for (let i = 0; i < 26 + height * 8; i++) {
      const [a, r] = [Math.random() * 6.28, Math.random() * 0.7];
      this.sparks.emit({
        position: new THREE.Vector3(Math.cos(a) * r, Math.random() * height, Math.sin(a) * r).add(foe.at), velocity: new THREE.Vector3(Math.cos(a) * 1.4, 1.2 + Math.random() * 3.2, Math.sin(a) * 1.4),
        color: SOUL[foe.kind], size: 0.06 + Math.random() * 0.13, life: 0.7 + Math.random() * 0.9, gravity: -1.2, sway: 1.2, power: 3.4,
      });
    }
    this.dust(foe.at, 7, 1.2);
  }

  burst(at: THREE.Vector3, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const [a, v] = [Math.random() * 6.28, 1.5 + Math.random() * 4.5];
      this.sparks.emit({ position: at.clone().add(new THREE.Vector3(0, 0.2, 0)), velocity: new THREE.Vector3(Math.cos(a) * v, 1 + Math.random() * 4, Math.sin(a) * v), color, size: 0.06 + Math.random() * 0.1, life: 0.3 + Math.random() * 0.4, gravity: 9, power: 3.2 });
    }
  }

  dust(at: THREE.Vector3, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      this.smoke.emit({ position: at.clone().setY(0.2), velocity: new THREE.Vector3(Math.cos(a) * spread * 1.5, 0.5, Math.sin(a) * spread * 1.5), color: '#4d4236', size: 0.4, grow: 3.2, life: 0.9, alpha: 0.42 });
    }
  }

  update(dt: number, t: number, camera: THREE.Camera): void {
    const alive = new Set<number>();
    for (const foe of this.battle.foes) {
      alive.add(foe.id);
      this.pose(this.bodies.get(foe.id) ?? this.raise(foe), foe, dt, t, camera);
    }
    for (const [id, body] of this.bodies) {
      if (alive.has(id)) continue;
      body.root.visible = body.mark.visible = false;
      this.bodies.delete(id);
      this.spare.push(body);
    }
    const flying = new Set<number>();
    for (const orb of this.battle.orbs) {
      flying.add(orb.id);
      const mesh = this.orbs.get(orb.id) ?? this.launch(orb);
      mesh.position.copy(orb.at);
      this.sparks.emit({ position: orb.at.clone(), velocity: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), color: SOUL[orb.from], size: 0.13, life: 0.35, power: 2, grow: 0.2 });
    }
    for (const [id, mesh] of this.orbs) {
      if (flying.has(id)) continue;
      mesh.removeFromParent();
      this.orbs.delete(id);
    }
  }

  private raise(foe: Foe): Body {
    const known = this.spare.findIndex((body) => body.kind === foe.kind);
    const body = known >= 0 ? this.spare.splice(known, 1)[0]! : this.build(foe.kind);
    body.root.visible = true;
    body.lit = 0;
    this.bodies.set(foe.id, body);
    this.dust(foe.at, 8, 1);
    return body;
  }

  private build(kind: FoeKind): Body {
    const view = buildCreature(kind, CLOTH);
    const root = new THREE.Group();
    // Własna kopia materiału, żeby błysk trafienia nie zapalał wszystkich naraz. Program na karcie i tak jest wspólny.
    const material = surfaceMaterial({ for: 'creature' });
    (material.userData.soul as { value: THREE.Color }).value.set(SOUL[kind]).multiplyScalar(0.55);
    view.root.traverse((o) => {
      o.layers.enable(HEARTH_LAYER);
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) o.material = material;
    });
    view.root.scale.multiplyScalar(SIZE[kind] ?? 1);
    const [bar, mark, halo] = [createBar(), createMark(), createHalo(SOUL[kind], BREEDS[kind].girth * 1.25)];
    bar.position.y = view.height * (SIZE[kind] ?? 1) + 0.42;
    root.add(view.root, bar, halo);
    this.group.add(root, mark);
    return { kind, view, root, flash: material.userData.flash as Body['flash'], decay: material.userData.decay as Body['decay'], lit: 0, bar, mark, halo };
  }

  private pose(body: Body, foe: Foe, dt: number, t: number, camera: THREE.Camera): void {
    const { root, view, bar, mark, flash } = body;
    const breed = BREEDS[foe.kind];
    root.position.copy(foe.at);
    view.root.rotation.y = foe.heading;

    // Wrogowie wynurzają się z ziemi, a po śmierci rozsypują się w iskry swojej barwy.
    const rising = foe.state === 'rise' ? THREE.MathUtils.smoothstep(foe.time, 0, 0.75) : 1;
    const fading = foe.state === 'dying' ? THREE.MathUtils.clamp(foe.time / 0.4, 0, 1) : 0;
    view.root.position.y = (rising - 1) * view.height * 1.1;
    root.scale.set(1 - fading * 0.2, 1 + fading * 0.25, 1 - fading * 0.2);
    body.decay.value = fading;
    body.lit = Math.max(0, body.lit - dt * 9);
    const soul = new THREE.Color(SOUL[foe.kind]);
    const glow = Math.max(body.lit * 0.75, Math.min(1, fading * 3) * 0.7, (1 - rising) * 0.8);
    const heat = fading > 0 ? 3 : 2.2;
    flash.value.set(soul.r * heat + body.lit * 0.7, soul.g * heat + body.lit * 0.7, soul.b * heat + body.lit * 0.7, glow);

    view.root.rotation.x = -fading * 0.5;
    const tension = foe.state === 'wind' ? foe.time / breed.windup : 0;
    const walking = foe.state === 'chase' && foe.push.lengthSq() < 1;
    const attack: Action = breed.attack === 'orb' ? 'cast' : breed.attack === 'slam' ? 'hammer' : 'slash';
    const attacking = foe.state === 'wind' || foe.state === 'strike' || (foe.state === 'rest' && foe.time < FOLLOW_THROUGH);
    const action: Action = walking ? 'walk' : attacking ? attack : foe.state === 'dying' ? 'fall' : 'idle';
    // Zamach trwa tyle, ile zapowiedź, więc broń trafia dokładnie wtedy, gdy liczy się cios.
    if (foe.state === 'wind' && foe.time <= dt) view.rush(0.08, ((STRIKE_AT - 0.08) * PERIOD[attack]) / breed.windup);
    view.animate(action, t, dt);

    bar.visible = foe.health < foe.max && foe.health > 0;
    if (bar.visible) {
      bar.quaternion.copy(camera.quaternion);
      // Bliżej niż 9 m pasek przestaje rosnąć, bo z oczu rycerza zasłoniłby pół ekranu.
      bar.scale.setScalar(Math.min(1, camera.position.distanceTo(root.position.clone().setY(bar.position.y)) / 9));
      const uniforms = bar.material.uniforms;
      uniforms.now!.value = foe.health / foe.max;
      uniforms.was!.value = Math.max(uniforms.now!.value as number, THREE.MathUtils.damp(uniforms.was!.value as number, uniforms.now!.value as number, 4, dt));
    } else {
      bar.material.uniforms.was!.value = 1;
    }
    body.halo.material.uniforms.power!.value = (foe.raider ? 0.45 : 0.85) * rising * (1 - fading);

    mark.visible = foe.mark !== null;
    if (foe.mark) {
      const { at, angle, radius, length } = foe.mark;
      mark.position.set(at.x, 0.07, at.z);
      mark.rotation.y = angle;
      mark.scale.set(radius, 1, length || radius);
      const uniforms = mark.material.uniforms;
      uniforms.strip!.value = length > 0 ? 1 : 0;
      uniforms.k!.value = foe.state === 'strike' ? 1 : tension;
      uniforms.hot!.value = foe.state === 'strike' ? 1 : 0;
    }
    if (foe.burning > 0) {
      this.ember += dt * 26;
      while (this.ember > 1) {
        this.ember--;
        this.sparks.emit({ position: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 1.5, (Math.random() - 0.5) * 0.8).add(foe.at), velocity: new THREE.Vector3(0, 1.8, 0), color: '#ff7a1c', size: 0.16, grow: 0.2, life: 0.5, sway: 0.6, power: 2.6 });
      }
    }
  }

  private launch(orb: Orb): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const mesh = createOrb(orb.from === 'dragon' ? '#ff5a14' : '#3d73ff');
    this.orbs.set(orb.id, mesh);
    this.group.add(mesh);
    return mesh;
  }
}

function createHalo(color: string, radius: number): Body['halo'] {
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    ...ADDITIVE, uniforms: { ...sceneUniforms(), color: { value: new THREE.Color(color) }, power: { value: 1 } }, vertexShader: GROUND,
    fragmentShader: /* glsl */ `
      ${SCENE_GLSL}
      uniform vec3 color; uniform float power; varying vec2 vP; varying float vViewZ;
      void main() {
        float r = length(vP);
        float a = smoothstep(1.0, 0.86, r) * smoothstep(0.7, 0.9, r) + 0.16 * smoothstep(1.0, 0.0, r);
        gl_FragColor = vec4(color * a * power * softness(vViewZ + 0.35, 0.3), 1.0);
      }`,
  }));
  halo.scale.setScalar(radius);
  halo.position.y = 0.06;
  halo.layers.set(FX_LAYER);
  return halo;
}

const GROUND = /* glsl */ `
  varying vec2 vP; varying float vViewZ;
  void main() { vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.0); vViewZ = mv.z; gl_Position = projectionMatrix * mv; }`;

/** Znak na ziemi: gdzie spadnie cios i ile zostało czasu. Wypełnia się od środka i błyska przy uderzeniu. */
function createMark(): Body['mark'] {
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    ...ADDITIVE, uniforms: { ...sceneUniforms(), k: { value: 0 }, strip: { value: 0 }, hot: { value: 0 }, time: frame.time },
    vertexShader: /* glsl */ `
      uniform float strip; varying vec2 vP; varying float vViewZ;
      void main() {
        vP = position.xz;
        // Pas szarży zaczyna się pod nogami, a nie w połowie drogi.
        vec3 p = position; p.z = mix(p.z, p.z * 0.5 + 0.5, strip);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vViewZ = mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${SCENE_GLSL}
      uniform float k, strip, hot, time; varying vec2 vP; varying float vViewZ;
      void main() {
        float ring = length(vP), along = vP.y * 0.5 + 0.5;
        float edge = mix(ring, max(abs(vP.x), abs(vP.y)), strip);
        float rim = smoothstep(1.0, 0.95, edge) * smoothstep(0.84, 0.95, edge);
        float fill = mix(step(ring, k), step(along, k), strip) * smoothstep(1.0, 0.97, edge);
        float arrows = strip * 0.5 * step(0.55, fract(along * 4.0 - abs(vP.x) * 0.55 - time * 1.6)) * smoothstep(1.0, 0.9, edge);
        vec3 c = mix(vec3(1.0, 0.16, 0.05), vec3(1.0, 0.75, 0.4), hot);
        float a = rim * 1.5 + fill * (0.2 + 0.3 * k) + arrows * 0.3 + hot * smoothstep(1.0, 0.5, edge) * 0.9;
        gl_FragColor = vec4(c * a * softness(vViewZ + 0.35, 0.3), 1.0);
      }`,
  }));
  mark.layers.set(FX_LAYER);
  mark.visible = false;
  return mark;
}

function createBar(): Body['bar'] {
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.13), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { now: { value: 1 }, was: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float now, was; varying vec2 vUv;
      void main() {
        vec2 rim = min(vUv, 1.0 - vUv) * vec2(1.3, 0.13);
        float inside = step(0.022, min(rim.x, rim.y));
        float x = (vUv.x - 0.017) / 0.966;
        vec3 c = x < now ? vec3(0.85, 0.13, 0.06) * (0.75 + 0.5 * vUv.y) : x < was ? vec3(1.0, 0.78, 0.45) : vec3(0.03);
        gl_FragColor = vec4(mix(vec3(0.008), c, inside), 0.92);
      }`,
  }));
  bar.renderOrder = 6;
  bar.layers.set(FX_LAYER);
  return bar;
}

function createOrb(color: string): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const orb = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.ShaderMaterial({
    ...ADDITIVE, uniforms: { ...sceneUniforms(), time: frame.time, noiseMap: frame.noise, color: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      varying vec2 vP; varying float vViewZ;
      void main() { vP = position.xy / 0.75; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy; vViewZ = mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      ${SCENE_GLSL}
      uniform float time; uniform vec3 color; uniform sampler2D noiseMap; varying vec2 vP; varying float vViewZ;
      void main() {
        float r = length(vP), a = atan(vP.y, vP.x);
        float n = wound(noiseMap, vec2(a / 3.14159265 + time * 0.3, r * 0.4 - time * 0.9)).r;
        float core = smoothstep(0.42, 0.1, r), aura = smoothstep(1.0, 0.15, r + n * 0.45 - 0.2);
        gl_FragColor = vec4((mix(color, vec3(1.0), 0.75) * core * 2.2 + color * aura * 2.1) * softness(vViewZ, 0.4), 1.0);
      }`,
  }));
  orb.layers.set(FX_LAYER);
  orb.frustumCulled = false;
  return orb;
}
