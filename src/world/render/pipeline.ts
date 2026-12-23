import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FX_LAYER, SCENE_GLSL, frame, sceneUniforms } from './frame.ts';
import type { Look } from './look.ts';
import type { Quality } from './quality.ts';

/** Tyle dużych świateł punktowych rozświetla mgłę wokół siebie. */
const GLOWS = 6;
const BLOOM_LEVELS = 6;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Położenie piksela w układzie kamery. Rzut bywa niesymetryczny, bo HUD przesuwa środek kadru. */
const VIEW_GLSL = /* glsl */ `
  ${SCENE_GLSL}
  uniform vec4 lens;
  vec3 viewAt(vec2 uv) { return sceneDistance(uv) * vec3((uv * 2.0 - 1.0 + lens.zw) * lens.xy, -1.0); }
  float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** Okluzja otoczenia liczona z horyzontów (GTAO): ciemnieją szczeliny, styki i ziemia pod stopami. */
const AO = /* glsl */ `
  varying vec2 vUv;
  ${VIEW_GLSL}
  const float RADIUS = 1.5;
  void main() {
    float dist = sceneDistance(vUv);
    if (dist > 95.0) { gl_FragColor = vec4(1.0); return; }
    vec2 px = 1.0 / resolution;
    vec3 P = viewAt(vUv);
    vec3 l = P - viewAt(vUv - vec2(px.x, 0.0)), r = viewAt(vUv + vec2(px.x, 0.0)) - P;
    vec3 d = P - viewAt(vUv - vec2(0.0, px.y)), u = viewAt(vUv + vec2(0.0, px.y)) - P;
    vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
    vec3 V = normalize(-P);
    P += N * 0.012 * dist * 0.1;
    float turn = dither(gl_FragCoord.xy), shift = fract(turn * 17.31 + 0.37), sum = 0.0;
    vec2 span = min(RADIUS / dist / lens.xy * 0.5, vec2(0.22));
    for (int i = 0; i < 2; i++) {
      float phi = (float(i) + turn) * 1.5707963;
      vec2 dir = vec2(cos(phi), sin(phi));
      vec3 D = vec3(dir, 0.0), ortho = D - dot(D, V) * V, axis = normalize(cross(ortho, V)), pn = N - axis * dot(N, axis);
      float len = length(pn), cosN = clamp(dot(pn, V) / len, 0.0, 1.0), n = sign(dot(ortho, pn)) * acos(cosN);
      float lowA = cos(n + 1.5707963), lowB = cos(n - 1.5707963), a = lowA, b = lowB;
      for (int j = 0; j < 5; j++) {
        float t = (float(j) + shift) / 5.0;
        vec2 o = dir * (span * t * t + px * (1.0 + float(j)));
        vec3 sa = viewAt(vUv + o) - P, sb = viewAt(vUv - o) - P;
        float da = length(sa), db = length(sb);
        a = max(a, mix(lowA, dot(sa / da, V), clamp(1.0 - da * da / (RADIUS * RADIUS), 0.0, 1.0)));
        b = max(b, mix(lowB, dot(sb / db, V), clamp(1.0 - db * db / (RADIUS * RADIUS), 0.0, 1.0)));
      }
      float ha = -acos(b), hb = acos(a);
      sum += len * (2.0 * cosN + 2.0 * (ha + hb) * sin(n) - cos(2.0 * ha - n) - cos(2.0 * hb - n)) * 0.25;
    }
    gl_FragColor = vec4(mix(pow(clamp(sum * 0.5, 0.0, 1.0), 1.5), 1.0, smoothstep(55.0, 95.0, dist)));
  }`;

/** Mgła: marsz wzdłuż promienia z próbkowaniem mapy cieni daje smugi światła między drzewami. */
const FOG = /* glsl */ `
  precision highp sampler2DShadow;
  varying vec2 vUv;
  ${VIEW_GLSL}
  uniform sampler2DShadow shadowMap;
  uniform sampler2D noiseMap;
  uniform mat4 shadowMatrix, cameraWorld;
  uniform vec3 sunDirection, sunLight, skyLight, haze;
  uniform vec4 glowAt[${GLOWS}];
  uniform vec3 glowColor[${GLOWS}];
  uniform float air, mist, shafts, time, flash;
  uniform vec3 wind;
  float sunAt(vec3 p) {
    vec3 s = (shadowMatrix * vec4(p, 1.0)).xyz;
    vec2 edge = smoothstep(vec2(0.0), vec2(0.06), s.xy) * smoothstep(vec2(1.0), vec2(0.94), s.xy);
    if (edge.x * edge.y <= 0.0 || s.z > 1.0) return 0.6;
    return mix(0.6, texture(shadowMap, vec3(s.xy, s.z - 0.002)), edge.x * edge.y);
  }
  void main() {
    float dist = sceneDistance(vUv);
    vec3 ray = mat3(cameraWorld) * vec3((vUv * 2.0 - 1.0 + lens.zw) * lens.xy, -1.0), eye = cameraWorld[3].xyz;
    float scale = length(ray), whole = dist * scale;
    ray /= scale;
    bool sky = dist > clip.y * 0.96;
    float reach = min(whole, 110.0);
    float mu = dot(ray, sunDirection);
    // Dwa płatki Henyeya-Greensteina: mocny w stronę słońca i słaby we wszystkie strony.
    float phase = 0.55 * (1.0 - 0.5476) / pow(1.5476 - 1.48 * mu, 1.5) + 0.45 * (1.0 - 0.04) / pow(1.04 - 0.4 * mu, 1.5);
    vec3 light = vec3(0.0);
    float through = 1.0;
    #if STEPS > 0
      float jitter = dither(gl_FragCoord.xy), before = 0.0;
      for (int i = 0; i < STEPS; i++) {
        float k = (float(i) + 1.0) / float(STEPS), at = reach * k * k, dt = at - before;
        vec3 p = eye + ray * (before + dt * jitter);
        before = at;
        float low = exp(-max(p.y - 0.1, 0.0) * 0.42);
        vec2 drift = p.xz * 0.028 - wind.xz * time * 0.012;
        float puff = texture2D(noiseMap, drift + p.y * 0.03).r * 0.65 + texture2D(noiseMap, drift * 2.7 + 0.4).g * 0.35;
        float outside = smoothstep(7.0, 22.0, length(p.xz));
        float rho = air * (0.5 + exp(-max(p.y, 0.0) * 0.045)) + mist * low * smoothstep(0.34, 0.86, puff) * (0.25 + 0.75 * outside);
        vec3 glow = skyLight * 0.55 + haze * 0.5 + sunLight * (phase * sunAt(p) * shafts) + vec3(0.5, 0.6, 0.9) * flash;
        float keep = exp(-rho * dt);
        light += glow * through * (1.0 - keep);
        through *= keep;
      }
    #else
      through = exp(-air * reach * 1.1);
      light = (skyLight * 0.55 + haze * 0.5 + sunLight * phase * 0.45 * shafts) * (1.0 - through);
    #endif
    // Poświata ognia i magii w wilgotnym powietrzu: całka 1/r^2 wzdłuż promienia ma wzór zamknięty.
    for (int i = 0; i < ${GLOWS}; i++) {
      vec3 to = glowAt[i].xyz - eye;
      float b = dot(to, ray), h = sqrt(max(dot(to, to) - b * b, 0.0) + 0.3);
      light += glowColor[i] * ((atan((reach - b) / h) + atan(b / h)) / h) * glowAt[i].w * exp(-h * 0.2);
    }
    if (sky) { light *= 0.5; through = mix(through, 1.0, 0.72); }
    gl_FragColor = vec4(light, through);
  }`;

/** Rozmycie szumu próbkowania, które nie przelewa się przez krawędzie brył. */
const SMOOTH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 texel;
  ${SCENE_GLSL}
  void main() {
    float dist = sceneDistance(vUv), total = 0.0;
    vec4 sum = vec4(0.0);
    for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
      vec2 uv = vUv + (vec2(x, y) + 0.5) * texel;
      float w = exp(-abs(sceneDistance(uv) - dist) / dist * 26.0) + 1e-4;
      sum += texture2D(map, uv) * w;
      total += w;
    }
    gl_FragColor = sum / total;
  }`;

