import * as THREE from 'three';

/**
 * Hides scenery that is too far from the camera to matter. The world is
 * split into baked chunks (see batchStatic); each chunk keeps its bounding
 * sphere, and every frame the ones whose nearest edge is beyond `range`
 * are switched off. Fog hides the cut. Cheap enough to run every frame for
 * a few thousand chunks.
 */
export class DrawDistance {
  private items: { object: THREE.Object3D; center: THREE.Vector3; radius: number; range: number }[] = [];

  constructor(public range = 200) {}

  /** Track every mesh under `root` on its own. `range` overrides the default for these. */
  addMeshes(root: THREE.Object3D, range?: number) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const s = o.geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
      this.items.push({ object: o, center: s.center, radius: s.radius, range: range ?? -1 });
    });
  }

  /** Track a whole object by a sphere given in world space. */
  add(object: THREE.Object3D, center: THREE.Vector3, radius: number, range?: number) {
    this.items.push({ object, center, radius, range: range ?? -1 });
  }

  update(eye: THREE.Vector3) {
    for (const it of this.items) {
      const range = it.range < 0 ? this.range : it.range;
      it.object.visible = it.center.distanceTo(eye) - it.radius < range;
    }
  }

  /** Number of tracked objects drawn right now. */
  get visibleCount() {
    return this.items.reduce((n, it) => n + (it.object.visible ? 1 : 0), 0);
  }
}
