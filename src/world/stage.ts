import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bakeMaps } from './render/bake.ts';
import { FX_LAYER, HEARTH_LAYER, frame, noiseTexture } from './render/frame.ts';
import { type Daytime, LOOKS, type Look, copyLook, daytimeAt, mixLook, stormy } from './render/look.ts';
import { Pipeline } from './render/pipeline.ts';
import { QUALITIES, QUALITY, type Quality, type QualityName } from './render/quality.ts';
import { Sky } from './sky.ts';

export interface SceneSettings {
  /** auto: gra dobiera poziom i schodzi niżej, gdy komputer nie nadąża; custom: dokładnie to, co w `custom`. */
  quality: QualityName | 'auto' | 'custom';
  custom: Quality | null;
  /** Najwyżej tyle klatek na sekundę; 0 to tyle, ile pokaże monitor. */
  fps: number;
  /** auto: pora dnia taka, jak za oknem. */
  daytime: Daytime | 'auto';
  /** Trzęsienie kamery i błyski; wyłącza je też systemowe „ogranicz ruch”. */
  motion: boolean;
}

const SAVED = 'agentholm-scena';
const DEFAULTS: SceneSettings = { quality: 'auto', custom: null, fps: 0, daytime: 'auto', motion: true };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Okno bez uwagi człowieka nie musi grzać komputera. */
const RESTING_FPS = 24;

/** Zepsuty zapis ustawień nie może zostawić czarnej strony. */
function recall(): Partial<SceneSettings> {
  try {
    return JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Partial<SceneSettings>;
  } catch {
    return {};
  }
}

