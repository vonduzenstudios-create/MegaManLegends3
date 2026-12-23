import * as THREE from 'three';
import type { Box, CollisionWorld } from '../../engine/collision';
import { batchStatic } from '../../engine/staticBatch';
import { mulberry32 } from '../../engine/noise';
import { model } from '../../engine/models';
import { ruinFloorMaterial } from './paving';

/**
 * The ruin interior lives in the same scene, far east of the overworld, so
 * the camera's far plane and fog keep the two from ever seeing each other.
 * Everything below is laid out in local coordinates relative to ORIGIN,
 * running north (+Z) from the entrance to the boss arena.
 */
export const ORIGIN = new THREE.Vector3(1000, 0, 0);

interface Opening {
  from: number;
  to: number;
  top: number;
}

interface RoomSpec {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  height: number;
  south?: Opening;
  north?: Opening;
}

/** Room outlines, south to north. */
const ROOMS: Record<string, RoomSpec> = {
  entry: { x0: -4, x1: 4, z0: 0, z1: 22, height: 6, south: { from: -3, to: 3, top: 4.5 }, north: { from: -4, to: 4, top: 6 } },
  hall: { x0: -13, x1: 13, z0: 22, z1: 48, height: 9, south: { from: -4, to: 4, top: 6 }, north: { from: -3, to: 3, top: 5 } },
  corridor: { x0: -3, x1: 3, z0: 48, z1: 70, height: 5, south: { from: -3, to: 3, top: 5 }, north: { from: -3, to: 3, top: 5 } },
  antechamber: { x0: -7, x1: 7, z0: 70, z1: 78, height: 7, south: { from: -3, to: 3, top: 5 }, north: { from: -4, to: 4, top: 6 } },
  arena: { x0: -20, x1: 20, z0: 78, z1: 118, height: 16, south: { from: -4, to: 4, top: 6 } },
};

export const ARENA = {
  minX: -20,
  maxX: 20,
  minZ: 78,
  maxZ: 118,
  /** Stepping past this line seals the gate and wakes the boss. */
  triggerZ: 81.5,
  center: new THREE.Vector3(0, 0, 100),
};

const ARENA_PILLARS: [number, number][] = [
  [-11, 91],
  [11, 91],
  [-11, 107],
  [11, 107],
];

export interface RuinInterior {
  entry: THREE.Vector3;
  entryYaw: number;
  /** True once you have climbed the stairs back toward the surface. */
  atExit(p: THREE.Vector3): boolean;
  /** Respawn point in front of the boss gate. */
  checkpoint: THREE.Vector3;
  chestSpot: THREE.Vector3;
  chestLid: THREE.Object3D;
  healSpots: THREE.Vector3[];
  spawns: { hoppers: THREE.Vector3[]; turrets: THREE.Vector3[]; flyers: THREE.Vector3[] };
  arenaCenter: THREE.Vector3;
  contains(p: THREE.Vector3): boolean;
  inArena(p: THREE.Vector3): boolean;
  setGate(closed: boolean): void;
  update(dt: number, time: number): void;
}

