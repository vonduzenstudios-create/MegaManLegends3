import * as THREE from 'three';
import type { Box, CollisionWorld } from '../../engine/collision';
import { batchStatic } from '../../engine/staticBatch';
import { mulberry32 } from '../../engine/noise';
import { model } from '../../engine/models';
import { Builder, yawOf } from './build';
import { DIRS, type Dir, Grid } from './grid';
import { CELL, type District, RUNNELS } from './maps';
import { channelMaterial, flatQuads, lightShaft, walkwayMaterial, waterMaterial } from './textures';

/**
 * The Runnels sit far to the south of everything, out of sight of the city.
 * (The old vault is at x +1000 and the repair shop at x -1000.)
 */
export const RUNNELS_ORIGIN = new THREE.Vector3(0, 0, -1500);

const TUNNEL_H = 5;
const CISTERN_H = 8;
const CHANNEL_DEPTH = 0.75;
const WATER_Y = -0.4;
/** Channel bitmap: ten sub-cells across each cell; the channel is the middle four. */
const SUB = 10;
const SUB_SIZE = CELL / SUB;

export const isWet = (ch: string) => ch === '.' || ch === 'G';

export interface Anchor {
  pos: THREE.Vector3;
  yaw: number;
}

export interface NetworkSpot {
  pos: THREE.Vector3;
  kind: 'chest' | 'junk' | 'valve' | 'ladder' | 'hole' | 'crawl';
  id: string;
  /** For a chest: its lid, to swing open. */
  lid?: THREE.Object3D;
}

export interface Runnels {
  grid: Grid;
  /** Where you stand on arriving from each district, and the ladder up. */
  links: Record<District, Anchor & { ladder: THREE.Vector3 }>;
  hole: Anchor & { ladder: THREE.Vector3 };
  spots: NetworkSpot[];
  spawns: { sumpers: THREE.Vector3[]; flyers: THREE.Vector3[] };
  inCistern(p: THREE.Vector3): boolean;
  inWater(p: THREE.Vector3): boolean;
  setGrates(open: boolean, instant?: boolean): void;
  spinValve(dt: number): void;
  update(dt: number, time: number): void;
}

