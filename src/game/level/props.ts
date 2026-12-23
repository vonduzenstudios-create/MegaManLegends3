import * as THREE from 'three';
import { model } from '../../engine/models';
import { toonMesh } from '../../engine/toon';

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

export function lampPost() {
  const g = new THREE.Group();
  const pole = toonMesh(new THREE.CylinderGeometry(0.07, 0.1, 3.2, 8), 0x3c4048);
  pole.position.y = 1.6;
  const arm = toonMesh(new THREE.BoxGeometry(0.06, 0.06, 0.6), 0x3c4048);
  arm.position.set(0, 3.1, 0.25);
  const lamp = toonMesh(new THREE.SphereGeometry(0.2, 10, 8), 0xfff2b0, { emissive: 0x806a20 });
  lamp.position.set(0, 2.95, 0.5);
  const base = toonMesh(new THREE.CylinderGeometry(0.2, 0.25, 0.25, 8), 0x3c4048);
  base.position.y = 0.12;
  g.add(pole, arm, lamp, base);
  return g;
}

/** A canvas texture of horizontal stripes, for awnings and banners. */
export function stripeTexture(a: string, b: string, stripes = 6) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  for (let i = 0; i < stripes; i++) {
    g.fillStyle = i % 2 ? b : a;
    g.fillRect((i * 64) / stripes, 0, 64 / stripes + 1, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}
