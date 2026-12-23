import * as THREE from 'three';
import { CAMP, FLAT_RADIUS, LAKE, PLACE_ANGLE, PLACE_RADIUS, ROAD_RADIUS, angleDelta, polar } from '../layout.ts';
import { fbm, makeNoise } from '../noise.ts';
import { GROUNDS, maps } from '../render/bake.ts';
import { frame } from '../render/frame.ts';
import { LAMP_LIGHT, LAMP_PARS, lampUniforms } from '../render/surface.ts';

const WORLD = 240;
/** Tyle jednostek świata obejmuje maska podłoży; dalej jest już tylko las i skały. */
const MASKED = 80;
const noise = makeNoise(7);
const SPOKES = Object.values(PLACE_ANGLE);
const PITCHES = [...CAMP.tents, CAMP.pavilion, CAMP.wagon];
const { smoothstep } = THREE.MathUtils;

/** Wysokość terenu. Obóz stoi na płaskim, dalej wyrastają wzgórza, a jezioro to dołek. */
export function heightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const rise = smoothstep(r, FLAT_RADIUS, 75);
  const front = smoothstep(z, 0, 45);
  const hills = rise * (fbm(noise, x * 0.045 + 9, z * 0.045 + 4) * 17 - 1.5) * (1 - front * 0.8);
  const bumps = smoothstep(r, FLAT_RADIUS, 34) * (fbm(noise, x * 0.21, z * 0.21 + 60) - 0.42) * 1.5;
  const lake = Math.hypot(x - LAKE.center.x, z - LAKE.center.z);
  const dip = 1 - smoothstep(lake, LAKE.radius * 0.45, LAKE.radius * 1.15);
  return Math.max(hills + bumps, 0) * (1 - dip) - dip * 1.5;
}

/** Odległość od środka najbliższej drogi. */
function roadDistance(r: number, a: number): number {
  let best = Math.abs(r - ROAD_RADIUS);
  if (r > ROAD_RADIUS && r < PLACE_RADIUS) {
    for (const spoke of SPOKES) if (Math.abs(angleDelta(spoke, a)) < 1) best = Math.min(best, Math.abs(Math.sin(angleDelta(spoke, a))) * r);
  }
  return best;
}

const YARDS = {
  tavern: { dirt: 6.4, cobble: 2.4, sand: 0 }, library: { dirt: 6.2, cobble: 5.1, sand: 0 }, forge: { dirt: 6.8, cobble: 3.2, sand: 0 },
  arena: { dirt: 6.6, cobble: 0, sand: 5.2 }, portal: { dirt: 6.3, cobble: 5, sand: 0 },
};

/** Udział podłoży w punkcie: ubita ziemia, bruk, piasek, ściółka. Reszta to trawa. */
export function coverAt(x: number, z: number): [dirt: number, cobble: number, sand: number, litter: number] {
  const r = Math.hypot(x, z);
  const wobble = fbm(noise, x * 0.5 + 7, z * 0.5, 3) - 0.5;
  const road = roadDistance(r, Math.atan2(z, x)) + wobble * 1.7;
  let dirt = 1 - smoothstep(road, 1.1, 2.4);
  let cobble = 1 - smoothstep(road, 0.7, 1.7);
  let sand = 0;
  dirt = Math.max(dirt, 1 - smoothstep(r + wobble * 2, 4.2, 6));
  cobble *= smoothstep(r, 3.6, 5.6);
  for (const [id, yard] of Object.entries(YARDS)) {
    const p = polar(PLACE_RADIUS, PLACE_ANGLE[id as keyof typeof YARDS]);
    const d = Math.hypot(x - p.x, z - p.z) + wobble * 2.2;
    dirt = Math.max(dirt, 1 - smoothstep(d, yard.dirt - 1.5, yard.dirt + 0.4));
    if (yard.cobble) cobble = Math.max(cobble, 1 - smoothstep(d, yard.cobble - 1.1, yard.cobble + 0.5));
    if (yard.sand) sand = Math.max(sand, 1 - smoothstep(d, yard.sand - 0.8, yard.sand + 0.3));
  }
  // Pod namiotami i przed wejściem trawa jest zdeptana.
  for (const { at } of PITCHES) dirt = Math.max(dirt, 1 - smoothstep(Math.hypot(x - at.x * 0.95, z - at.z * 0.95) + wobble * 2.4, 1.7, 3.3));
  // Łyse placki w trawie i ściółka pod drzewami.
  if (r < 34) dirt = Math.max(dirt, smoothstep(fbm(noise, x * 0.16 + 30, z * 0.16), 0.6, 0.74) * 0.85);
  const lake = Math.hypot(x - LAKE.center.x, z - LAKE.center.z);
  dirt = Math.max(dirt, 1 - smoothstep(lake, LAKE.radius * 1.02, LAKE.radius * 1.3));
  const litter = smoothstep(r, 20, 26) * smoothstep(fbm(noise, x * 0.09 + 3, z * 0.09), 0.36, 0.5);
  return [dirt, cobble, sand, litter];
}

