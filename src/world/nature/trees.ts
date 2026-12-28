import * as THREE from 'three';
import { Kit, type Vec3, cyl, horn } from '../kit.ts';
import { FLAT_RADIUS, LAKE, polar } from '../layout.ts';
import { fbm, makeNoise, rng } from '../noise.ts';
import { frame } from '../render/frame.ts';
import { GHOST_PARS, GHOST_VERTEX, LAMP_PARS, LAMP_VERTEX, ghostUniforms, lampUniforms } from '../render/surface.ts';
import { heightAt } from './terrain.ts';

export interface Spot {
  p: THREE.Vector3;
  s: number;
  r: number;
  tint?: THREE.Color;
}

const noise = makeNoise(7);
/** Dalej drzewa mają mniej gałęzi i nie rzucają cieni. */
const NEAR = 36;

/** Rysuje kartę liści: jasność w kolorze, kształt w przezroczystości. */
function leafTexture(width: number, height: number, paint: (g: CanvasRenderingContext2D, random: () => number) => void): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.lineCap = 'round';
  paint(g, rng(8));
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

/** Gałąź świerku: nasada na dole, czubek u góry, igły po obu stronach pędów. */
const needles = () => leafTexture(256, 512, (g, random) => {
  const twig = (x: number, y: number, angle: number, length: number, width: number) => {
    const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
    g.strokeStyle = 'rgb(96,84,70)';
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dx * length, y + dy * length);
    g.stroke();
    for (let d = 0; d < length + 8; d += 2.1) {
      const k = Math.min(d / length, 1);
      for (const s of [-1, 1]) {
        const a = angle + s * (0.95 - k * 0.55 + (random() - 0.5) * 0.3);
        const n = (17 + random() * 9) * (1 - k * 0.42);
        const tone = Math.round(95 + random() * 105 + k * 40);
        g.strokeStyle = `rgb(${tone},${tone},${tone})`;
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(x + dx * d, y + dy * d);
        g.lineTo(x + dx * d + Math.sin(a) * n, y + dy * d - Math.cos(a) * n);
        g.stroke();
      }
    }
  };
  for (let i = 0; i < 11; i++) {
    const y = 470 - i * 38;
    for (const s of [-1, 1]) twig(128, y, s * (0.78 - i * 0.03), 104 * (1 - i / 14) ** 0.8, 3);
  }
  twig(128, 510, 0, 470, 6);
});

/** Kiść liści: drobne, ostro zakończone, w różnych odcieniach. */
const leaves = () => leafTexture(256, 256, (g, random) => {
  for (let i = 0; i < 150; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 98;
    const [x, y, turn, size] = [128 + Math.cos(a) * r, 128 + Math.sin(a) * r, random() * Math.PI * 2, 12 + random() * 9];
    const tone = Math.round(120 + random() * 135);
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.fillStyle = `rgb(${tone},${tone},${tone})`;
    g.beginPath();
    g.moveTo(0, -size);
    g.quadraticCurveTo(size * 0.72, -size * 0.1, 0, size);
    g.quadraticCurveTo(-size * 0.72, -size * 0.1, 0, -size);
    g.fill();
    g.strokeStyle = `rgba(60,50,40,0.5)`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -size * 0.8);
    g.lineTo(0, size);
    g.stroke();
    g.restore();
  }
});

