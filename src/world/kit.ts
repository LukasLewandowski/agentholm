import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './noise.ts';
import { SURFACES, type Surface, TILE } from './render/bake.ts';
import { glowMaterial, surfaceMaterial } from './render/surface.ts';

/**
 * Zestaw do sklejania brył. Każda część dostaje malowany gradient (ciemniej u dołu)
 * i drobne różnice odcienia ścian, a na końcu wszystko łączy się w 1 siatkę na materiał.
 */

export type Vec3 = [number, number, number];
/** flat: kamień i drewno; smooth: tkanina, skóra, kość; metal: odbija niebo; glow: świeci. */
export type Finish = 'flat' | 'smooth' | 'metal' | 'glow';

export interface PartOptions {
  at?: Vec3;
  rot?: Vec3;
  scale?: number | Vec3;
  finish?: Finish;
  /** Rodzaj powierzchni. Bez tego zgaduje go kolor i wykończenie: brązy to drewno, szarości to kamień. */
  tex?: Surface;
  /** Jak mocno część powiewa na wietrze; rośnie wraz z odległością od górnej krawędzi. */
  sway?: number;
  /** Siła przyciemnienia u dołu, 0..1. */
  shade?: number;
  /** Rozrzut odcienia między ścianami. */
  jitter?: number;
  /** Mnożnik jasności dla `glow`; powyżej 1 łapie bloom. */
  power?: number;
}

const materials: Partial<Record<'place' | 'creature', THREE.MeshStandardMaterial>> = {};
const glows: Partial<Record<'place' | 'creature', THREE.MeshBasicMaterial>> = {};

const SHADOW_TINT = new THREE.Color('#0d0d10');

/** Brązy to drewno, szarości to kamień, reszta barw to skóra i tkanina. */
function guess(color: THREE.Color, finish: Finish): Surface {
  const { h, s, l } = color.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  const warm = h > 0.03 && h < 0.16;
  if (finish === 'metal') return warm && s > 0.25 ? 'brass' : 'iron';
  if (finish === 'smooth') return h > 0.07 && h < 0.17 && s < 0.36 && l > 0.24 ? 'bone' : 'cloth';
  if (s < 0.16) return 'stone';
  return warm ? 'wood' : 'leather';
}

export class Kit {
  readonly random: () => number;
  private kind: 'place' | 'creature';
  private skins: Readonly<Record<string, Surface>>;
  private parts: Record<'solid' | 'glow', THREE.BufferGeometry[]> = { solid: [], glow: [] };

  /** `skins`: jaką fakturę ma dana barwa, na przykład futro grzywy. Resztę zgadujemy z koloru. */
  constructor(seed = 1, kind: 'place' | 'creature' = 'place', skins: Readonly<Record<string, Surface>> = {}) {
    this.random = rng(seed);
    this.kind = kind;
    this.skins = skins;
  }

