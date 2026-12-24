import * as THREE from 'three';
import { isOutline } from './models';

/**
 * Ink outlines double a mesh's triangles but are only a pixel wide far off,
 * and fog hides them anyway: past this they stop being drawn.
 */
export const INK_FAR = 80;

export interface Range {
  /** Drawn only at least this far away (the far-off stand-ins of something detailed). */
  near?: number;
  /** Drawn only closer than this; defaults to the draw distance. */
  far?: number;
}

/**
 * Hides scenery that is too far from the camera to matter, and swaps
 * detailed buildings for simple stand-ins further out. The world is split
 * into baked chunks (see batchStatic); each chunk keeps its bounding sphere
 * and range, and every frame its visibility is set from the camera
 * distance. Fog hides the cut. Cheap enough for a few thousand chunks.
 */
export class DrawDistance {
  private items: { object: THREE.Object3D; center: THREE.Vector3; radius: number; near: number; far: number }[] = [];

  constructor(public range = 200) {}

  /** Track every mesh under `root` on its own. */
  addMeshes(root: THREE.Object3D, range: Range = {}) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const s = o.geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
      const ink = !Array.isArray(o.material) && isOutline(o.material);
      this.add(o, s.center, s.radius, ink ? { ...range, far: Math.min(range.far ?? Infinity, INK_FAR + s.radius) } : range);
    });
  }

  /** Track a whole object by a sphere given in world space. */
  add(object: THREE.Object3D, center: THREE.Vector3, radius: number, range: Range = {}) {
    if (range.near !== undefined || range.far !== undefined) {
      // Snap to the 32 m baking grid, so a chunk and its stand-in swap at the same moment.
      center = new THREE.Vector3((Math.floor(center.x / 32) + 0.5) * 32, center.y, (Math.floor(center.z / 32) + 0.5) * 32);
    }
    this.items.push({ object, center, radius, near: range.near ?? -1, far: range.far ?? -1 });
  }

  update(eye: THREE.Vector3) {
    for (const it of this.items) {
      const d = it.center.distanceTo(eye);
      // Swaps go by the centre so a chunk and its stand-in switch together.
      if (it.near >= 0) it.object.visible = d >= it.near && d - it.radius < this.range;
      else if (it.far >= 0) it.object.visible = d < it.far;
      else it.object.visible = d - it.radius < this.range;
    }
  }

  /** Number of tracked objects drawn right now. */
  get visibleCount() {
    return this.items.reduce((n, it) => n + (it.object.visible ? 1 : 0), 0);
  }
}