/** Liście i igły: karty z wyciętym kształtem, kołysane wiatrem i prześwietlone pod słońce. */
function foliageMaterial(map: THREE.Texture, size: number): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42 });
  material.shadowSide = THREE.DoubleSide;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms(), ghostUniforms(), { time: frame.time, wind: frame.wind, wet: frame.wet, sunDirection: frame.sunDirection });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float time; uniform vec3 wind; uniform vec4 hero; varying vec3 vWorld, vLamps; flat varying vec4 heroView;\n${LAMP_PARS}\n${LAMP_VERTEX}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${GHOST_VERTEX}`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 stem = instanceMatrix[3].xyz;
        #else
          vec3 stem = vec3(0.0);
        #endif
        float bow = position.y * position.y * 0.0016 * wind.y;
        float rustle = sin(time * 2.6 + position.x * 2.1 + position.y * 1.3 + stem.x) * 0.024 * length(position.xz) * wind.y;
        transformed += vec3(wind.x, 0.0, wind.z) * bow * (0.6 + 0.4 * sin(time * 0.9 + stem.x * 0.4 + stem.z * 0.3)) + vec3(0.0, rustle, rustle * 0.5);
        vWorld = stem + transformed;
        vLamps = lampsAt(vWorld);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float wet; uniform vec3 sunDirection; varying vec3 vWorld, vLamps;\n${GHOST_PARS}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 leaf = texture2D(map, vMapUv);
        // Mniejsze mipmapy rozmywają krycie, przez co dalekie drzewa łysieją. To je dosypuje.
        vec2 step2 = vec2(dot(dFdx(vMapUv), dFdx(vMapUv)), dot(dFdy(vMapUv), dFdy(vMapUv)));
        leaf.a *= 1.0 + max(0.0, 0.5 * log2(max(step2.x, step2.y) * ${(size * size).toFixed(1)})) * 0.3;
        diffuseColor *= vec4(leaf.rgb * (1.7 - 0.5 * wet), leaf.a);
        if (max(hole(vViewPosition), tooClose(vViewPosition, veil.x)) > dither()) discard;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        float through = pow(max(dot(normalize(vWorld - cameraPosition), sunDirection), 0.0), 3.0);
        reflectedLight.directDiffuse *= 1.15 + through * 2.4;
        reflectedLight.directDiffuse += vLamps * diffuseColor.rgb * RECIPROCAL_PI;`);
  };
  material.customProgramCacheKey = () => `foliage-${size}`;
  return material;
}

class Cards {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private color: number[] = [];
  private index: number[] = [];

  /** Siatka wierzchołków w wierszach: `rows` rzędów po `cols` punktów. */
  strip(rows: number, cols: number, vertex: (row: number, col: number) => { p: THREE.Vector3; n: THREE.Vector3; u: number; v: number; c: THREE.Color }): void {
    const base = this.position.length / 3;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const { p, n, u, v, c } = vertex(i, j);
        this.position.push(p.x, p.y, p.z);
        this.normal.push(n.x, n.y, n.z);
        this.uv.push(u, v);
        this.color.push(c.r, c.g, c.b);
        if (i === rows - 1 || j === cols - 1) continue;
        const a = base + i * cols + j;
        this.index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
      }
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', this.position, 3], ['normal', this.normal, 3], ['uv', this.uv, 2], ['color', this.color, 3]] as const) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    }
    geometry.setIndex(this.index);
    return geometry;
  }
}

/** Świerk z opadających gałęzi. Każda to karta złamana w daszek, więc z żadnej strony nie jest płaska. */
function spruce(seed: number, detailed: boolean): THREE.BufferGeometry {
  const random = rng(seed);
  const cards = new Cards();
  const tiers = detailed ? 17 : 11;
  const [dark, light] = [new THREE.Color('#1a2c21'), new THREE.Color('#5b7a52')];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const reach = 2.35 * (1 - t) ** 0.86 + 0.22;
    const count = Math.max(3, Math.round((detailed ? 7.4 : 5) * (1 - t * 0.5)));
    for (let j = 0; j < count; j++) {
      const a = (j / count) * Math.PI * 2 + i * 1.7 + random() * 0.5;
      const length = reach * (0.8 + random() * 0.38);
      const width = length * (detailed ? 0.34 : 0.48) + 0.12;
      const droop = 0.16 + (1 - t) * 0.34 + random() * 0.16;
      const y = 0.95 + t * 8.1 + (random() - 0.5) * 0.3;
      const fold = 0.5 + random() * 0.25;
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      cards.strip(detailed ? 3 : 2, 3, (row, col) => {
        const v = row / (detailed ? 2 : 1);
        const s = col - 1;
        const out = v * length;
        const p = new THREE.Vector3(
          dx * out - dz * s * width, y + 0.22 * v * length * 0.4 - droop * out * (0.35 + v * 0.9) - Math.abs(s) * width * fold, dz * out + dx * s * width,
        );
        const n = new THREE.Vector3(dx * (0.45 + v * 0.5) - dz * s * 0.5, 0.75, dz * (0.45 + v * 0.5) + dx * s * 0.5).normalize();
        return { p, n, u: 0.5 + s * 0.5, v: v * 0.98 + 0.01, c: dark.clone().lerp(light, Math.min(1, v * 0.72 + t * 0.2)).multiplyScalar(0.42 + 0.7 * v) };
      });
    }
  }
  // Strzała na czubku: trzy karty na krzyż.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    cards.strip(2, 2, (row, col) => ({
      p: new THREE.Vector3(Math.cos(a) * (col - 0.5) * 0.5, 8.7 + row * 1.5, Math.sin(a) * (col - 0.5) * 0.5), n: new THREE.Vector3(0, 1, 0), u: col, v: row, c: light.clone().multiplyScalar(0.8),
    }));
  }
  return cards.build();
}

