import * as THREE from 'three';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from './render/frame.ts';

let seeds = 0;

/**
 * Płomień na karcie zwróconej do kamery. Trzy warstwy języków w różnej głębi dają bryłę,
 * a kolor idzie po temperaturze: czerwień na brzegach, biel u nasady.
 */
export function createFire(at: THREE.Vector3, width: number, height: number, tint: THREE.ColorRepresentation = '#ff7a22'): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), Math.max(width, height));
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
    uniforms: {
      ...sceneUniforms(), time: frame.time, noiseMap: frame.noise, wind: frame.wind, size: { value: new THREE.Vector2(width, height) },
      tint: { value: new THREE.Color(tint) }, seed: { value: seeds++ * 0.37 },
    },
    vertexShader: /* glsl */ `
      uniform vec2 size; uniform vec3 wind;
      varying vec2 vP; varying float vViewZ;
      void main() {
        vP = vec2(position.x * 2.0, position.y);
        vec3 base = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 toEye = cameraPosition - base;
        vec3 side = normalize(vec3(toEye.z, 0.0, -toEye.x));
        vec3 at = base + side * position.x * size.x + vec3(0.0, position.y * size.y, 0.0) + vec3(wind.x, 0.0, wind.z) * position.y * position.y * size.y * 0.13 * wind.y;
        vec4 mv = viewMatrix * vec4(at, 1.0);
        vViewZ = mv.z + size.x * 0.3;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${SCENE_GLSL}
      uniform sampler2D noiseMap; uniform float time, seed; uniform vec3 tint;
      varying vec2 vP; varying float vViewZ;
      float tongue(vec2 p, float s, float lift) {
        float t = time * lift + s * 7.0;
        float slow = texture2D(noiseMap, vec2(p.x * 0.13 + s, p.y * 0.2 - t * 0.26)).r - 0.5;
        float fast = texture2D(noiseMap, vec2(p.x * 0.31 - s, p.y * 0.42 - t * 0.58)).g - 0.5;
        float lick = texture2D(noiseMap, vec2(p.x * 0.72 + s * 2.0, p.y * 0.8 - t * 1.05)).b - 0.5;
        p.x += (slow * 1.5 + fast * 0.7) * p.y;
        float wide = mix(0.62, 0.05, pow(p.y, 0.72)) * smoothstep(-0.06, 0.13, p.y);
        float body = 1.0 - abs(p.x) / max(wide, 0.001);
        return body - p.y * 0.42 + fast * 1.15 * p.y + lick * 0.8 * (0.25 + p.y) + slow * 0.4;
      }
      void main() {
        float heat = max(tongue(vP, seed, 1.0), max(tongue(vP * vec2(1.25, 1.12) + vec2(0.24, 0.0), seed + 0.31, 1.22) - 0.05, tongue(vP * vec2(1.3, 1.2) - vec2(0.27, 0.0), seed + 0.67, 1.13) - 0.07));
        float edge = smoothstep(1.0, 0.82, abs(vP.x)) * smoothstep(1.0, 0.86, vP.y);
        float body = smoothstep(0.0, 0.26, heat) * edge;
        if (body < 0.004) discard;
        vec3 c = tint * tint * 0.9;
        c = mix(c, tint * 2.3, smoothstep(0.06, 0.42, heat));
        c = mix(c, (tint * 0.55 + vec3(0.5, 0.36, 0.18)) * 5.2, smoothstep(0.38, 0.95, heat));
        float a = body * softness(vViewZ, 0.35);
        gl_FragColor = vec4(c * a, a * 0.62);
      }`,
  }));
  mesh.position.copy(at);
  mesh.layers.set(FX_LAYER);
  return mesh;
}
