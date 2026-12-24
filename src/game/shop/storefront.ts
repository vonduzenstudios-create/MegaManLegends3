import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { mulberry32 } from '../../engine/noise';
import { batchStatic } from '../../engine/staticBatch';
import { toon } from '../../engine/toon';
import { SHOP_PLOT } from '../level/cityLayout';
import { JUNK } from './catalog';
import { junkMesh } from './junkMesh';

/**
 * The Rattletrap from the street: a lopsided tin shed on downtown's shop
 * plot, its front facing Main Street. Patched walls, a roof that doesn't
 * quite meet them, a crooked sign, a chimney that never stops smoking and
 * junk piled up by the door.
 *
 * Built in the plot's own frame: local +X is out the front, toward the
 * street, then turned to SHOP_PLOT.facing.
 */
export interface Storefront {
  group: THREE.Group;
  /** Stand here and press talk to go in. */
  door: THREE.Vector3;
  /** Where you come back out, and which way you face. */
  exit: { pos: THREE.Vector3; yaw: number };
  smoke: THREE.Vector3;
}

function sheetTexture(base: string, seed: number) {
  const rand = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 10) {
    g.fillStyle = 'rgba(255,255,255,0.13)';
    g.fillRect(x, 0, 3, 128);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(x + 6, 0, 3, 128);
  }
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `rgba(120,55,20,${0.15 + rand() * 0.3})`;
    g.fillRect(rand() * 128, rand() * 30, 2 + rand() * 6, 30 + rand() * 80);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function signTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2d2a26';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#e8c070';
  g.lineWidth = 6;
  g.strokeRect(6, 6, 500, 116);
  g.font = 'bold 70px "Trebuchet MS", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const word = 'RATTLETRAP';
  // Letters each a little off, like they were nailed up one at a time.
  const rand = mulberry32(5);
  const step = 46;
  for (let i = 0; i < word.length; i++) {
    g.save();
    g.translate(256 + (i - (word.length - 1) / 2) * step, 62 + (rand() - 0.5) * 8);
    g.rotate((rand() - 0.5) * 0.25);
    g.fillStyle = i === 4 ? '#9a8a6a' : '#ffcf5a';
    g.fillText(word[i], 0, 0);
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildStorefront(world: CollisionWorld): Storefront {
  const { center, height: y0, facing } = SHOP_PLOT;
  const root = new THREE.Group();
  const rand = mulberry32(99);
  const W = 9; // along local Z (frontage)
  const D = 8; // along local X (depth)
  const H = 4.4;
  const fx = 3; // local X of the front wall; the back half of the plot is a yard

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0, rz = 0) =>
    add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, 0, ry, rz);

  const sheets = ['#6f8a8c', '#a8743c', '#8c8478', '#5c6f52', '#7a5a8a'].map((c, i) => new THREE.MeshToonMaterial({ map: sheetTexture(c, i + 10) }));
  const wood = toon(0x5a3a22);
  const iron = toon(0x3c3c40);
  const brass = toon(0xc9a040);

  // The shed itself: a box of patched panels.
  box(D, 0.3, W, toon(0x6a6058), fx - D / 2, 0.15, 0);
  const panel = (x: number, z: number, w: number, ry: number) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, H + rand() * 0.4, 0.08), sheets[Math.floor(rand() * sheets.length)]);
    p.position.set(x, H / 2, z);
    p.rotation.set(0, ry, (rand() - 0.5) * 0.04);
    p.castShadow = p.receiveShadow = true;
    root.add(p);
  };
  // Front wall, with a gap for the door in the middle.
  for (let z = -W / 2 + 0.75; z < W / 2; z += 1.5) {
    if (Math.abs(z) < 1.2) continue;
    panel(fx, z, 1.56, Math.PI / 2);
  }
  box(0.1, H - 2.8, 2.4, sheets[1], fx, 2.8 + (H - 2.8) / 2, 0, 0);
  for (let z = -W / 2 + 0.75; z < W / 2; z += 1.5) panel(fx - D, z, 1.56, Math.PI / 2);
  for (let x = fx - D + 0.8; x < fx; x += 1.6) {
    panel(x, -W / 2, 1.66, 0);
    panel(x, W / 2, 1.66, 0);
  }
  // Door: an open dark doorway with a lit interior glow and a frame.
  const doorway = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.8), new THREE.MeshBasicMaterial({ color: 0x3a2412 }));
  doorway.position.set(fx + 0.02, 1.4, 0);
  doorway.rotation.y = Math.PI / 2;
  root.add(doorway);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.6), new THREE.MeshBasicMaterial({ color: 0xffb860, transparent: true, opacity: 0.35 }));
  glow.position.set(fx + 0.03, 1.2, 0.2);
  glow.rotation.y = Math.PI / 2;
  root.add(glow);
  box(0.25, 2.9, 0.2, wood, fx + 0.05, 1.45, -1.2);
  box(0.25, 2.9, 0.2, wood, fx + 0.05, 1.45, 1.2);
  box(0.25, 0.22, 2.6, wood, fx + 0.05, 2.9, 0);
  // Windows: one boarded up, one with a cracked pane and a lamp behind it.
  const pane = new THREE.MeshBasicMaterial({ color: 0xffd890 });
  add(new THREE.PlaneGeometry(1.3, 1), pane, fx + 0.06, 2, 2.9, 0, Math.PI / 2, 0);
  box(0.12, 0.08, 1.5, wood, fx + 0.1, 2, 2.9);
  box(0.12, 1.2, 0.08, wood, fx + 0.1, 2, 2.9);
  for (let i = 0; i < 3; i++) box(0.1, 0.22, 1.6, toon(0x7a5a3a), fx + 0.1, 1.6 + i * 0.35, -2.9, 0, 0).rotation.x = (rand() - 0.5) * 0.3;

  // Roof: a single slope of tin that overhangs the front, propped on posts.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(D + 2.2, 0.12, W + 1), sheets[2]);
  roof.position.set(fx - D / 2 + 0.8, H + 0.55, 0);
  roof.rotation.z = -0.14;
  roof.castShadow = true;
  root.add(roof);
  for (const z of [-W / 2, W / 2]) box(0.16, H + 0.4, 0.16, wood, fx + 1.6, (H + 0.4) / 2, z * 0.9);
  // A patch of a different metal, nailed on crooked.
  box(2, 0.05, 1.6, sheets[4], fx - 2, H + 0.95, -1.5, 0.3, -0.14);

  // Chimney with a cowl.
  const chimney = add(new THREE.CylinderGeometry(0.3, 0.34, 2.6, 10), iron, fx - D + 1.5, H + 1.8, W / 2 - 1.5);
  add(new THREE.ConeGeometry(0.5, 0.4, 10), iron, chimney.position.x, H + 3.3, chimney.position.z);

  // The sign, tilted, hung from chains on a beam over the door.
  box(0.2, 0.2, 5.4, wood, fx + 1.4, H + 0.15, 0);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshBasicMaterial({ map: signTexture(), side: THREE.DoubleSide }));
  sign.position.set(fx + 1.45, H - 0.75, 0);
  sign.rotation.set(0, Math.PI / 2, 0.05);
  root.add(sign);
  for (const z of [-1.8, 1.8]) box(0.03, 0.5, 0.03, iron, fx + 1.45, H - 0.1, z);

  // A spare wheel hung on the wall and a bell by the door.
  add(new THREE.TorusGeometry(0.5, 0.16, 8, 18), toon(0x26262a), fx + 0.2, 2.6, -1.9, 0, Math.PI / 2, 0);
  add(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), brass, fx + 0.4, 2.55, 1.45);

  // Junk piles out front, and a crate or two.
  for (const [x, z] of [
    [fx + 1.2, 3.4],
    [fx + 0.9, -3.6],
  ]) {
    for (let i = 0; i < 7; i++) {
      const j = JUNK[Math.floor(rand() * JUNK.length)];
      const m = junkMesh(j.id, j.color);
      m.scale.setScalar(1.6 + rand());
      m.position.set(x + (rand() - 0.5) * 1.1, 0.3 + rand() * 0.4, z + (rand() - 0.5) * 1.1);
      m.rotation.set(rand() * 0.8, rand() * 6, rand() * 0.8);
      root.add(m);
    }
    box(1.2, 0.5, 1.2, toon(0x6a5a48), x, 0.25, z);
  }
  box(0.9, 0.9, 0.9, toon(0x8a6238), fx + 0.6, 0.45, 4.1, 0.3);
  box(0.7, 0.7, 0.7, toon(0x9a7444), fx + 0.65, 1.25, 4.05, 0.7);
  // An old barrel with a broom stuck in it.
  add(new THREE.CylinderGeometry(0.4, 0.4, 1, 12), toon(0x3a6a8a), fx + 1.1, 0.5, -2.3);
  add(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 5), toon(0x8a6238), fx + 1.1, 1.2, -2.3, 0.2, 0, 0.2);

  // Into the world.
  const baked = batchStatic(root);
  const group = new THREE.Group();
  group.add(baked);
  group.position.set(center.x, y0, center.y);
  group.rotation.y = facing - Math.PI / 2;

  const toWorld = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y).add(group.position);
  // Colliders: the shed (in two halves either side of the door), posts, piles.
  const collide = (x: number, z: number, w: number, d: number, h: number) => {
    const a = toWorld(x - w / 2, 0, z - d / 2);
    const b = toWorld(x + w / 2, h, z + d / 2);
    const min = a.clone().min(b);
    const max = a.clone().max(b);
    world.addBox(min.clone().add(max).multiplyScalar(0.5), max.sub(min));
  };
  collide(fx - D / 2, -W / 4 - 0.6, D, W / 2 - 1.2, H + 1);
  collide(fx - D / 2, W / 4 + 0.6, D, W / 2 - 1.2, H + 1);
  collide(fx - D / 2 - 0.4, 0, D - 0.8, 2.4, H + 1);
  collide(fx + 1.2, 3.4, 1.3, 1.3, 0.9);
  collide(fx + 0.9, -3.6, 1.3, 1.3, 0.9);
  collide(fx + 0.6, 4.1, 0.9, 0.9, 1.6);
  collide(fx + 1.1, -2.3, 0.8, 0.8, 1);

  const out = facing; // yaw that faces the street
  return {
    group,
    door: toWorld(fx + 0.6, 0, 0),
    exit: { pos: toWorld(fx + 2.2, 0, 0), yaw: out },
    smoke: toWorld(fx - D + 1.5, H + 3.5, W / 2 - 1.5),
  };
}
