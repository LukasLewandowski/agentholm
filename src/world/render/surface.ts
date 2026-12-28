import * as THREE from 'three';
import { SURFACES, maps } from './bake.ts';
import { LAMPS, frame } from './frame.ts';

const index = (name: (typeof SURFACES)[number]) => `${SURFACES.indexOf(name)}.0`;

/** Pozycja w świecie dla każdego materiału sceny, także instancjonowanego. */
export const WORLD_VERTEX = /* glsl */ `
  vec4 atWorld = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    atWorld = instanceMatrix * atWorld;
  #endif
  vWorld = (modelMatrix * atWorld).xyz;`;

/** Drobne światła sceny: ten sam model odbicia co lampy three.js, ale bez kosztu osobnego światła. */
export const LAMP_PARS = /* glsl */ `
  uniform vec4 lampAt[${LAMPS}];
  uniform vec3 lampColor[${LAMPS}];
  uniform float lampPower;`;
export const LAMP_LIGHT = /* glsl */ `
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 toLamp = lampAt[i].xyz - vWorld;
    float d2 = dot(toLamp, toLamp), reach = max(1.0 - d2 / (lampAt[i].w * lampAt[i].w), 0.0);
    if (reach <= 0.0) continue;
    directLight.color = lampColor[i] * (lampPower * reach * reach / (0.25 + d2));
    directLight.direction = normalize((viewMatrix * vec4(toLamp, 0.0)).xyz);
    directLight.visible = true;
    RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }`;
/** Te same światełka liczone w wierzchołkach: dla trawy i liści, których pikseli jest zbyt wiele. */
export const LAMP_VERTEX = /* glsl */ `
  vec3 lampsAt(vec3 at) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${LAMPS}; i++) {
      vec3 toLamp = lampAt[i].xyz - at;
      float d2 = dot(toLamp, toLamp), reach = max(1.0 - d2 / (lampAt[i].w * lampAt[i].w), 0.0);
      sum += lampColor[i] * (reach * reach / (0.6 + d2));
    }
    return sum * lampPower * 0.6;
  }`;
export const lampUniforms = () => ({ lampAt: frame.lampAt, lampColor: frame.lampColor, lampPower: frame.lampPower });

/** Normalna z tekstury bez atrybutu stycznych: układ styczny wynika z pochodnych UV. */
export const TANGENT_GLSL = /* glsl */ `
  vec3 bend(vec3 eye, vec3 n, vec2 uv, vec2 tilt) {
    vec3 px = dFdx(eye), py = dFdy(eye);
    vec2 ux = dFdx(uv), uy = dFdy(uv);
    vec3 a = cross(py, n), b = cross(n, px);
    vec3 t = a * ux.x + b * uy.x, s = a * ux.y + b * uy.y;
    float k = max(dot(t, t), dot(s, s));
    return k < 1e-14 ? n : normalize(n * sqrt(max(1.0 - dot(tilt, tilt), 0.04)) + (t * tilt.x + s * tilt.y) * inversesqrt(k));
  }`;

/** Prześwitywanie w kropki: co zasłania bohatera i co stoi tuż przed kamerą. */
export const GHOST_VERTEX = 'heroView = vec4((viewMatrix * vec4(hero.xyz, 1.0)).xyz, hero.w);';
export const GHOST_PARS = /* glsl */ `
  uniform vec2 veil;
  flat varying vec4 heroView;
  float dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
  // Otwór wokół bohatera, zamiast chować go za dachem.
  float hole(vec3 toEye) {
    float depth = toEye.z / max(-heroView.z, 0.1);
    if (heroView.w <= 0.0 || depth >= 0.94) return 0.0;
    float away = length(toEye.xy + heroView.xy * depth) / depth;
    return (1.0 - smoothstep(heroView.w * 0.52, heroView.w, away)) * (1.0 - smoothstep(0.86, 0.94, depth)) * 0.93;
  }
  float tooClose(vec3 toEye, float reach) { return reach > 0.0 ? 1.0 - smoothstep(reach * 0.6, reach, toEye.z) : 0.0; }`;
export const ghostUniforms = () => ({ hero: frame.hero, veil: frame.veil });
const GHOST = {
  place: 'if (max(hole(vViewPosition), tooClose(vViewPosition, veil.y)) > dither()) discard;',
  // Z postaci tuż przed kamerą zostaje duch, bo to może być wróg.
  creature: 'if (tooClose(vViewPosition, veil.x) * 0.85 > dither()) discard;',
};

export interface SurfaceOptions {
  /** place: mech, błoto przy ziemi, prześwitywanie; creature: podświetlona krawędź sylwetki. */
  for: 'place' | 'creature';
}

/**
 * Jeden materiał dla wszystkiego, co skleja Kit. Rodzaj powierzchni niesie wierzchołek (`layer`),
 * więc drewno, kamień i żelazo jednej budowli rysują się za jednym zamachem.
 */
