import * as THREE from 'three';
import { withGrunge } from './grunge.ts';
import { Kit, type Vec3, ball, box, cone, cyl, horn, plate, rng, rock } from './kit.ts';
import { FLAT_RADIUS, LAKE, PLACE_ANGLE, PLACE_RADIUS, ROAD_RADIUS, angleDelta, polar } from './layout.ts';
import { fbm, makeNoise } from './noise.ts';

const WORLD = 190;
const PAINTED = 64;
const MEADOW = '#3b3d2a';
const noise = makeNoise(7);

/** Wysokość terenu. Wioska jest płaska, dalej wyrastają wzgórza, a jezioro to dołek. */
export function heightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const rise = THREE.MathUtils.smoothstep(r, FLAT_RADIUS, 75);
  const front = THREE.MathUtils.smoothstep(z, 0, 45);
  const hills = rise * (fbm(noise, x * 0.045 + 9, z * 0.045 + 4) * 17 - 1.5) * (1 - front * 0.8);
  const lake = Math.hypot(x - LAKE.center.x, z - LAKE.center.z);
  const dip = 1 - THREE.MathUtils.smoothstep(lake, LAKE.radius * 0.45, LAKE.radius * 1.15);
  return Math.max(hills, 0) * (1 - dip) - dip * 1.5;
}

const SPOKES = Object.values(PLACE_ANGLE);

/** Czy punkt leży na drodze lub przy budynku (tam nic nie rośnie). */
function isTrodden(x: number, z: number): boolean {
  const r = Math.hypot(x, z);
  if (r < ROAD_RADIUS + 1.6) return true;
  const a = Math.atan2(z, x);
  return SPOKES.some((spoke) => {
    const across = Math.abs(Math.sin(angleDelta(spoke, a))) * r;
    if (r < PLACE_RADIUS && Math.abs(angleDelta(spoke, a)) < 1 && across < 1.7) return true;
    return polar(PLACE_RADIUS, spoke).distanceTo(new THREE.Vector3(x, 0, z)) < 5.6;
  });
}

export function createGround(): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  group.add(createTerrain(), createMountains(), createForest(), createUndergrowth());
  const lake = createLake();
  group.add(lake.mesh);
  return { group, update: lake.update };
}