  add(source: THREE.BufferGeometry, color: THREE.ColorRepresentation, options: PartOptions = {}): this {
    const { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, finish = 'flat', shade = 0.5, jitter = 0.07, power = 2.2, sway = 0 } = options;
    const s: Vec3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const base = new THREE.Color(color);
    const tex = options.tex ?? (finish === 'metal' ? undefined : this.skins[color as string]) ?? guess(base, finish);

    const geometry = source.index ? source.toNonIndexed() : source.clone();
    if ((finish === 'flat' || finish === 'glow') && !isRounded(source)) {
      geometry.deleteAttribute('normal');
      geometry.computeVertexNormals();
    }
    geometry.scale(...s);
    const grain = this.unwrap(source, geometry, s, TILE[tex]);
    source.dispose();
    for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
    const count = geometry.getAttribute('position').count;
    const lift = new Float32Array(count);
    if (sway) {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      const position = geometry.getAttribute('position');
      for (let i = 0; i < count; i++) lift[i] = sway * ((max.y - position.getY(i)) / Math.max(max.y - min.y, 1e-4)) ** 1.4;
    }
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at));
    this.paint(geometry, base, finish, shade, jitter, power, source.type === 'OctahedronGeometry');
    if (finish !== 'glow') {
      geometry.setAttribute('grain', new THREE.BufferAttribute(grain, 2));
      geometry.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(count).fill(SURFACES.indexOf(tex)), 1));
      geometry.setAttribute('sway', new THREE.BufferAttribute(lift, 1));
    }
    this.parts[finish === 'glow' ? 'glow' : 'solid'].push(geometry);
    return this;
  }

  /** Dokłada części innego zestawu, obrócone wokół osi Y i ustawione w `at`. */
  place(other: Kit, at: Vec3, turn = 0, scale = 1): this {
    const matrix = new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(scale, scale, scale)).setPosition(...at);
    for (const name of ['solid', 'glow'] as const) for (const part of other.parts[name]) this.parts[name].push(part.applyMatrix4(matrix));
    other.parts = { solid: [], glow: [] };
    return this;
  }

  /** Oddaje sklejone dotąd części osobno, żeby można je było przypiąć do kości przed połączeniem. */
  take(): { geometry: THREE.BufferGeometry; glow: boolean }[] {
    const { solid, glow } = this.parts;
    this.parts = { solid: [], glow: [] };
    return [...solid.map((geometry) => ({ geometry, glow: false })), ...glow.map((geometry) => ({ geometry, glow: true }))];
  }

  /** `material`: własna kopia, gdy bryła ma błyskać albo zmieniać barwę niezależnie od innych. */
  build(material?: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const meshes = Kit.merge(this.parts, this.kind, material);
    if (meshes.length) group.add(...meshes);
    this.parts = { solid: [], glow: [] };
    return group;
  }

  /** Jedna siatka na materiał. */
  static merge(all: Record<'solid' | 'glow', THREE.BufferGeometry[]>, kind: 'place' | 'creature', material?: THREE.Material): THREE.Mesh[] {
    return (['solid', 'glow'] as const).filter((name) => all[name].length).map((name) => {
      const solid = name === 'solid';
      const mesh = new THREE.Mesh(mergeGeometries(all[name]), solid ? material ?? (materials[kind] ??= surfaceMaterial({ for: kind })) : (glows[kind] ??= glowMaterial({ for: kind })));
      mesh.castShadow = mesh.receiveShadow = solid;
      all[name].forEach((part) => part.dispose());
      return mesh;
    });
  }

  /** Współrzędne faktury w jednostkach świata. Włókna (oś u) biegną wzdłuż najdłuższego wymiaru części. */
  private unwrap(source: THREE.BufferGeometry, geometry: THREE.BufferGeometry, [sx, sy, sz]: Vec3, tile: number): Float32Array {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const out = new Float32Array(position.count * 2);
    const [du, dv] = [this.random(), this.random()];
    const p = (source as THREE.BufferGeometry & { parameters?: Record<string, number> }).parameters ?? {};
    const wide = (sx + sz) / 2;
    // [obwód, długość] brył obrotowych; u wbudowanych UV pierwsza współrzędna idzie dookoła.
    let span: [around: number, along: number] | null = null;
    switch (source.type) {
      case 'CylinderGeometry': span = [Math.PI * (p.radiusTop! + p.radiusBottom!) * wide, p.height! * sy]; break;
      case 'ConeGeometry': span = [Math.PI * p.radius! * wide, p.height! * sy]; break;
      case 'SphereGeometry': span = [Math.PI * 2 * p.radius! * wide, Math.PI * p.radius! * sy]; break;
      case 'CapsuleGeometry': span = [Math.PI * 2 * p.radius! * wide, (p.height! + 2 * p.radius!) * sy]; break;
      case 'TorusGeometry': span = [p.radius! * p.arc! * wide, Math.PI * 2 * p.tube! * wide]; break;
      case 'TubeGeometry': span = [((p.path as unknown as THREE.Curve<THREE.Vector3>).getLength()) * wide, Math.PI * 2 * p.radius! * wide]; break;
      case 'LatheGeometry': {
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox!;
        span = [Math.PI * 0.8 * (max.x - min.x), max.y - min.y];
      }
    }
    if (span && uv) {
      // Torus i rura mają długość w pierwszej współrzędnej, a włókna mają iść wzdłuż.
      const lengthwise = source.type === 'TorusGeometry' || source.type === 'TubeGeometry';
      const cap = source.type === 'CylinderGeometry' || source.type === 'ConeGeometry';
      const around = Math.max(1, Math.round(span[lengthwise ? 1 : 0] / tile)) * (span[lengthwise ? 1 : 0] < tile * 0.6 ? span[lengthwise ? 1 : 0] / tile : 1);
      for (let i = 0; i < position.count; i++) {
        const [u, v] = [uv.getX(i), uv.getY(i)];
        if (cap && Math.abs(normal.getY(i)) > 0.995) out.set([position.getX(i) / tile + du, position.getZ(i) / tile + dv], i * 2);
        else out.set([(lengthwise ? u : v) * span[lengthwise ? 0 : 1] / tile + du, (lengthwise ? v : u) * around + dv], i * 2);
      }
      return out;
    }
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3()).toArray();
    const get = [position.getX, position.getY, position.getZ].map((f) => f.bind(position));
    const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i);
      n.crossVectors(b.fromBufferAttribute(position, i + 1).sub(a), c.fromBufferAttribute(position, i + 2).sub(a));
      const steep = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
      const flat = steep.indexOf(Math.max(...steep));
      const [k, l] = [0, 1, 2].filter((axis) => axis !== flat).sort((x, y) => size[y]! - size[x]!) as [number, number];
      for (let j = i; j < i + 3; j++) out.set([get[k]!(j) / tile + du, get[l]!(j) / tile + dv], j * 2);
    }
    return out;
  }

  private paint(
    geometry: THREE.BufferGeometry, base: THREE.Color, finish: Finish, shade: number, jitter: number, power: number, crystal: boolean,
  ): void {
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    if (finish === 'glow') {
      // Ścianki kryształu świecą nierówno. Bez tego świecąca bryła wygląda jak płaska wycinanka.
      const normal = geometry.getAttribute('normal');
      for (let i = 0; i < position.count; i++) {
        const k = crystal ? power * (0.62 + 0.3 * normal.getX(i) + 0.34 * normal.getY(i) + 0.22 * normal.getZ(i)) : power;
        colors.set([base.r * k, base.g * k, base.b * k], i * 3);
      }
    } else {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      const height = Math.max(max.y - min.y, 1e-4);
      const tone = 1 + (this.random() - 0.5) * jitter * 3;
      const c = new THREE.Color();
      for (let i = 0; i < position.count; i++) {
        const t = (position.getY(i) - min.y) / height;
        c.copy(base).multiplyScalar(tone * (1 + shade * 0.12 * t)).lerp(SHADOW_TINT, shade * 0.42 * (1 - t) ** 1.6);
        colors.set([c.r, c.g, c.b], i * 3);
      }
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
}

/** Bryły, które mają własne, gładkie normalne. Graniaste słupki (do 7 ścian) zostają graniaste. */
function isRounded(geometry: THREE.BufferGeometry): boolean {
  if (geometry.userData.rounded) return true;
  const { radialSegments = 0 } = (geometry as THREE.CylinderGeometry).parameters ?? {};
  return ['CylinderGeometry', 'ConeGeometry'].includes(geometry.type) && radialSegments > 7;
}

/** Płachta rozpięta na funkcji (u, v) → punkt. Ma dwie strony, bo budowle rysują tylko przednie ściany. */
export function sheet(nu: number, nv: number, at: (u: number, v: number) => Vec3): THREE.BufferGeometry {
  const front = new THREE.BufferGeometry();
  const index: number[] = [];
  const position: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) position.push(...at(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i;
    index.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
  }
  front.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setIndex(index).computeVertexNormals();
  const back = front.clone().setIndex(index.toReversed());
  const [p, n] = [back.getAttribute('position'), back.getAttribute('normal')];
  // Lewa strona leży odrobinę niżej, żeby obie nie migotały w cieniu.
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) - n.getX(i) * 0.02, p.getY(i) - n.getY(i) * 0.02, p.getZ(i) - n.getZ(i) * 0.02);
    n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  const both = mergeGeometries([front, back]);
  both.userData.rounded = true;
  return both;
}

