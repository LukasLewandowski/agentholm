import * as THREE from 'three';
import { frame } from './render/frame.ts';
import type { Look } from './render/look.ts';

/** Kopuła nieba: gradient, chmury podświetlone od słońca, gwiazdy, księżyc i zorza. */
export class Sky {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  /** Błyskawica rozświetla chmury od środka, 0..1. */
  readonly flash = { value: 0 };

  /** `plain`: bez tarczy słońca i gwiazd, do odbić (ostre punkty dawałyby w nich plamy). */
  constructor(plain = false) {
    const color = () => ({ value: new THREE.Color() });
    const number = () => ({ value: 0 });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(230, 40, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      defines: plain ? { PLAIN: 1 } : {},
      uniforms: {
        noiseMap: frame.noise, time: frame.time, sunDirection: frame.sunDirection, flash: this.flash,
        zenith: color(), horizon: color(), glow: color(), cloudLight: color(), cloudDark: color(), sun: color(),
        cover: number(), stars: number(), moon: number(), aurora: number(),
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
          gl_Position.z = gl_Position.w * 0.99999;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D noiseMap;
        uniform float time, cover, stars, moon, aurora, flash;
        uniform vec3 sunDirection, zenith, horizon, glow, cloudLight, cloudDark, sun;
        varying vec3 vDir;
        vec2 hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
        float cloudAt(vec2 q) {
          vec2 drift = vec2(time * 0.0016, time * 0.0007);
          float shape = texture2D(noiseMap, q * 0.055 + drift).r * 0.62 + texture2D(noiseMap, q * 0.17 - drift * 1.6).g * 0.38;
          return shape + (texture2D(noiseMap, q * 0.52 + drift * 3.0).b - 0.5) * 0.16;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0), s = max(dot(d, sunDirection), 0.0);
          vec3 col = mix(horizon, zenith, pow(smoothstep(0.0, 0.72, h), 0.55));
          float low = pow(1.0 - h, 5.0);
          col += glow * (pow(s, 3.0) * 0.3 * low + pow(s, 18.0) * 0.32 + pow(s, 120.0) * 0.5) * (1.0 - moon * 0.6);
          #ifndef PLAIN
            if (stars > 0.01) {
              vec3 a = abs(d);
              vec2 face = a.y > a.x && a.y > a.z ? d.xz / a.y : a.x > a.z ? d.yz / a.x : d.xy / a.z;
              float light = 0.0;
              for (int k = 0; k < 2; k++) {
                vec2 g = face * (k == 0 ? 46.0 : 105.0) + float(k) * 9.3, id = floor(g), r = hash(id);
                float size = k == 0 ? 0.055 : 0.075, near = length(fract(g) - 0.2 - r * 0.6);
                float twinkle = 0.65 + 0.35 * sin(time * (1.0 + r.x * 3.0) + r.y * 40.0);
                light += smoothstep(size, 0.0, near) * step(k == 0 ? 0.78 : 0.7, r.y) * twinkle * (k == 0 ? 2.6 : 0.9);
              }
              float band = texture2D(noiseMap, face * 0.35 + 0.2).r * smoothstep(0.5, 0.0, abs(dot(d, normalize(vec3(0.5, 0.45, 0.72)))));
              col += (vec3(0.8, 0.88, 1.0) * light + vec3(0.07, 0.085, 0.14) * band * band) * stars * smoothstep(0.02, 0.35, h);
            }
          #endif
          if (aurora > 0.01) {
            // Zasłony zorzy: kilka przekrojów pionowych wstęg nad północnym horyzontem.
            vec3 curtain = vec3(0.0);
            for (int k = 0; k < 7; k++) {
              float level = 0.55 + float(k) * 0.13;
              vec2 q = d.xz / (d.y + 0.12) * level;
              float wave = texture2D(noiseMap, q * 0.045 + vec2(time * 0.0022, 0.31)).r;
              float ray = texture2D(noiseMap, vec2(q.x * 0.3 + wave, 0.5) + time * 0.002).g;
              float line = smoothstep(0.075, 0.0, abs(wave - 0.5 + 0.06 * sin(q.x * 0.6 + time * 0.05)));
              curtain += mix(vec3(0.07, 0.62, 0.38), vec3(0.34, 0.16, 0.72), float(k) / 6.0) * line * (0.35 + ray) * (1.0 - float(k) * 0.11);
            }
            col += curtain * aurora * 0.2 * smoothstep(0.03, 0.28, h) * smoothstep(0.95, 0.4, h) * smoothstep(0.35, -0.5, d.z);
          }
          #ifndef PLAIN
            float disc = dot(d, sunDirection);
            if (moon > 0.01) {
              vec3 side = normalize(cross(sunDirection, vec3(0.0, 1.0, 0.0)));
              vec2 m = vec2(dot(d, side), dot(d, cross(side, sunDirection))) / 0.05;
              float r = length(m), face = smoothstep(1.0, 0.94, r) * step(0.0, disc);
              float sphere = sqrt(max(1.0 - r * r, 0.0));
              float maria = texture2D(noiseMap, m * 0.11 + 0.4).r * 0.65 + texture2D(noiseMap, m * 0.4).g * 0.35;
              float lit = smoothstep(-0.25, 0.5, dot(vec3(m, sphere), normalize(vec3(-0.5, 0.35, 0.75))));
              col = mix(col, vec3(1.9, 2.05, 2.3) * (0.42 + 0.8 * smoothstep(0.25, 0.75, maria)) * lit + zenith, face * moon);
            } else col += sun * smoothstep(0.9994, 0.9998, disc) * 14.0;
          #endif
          vec2 q = d.xz / (h + 0.14);
          float body = cloudAt(q), limit = 1.0 - cover * 0.86;
          float thick = smoothstep(limit - 0.08, limit + 0.26, body);
          vec2 toward = normalize(sunDirection.xz - d.xz * 0.6 + 0.0001) * 0.5;
          float shade = clamp(0.5 + (body - cloudAt(q + toward)) * 3.4, 0.0, 1.0);
          vec3 cloud = mix(cloudDark, cloudLight, shade * (1.0 - thick * 0.45)) + glow * pow(s, 9.0) * (1.0 - thick * 0.7) * 0.8;
          cloud += vec3(0.75, 0.85, 1.3) * flash * (0.35 + body) * 1.6;
          col = mix(col, cloud, thick * smoothstep(0.015, 0.2, h) * 0.94);
          col = mix(col, horizon * (1.0 + flash * 0.8), smoothstep(0.02, -0.12, d.y));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  apply(look: Look): void {
    for (const [name, uniform] of Object.entries(this.mesh.material.uniforms)) {
      const value = look[name as keyof Look];
      if (value instanceof THREE.Color) (uniform.value as THREE.Color).copy(value);
      else if (typeof value === 'number' && name !== 'time') uniform.value = value;
    }
  }
}
