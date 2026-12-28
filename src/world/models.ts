import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { tr } from '../../shared/lang.ts';
import type { LocationId, Species } from '../../shared/protocol.ts';
import { buildCreature } from './creatures/index.ts';
import { STRIKES } from './creatures/motion.ts';
import type { Action, CreatureView } from './creatures/rig.ts';

/** Ruch, który zastępuje brakujący w pliku. */
const SIMILAR: Partial<Record<Action, Action>> = { backhand: 'slash', whirl: 'slash', dash: 'walk' };

/**
 * Podmiana modeli bez zmian w kodzie: wrzuć .glb do public/models/ i wpisz go
 * do public/models/manifest.json. Czego nie ma w manifeście, rysuje się proceduralnie.
 */
interface ModelEntry {
  file: string;
  scale?: number;
  /** Obrót wokół osi Y w stopniach. Model ma patrzeć w +Z. */
  rotation?: number;
}
interface CreatureEntry extends ModelEntry {
  height?: number;
  /** Nazwy klipów animacji w pliku; brakujące spadają do `idle`. */
  clips?: Partial<Record<Action, string>>;
}
interface Manifest {
  buildings?: Partial<Record<LocationId, ModelEntry>>;
  creatures?: Partial<Record<Species, CreatureEntry>>;
}

export class ModelLibrary {
  private buildings = new Map<LocationId, THREE.Object3D>();
  private creatures = new Map<Species, { entry: CreatureEntry; gltf: GLTF }>();

  static async load(base = '/models/'): Promise<ModelLibrary> {
    const library = new ModelLibrary();
    const response = await fetch(`${base}manifest.json`).catch(() => null);
    if (!response?.ok) return library;
    let manifest: Manifest;
    try {
      manifest = (await response.json()) as Manifest;
    } catch (error) {
      console.warn(tr('Błąd składni w manifest.json, zostają modele proceduralne.', 'Syntax error in manifest.json, keeping the procedural models.'), error);
      return library;
    }
    const loader = new GLTFLoader();
    const fetchModel = async (entry: ModelEntry, use: (gltf: GLTF) => void) => {
      try {
        use(await loader.loadAsync(base + entry.file));
      } catch (error) {
        console.warn(tr(`Nie udało się wczytać ${entry.file}, zostaje wersja proceduralna.`, `Could not load ${entry.file}, keeping the procedural version.`), error);
      }
    };
    await Promise.all([
      ...Object.entries(manifest.buildings ?? {}).map(([id, entry]) => fetchModel(entry, (gltf) => {
        library.buildings.set(id as LocationId, place(gltf.scene, entry));
      })),
      ...Object.entries(manifest.creatures ?? {}).map(([id, entry]) => fetchModel(entry, (gltf) => {
        library.creatures.set(id as Species, { entry, gltf });
      })),
    ]);
    return library;
  }

  building(id: LocationId): THREE.Object3D | undefined {
    return this.buildings.get(id);
  }

  /** `color`: numer w palecie sztandarów albo własna barwa płaszcza. */
  creature(species: Species, color: number | string): CreatureView {
    const model = this.creatures.get(species);
    return model ? new GlbCreature(model.entry, model.gltf) : buildCreature(species, color);
  }
}

function place(model: THREE.Object3D, entry: ModelEntry): THREE.Object3D {
  model.scale.setScalar(entry.scale ?? 1);
  model.rotation.y = THREE.MathUtils.degToRad(entry.rotation ?? 0);
  model.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return model;
}

const STRIKE_EVERY = 1.1;

class GlbCreature implements CreatureView {
  readonly root = new THREE.Group();
  readonly height: number;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private clips: Partial<Record<Action, string>>;
  private current: THREE.AnimationAction | undefined;
  private sinceStrike = 0;

  constructor(entry: CreatureEntry, gltf: GLTF) {
    const model = place(cloneSkinned(gltf.scene), entry);
    this.root.add(model);
    this.height = entry.height ?? new THREE.Box3().setFromObject(model).max.y;
    this.clips = entry.clips ?? {};
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
  }

  rush(phase: number, tempo: number): void {
    this.mixer.timeScale = tempo;
    this.sinceStrike = STRIKE_EVERY * phase;
    this.current?.reset();
  }

  animate(action: Action, _t: number, dt: number): boolean {
    const next = this.actions.get(this.clips[action] ?? this.clips[SIMILAR[action] ?? 'idle'] ?? this.clips.idle ?? '');
    if (next !== this.current) {
      this.current?.fadeOut(0.2);
      next?.reset().fadeIn(0.2).play();
      this.current = next;
    }
    this.mixer.update(dt);
    if (!STRIKES.has(action)) return false;
    this.sinceStrike += dt;
    if (this.sinceStrike < STRIKE_EVERY) return false;
    this.sinceStrike = 0;
    return true;
  }
}
