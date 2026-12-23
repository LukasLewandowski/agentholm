import * as THREE from 'three';

/** Nastrój sceny: światło, niebo, mgła i barwy. Pory dnia i pogoda to tylko różne zestawy tych liczb. */
export interface Look {
  /** Kierunek do słońca albo księżyca: azymut (0 to +X, 90 to w stronę kamery) i wysokość, w stopniach. */
  azimuth: number;
  elevation: number;
  sun: THREE.Color;
  sunPower: number;
  zenith: THREE.Color;
  horizon: THREE.Color;
  glow: THREE.Color;
  cloudLight: THREE.Color;
  cloudDark: THREE.Color;
  cover: number;
  stars: number;
  moon: number;
  aurora: number;
  skyLight: THREE.Color;
  groundLight: THREE.Color;
  ambient: number;
  haze: THREE.Color;
  /** Gęstość powietrza w oddali i mgły przy ziemi. */
  air: number;
  mist: number;
  /** Siła smug światła. */
  shafts: number;
  exposure: number;
  saturation: number;
  contrast: number;
  shadowTint: THREE.Color;
  lightTint: THREE.Color;
  lamps: number;
}

export const DAYTIMES = ['dawn', 'day', 'dusk', 'night'] as const;
export type Daytime = (typeof DAYTIMES)[number];

type Raw = { [K in keyof Look]: Look[K] extends THREE.Color ? string : number };
const look = (raw: Raw): Look =>
  Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, typeof value === 'string' ? new THREE.Color(value) : value])) as unknown as Look;

export const LOOKS: Record<Daytime, Look> = {
  dawn: look({
    azimuth: -28, elevation: 17, sun: '#ffc795', sunPower: 4.4, zenith: '#3c639c', horizon: '#d8a893', glow: '#ff9d63', cloudLight: '#ffd0b4', cloudDark: '#5f6f94',
    cover: 0.46, stars: 0.08, moon: 0, aurora: 0, skyLight: '#8db0e6', groundLight: '#463a30', ambient: 1.15, haze: '#8fa0b4', air: 0.0034, mist: 0.03, shafts: 1.1,
    exposure: 1.02, saturation: 1.06, contrast: 1.04, shadowTint: '#e6eeff', lightTint: '#fff3e6', lamps: 0.6,
  }),
  day: look({
    azimuth: 158, elevation: 36, sun: '#ffe9cb', sunPower: 5.4, zenith: '#2a5c9c', horizon: '#a9c0d2', glow: '#ffe3b8', cloudLight: '#fff4e4', cloudDark: '#7787a0',
    cover: 0.5, stars: 0, moon: 0, aurora: 0, skyLight: '#a6c6f2', groundLight: '#544a39', ambient: 1.35, haze: '#8ea8bf', air: 0.0026, mist: 0.012, shafts: 0.7,
    exposure: 0.92, saturation: 1.05, contrast: 1.05, shadowTint: '#e9f0ff', lightTint: '#fffaf0', lamps: 0.14,
  }),
  dusk: look({
    azimuth: -148, elevation: 15, sun: '#ffa263', sunPower: 4.4, zenith: '#16305f', horizon: '#c07a5c', glow: '#ff7a34', cloudLight: '#f0936a', cloudDark: '#37406a',
    cover: 0.52, stars: 0.35, moon: 0, aurora: 0, skyLight: '#7ea2e2', groundLight: '#3a3334', ambient: 1.75, haze: '#3f587f', air: 0.0036, mist: 0.024, shafts: 1.15,
    exposure: 1.12, saturation: 1.06, contrast: 1.06, shadowTint: '#dbe7ff', lightTint: '#fff1df', lamps: 1,
  }),
  night: look({
    azimuth: -52, elevation: 38, sun: '#a4c2ff', sunPower: 2.3, zenith: '#060c1f', horizon: '#1c3558', glow: '#86a8ff', cloudLight: '#4a6496', cloudDark: '#0c1424',
    cover: 0.42, stars: 1, moon: 1, aurora: 0.85, skyLight: '#4d78c6', groundLight: '#1a2436', ambient: 1.4, haze: '#1c3357', air: 0.0036, mist: 0.03, shafts: 1.3,
    exposure: 1.3, saturation: 1.04, contrast: 1.06, shadowTint: '#d6e4ff', lightTint: '#fff2e2', lamps: 1.25,
  }),
};

