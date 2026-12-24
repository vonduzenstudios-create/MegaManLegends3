import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { batchStatic } from '../../engine/staticBatch';
import { mulberry32 } from '../../engine/noise';
import { model } from '../../engine/models';
import { ruinFloorMaterial } from '../level/paving';
import { Builder, yawOf } from './build';
import { DIRS, Grid } from './grid';
import { type District, UNDERVAULT } from './maps';
import type { Anchor, NetworkSpot } from './runnels';
import { lightShaft } from './textures';

/** The Undervault lies further west again, below and beyond the Runnels. */
export const UNDERVAULT_ORIGIN = new THREE.Vector3(-2000, 0, 0);

const HALL_H = 6;
const CROSSING_H = 9;
const STEP_RISE = 0.28;
const STEPS = 12;
/** Climb this high up a district stairway and you are back in the daylight. */
export const STAIR_TOP = STEP_RISE * (STEPS - 1.5);

export interface Undervault {
  grid: Grid;
  /** Where you arrive coming down each district's stairs. */
  links: Record<District, Anchor & { cell: [number, number] }>;
  ladder: Anchor & { ladder: THREE.Vector3 };
  crawl: Anchor;
  spots: NetworkSpot[];
  /** The sealed reliquary in the crossing, and the lid it lifts. */
  reliquary: { pos: THREE.Vector3; lid: THREE.Object3D; seal: THREE.Object3D };
  spawns: { hoppers: THREE.Vector3[]; turrets: THREE.Vector3[]; flyers: THREE.Vector3[]; crossing: THREE.Vector3[] };
  inCrossing(p: THREE.Vector3): boolean;
  /** Which district stairway, if any, you have just climbed out of. */
  stairTop(p: THREE.Vector3): District | null;
  update(dt: number, time: number): void;
}

