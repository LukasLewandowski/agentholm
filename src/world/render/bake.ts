import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Faktury wypalane na karcie graficznej przy starcie, bez pobierania plików. Każda to warstwa tablicy tekstur:
 * w jednej kolor i wysokość, w drugiej normalna, chropowatość i zagłębienia. Mipmapy usuwają migotanie,
 * którego nie da się uniknąć, gdy szum liczy się w każdym pikselu.
 */
export const SURFACES = [
  'skin', 'wood', 'stone', 'brick', 'shingle', 'iron', 'brass', 'cloth', 'leather', 'bark', 'bone', 'fur', 'plaster', 'scales', 'straw',
] as const;
export type Surface = (typeof SURFACES)[number];
/** Ile jednostek świata zajmuje jedno powtórzenie faktury. */
export const TILE: Record<Surface, number> = {
  skin: 0.9, wood: 1.7, stone: 1.5, brick: 2.2, shingle: 1.1, iron: 0.9, brass: 0.8, cloth: 0.75, leather: 0.7, bark: 1.4, bone: 0.8, fur: 0.7, plaster: 2.4, scales: 0.8, straw: 0.8,
};

export const GROUNDS = ['turf', 'dirt', 'cobble', 'cliff', 'sand', 'litter'] as const;

const NOISE = /* glsl */ `
  vec2 hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float hash1(vec2 p) { return hash2(p + 17.3).x; }
  // Szum gradientowy powtarzający się co "per" komórek, mniej więcej -1..1.
  float grad(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    #define CORNER(o) dot(hash2(mod(i + o, per)) * 2.0 - 1.0, f - o)
    return 1.7 * mix(mix(CORNER(vec2(0, 0)), CORNER(vec2(1, 0)), u.x), mix(CORNER(vec2(0, 1)), CORNER(vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 uv, vec2 per, int octaves) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < octaves; i++) { s += grad(uv * per, per) * a; per *= 2.0; uv += 0.137; a *= 0.5; }
    return s;
  }
  float ridge(vec2 uv, vec2 per, int octaves) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < octaves; i++) { s += (1.0 - abs(grad(uv * per, per)) * 1.6) * a; per *= 2.0; uv += 0.271; a *= 0.5; }
    return s;
  }
  // x: najbliższe ziarno, y: drugie, z: losowa liczba komórki.
  vec3 cells(vec2 uv, vec2 per, float spread) {
    vec2 p = uv * per, i = floor(p), f = fract(p);
    vec3 best = vec3(9.0, 9.0, 0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), id = mod(i + o, per);
      float d = length(o + 0.5 + (hash2(id) - 0.5) * spread - f);
      if (d < best.x) best = vec3(d, best.x, hash1(id));
      else if (d < best.y) best.y = d;
    }
    return best;
  }
  // Rozsypane kreski: igły, źdźbła, rysy. x: krycie, y: losowa liczba kreski.
  vec2 strokes(vec2 uv, vec2 per, float len, float width, float turn, float spin) {
    vec2 p = uv * per, i = floor(p), f = fract(p), hit = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), id = mod(i + o, per), r = hash2(id), q = f - o - r;
      float a = turn + (hash1(id + 5.1) - 0.5) * spin;
      vec2 d = vec2(cos(a), sin(a));
      float along = dot(q, d), across = dot(q, vec2(-d.y, d.x)) + along * along * (r.x - 0.5) * 0.8;
      float k = smoothstep(width, width * 0.35, abs(across)) * smoothstep(len, len * 0.6, abs(along));
      if (k > hit.x) hit = vec2(k, hash1(id + 9.7));
    }
    return hit;
  }
  struct Surf { vec3 tint; float height; float rough; };`;