export function surfaceMaterial(options: SurfaceOptions): THREE.MeshStandardMaterial {
  const place = options.for === 'place';
  // Budowle to zamknięte bryły, więc tylnych ścian nie trzeba rysować. Peleryny i skrzydła widać z obu stron.
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: place ? THREE.FrontSide : THREE.DoubleSide });
  const flash = { value: new THREE.Vector4(1, 1, 1, 0) };
  /** Poświata na krawędzi sylwetki. Wrogom dodaje barwę duszy, żeby było ich widać w ciemnej trawie. */
  const soul = { value: new THREE.Color(0, 0, 0) };
  /** Rozpad ciała na iskry, 0..1. */
  const decay = { value: 0 };
  Object.assign(material.userData, { flash, soul, decay });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms(), ghostUniforms(), {
      surfaceColor: maps.surfaceColor, surfaceDetail: maps.surfaceDetail, noiseMap: frame.noise, time: frame.time, wind: frame.wind,
      wet: frame.wet, flash, soul, decay, skyGlow: frame.skyColor,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec2 grain; attribute float layer, sway;
        uniform float time; uniform vec3 wind; uniform vec4 hero;
        varying vec2 vGrain; varying vec3 vWorld; flat varying float vLayer; flat varying vec4 heroView;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vGrain = grain;
        vLayer = layer;
        if (sway > 0.0) {
          vec3 rest = (modelMatrix * vec4(position, 1.0)).xyz;
          float gust = sin(time * 1.7 + rest.x * 0.9 + rest.z * 0.7) * 0.6 + sin(time * 3.9 + rest.x * 2.3 - rest.y * 1.9) * 0.4;
          float reach = sway * (0.55 + 0.45 * wind.y);
          transformed += vec3(gust * 0.32, 0.0, 0.55 + gust * 0.5) * reach;
        }`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WORLD_VERTEX}\n${GHOST_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        precision mediump sampler2DArray;
        uniform sampler2DArray surfaceColor, surfaceDetail;
        uniform sampler2D noiseMap;
        uniform float wet, decay; uniform vec4 flash; uniform vec3 skyGlow, soul;
        varying vec2 vGrain; varying vec3 vWorld; flat varying float vLayer;
        ${GHOST_PARS}
        ${LAMP_PARS}
        ${TANGENT_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        ${GHOST[options.for]}
        vec3 upWorld = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        vec4 sColor = texture(surfaceColor, vec3(vGrain, vLayer));
        vec4 sDetail = texture(surfaceDetail, vec3(vGrain, vLayer));
        diffuseColor.rgb *= sColor.rgb * 2.0;
        bool sMetal = vLayer == ${index('iron')} || vLayer == ${index('brass')};
        vec4 sBroad = texture2D(noiseMap, vWorld.xz * 0.043 + vWorld.y * 0.031);
        float sRough = sDetail.b, sCavity = sDetail.a;
        diffuseColor.rgb *= 0.8 + 0.4 * sBroad.r;
        ${place ? /* glsl */ `
        // Mech tam, gdzie pada deszcz, i błoto wspinające się od ziemi.
        float sTop = smoothstep(0.35, 0.9, abs(upWorld.y)) * step(0.0, upWorld.y * (gl_FrontFacing ? 1.0 : -1.0) + 0.99);
        float sMoss = sTop * smoothstep(0.5, 0.72, sBroad.g + (sColor.a - 0.5) * 0.5) * (sMetal ? 0.0 : 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.035, 0.05, 0.014), vec3(0.085, 0.1, 0.03), sBroad.b) * (0.5 + sColor.a), sMoss);
        float sMud = smoothstep(1.15, 0.0, vWorld.y + (sBroad.g - 0.5) * 1.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.018, 0.013, 0.009), sMud * 0.6);
        sRough = mix(sRough, 0.95, max(sMoss, sMud * 0.6));` : ''}
        float sWet = wet * smoothstep(-0.2, 0.7, abs(upWorld.y) + 0.25) * (0.6 + 0.4 * sBroad.g);
        diffuseColor.rgb *= 1.0 - 0.42 * sWet * (sMetal ? 0.2 : 1.0);
        sRough = mix(sRough, 0.16, sWet * 0.75);
        diffuseColor.rgb *= 0.35 + 0.65 * sCavity;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(sRough, 0.07, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = sMetal ? 0.92 : 0.0;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bend(-vViewPosition, normal, vGrain, (sDetail.rg * 2.0 - 1.0) * (1.0 - 0.45 * sWet));')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${LAMP_LIGHT}`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 0.45 + 0.55 * sCavity;
        reflectedLight.indirectSpecular *= 0.3 + 0.7 * sCavity;`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        ${place ? '' : /* glsl */ `
        // Światło nieba na krawędzi odcina postać od tła, także w cieniu.
        float sEdge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), sRim = sEdge * sEdge * sEdge;
        outgoingLight += skyGlow * sRim * (0.55 + 0.45 * upWorld.y) * (0.5 + diffuseColor.rgb * 3.0) * 1.5 + soul * sEdge * sEdge;
        // Błysk trafienia zostawia bryle kształt: krawędzie świecą najmocniej.
        outgoingLight = mix(outgoingLight, flash.rgb * (0.3 + 0.35 * abs(upWorld.y) + 1.1 * sEdge * sEdge), flash.a);
        if (decay > 0.0) {
          float sAsh = texture2D(noiseMap, vWorld.xy * 0.37 + vWorld.z * 0.29).r * 0.65 + texture2D(noiseMap, vWorld.zy * 1.1).g * 0.35 - mix(0.2, 0.8, decay);
          if (sAsh < 0.0) discard;
          outgoingLight += flash.rgb * smoothstep(0.1, 0.0, sAsh) * 2.4;
        }`}
        // Pojedynczy ostry odblask nie może zapalić całego ekranu.
        outgoingLight *= min(1.0, 5.0 / max(max(outgoingLight.r, outgoingLight.g), max(outgoingLight.b, 0.001)));
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `surface-${options.for}`;
  return material;
}

/** Okna, runy i oczy: świecą same, ale znikają razem z tym, na czym siedzą. */
export function glowMaterial(options: SurfaceOptions): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ghostUniforms());
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 hero; varying vec3 vViewPosition; flat varying vec4 heroView;')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvViewPosition = -mvPosition.xyz;\n${GHOST_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vViewPosition;\n${GHOST_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GHOST[options.for]}`);
  };
  material.customProgramCacheKey = () => `glow-${options.for}`;
  return material;
}