export function copyLook(from: Look): Look {
  return Object.fromEntries(Object.entries(from).map(([key, value]) => [key, value instanceof THREE.Color ? value.clone() : value])) as unknown as Look;
}

/** Przejście między nastrojami. Słońce i księżyc stoją gdzie indziej, więc w połowie drogi światło gaśnie i zmienia stronę. */
export function mixLook(a: Look, b: Look, k: number, out: Look): Look {
  for (const key of Object.keys(out) as (keyof Look)[]) {
    const [from, to] = [a[key], b[key]];
    if (from instanceof THREE.Color) (out[key] as THREE.Color).lerpColors(from, to as THREE.Color, k);
    else (out as unknown as Record<string, number>)[key] = THREE.MathUtils.lerp(from as number, to as number, k);
  }
  if (Math.abs(a.azimuth - b.azimuth) > 1) {
    const near = k < 0.5 ? a : b;
    out.azimuth = near.azimuth;
    out.elevation = near.elevation;
    out.sunPower = near.sunPower * Math.abs(1 - 2 * k);
    out.sun.copy(near.sun);
  }
  return out;
}

/** Burza: chmury zasłaniają niebo, światło szarzeje, a mgła gęstnieje. */
export function stormy(look: Look, storm: number): void {
  if (storm <= 0) return;
  const lead = new THREE.Color('#5c6878').multiplyScalar(0.25 + look.sunPower * 0.11);
  look.cover = THREE.MathUtils.lerp(look.cover, 0.96, storm);
  look.sunPower *= 1 - 0.78 * storm;
  look.stars *= 1 - storm;
  look.aurora *= 1 - storm;
  look.moon *= 1 - 0.9 * storm;
  look.zenith.lerp(lead.clone().multiplyScalar(0.4), storm * 0.85);
  look.horizon.lerp(lead, storm * 0.8);
  look.cloudLight.lerp(lead, storm * 0.8);
  look.cloudDark.lerp(lead.clone().multiplyScalar(0.3), storm * 0.8);
  look.haze.lerp(lead, storm * 0.75);
  look.air *= 1 + storm * 0.9;
  look.mist *= 1 + storm * 0.7;
  look.saturation *= 1 - 0.16 * storm;
  look.lamps = THREE.MathUtils.lerp(look.lamps, Math.max(look.lamps, 0.9), storm);
}

/** Godzina na zegarze → dwie sąsiednie pory i miejsce między nimi. Zimą dzień jest krótszy, tak jak za oknem. */
export function daytimeAt(date: Date): [from: Daytime, to: Daytime, k: number] {
  const day = (date.getTime() - new Date(date.getFullYear(), 0, 1).getTime()) / 86_400_000;
  const half = 6.1 + 2.1 * Math.cos(((day - 172) / 365) * Math.PI * 2);
  const [rise, set] = [12.4 - half, 12.4 + half];
  const hour = date.getHours() + date.getMinutes() / 60;
  const stops: [number, Daytime][] = [
    [-24, 'night'], [rise - 1, 'night'], [rise, 'dawn'], [rise + 0.8, 'dawn'], [rise + 1.8, 'day'], [set - 1.6, 'day'], [set - 0.6, 'dusk'], [set + 0.5, 'dusk'], [set + 1.4, 'night'], [48, 'night'],
  ];
  const next = stops.findIndex(([at]) => at > hour);
  const [[from, a], [to, b]] = [stops[next - 1]!, stops[next]!];
  return [a, b, a === b ? 0 : (hour - from) / (to - from)];
}
