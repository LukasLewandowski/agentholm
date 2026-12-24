import * as THREE from 'three';

const { lerp, smoothstep, clamp } = THREE.MathUtils;

/** Najwięcej kroków jedną nogą na sekundę. Szybciej nogi zlewałyby się w plamę, więc wydłuża się krok. */
const FASTEST = 2.3;

export interface Stride {
  /** 0 to spokojny chód, 1 to bieg z fazą lotu. */
  run: number;
  /** Jaką część cyklu stopa stoi na ziemi. */
  duty: number;
  /** Droga, jaką stopa cofa się pod ciałem, gdy stoi. Tyle samo przebywa w tym czasie postać, więc nic się nie ślizga. */
  contact: number;
  /** Cykle na sekundę. */
  pace: number;
}

/** Krok dobrany do prędkości i długości nogi, tak jak u prawdziwych zwierząt: liczy się ich stosunek, a nie sama prędkość. */
export function strideFor(speed: number, leg: number): Stride {
  const ratio = speed / Math.sqrt(6.4 * leg);
  const run = smoothstep(ratio, 0.55, 1.25);
  const duty = lerp(0.62, 0.36, run);
  let contact = leg * lerp(0.35, 1.12, clamp(ratio, 0, 1));
  const pace = Math.min((speed * duty) / contact, FASTEST);
  if (pace === FASTEST) contact = Math.min((speed * duty) / pace, leg * 1.35);
  return { run, duty, contact, pace };
}

export interface Step { along: number; lift: number; pitch: number }

/** Gdzie jest stopa w danej chwili cyklu. 0 to dotknięcie ziemi piętą. */
export function stepAt(phase: number, { run, duty, contact }: Stride, leg: number, out: Step): Step {
  const q = phase - Math.floor(phase);
  const toeOff = lerp(0.45, 0.8, run);
  if (q < duty) {
    const u = q / duty;
    out.along = contact * (0.5 - u);
    // Pięta, cała stopa, palce.
    out.pitch = -0.28 * (1 - smoothstep(u, 0, 0.22)) * (1 - run * 0.6) + toeOff * smoothstep(u, 0.55, 1) ** 1.5;
    out.lift = Math.max(out.pitch, 0) * 0.13 * leg;
    return out;
  }
  const u = (q - duty) / (1 - duty);
  // Na obu końcach stopa ma już prędkość ziemi, więc nie szarpie przy stawianiu.
  const slope = -(contact / duty) * (1 - duty);
  const [u2, u3] = [u * u, u * u * u];
  out.along = contact * (3 * u2 - 2 * u3 - 0.5) + slope * (2 * u3 - 3 * u2 + u);
  out.lift = toeOff * 0.13 * leg * (1 - smoothstep(u, 0, 0.5)) + leg * lerp(0.1, 0.34, run) * Math.sin(Math.PI * u ** 0.72) ** 1.3;
  out.pitch = lerp(toeOff, -0.28 * (1 - run * 0.6), smoothstep(u, 0.15, 0.92)) + 0.35 * run * Math.sin(Math.PI * clamp(u * 1.6, 0, 1));
  return out;
}

const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

/**
 * Noga z dwóch kości: ustawia udo i podudzie tak, żeby kostka trafiła w `ankle` (w układzie rodzica, licząc od biodra).
 * Kolano zawsze zgina się do przodu.
 */
export function solveLeg(ankle: THREE.Vector3, upper: number, lower: number, thigh: THREE.Quaternion, shin: THREE.Quaternion): void {
  const reach = clamp(ankle.length(), (upper + lower) * 0.35, (upper + lower) * 0.9985);
  const hip = Math.acos(clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1));
  const knee = Math.PI - Math.acos(clamp((upper * upper + lower * lower - reach * reach) / (2 * upper * lower), -1, 1));
  const spread = Math.asin(clamp(ankle.x / Math.max(ankle.length(), 1e-4), -0.9, 0.9));
  thigh.setFromAxisAngle(X, Math.atan2(-ankle.z, -ankle.y)).multiply(new THREE.Quaternion().setFromAxisAngle(Z, spread)).multiply(new THREE.Quaternion().setFromAxisAngle(X, -hip));
  shin.setFromAxisAngle(X, knee);
}

/** Bark: najpierw obrót wzdłuż ramienia, potem uniesienie, odstawienie od ciała i na końcu zamach wokół pionu. */
export function aimArm(pitch: number, yaw: number, spread: number, twist: number, out: THREE.Quaternion): THREE.Quaternion {
  const next = new THREE.Quaternion();
  return out.setFromAxisAngle(Y, yaw).multiply(next.setFromAxisAngle(Z, spread)).multiply(next.setFromAxisAngle(X, pitch)).multiply(next.setFromAxisAngle(Y, twist));
}