/** Martwe drzewo: skręcony pień i nagie konary. Zwraca końce gałęzi, na których można powiesić liście. */
export function deadTree(kit: Kit, options: { height: number; color: string; at?: Vec3; spread?: number }): THREE.Vector3[] {
  const [ox, oy, oz] = options.at ?? [0, 0, 0];
  const { height: h, spread = 0.75 } = options;
  const tips: THREE.Vector3[] = [];
  const branch = (from: THREE.Vector3, direction: THREE.Vector3, length: number, r: number, depth: number) => {
    const points: Vec3[] = [];
    const p = from.clone();
    const d = direction.clone();
    for (let i = 0; i < 4; i++) {
      points.push(p.toArray());
      p.addScaledVector(d, length / 3);
      d.add(new THREE.Vector3((kit.random() - 0.5) * spread, (kit.random() - 0.25) * 0.5, (kit.random() - 0.5) * spread)).normalize();
    }
    if (depth) tips.push(new THREE.Vector3(...points[3]!), new THREE.Vector3(...points[2]!));
    // Cienkie gałęzie mają mniej ścianek: drzew jest ponad sto.
    kit.add(depth ? horn(points, r, 6 - depth, 6 - depth) : horn(points, r, 8), options.color, { shade: depth === 0 ? 0.5 : 0.15, jitter: 0.1, tex: 'bark' });
    if (depth === 2) return;
    const forks = depth === 0 ? 6 : 3;
    for (let i = 0; i < forks; i++) {
      const at = depth === 0 ? 1 + (i / forks) * 1.9 : 1 + kit.random() * 1.8;
      const k = Math.floor(at);
      const start = new THREE.Vector3(...points[k]!).lerp(new THREE.Vector3(...points[Math.min(k + 1, 3)]!), at - k);
      const a = i * 2.4 + kit.random();
      const out = new THREE.Vector3(Math.cos(a), 0.45 + kit.random() * 0.5, Math.sin(a)).normalize();
      branch(start, out, length * (0.42 + kit.random() * 0.18), r * (0.62 - at * 0.12), depth + 1);
    }
  };
  branch(new THREE.Vector3(ox, oy, oz), new THREE.Vector3((kit.random() - 0.5) * 0.3, 1, (kit.random() - 0.5) * 0.3).normalize(), h, h * 0.055, 0);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    kit.add(horn([[0, h * 0.05, 0], [Math.cos(a) * h * 0.07, 0.05, Math.sin(a) * h * 0.07], [Math.cos(a) * h * 0.15, -0.12, Math.sin(a) * h * 0.15]], h * 0.035, 4, 5), options.color, { at: [ox, oy, oz], shade: 0.4, tex: 'bark' });
  }
  return tips;
}

/** Jesienna korona: kiście liści wokół końców gałęzi, oświetlone jak jedna bryła. */
function crown(tips: THREE.Vector3[], seed: number, size: number): THREE.BufferGeometry {
  const random = rng(seed);
  const cards = new Cards();
  const center = tips.reduce((sum, tip) => sum.add(tip), new THREE.Vector3()).divideScalar(tips.length);
  const far = Math.max(...tips.map((tip) => tip.distanceTo(center)));
  const tones = ['#c4541a', '#a8331a', '#d98a24', '#8f2a1c', '#c96f1e'].map((tone) => new THREE.Color(tone));
  for (const tip of tips) {
    for (let k = 0; k < 4; k++) {
      const at = tip.clone().add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(size * 1.5));
      const out = at.clone().sub(center);
      const n = out.clone().normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize();
      const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(random() * 6.28, random() * 6.28, random() * 6.28));
      const [right, up] = [new THREE.Vector3(1, 0, 0).applyQuaternion(spin), new THREE.Vector3(0, 1, 0).applyQuaternion(spin)];
      const half = size * (0.75 + random() * 0.5);
      const tone = tones[Math.floor(random() * tones.length)]!.clone().multiplyScalar(0.35 + 0.65 * Math.min(1, out.length() / far));
      cards.strip(2, 2, (row, col) => ({ p: at.clone().addScaledVector(right, (col * 2 - 1) * half).addScaledVector(up, (row * 2 - 1) * half), n, u: col, v: row, c: tone }));
    }
  }
  return cards.build();
}

