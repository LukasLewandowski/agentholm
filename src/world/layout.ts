import * as THREE from 'three';
import type { LocationId } from '../../shared/protocol.ts';

/** Plan obozu we współrzędnych biegunowych. Kąt 0 to +X, 90 to +Z (w stronę kamery). */
export const PLACE_RADIUS = 15;
/** Droga dookoła ogniska, którą chodzą wszyscy. */
export const ROAD_RADIUS = 6.6;
/** W tym promieniu teren jest płaski. */
export const FLAT_RADIUS = 22;

const DEG = Math.PI / 180;
export const PLACE_ANGLE: Record<LocationId, number> = {
  tavern: -90 * DEG,
  library: -162 * DEG,
  forge: -18 * DEG,
  arena: 126 * DEG,
  portal: 54 * DEG,
};

export const polar = (radius: number, angle: number) =>
  new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);

/** Punkt w układzie miejsca (x w bok, z w stronę ogniska) przeliczony na świat. */
export function localTo(id: LocationId, x: number, z: number): THREE.Vector3 {
  const angle = PLACE_ANGLE[id];
  return polar(PLACE_RADIUS - z, angle).add(new THREE.Vector3(-Math.sin(angle) * x, 0, Math.cos(angle) * x));
}

/** Tablica wypraw przy drodze, niedaleko miejsca, w którym gracz zaczyna. */
export const BOARD = { at: new THREE.Vector3(-1.9, 0, 10.9), turn: 0.32 };
export const SIGNPOST = polar(8.2, Math.PI / 2);
/** Słupy latarni wokół placu, w połowie drogi między miejscami. */
export const LAMP_POSTS = Array.from({ length: 5 }, (_, i) => polar(8.5, -Math.PI / 2 + Math.PI / 5 + (i * Math.PI * 2) / 5));
const facingFire = (at: THREE.Vector3, twist: number) => ({ at, turn: Math.atan2(-at.x, -at.z) + twist });
/** Namioty i wóz karawany stoją na trawie między miejscami pracy, wejściem do ognia. */
export const CAMP = {
  tents: [facingFire(polar(13.2, 9 * DEG), 0.3), facingFire(polar(14, 27 * DEG), -0.25)] as const,
  pavilion: facingFire(polar(12.7, -54 * DEG), 0.1),
  wagon: facingFire(polar(12.6, 170 * DEG), Math.PI / 2 - 0.3),
};
interface Pillar { center: THREE.Vector3; radius: number }
const inPlace = ([id, x, z, radius]: readonly [LocationId, number, number, number]): Pillar => ({ center: localTo(id, x, z), radius });
/** Wieża, kuźnia, karczma i portal. Sięgają wyżej niż kamera, która idzie za plecami gracza. */
const BUILDINGS = ([['library', 0, -1.1, 2.6], ['forge', 0, -3.2, 3.2], ['forge', 0, -0.6, 1.5], ['tavern', 0, -2.6, 4], ['portal', 0, -1.7, 2]] as const).map(inPlace);
/** To, przez co się nie przechodzi: ognisko, domy i sprzęty. Drogi do miejsc pracy zostają wolne. */
const OBSTACLES: Pillar[] = [
  { center: new THREE.Vector3(), radius: 1.5 },
  { center: SIGNPOST, radius: 0.15 },
  ...LAMP_POSTS.map((center) => ({ center, radius: 0.1 })),
  ...CAMP.tents.map(({ at }) => ({ center: at, radius: 1.75 })),
  // Między namiotami jest za ciasno, żeby przejść.
  { center: CAMP.tents[0].at.clone().lerp(CAMP.tents[1].at, 0.5), radius: 1.3 },
  { center: CAMP.pavilion.at, radius: 2.1 },
  ...[-1.9, -0.7, 0.7].map((x) => ({ center: CAMP.wagon.at.clone().add(new THREE.Vector3(Math.cos(CAMP.wagon.turn) * x, 0, -Math.sin(CAMP.wagon.turn) * x)), radius: 0.95 })),
  ...[-0.6, 0.6].map((x) => ({ center: BOARD.at.clone().add(new THREE.Vector3(Math.cos(BOARD.turn) * x, 0, -Math.sin(BOARD.turn) * x)), radius: 0.4 })),
  ...BUILDINGS,
  ...([
    ['library', 0, 2.6, 1.05], ['library', -3.4, 4.6, 0.15], ['library', 3.4, 4.6, 0.15],
    ['forge', -2.05, 2.3, 0.45], ['forge', 2.05, 2.3, 0.45], ['forge', -4.2, 0.9, 0.7], ['forge', 4.4, 1.2, 0.8],
    ['arena', -2.5, -1, 0.35], ['arena', 2.5, -1, 0.35], ['arena', 0, -2.5, 0.35], ['arena', -1.95, 4.65, 0.45], ['arena', 1.95, 4.65, 0.45],
    ['portal', -3.6, -0.4, 0.4], ['portal', 3.6, -0.4, 0.4],
  ] as const).map(inPlace),
];
/** Coś, co staje dopiero przy budowie sceny albo rozwoju obozu i przez co też się nie przechodzi. */
export const block = (center: THREE.Vector3, radius: number): void => void OBSTACLES.push({ center, radius });
/** Dalej zaczyna się las. */
const WALK_RADIUS = 18;

