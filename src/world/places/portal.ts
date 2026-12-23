import * as THREE from 'three';
import { Kit, ball, box, cone, cyl, horn } from '../kit.ts';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from '../render/frame.ts';
import { type Fx, type Place, rand, site, slotsAt, vec } from './place.ts';

const VOID = '#3fc48e';

/** Portal przywołań: tędy przychodzą i odchodzą wszyscy, tu bohater wzywa subagentów. */
export function createPortal(fx: Fx): Place & { doorway: THREE.Vector3 } {
  const group = site('portal');
  const kit = new Kit(101);
  const stone = '#3d3f42';
  const z = -1.7;
  const [R, base] = [1.95, 1.7];

  kit.add(cyl(3.1, 3.4, 0.24, 9), '#2f3133', { at: [0, 0.12, z] });
  kit.add(cyl(2.5, 2.8, 0.24, 9), '#3a3c3e', { at: [0, 0.34, z] });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      kit.add(box(0.78, 0.42, 1), stone, { at: [s * (R + 0.02 + kit.random() * 0.08), 0.66 + i * 0.43, z], rot: [0, (kit.random() - 0.5) * 0.14, 0], jitter: 0.12 });
    }
    // Kamienne rogi wyrastające z łuku.
    kit.add(horn([[s * 1.95, 2.7, z], [s * 3, 3.3, z], [s * 3.25, 4.7, z + 0.1], [s * 2.6, 5.7, z + 0.2]], 0.42), '#2f3032', { shade: 0.3 });
    kit.add(horn([[s * 1.3, 3.9, z], [s * 1.9, 4.7, z], [s * 1.6, 5.8, z]], 0.26), '#2f3032', { shade: 0.3 });
  }
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    kit.add(box(0.62 + kit.random() * 0.1, 0.6, 1), stone, {
      at: [Math.cos(a) * R, base + 0.6 + Math.sin(a) * R, z], rot: [0, 0, a - Math.PI / 2], shade: 0.2, jitter: 0.12,
    });
    if (i % 2) for (const face of [-1, 1]) {
      // Wyryte runy.
      const at: [number, number, number] = [Math.cos(a) * R, base + 0.6 + Math.sin(a) * R, z + face * 0.51];
      kit.add(box(0.05, 0.34, 0.03), VOID, { at, rot: [0, 0, a - Math.PI / 2], finish: 'glow', power: 1.6 });
      kit.add(box(0.05, 0.2, 0.03), VOID, { at, rot: [0, 0, a - Math.PI / 2 + (i % 4 ? 0.9 : -0.9)], finish: 'glow', power: 1.6 });
    }
  }
  // Wielka czaszka w kluczu łuku, z obu stron.
  for (const f of [-1, 1]) {
    const y = base + 0.75 + R;
    kit.add(ball(0.36, 14), '#5b5443', { at: [0, y + 0.1, z + f * 0.42], scale: [0.92, 1, 0.9], finish: 'smooth', shade: 0.4 });
    kit.add(box(0.38, 0.2, 0.28), '#4d4738', { at: [0, y - 0.28, z + f * 0.58], shade: 0.4 });
    for (const s of [-1, 1]) {
      kit.add(ball(0.11, 10), '#060606', { at: [s * 0.14, y + 0.05, z + f * 0.68], finish: 'smooth', shade: 0 });
      kit.add(ball(0.045, 8), VOID, { at: [s * 0.14, y + 0.05, z + f * 0.77], finish: 'glow', power: 3 });
    }
    kit.add(cone(0.06, 0.14, 3), '#060606', { at: [0, y - 0.1, z + f * 0.74], shade: 0 });
  }
  // Pochylone monolity po bokach.
  for (const [x, oz, h, tilt] of [[-3.6, -0.4, 2.5, 0.08], [3.6, -0.4, 2.2, -0.1], [-3, -3.8, 1.7, 0.16], [3, -3.8, 1.9, -0.05]] as const) {
    kit.add(cyl(0.2, 0.44, h, 5), '#323436', { at: [x, h / 2, oz], rot: [tilt, x, tilt], shade: 0.4 });
    kit.add(box(0.04, 0.5, 0.03), VOID, { at: [x, h * 0.55, oz + 0.33], rot: [tilt, 0, tilt], finish: 'glow', power: 1.3 });
    kit.add(box(0.04, 0.24, 0.03), VOID, { at: [x + 0.04, h * 0.6, oz + 0.33], rot: [tilt, 0, 0.9], finish: 'glow', power: 1.3 });
  }
  group.add(kit.build());

  const vortex = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { ...sceneUniforms(), noiseMap: frame.noise, time: { value: 0 }, power: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vP; varying vec3 vView;
      void main() { vP = position.xy; vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv; }`,
    // Lej wciągający przestrzeń: warstwy coraz głębiej, a przez brzeg widać zagięte tło.
    fragmentShader: /* glsl */ `
      ${SCENE_GLSL}
      uniform sampler2D noiseMap; uniform float time, power; varying vec2 vP; varying vec3 vView;
      void main() {
        float seen = softness(vView.z, 0.12);
        if (seen <= 0.0) discard;
        float r = length(vP) / 1.72, a = atan(vP.y, vP.x);
        vec3 c = vec3(0.0);
        float veil = 0.0;
        for (int i = 0; i < 4; i++) {
          float k = float(i), depth = 1.0 + k * 0.55, twist = a / 6.2831853 + (0.32 + 0.1 * k) * log(r * depth + 0.09) + time * (0.05 + 0.022 * k);
          float arms = wound(noiseMap, vec2(twist, log(r + 0.05) * 0.16 * depth + time * (0.05 + 0.02 * k) + k * 0.31)).r;
          float fine = wound(noiseMap, vec2(twist * 3.0, log(r + 0.05) * 0.5 - time * 0.09 + k * 0.17)).g;
          float line = smoothstep(0.5, 0.86, arms * 0.7 + fine * 0.38);
          c += mix(vec3(0.03, 0.42, 0.29), vec3(0.08, 0.32, 0.52), k / 3.0) * line * (1.15 - k * 0.22);
          veil += line * 0.3;
        }
        c *= smoothstep(0.02, 0.42, r) * 0.9 + 0.1;
        c += vec3(0.5, 1.5, 1.05) * pow(smoothstep(0.62, 0.0, r), 2.0) * (0.22 + power * 1.8);
        float rim = smoothstep(0.72, 0.97, r) * smoothstep(1.03, 0.98, r), flicker = wound(noiseMap, vec2(a / 6.2831853 * 3.0, time * 0.21)).g;
        c += vec3(0.16, 1.05, 0.7) * rim * (0.5 + flicker * 1.6) * (1.0 + power);
        vec2 pull = -normalize(vP + 1e-4) * (0.012 + 0.03 * r) * smoothstep(1.0, 0.6, r);
        vec3 bent = sceneAt(gl_FragCoord.xy / resolution + pull) * vec3(0.2, 0.42, 0.36);
        float dense = clamp(0.62 + veil + power * 0.3 - rim * 0.2, 0.0, 1.0);
        gl_FragColor = vec4(mix(bent, vec3(0.0), dense) + c * (0.85 + power), smoothstep(1.02, 0.95, r) * seen);
      }`,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.76, 56), vortex);
  disc.layers.set(FX_LAYER);
  disc.position.set(0, base + 0.6, z);
  group.add(disc);

  const light = new THREE.PointLight(VOID, 24, 13, 1.7);
  light.position.set(0, 2.2, z + 1.6);
  group.add(light);

  const doorway = group.localToWorld(vec(0, 0, z + 0.4));
  const center = group.localToWorld(vec(0, base + 0.6, z));
  let surge = 0;
  let due = 0;

  return {
    group,
    light,
    doorway,
    // Najpierw strona +X: z domyślnej kamery nie zasłania jej łuk.
    slots: slotsAt(group, [
      [3.7, 1.5, 0, -1.7], [4.5, 3.6, 0, -1.7], [2.4, 4.2, 0, -1.7], [-3.7, 1.5, 0, -1.7], [-2.4, 4.2, 0, -1.7], [-4.5, 3.6, 0, -1.7],
    ]),
    update(dt, _t, busy) {
      surge = THREE.MathUtils.damp(surge, Math.min(busy, 2) * 0.3, 1.8, dt);
      vortex.uniforms.time!.value += dt * (1 + surge);
      vortex.uniforms.power!.value = surge;
      light.intensity = 22 + surge * 50;
      due += dt * (5 + surge * 40);
      while (due > 1) {
        due--;
        const a = Math.random() * 6.28;
        const local = vec(Math.cos(a) * 1.7, base + 0.6 + Math.sin(a) * 1.7, z);
        const position = group.localToWorld(local);
        fx.glow.emit({
          position, velocity: center.clone().sub(position).multiplyScalar(0.55).add(vec(rand(-0.5, 0.5), rand(-0.2, 0.6), rand(-0.5, 0.5))),
          color: VOID, size: rand(0.05, 0.15), life: rand(0.8, 1.6), power: 1.8,
        });
      }
    },
    strike() {
      surge = 1.3;
    },
  };
}
