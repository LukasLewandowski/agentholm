import * as THREE from 'three';
import { LAKE } from '../layout.ts';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from '../render/frame.ts';

/** Tafla jeziora: odbija to, co widać na ekranie, a gdzie nie ma czego odbić, niebo. Przy brzegu robi się przejrzysta. */
export function createLake(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(LAKE.radius * 1.3, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...sceneUniforms(), noiseMap: frame.noise, time: frame.time, wind: frame.wind, wet: frame.wet,
      zenith: frame.zenith, horizon: frame.horizon, sunDirection: frame.sunDirection, sunColor: frame.sunColor,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld, vView;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vView = (viewMatrix * vec4(vWorld, 1.0)).xyz;
        gl_Position = projectionMatrix * vec4(vView, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${SCENE_GLSL}
      uniform mat4 projectionMatrix;
      uniform sampler2D noiseMap;
      uniform vec3 wind, zenith, horizon, sunDirection, sunColor;
      uniform float time, wet;
      varying vec3 vWorld, vView;
      float swell(vec2 p) {
        vec2 flow = wind.xz * time * 0.02;
        return texture2D(noiseMap, p * 0.11 + flow).r + texture2D(noiseMap, p * 0.27 - flow * 1.7).g * 0.5 + texture2D(noiseMap, p * 0.71 + flow.yx * 2.6).b * 0.18;
      }
      void main() {
        vec2 screen = gl_FragCoord.xy / resolution;
        float depth = sceneDistance(screen) + vView.z;
        if (depth < 0.0) discard;
        vec2 e = vec2(0.05, 0.0);
        float h = swell(vWorld.xz), strength = 0.2 + wind.y * 0.12;
        vec3 n = normalize(vec3((h - swell(vWorld.xz + e.xy)) * strength / e.x * 0.12, 1.0, (h - swell(vWorld.xz + e.yx)) * strength / e.x * 0.12));
        vec3 eye = normalize(vWorld - cameraPosition), up = reflect(eye, n);
        up.y = abs(up.y);
        float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(-eye, n), 0.0), 3.2);
        vec3 mirror = mix(horizon, zenith, pow(clamp(up.y, 0.0, 1.0), 0.6));
        // Marsz po ekranie wzdłuż odbitego promienia.
        vec3 ray = mat3(viewMatrix) * up, p = vView;
        float stride = 0.35, found = 0.0;
        for (int i = 0; i < 26; i++) {
          p += ray * stride;
          stride *= 1.16;
          vec4 clipped = projectionMatrix * vec4(p, 1.0);
          vec2 at = clipped.xy / clipped.w * 0.5 + 0.5;
          if (p.z > -0.5 || at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) break;
          float behind = -p.z - sceneDistance(at);
          if (behind > 0.0 && behind < stride * 2.4) {
            vec2 edge = smoothstep(vec2(0.0), vec2(0.12), at) * smoothstep(vec2(1.0), vec2(0.88), at);
            found = edge.x * edge.y;
            mirror = mix(mirror, min(sceneAt(at), 6.0), found);
            break;
          }
        }
        vec3 deep = vec3(0.006, 0.02, 0.022) + horizon * vec3(0.02, 0.035, 0.05);
        vec3 c = mix(deep, mirror, clamp(fresnel * 1.2, 0.0, 1.0));
        c += sunColor * pow(max(dot(up, sunDirection), 0.0), 420.0) * 3.0 * (1.0 - found);
        float foam = smoothstep(0.5, 0.0, depth) * smoothstep(0.42, 0.66, texture2D(noiseMap, vWorld.xz * 0.5 + time * 0.012).g + 0.2 * sin(depth * 14.0 - time * 1.4));
        c = mix(c, horizon * 0.5 + 0.05, foam * 0.35);
        // Woda rysuje się po mgle, więc sama musi ją na siebie nałożyć. Inaczej z daleka jest czarną dziurą.
        vec4 fog = texture2D(sceneFog, screen);
        c = c * fog.a + fog.rgb;
        gl_FragColor = vec4(c, clamp(depth * 1.7 + fresnel * 0.4, 0.0, 0.985));
      }`,
  }));
  mesh.position.copy(LAKE.center).setY(-0.36);
  mesh.layers.set(FX_LAYER);
  mesh.renderOrder = -10;
  return mesh;
}
