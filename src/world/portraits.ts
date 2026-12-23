import * as THREE from 'three';
import type { Species } from '../../shared/protocol.ts';
import type { ModelLibrary } from './models.ts';

const SIZE = 112;
const cache = new Map<string, string>();

/** Portret renderowany z prawdziwego modelu, więc po podmianie na .glb też się zgadza. */
export function portrait(renderer: THREE.WebGLRenderer, models: ModelLibrary, environment: THREE.Texture | null, species: Species, color: number | string): string {
  const key = `${species}-${color}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const scene = new THREE.Scene();
  scene.environment = environment;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight('#aab6ff', '#6b4a34', 1.6));
  const key1 = new THREE.DirectionalLight('#ffd0a0', 3.4);
  key1.position.set(-2, 3, 4);
  const rim = new THREE.DirectionalLight('#8f9cff', 2.4);
  rim.position.set(3, 2, -3);
  scene.add(key1, rim);
  const view = models.creature(species, color);
  view.root.rotation.y = -0.38;
  for (let i = 0; i < 30; i++) view.animate('idle', 0, 0.05);
  scene.add(view.root);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
  // Popiersie: górne 60% postaci, żeby twarz była czytelna w małej ramce.
  const focus = view.height * 0.7;
  camera.position.set(0, focus + 0.25, view.height * 1.45);
  camera.lookAt(0, focus, 0);

  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const previous = renderer.getRenderTarget();
  const [clear, alpha] = [renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha()];
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  renderer.setRenderTarget(previous);
  renderer.setClearColor(clear, alpha);
  target.dispose();
  view.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    const row = (SIZE - 1 - y) * SIZE * 4;
    image.data.set(pixels.subarray(row, row + SIZE * 4), y * SIZE * 4);
  }
  context.putImageData(image, 0, 0);
  const url = canvas.toDataURL();
  cache.set(key, url);
  return url;
}
