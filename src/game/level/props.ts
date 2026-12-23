import * as THREE from 'three';
import { model } from '../../engine/models';

/** A run of wooden fence from a to b (ground heights supplied by caller). */
export function fence(a: THREE.Vector3, b: THREE.Vector3) {
  const g = new THREE.Group();
  const len = a.distanceTo(b);
  const posts = Math.max(2, Math.round(len / 2) + 1);
  for (let i = 0; i < posts; i++) {
    const post = model('fencepost');
    post.position.copy(a).lerp(b, i / (posts - 1));
    post.rotation.y = i * 2.4;
    g.add(post);
  }
  // The rails are one unit long, so stretch them to span the run.
  const rail = model('fencerail');
  rail.position.copy(a).add(b).multiplyScalar(0.5);
  rail.rotation.set(-Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)), Math.atan2(b.x - a.x, b.z - a.z), 0, 'YXZ');
  rail.scale.z = len + 0.2;
  g.add(rail);
  return g;
}
