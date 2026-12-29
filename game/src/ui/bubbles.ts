/** Prostokąt na ekranie, w pikselach. */
export interface Box { left: number; top: number; width: number; height: number }

/** Dymek, który chce wisieć nad punktem `x`, `y`. `last`: o ile był odsunięty klatkę temu. */
export interface Wish { id: string; x: number; y: number; width: number; height: number; rank: number; last: { x: number; y: number } | null }

const GAP = 6;
/** Dalej od głowy nie wiadomo już, kto mówi. */
const REACH = 240;
/** Dymek niżej zasłania tego, kto mówi, więc woli iść w bok albo w górę. */
const DOWN = 2;
/** Tyle drogi warto nadłożyć, żeby nie zasłonić czyjegoś imienia. */
const OVER_NAME = 60;
/** Trzyma dymek po tej stronie, po której już wisi, gdy inna jest tylko trochę bliżej. */
const HABIT = 0.4;

const right = (box: Box) => box.left + box.width;
const bottom = (box: Box) => box.top + box.height;
export const overlap = (a: Box, b: Box, gap = 0): boolean => a.left < right(b) + gap && b.left < right(a) + gap && a.top < bottom(b) + gap && b.top < bottom(a) + gap;

/**
 * Rozkłada dymki tak, żeby każdy pokazany dało się przeczytać: żaden nie leży na innym, na `walls` ani poza `area`.
 * Na `soft` (imiona) wchodzą tylko wtedy, gdy obok jest ciasno. Kogo nie ma gdzie powiesić, tego w wyniku nie ma.
 * Najlepsze miejsce zawsze dotyka celu albo krawędzi czegoś, co je zajmuje, więc wystarczy sprawdzić te krawędzie.
 */
export function arrange(wishes: Wish[], area: Box, walls: Box[], soft: Box[] = []): Map<string, Box> {
  const placed = new Map<string, Box>();
  const taken = [...walls];
  for (const { id, x, y, width, height, last } of wishes.toSorted((a, b) => a.rank - b.rank)) {
    const ideal = { left: x - width / 2, top: y - height };
    const inside = { left: clamp(ideal.left, area.left, right(area) - width), top: clamp(ideal.top, area.top, bottom(area) - height) };
    const edges = [...taken, ...soft];
    const lefts = [inside.left, ...edges.flatMap((box) => [box.left - GAP - width, right(box) + GAP])]
      .filter((left) => left >= area.left && left + width <= right(area) && Math.abs(left - ideal.left) <= REACH);
    const tops = [inside.top, ...edges.flatMap((box) => [box.top - GAP - height, bottom(box) + GAP])]
      .filter((top) => top >= area.top && top + height <= bottom(area) && Math.abs(top - ideal.top) <= REACH);
    let best: Box | null = null;
    let least = Infinity;
    for (const left of lefts) {
      for (const top of tops) {
        const [dx, dy] = [left - ideal.left, top - ideal.top];
        let cost = Math.abs(dx) + (dy > 0 ? dy * DOWN : -dy) + (last ? HABIT * (Math.abs(dx - last.x) + Math.abs(dy - last.y)) : 0);
        if (cost >= least) continue;
        const box = { left, top, width, height };
        if (taken.some((other) => overlap(box, other, GAP - 0.5))) continue;
        for (const name of soft) if (overlap(box, name)) cost += OVER_NAME;
        if (cost >= least) continue;
        [best, least] = [box, cost];
      }
    }
    if (!best) continue;
    placed.set(id, best);
    taken.push(best);
  }
  return placed;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