function createTerrain(): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(WORLD, WORLD, 150, 150).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const colors = new Float32Array(position.count * 3);
  const c = new THREE.Color();
  const far = new THREE.Color('#4a4534');
  const deep = new THREE.Color('#2c3328');
  const mud = new THREE.Color('#2a241c');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = heightAt(x, z);
    position.setY(i, y);
    uv.setXY(i, x / PAINTED + 0.5, 0.5 - z / PAINTED);
    const out = THREE.MathUtils.smoothstep(Math.hypot(x, z), PAINTED * 0.36, PAINTED * 0.6);
    c.set('#ffffff');
    if (out > 0) {
      // Poza namalowaną częścią tekstura jest jednolita, więc odcień daje wierzchołek.
      const tone = deep.clone().lerp(far, fbm(noise, x * 0.06, z * 0.06)).multiplyScalar(5.5);
      c.lerp(tone, out * 0.8);
    }
    if (y < -0.1) c.lerp(mud.clone().multiplyScalar(2), Math.min(-y, 1));
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, withGrunge(new THREE.MeshStandardMaterial({
    map: paintGround(), vertexColors: true, roughness: 0.94,
  }), { scale: 0.27, stain: 0.6, bump: 0.1, wear: 0.25 }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Maluje ziemię pociągnięciami pędzla: zdeptana trawa, błoto, stary bruk, place przy budynkach. */
function paintGround(): THREE.Texture {
  const size = 2048;
  const scale = size / PAINTED;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const random = rng(21);
  const px = (v: number) => (v + PAINTED / 2) * scale;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;

  g.fillStyle = MEADOW;
  g.fillRect(0, 0, size, size);

  const inside = (reach = 0.47) => {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * PAINTED * reach;
    return [Math.cos(a) * r, Math.sin(a) * r, 1 - THREE.MathUtils.smoothstep(r, PAINTED * 0.34, PAINTED * reach)] as const;
  };

  // Duże plamy światła i cienia.
  for (let i = 0; i < 900; i++) {
    const [x, z, fade] = inside();
    const n = fbm(noise, x * 0.12 + 40, z * 0.12);
    const r = (0.8 + random() * 2) * scale;
    const blot = g.createRadialGradient(px(x), px(z), 0, px(x), px(z), r);
    const color = n > 0.53 ? '92,80,56' : n < 0.44 ? '26,32,22' : '58,60,38';
    blot.addColorStop(0, `rgba(${color},${0.42 * fade})`);
    blot.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = blot;
    g.fillRect(px(x) - r, px(z) - r, r * 2, r * 2);
  }
  // Źdźbła.
  g.lineCap = 'round';
  for (let i = 0; i < 26000; i++) {
    const [x, z, fade] = inside();
    const angle = -Math.PI / 2 + (fbm(noise, x * 0.2, z * 0.2) - 0.5) * 3 + (random() - 0.5) * 0.5;
    const length = (0.16 + random() * 0.32) * scale;
    g.globalAlpha = (0.16 + random() * 0.34) * fade;
    g.strokeStyle = pick(['#23281a', '#33381f', '#4a4a2c', '#5e5638', '#6f6242', '#2b2a1e']);
    g.lineWidth = 1 + random() * 2.4;
    g.beginPath();
    g.moveTo(px(x), px(z));
    g.lineTo(px(x) + Math.cos(angle) * length, px(z) + Math.sin(angle) * length);
    g.stroke();
  }
  g.globalAlpha = 1;

  const road = (width: number, style: string, alpha: number) => {
    g.globalAlpha = alpha;
    g.strokeStyle = g.fillStyle = style;
    g.lineWidth = width * scale;
    g.beginPath();
    g.arc(px(0), px(0), ROAD_RADIUS * scale, 0, Math.PI * 2);
    g.stroke();
    for (const a of SPOKES) {
      g.beginPath();
      const from = polar(ROAD_RADIUS, a);
      const to = polar(PLACE_RADIUS - 1, a);
      g.moveTo(px(from.x), px(from.z));
      g.lineTo(px(to.x), px(to.z));
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  const disc = (p: THREE.Vector3, radius: number, color: string, alpha: number) => {
    const blot = g.createRadialGradient(px(p.x), px(p.z), radius * 0.35 * scale, px(p.x), px(p.z), radius * scale);
    blot.addColorStop(0, `rgba(${color},${alpha})`);
    blot.addColorStop(0.75, `rgba(${color},${alpha * 0.85})`);
    blot.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = blot;
    g.fillRect(px(p.x - radius), px(p.z - radius), radius * 2 * scale, radius * 2 * scale);
  };

  // Ubita ziemia pod wszystkim.
  g.filter = 'blur(9px)';
  road(3.3, '#17130e', 0.8);
  g.filter = 'blur(4px)';
  road(2.4, '#40362a', 0.95);
  g.filter = 'none';
  disc(new THREE.Vector3(), 5.8, '52,43,33', 0.95);
  disc(new THREE.Vector3(), 2.4, '14,11,10', 0.95);
  const place = (id: keyof typeof PLACE_ANGLE) => polar(PLACE_RADIUS, PLACE_ANGLE[id]);
  disc(place('tavern'), 6.8, '50,41,32', 0.95);
  disc(place('library'), 6.8, '48,49,54', 0.95);
  disc(place('forge'), 7, '30,25,23', 0.97);
  disc(place('arena'), 6.2, '98,80,58', 1);
  disc(place('portal'), 6.4, '36,40,40', 0.95);

  // Bruk: ciemna fuga, kamień, jaśniejszy grzbiet.
  const cobble = (x: number, z: number, r: number, tones: readonly string[]) => {
    const w = r * (0.8 + random() * 0.5) * scale;
    const h = r * (0.7 + random() * 0.4) * scale;
    const spin = random() * Math.PI;
    const oval = (dx: number, dz: number, k: number, style: string, alpha: number) => {
      g.globalAlpha = alpha;
      g.fillStyle = style;
      g.beginPath();
      g.ellipse(px(x) + dx, px(z) + dz, w * k, h * k, spin, 0, Math.PI * 2);
      g.fill();
    };
    oval(1, 1.5, 1.14, '#0c0a08', 0.75);
    oval(0, 0, 1, pick(tones), 0.95);
    oval(-w * 0.14, -h * 0.16, 0.6, '#cfc6b4', 0.07);
    g.globalAlpha = 1;
  };
  const warm = ['#6a6256', '#5a5349', '#756c5f', '#4c463f', '#625c55'] as const;
  const cool = ['#565a61', '#666a70', '#474b52', '#5d5c60'] as const;
  for (let i = 0; i < 1500; i++) {
    const a = random() * Math.PI * 2;
    const r = ROAD_RADIUS + (random() - 0.5) * 2.1;
    cobble(Math.cos(a) * r, Math.sin(a) * r, 0.1 + random() * 0.07, warm);
  }
  for (const a of SPOKES) {
    for (let i = 0; i < 330; i++) {
      const p = polar(ROAD_RADIUS + 0.6 + random() * (PLACE_RADIUS - ROAD_RADIUS - 5.4), a);
      const off = (random() - 0.5) * 2;
      cobble(p.x - Math.sin(a) * off, p.z + Math.cos(a) * off, 0.1 + random() * 0.07, warm);
    }
  }
  for (const id of ['library', 'portal'] as const) {
    const p = place(id);
    for (let i = 0; i < 1000; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * 4.9;
      cobble(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.12 + random() * 0.08, cool);
    }
  }
  // Grabione ślady na piasku areny.
  const sand = place('arena');
  for (let i = 0; i < 700; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 4.3;
    g.globalAlpha = 0.22;
    g.strokeStyle = pick(['#3c2e20', '#8d7554', '#5a4632']);
    g.lineWidth = 1 + random() * 2;
    g.beginPath();
    g.arc(px(sand.x), px(sand.z), r * scale, a, a + 0.12 + random() * 0.2);
    g.stroke();
  }
  // Zaschnięta krew na arenie i kałuże na drodze.
  const splat = (x: number, z: number, radius: number, color: string, alpha: number) => {
    for (let i = 0; i < 16; i++) {
      const a = random() * Math.PI * 2;
      const r = random() ** 1.6 * radius;
      g.globalAlpha = alpha * (0.4 + random() * 0.6);
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(px(x + Math.cos(a) * r), px(z + Math.sin(a) * r), (0.05 + random() * 0.24) * scale, (0.04 + random() * 0.14) * scale, a, 0, Math.PI * 2);
      g.fill();
    }
  };
  for (let i = 0; i < 9; i++) splat(sand.x + (random() - 0.5) * 6, sand.z + (random() - 0.5) * 6, 0.9, '#2c0d09', 0.6);
  for (let i = 0; i < 70; i++) {
    const [x, z] = inside(0.4);
    if (!isTrodden(x, z)) splat(x, z, 1.3, random() < 0.5 ? '#1a1712' : '#5b4a30', 0.4);
  }
  g.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createLake(): { mesh: THREE.Mesh; update: (t: number) => void } {
  const geometry = new THREE.CircleGeometry(LAKE.radius * 1.25, 40).rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() { vPos = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float time; varying vec2 vPos;
      void main() {
        float w = sin(vPos.x * 2.1 + time * 0.8 + sin(vPos.y * 1.7 + time * 0.5) * 1.4)
                * sin(vPos.y * 2.6 - time * 0.6 + sin(vPos.x * 1.3) * 1.2);
        vec3 c = mix(vec3(0.004, 0.007, 0.009), vec3(0.035, 0.041, 0.045), 0.4 + 0.25 * w);
        gl_FragColor = vec4(c, 0.93);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(LAKE.center).setY(-0.42);
  return { mesh, update: (t) => { material.uniforms.time!.value = t; } };
}

/** Poszarpana grań za lasem: siatka biegunowa z szumem grzbietowym, śnieg tylko w żlebach przy szczytach. */
function createMountains(): THREE.Group {
  const kit = new Kit(5);
  const [around, deep] = [230, 13];
  const ridge = (x: number, z: number) => {
    let sum = 0;
    let weight = 1;
    for (let o = 0, f = 0.034, gain = 0.56; o < 4; o++, f *= 2.15, gain *= 0.48) {
      const n = 1 - Math.abs(noise(x * f + 31.7 * o, z * f - 17.3 * o) * 2 - 1);
      sum += n * n * gain * weight;
      weight = Math.min(n * 1.5, 1);
    }
    return sum;
  };
  const point = (i: number, j: number): THREE.Vector3 => {
    const a = Math.PI * 0.86 + (i / around) * Math.PI * 1.28;
    const r = 66 + (j / deep) * 52 + noise(i * 0.6, j * 3.1) * 3;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const rise = Math.sin(Math.min(j / (deep * 0.72), 1) * Math.PI * 0.5);
    return new THREE.Vector3(x, -3 + rise * (5 + ridge(x, z) * 36), z);
  };
  const rock: number[] = [];
  const snow: number[] = [];
  const face = (...corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3]) => {
    const y = (corners[0].y + corners[1].y + corners[2].y) / 3;
    const steep = new THREE.Triangle(...corners).getNormal(new THREE.Vector3()).y;
    const list = y > 18 && Math.abs(steep) > 0.5 ? snow : rock;
    for (const v of corners) list.push(v.x, v.y, v.z);
  };
  for (let i = 0; i < around; i++) {
    for (let j = 0; j < deep; j++) {
      const [p, q, r, s] = [point(i, j), point(i + 1, j), point(i, j + 1), point(i + 1, j + 1)];
      face(p, r, q);
      face(q, r, s);
    }
  }
  for (const [list, color] of [[rock, '#26272c'], [snow, '#4d5159']] as const) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    geometry.computeVertexNormals();
    kit.add(geometry, color, { shade: 0.5, jitter: 0.14 });
  }
  const group = kit.build();
  group.traverse((o) => { o.castShadow = false; });
  return group;
}

function instances(prototype: THREE.Group, spots: { p: THREE.Vector3; s: number; r: number; tint?: THREE.Color }[]): THREE.Group {
  const group = new THREE.Group();
  for (const source of prototype.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
    group.add(instanced(source, spots));
  }
  return group;
}

function instanced(source: THREE.Mesh<THREE.BufferGeometry, THREE.Material>, spots: Parameters<typeof instances>[1]): THREE.InstancedMesh {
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
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Wysoki, strzelisty świerk z opadających gałęzi. */
function spruce(): THREE.Group {
  const kit = new Kit(2);
  kit.add(cyl(0.03, 0.24, 8.4, 6), '#231c17', { at: [0, 4.2, 0], shade: 0.3 });
  const tiers = 13;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const reach = 1.8 * (1 - t) ** 0.8 + 0.1;
    const count = Math.round(8 - t * 3);
    for (let j = 0; j < count; j++) {
      const a = (j / count) * Math.PI * 2 + i * 0.9 + kit.random() * 0.4;
      const length = reach * (0.75 + kit.random() * 0.45);
      const droop = 0.3 + (1 - t) * 0.42 + kit.random() * 0.15;
      // Gałąź to spłaszczony stożek celujący na zewnątrz i w dół.
      const bough = cone(0.3 + (1 - t) * 0.16, length, 4).rotateY(Math.PI / 4).scale(1, 1, 0.3).translate(0, length / 2, 0).rotateX(Math.PI / 2 + droop).rotateY(a);
      kit.add(bough, kit.random() < 0.3 ? '#29352a' : '#1c2720', { at: [0, 1.5 + t * 6.7, 0], shade: 0.55, jitter: 0.12 });
    }
  }
  // Strzała: najwyższe gałęzie przechodzą w ostry czubek.
  kit.add(cone(0.2, 1.5, 5), '#1c2720', { at: [0, 8.5, 0], shade: 0.4 });
  return kit.build();
}

/** Martwe drzewo: skręcony pień i nagie konary jak szpony. */
export function deadTree(kit: Kit, options: { height: number; color: string; at?: Vec3 }): void {
  const [ox, oy, oz] = options.at ?? [0, 0, 0];
  const h = options.height;
  const branch = (from: THREE.Vector3, direction: THREE.Vector3, length: number, r: number, depth: number) => {
    const points: Vec3[] = [];
    const p = from.clone();
    const d = direction.clone();
    for (let i = 0; i < 4; i++) {
      points.push(p.toArray());
      p.addScaledVector(d, length / 3);
      d.add(new THREE.Vector3((kit.random() - 0.5) * 0.75, (kit.random() - 0.25) * 0.5, (kit.random() - 0.5) * 0.75)).normalize();
    }
    kit.add(horn(points, r), options.color, { shade: depth === 0 ? 0.5 : 0.15, jitter: 0.1 });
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
    kit.add(horn([[0, h * 0.05, 0], [Math.cos(a) * h * 0.07, 0.05, Math.sin(a) * h * 0.07], [Math.cos(a) * h * 0.15, -0.12, Math.sin(a) * h * 0.15]], h * 0.035), options.color, { at: [ox, oy, oz], shade: 0.4 });
  }
}

type Spot = Parameters<typeof instances>[1][number];

function createForest(): THREE.Group {
  const random = rng(33);
  const spruces: Spot[] = [];
  const dead: Spot[][] = [[], []];
  for (let tries = 0; tries < 6000 && spruces.length < 430; tries++) {
    const a = random() * Math.PI * 2;
    const r = FLAT_RADIUS + 1 + random() ** 1.5 * 48;
    const p = polar(r, a);
    if (p.distanceTo(LAKE.center) < LAKE.radius * 1.45) continue;
    // Od strony kamery rzadziej i niżej, żeby las nie zasłaniał wioski.
    const inFront = Math.sin(a) > 0.3;
    if (inFront && (r < 31 || random() < 0.5)) continue;
    const density = fbm(noise, p.x * 0.09 + 3, p.z * 0.09);
    p.y = heightAt(p.x, p.z) - 0.1;
    const s = (0.75 + random() * 0.65) * (inFront ? 0.6 : 1);
    const spot = { p, s, r: random() * 6.28, tint: new THREE.Color().setScalar(0.6 + random() * 0.65) };
    if (density > 0.43) spruces.push(spot);
    else if (random() < 0.4) dead[random() < 0.5 ? 0 : 1]!.push(spot);
  }
  const group = new THREE.Group();
  group.add(instances(spruce(), spruces));
  dead.forEach((spots, i) => {
    const kit = new Kit(300 + i);
    deadTree(kit, { height: 5 + i * 1.6, color: '#3a322b' });
    group.add(instances(kit.build(), spots));
  });
  return group;
}

/** Suche trawy, głazy, nagrobki i ruiny na obrzeżach wioski. */
function createUndergrowth(): THREE.Group {
  const random = rng(44);
  const tuft = new Kit(4);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.8;
    const lean = 0.25 + (i % 3) * 0.2;
    tuft.add(cone(0.035, 0.5 + (i % 4) * 0.14, 3), i % 3 ? '#4a432c' : '#6b5d3d', {
      at: [Math.cos(a) * 0.14, 0.24, Math.sin(a) * 0.14], rot: [Math.sin(a) * lean, 0, -Math.cos(a) * lean], shade: 0.8,
    });
  }
  const stone = new Kit(6);
  stone.add(rock(0.5, 1), '#4d4c4e', { at: [0, 0.14, 0], scale: [1.25, 0.7, 0.9], rot: [0.2, 0, 0.1], shade: 0.6 });
  stone.add(rock(0.28), '#434347', { at: [0.62, 0.08, 0.25], shade: 0.6 });
  const grave = new Kit(9);
  grave.add(plate([[-0.34, 0], [0.34, 0], [0.34, 0.75], [0.22, 0.98], [0, 1.08], [-0.22, 0.98], [-0.34, 0.75]], 0.17), '#5a5b5c', { rot: [-0.09, 0, 0.06], shade: 0.5 });
  grave.add(box(0.9, 0.12, 0.4), '#474748', { at: [0, 0.03, 0] });
  grave.add(box(0.07, 0.42, 0.05), '#2c2c2e', { at: [-0.02, 0.62, 0.08], rot: [-0.09, 0, 0.06] });
  grave.add(box(0.26, 0.07, 0.05), '#2c2c2e', { at: [-0.02, 0.7, 0.075], rot: [-0.09, 0, 0.06] });
  const cross = new Kit(10);
  cross.add(box(0.17, 1.5, 0.14), '#4c4d50', { at: [0, 0.7, 0], rot: [0.08, 0, -0.1], shade: 0.5 });
  cross.add(box(0.75, 0.16, 0.13), '#4c4d50', { at: [0.05, 1.05, 0.05], rot: [0.08, 0, -0.1] });
  cross.add(rock(0.32), '#3c3c40', { at: [0, 0.05, 0], scale: [1.3, 0.6, 1.1] });
  const skull = new Kit(12);
  skull.add(ball(0.1, 10), '#575143', { at: [0, 0.1, 0], scale: [0.9, 0.95, 1.1], finish: 'smooth' });
  skull.add(box(0.1, 0.06, 0.09), '#4c4639', { at: [0, 0.02, 0.09] });
  for (const s of [-1, 1]) skull.add(ball(0.035, 6), '#0c0a09', { at: [s * 0.05, 0.1, 0.12], finish: 'smooth', shade: 0 });
  skull.add(cyl(0.022, 0.03, 0.5, 5), '#4c4639', { at: [0.25, 0.03, -0.05], rot: [0, 0.6, Math.PI / 2] });
  skull.add(cyl(0.02, 0.026, 0.4, 5), '#4c4639', { at: [0.2, 0.05, 0.1], rot: [0, -0.7, Math.PI / 2] });

  const scatter = (count: number, min: number, max: number, scale: [number, number], keep: (p: THREE.Vector3) => boolean = () => true) => {
    const spots: Spot[] = [];
    for (let tries = 0; tries < count * 40 && spots.length < count; tries++) {
      const p = polar(min + Math.sqrt(random()) * (max - min), random() * Math.PI * 2);
      if (isTrodden(p.x, p.z) || p.distanceTo(LAKE.center) < LAKE.radius * 1.05 || !keep(p)) continue;
      p.y = heightAt(p.x, p.z);
      spots.push({
        p, s: scale[0] + random() * (scale[1] - scale[0]), r: random() * 6.28,
        tint: new THREE.Color().setScalar(0.7 + random() * 0.5),
      });
    }
    return spots;
  };
  // Cmentarz leży między tawerną a wieżą i na skraju za kuźnią.
  const yard = (p: THREE.Vector3) => Math.min(p.distanceTo(polar(16, -2.2)), p.distanceTo(polar(18, -0.95)), p.distanceTo(polar(19, 1.57))) < 4.2;
  const graves = scatter(17, 9, 24, [0.8, 1.15], yard);
  const crosses = scatter(12, 9, 24, [0.8, 1.2], yard);
  for (const spot of [...graves, ...crosses]) spot.r = (random() - 0.5) * 0.7 + 0.15;

  const group = new THREE.Group();
  const tufts = instances(tuft.build(), scatter(1300, 7, 32, [0.6, 1.4]));
  tufts.traverse((o) => { o.castShadow = false; });
  group.add(
    tufts,
    instances(stone.build(), scatter(70, 9, 32, [0.4, 1.6])),
    instances(grave.build(), graves),
    instances(cross.build(), crosses),
    instances(skull.build(), scatter(20, 8, 24, [0.9, 1.3])),
    createRuins(),
  );
  return group;
}

/** Złamane kolumny i zerwany łuk dawnej świątyni. */
function createRuins(): THREE.Group {
  const kit = new Kit(15);
  const stoneColor = '#56565a';
  const column = (at: Vec3, height: number, lean: number) => {
    kit.add(box(1, 0.3, 1), '#48484d', { at: [at[0], 0.15, at[2]] });
    const drums = Math.ceil(height / 0.7);
    for (let i = 0; i < drums; i++) {
      kit.add(cyl(0.34, 0.36, 0.68, 11), stoneColor, { at: [at[0] + lean * i * 0.05, 0.64 + i * 0.7, at[2]], rot: [0, i, lean * 0.05], shade: 0.3 });
    }
  };
  for (const [angle, radius, height] of [[1.35, 20.5, 2.6], [1.62, 21.6, 4], [1.85, 20.8, 1.4], [0.25, 21, 3.4], [0.08, 22, 1.9]] as const) {
    const p = polar(radius, angle);
    column([p.x, 0, p.z], height, kit.random() - 0.5);
  }
  for (let i = 0; i < 9; i++) {
    const p = polar(19.5 + kit.random() * 3, 1.3 + kit.random() * 0.7);
    kit.add(i % 3 ? rock(0.3 + kit.random() * 0.25) : cyl(0.34, 0.34, 0.9, 11), stoneColor, { at: [p.x, 0.2, p.z], rot: [i, i * 2, Math.PI / 2] });
  }
  return kit.build();
}
