import * as THREE from 'three';
import type { CollisionWorld } from '../../../engine/collision';
import { terrainHeight } from '../layout';
import { DISTRICT_LIST, ROADS, SHOP_PLOT, type District } from '../cityLayout';
import { flagstoneMaterial, streetMaterial } from '../paving';

export interface City {
  /** Static scenery to bake, one group per district so each can be hidden from afar. */
  districts: { district: District | null; scenery: THREE.Group }[];
  /** Area name for a spot, or null outside every district. */
  areaAt(p: THREE.Vector3): string | null;
}

/** Builds the four city districts and the roads between them. */
export function buildCity(_world: CollisionWorld): City {
  const roads = new THREE.Group();
  const street = streetMaterial();
  for (const road of ROADS) roads.add(roadMesh(road.points, road.half, street));

  const districts: City['districts'] = [{ district: null, scenery: roads }];
  const flags = flagstoneMaterial();
  for (const d of DISTRICT_LIST) {
    const scenery = new THREE.Group();
    scenery.add(groundPatch(d.center.x, d.center.y, d.half.x * 2, d.half.y * 2, flags));
    districts.push({ district: d, scenery });
  }

  // Mark out the empty repair-shop plot with low kerbs until the shop is built.
  const plot = districts.find((e) => e.district?.id === 'downtown')!.scenery;
  plot.add(plotMarker());

  return {
    districts,
    areaAt(p) {
      for (const d of DISTRICT_LIST) {
        if (Math.abs(p.x - d.center.x) < d.half.x + 2 && Math.abs(p.z - d.center.y) < d.half.y + 2) return d.name;
      }
      return null;
    },
  };
}

/** A ribbon of paving that follows the ground along a road. */
function roadMesh(points: [number, number, number][], half: number, material: THREE.Material) {
  const pts = points.map(([x, z]) => new THREE.Vector2(x, z));
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = a.distanceTo(b);
    const dir = b.clone().sub(a).normalize();
    const side = new THREE.Vector2(-dir.y, dir.x);
    // Run each segment a little past its ends so joints have no gaps.
    const ext = i < pts.length - 2 ? half : 0;
    const steps = Math.ceil(len + ext);
    const across = Math.max(2, Math.round(half));
    const base = pos.length / 3;
    for (let s = 0; s <= steps; s++) {
      const t = Math.min(len + ext, s);
      for (let k = 0; k <= across; k++) {
        const o = (k / across) * 2 - 1;
        const x = a.x + dir.x * t + side.x * o * half;
        const z = a.y + dir.y * t + side.y * o * half;
        pos.push(x, terrainHeight(x, z) + 0.05, z);
      }
    }
    for (let s = 0; s < steps; s++) {
      for (let k = 0; k < across; k++) {
        const r0 = base + s * (across + 1) + k;
        const r1 = r0 + across + 1;
        index.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // Winding may face down depending on direction; make sure the ribbon faces up.
  if (geo.getAttribute('normal').getY(0) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    geo.setIndex(index);
    geo.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Flat paving over a district's footprint. */
function groundPatch(cx: number, cz: number, w: number, d: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(cx, terrainHeight(cx, cz) + 0.03, cz);
  mesh.receiveShadow = true;
  return mesh;
}

function plotMarker() {
  const g = new THREE.Group();
  const mat = new THREE.MeshToonMaterial({ color: 0x8a7a68 });
  const { center, size, height } = SHOP_PLOT;
  for (const [x, z, w, d] of [
    [0, -size.y / 2, size.x, 0.3],
    [0, size.y / 2, size.x, 0.3],
    [size.x / 2, 0, 0.3, size.y],
  ]) {
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), mat);
    kerb.position.set(center.x + x, height + 0.12, center.y + z);
    g.add(kerb);
  }
  return g;
}