/** Składa kolor, okluzję i mgłę. Połówkowe bufory powiększa według głębi, żeby nie było obwódek. */
const LIGHT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D aoMap;
  ${SCENE_GLSL}
  void main() {
    vec3 c = texture2D(sceneColor, vUv).rgb;
    float dist = sceneDistance(vUv), total = 0.0, ao = 0.0;
    vec2 size = floor(resolution * 0.5), p = vUv * size - 0.5, i = floor(p), f = p - i;
    vec4 fog = vec4(0.0);
    for (int k = 0; k < 4; k++) {
      vec2 o = vec2(k & 1, k >> 1), uv = (i + o + 0.5) / size, m = mix(1.0 - f, f, o);
      float w = (m.x * m.y + 0.02) / (0.015 + abs(sceneDistance(uv) - dist) / dist);
      ao += texture2D(aoMap, uv).r * w;
      fog += texture2D(sceneFog, uv) * w;
      total += w;
    }
    ao /= total;
    fog /= total;
    // Jasne, wprost oświetlone miejsca ciemnieją słabiej: okluzja dotyczy światła z otoczenia.
    float bright = dot(c, vec3(0.3, 0.6, 0.1));
    ao = mix(ao, 1.0, smoothstep(0.35, 2.2, bright) * 0.75);
    vec3 tint = min(vec3(1.0), ao * (1.0 + (1.0 - ao) * normalize(c + 0.02) * 0.55));
    gl_FragColor = vec4(c * tint * fog.a + fog.rgb, 1.0);
  }`;

const BLOOM_DOWN = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 texel;
  uniform float first;
  vec3 at(float x, float y) { return min(texture2D(map, vUv + vec2(x, y) * texel).rgb, 24.0); }
  // Pojedynczy bardzo jasny piksel nie może migać w całej poświacie.
  float calm(vec3 c) { return first > 0.5 ? 1.0 / (1.0 + max(c.r, max(c.g, c.b))) : 1.0; }
  void main() {
    vec3 m = at(0.0, 0.0);
    vec3 inner[4], outer[4];
    inner[0] = at(-1.0, -1.0); inner[1] = at(1.0, -1.0); inner[2] = at(-1.0, 1.0); inner[3] = at(1.0, 1.0);
    outer[0] = (at(-2.0, -2.0) + at(0.0, -2.0) + at(-2.0, 0.0) + m) * 0.25;
    outer[1] = (at(2.0, -2.0) + at(0.0, -2.0) + at(2.0, 0.0) + m) * 0.25;
    outer[2] = (at(-2.0, 2.0) + at(0.0, 2.0) + at(-2.0, 0.0) + m) * 0.25;
    outer[3] = (at(2.0, 2.0) + at(0.0, 2.0) + at(2.0, 0.0) + m) * 0.25;
    vec3 box = (inner[0] + inner[1] + inner[2] + inner[3]) * 0.25, sum = box * calm(box) * 0.5;
    float total = calm(box) * 0.5;
    for (int i = 0; i < 4; i++) { float w = calm(outer[i]) * 0.125; sum += outer[i] * w; total += w; }
    vec3 c = sum / total;
    if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.55, 1.9, l) * 0.94 + 0.06; }
    gl_FragColor = vec4(c, 1.0);
  }`;