/** Zwykłe materiały: tint mnoży kolor części, 1 to bez zmian. Włókna drewna biegną wzdłuż u. */
const OBJECTS = /* glsl */ `
  Surf paint(int id, vec2 uv) {
    float broad = fbm(uv, vec2(3.0), 4), fine = fbm(uv + 0.31, vec2(24.0), 4);
    Surf s = Surf(vec3(1.0 + broad * 0.25), 0.5 + fine * 0.2, 0.7);
    if (id == 0) {
      vec3 c = cells(uv, vec2(38.0), 0.9);
      float vein = smoothstep(0.12, 0.0, abs(fbm(uv + broad * 0.06, vec2(4.0), 3)));
      s.tint = vec3(1.0 + broad * 0.32) * (0.9 + 0.12 * c.x) - vein * vec3(0.06, 0.12, 0.1);
      s.height = 0.5 + broad * 0.25 + c.x * 0.16 + vein * 0.08;
      s.rough = 0.56 + broad * 0.2 + fine * 0.12;
    } else if (id == 1 || id == 14) {
      vec3 knot = cells(uv, vec2(2.0, 5.0), 0.7);
      float eye = id == 1 ? smoothstep(0.3, 0.0, knot.x) * step(0.62, knot.z) : 0.0;
      float grain = fbm(uv + vec2(0.0, eye * 0.05), vec2(3.0, 26.0), 4);
      float fiber = fbm(uv, vec2(9.0, 110.0), 3);
      float split = smoothstep(0.13, 0.0, abs(grad((uv + vec2(0.0, broad * 0.02)) * vec2(3.0, 15.0), vec2(3.0, 15.0)))) * smoothstep(-0.05, 0.35, fbm(uv, vec2(4.0), 2));
      float tone = 1.0 + grain * 0.75 + fiber * 0.42 - split * 0.62 - eye * 0.5;
      s.tint = tone * mix(vec3(1.0, 0.93, 0.86), vec3(1.05, 1.03, 1.0), clamp(tone, 0.0, 1.0));
      s.height = 0.62 + grain * 0.22 + fiber * 0.3 - split * 0.5 - eye * 0.12;
      s.rough = 0.8 - grain * 0.16 + split * 0.12;
      if (id == 14) { s.tint *= 1.0 + 0.35 * fiber; s.rough = 0.95; }
    } else if (id == 2 || id == 3) {
      float joint = 0.0, tone = 0.0;
      if (id == 3) {
        vec2 g = uv * vec2(3.0, 6.0);
        float row = floor(g.y);
        g.x += mod(row, 2.0) * 0.5 + (hash1(vec2(row, 3.0)) - 0.5) * 0.2;
        vec2 id2 = vec2(mod(floor(g.x), 3.0), mod(row, 6.0)), q = abs(fract(g) - 0.5);
        float wob = fbm(uv, vec2(14.0), 3) * 0.05;
        joint = max(smoothstep(0.445, 0.49, q.x + wob * 0.6), smoothstep(0.4, 0.48, q.y + wob));
        tone = hash1(id2) - 0.5;
      }
      vec3 chip = cells(uv + fine * 0.012, vec2(9.0), 1.0), pit = cells(uv, vec2(46.0), 1.0);
      float hollow = smoothstep(0.34, 0.1, pit.x) * step(0.55, pit.z);
      float crack = smoothstep(0.05, 0.0, abs(fbm(uv + 0.53, vec2(3.0), 5))) * smoothstep(0.0, 0.3, broad + 0.1);
      float lichen = smoothstep(0.16, 0.34, fbm(uv + 0.77, vec2(6.0), 5));
      s.height = 0.58 + broad * 0.22 + (chip.z - 0.5) * 0.2 + fine * 0.3 - hollow * 0.2 - crack * 0.25;
      s.tint = vec3(1.0 + broad * 0.36 + (chip.z - 0.5) * 0.18 + fine * 0.3 + tone * 0.34 - hollow * 0.3 - crack * 0.38);
      s.tint = mix(s.tint, s.tint * vec3(1.06, 1.12, 0.86) + 0.05, lichen * 0.5);
      s.rough = 0.9 + fine * 0.1;
      s.height = mix(s.height + tone * 0.1, 0.12 + fine * 0.2, joint);
      s.tint = mix(s.tint, vec3(0.5 + fine * 0.3), joint);
    } else if (id == 4) {
      float streak = fbm(uv, vec2(46.0, 5.0), 4), split = smoothstep(0.1, 0.0, abs(grad(uv * vec2(15.0, 3.0), vec2(15.0, 3.0))));
      float moss = smoothstep(0.1, 0.4, fbm(uv + 0.4, vec2(5.0), 5) + broad * 0.3);
      s.tint = vec3(1.0 + streak * 0.8 + broad * 0.4 - split * 0.4);
      s.tint = mix(s.tint, vec3(0.86, 1.1, 0.55) * (0.95 + fine), moss * 0.55);
      s.height = 0.55 + streak * 0.4 - split * 0.35 + moss * (0.1 + fine * 0.3);
      s.rough = 0.72 + moss * 0.22 + streak * 0.12;
    } else if (id == 5 || id == 6) {
      vec3 dent = cells(uv, vec2(id == 5 ? 11.0 : 16.0), 1.0);
      vec2 scratch = max(strokes(uv, vec2(7.0), 0.75, 0.012, 0.6, 2.6), strokes(uv + 0.3, vec2(11.0), 0.8, 0.014, 2.2, 3.0));
      float rust = id == 5 ? smoothstep(0.08, 0.42, fbm(uv + 0.2, vec2(5.0), 5)) : smoothstep(0.05, 0.4, broad + fine * 0.4);
      float worn = dent.x * dent.x;
      s.height = 0.5 + worn * (id == 5 ? 0.3 : 0.14) + fine * 0.05 - scratch.x * 0.1 + rust * fine * 0.25;
      s.tint = vec3(0.94 + worn * 0.24 + scratch.x * 0.3 + broad * 0.16);
      s.tint *= id == 5 ? mix(vec3(1.0), vec3(0.78, 0.5, 0.34), rust * 0.72) : mix(vec3(1.0), vec3(0.42, 0.4, 0.3), rust * 0.75);
      s.rough = (id == 5 ? 0.42 : 0.27) + rust * 0.36 + broad * 0.12 - scratch.x * 0.1;
    } else if (id == 7) {
      vec2 g = uv * 58.0;
      float over = step(0.5, fract((floor(g.x) + floor(g.y)) * 0.5));
      vec2 q = fract(g) - 0.5;
      float thread = over > 0.5 ? 1.0 - q.y * q.y * 3.4 : 1.0 - q.x * q.x * 3.4;
      float fold = fbm(uv, vec2(3.0, 5.0), 3);
      s.tint = vec3((0.72 + thread * 0.3) * (1.0 + broad * 0.4 + fine * 0.22));
      s.height = 0.36 + thread * 0.2 + fold * 0.36 + fine * 0.1;
      s.rough = 0.93;
    } else if (id == 8) {
      vec3 c = cells(uv + fine * 0.006, vec2(68.0), 1.0);
      float crease = smoothstep(0.09, 0.0, abs(fbm(uv, vec2(5.0), 4)));
      float pore = smoothstep(0.0, 0.2, c.y - c.x);
      s.tint = vec3(0.94 + broad * 0.5 + pore * 0.08 - crease * 0.2);
      s.height = 0.5 + pore * 0.12 - crease * 0.18 + broad * 0.2;
      s.rough = 0.56 + broad * 0.24 + crease * 0.16;
    } else if (id == 9) {
      float plate = ridge(uv + vec2(0.0, broad * 0.03), vec2(3.0, 11.0), 4);
      float gap = smoothstep(0.62, 0.86, plate);
      s.height = 0.75 - gap * 0.62 + fbm(uv, vec2(8.0, 40.0), 3) * 0.3;
      s.tint = vec3(1.16 - gap * 0.68 + fine * 0.4 + broad * 0.3) * mix(vec3(1.0), vec3(0.9, 1.06, 0.8), smoothstep(0.1, 0.4, broad));
      s.rough = 0.94;
    } else if (id == 10) {
      float crack = smoothstep(0.035, 0.0, abs(fbm(uv, vec2(4.0, 7.0), 5))), pore = cells(uv, vec2(52.0), 1.0).x;
      s.tint = mix(vec3(0.66, 0.55, 0.4), vec3(1.1, 1.07, 1.0), clamp(0.66 + broad * 0.9 + fine * 0.5 - crack * 0.7, 0.0, 1.0));
      s.height = 0.6 + broad * 0.2 - crack * 0.3 + pore * 0.1;
      s.rough = 0.52 - broad * 0.2 + crack * 0.3;
    } else if (id == 11) {
      float lock = fbm(uv, vec2(5.0, 24.0), 4), hair = fbm(uv + vec2(0.0, lock * 0.03), vec2(8.0, 96.0), 3);
      s.tint = vec3(0.94 + lock * 0.8 + hair * 0.7);
      s.height = 0.5 + lock * 0.4 + hair * 0.35;
      s.rough = 0.86;
    } else if (id == 12) {
      vec3 c = cells(uv + broad * 0.05, vec2(4.0), 1.0);
      float crack = smoothstep(0.035, 0.0, c.y - c.x) * smoothstep(0.02, 0.3, fbm(uv + 0.6, vec2(3.0), 3));
      float drip = fbm(uv, vec2(3.0, 26.0).yx, 4) * smoothstep(-0.2, 0.4, broad);
      s.tint = vec3(1.0 + broad * 0.3 + fine * 0.22 - crack * 0.5) - max(drip, 0.0) * vec3(0.34, 0.4, 0.46);
      s.height = 0.55 + broad * 0.3 + fine * 0.26 - crack * 0.3;
      s.rough = 0.93;
    } else {
      vec2 g = uv * vec2(9.0, 14.0);
      float row = floor(g.y);
      vec2 best = vec2(-1.0, 0.0);
      for (int k = 0; k < 2; k++) {
        float r = row - float(k), x = g.x + mod(r, 2.0) * 0.5;
        vec2 q = vec2(fract(x) - 0.5, g.y - r - 0.55);
        float inside = 1.0 - length(q * vec2(1.72, 1.0)) / 0.98;
        if (inside > 0.0 && best.x < 0.0) best = vec2(inside, hash1(vec2(mod(floor(x), 9.0), mod(r, 14.0))));
      }
      s.height = 0.25 + sqrt(max(best.x, 0.0)) * 0.6 + fine * 0.08;
      s.tint = vec3(0.6 + sqrt(max(best.x, 0.0)) * 0.55 + (best.y - 0.5) * 0.3 + broad * 0.3);
      s.rough = 0.44 + fine * 0.2 + (best.y - 0.5) * 0.14;
    }
    return s;
  }`;

