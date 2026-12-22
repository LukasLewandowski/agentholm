import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withGrunge } from './grunge.ts';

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
  /** Siła przyciemnienia u dołu, 0..1. */
  shade?: number;
  /** Rozrzut odcienia między ścianami. */
  jitter?: number;
  /** Mnożnik jasności dla `glow`; powyżej 1 łapie bloom. */
  power?: number;
}

// Tworzone przy pierwszym użyciu, bo grunge.ts korzysta z rng z tego pliku.
let shared: Record<'flat' | 'smooth' | 'metal', THREE.Material> | undefined;
const materials = () => (shared ??= {
  flat: withGrunge(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { scale: 0.55, stain: 0.85, bump: 0.12, cracks: 0.55, moss: 0.5 }),
  smooth: withGrunge(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide }), { scale: 1.6, stain: 0.7, bump: 0.09 }),
  metal: withGrunge(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.86 }), { scale: 1.7, stain: 0.75, bump: 0.05, wear: 0.35 }),
});
const glow = new THREE.MeshBasicMaterial({ vertexColors: true });

const SHADOW_TINT = new THREE.Color('#0d0d10');

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Kit {
  readonly random: () => number;
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  constructor(seed = 1) {
    this.random = rng(seed);
  }

  add(source: THREE.BufferGeometry, color: THREE.ColorRepresentation, options: PartOptions = {}): this {
    const { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, finish = 'flat', shade = 0.5, jitter = 0.07, power = 2.2 } = options;
    const s: Vec3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...s),
    );

    const geometry = source.index ? source.toNonIndexed() : source.clone();
    source.dispose();
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
    }
    if (finish === 'flat' || finish === 'glow') {
      geometry.deleteAttribute('normal');
      geometry.computeVertexNormals();
    }
    geometry.applyMatrix4(matrix);
    this.paint(geometry, new THREE.Color(color), finish, shade, jitter, power);

    const material = finish === 'glow' ? glow : materials()[finish];
    const bucket = this.parts.get(material);
    if (bucket) bucket.push(geometry);
    else this.parts.set(material, [geometry]);
    return this;
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [material, parts] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      mesh.castShadow = mesh.receiveShadow = material !== glow;
      parts.forEach((p) => p.dispose());
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }

  private paint(
    geometry: THREE.BufferGeometry, base: THREE.Color, finish: Finish, shade: number, jitter: number, power: number,
  ): void {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const colors = new Float32Array(position.count * 3);
    if (finish === 'glow') {
      for (let i = 0; i < position.count; i++) {
        colors.set([base.r * power, base.g * power, base.b * power], i * 3);
      }
    } else {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      const height = Math.max(max.y - min.y, 1e-4);
      const partTone = 1 + (this.random() - 0.5) * jitter * 2;
      const c = new THREE.Color();
      for (let i = 0; i < position.count; i++) {
        const t = (position.getY(i) - min.y) / height;
        // Hasz normalnej: trójkąty jednej ściany dostają ten sam odcień.
        const n = Math.sin(normal.getX(i) * 91.7 + normal.getY(i) * 47.3 + normal.getZ(i) * 73.1) * 43758.5;
        const facet = finish === 'flat' ? 1 + (n - Math.floor(n) - 0.5) * jitter * 1.6 : 1;
        c.copy(base).multiplyScalar(partTone * facet * (1 + shade * 0.12 * t));
        c.lerp(SHADOW_TINT, shade * 0.62 * (1 - t) ** 1.6);
        colors.set([c.r, c.g, c.b], i * 3);
      }
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
}

// Skróty do najczęstszych brył.
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (top: number, bottom: number, h: number, seg = 10) => new THREE.CylinderGeometry(top, bottom, h, seg);
export const cone = (r: number, h: number, seg = 10) => new THREE.ConeGeometry(r, h, seg);
export const ball = (r: number, seg = 16) => new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7));
export const rock = (r: number, detail = 0) => new THREE.DodecahedronGeometry(r, detail);
export const gem = (r: number) => new THREE.OctahedronGeometry(r);
export const ring = (r: number, tube: number, seg = 24, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 8, seg, arc);
export const pill = (r: number, length: number) => new THREE.CapsuleGeometry(r, length, 4, 12);
export const lathe = (points: [number, number][], seg = 18) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg);
export const tube = (points: Vec3[], r: number, seg = 14) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), seg, r, 7);

/** Płaski kształt z listy punktów XY, wyciągnięty na grubość `depth` i wyśrodkowany w osi Z. */
export function plate(points: [number, number][], depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

/** Zakrzywiony róg: zwęża się od podstawy do czubka. */
export function horn(points: Vec3[], r: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const seg = 10;
  const radial = 7;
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
    kit.add(cyl(o.r1 - depth * 0.6, o.r0 - depth * 0.6, o.height, 16), '#2a2530', { at: [0, o.y + o.height / 2, 0], shade: 0 });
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
        rot: [0, a, 0], shade: 0.28, jitter: 0.13,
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
      at: [x, o.y + (i + 0.5) * h, z], rot: [0, (i % 2) * (Math.PI / seg), 0], shade: 0.42, jitter: 0.2,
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
          rot: [side * (slope - 0.09), (kit.random() - 0.5) * 0.05, 0], shade: 0.2, jitter: 0.24,
        });
      }
    }
  }
  kit.add(plate([[-half * 0.94, 0], [half * 0.94, 0], [0, o.height * 0.95]], o.width * 0.93), '#4b3a30', {
    at: [x, y, z], rot: [0, Math.PI / 2, 0], shade: 0.3,
  });
  kit.add(box(o.width * 1.03, 0.18, 0.22), o.color, { at: [x, y + o.height + 0.1, z], shade: 0.2 });
}