export function buildRunnels(scene: THREE.Scene, world: CollisionWorld): Runnels {
  const grid = new Grid(RUNNELS, RUNNELS_ORIGIN, (ch) => (ch === 'C' ? CISTERN_H : TUNNEL_H));
  const B = new Builder(grid, world);
  const O = grid.origin;
  const rand = mulberry32(77);

  // --- The channel, as a bitmap of 0.6 m squares -------------------------
  const BW = grid.w * SUB;
  const BH = grid.h * SUB;
  const wet = new Uint8Array(BW * BH);
  const mark = (gx0: number, gz0: number, gx1: number, gz1: number) => {
    for (let z = gz0; z <= gz1; z++) for (let x = gx0; x <= gx1; x++) wet[z * BW + x] = 1;
  };
  for (const { c, r, ch } of grid.cells()) {
    if (!isWet(ch)) continue;
    const x0 = c * SUB;
    const z0 = r * SUB;
    mark(x0 + 3, z0 + 3, x0 + 6, z0 + 6);
    for (const [d, [dc, dr]] of Object.entries(DIRS) as [Dir, [number, number]][]) {
      if (!isWet(grid.at(c + dc, r + dr))) continue;
      if (d === 'e') mark(x0 + 7, z0 + 3, x0 + 9, z0 + 6);
      if (d === 'w') mark(x0, z0 + 3, x0 + 2, z0 + 6);
      if (d === 's') mark(x0 + 3, z0 + 7, x0 + 6, z0 + 9);
      if (d === 'n') mark(x0 + 3, z0, x0 + 6, z0 + 2);
    }
  }
  const isChannel = (gx: number, gz: number) => gx >= 0 && gz >= 0 && gx < BW && gz < BH && wet[gz * BW + gx] === 1;
  /** Local x of a bitmap column's west edge, and z of a bitmap row's north edge. */
  const bx = (gx: number) => gx * SUB_SIZE - grid.w * (CELL / 2);
  const bz = (gz: number) => grid.h * (CELL / 2) - gz * SUB_SIZE;

  const outside = world.groundHeight;
  world.groundHeight = (x, z) => {
    if (z > O.z - 200 && z < O.z + 200) {
      const gx = Math.floor((x - O.x + grid.w * (CELL / 2)) / SUB_SIZE);
      const gz = Math.floor((grid.h * (CELL / 2) - (z - O.z)) / SUB_SIZE);
      return O.y + (isChannel(gx, gz) ? -CHANNEL_DEPTH : 0);
    }
    return outside(x, z);
  };

  // Floors: walkway where the bitmap is dry, silt and water where it is wet.
  const dry: [number, number, number, number][] = [];
  const chan: [number, number, number, number][] = [];
  for (let gz = 0; gz < BH; gz++) {
    let start = -1;
    let kind = -1;
    for (let gx = 0; gx <= BW; gx++) {
      const open = gx < BW && grid.open(Math.floor(gx / SUB), Math.floor(gz / SUB));
      const k = open ? (isChannel(gx, gz) ? 1 : 0) : -1;
      if (start >= 0 && k !== kind) {
        (kind ? chan : dry).push([bx(start), bz(gz + 1), bx(gx), bz(gz)]);
        start = -1;
      }
      if (k >= 0 && start < 0) {
        start = gx;
        kind = k;
      }
    }
  }
  const walk = new THREE.Mesh(flatQuads(dry, 0.005, O, 3), walkwayMaterial());
  const bed = new THREE.Mesh(flatQuads(chan, -CHANNEL_DEPTH, O, 2), channelMaterial());
  walk.receiveShadow = bed.receiveShadow = true;
  scene.add(walk, bed);
  const waterMat = waterMaterial();
  const water = new THREE.Mesh(flatQuads(chan, WATER_Y, O, 2.5), waterMat);
  water.renderOrder = 2;
  scene.add(water);

  // Curbs line every edge of the channel and keep you from walking up out of it.
  const curb = (x: number, z: number, length: number, axis: 'x' | 'z', toward: 1 | -1) => {
    // `toward` is the side the channel lies on, along the other axis.
    const turn = axis === 'z' ? (toward > 0 ? 0 : Math.PI) : toward > 0 ? -Math.PI / 2 : Math.PI / 2;
    B.put('sewer_curb', B.at(x, 0, z), turn, 1, 1, length);
    const off = 0.14 * -toward;
    if (axis === 'z') B.collide(x + off, -1, z, 0.28, 1, length);
    else B.collide(x, -1, z + off, length, 1, 0.28);
  };
  // Vertical edges (between columns).
  for (let gx = 1; gx < BW; gx++) {
    let start = -1;
    let side = 0;
    for (let gz = 0; gz <= BH; gz++) {
      const a = gz < BH && isChannel(gx - 1, gz);
      const b = gz < BH && isChannel(gx, gz);
      const s = a !== b ? (b ? 1 : -1) : 0;
      if (start >= 0 && s !== side) {
        const z0 = bz(start);
        const z1 = bz(gz);
        curb(bx(gx), (z0 + z1) / 2, z0 - z1, 'z', side as 1 | -1);
        start = -1;
      }
      if (s && start < 0) {
        start = gz;
        side = s;
      }
    }
  }
  // Horizontal edges (between rows). Row gz's north edge is bz(gz).
  for (let gz = 1; gz < BH; gz++) {
    let start = -1;
    let side = 0;
    for (let gx = 0; gx <= BW; gx++) {
      const north = gx < BW && isChannel(gx, gz - 1);
      const south = gx < BW && isChannel(gx, gz);
      // Channel to the north means it lies toward +z.
      const s = north !== south ? (north ? 1 : -1) : 0;
      if (start >= 0 && s !== side) {
        const x0 = bx(start);
        const x1 = bx(gx);
        curb((x0 + x1) / 2, bz(gz), x1 - x0, 'x', side as 1 | -1);
        start = -1;
      }
      if (s && start < 0) {
        start = gx;
        side = s;
      }
    }
  }

  // --- Walls, vaulting, ceilings -----------------------------------------
  B.walls((run, mid, width, i) => {
    const v = (Math.abs(Math.round(mid.x * 7 + mid.y * 13)) + i) % 5 === 0 ? 1 : 0;
    B.put(`sewer_wall${v}`, B.at(mid.x, run.base, mid.y), yawOf(run.facing.x, run.facing.y), width / 3, (run.height - run.base) / TUNNEL_H);
  });
  B.ceilings();
  for (const { c, r, ch } of grid.cells()) {
    const l = grid.local(c, r);
    const h = grid.heightOf(ch);
    B.put('sewer_roof', B.at(l.x, h, l.y), 0, 1, 1, 1, B.roofs);
    const axis = B.straight(c, r);
    if (axis && ch !== 'C') B.put('sewer_rib', B.at(l.x, h - TUNNEL_H, l.y), axis === 'z' ? 0 : Math.PI / 2, 1, 1, 1, B.roofs);
  }

  // The cistern: a tall brick hall with columns and great copper pipes.
  const cistern = grid.cells('C');
  const cisternCentre = cistern.reduce((a, { c, r }) => a.add(grid.world(c, r)), new THREE.Vector3()).divideScalar(cistern.length);
  for (const [dx, dz] of [
    [-3, -3],
    [3, -3],
    [-3, 3],
    [3, 3],
  ]) {
    const p = cisternCentre.clone().add(new THREE.Vector3(dx, 0, dz));
    B.put('pillar_hall', p, 0, 0.8, CISTERN_H / 9, 0.8);
    world.addBox(p.clone().setY(p.y + CISTERN_H / 2), new THREE.Vector3(1.5, CISTERN_H, 1.5));
  }
  const pump = cisternCentre.clone();
  B.put('sewer_barrel', pump.clone().add(new THREE.Vector3(1.2, 0, 0.6)));
  B.put('sewer_barrel', pump.clone().add(new THREE.Vector3(-0.9, 0, -1.1)), 1, 1.1, 1.3, 1.1);
  B.put('sewer_crate', pump.clone().add(new THREE.Vector3(5, 0, 4.5)), 0.4);
  B.put('sewer_crate', pump.clone().add(new THREE.Vector3(5.6, 0.9, 4.3)), 1.1, 0.8, 0.8, 0.8);
  world.addBox(pump.clone().add(new THREE.Vector3(5.2, 0.9, 4.4)), new THREE.Vector3(1.6, 1.8, 1.2));
  const glow = lightShaft(0.6, 3.2, CISTERN_H, 0x9fffe0, 0.04);
  glow.position.copy(cisternCentre).setY(O.y + CISTERN_H / 2);
  scene.add(glow);

  // --- Grates and the valve that lifts them --------------------------------
  const grates: { mesh: THREE.Object3D; box: Box | null; size: THREE.Vector3; at: THREE.Vector3 }[] = [];
  for (const { c, r } of grid.cells('G')) {
    const p = grid.world(c, r);
    const across = B.straight(c, r) === 'z' ? 0 : Math.PI / 2;
    const mesh = B.put('sewer_grate', p, across, 1, 1, 1, scene);
    const size = across === 0 ? new THREE.Vector3(6, TUNNEL_H, 0.4) : new THREE.Vector3(0.4, TUNNEL_H, 6);
    const at = p.clone().setY(p.y + TUNNEL_H / 2);
    grates.push({ mesh, box: world.addBox(at, size), size, at });
  }
  let gratesOpen = false;
  let gateLift = 0;

  const spots: NetworkSpot[] = [];
  let wheel: THREE.Object3D | null = null;
  for (const { c, r } of grid.cells('V')) {
    // Tucked into the corner, facing back down the tunnel.
    const p = grid.world(c, r, 1.6, 0, 1.6);
    const valve = B.put('sewer_valve', p, yawOf(-1, -1), 1, 1, 1, scene);
    wheel = model('sewer_wheel');
    wheel.position.set(0, 1.2, 0.22);
    valve.add(wheel);
    world.addBox(p.clone().setY(p.y + 0.7), new THREE.Vector3(0.5, 1.4, 0.5));
    spots.push({ pos: grid.world(c, r, 0.6, 0, 0.6), kind: 'valve', id: 'runnels.grates' });
  }

  // --- Ladders up to the districts and the hole down to the Undervault ------
  const links = {} as Runnels['links'];
  for (const { c, r, ch } of grid.cells('NSWE')) {
    const open = B.deadEnd(c, r)!;
    const [dc, dr] = DIRS[open];
    // In local x/z, "open" points (dc, -dr); the ladder is on the far wall.
    const inward = new THREE.Vector2(dc, -dr);
    const wallAt = grid.world(c, r, -inward.x * 3, 0, -inward.y * 3);
    B.put('sewer_ladder', wallAt, yawOf(inward.x, inward.y));
    const shaft = lightShaft(0.7, 1.8, TUNNEL_H, 0xfff2c0, 0.1);
    shaft.position.copy(wallAt).add(new THREE.Vector3(inward.x * 0.9, TUNNEL_H / 2, inward.y * 0.9));
    scene.add(shaft);
    const frame = model('hatch_frame');
    frame.position.copy(wallAt).add(new THREE.Vector3(inward.x * 0.75, TUNNEL_H - 0.02, inward.y * 0.75));
    frame.rotation.x = Math.PI;
    B.roofs.add(frame);
    links[ch as District] = {
      pos: grid.world(c, r, inward.x * 1.0, 0, inward.y * 1.0),
      yaw: yawOf(inward.x, inward.y),
      ladder: wallAt.clone().add(new THREE.Vector3(inward.x * 0.5, 0, inward.y * 0.5)),
    };
    spots.push({ pos: links[ch as District].ladder, kind: 'ladder', id: ch });
  }

  const [hc, hr] = [grid.cells('X')[0].c, grid.cells('X')[0].r];
  const holeAt = grid.world(hc, hr, -0.8, 0, -0.8);
  {
    const pit = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20), new THREE.MeshBasicMaterial({ color: 0x050403 }));
    pit.rotation.x = -Math.PI / 2;
    pit.position.copy(holeAt).setY(holeAt.y + 0.02);
    scene.add(pit);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      B.put(`vault_rubble${i % 2}`, holeAt.clone().add(new THREE.Vector3(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7)), a, 0.5, 0.4, 0.5);
    }
    // A ring of fallen bricks keeps you from walking into the hole by accident.
    world.addBox(holeAt.clone().setY(holeAt.y + 0.4), new THREE.Vector3(2.2, 0.8, 2.2));
  }
  const hole = { pos: holeAt.clone().add(new THREE.Vector3(2, 0, 2)), yaw: yawOf(1, 1), ladder: holeAt };
  spots.push({ pos: holeAt, kind: 'hole', id: 'X' });

  // --- Chests, junk and clutter ------------------------------------------
  for (const { c, r } of grid.cells('L')) {
    const p = grid.world(c, r, -2.2, 0, 0);
    const chest = B.put('chest', p, yawOf(1, 0), 1, 1, 1, scene);
    const lid = model('chest_lid');
    lid.position.set(0, 0.6, -0.35);
    chest.add(lid);
    world.addBox(p.clone().setY(p.y + 0.45), new THREE.Vector3(1.1, 0.9, 1.1));
    spots.push({ pos: p, kind: 'chest', id: `runnels.${c}.${r}`, lid });
  }
  for (const { c, r } of grid.cells('J')) {
    const p = grid.world(c, r, -1.4, 0, 1.4);
    B.put('junk_heap', p, rand() * 6, 1.4, 1.2, 1.4);
    spots.push({ pos: p, kind: 'junk', id: `runnels.${c}.${r}` });
  }
  // A second heap in the cistern, by the crates.
  {
    const p = cisternCentre.clone().add(new THREE.Vector3(-5, 0, 4.6));
    B.put('junk_heap', p, 2, 1.2, 1, 1.2);
    spots.push({ pos: p, kind: 'junk', id: 'runnels.cistern' });
  }
  for (const { c, r, ch } of grid.cells('.=')) {
    if (ch === '.' && B.straight(c, r) && (c + r) % 3 === 0) {
      const axis = B.straight(c, r);
      const p = grid.world(c, r);
      B.put('sewer_bridge', p, axis === 'z' ? 0 : Math.PI / 2);
      world.addBox(p.clone().setY(p.y - 0.05), axis === 'z' ? new THREE.Vector3(3.2, 0.2, 1.6) : new THREE.Vector3(1.6, 0.2, 3.2));
    }
    if (rand() < 0.3) {
      const sx = rand() < 0.5 ? -1 : 1;
      const sz = rand() < 0.5 ? -1 : 1;
      const p = grid.world(c, r, sx * 2.35, 0, sz * 2.35);
      const big = rand() < 0.5;
      B.put(big ? 'sewer_barrel' : 'sewer_crate', p, rand() * 6, 0.8, 0.8, 0.8);
      world.addBox(p.clone().setY(p.y + 0.4), new THREE.Vector3(0.8, 0.8, 0.8));
    }
  }

  // Bake the scenery.
  const roof = batchStatic(B.roofs, 24);
  for (const m of roof.children) m.castShadow = false;
  scene.add(roof, batchStatic(B.statics, 24));

  // --- Who lives here ------------------------------------------------------
  const sumpers: THREE.Vector3[] = [];
  const flyers: THREE.Vector3[] = [];
  let k = 0;
  for (const { c, r, ch } of grid.cells('.')) {
    if (B.straight(c, r) && k++ % 3 === 1) sumpers.push(grid.world(c, r, 1.8, 0, 1.8));
    void ch;
  }
  sumpers.push(cisternCentre.clone().add(new THREE.Vector3(-3, 0, 0)), cisternCentre.clone().add(new THREE.Vector3(3, 0, 1)));
  flyers.push(cisternCentre.clone().add(new THREE.Vector3(0, 2, -3)), cisternCentre.clone().add(new THREE.Vector3(2, 3, 3)));

  return {
    grid,
    links,
    hole,
    spots,
    spawns: { sumpers, flyers },
    inCistern(p) {
      const cell = grid.cellOf(p);
      return !!cell && grid.at(cell[0], cell[1]) === 'C';
    },
    inWater(p) {
      return p.z < -1000 && world.groundHeight(p.x, p.z) < O.y - 0.1 && p.y < O.y + WATER_Y + 0.1;
    },
    setGrates(open, instant = false) {
      if (open === gratesOpen) return;
      gratesOpen = open;
      for (const g of grates) {
        if (open && g.box) {
          world.removeBox(g.box);
          g.box = null;
        } else if (!open && !g.box) g.box = world.addBox(g.at, g.size);
      }
      if (instant) gateLift = open ? TUNNEL_H - 0.6 : 0;
    },
    spinValve(dt) {
      if (wheel) wheel.rotation.z += dt * 6;
    },
    update(dt, time) {
      const goal = gratesOpen ? TUNNEL_H - 0.6 : 0;
      gateLift += Math.sign(goal - gateLift) * Math.min(Math.abs(goal - gateLift), dt * 1.6);
      for (const g of grates) g.mesh.position.y = O.y + gateLift;
      waterMat.map!.offset.set(Math.sin(time * 0.3) * 0.05, time * 0.12);
      (glow.material as THREE.MeshBasicMaterial).opacity = 0.035 + Math.sin(time * 0.7) * 0.01;
    },
  };
}