// Skróty do najczęstszych brył.
export const cyl = (top: number, bottom: number, h: number, seg = 10) => new THREE.CylinderGeometry(top, bottom, h, seg);
export const cone = (r: number, h: number, seg = 10) => new THREE.ConeGeometry(r, h, seg);
export const ball = (r: number, seg = 16) => new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7));
export const gem = (r: number) => new THREE.OctahedronGeometry(r);
export const ring = (r: number, tube: number, seg = 24, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 8, seg, arc);
export const pill = (r: number, length: number) => new THREE.CapsuleGeometry(r, length, 4, 12);
export const lathe = (points: [number, number][], seg = 18) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg);
export const tube = (points: Vec3[], r: number, seg = 14) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), seg, r, 7);

/**
 * Prostopadłościan ze ściętymi krawędziami. Normalne na ścięciu przechodzą z jednej ściany w drugą,
 * więc krawędź łapie światło jak zaokrąglona. Idealnie ostre krawędzie zdradzają grafikę z pudełek.
 */
export function box(w: number, h: number, d: number): THREE.BufferGeometry {
  const bevel = Math.min(0.045, Math.min(w, h, d) * 0.2);
  if (Math.min(w, h, d) < 0.07) return new THREE.BoxGeometry(w, h, d);
  const half = [w / 2, h / 2, d / 2];
  const position: number[] = [];
  const normal: number[] = [];
  // Wierzchołek narożnika (znaki s) należący do ściany prostopadłej do osi `axis`.
  const corner = (s: number[], axis: number) => half.map((v, i) => s[i]! * (i === axis ? v : v - bevel));
  const facing = (s: number[], axis: number) => s.map((v, i) => (i === axis ? v : 0));
  const triangle = (...points: [s: number[], axis: number][]) => {
    const [a, b, c] = points.map(([s, axis]) => new THREE.Vector3(...corner(s, axis))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const outward = b.clone().sub(a).cross(c.clone().sub(a)).dot(a.clone().add(b).add(c)) > 0;
    for (const [s, axis] of outward ? points : [points[0], points[2], points[1]] as typeof points) {
      position.push(...corner(s, axis));
      normal.push(...facing(s, axis));
    }
  };
  for (let axis = 0; axis < 3; axis++) {
    const [j, k] = [(axis + 1) % 3, (axis + 2) % 3];
    const sign = (a: number, b: number, c: number) => { const s = [0, 0, 0]; s[axis] = a; s[j] = b; s[k] = c; return s; };
    for (const a of [-1, 1]) {
      const [p, q, r, t] = [sign(a, -1, -1), sign(a, 1, -1), sign(a, 1, 1), sign(a, -1, 1)];
      triangle([p, axis], [q, axis], [r, axis]);
      triangle([p, axis], [r, axis], [t, axis]);
      // Krawędź równoległa do osi k, między ścianami axis i j.
      for (const b of [-1, 1]) {
        const [near, far] = [sign(a, b, -1), sign(a, b, 1)];
        triangle([near, axis], [far, axis], [far, j]);
        triangle([near, axis], [far, j], [near, j]);
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) triangle([[x, y, z], 0], [[x, y, z], 1], [[x, y, z], 2]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.userData.rounded = true;
  return geometry;
}

let boulders = 0;

/** Głaz: kula ścięta losowymi płaszczyznami, jak kamień, który pękał, a nie jak wielościan. */
export function rock(r: number, detail = 0): THREE.BufferGeometry {
  const random = rng(++boulders * 7919);
  const cuts = Array.from({ length: 11 }, () => ({
    n: new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize(), h: 0.7 + random() * 0.3,
  }));
  const source = new THREE.IcosahedronGeometry(1, (r > 0.34 ? 3 : 1) + detail);
  for (const name of ['normal', 'uv']) source.deleteAttribute(name);
  const geometry = mergeVertices(source, 1e-4);
  const position = geometry.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).normalize();
    let reach = 1.04;
    for (const { n, h } of cuts) {
      const along = v.dot(n);
      if (along > 0.05) reach = Math.min(reach, h / along);
    }
    reach += Math.sin(v.x * 9 + v.y * 7 + boulders) * Math.sin(v.z * 8 - v.y * 5) * 0.025;
    v.multiplyScalar(r * reach);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  geometry.userData.rounded = true;
  return geometry;
}

/** Płaski kształt z listy punktów XY, wyciągnięty na grubość `depth` i wyśrodkowany w osi Z. */
export function plate(points: [number, number][], depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

/** Zakrzywiony róg: zwęża się od podstawy do czubka. */
export function horn(points: Vec3[], r: number, seg = 10, radial = 7): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geometry = new THREE.TubeGeometry(curve, seg, r, radial);
  const position = geometry.getAttribute('position');
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, center);
    const k = 1 - (i / seg) * 0.94;
    for (let j = 0; j <= radial; j++) {
      const index = i * (radial + 1) + j;
      v.fromBufferAttribute(position, index).sub(center).multiplyScalar(k).add(center);
      position.setXYZ(index, v.x, v.y, v.z);
    }
  }
  geometry.computeVertexNormals();
  geometry.userData.rounded = true;
  return geometry;
}

/** Mur z pojedynczych ciosów ułożonych po okręgu. */
export function masonry(kit: Kit, o: {
  y: number; height: number; r0: number; r1: number; stones: number; course: number;
  color: THREE.ColorRepresentation; arc?: [number, number]; depth?: number; core?: boolean;
}): void {
  const rows = Math.round(o.height / o.course);
  const [from, to] = o.arc ?? [0, Math.PI * 2];
  const depth = o.depth ?? 0.4;
  if (o.core ?? !o.arc) {
    kit.add(cyl(o.r1 - depth * 0.6, o.r0 - depth * 0.6, o.height, 16), '#2a2530', { at: [0, o.y + o.height / 2, 0], shade: 0, tex: 'stone' });
  }
  const step = (to - from) / o.stones;
  for (let row = 0; row < rows; row++) {
    const r = THREE.MathUtils.lerp(o.r0, o.r1, row / rows);
    for (let i = 0; i < o.stones; i++) {
      const a = from + (i + 0.5 + (row % 2 && !o.arc ? 0.5 : 0)) * step;
      const width = r * step * (0.93 + kit.random() * 0.05);
      const out = r - depth / 2 + kit.random() * 0.07;
      kit.add(box(width, o.course * 0.94, depth), o.color, {
        at: [Math.sin(a) * out, o.y + (row + 0.5) * o.course, Math.cos(a) * out],
        rot: [(kit.random() - 0.5) * 0.03, a + (kit.random() - 0.5) * 0.04, (kit.random() - 0.5) * 0.03], shade: 0.28, jitter: 0.13, tex: 'stone',
      });
    }
  }
}

/** Stożkowy dach z rzędów gontów, lekko rozchylony u dołu. */
export function spire(kit: Kit, o: { y: number; r: number; height: number; rows: number; color: string; seg?: number; at?: Vec3 }): void {
  const seg = o.seg ?? 14;
  const [x, , z] = o.at ?? [0, 0, 0];
  const radius = (t: number) => o.r * ((1 - t) ** 1.18 * 0.94 + 0.06 * (1 - t));
  for (let i = 0; i < o.rows; i++) {
    const t0 = i / o.rows;
    const t1 = (i + 1) / o.rows;
    const h = o.height / o.rows;
    const top = i === o.rows - 1 ? 0.01 : radius(t1);
    kit.add(cyl(top, radius(t0) * 1.07, h * 1.12, seg), o.color, {
      at: [x, o.y + (i + 0.5) * h, z], rot: [0, (i % 2) * (Math.PI / seg), 0], shade: 0.42, jitter: 0.2, tex: 'shingle',
    });
  }
}

/** Dwuspadowy dach kryty gontem. Kalenica biegnie wzdłuż osi X. */
export function gable(kit: Kit, o: { at: Vec3; width: number; depth: number; height: number; rows: number; cols: number; color: string }): void {
  const [x, y, z] = o.at;
  const half = o.depth / 2;
  const slope = Math.atan2(o.height, half);
  const length = Math.hypot(half, o.height);
  const rowLength = length / o.rows;
  for (const side of [-1, 1]) {
    for (let r = 0; r < o.rows; r++) {
      const d = (r + 0.5) / o.rows;
      for (let c = 0; c < o.cols; c++) {
        const w = o.width / o.cols;
        kit.add(box(w * 0.96, 0.1, rowLength * 1.35), o.color, {
          at: [
            x - o.width / 2 + (c + 0.5 + (r % 2) * 0.18 - 0.09) * w,
            y + o.height * (1 - d) + 0.06 + kit.random() * 0.03,
            z + side * half * d,
          ],
          rot: [side * (slope - 0.09), (kit.random() - 0.5) * 0.05, (kit.random() - 0.5) * 0.03], shade: 0.2, jitter: 0.24, tex: 'shingle',
        });
      }
    }
  }
  kit.add(plate([[-half * 0.94, 0], [half * 0.94, 0], [0, o.height * 0.95]], o.width * 0.93), '#4b3a30', {
    at: [x, y, z], rot: [0, Math.PI / 2, 0], shade: 0.3, tex: 'wood',
  });
  kit.add(box(o.width * 1.03, 0.18, 0.22), o.color, { at: [x, y + o.height + 0.1, z], shade: 0.2, tex: 'wood' });
}
