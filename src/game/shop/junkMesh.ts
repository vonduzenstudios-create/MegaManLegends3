import * as THREE from 'three';
import { toon } from '../../engine/toon';

/**
 * Little code-built models for each piece of junk, about 0.3 m across.
 * They're shared between world pickups and the shop's shelves, so shapes are
 * cached and only the group around them is new.
 */
const geo = {
  coil: new THREE.TorusKnotGeometry(0.08, 0.02, 48, 6, 1, 6),
  gear: (() => {
    const shape = new THREE.Shape();
    const teeth = 8;
    for (let i = 0; i <= teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const r = i % 2 ? 0.1 : 0.13;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.035, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
    g.center();
    return g;
  })(),
  ring: new THREE.TorusGeometry(0.09, 0.03, 6, 14),
  cell: new THREE.CylinderGeometry(0.06, 0.06, 0.2, 10),
  cap: new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8),
  lens: new THREE.CylinderGeometry(0.12, 0.12, 0.04, 18),
  shard: new THREE.TetrahedronGeometry(0.12, 0),
  kettle: new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
  spout: new THREE.CylinderGeometry(0.015, 0.03, 0.14, 6),
  valve: new THREE.CylinderGeometry(0.045, 0.045, 0.2, 8),
  bead: new THREE.SphereGeometry(0.06, 8, 6),
  box: new THREE.BoxGeometry(0.2, 0.13, 0.14),
  pot: new THREE.CylinderGeometry(0.09, 0.07, 0.15, 10),
  wheel: new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12),
  axle: new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6),
  nozzle: new THREE.CylinderGeometry(0.05, 0.11, 0.18, 12, 1, true),
  stone: new THREE.IcosahedronGeometry(0.1, 1),
  needle: new THREE.ConeGeometry(0.025, 0.24, 6),
  bulb: new THREE.SphereGeometry(0.09, 10, 8),
  jar: new THREE.CylinderGeometry(0.08, 0.08, 0.18, 10),
  eye: new THREE.SphereGeometry(0.09, 12, 8),
};

const glow = (color: number) => new THREE.MeshBasicMaterial({ color });
const iron = toon(0x55555a);
const brass = toon(0xc9a040);

