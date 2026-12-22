import * as THREE from 'three';

/** Kolor mgły i horyzontu. Wszystko w oddali rozpływa się właśnie w nim. */
export const HORIZON = '#524f4f';

/** Burzowe niebo o zmierzchu: ołowiane chmury i wąski pas dogasającego światła. */
export function createSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color('#161b26') },
      cloud: { value: new THREE.Color('#3b3f49') },
      horizon: { value: new THREE.Color(HORIZON) },
      sunDirection: { value: new THREE.Vector3(-30, 5, -26).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, cloud, horizon, sunDirection;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += noise(p) * a; p = p * 2.07 + 3.1; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec2 q = d.xz / (h + 0.16);
        float c = fbm(q * 1.15 + fbm(q * 0.7) * 1.4);
        vec3 col = mix(horizon, mix(zenith, cloud, smoothstep(0.32, 0.72, c)), smoothstep(0.1, 0.46, h));
        float s = max(dot(d, sunDirection), 0.0);
        float band = smoothstep(0.4, 0.04, h);
        col += vec3(0.78, 0.36, 0.13) * (pow(s, 5.0) * 0.32 * band + pow(s, 40.0) * 0.2) * (1.15 - c * 0.7);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), material);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}
