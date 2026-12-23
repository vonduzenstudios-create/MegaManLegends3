import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Bakes every mesh under `root` into one merged mesh per material, so a
 * level made of hundreds of primitives costs a handful of draw calls.
 * Only use for scenery that never moves. With `cell`, meshes are also split
 * into a grid of that size so off-screen parts of a big level are culled.
 */
export function batchStatic(root: THREE.Object3D, cell = 0): THREE.Group {
  root.updateMatrixWorld(true);
  const buckets = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean }>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const at = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const key = cell ? `${o.material.id}|${Math.floor(at.x / cell)}|${Math.floor(at.z / cell)}` : `${o.material.id}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: o.material, geos: [], cast: false, receive: false };
      buckets.set(key, bucket);
    }
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    turnOutlines(geo, o.matrixWorld);
    // Mirrored transforms flip winding; outlines rely on it being right.
    if (o.matrixWorld.determinant() < 0) flipWinding(geo);
    bucket.geos.push(geo);
    bucket.cast ||= o.castShadow;
    bucket.receive ||= o.receiveShadow;
  });

  const out = new THREE.Group();
  for (const { material, geos, cast, receive } of buckets.values()) {
    const indexed = geos.filter((g) => g.index);
    const plain = geos.filter((g) => !g.index);
    for (const set of [indexed, plain]) {
      if (!set.length) continue;
      const merged = mergeGeometries(normalizeAttributes(set));
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      mesh.raycast = () => {};
      out.add(mesh);
    }
    for (const g of geos) g.dispose();
  }
  return out;
}

/** mergeGeometries needs identical attribute sets; keep the common ones. */
function normalizeAttributes(geos: THREE.BufferGeometry[]) {
  const common = Object.keys(geos[0].attributes).filter((name) => geos.every((g) => g.getAttribute(name)));
  for (const g of geos) {
    for (const name of Object.keys(g.attributes)) if (!common.includes(name)) g.deleteAttribute(name);
    g.morphAttributes = {};
    g.clearGroups();
  }
  return geos;
}

function flipWinding(geo: THREE.BufferGeometry) {
  const index = geo.index;
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, a);
    }
  }
}

/** Outline directions are a custom attribute, so rotate them by hand. */
function turnOutlines(geo: THREE.BufferGeometry, m: THREE.Matrix4) {
  const attr = geo.getAttribute('aOutline');
  if (!attr) return;
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const v = new THREE.Vector3();
  for (let i = 0; i < attr.count; i++) {
    v.fromBufferAttribute(attr, i);
    const len = v.length();
    if (len > 0) v.applyMatrix3(nm).setLength(len);
    attr.setXYZ(i, v.x, v.y, v.z);
  }
}