/** Czy punkt leży na drodze lub przy budynku (tam nic nie rośnie). */
export function isTrodden(x: number, z: number): boolean {
  const r = Math.hypot(x, z);
  if (r < ROAD_RADIUS + 1.6) return true;
  if (roadDistance(r, Math.atan2(z, x)) < 1.7) return true;
  if (PITCHES.some(({ at }) => Math.hypot(x - at.x, z - at.z) < 3)) return true;
  return SPOKES.some((spoke) => polar(PLACE_RADIUS, spoke).distanceTo(new THREE.Vector3(x, 0, z)) < 5.6);
}

function maskTexture(): THREE.DataTexture {
  const size = 384;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const cover = coverAt(((i + 0.5) / size - 0.5) * MASKED, ((j + 0.5) / size - 0.5) * MASKED);
      for (let k = 0; k < 4; k++) data[(j * size + i) * 4 + k] = cover[k]! * 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const id = (name: (typeof GROUNDS)[number]) => `${GROUNDS.indexOf(name)}.0`;

/**
 * Podłoże z mieszanych warstw. Przejścia idą po wysokości faktur, więc trawa wchodzi między kamienie,
 * zamiast rozmywać się w bruk. `peaks`: góry w oddali, czyli skała i śnieg bez maski.
 */
export function groundMaterial(peaks = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const mask = peaks ? null : maskTexture();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms(), {
      groundColor: maps.groundColor, groundDetail: maps.groundDetail, noiseMap: frame.noise, mask: { value: mask }, wet: frame.wet, time: frame.time,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld, vUpright;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nvUpright = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        precision mediump sampler2DArray;
        uniform sampler2DArray groundColor, groundDetail;
        uniform sampler2D noiseMap, mask;
        uniform float wet, time;
        varying vec3 vWorld, vUpright;
        ${LAMP_PARS}
        struct Layer { vec3 color; float height; vec3 tilt; float rough; float cavity; };
        Layer fetch(float id, vec2 uv, vec2 dx, vec2 dy) {
          vec4 c = textureGrad(groundColor, vec3(uv, id), dx, dy), d = textureGrad(groundDetail, vec3(uv, id), dx, dy);
          vec2 t = d.rg * 2.0 - 1.0;
          return Layer(c.rgb * 2.0, c.a, vec3(t.x, 0.0, t.y), d.b, d.a);
        }
        void over(inout Layer base, Layer top, float m) {
          float k = clamp((m - 0.5) * 2.4 + (top.height - base.height) * 7.0 * m * (1.0 - m) + 0.5, 0.0, 1.0);
          base.color = mix(base.color, top.color, k);
          base.height = mix(base.height, top.height, k);
          base.tilt = mix(base.tilt, top.tilt, k);
          base.rough = mix(base.rough, top.rough, k);
          base.cavity = mix(base.cavity, top.cavity, k);
        }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 gx = dFdx(vWorld), gy = dFdy(vWorld), gUp = normalize(vUpright);
        vec4 broad = texture2D(noiseMap, vWorld.xz * 0.017), mid = texture2D(noiseMap, vWorld.xz * 0.083 + 0.3);
        Layer g;
        float puddle = 0.0;
        #if ${peaks ? 1 : 0}
          bool sideX = abs(gUp.x) > abs(gUp.z);
          vec2 across = sideX ? vWorld.zy : vWorld.xy;
          g = fetch(${id('cliff')}, across / 17.0, (sideX ? gx.zy : gx.xy) / 17.0, (sideX ? gy.zy : gy.xy) / 17.0);
          g.tilt = (sideX ? vec3(0.0, g.tilt.z, g.tilt.x) : vec3(g.tilt.x, g.tilt.z, 0.0)) * 1.4;
          float snow = smoothstep(0.46, 0.62, gUp.y + (g.height - 0.5) * 0.45 + (mid.r - 0.5) * 0.3) * smoothstep(10.0, 21.0, vWorld.y + broad.r * 9.0);
          float grown = smoothstep(9.0, 1.0, vWorld.y + mid.r * 6.0);
          g.color = mix(g.color * 0.8, vec3(0.03, 0.038, 0.024), grown * 0.8);
          g.color = mix(g.color, vec3(0.62, 0.67, 0.76), snow);
          g.rough = mix(g.rough, 0.7, snow);
          g.tilt *= 1.0 - 0.7 * snow;
        #else
          vec2 uv = vWorld.xz / 4.6, dx = gx.xz / 4.6, dy = gy.xz / 4.6;
          vec2 at = (vWorld.xz + (mid.rg - 0.5) * 0.7) / ${MASKED.toFixed(1)} + 0.5;
          vec4 m = texture2D(mask, at);
          float away = smoothstep(${(MASKED * 0.43).toFixed(1)}, ${(MASKED * 0.5).toFixed(1)}, max(abs(vWorld.x), abs(vWorld.z)));
          m = mix(m, vec4(0.0, 0.0, 0.0, smoothstep(0.35, 0.6, broad.r)), away);
          float steep = smoothstep(0.86, 0.68, gUp.y + (mid.g - 0.5) * 0.12);
          g = fetch(${id('turf')}, uv, dx, dy);
          g.color *= mix(vec3(0.72, 0.8, 0.62), vec3(1.35, 1.12, 0.78), broad.g);
          if (m.a > 0.01) over(g, fetch(${id('litter')}, uv * 0.93, dx * 0.93, dy * 0.93), m.a);
          if (m.r > 0.01) { Layer dirt = fetch(${id('dirt')}, uv * 0.87 + 0.3, dx * 0.87, dy * 0.87); dirt.color *= 0.62 + 0.62 * mid.r; over(g, dirt, m.r); }
          if (m.g > 0.01) over(g, fetch(${id('cobble')}, uv * 0.82, dx * 0.82, dy * 0.82), m.g * (0.72 + 0.4 * mid.b));
          if (m.b > 0.01) {
            Layer sand = fetch(${id('sand')}, uv, dx, dy);
            // Stara krew na arenie.
            float blood = smoothstep(0.66, 0.76, mid.g * 0.7 + broad.b * 0.3 + (sand.height - 0.5) * 0.2);
            sand.color = mix(sand.color * 0.82, vec3(0.05, 0.011, 0.008), blood * 0.75);
            over(g, sand, m.b);
          }
          if (steep > 0.01) {
            bool sideX = abs(gUp.x) > abs(gUp.z);
            Layer cliff = fetch(${id('cliff')}, (sideX ? vWorld.zy : vWorld.xy) / 7.0, (sideX ? gx.zy : gx.xy) / 7.0, (sideX ? gy.zy : gy.xy) / 7.0);
            over(g, cliff, steep);
          }
          // Okopcona ziemia wokół ogniska i kuźni.
          float soot = smoothstep(3.1, 1.1, length(vWorld.xz) + (mid.r - 0.5) * 1.6);
          soot = max(soot, 0.75 * smoothstep(4.6, 1.4, distance(vWorld.xz, vec2(${polar(PLACE_RADIUS, PLACE_ANGLE.forge).x.toFixed(2)}, ${polar(PLACE_RADIUS, PLACE_ANGLE.forge).z.toFixed(2)})) + (mid.g - 0.5) * 2.4));
          g.color = mix(g.color, vec3(0.012, 0.01, 0.009) + g.color * 0.18, soot * 0.88);
          // Mokry brzeg i dno jeziora.
          float shore = smoothstep(0.02, -0.3, vWorld.y);
          g.color *= 1.0 - 0.55 * shore;
          g.rough = mix(g.rough, 0.35, shore);
          // Kałuże zbierają się w zagłębieniach dróg. W deszczu rosną.
          float low = texture2D(noiseMap, vWorld.xz * 0.058 + 0.61).r * 0.72 + mid.g * 0.28;
          puddle = smoothstep(0.02, 0.12, low - mix(0.74, 0.47, wet) - (g.height - 0.35) * 0.32) * clamp(m.r + m.g + wet * 0.4 - m.b, 0.0, 1.0) * (1.0 - soot) * (1.0 - away) * step(-0.05, vWorld.y);
          g.color *= 1.0 - 0.4 * wet;
          g.rough = mix(g.rough, 0.42, wet * 0.8);
          g.color = mix(g.color, g.color * 0.32 + vec3(0.004, 0.005, 0.005), puddle);
          g.rough = mix(g.rough, 0.045, puddle);
          g.cavity = mix(g.cavity, 1.0, puddle);
          // Krople deszczu rozchodzą się w kręgi.
          vec2 drop = vWorld.xz * 2.6, cell = floor(drop), inside = fract(drop) - 0.5;
          float turn = fract(texture2D(noiseMap, (cell + 0.5) / 256.0).a * 7.0 + time * 1.3), ring = length(inside) - turn * 0.5;
          vec2 ripple = normalize(inside + 1e-4) * sin(ring * 46.0) * smoothstep(0.09, 0.0, abs(ring)) * (1.0 - turn) * wet * 0.5;
          g.tilt = mix(g.tilt, vec3(ripple.x, 0.0, ripple.y), puddle);
        #endif
        diffuseColor.rgb = g.color * (0.72 + 0.56 * broad.r) * (0.4 + 0.6 * g.cavity);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(g.rough, 0.045, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(g.tilt * 1.15, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${LAMP_LIGHT}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 0.4 + 0.6 * g.cavity;
        reflectedLight.indirectSpecular *= mix(0.3 + 0.5 * g.cavity, 1.7, puddle);`);
  };
  material.customProgramCacheKey = () => `ground-${peaks}`;
  return material;
}

export function createTerrain(): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(WORLD, WORLD, 220, 220).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, heightAt(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, groundMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

/** Poszarpana grań za lasem, ze śniegiem w żlebach. */
export function createMountains(): THREE.Mesh {
  const [around, deep] = [300, 34];
  const ridge = (x: number, z: number) => {
    let sum = 0;
    let weight = 1;
    for (let o = 0, f = 0.03, gain = 0.56; o < 5; o++, f *= 2.13, gain *= 0.47) {
      const n = 1 - Math.abs(noise(x * f + 31.7 * o, z * f - 17.3 * o) * 2 - 1);
      sum += n * n * gain * weight;
      weight = Math.min(n * 1.5, 1);
    }
    return sum;
  };
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= around; i++) {
    for (let j = 0; j <= deep; j++) {
      const a = Math.PI * 0.84 + (i / around) * Math.PI * 1.32;
      const r = 64 + (j / deep) * 62 + noise(i * 0.31, j * 0.9) * 2.4;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      const rise = Math.sin(Math.min(j / (deep * 0.7), 1) * Math.PI * 0.5);
      const ends = smoothstep(i / around, 0, 0.12) * smoothstep(1 - i / around, 0, 0.12);
      position.push(x, -3 + rise * (5 + ridge(x, z) * 44) * (0.35 + 0.65 * ends), z);
      if (i === around || j === deep) continue;
      const p = i * (deep + 1) + j;
      index.push(p, p + 1, p + deep + 1, p + deep + 1, p + 1, p + deep + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = groundMaterial(true);
  material.side = THREE.DoubleSide;
  return new THREE.Mesh(geometry, material);
}