export function buildUndervault(scene: THREE.Scene, world: CollisionWorld): Undervault {
  const grid = new Grid(UNDERVAULT, UNDERVAULT_ORIGIN, (ch) => (ch === 'C' ? CROSSING_H : HALL_H));
  const B = new Builder(grid, world);
  const O = grid.origin;
  const rand = mulberry32(91);

  const outside = world.groundHeight;
  world.groundHeight = (x, z) => (x > -2200 && x < -1800 ? O.y : outside(x, z));

  const crossing = grid.cells('C');
  const centre = crossing.reduce((a, { c, r }) => a.add(grid.world(c, r)), new THREE.Vector3()).divideScalar(crossing.length);

  // Floors: one slab per run of open cells along each row.
  const floorMat = ruinFloorMaterial(new THREE.Vector2(centre.x, centre.z), 8);
  for (let r = 0; r < grid.h; r++) {
    let start = -1;
    for (let c = 0; c <= grid.w; c++) {
      const open = c < grid.w && grid.open(c, r);
      if (start >= 0 && !open) {
        const a = grid.local(start, r);
        const b = grid.local(c - 1, r);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(b.x - a.x + 6, 6), floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.copy(B.at((a.x + b.x) / 2, 0.01, a.y));
        floor.receiveShadow = true;
        B.statics.add(floor);
        start = -1;
      }
      if (open && start < 0) start = c;
    }
  }

  // Walls from the vault kit: a lit lower course with plain blocks above.
  B.walls((run, mid, width, i) => {
    const turn = yawOf(run.facing.x, run.facing.y);
    const upper = run.base > 0 ? run.base : 3;
    const rows = Math.max(1, Math.round((run.height - upper) / 3));
    const rowH = (run.height - upper) / rows;
    const p = B.at(mid.x, 0, mid.y);
    if (run.base === 0) B.put(`vault_low${i % 2}`, p, turn, width / 3);
    for (let k = 0; k < rows; k++) B.put(`vault_high${(i + k) % 2}`, p.clone().setY(O.y + upper + k * rowH), turn, width / 3, rowH / 3);
    // Buttresses between bays on long walls.
    if (run.base === 0 && i % 2 === 1 && run.to - run.from > 7) {
      const q = p.clone().add(new THREE.Vector3(run.facing.x * 0.02, 0, run.facing.y * 0.02));
      B.put('buttress_foot', q, turn);
      B.put('buttress_shaft', q.clone().setY(O.y + 0.76), turn, 1, run.height - 1.4);
      B.put('buttress_head', q.clone().setY(O.y + run.height - 0.66), turn);
    }
  });
  B.ceilings();
  for (const { c, r, ch } of grid.cells()) {
    const l = grid.local(c, r);
    const h = grid.heightOf(ch);
    for (const [dx, dz] of [
      [-1.5, -1.5],
      [1.5, -1.5],
      [-1.5, 1.5],
      [1.5, 1.5],
    ])
      B.put('vault_roof', B.at(l.x + dx, h, l.y + dz), 0, 0.75, 1, 0.75, B.roofs);
    const axis = B.straight(c, r);
    if (axis) B.put('vault_beam', B.at(l.x, h, l.y), axis === 'z' ? 0 : Math.PI / 2, 6, 1, 1, B.roofs);
  }

  // --- The crossing: a forest of lamp pillars ------------------------------
  const minX = Math.min(...crossing.map(({ c, r }) => grid.world(c, r).x));
  const maxX = Math.max(...crossing.map(({ c, r }) => grid.world(c, r).x));
  const minZ = Math.min(...crossing.map(({ c, r }) => grid.world(c, r).z));
  const maxZ = Math.max(...crossing.map(({ c, r }) => grid.world(c, r).z));
  for (let x = minX + 3; x < maxX; x += 6) {
    for (let z = minZ + 3; z < maxZ; z += 6) {
      if (Math.abs(x - centre.x) < 1 && Math.abs(z - centre.z) < 1) continue;
      const p = new THREE.Vector3(x, O.y, z);
      B.put('pillar_hall', p);
      world.addBox(p.clone().setY(O.y + 4.5), new THREE.Vector3(1.8, 9, 1.8));
    }
  }
  B.put('arena_glyph', centre.clone().setY(O.y + 0.015), 0, 0.85, 1, 0.85);

  // The reliquary in the middle stays sealed while the crossing's guardians stand.
  const reliquaryPos = centre.clone();
  const rel = B.put('chest', reliquaryPos, 0, 1.3, 1.3, 1.3, scene);
  const relLid = model('chest_lid');
  relLid.position.set(0, 0.6, -0.35);
  rel.add(relLid);
  world.addBox(reliquaryPos.clone().setY(O.y + 0.6), new THREE.Vector3(1.5, 1.2, 1.0));
  const seal = B.put('vault_pad', reliquaryPos.clone().setY(O.y + 0.02), 0, 1.2, 1, 1.2, scene);

  // --- Stairways up to the districts ---------------------------------------
  const links = {} as Undervault['links'];
  for (const { c, r, ch } of grid.cells('NSWE')) {
    const open = B.deadEnd(c, r)!;
    const [dc, dr] = DIRS[open];
    const inward = new THREE.Vector2(dc, -dr);
    const turn = yawOf(inward.x, inward.y);
    for (let i = 0; i < STEPS; i++) {
      const h = STEP_RISE * (i + 1);
      const t = 3 - 0.25 - i * 0.5; // from the open side toward the far wall
      const x = inward.x * t;
      const z = inward.y * t;
      B.put('vault_step', grid.world(c, r, x, h, z), turn);
      const l = grid.local(c, r);
      B.collide(l.x + x, 0, l.y + z, inward.x ? 0.5 : 6, h, inward.x ? 6 : 0.5);
    }
    const shaft = lightShaft(1.4, 2.8, 6, 0xfff2c0, 0.12);
    shaft.position.copy(grid.world(c, r, -inward.x * 1.5, 4, -inward.y * 1.5));
    shaft.rotation.set(inward.y * 0.35, 0, -inward.x * 0.35);
    scene.add(shaft);
    links[ch as District] = { pos: grid.world(c, r, inward.x * 4.5, 0, inward.y * 4.5), yaw: turn, cell: [c, r] };
  }

  const spots: NetworkSpot[] = [];
  // --- The ladder up to the Runnels -----------------------------------------
  const { c: xc, r: xr } = grid.cells('X')[0];
  const xOpen = B.deadEnd(xc, xr) ?? 'e';
  const xIn = new THREE.Vector2(DIRS[xOpen][0], -DIRS[xOpen][1]);
  const ladderWall = grid.world(xc, xr, -xIn.x * 3, 0, -xIn.y * 3);
  B.put('sewer_ladder', ladderWall, yawOf(xIn.x, xIn.y), 1, HALL_H / 8, 1);
  {
    const shaft = lightShaft(0.6, 1.6, HALL_H, 0xffd9a0, 0.09);
    shaft.position.copy(ladderWall).add(new THREE.Vector3(xIn.x * 0.8, HALL_H / 2, xIn.y * 0.8));
    scene.add(shaft);
    for (let i = 0; i < 5; i++) B.put(`vault_rubble${i % 2}`, ladderWall.clone().add(new THREE.Vector3(xIn.x * 1.5 + (rand() - 0.5) * 4, 0, xIn.y * 1.5 + (rand() - 0.5) * 4)), rand() * 6, 0.5, 0.5, 0.5);
  }
  const ladderFoot = ladderWall.clone().add(new THREE.Vector3(xIn.x * 0.5, 0, xIn.y * 0.5));
  spots.push({ pos: ladderFoot, kind: 'ladder', id: 'runnels' });

  // --- The crawlway into the old vault under the hill -----------------------
  const { c: oc, r: or } = grid.cells('O')[0];
  const oOpen = B.deadEnd(oc, or) ?? 'n';
  const oIn = new THREE.Vector2(DIRS[oOpen][0], -DIRS[oOpen][1]);
  const crawlAt = grid.world(oc, or, -oIn.x * 2.6, 0, -oIn.y * 2.6);
  {
    const gap = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.4), new THREE.MeshBasicMaterial({ color: 0x030306 }));
    gap.position.copy(crawlAt).add(new THREE.Vector3(-oIn.x * 0.35, 0.7, -oIn.y * 0.35));
    gap.rotation.y = yawOf(oIn.x, oIn.y);
    scene.add(gap);
    for (let i = 0; i < 6; i++) {
      const s = i < 3 ? -1 : 1;
      B.put(`vault_rubble${i % 2}`, crawlAt.clone().add(new THREE.Vector3(oIn.y * s * (1.2 + rand()), 0, oIn.x * s * (1.2 + rand()))), rand() * 6, 0.7, 0.7, 0.7);
    }
  }
  spots.push({ pos: crawlAt, kind: 'crawl', id: 'old-vault' });

  // --- Chests, junk, tombs and crystals ----------------------------------------
  for (const { c, r } of grid.cells('L')) {
    const back = B.deadEnd(c, r);
    const inward = back ? new THREE.Vector2(DIRS[back][0], -DIRS[back][1]) : new THREE.Vector2(0, -1);
    const p = grid.world(c, r, -inward.x * 1.8, 0, -inward.y * 1.8);
    const chest = B.put('chest', p, yawOf(inward.x, inward.y), 1, 1, 1, scene);
    const lid = model('chest_lid');
    lid.position.set(0, 0.6, -0.35);
    chest.add(lid);
    world.addBox(p.clone().setY(O.y + 0.45), new THREE.Vector3(1.1, 0.9, 1.1));
    spots.push({ pos: p, kind: 'chest', id: `undervault.${c}.${r}`, lid });
  }
  for (const { c, r } of grid.cells('J')) {
    const p = grid.world(c, r, -1.2, 0, 0);
    B.put('junk_heap', p, rand() * 6, 1.3, 1.1, 1.3);
    spots.push({ pos: p, kind: 'junk', id: `undervault.${c}.${r}` });
  }
  const crystals = ['crystal0', 'crystal1', 'crystal2'];
  for (const { c, r, ch } of grid.cells('.=')) {
    const axis = B.straight(c, r);
    if (axis && rand() < 0.35) {
      // A tomb to duck behind, off to one side.
      const side = rand() < 0.5 ? -1 : 1;
      const x = axis === 'z' ? side * 1.3 : 0;
      const z = axis === 'x' ? side * 1.3 : 0;
      B.put('vault_tomb', grid.world(c, r, x, 0, z), axis === 'z' ? Math.PI / 2 : 0);
      const l = grid.local(c, r);
      B.collide(l.x + x, 0, l.y + z, axis === 'z' ? 1 : 2.2, 1.1, axis === 'z' ? 2.2 : 1);
    }
    if (rand() < 0.5) {
      const sx = rand() < 0.5 ? -1 : 1;
      const sz = rand() < 0.5 ? -1 : 1;
      B.put(crystals[Math.floor(rand() * 3)], grid.world(c, r, sx * 2.5, 0, sz * 2.5), rand() * 6, 1 + rand() * 0.6, 1 + rand() * 0.8, 1 + rand() * 0.6);
    }
    if (rand() < 0.4) B.put(`vault_rubble${Math.floor(rand() * 2)}`, grid.world(c, r, (rand() - 0.5) * 4, 0, (rand() - 0.5) * 4), rand() * 6, 0.5, 0.5, 0.5);
    void ch;
  }
  for (const [dx, dz] of [
    [-8, -11],
    [8, -11],
    [-8, 11],
    [8, 11],
  ])
    B.put(crystals[(dx + dz + 30) % 3], centre.clone().add(new THREE.Vector3(dx, 0, dz)), rand() * 6, 1.5, 1.8, 1.5);

  const roof = batchStatic(B.roofs, 24);
  for (const m of roof.children) m.castShadow = false;
  scene.add(roof, batchStatic(B.statics, 24));

  // --- Gravens -------------------------------------------------------------
  const hoppers: THREE.Vector3[] = [];
  const turrets: THREE.Vector3[] = [];
  const flyers: THREE.Vector3[] = [];
  let k = 0;
  const nearStairs = (c: number, r: number) => Object.values(DIRS).some(([dc, dr]) => 'NSWEX'.includes(grid.at(c + dc, r + dr)));
  for (const { c, r } of grid.cells('.=')) {
    if (nearStairs(c, r)) continue;
    const axis = B.straight(c, r);
    if (!axis) {
      if (k % 4 === 0) turrets.push(grid.world(c, r, 1.8, 0, -1.8));
    } else if (k % 3 === 0) hoppers.push(grid.world(c, r));
    else if (k % 5 === 2) flyers.push(grid.world(c, r));
    k++;
  }
  const crossingSpawns = [
    centre.clone().add(new THREE.Vector3(-5, 0, -6)),
    centre.clone().add(new THREE.Vector3(5, 0, -6)),
    centre.clone().add(new THREE.Vector3(-5, 0, 6)),
    centre.clone().add(new THREE.Vector3(5, 0, 6)),
    centre.clone().add(new THREE.Vector3(0, 2.5, -9)),
    centre.clone().add(new THREE.Vector3(0, 2.5, 9)),
  ];

  return {
    grid,
    links,
    ladder: { pos: ladderFoot.clone().add(new THREE.Vector3(xIn.x * 1.5, 0, xIn.y * 1.5)), yaw: yawOf(xIn.x, xIn.y), ladder: ladderFoot },
    crawl: { pos: crawlAt.clone().add(new THREE.Vector3(oIn.x * 1.6, 0, oIn.y * 1.6)), yaw: yawOf(oIn.x, oIn.y) },
    spots,
    reliquary: { pos: reliquaryPos, lid: relLid, seal },
    spawns: { hoppers, turrets, flyers, crossing: crossingSpawns },
    inCrossing(p) {
      const cell = grid.cellOf(p);
      return !!cell && grid.at(cell[0], cell[1]) === 'C';
    },
    stairTop(p) {
      if (p.y - O.y < STAIR_TOP) return null;
      const cell = grid.cellOf(p);
      if (!cell) return null;
      const ch = grid.at(cell[0], cell[1]);
      return 'NSWE'.includes(ch) ? (ch as District) : null;
    },
    update(_dt, time) {
      seal.visible = true;
      seal.scale.setScalar(1.2 + Math.sin(time * 2) * 0.03);
    },
  };
}