/** Podłoża: tint to gotowy kolor (liniowy, podwojony przy odczycie). */
const GROUND = /* glsl */ `
  Surf paint(int id, vec2 uv) {
    float broad = fbm(uv, vec2(3.0), 5), mid = fbm(uv + 0.4, vec2(9.0), 4), fine = fbm(uv + 0.31, vec2(48.0), 4);
    vec3 pebble = cells(uv, vec2(26.0), 1.0);
    float stone = smoothstep(0.4, 0.22, pebble.x) * step(0.72, pebble.z);
    Surf s;
    if (id == 0) {
      vec2 a = strokes(uv, vec2(34.0), 0.95, 0.09, 1.3, 1.9), b = strokes(uv + 0.37, vec2(47.0), 0.95, 0.1, 1.9, 2.4), c = strokes(uv + 0.71, vec2(29.0), 0.8, 0.07, 0.7, 5.0);
      vec3 soil = vec3(0.052, 0.045, 0.03) * (1.0 + mid * 0.6);
      vec3 green = mix(vec3(0.055, 0.085, 0.024), vec3(0.13, 0.14, 0.045), clamp(0.5 + broad * 0.9, 0.0, 1.0));
      s.tint = soil;
      s.tint = mix(s.tint, green * (0.55 + 0.5 * b.y), b.x * 0.85);
      s.tint = mix(s.tint, green * (0.75 + 0.7 * a.y), a.x * 0.9);
      s.tint = mix(s.tint, mix(green * 1.5, vec3(0.2, 0.16, 0.08), step(0.6, c.y)), c.x * 0.75);
      s.height = 0.34 + mid * 0.16 + max(max(a.x * (0.3 + a.y * 0.25), b.x * 0.24), c.x * 0.34);
      s.rough = 0.92;
    } else if (id == 1) {
      float rut = fbm(uv, vec2(5.0), 5), crack = smoothstep(0.05, 0.0, cells(uv + mid * 0.03, vec2(11.0), 1.0).y - cells(uv + mid * 0.03, vec2(11.0), 1.0).x);
      vec3 clay = mix(vec3(0.075, 0.053, 0.035), vec3(0.15, 0.112, 0.075), clamp(0.5 + rut * 0.8 + fine * 0.5, 0.0, 1.0));
      s.tint = clay * (1.0 - crack * 0.3 * smoothstep(0.0, 0.3, broad));
      s.tint = mix(s.tint, vec3(0.16, 0.15, 0.135) * (0.6 + pebble.z * 0.6 + fine * 0.4), stone);
      s.height = 0.4 + rut * 0.34 + fine * 0.16 + stone * (0.3 - pebble.x * 0.4) - crack * 0.08;
      s.rough = 0.88 - stone * 0.2;
    } else if (id == 2) {
      vec2 warp = uv + vec2(mid, fbm(uv + 0.9, vec2(9.0), 3)) * 0.008;
      vec3 c = cells(warp, vec2(15.0), 0.62);
      float edge = c.y - c.x, top = smoothstep(0.02, 0.26, edge), dome = smoothstep(0.0, 0.62, edge);
      float chip = cells(uv, vec2(60.0), 1.0).x;
      vec3 rock = mix(vec3(0.12, 0.115, 0.108), vec3(0.25, 0.235, 0.21), c.z) * (0.86 + fine * 0.5 + mid * 0.3);
      vec3 gap = mix(vec3(0.04, 0.033, 0.024), vec3(0.055, 0.075, 0.026), smoothstep(-0.1, 0.3, broad));
      s.tint = mix(gap * (1.0 + fine), rock, top);
      s.height = mix(0.14 + fine * 0.1, 0.5 + dome * 0.32 + (c.z - 0.5) * 0.16 + fine * 0.08 + chip * 0.05, top);
      s.rough = mix(0.95, 0.62 + c.z * 0.2 + fine * 0.2, top);
    } else if (id == 3) {
      float strata = fbm(uv + vec2(broad * 0.05, 0.0), vec2(4.0, 13.0), 5), crag = ridge(uv + mid * 0.02, vec2(5.0), 5);
      s.height = 0.25 + crag * 0.5 + strata * 0.35 + fine * 0.12;
      s.tint = mix(vec3(0.055, 0.057, 0.064), vec3(0.17, 0.165, 0.16), clamp(crag * 0.75 + strata * 0.7 + fine * 0.3, 0.0, 1.0));
      s.tint = mix(s.tint, vec3(0.08, 0.09, 0.045), smoothstep(0.1, 0.45, broad) * 0.4);
      s.rough = 0.9;
    } else if (id == 4) {
      float rake = sin((uv.y * 34.0 + fbm(uv, vec2(3.0), 3) * 2.2) * 6.2831853) * 0.5 + 0.5;
      s.height = 0.4 + rake * 0.13 * smoothstep(-0.25, 0.15, broad) + fine * 0.2 + mid * 0.24 + stone * 0.1;
      s.tint = mix(vec3(0.17, 0.125, 0.08), vec3(0.32, 0.245, 0.165), clamp(0.5 + fine * 0.8 + mid * 0.6 + rake * 0.1, 0.0, 1.0));
      s.tint = mix(s.tint, vec3(0.2, 0.19, 0.17), stone * 0.7);
      s.rough = 0.95;
    } else {
      vec2 a = strokes(uv, vec2(40.0), 0.9, 0.045, 0.3, 6.3), b = strokes(uv + 0.29, vec2(52.0), 0.9, 0.05, 1.9, 6.3), c = strokes(uv + 0.63, vec2(36.0), 0.9, 0.04, 1.1, 6.3);
      vec3 leaf = cells(uv + fine * 0.01, vec2(17.0), 1.0);
      float on = smoothstep(0.36, 0.3, leaf.x) * step(0.66, leaf.z);
      s.tint = vec3(0.045, 0.036, 0.024) * (1.0 + mid * 0.7);
      s.tint = mix(s.tint, vec3(0.1, 0.064, 0.034) * (0.6 + b.y * 0.9), b.x);
      s.tint = mix(s.tint, vec3(0.14, 0.088, 0.044) * (0.5 + a.y), a.x);
      s.tint = mix(s.tint, mix(vec3(0.2, 0.09, 0.03), vec3(0.24, 0.16, 0.05), fract(leaf.z * 7.0)) * (0.8 + fine), on);
      s.tint = mix(s.tint, vec3(0.05, 0.075, 0.024) * (1.0 + fine), smoothstep(0.12, 0.42, broad));
      s.height = 0.36 + mid * 0.24 + max(max(a.x * 0.22, b.x * 0.16), c.x * 0.2) + on * 0.18;
      s.rough = 0.93;
    }
    return s;
  }`;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export interface Bake {
  /** rgb: połowa mnożnika koloru, a: wysokość. */
  color: THREE.Texture;
  /** rg: normalna, b: chropowatość, a: zagłębienia. */
  detail: THREE.Texture;
  dispose: () => void;
}

