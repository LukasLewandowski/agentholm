import * as THREE from 'three';
import { LAKE } from '../layout.ts';
import { fbm, makeNoise, rng } from '../noise.ts';
import { WALKERS, frame } from '../render/frame.ts';
import { LAMP_PARS, LAMP_VERTEX, lampUniforms } from '../render/surface.ts';
import { coverAt, heightAt } from './terrain.ts';

const REACH = 36;
const CHUNK = 12;
const BLADES = 6;

/** Kępka: kilka źdźbeł wygiętych na zewnątrz. blade: [wysokość 0..1, losowa liczba źdźbła]. */
function clump(): THREE.BufferGeometry {
  const random = rng(4);
  const position: number[] = [];
  const blade: number[] = [];
  const side: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < BLADES; i++) {
    const a = (i / BLADES) * Math.PI * 2 + random();
    const [cx, cz] = [Math.cos(a) * random() * 0.16, Math.sin(a) * random() * 0.16];
    const height = 0.55 + random() * 0.45;
    const lean = 0.14 + random() * 0.32;
    const width = 0.019 + random() * 0.013;
    const seed = random();
    const base = position.length / 3;
    for (const [t, w] of [[0, 1], [0.58, 0.8]] as const) {
      for (const s of [-1, 1]) {
        position.push(cx + Math.cos(a) * lean * t * t - Math.sin(a) * width * w * s, height * t * (1 - lean * t * 0.35), cz + Math.sin(a) * lean * t * t + Math.cos(a) * width * w * s);
        blade.push(t, seed);
        side.push(Math.cos(a), Math.sin(a));
      }
    }
    position.push(cx + Math.cos(a) * lean, height * (1 - lean * 0.4), cz + Math.sin(a) * lean);
    blade.push(1, seed);
    side.push(Math.cos(a), Math.sin(a));
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('blade', new THREE.Float32BufferAttribute(blade, 2));
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(side, 2));
  // Prawdziwą normalną liczy shader. Bez atrybutu three.js przeszedłby na płaskie cieniowanie.
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => Number(i % 3 === 1)), 3));
  geometry.setIndex(index);
  return geometry;
}