export function buildRuinInterior(scene: THREE.Scene, world: CollisionWorld): RuinInterior {
  const O = ORIGIN;
  const statics = new THREE.Group();
  const outside = world.groundHeight;
  world.groundHeight = (x, z) => (x > 500 ? O.y : outside(x, z));

  const at = (x: number, y: number, z: number) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);
  const collide = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    world.addBox(at(x, y + h / 2, z), new THREE.Vector3(w, h, d));
  /** Place a model from the vault kit, optionally stretched along its axes. */
  const put = (name: string, x: number, y: number, z: number, turn = 0, sx = 1, sy = 1, sz = 1, parent: THREE.Object3D = statics) => {
    const m = model(name);
    m.position.copy(at(x, y, z));
    m.rotation.y = turn;
    m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
  };
  const rand = mulberry32(42);

  const floorMat = ruinFloorMaterial(new THREE.Vector2(O.x + ARENA.center.x, O.z + ARENA.center.z), 19);
  // Roofs never cast shadows, so the "sun" still lights the floor.
  const roofs = new THREE.Group();

  /**
   * Cover a stretch of wall in three-metre bays. (x, z) is its middle, `turn`
   * the way it faces; the bays stretch a little to fit.
   */
  function wall(x: number, z: number, length: number, y0: number, y1: number, turn: number) {
    const n = Math.max(1, Math.round(length / 3));
    const w = length / n;
    const upper = y0 > 0 ? y0 : 3;
    const rows = Math.max(1, Math.round((y1 - upper) / 3));
    const rowH = (y1 - upper) / rows;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * w - length / 2;
      const px = x + Math.cos(turn) * t;
      const pz = z - Math.sin(turn) * t;
      if (y0 === 0) put(`vault_low${i % 2}`, px, 0, pz, turn, w / 3);
      for (let r = 0; r < rows; r++) put(`vault_high${(i + r) % 2}`, px, upper + r * rowH, pz, turn, w / 3, rowH / 3);
    }
  }

  function buttress(x: number, z: number, h: number, turn: number) {
    put('buttress_foot', x, 0, z, turn);
    put('buttress_shaft', x, 0.76, z, turn, 1, h - 1.4);
    put('buttress_head', x, h - 0.66, z, turn);
  }

  for (const room of Object.values(ROOMS)) buildRoom(room);

  function buildRoom(r: RoomSpec) {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const h = r.height;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.copy(at(cx, 0.01, cz));
    floor.receiveShadow = true;
    statics.add(floor);

    const nx = Math.max(1, Math.round(w / 4));
    const nz = Math.max(1, Math.round(d / 4));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        put('vault_roof', r.x0 + ((i + 0.5) * w) / nx, h, r.z0 + ((j + 0.5) * d) / nz, 0, w / nx / 4, 1, d / nz / 4, roofs);
      }
    }
    collide(cx, h, cz, w + 2, 1, d + 2);

    // East and west walls are solid; north and south may have openings.
    for (const s of [-1, 1]) {
      const x = s < 0 ? r.x0 : r.x1;
      const turn = (-s * Math.PI) / 2;
      wall(x, cz, d, 0, h, turn);
      collide(x + s * 0.5, 0, cz, 1, h, d + 2);
      for (let z = r.z0 + 3; z < r.z1 - 1; z += 6) {
        buttress(x, z, h, turn);
        collide(x - s * 0.3, 0, z, 0.6, h, 0.9);
      }
    }
    for (let z = r.z0 + 3; z < r.z1 - 1; z += 6) put('vault_beam', cx, h, z, 0, w, 1, 1, roofs);

    for (const [z, out, opening] of [
      [r.z0, -1, r.south],
      [r.z1, 1, r.north],
    ] as [number, number, Opening | undefined][]) {
      const turn = out < 0 ? 0 : Math.PI;
      const solid = (from: number, to: number, bottom: number) => {
        if (to - from < 0.01 || h - bottom < 0.01) return;
        wall((from + to) / 2, z, to - from, bottom, h, turn);
        collide((from + to) / 2, bottom, z + out * 0.5, to - from, h - bottom, 1);
      };
      if (!opening) {
        solid(r.x0, r.x1, 0);
        continue;
      }
      solid(r.x0, opening.from, 0);
      solid(opening.to, r.x1, 0);
      solid(opening.from, opening.to, opening.top);
      if (opening.top >= h) continue;
      // Dress the doorway.
      const mid = (opening.from + opening.to) / 2;
      const span = opening.to - opening.from;
      if (opening.from > r.x0) for (const s of [-1, 1]) put('vault_jamb', mid + s * (span / 2 + 0.2), 0, z, turn, 1, opening.top);
      put('vault_lintel', mid, opening.top, z, turn, Math.min(w, span + 1.1));
      put('vault_key', mid, opening.top, z, turn);
    }
  }

  // --- Entry: a stairwell climbing back up to the surface --------------
  for (let i = 0; i < 12; i++) {
    const h = 0.28 * (i + 1);
    const z = -0.25 - i * 0.5;
    put('vault_step', 0, h, z);
    collide(0, 0, z, 6, h, 0.5);
  }
  for (const s of [-1, 1]) {
    wall(s * 3, -3.5, 7, 0, 9, (-s * Math.PI) / 2);
    collide(s * 3.5, 0, -3.5, 1, 9, 7);
  }
  wall(0, -6.5, 6, 0, 9, 0);
  collide(0, 0, -7, 8, 9, 1);
  // A shaft of daylight pouring down the stairs.
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 2.8, 7, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }),
  );
  shaft.position.copy(at(0, 4, -3.2));
  shaft.rotation.x = -0.35;
  scene.add(shaft);

  // --- Hall: pillars, a raised ledge with the chest ----------------------
  for (const [x, z] of [
    [-7, 30],
    [7, 30],
    [-7, 40],
  ]) {
    put('pillar_hall', x, 0, z);
    collide(x, 0, z, 1.8, 9, 1.8);
  }
  put('vault_ledge', 9, 0, 43);
  collide(9, 0, 43, 6, 1.6, 8);
  collide(4.75, 0, 43.5, 2.5, 0.8, 5);
  const chestSpot = at(9.5, 1.6, 45);
  const chest = put('chest', 9.5, 1.6, 45, Math.PI, 1, 1, 1, scene);
  const chestLid = model('chest_lid');
  chestLid.position.set(0, 0.6, -0.35);
  chest.add(chestLid);
  collide(9.5, 1.6, 45, 1.1, 0.9, 0.7);

  // --- Corridor: stone tombs to take cover behind ------------------------
  for (const [x, z, w, h] of [
    [-1.5, 56, 2.2, 1],
    [1.6, 62, 2, 1.2],
    [-1.4, 66.5, 2.4, 0.8],
  ]) {
    put('vault_tomb', x, 0, z, 0, w / 2.2, h);
    collide(x, 0, z, w, h, 1);
  }

  // --- Antechamber: a glowing checkpoint pad in front of the gate ---------
  put('vault_pad', 0, 0, 73.5);

  // --- Arena ---------------------------------------------------------------
  for (const [x, z] of ARENA_PILLARS) {
    put('pillar_arena', x, 0, z);
    collide(x, 0, z, 2.6, 16, 2.6);
  }
  put('arena_glyph', 0, 0.015, 100);

  // The gate slab that drops behind you when the boss wakes.
  const gateOpenY = O.y + 6 + 3;
  const gateClosedY = O.y + 3;
  const gate = put('vault_gate', 0, gateOpenY, 77.6, 0, 1, 1, 1, scene);
  let gateBox: Box | null = null;
  let gateGoal = gateOpenY;

  // Crystal clusters glowing in the corners.
  const crystals: [number, number][] = [
    [-3.2, 6],
    [3.3, 15],
    [-12, 24],
    [12.2, 36],
    [-12, 46],
    [-2.6, 51],
    [2.5, 59],
    [-6, 77],
    [6, 71],
    [-19, 80],
    [19, 80],
    [-19, 116],
    [19, 116],
    [0, 117],
  ];
  crystals.forEach(([x, z], i) => put(`crystal${i % 3}`, x, 0, z, rand() * 6, 1.1 + rand() * 0.7, 1.1 + rand() * 0.9, 1.1 + rand() * 0.7));

  // Rubble strewn about.
  for (let i = 0; i < 26; i++) {
    const room = Object.values(ROOMS)[i % 5];
    const x = room.x0 + 0.8 + rand() * (room.x1 - room.x0 - 1.6);
    const z = room.z0 + 1 + rand() * (room.z1 - room.z0 - 2);
    if (Math.abs(x) < 3) continue;
    const s = 0.5 + rand() * 0.6;
    put(`vault_rubble${i % 2}`, x, 0, z, rand() * 6, s, s, s);
  }

  const roof = batchStatic(roofs, 26);
  for (const m of roof.children) m.castShadow = false;
  scene.add(roof);
  scene.add(batchStatic(statics, 26));

  const v = (x: number, z: number) => at(x, 0, z);
  return {
    entry: v(0, 3),
    entryYaw: 0,
    atExit: (p) => p.x > 500 && p.z - O.z < -3,
    checkpoint: v(0, 73.5),
    chestSpot,
    chestLid,
    healSpots: [v(-5.5, 72), v(5.5, 72)],
    spawns: {
      hoppers: [v(0, 13), v(2, 18), v(-4, 31), v(3, 35), v(-9, 37), v(-2, 44)],
      turrets: [v(-10.5, 45.5), v(10.5, 25.5)],
      flyers: [v(0, 55), v(-1, 61), v(1, 66)],
    },
    arenaCenter: v(0, 100),
    contains: (p) => p.x > 500,
    inArena: (p) => p.x > 500 && p.z - O.z > ARENA.triggerZ,
    setGate(closed) {
      gateGoal = closed ? gateClosedY : gateOpenY;
      if (closed && !gateBox) gateBox = collide(0, 0, 77.6, 8, 6, 0.8);
      if (!closed && gateBox) {
        world.removeBox(gateBox);
        gateBox = null;
      }
    },
    update(dt, time) {
      gate.position.y += Math.sign(gateGoal - gate.position.y) * Math.min(Math.abs(gateGoal - gate.position.y), dt * 14);
      (shaft.material as THREE.MeshBasicMaterial).opacity = 0.1 + Math.sin(time * 0.8) * 0.03;
    },
  };
}