/** Palisada areny: pierścień z jedną bramą, od strony ogniska. */
const RING = { center: polar(PLACE_RADIUS, PLACE_ANGLE.arena), radius: 5.05, half: 0.3, gate: 1.5 };
const GATE = PLACE_ANGLE.arena + Math.PI;
const inRing = (p: THREE.Vector3) => Math.hypot(p.x - RING.center.x, p.z - RING.center.z) < RING.radius;

/** Obejście areny: tędy mija się słupy bramy. */
const BYPASS = 6.6;

/**
 * Dokąd iść teraz, żeby dojść do celu. Kto stoi po drugiej stronie palisady, idzie przez bramę.
 * Kto ma arenę po drodze, mija ją od strony ogniska, bo z tyłu jest już las.
 */
export function wayTo(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 {
  const inside = inRing(from);
  const [dx, dz] = [from.x - RING.center.x, from.z - RING.center.z];
  if (inside === inRing(to)) {
    if (inside || !crossesRing(from, to)) return to;
    const here = Math.atan2(dz, dx);
    const there = Math.atan2(to.z - RING.center.z, to.x - RING.center.x);
    const side = angleDelta(GATE, there) > angleDelta(GATE, here) ? 1 : -1;
    return polar(BYPASS + 0.4, here + side * (Math.acos(Math.min(1, BYPASS / Math.hypot(dx, dz))) + 0.3)).add(RING.center);
  }
  const [gx, gz] = [Math.cos(GATE), Math.sin(GATE)];
  const [along, aside] = [dx * gx + dz * gz, Math.abs(dx * gz - dz * gx)];
  const before = inside ? -1.9 : 1.9;
  // W świetle bramy idzie już prosto na drugą stronę, a wcześniej ustawia się na jej wprost.
  const through = aside < 0.6 && Math.abs(along - RING.radius) < 2.2;
  return RING.center.clone().add(new THREE.Vector3(gx, 0, gz).multiplyScalar(RING.radius + (through ? -before : before)));
}

/** Czy prosta droga zahacza o wnętrze areny. */
function crossesRing(from: THREE.Vector3, to: THREE.Vector3): boolean {
  const [x, z] = [to.x - from.x, to.z - from.z];
  const u = ((RING.center.x - from.x) * x + (RING.center.z - from.z) * z) / (x * x + z * z || 1);
  return inRing(from.clone().lerp(to, THREE.MathUtils.clamp(u, 0, 1)));
}

/** Wypycha idącego z murów i pilnuje, żeby nie wyszedł z obozu. Ślizga się po ścianie, zamiast stawać. */
export function keepClear(position: THREE.Vector3, girth = 0.6): void {
  const r = Math.hypot(position.x, position.z);
  if (r > WALK_RADIUS) position.multiplyScalar(WALK_RADIUS / r);
  // Między dwiema bliskimi bryłami wypchnięcie z jednej wpycha w drugą, więc powtarzamy, aż się ustali.
  for (let pass = 0; pass < 24; pass++) {
    let moved = false;
    for (const { center, radius } of OBSTACLES) moved = shove(position, center, radius + girth) || moved;
    if (!fence(position, girth) && !moved) return;
  }
}

/** Czy z `from` da się podejść do `to` prosto, bez ocierania się o mury. */
export function isOpen(from: THREE.Vector3, to: THREE.Vector3, girth = 0.6): boolean {
  const steps = Math.ceil(from.distanceTo(to) / 0.4);
  // Ostatnie kroki się nie liczą: cel sam może stać tuż przy ścianie.
  for (let i = 0; i < steps - 4; i++) {
    const wanted = from.clone().lerp(to, i / steps);
    const real = wanted.clone();
    keepClear(real, girth);
    if (real.distanceTo(wanted) > 0.05) return false;
  }
  return true;
}

/** Tyle miejsca zostaje między kamerą a ścianą. Mniej niż od ściany do idącego, więc kamera zawsze mieści się między nimi. */
const LENS = 0.45;
/** Dom, który jest o tyle radianów od linii kamery, już ją przyciąga. Dzięki temu przy obrocie nie skacze, gdy znajdzie się za plecami. */
const WARY = 0.35;
/** Dalej rosną gęste drzewa. */
const THICKET = 21.5;

/** Jak daleko od `from`, patrząc w stronę `yaw`, może stanąć kamera, zanim wejdzie w dom albo w las. Najwyżej `far`. */
export function roomFor(from: THREE.Vector3, yaw: number, far: number): number {
  const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
  const out = from.x * dx + from.z * dz;
  let room = Math.min(far, Math.sqrt(Math.max(out ** 2 + THICKET ** 2 - from.x ** 2 - from.z ** 2, 0)) - out);
  for (const { center, radius } of BUILDINGS) {
    const [x, z] = [center.x - from.x, center.z - from.z];
    const along = x * dx + z * dz;
    if (along <= 0) continue;
    const [aside, wall] = [Math.abs(x * dz - z * dx), radius + LENS];
    if (aside < wall) room = Math.min(room, Math.max(along - Math.sqrt(wall ** 2 - aside ** 2), 0));
    else if (along < far) room = Math.min(room, THREE.MathUtils.lerp(along, far, THREE.MathUtils.smoothstep((aside - wall) / (along * WARY), 0, 1)));
  }
  return room;
}

/** Zatrzymuje na palisadzie po tej stronie, z której ktoś idzie. */
function fence(position: THREE.Vector3, girth: number): boolean {
  const [dx, dz] = [position.x - RING.center.x, position.z - RING.center.z];
  if (Math.abs(angleDelta(GATE, Math.atan2(dz, dx))) * RING.radius < RING.gate) return false;
  const distance = Math.hypot(dx, dz);
  if (distance >= RING.radius) return shove(position, RING.center, RING.radius + RING.half + girth);
  const inner = RING.radius - RING.half - girth;
  if (distance <= inner + 0.001) return false;
  pushOut(position, RING.center, inner, distance);
  return true;
}

/** Stawia na okręgu, w kierunku, w którym ktoś już stoi. */
function pushOut(position: THREE.Vector3, center: THREE.Vector3, radius: number, distance: number): void {
  if (distance > 0.001) position.set(center.x + ((position.x - center.x) / distance) * radius, position.y, center.z + ((position.z - center.z) / distance) * radius);
  else position.x = center.x + radius;
}

/** Zwraca true, gdy trzeba było przesunąć. */
function shove(position: THREE.Vector3, center: THREE.Vector3, min: number): boolean {
  const distance = Math.hypot(position.x - center.x, position.z - center.z);
  if (distance >= min - 0.001) return false;
  pushOut(position, center, min, distance);
  if (Math.hypot(position.x, position.z) <= WALK_RADIUS) return true;
  // Mur wystaje za granicę. Cofnięcie do niej wepchnęłoby w ścianę, więc stajemy tam, gdzie się stykają.
  const far = center.length();
  const angle = Math.atan2(center.z, center.x);
  const spread = Math.acos((far ** 2 + WALK_RADIUS ** 2 - min ** 2) / (2 * far * WALK_RADIUS));
  const side = angleDelta(angle, Math.atan2(position.z, position.x)) < 0 ? -1 : 1;
  position.copy(polar(WALK_RADIUS, angle + side * spread));
  return true;
}

export const LAKE = { center: polar(24.5, 162 * DEG), radius: 6 };

export function angleDelta(from: number, to: number): number {
  return ((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
}