function grassMaterial(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms(), {
      time: frame.time, wind: frame.wind, wet: frame.wet, noiseMap: frame.noise, walkers: frame.walkers, sunDirection: frame.sunDirection,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 root, trait; attribute vec2 blade, side;
        uniform float time; uniform vec3 wind; uniform sampler2D noiseMap; uniform vec3 walkers[${WALKERS}];
        varying vec3 vWorld, vTint, vLamps; varying float vUp;
        ${LAMP_PARS}
        ${LAMP_VERTEX}`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        float turnC = cos(trait.x), turnS = sin(trait.x);
        mat2 turned = mat2(turnC, turnS, -turnS, turnC);
        vec2 outward = turned * side;
        // Normalna prawie pionowa: trawa ma świecić jak łąka, a nie jak tysiąc osobnych listków.
        vec3 objectNormal = normalize(vec3(outward.x * 0.45, 1.0, outward.y * 0.45));`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 home = root.xyz + modelMatrix[3].xyz;
        vec3 local = position * vec3(1.0, trait.y, 1.0) * root.w;
        local.xz = turned * local.xz;
        float tall = blade.x, reach = trait.y * root.w;
        vec2 flow = home.xz * 0.021 - wind.xz * time * 0.055;
        float gust = texture2D(noiseMap, flow).r, flutter = texture2D(noiseMap, flow * 7.0 + blade.y).g - 0.5;
        float push = (gust * gust * 0.85 + 0.06 + flutter * 0.3) * wind.y * tall * tall * reach * 0.55;
        local.xz += normalize(wind.xz) * push;
        local.y -= push * push * 0.45;
        for (int i = 0; i < ${WALKERS}; i++) {
          vec2 away = home.xz + local.xz - walkers[i].xz;
          float near = 1.0 - smoothstep(0.25, 1.05, length(away));
          local.xz += normalize(away + 0.001) * near * tall * 0.42;
          local.y *= 1.0 - near * 0.62;
        }
        vec3 transformed = root.xyz + local;
        vWorld = home + local;
        vLamps = lampsAt(vWorld);
        vUp = tall;
        vTint = mix(mix(vec3(0.052, 0.088, 0.022), vec3(0.135, 0.15, 0.036), gust * 0.35 + trait.z * 0.65), vec3(0.3, 0.225, 0.095), trait.w * (0.5 + 0.5 * blade.y));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform float wet; uniform vec3 sunDirection;
        varying vec3 vWorld, vTint, vLamps; varying float vUp;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vTint * (0.16 + 1.15 * vUp * vUp + 0.3 * vUp) * (1.0 - 0.3 * wet);')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        // Pod światło źdźbła prześwitują.
        float through = pow(max(dot(normalize(vWorld - cameraPosition), sunDirection), 0.0), 3.0);
        reflectedLight.directDiffuse *= 1.0 + vUp * (0.35 + through * 2.2);
        reflectedLight.directDiffuse += vLamps * diffuseColor.rgb * RECIPROCAL_PI;
        reflectedLight.indirectDiffuse *= 0.35 + 0.65 * vUp;`);
  };
  material.customProgramCacheKey = () => 'grass';
  return material;
}

/** Łąka w kawałkach, żeby karta nie liczyła źdźbeł za plecami kamery. */
export function createGrass(): { group: THREE.Group; setDensity: (clumps: number) => void } {
  const MOST = 38_000;
  const random = rng(44);
  const noise = makeNoise(17);
  const chunks = new Map<string, { root: number[]; trait: number[] }>();
  let planted = 0;
  for (let tries = 0; tries < MOST * 3 && planted < MOST; tries++) {
    // Gęściej tam, gdzie patrzy kamera.
    const r = 7.5 + Math.sqrt(random()) * (REACH - 7.5) * (random() < 0.62 ? 0.62 : 1);
    const a = random() * Math.PI * 2;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const [dirt, cobble, sand, litter] = coverAt(x, z);
    const bare = Math.max(dirt, cobble, sand);
    if (bare > 0.62 || (bare > 0.3 && random() < bare) || random() < litter * 0.7) continue;
    if (Math.hypot(x - LAKE.center.x, z - LAKE.center.z) < LAKE.radius * 1.02) continue;
    const lush = fbm(noise, x * 0.14, z * 0.14, 3);
    if (random() > 0.35 + lush) continue;
    const key = `${Math.floor(x / CHUNK)}:${Math.floor(z / CHUNK)}`;
    const chunk = chunks.get(key) ?? { root: [], trait: [] };
    chunks.set(key, chunk);
    chunk.root.push(x, heightAt(x, z) - 0.03, z, 0.75 + random() * 0.55);
    // Obrót, wysokość, odcień, suchość.
    chunk.trait.push(random() * Math.PI * 2, (0.34 + lush * 0.75) * (1 - bare * 0.6) * (random() < 0.05 ? 1.7 : 1), random(), Math.max(0, fbm(noise, x * 0.08 + 9, z * 0.08, 2) * 2.4 - 0.85) * (0.4 + random() * 0.6));
    planted++;
  }
  const base = clump();
  const material = grassMaterial();
  const group = new THREE.Group();
  const parts: { geometry: THREE.InstancedBufferGeometry; all: number }[] = [];
  for (const { root, trait } of chunks.values()) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    Object.assign(geometry.attributes, base.attributes);
    const box = new THREE.Box3();
    for (let i = 0; i < root.length; i += 4) box.expandByPoint(new THREE.Vector3(root[i], root[i + 1], root[i + 2]));
    // Kawałek stoi w swoim środku, więc three.js sam ułoży je od najbliższego.
    const { center, radius } = box.expandByScalar(1).getBoundingSphere(new THREE.Sphere());
    for (let i = 0; i < root.length; i++) if (i % 4 < 3) root[i]! -= center.getComponent(i % 4);
    geometry.setAttribute('root', new THREE.InstancedBufferAttribute(new Float32Array(root), 4));
    geometry.setAttribute('trait', new THREE.InstancedBufferAttribute(new Float32Array(trait), 4));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(center);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
    parts.push({ geometry, all: root.length / 4 });
  }
  return {
    group,
    // Kępy są w losowej kolejności, więc początek listy to równomiernie rzadsza łąka.
    setDensity: (clumps) => { for (const { geometry, all } of parts) geometry.instanceCount = Math.min(all, Math.round((all * clumps) / planted)); },
  };
}