export function instanced(source: THREE.Mesh<THREE.BufferGeometry, THREE.Material>, spots: readonly Spot[], shadow = true): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(source.geometry, source.material, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach(({ p, s, r, tint }, i) => {
    dummy.position.copy(p);
    dummy.rotation.y = r;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (tint) mesh.setColorAt(i, tint);
  });
  mesh.receiveShadow = true;
  mesh.castShadow = shadow;
  mesh.computeBoundingSphere();
  // Wycinane liście rysują się po bryłach, które mogą je zasłonić.
  if (source.material instanceof THREE.MeshLambertMaterial) mesh.renderOrder = 2;
  return mesh;
}

export function instances(prototype: THREE.Object3D, spots: readonly Spot[], shadow = true): THREE.Group {
  const group = new THREE.Group();
  if (spots.length) for (const source of prototype.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) group.add(instanced(source, spots, shadow));
  return group;
}

/** Drzewa-pomniki w samym obozie: czerwony dąb przy cmentarzu i drugi za kuźnią. */
export const OAKS = [{ at: polar(18.6, -0.92), height: 6.4, seed: 41 }, { at: polar(19.4, -2.28), height: 5.2, seed: 47 }] as const;

export function createTrees(): THREE.Group {
  const random = rng(33);
  const spruces: Spot[] = [];
  const dead: Spot[][] = [[], []];
  const red: Spot[] = [];
  for (let tries = 0; tries < 9000 && spruces.length < 640; tries++) {
    const a = random() * Math.PI * 2;
    const r = FLAT_RADIUS + 1.5 + random() ** 1.45 * 52;
    const p = polar(r, a);
    if (p.distanceTo(LAKE.center) < LAKE.radius * 1.45) continue;
    // Od strony kamery rzadziej i niżej, żeby las nie zasłaniał obozu.
    const inFront = Math.sin(a) > 0.3;
    if (inFront && (r < 33 || random() < 0.45)) continue;
    const density = fbm(noise, p.x * 0.09 + 3, p.z * 0.09);
    p.y = heightAt(p.x, p.z) - 0.1;
    const spot = { p, s: (0.7 + random() * 0.72) * (inFront ? 0.65 : 1), r: random() * 6.28, tint: new THREE.Color().setScalar(0.62 + random() * 0.6) };
    if (density > 0.42) spruces.push(spot);
    else if (random() < 0.3) dead[random() < 0.5 ? 0 : 1]!.push(spot);
    else if (random() < 0.22 && r < 58) red.push({ ...spot, s: spot.s * 0.95 });
  }
  const group = new THREE.Group();
  const [needle, leaf] = [foliageMaterial(needles(), 384), foliageMaterial(leaves(), 256)];
  const trunk = new Kit(2).add(cyl(0.04, 0.3, 9.2, 9), '#3b2e25', { at: [0, 4.6, 0], shade: 0.3, tex: 'bark' }).build();
  const near = (spot: Spot) => Math.hypot(spot.p.x, spot.p.z) < NEAR;
  [spruces.filter(near), spruces.filter((spot) => !near(spot))].forEach((spots, far) => {
    // Dwa kształty na zmianę, żeby las nie wyglądał na skopiowany.
    for (const half of [0, 1]) group.add(instanced(new THREE.Mesh(spruce(70 + half, !far), needle), spots.filter((_, i) => i % 2 === half), !far));
    group.add(instances(trunk, spots, !far));
  });
  dead.forEach((spots, i) => {
    const kit = new Kit(300 + i);
    deadTree(kit, { height: 4.4 + i * 1.3, color: '#4d4238' });
    group.add(instances(kit.build(), spots));
  });
  const small = new Kit(311);
  const canopy = crown(deadTree(small, { height: 3.9, color: '#4a3a2e' }), 5, 0.62);
  group.add(instances(small.build(), red), instanced(new THREE.Mesh(canopy, leaf), red.map((spot) => ({ ...spot, tint: new THREE.Color().setHSL(0.02 + random() * 0.07, 0.35, 0.62 + random() * 0.22) }))));
  for (const { at, height, seed } of OAKS) {
    const kit = new Kit(seed);
    const tips = deadTree(kit, { height, color: '#443429', spread: 0.95 });
    const oak = kit.build();
    const mesh = new THREE.Mesh(crown(tips, seed, 0.74), leaf);
    mesh.castShadow = mesh.receiveShadow = true;
    // Pojedyncze drzewo też przechodzi przez instancje, bo tak liczy się wiatr i położenie w świecie.
    const spot = [{ p: at.clone(), s: 1, r: 0, tint: new THREE.Color(1, 1, 1) }];
    group.add(instances(oak, spot), instanced(mesh, spot));
  }
  return group;
}