const BLOOM_UP = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 texel;
  void main() {
    vec3 c = texture2D(map, vUv).rgb * 4.0;
    for (int i = 0; i < 4; i++) {
      float a = float(i) * 1.5707963;
      vec2 o = vec2(cos(a), sin(a));
      c += texture2D(map, vUv + o * texel).rgb * 2.0 + texture2D(map, vUv + (o + o.yx * vec2(-1.0, 1.0)) * texel).rgb;
    }
    gl_FragColor = vec4(c / 16.0, 1.0);
  }`;

/** Głębia ostrości do kadrów z bliska. Rozmywa tylko tło: przód zostaje ostry i nie dostaje poszarpanych brzegów. */
const BOKEH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform float focus, aperture;
  ${SCENE_GLSL}
  float blur(vec2 uv) { float z = sceneDistance(uv); return clamp((z - focus) / z * aperture, 0.0, 1.0); }
  void main() {
    float mine = blur(vUv), total = 1.0, turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    vec3 sum = texture2D(map, vUv).rgb;
    for (int i = 1; i < 40; i++) {
      float r = sqrt(float(i) / 40.0), a = float(i) * 2.399963 + turn;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * 13.0 / resolution.y * vec2(resolution.y / resolution.x, 1.0);
      float w = smoothstep(r - 0.12, r + 0.12, min(blur(uv), mine));
      vec3 c = min(texture2D(map, uv).rgb, 12.0);
      sum += c * w * (1.0 + max(c.r, c.g) * 0.4);
      total += w * (1.0 + max(c.r, c.g) * 0.4);
    }
    gl_FragColor = vec4(sum / total, smoothstep(0.02, 0.22, mine));
  }`;

