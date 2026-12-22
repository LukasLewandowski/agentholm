import * as THREE from 'three';
import { rng } from './kit.ts';

/**
 * Proceduralna faktura nakładana na każdy materiał: plamy, ziarno, spękania, mech.
 * Trójpłaszczyznowa projekcja nie wymaga UV, więc działa na dowolnej sklejonej bryle.
 */
export interface GrungeOptions {
  /** Ile powtórzeń faktury na jednostkę. */
  scale: number;
  /** Siła plam i zabrudzeń, 0..1. */
  stain: number;
  /** Siła wypukłości. */
  bump: number;
  /** Spękania kamienia, 0..1. */
  cracks?: number;
  /** Mech na powierzchniach zwróconych ku górze, 0..1. */
  moss?: number;
  /** Rozrzut chropowatości, ważny dla metalu. */
  wear?: number;
}

const SIZE = 256;
let texture: THREE.DataTexture | undefined;

/** R: duże plamy, G: drobne ziarno, B: odległość od pęknięcia. Kafelkuje się bez szwu. */
function grungeTexture(): THREE.DataTexture {
  if (texture) return texture;
  const random = rng(77);
  const lattice = (cells: number) => {
    const values = Float32Array.from({ length: cells * cells }, random);
    return (x: number, y: number) => {
      const fx = (x / SIZE) * cells;
      const fy = (y / SIZE) * cells;
      const xi = Math.floor(fx);
      const yi = Math.floor(fy);
      const s = (t: number) => t * t * (3 - 2 * t);
      const u = s(fx - xi);
      const v = s(fy - yi);
      const at = (a: number, b: number) => values[(b % cells) * cells + (a % cells)]!;
      return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
    };
  };
  const broad = [4, 8, 16, 32].map(lattice);
  const fine = [24, 48, 96, 128].map(lattice);
  const cells = 9;
  const seeds = Array.from({ length: cells * cells }, () => [random(), random()] as const);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const sum = (octaves: typeof broad) => octaves.reduce((t, f, i) => t + f(x, y) * 0.5 ** (i + 1), 0) / 0.9375;
      const cx = (x / SIZE) * cells;
      const cy = (y / SIZE) * cells;
      let near = 9;
      let next = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = Math.floor(cx) + i;
          const gy = Math.floor(cy) + j;
          const [sx, sy] = seeds[((gy + cells) % cells) * cells + ((gx + cells) % cells)]!;
          const d = Math.hypot(gx + sx - cx, gy + sy - cy);
          if (d < near) [near, next] = [d, near];
          else if (d < next) next = d;
        }
      }
      const o = (y * SIZE + x) * 4;
      data[o] = sum(broad) * 255;
      data[o + 1] = sum(fine) * 255;
      data[o + 2] = Math.min((next - near) * 1.6, 1) * 255;
      data[o + 3] = 255;
    }
  }
  texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function withGrunge<T extends THREE.MeshStandardMaterial>(material: T, options: GrungeOptions): T {
  const { scale, stain, bump, cracks = 0, moss = 0, wear = 0 } = options;
  const f = (n: number) => n.toFixed(4);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grungeMap = { value: grungeTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrungeP;\nvarying vec3 vGrungeN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrungeP = position;\nvGrungeN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D grungeMap;
        varying vec3 vGrungeP;
        varying vec3 vGrungeN;
        vec3 grungeAt(vec3 p, vec3 w) {
          return texture2D(grungeMap, p.zy).rgb * w.x + texture2D(grungeMap, p.xz).rgb * w.y + texture2D(grungeMap, p.xy).rgb * w.z;
        }
        vec3 grungeBump(vec3 position, vec3 normal, float h) {
          vec3 sx = dFdx(position), sy = dFdy(position);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          return normalize(abs(det) * normal - grad);
        }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 gN = normalize(vGrungeN);
        vec3 gW = pow(abs(gN), vec3(5.0));
        gW /= gW.x + gW.y + gW.z;
        vec3 gA = grungeAt(vGrungeP * ${f(scale * 0.31)}, gW);
        vec3 gB = grungeAt(vGrungeP * ${f(scale)} + 0.37, gW);
        float gCrack = smoothstep(0.0, 0.16, gB.b);
        float gHeight = gA.r * 0.5 + gB.r * 0.35 + gB.g * 0.25 - (1.0 - gCrack) * ${f(cracks * 0.5)};
        diffuseColor.rgb *= mix(1.0, 0.3 + gA.r * 0.85 + gB.g * 0.62, ${f(stain)});
        diffuseColor.rgb *= mix(1.0, 0.45 + 0.55 * gCrack, ${f(cracks)});
        float gMoss = smoothstep(0.35, 0.85, gN.y) * smoothstep(0.46, 0.62, gA.r) * ${f(moss)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.058, 0.074, 0.028) * (0.5 + gB.g), gMoss);`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (gB.r - 0.45) * ${f(wear * 2)} + gMoss * 0.3, 0.12, 1.0);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        normal = grungeBump(-vViewPosition, normal, gHeight * ${f(bump / scale)});`);
    // Tylko ogień i magia mają świecić: odblask na stali nie może wejść w bloom.
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
        outgoingLight *= min(1.0, 0.8 / max(max(outgoingLight.r, outgoingLight.g), max(outgoingLight.b, 0.001)));
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => JSON.stringify(options);
  return material;
}
