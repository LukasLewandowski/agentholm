import * as THREE from 'three';
import { rng } from './noise.ts';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from './render/frame.ts';

const DROPS = 2600;
const BOX = 34;

/** Ulewa wokół kamery: smugi zawijają się w pudełku, które idzie razem z nią. */
export function createRain(): { mesh: THREE.Mesh; update: (power: number) => void } {
  const random = rng(77);
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('drop', new THREE.InstancedBufferAttribute(Float32Array.from({ length: DROPS * 4 }, random), 4));
  const power = { value: 0 };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...sceneUniforms(), time: frame.time, wind: frame.wind, skyColor: frame.skyColor, power },
    vertexShader: /* glsl */ `
      attribute vec4 drop; uniform float time, power; uniform vec3 wind;
      varying float vViewZ, vAcross, vFade;
      void main() {
        float speed = 17.0 + drop.w * 8.0;
        vec3 fall = normalize(vec3(wind.x * wind.y * 2.2, -speed, wind.z * wind.y * 2.2));
        vec3 at = drop.xyz * ${BOX.toFixed(1)} + fall * speed * time;
        at = mod(at - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + cameraPosition;
        vec3 side = normalize(cross(fall, cameraPosition - at));
        at += fall * position.y * (0.55 + drop.w * 0.5) + side * position.x * 0.013;
        vec4 mv = viewMatrix * vec4(at, 1.0);
        vViewZ = mv.z;
        vAcross = position.x * 2.0;
        vFade = step(drop.w, power) * smoothstep(1.0, 4.0, -mv.z) * smoothstep(-0.2, 0.6, at.y);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${SCENE_GLSL}
      uniform vec3 skyColor; varying float vViewZ, vAcross, vFade;
      void main() {
        float a = vFade * (1.0 - vAcross * vAcross) * softness(vViewZ, 0.2) * 0.34;
        if (a < 0.004) discard;
        gl_FragColor = vec4((skyColor * 2.2 + 0.12) * a, a);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.layers.set(FX_LAYER);
  mesh.renderOrder = 20;
  return { mesh, update: (k) => { power.value = k; mesh.visible = k > 0.02; } };
}