/** Renderer, kamera, światło i nastrój sceny. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(31, 1, 0.6, 300);
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly look: Look = copyLook(LOOKS.dusk);
  settings: SceneSettings;
  /** Duże światła punktowe: rozświetlają też mgłę. Pierwsze to ognisko i tylko ono rzuca cienie. */
  glows: THREE.PointLight[] = [];
  /** Pion pola widzenia na szerokim ekranie, w stopniach. */
  private fov = 31;
  /** Nikt nic nie robi: wolno rysować rzadziej. */
  resting = false;
  /** Jak blisko postaci jest kamera: 0 krąży nad obozem, 1 patrzy z hełmu, a pomiędzy trzyma się za plecami. Powyżej zera ustawia ją gra. */
  closeUp = 0;
  pipeline: Pipeline;
  /** To, co naprawdę działa, niezależnie od tego, czy wybrał to człowiek, czy gra. */
  quality: Quality;
  /** Zmierzona liczba klatek na sekundę. */
  speed = 0;
  private level: QualityName | null;
  private sky = new Sky();
  private mirror = new Sky(true);
  private sun = new THREE.DirectionalLight('#ffffff', 1);
  private fill = new THREE.HemisphereLight('#ffffff', '#ffffff', 1);
  private rim = new THREE.DirectionalLight('#ffffff', 1);
  /** Jeden na całą grę: nowy przy każdej zmianie nieba kompilowałby swoje programy od początku. */
  private mirrors: THREE.PMREMGenerator;
  private environment: THREE.WebGLRenderTarget | null = null;
  private bakedAt = -99;
  private bakedLook = '';
  /** Ile pikseli z prawej zasłania HUD; środek obozu przesuwa się o połowę. */
  private rightInset = 0;
  private storm = { now: 0, goal: 0 };
  private daytime: { now: number; from: Look; to: Look; name: string } | null = null;
  private trauma = 0;
  private lightning = { power: 0, next: 6 };
  private slow = { frames: 0, time: 0 };
  private setDensity: (clumps: number) => void = () => {};
  private frames = 0;
  /** Wołane, gdy w burzy uderza piorun: siła 0..1. */
  onThunder: (power: number) => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    this.settings = { ...DEFAULTS, ...recall() };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 1);
    // Całą korekcję barw robi ostatni przebieg potoku.
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.mirrors = new THREE.PMREMGenerator(this.renderer);
    frame.noise.value = noiseTexture();
    this.level = this.wanted();
    this.quality = this.level ? QUALITY[this.level] : this.settings.custom!;
    bakeMaps(this.renderer, this.quality.maps);
    this.pipeline = new Pipeline(this.renderer, this.quality);

    this.scene.add(this.sky.mesh, this.sun, this.sun.target, this.fill, this.rim);
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.radius = 2.2;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.0003;
    Object.assign(this.sun.shadow.camera, { near: 5, far: 130 });
    this.sun.shadow.mapSize.setScalar(this.quality.shadow);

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
      // Przesuwanie kamery nie może wyprowadzić widoku poza obóz.
      const t = this.controls.target;
      const r = Math.hypot(t.x, t.z);
      if (r > 18) t.set((t.x / r) * 18, t.y, (t.z / r) * 18);
      t.y = THREE.MathUtils.clamp(t.y, 0, 7);
    });

    addEventListener('resize', () => this.resize());
    this.resize();
    this.updateLook(0);
  }

  /** Poziom, na którym gra teraz działa; null przy własnych ustawieniach. */
  get qualityName(): QualityName | null {
    return this.level;
  }

  /** Czy wolno trząść kamerą i błyskać. */
  get lively(): boolean {
    return this.settings.motion && !calm.matches;
  }

  set(patch: Partial<SceneSettings>): void {
    Object.assign(this.settings, patch);
    localStorage.setItem(SAVED, JSON.stringify(this.settings));
    if (!patch.quality && !patch.custom) return;
    this.level = this.wanted();
    this.use(this.level ? QUALITY[this.level] : this.settings.custom!);
  }

  /** Jedno pokrętło grafiki. Reszta zostaje taka, jaka właśnie jest, więc każdy poziom może być punktem wyjścia. */
  tweak(patch: Partial<Quality>): void {
    this.set({ quality: 'custom', custom: { ...this.quality, ...patch } });
  }

  /** Pogoda: 0 to spokój, 1 to burza. Zmienia się powoli. */
  setStorm(power: number): void {
    this.storm.goal = power;
  }

  setRightInset(pixels: number): void {
    if (pixels === this.rightInset) return;
    this.rightInset = pixels;
    this.resize();
  }

  /** Wstrząs kamery po uderzeniu. Kolejne się dodają, a siła rośnie z kwadratem, więc drobne prawie nie widać. */
  shake(trauma: number): void {
    if (this.lively) this.trauma = Math.min(1, this.trauma + trauma);
  }

  /** Rozbłysk całego nieba, np. od pioruna, który uderzył w obóz. */
  flash(power: number): void {
    this.lightning.power = Math.max(this.lightning.power, power);
  }

  /** Pętla gry. `step` przesuwa świat, potem rysuje się klatka. */
  loop(step: (dt: number, t: number) => void): void {
    const timer = new THREE.Timer();
    timer.connect(document);
    let last = 0;
    this.renderer.setAnimationLoop((now: number) => {
      const cap = Math.min(this.settings.fps || Infinity, this.resting || !document.hasFocus() ? RESTING_FPS : Infinity);
      // Zapas 4 ms, bo monitor i tak podaje klatki tylko w swoim rytmie.
      if (now - last < 1000 / cap - 4) return;
      if (last) this.speed += (1000 / Math.max(now - last, 1) - this.speed) * 0.06;
      last = now;
      timer.update();
      const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.1);
      step(dt, timer.getElapsed());
      this.render(dt, timer.getElapsed());
      if (cap === Infinity) this.watchSpeed(timer.getDelta());
    });
  }

  render(dt = 0, t = 0): void {
    frame.time.value = t;
    this.updateLook(dt);
    if (!this.closeUp) this.controls.update();
    this.aimShadows();
    const { position, quaternion } = this.camera;
    const [home, facing] = [position.clone(), quaternion.clone()];
    if (this.trauma > 0) {
      const k = this.trauma ** 2;
      const wave = (speed: number, phase: number) => Math.sin(t * speed + phase) * k;
      // Przy postaci ziemia jest kilka razy bliżej, więc ten sam wstrząs wyglądałby jak trzęsienie ziemi.
      const reach = 1 - this.closeUp * 0.75;
      this.camera.translateX(wave(47, 0) * 0.28 * reach);
      this.camera.translateY(wave(59, 2) * 0.22 * reach);
      this.camera.rotateZ(wave(41, 4) * 0.018);
      this.trauma = Math.max(0, this.trauma - dt * 1.7);
    }
    // Raz na klatkę, a nie przy każdym z przebiegów.
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    // Mapy cieni słońca i ogniska odświeżają się na zmianę. Oku to wystarcza, a karta ma o połowę mniej pracy.
    const turn = this.frames++ % 2 === 0;
    this.sun.shadow.needsUpdate = turn || this.quality.shadow >= 4096;
    if (this.glows[0]) this.glows[0].shadow.needsUpdate = !turn || this.quality.fireShadow >= 1024;
    this.pipeline.render(this.scene, this.camera, this.sun, this.glows, this.look, this.lively ? this.lightning.power : 0);
    position.copy(home);
    quaternion.copy(facing);
  }

  setFov(fov: number): void {
    this.fov = fov;
    // Na wąskim ekranie odsuwamy obraz, żeby cały obóz mieścił się na szerokość.
    this.camera.fov = fov * THREE.MathUtils.clamp(1.5 / this.camera.aspect, 1, 1.9);
    this.camera.updateProjectionMatrix();
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    const ratio = Math.min(devicePixelRatio, this.quality.pixelRatio);
    this.camera.aspect = w / h;
    this.setFov(this.fov);
    this.camera.setViewOffset(w, h, this.rightInset / 2, 0, w, h);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.pipeline.resize(size.x, size.y);
  }

  /** Dolicza światła miejsc i łąkę. Wołane raz, gdy obóz już stoi. */
  adopt(glows: THREE.PointLight[], setDensity: (clumps: number) => void): void {
    this.glows = glows;
    this.setDensity = setDensity;
    // Te same światła w obu przebiegach. Inaczej three.js co klatkę przeliczałoby klucze wszystkich materiałów.
    for (const light of [this.sun, this.fill, this.rim, ...glows]) light.layers.enable(FX_LAYER);
    setDensity(this.quality.grass);
    this.lightHearth();
  }

  /** Jak mocno pada, 0..1. */
  get raining(): number {
    return THREE.MathUtils.smoothstep(this.storm.now, 0.35, 0.8);
  }

  private wanted(): QualityName | null {
    const { quality, custom } = this.settings;
    if (quality === 'custom' && custom) return null;
    return quality === 'auto' || quality === 'custom' ? guessQuality(this.renderer) : quality;
  }

  /** Przebudowuje tylko to, co się zmieniło, żeby suwak w menu nie zatrzymywał gry. */
  private use(next: Quality): void {
    const old = this.quality;
    this.quality = next;
    const changed = (...keys: (keyof Quality)[]) => keys.some((key) => old[key] !== next[key]);
    if (changed('maps')) bakeMaps(this.renderer, next.maps);
    if (changed('samples', 'ao', 'fog', 'lens')) {
      const { bokeh, pulse, fade } = this.pipeline;
      this.pipeline.dispose();
      this.pipeline = new Pipeline(this.renderer, next);
      Object.assign(this.pipeline.bokeh, bokeh);
      Object.assign(this.pipeline.pulse, pulse);
      this.pipeline.fade = fade;
    }
    if (changed('shadow')) {
      this.sun.shadow.mapSize.setScalar(next.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (changed('fireShadow')) this.lightHearth();
    if (changed('grass')) this.setDensity(next.grass);
    this.resize();
  }

  private lightHearth(): void {
    const hearth = this.glows[0];
    if (!hearth) return;
    const size = this.quality.fireShadow;
    hearth.castShadow = size > 0;
    if (!size) return;
    hearth.shadow.mapSize.setScalar(size);
    hearth.shadow.autoUpdate = false;
    hearth.shadow.radius = 3.5;
    hearth.shadow.normalBias = 0.05;
    hearth.shadow.bias = -0.002;
    hearth.shadow.camera.near = 0.35;
    hearth.shadow.camera.layers.set(HEARTH_LAYER);
    hearth.shadow.map?.dispose();
    hearth.shadow.map = null;
  }

  /** W trybie auto schodzi o poziom, gdy komputer nie nadąża. W górę nie wraca, żeby obraz się nie wahał. */
  private watchSpeed(delta: number): void {
    if (this.settings.quality !== 'auto' || !this.level || delta > 0.25) return;
    this.slow.frames++;
    this.slow.time += delta;
    if (this.slow.frames < 240) return;
    const average = this.slow.time / this.slow.frames;
    this.slow = { frames: 0, time: 0 };
    const lower = QUALITIES[QUALITIES.indexOf(this.level) - 1];
    // Poniżej 46 klatek na zwykłym monitorze co trzecia się spóźnia i ruch zaczyna rwać.
    if (average <= 1 / 46 || !lower) return;
    this.level = lower;
    this.use(QUALITY[lower]);
  }

  private updateLook(dt: number): void {
    const { look, storm } = this;
    const [a, b, k] = this.settings.daytime === 'auto' ? daytimeAt(new Date()) : [this.settings.daytime, this.settings.daytime, 0] as const;
    const goal = mixLook(LOOKS[a], LOOKS[b], k, copyLook(LOOKS[a]));
    // Wybór innej pory w ustawieniach przechodzi płynnie, jak przyspieszony zachód.
    const name = this.settings.daytime;
    if (!this.daytime) this.daytime = { now: 1, from: goal, to: goal, name };
    if (this.daytime.name !== name) this.daytime = { now: 0, from: copyLook(this.daytime.to), to: goal, name };
    this.daytime.to = goal;
    this.daytime.now = Math.min(1, this.daytime.now + dt / 3.5);
    const smooth = THREE.MathUtils.smoothstep(this.daytime.now, 0, 1);
    if (smooth < 1) mixLook(this.daytime.from, goal, smooth, look);
    else mixLook(goal, goal, 0, look);

    storm.now += THREE.MathUtils.clamp(storm.goal - storm.now, -dt * 0.16, dt * 0.22);
    stormy(look, storm.now);
    frame.wind.value.y = 1 + storm.now * 2.2;
    frame.wet.value = THREE.MathUtils.damp(frame.wet.value, storm.now > 0.45 ? 1 : 0, 0.12, dt);
    frame.lampPower.value = look.lamps;
    this.strikeLightning(dt);

    const [azimuth, elevation] = [look.azimuth * THREE.MathUtils.DEG2RAD, look.elevation * THREE.MathUtils.DEG2RAD];
    frame.sunDirection.value.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
    frame.sunColor.value.copy(look.sun).multiplyScalar(look.sunPower);
    frame.skyColor.value.copy(look.skyLight).multiplyScalar(look.ambient * 0.3);
    frame.zenith.value.copy(look.zenith);
    frame.horizon.value.copy(look.horizon);
    this.sun.color.copy(look.sun);
    this.sun.intensity = look.sunPower;
    this.fill.color.copy(look.skyLight);
    this.fill.groundColor.copy(look.groundLight);
    this.fill.intensity = look.ambient + this.lightning.power * 3;
    // Kontra z drugiej strony niż słońce, żeby sylwetki nie zlewały się z tłem.
    this.rim.color.copy(look.skyLight);
    this.rim.intensity = 0.55 * look.ambient;
    this.rim.position.set(-frame.sunDirection.value.x, 0.7, -Math.abs(frame.sunDirection.value.z) - 0.3).multiplyScalar(30);
    this.sky.apply(look);
    this.sky.flash.value = this.lightning.power;

    const key = `${look.horizon.getHexString()}${look.zenith.getHexString()}${Math.round(look.azimuth)}${Math.round(look.cover * 10)}${Math.round(look.sunPower * 3)}`;
    if (key !== this.bakedLook && (this.bakedAt < 0 || frame.time.value - this.bakedAt > 0.6)) this.bakeEnvironment(key);
  }

  private strikeLightning(dt: number): void {
    const bolt = this.lightning;
    bolt.power = Math.max(0, bolt.power - dt * (bolt.power > 0.5 ? 5 : 1.6));
    if (this.storm.now < 0.7) return;
    bolt.next -= dt;
    if (bolt.next > 0) return;
    // Czasem drugi błysk zaraz po pierwszym, jak w prawdziwym piorunie.
    bolt.next = Math.random() < 0.35 ? 0.16 : 7 + Math.random() * 13;
    bolt.power = 0.45 + Math.random() * 0.55;
    this.onThunder(bolt.power);
  }

  /** Niebo jako źródło odbić dla zbroi, kałuż i jeziora. */
  private bakeEnvironment(key: string): void {
    this.bakedLook = key;
    this.bakedAt = frame.time.value;
    this.mirror.apply(this.look);
    const scene = new THREE.Scene();
    scene.add(this.mirror.mesh);
    const next = this.mirrors.fromScene(scene, 0.02, 0.1, 400);
    this.environment?.dispose();
    this.environment = next;
    this.scene.environment = next.texture;
    this.scene.environmentIntensity = 0.62;
  }

  /** Mapa cieni obejmuje to, na co patrzy kamera, a jej środek skacze o całe teksele, więc cienie nie migoczą. */
  private aimShadows(): void {
    // Stojąc na ziemi, widać obóz aż po las, więc cienie muszą sięgać wszędzie.
    const half = this.closeUp ? 31 : THREE.MathUtils.clamp(this.camera.position.distanceTo(this.controls.target) * 0.85, 17, 31);
    const { shadow } = this.sun;
    if (Math.abs(shadow.camera.right - half) > 0.5) {
      Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half });
      shadow.camera.updateProjectionMatrix();
    }
    const reach = 31 - half;
    const center = this.controls.target.clone().setY(0);
    if (center.length() > reach) center.setLength(reach);
    const direction = frame.sunDirection.value;
    const side = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(side);
    const texel = (shadow.camera.right * 2) / shadow.mapSize.x;
    const snap = (axis: THREE.Vector3) => center.addScaledVector(axis, Math.round(center.dot(axis) / texel) * texel - center.dot(axis));
    snap(side);
    snap(up);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(direction, 62);
    this.sun.target.updateMatrixWorld();
  }
}

/** Pierwszy strzał po nazwie karty; pomiar w trakcie gry poprawi go w dół. */
function guessQuality(renderer: THREE.WebGLRenderer): QualityName {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'low';
  return /intel|uhd|iris|mali|adreno/i.test(name) ? 'medium' : 'high';
}
