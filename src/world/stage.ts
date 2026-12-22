import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { HORIZON, createSky } from './sky.ts';

/** Renderer, kamera, światło burzowego zmierzchu i postprocessing. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(31, 1, 1, 260);
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  /** Ile pikseli z prawej zasłania HUD; środek wioski przesuwa się o połowę. */
  private rightInset = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;

    this.scene.fog = new THREE.Fog(HORIZON, 46, 150);
    const sky = createSky();
    this.scene.add(sky);
    this.scene.environment = bakeEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.75;
    addLights(this.scene);

    this.camera.position.set(5, 21.5, 53);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 4.5, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 72;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.42;
    this.controls.addEventListener('change', () => {
      // Przesuwanie kamery nie może wyprowadzić widoku poza wioskę.
      const t = this.controls.target;
      const r = Math.hypot(t.x, t.z);
      if (r > 18) t.set((t.x / r) * 18, t.y, (t.z / r) * 18);
      t.y = THREE.MathUtils.clamp(t.y, 0, 7);
    });

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.6, 1.0);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass(Grade));

    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setRightInset(pixels: number): void {
    if (pixels === this.rightInset) return;
    this.rightInset = pixels;
    this.resize();
  }

  render(): void {
    this.controls.update();
    this.composer.render();
  }

  private resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.camera.aspect = w / h;
    // Na wąskim ekranie odsuwamy obraz, żeby cała wioska mieściła się na szerokość.
    this.camera.fov = 31 * THREE.MathUtils.clamp(1.5 / this.camera.aspect, 1, 1.9);
    this.camera.setViewOffset(w, h, this.rightInset / 2, 0, w, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }
}

function addLights(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight('#7f8ea6', '#2a241d', 1.7));

  // Niskie słońce spod chmur: długie cienie i przygaszony bursztyn.
  const sun = new THREE.DirectionalLight('#eab88a', 3.5);
  sun.position.set(-32, 23, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.05;
  sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 25, bottom: -25, near: 5, far: 90 });
  scene.add(sun);

  // Chłodna kontra zza wioski odcina sylwetki od tła.
  const rim = new THREE.DirectionalLight('#8fa9cc', 1.3);
  rim.position.set(20, 14, -26);
  scene.add(rim);
}

/** Niebo jako źródło odbić dla zbroi i złota. */
function bakeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  const sky = createSky();
  sky.scale.setScalar(0.2);
  scene.add(sky);
  const { texture } = pmrem.fromScene(scene, 0.03, 0.1, 100);
  pmrem.dispose();
  return texture;
}

/** Korekcja barw: przygaszone nasycenie, chłodne cienie, winieta i lekkie ziarno. */
const Grade = {
  name: 'Grade',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 0.84);
      c = mix(c * vec3(0.93, 0.98, 1.08), c * vec3(1.05, 1.0, 0.93), smoothstep(0.15, 0.75, l));
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.3);
      c *= mix(1.0, 0.36, smoothstep(0.36, 0.88, distance(vUv, vec2(0.5))));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