const FINAL = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D map, bloomMap, bokehMap;
  uniform vec2 resolution;
  uniform vec3 shadowTint, lightTint, pulseColor;
  uniform float exposure, saturation, contrast, time, bloom, aperture, pulse, fade;
  vec3 aces(vec3 c) {
    c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
  }
  void main() {
    vec2 off = vUv - 0.5;
    float edge = dot(off, off);
    vec3 c = texture2D(map, vUv).rgb;
    #ifdef LENS
      // Lekkie rozszczepienie barw przy krawędziach i wyostrzenie środka.
      vec2 split = off * edge * 0.0055;
      c.r = texture2D(map, vUv + split).r;
      c.b = texture2D(map, vUv - split).b;
      vec2 px = 1.0 / resolution;
      vec3 around = texture2D(map, vUv + vec2(px.x, 0.0)).rgb + texture2D(map, vUv - vec2(px.x, 0.0)).rgb + texture2D(map, vUv + vec2(0.0, px.y)).rgb + texture2D(map, vUv - vec2(0.0, px.y)).rgb;
      c = max(c + (c - around * 0.25) * 0.28 / (1.0 + c), 0.0);
    #endif
    if (aperture > 0.0) { vec4 soft = texture2D(bokehMap, vUv); c = mix(c, soft.rgb, soft.a); }
    c += texture2D(bloomMap, vUv).rgb * bloom;
    c = aces(c * exposure);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = max(mix(vec3(l), c, saturation), 0.0);
    c *= mix(shadowTint, lightTint, smoothstep(0.04, 0.6, l));
    c = clamp((c - 0.18) * contrast + 0.18, 0.0, 1.0);
    c *= mix(1.0, 0.42, smoothstep(0.12, 0.62, edge * 1.25));
    c = mix(c, pulseColor, pulse * smoothstep(0.06, 0.5, edge));
    c = mix(c * 12.92, 1.055 * pow(max(c, 0.0031308), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    vec2 seed = gl_FragCoord.xy + fract(time) * vec2(131.0, 71.0);
    c += (fract(52.9829189 * fract(dot(seed, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.02;
    gl_FragColor = vec4(c * fade, 1.0);
  }`;

interface Target {
  rt: THREE.WebGLRenderTarget;
  /** Ułamek pełnej rozdzielczości. */
  scale: number;
}

/**
 * Obraz klatki: bryły → okluzja i mgła → efekty przezroczyste → poświata → korekcja barw.
 * Efekty rysują się po mgle, bo nie ma ich w głębi i inaczej tonęłyby w tym, co za nimi.
 */
export class Pipeline {
  /** Ostrość w kadrach z bliska: odległość i siła (0 wyłącza). */
  readonly bokeh = { focus: 12, aperture: 0 };
  /** Kolorowy puls na brzegach ekranu, 0..1. */
  readonly pulse = { color: new THREE.Color('#ff3b1f'), power: 0 };
  fade = 1;
  private renderer: THREE.WebGLRenderer;
  private quad = new FullScreenQuad();
  private targets: Target[] = [];
  private scene: THREE.WebGLRenderTarget;
  private lit: THREE.WebGLRenderTarget;
  private ao: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private fog: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private soft: THREE.WebGLRenderTarget;
  private blooms: THREE.WebGLRenderTarget[];
  private lens = { value: new THREE.Vector4() };
  private quality: Quality;
  private passes: Record<'ao' | 'fog' | 'smooth' | 'light' | 'down' | 'up' | 'bokeh' | 'final', THREE.ShaderMaterial>;

  constructor(renderer: THREE.WebGLRenderer, quality: Quality) {
    this.renderer = renderer;
    this.quality = quality;
    const target = (scale: number, options: THREE.RenderTargetOptions = {}) => {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...options });
      this.targets.push({ rt, scale });
      return rt;
    };
    // 11 bitów na kanał zamiast 16: połowa pamięci do przepchnięcia, a kanału alfa i tak nikt nie czyta.
    const slim = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } as const;
    this.scene = target(1, { ...slim, depthBuffer: true, samples: quality.samples, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.lit = target(1, slim);
    this.ao = [target(0.5, { type: THREE.UnsignedByteType, format: THREE.RedFormat }), target(0.5, { type: THREE.UnsignedByteType, format: THREE.RedFormat })];
    this.fog = [target(0.5), target(0.5)];
    this.soft = target(0.5);
    this.blooms = Array.from({ length: BLOOM_LEVELS }, (_, i) => target(0.5 ** (i + 1), slim));
    frame.sceneColor.value = this.scene.texture;
    frame.sceneDepth.value = this.scene.depthTexture;
    frame.sceneFog.value = this.fog[1].texture;

    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
    const color = () => ({ value: new THREE.Color() });
    const number = (value = 0) => ({ value });
    this.passes = {
      ao: pass(AO, { ...sceneUniforms(), lens: this.lens }),
      fog: pass(FOG, {
        ...sceneUniforms(), lens: this.lens, shadowMap: { value: null }, noiseMap: frame.noise, shadowMatrix: { value: new THREE.Matrix4() }, cameraWorld: { value: new THREE.Matrix4() },
        sunDirection: frame.sunDirection, sunLight: color(), skyLight: color(), haze: color(), air: number(), mist: number(), shafts: number(), time: frame.time, wind: frame.wind, flash: number(),
        glowAt: { value: Array.from({ length: GLOWS }, () => new THREE.Vector4(0, -99, 0, 0)) }, glowColor: { value: Array.from({ length: GLOWS }, () => new THREE.Color(0, 0, 0)) },
      }, { defines: { STEPS: quality.fog } }),
      smooth: pass(SMOOTH, { ...sceneUniforms(), map: { value: null }, texel: { value: new THREE.Vector2() } }),
      light: pass(LIGHT, { ...sceneUniforms(), aoMap: { value: this.ao[1].texture } }),
      down: pass(BLOOM_DOWN, { map: { value: null }, texel: { value: new THREE.Vector2() }, first: number() }),
      up: pass(BLOOM_UP, { map: { value: null }, texel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true }),
      bokeh: pass(BOKEH, { ...sceneUniforms(), map: { value: this.lit.texture }, focus: number(), aperture: number() }),
      final: pass(FINAL, {
        map: { value: this.lit.texture }, bloomMap: { value: this.blooms[0]!.texture }, bokehMap: { value: this.soft.texture }, resolution: frame.resolution, time: frame.time,
        shadowTint: color(), lightTint: color(), exposure: number(1), saturation: number(1), contrast: number(1), bloom: number(0.2), aperture: number(),
        pulse: number(), pulseColor: { value: this.pulse.color }, fade: number(1),
      }, { defines: quality.lens ? { LENS: 1 } : {} }),
    };
  }

  resize(width: number, height: number): void {
    frame.resolution.value.set(width, height);
    for (const { rt, scale } of this.targets) rt.setSize(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, glows: readonly THREE.PointLight[], look: Look, flash: number): void {
    const { renderer, passes } = this;
    const p = camera.projectionMatrix.elements;
    this.lens.value.set(1 / p[0]!, 1 / p[5]!, p[8]!, p[9]!);
    frame.clip.value.set(camera.near, camera.far);

    renderer.shadowMap.needsUpdate = true;
    camera.layers.set(0);
    renderer.setRenderTarget(this.scene);
    renderer.clear();
    renderer.render(scene, camera);

    if (this.quality.ao) {
      this.draw(passes.ao, this.ao[0]);
      this.smooth(this.ao);
    } else {
      renderer.setRenderTarget(this.ao[1]);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
      renderer.setClearColor(0x000000, 1);
    }

    const fog = passes.fog.uniforms;
    fog.shadowMap!.value = sun.shadow.map?.depthTexture ?? null;
    (fog.shadowMatrix!.value as THREE.Matrix4).copy(sun.shadow.matrix);
    (fog.cameraWorld!.value as THREE.Matrix4).copy(camera.matrixWorld);
    (fog.sunLight!.value as THREE.Color).copy(look.sun).multiplyScalar(look.sunPower * 0.16);
    (fog.skyLight!.value as THREE.Color).copy(look.skyLight).multiplyScalar(look.ambient * 0.42);
    (fog.haze!.value as THREE.Color).copy(look.haze);
    fog.flash!.value = flash;
    for (const key of ['air', 'mist', 'shafts'] as const) fog[key]!.value = look[key];
    glows.slice(0, GLOWS).forEach((light, i) => {
      const at = (fog.glowAt!.value as THREE.Vector4[])[i]!;
      const m = light.matrixWorld.elements;
      at.set(m[12]!, m[13]!, m[14]!, 0.0005 * (1 + look.mist * 12));
      (fog.glowColor!.value as THREE.Color[])[i]!.copy(light.color).multiplyScalar(light.intensity);
    });
    this.draw(passes.fog, this.fog[0]);
    this.smooth(this.fog);
    this.draw(passes.light, this.lit);

    camera.layers.set(FX_LAYER);
    renderer.setRenderTarget(this.lit);
    renderer.render(scene, camera);
    camera.layers.set(0);

    let source: THREE.WebGLRenderTarget = this.lit;
    for (const [i, level] of this.blooms.entries()) {
      this.feed(passes.down, source);
      passes.down.uniforms.first!.value = i === 0 ? 1 : 0;
      this.draw(passes.down, level);
      source = level;
    }
    for (let i = this.blooms.length - 1; i > 0; i--) {
      this.feed(passes.up, this.blooms[i]!);
      this.draw(passes.up, this.blooms[i - 1]!);
    }

    const final = passes.final.uniforms;
    if (this.bokeh.aperture > 0.01) {
      passes.bokeh.uniforms.focus!.value = this.bokeh.focus;
      passes.bokeh.uniforms.aperture!.value = this.bokeh.aperture;
      this.draw(passes.bokeh, this.soft);
    }
    final.aperture!.value = this.bokeh.aperture > 0.01 ? 1 : 0;
    for (const key of ['exposure', 'saturation', 'contrast'] as const) final[key]!.value = look[key];
    (final.shadowTint!.value as THREE.Color).copy(look.shadowTint);
    (final.lightTint!.value as THREE.Color).copy(look.lightTint);
    final.pulse!.value = this.pulse.power;
    final.fade!.value = this.fade;
    this.draw(passes.final, null);
  }

  dispose(): void {
    this.scene.depthTexture?.dispose();
    for (const { rt } of this.targets) rt.dispose();
    for (const material of Object.values(this.passes)) material.dispose();
    this.quad.dispose();
  }

  private feed(material: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget): void {
    material.uniforms.map!.value = from.texture;
    (material.uniforms.texel!.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
  }

  private smooth([raw, clean]: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]): void {
    this.feed(this.passes.smooth, raw);
    this.draw(this.passes.smooth, clean);
  }

  private draw(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }
}
