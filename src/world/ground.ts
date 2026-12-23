import * as THREE from 'three';
import { createCamp } from './nature/camp.ts';
import { createGrass } from './nature/grass.ts';
import { createBoard, createFences, createProps } from './nature/props.ts';
import { createMountains, createTerrain } from './nature/terrain.ts';
import { createTrees } from './nature/trees.ts';
import { createLake } from './nature/water.ts';

/** Wszystko, co stoi w miejscu i nie jest budynkiem. Rusza się samo, w shaderach, z zegara i wiatru klatki. */
export function createGround(): { group: THREE.Group; setDensity: (clumps: number) => void } {
  const grass = createGrass();
  const group = new THREE.Group();
  group.add(createTerrain(), createMountains(), createTrees(), createProps(), createFences(), createBoard(), createCamp(), createLake(), grass.group);
  return { group, setDensity: grass.setDensity };
}
