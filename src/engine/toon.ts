import * as THREE from 'three';
import { celRamp } from './models';

const materialCache = new Map<string, THREE.MeshToonMaterial>();

export function toon(color: THREE.ColorRepresentation, opts: { emissive?: THREE.ColorRepresentation } = {}) {
  const key = `${new THREE.Color(color).getHexString()}|${opts.emissive ?? ''}`;
  let mat = materialCache.get(key);
  if (!mat) {
    mat = new THREE.MeshToonMaterial({ color, gradientMap: celRamp });
    if (opts.emissive !== undefined) mat.emissive = new THREE.Color(opts.emissive);
    materialCache.set(key, mat);
  }
  return mat;
}