/** A piece of junk, its feet at the origin. */
export function junkMesh(id: string, color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = toon(color);
  const add = (geometry: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  switch (id.replace(/^junk\./, '')) {
    case 'bent-spring':
      add(geo.coil, mat, 0, 0.1, 0, 0.6, 0, 0.3);
      break;
    case 'gear-clump':
      add(geo.gear, mat, 0, 0.13, 0, 0.2, 0, 0);
      add(geo.gear, mat, 0.08, 0.08, 0.05, 1.2, 0.4, 0);
      add(geo.gear, toon(0x8a5030), -0.06, 0.06, -0.04, 1.4, -0.3, 0.6).scale.setScalar(0.7);
      break;
    case 'copper-snarl':
      add(geo.ring, mat, 0, 0.1, 0, 0.3, 0, 0);
      add(geo.ring, mat, 0.02, 0.1, 0, 1.3, 0.6, 0);
      add(geo.ring, mat, -0.02, 0.1, 0.02, 0.6, 1.4, 1);
      break;
    case 'sooty-cell':
      add(geo.cell, mat, 0, 0.1, 0);
      add(geo.cap, brass, 0, 0.215, 0);
      add(geo.cell, mat, 0.12, 0.06, 0, 0, 0, Math.PI / 2).scale.set(0.9, 0.8, 0.9);
      break;
    case 'cracked-lens':
      add(geo.lens, new THREE.MeshToonMaterial({ color, transparent: true, opacity: 0.75 }), 0, 0.12, 0, Math.PI / 2 - 0.3);
      add(geo.ring, iron, 0, 0.12, 0, -0.3).scale.set(1.35, 1.35, 0.6);
      break;
    case 'porcelain-shard':
      add(geo.shard, toon(0xf0f4ff), 0, 0.08, 0, 0.4, 0.2, 0.8);
      add(geo.shard, mat, 0.05, 0.06, 0.04, 1, 0.8, 0).scale.setScalar(0.6);
      break;
    case 'dented-kettle': {
      const k = add(geo.kettle, mat, 0, 0, 0);
      k.scale.set(1, 1, 0.88);
      add(geo.spout, mat, 0.13, 0.09, 0, 0, 0, -0.9);
      add(geo.ring, iron, 0, 0.16, 0, 0, Math.PI / 2, 0).scale.setScalar(0.8);
      break;
    }
    case 'brass-valve':
      add(geo.valve, mat, 0, 0.05, 0, 0, 0, Math.PI / 2);
      add(geo.ring, toon(0xa83a2a), 0, 0.15, 0, Math.PI / 2).scale.setScalar(0.8);
      add(geo.cap, mat, 0, 0.1, 0).scale.set(1, 3, 1);
      break;
    case 'fused-beads':
      add(geo.bead, glow(color), 0, 0.06, 0);
      add(geo.bead, toon(0x5ab0ff), 0.07, 0.06, 0.02);
      add(geo.bead, toon(0xffd05a), -0.03, 0.06, 0.07);
      add(geo.bead, toon(0xff7ab0), 0.02, 0.13, 0.03).scale.setScalar(0.8);
      break;
    case 'music-box':
      add(geo.box, mat, 0, 0.065, 0);
      add(geo.box, toon(0x6a3a6a), -0.02, 0.17, -0.05, -0.9, 0, 0).scale.set(1, 0.2, 1);
      add(geo.axle, brass, 0.13, 0.07, 0, 0, 0, Math.PI / 2).scale.set(1, 0.3, 1);
      break;
    case 'clay-pot':
      add(geo.pot, mat, 0, 0.075, 0, 0.1, 0, 0.15);
      add(geo.ring, toon(0x302020), 0, 0.15, 0, Math.PI / 2).scale.setScalar(0.9);
      add(geo.bead, glow(0xff8a3a), 0, 0.14, 0).scale.set(1, 0.3, 1);
      break;
    case 'sumper-eye':
      add(geo.eye, toon(0xe8f0f0), 0, 0.09, 0);
      add(geo.lens, glow(color), 0, 0.09, 0.075, Math.PI / 2).scale.set(0.45, 0.6, 0.45);
      add(geo.ring, toon(0xb87333), 0, 0.09, 0, 0).scale.setScalar(1.05);
      break;
    case 'glow-sludge':
      add(geo.jar, new THREE.MeshToonMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.45 }), 0, 0.09, 0);
      add(geo.jar, glow(color), 0, 0.06, 0).scale.set(0.85, 0.6, 0.85);
      add(geo.cap, iron, 0, 0.19, 0).scale.set(2.6, 1, 2.6);
      break;
    case 'lamp-bulb':
      add(geo.bulb, new THREE.MeshToonMaterial({ color, transparent: true, opacity: 0.7 }), 0, 0.14, 0);
      add(geo.cap, brass, 0, 0.04, 0).scale.set(1.6, 2.5, 1.6);
      break;
    case 'roller-wheels':
      add(geo.axle, iron, 0, 0.07, 0, 0, 0, Math.PI / 2);
      add(geo.wheel, mat, -0.1, 0.07, 0, 0, 0, Math.PI / 2);
      add(geo.wheel, mat, 0.1, 0.07, 0, 0, 0, Math.PI / 2);
      break;
    case 'thruster-nozzle': {
      const n = add(geo.nozzle, mat, 0, 0.1, 0, 0.3);
      (n.material as THREE.Material).side = THREE.DoubleSide;
      add(geo.ring, toon(0x2a2a2e), 0, 0.19, 0.03, Math.PI / 2 + 0.3).scale.setScalar(0.6);
      add(geo.lens, glow(0x4ab0ff), 0, 0.02, -0.03, 0.3).scale.set(0.7, 0.3, 0.7);
      break;
    }
    case 'humming-stone':
      add(geo.stone, glow(color), 0, 0.1, 0, 0.4, 0.3, 0).scale.set(1, 0.8, 0.9);
      add(geo.stone, toon(0x3a4a50), 0.02, 0.07, 0.02, 1, 0, 0.4).scale.set(1.1, 0.6, 1.05);
      break;
    case 'compass-needle':
      add(geo.needle, mat, 0, 0.03, 0, Math.PI / 2, 0, 0);
      add(geo.needle, toon(0xe8e8e8), 0, 0.03, -0.2, -Math.PI / 2, 0, 0).scale.set(1, 0.7, 1);
      add(geo.cap, brass, 0, 0.03, -0.1);
      break;
    default:
      add(geo.stone, mat, 0, 0.1, 0);
  }
  return g;
}
