import * as THREE from 'three';
import { fbm, makeNoise } from '../noise.ts';

/** Drobne światła (latarnie, okna) liczone wprost w shaderach, bo dziesiątki PointLight są za drogie. */
export const LAMPS = 16;
/** Tyle postaci naraz ugniata trawę. */
export const WALKERS = 8;

/** Warstwa rysowana po oświetleniu i mgle: ogień, dym, magia, woda. Zna głębię i kolor sceny. */
export const FX_LAYER = 1;
/** Co rzuca cień w blasku ogniska. Cień światła punktowego to sześć widoków sceny, więc las się nie liczy. */
export const HEARTH_LAYER = 2;

const NOISE = 256;

/**
 * Uniformy wspólne dla wszystkich shaderów sceny. Materiały trzymają te same obiekty,
 * więc wystarczy ustawić wartość raz na klatkę.
 */
export const frame = {
  time: { value: 0 },
  /** xz: kierunek wiatru, y: siła (1 to zwykły wietrzyk, 3 to burza). */
  wind: { value: new THREE.Vector3(0.9, 1, 0.42) },
  /** Mokra ziemia i dachy, 0..1. */
  wet: { value: 0 },
  /** Mnożnik latarni i okien: w dzień prawie gasną. */
  lampPower: { value: 1 },
  lampAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 1)) },
  lampColor: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) },
  walkers: { value: Array.from({ length: WALKERS }, () => new THREE.Vector3(0, -99, 0)) },
  /** Bohater w układzie świata; w to promień, w którym prześwituje to, co go zasłania. Zero to wyłącza. */
  hero: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** Co stoi bliżej kamery niż tyle metrów, też prześwituje. x: postacie i liście, y: budowle. Zero to wyłącza. */
  veil: { value: new THREE.Vector2(0, 0) },
  noise: { value: null as THREE.Texture | null },
  sceneColor: { value: null as THREE.Texture | null },
  sceneDepth: { value: null as THREE.Texture | null },
  /** rgb: światło rozproszone w powietrzu, a: ile sceny przez nie widać. */
  sceneFog: { value: null as THREE.Texture | null },
  resolution: { value: new THREE.Vector2(1, 1) },
  clip: { value: new THREE.Vector2(1, 260) },
  sunDirection: { value: new THREE.Vector3(0, 1, 0) },
  sunColor: { value: new THREE.Color(1, 1, 1) },
  skyColor: { value: new THREE.Color(0.1, 0.12, 0.16) },
  /** Barwy nieba do odbić w wodzie. */
  zenith: { value: new THREE.Color(0.02, 0.04, 0.1) },
  horizon: { value: new THREE.Color(0.2, 0.15, 0.13) },
};

let lamps = 0;

/** Dodaje stałe światełko. Zwraca funkcję, która zmienia jego jasność, np. przy migotaniu. */
export function addLamp(at: THREE.Vector3, color: THREE.ColorRepresentation, power: number, reach: number): (k: number) => void {
  const index = lamps++ % LAMPS;
  const base = new THREE.Color(color).multiplyScalar(power);
  frame.lampAt.value[index]!.set(at.x, at.y, at.z, reach);
  const slot = frame.lampColor.value[index]!;
  const set = (k: number) => { slot.set(base.r * k, base.g * k, base.b * k); };
  set(1);
  return set;
}

/** Kafelkowany szum, z którego korzystają chmury, mgła, wiatr i plamy. R i G: fbm, B: komórki, A: ziarno. */
export function noiseTexture(): THREE.DataTexture {
  const data = new Uint8Array(NOISE * NOISE * 4);
  const sources = [makeNoise(3), makeNoise(5), makeNoise(8)] as const;
  const random = makeNoise(13);
  // Kafelkowanie: mieszamy cztery przesunięte próbki, które na krawędziach schodzą się same ze sobą.
  const tiled = (source: (x: number, y: number) => number, x: number, y: number, cells: number) => {
    const [u, v] = [x / NOISE, y / NOISE];
    const at = (a: number, b: number) => fbm(source, (u + a) * cells, (v + b) * cells, 5);
    return (at(0, 0) * (1 - u) + at(-1, 0) * u) * (1 - v) + (at(0, -1) * (1 - u) + at(-1, -1) * u) * v;
  };
  const stretch = (n: number) => THREE.MathUtils.clamp((n - 0.5) * 2.1 + 0.5, 0, 1) * 255;
  for (let y = 0; y < NOISE; y++) {
    for (let x = 0; x < NOISE; x++) {
      const o = (y * NOISE + x) * 4;
      data[o] = stretch(tiled(sources[0], x, y, 5));
      data[o + 1] = stretch(tiled(sources[1], x, y, 11));
      data[o + 2] = stretch(tiled(sources[2], x, y, 24));
      data[o + 3] = random(x * 7.31, y * 9.17) * 255;
    }
  }
  const texture = new THREE.DataTexture(data, NOISE, NOISE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** GLSL: liniowa głębia sceny za efektem i miękkie zanikanie tam, gdzie efekt wchodzi w bryłę. */
export const SCENE_GLSL = /* glsl */ `
  uniform sampler2D sceneDepth;
  uniform vec2 resolution, clip;
  float sceneDistance(vec2 uv) {
    float d = texture2D(sceneDepth, uv).r;
    return clip.x * clip.y / (clip.y - d * (clip.y - clip.x));
  }
  uniform sampler2D sceneColor, sceneFog;
  // Obraz sceny razem z mgłą, taki jak na ekranie.
  vec3 sceneAt(vec2 uv) { vec4 fog = texture2D(sceneFog, uv); return texture2D(sceneColor, uv).rgb * fog.a + fog.rgb; }
  float softness(float viewZ, float range) {
    return clamp((sceneDistance(gl_FragCoord.xy / resolution) + viewZ) / range, 0.0, 1.0);
  }
  // Faktura zawinięta wokół środka. Na styku kąt skacze o pełny obrót, przez co GPU sięga
  // tam po najmniejszą mipmapę i rysuje przerywaną kreskę, więc skok odejmujemy.
  vec4 wound(sampler2D map, vec2 uv) {
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    return textureGrad(map, uv, dx - round(dx), dy - round(dy));
  }`;

export const sceneUniforms = () => ({
  sceneDepth: frame.sceneDepth, sceneColor: frame.sceneColor, sceneFog: frame.sceneFog, resolution: frame.resolution, clip: frame.clip,
});