function bake(renderer: THREE.WebGLRenderer, source: string, layers: number, size: number, relief: number): Bake {
  const target = () => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, layers, { depthBuffer: false, generateMipmaps: true });
    rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping;
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    rt.texture.magFilter = THREE.LinearFilter;
    rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return rt;
  };
  const [color, detail] = [target(), target()];
  const draft = new THREE.WebGLRenderTarget(size, size, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const painter = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { id: { value: 0 } },
    vertexShader: VERTEX.replace('varying', 'out'),
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform int id;
      in vec2 vUv;
      layout(location = 0) out vec4 outColor;
      layout(location = 1) out vec4 outRough;
      ${NOISE}
      ${source}
      void main() {
        Surf s = paint(id, vUv);
        outColor = vec4(max(s.tint, 0.0) * 0.5, clamp(s.height, 0.0, 1.0));
        outRough = vec4(clamp(s.rough, 0.04, 1.0));
      }`,
  });
  const copy = new THREE.ShaderMaterial({
    uniforms: { draft: { value: draft.textures[0] } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D draft; varying vec2 vUv;
      void main() { gl_FragColor = clamp(texture2D(draft, vUv), 0.0, 1.0); }`,
  });
  const derive = new THREE.ShaderMaterial({
    uniforms: { draft: { value: draft.textures[0] }, rough: { value: draft.textures[1] }, texel: { value: 1 / size }, relief: { value: relief } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D draft, rough; uniform float texel, relief; varying vec2 vUv;
      float h(vec2 o) { return texture2D(draft, vUv + o * texel).a; }
      void main() {
        float dx = (h(vec2(1, 0)) - h(vec2(-1, 0))) * 2.0 + h(vec2(1, 1)) - h(vec2(-1, 1)) + h(vec2(1, -1)) - h(vec2(-1, -1));
        float dy = (h(vec2(0, 1)) - h(vec2(0, -1))) * 2.0 + h(vec2(1, 1)) - h(vec2(1, -1)) + h(vec2(-1, 1)) - h(vec2(-1, -1));
        vec3 n = normalize(vec3(-vec2(dx, dy) * relief, 1.0));
        float around = 0.0;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 2.399963, r = 3.0 + 14.0 * sqrt(float(i) / 16.0);
          around += h(vec2(cos(a), sin(a)) * r);
        }
        float cavity = clamp(1.0 + (h(vec2(0.0)) - around / 16.0) * 2.6, 0.0, 1.0);
        gl_FragColor = vec4(n.xy * 0.5 + 0.5, texture2D(rough, vUv).r, cavity);
      }`,
  });
  const quad = new FullScreenQuad();
  const draw = (material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget, layer = 0) => {
    quad.material = material;
    renderer.setRenderTarget(to, layer);
    quad.render(renderer);
  };
  const previous = renderer.getRenderTarget();
  for (let layer = 0; layer < layers; layer++) {
    painter.uniforms.id!.value = layer;
    draw(painter, draft);
    draw(copy, color, layer);
    draw(derive, detail, layer);
  }
  renderer.setRenderTarget(previous);
  draft.dispose();
  for (const item of [painter, copy, derive, quad]) item.dispose();
  return { color: color.texture, detail: detail.texture, dispose: () => [color, detail].forEach((target) => target.dispose()) };
}

/** Wspólne uniformy: puste, dopóki Stage nie wypali faktur. Bez karty graficznej (testy) tak zostaje. */
export const maps = {
  surfaceColor: { value: null as THREE.Texture | null },
  surfaceDetail: { value: null as THREE.Texture | null },
  groundColor: { value: null as THREE.Texture | null },
  groundDetail: { value: null as THREE.Texture | null },
};

let discard = () => {};

/** Wolno wołać ponownie w trakcie gry: materiały czytają faktury ze wspólnych uniformów. */
export function bakeMaps(renderer: THREE.WebGLRenderer, size: number): void {
  discard();
  const objects = bake(renderer, OBJECTS, SURFACES.length, size, size / 170);
  const grounds = bake(renderer, GROUND, GROUNDS.length, size * 2, size / 100);
  maps.surfaceColor.value = objects.color;
  maps.surfaceDetail.value = objects.detail;
  maps.groundColor.value = grounds.color;
  maps.groundDetail.value = grounds.detail;
  discard = () => [objects, grounds].forEach((baked) => baked.dispose());
}
