import * as THREE from 'three';
import { model } from '../../../engine/models';
import { mulberry32 } from '../../../engine/noise';
import type { CollisionWorld } from '../../../engine/collision';
import { DISTRICTS, SHOP_PLOT, type DistrictId } from '../cityLayout';

/**
 * Building footprints, matching tools/blender/city.py: w along local X, d
 * along local Z (front at +Z), wall height h and overall height top. The
 * colours paint the simple far-away version of each building.
 */
export interface BuildingSpec {
  w: number;
  d: number;
  h: number;
  top: number;
  wall: number;
  roof: number;
}

export const SPECS: Record<string, BuildingSpec> = {
  dt_trade0: { w: 8, d: 8, h: 9.3, top: 12, wall: 0xebc9a0, roof: 0x4fa591 },
  dt_trade1: { w: 8, d: 8, h: 9.2, top: 12, wall: 0xb8643f, roof: 0x4fa591 },
  dt_trade2: { w: 10, d: 8, h: 12.2, top: 14.3, wall: 0xf1d9a6, roof: 0x3e8f9c },
  dt_trade3: { w: 6, d: 8, h: 9.2, top: 12, wall: 0xdcb49a, roof: 0xb5563c },
  dt_trade4: { w: 10, d: 10, h: 12.3, top: 16, wall: 0xc97b55, roof: 0x4fa591 },
  up_villa0: { w: 12, d: 10, h: 6.2, top: 9.7, wall: 0xede4d0, roof: 0x2f8e92 },
  up_villa1: { w: 10, d: 10, h: 9.2, top: 11.3, wall: 0xf4eee0, roof: 0x3e8f9c },
  up_manor: { w: 14, d: 12, h: 9.2, top: 14, wall: 0xefe6d2, roof: 0x4fa591 },
  up_terrace: { w: 8, d: 9, h: 9.2, top: 11.3, wall: 0xe7ddc8, roof: 0x56606e },
  et_house0: { w: 7, d: 7, h: 6, top: 11.2, wall: 0xf2e6cc, roof: 0x8a4a3a },
  et_house1: { w: 6, d: 8, h: 6, top: 12, wall: 0xeadcc0, roof: 0x5f6f8a },
  et_row: { w: 6, d: 9, h: 9, top: 15.7, wall: 0xf2dcc0, roof: 0x7c5a44 },
  wt_cottage: { w: 6, d: 6, h: 3, top: 5.2, wall: 0xc9b79a, roof: 0xa85a32 },
  wt_warehouse: { w: 14, d: 10, h: 6, top: 9.2, wall: 0x8e7a62, roof: 0xa85a32 },
  wt_shed0: { w: 8, d: 6, h: 3.6, top: 4.8, wall: 0x9a8468, roof: 0xa85a32 },
  wt_shed1: { w: 6, d: 5, h: 3.6, top: 4.8, wall: 0x7e8a84, roof: 0x8c96a0 },
  wt_shed2: { w: 7, d: 6, h: 3.6, top: 4.8, wall: 0xa07258, roof: 0x7a8a6a },
  wt_shack0: { w: 4.5, d: 4, h: 2.8, top: 3.4, wall: 0x8a6a4a, roof: 0xa85a32 },
  wt_shack1: { w: 4, d: 3.5, h: 2.8, top: 3.4, wall: 0x7a5e44, roof: 0x8c96a0 },
  wt_shack2: { w: 5, d: 4, h: 2.8, top: 3.4, wall: 0x9a7a58, roof: 0x7a8a6a },
  wt_shack3: { w: 3.5, d: 3.5, h: 2.8, top: 3.4, wall: 0x6e5a48, roof: 0xa06a40 },
  wt_shack4: { w: 4.5, d: 3.5, h: 2.8, top: 3.4, wall: 0x8a6a4a, roof: 0x8c96a0 },
  up_tower0: { w: 11, d: 11, h: 32.2, top: 37, wall: 0x6fa8c8, roof: 0xe8b840 },
  up_tower1: { w: 9, d: 9, h: 25.8, top: 30.6, wall: 0x88b8a8, roof: 0xe8b840 },
};

/** The building types each district fills its streets with. */
const PALETTE: Record<DistrictId, string[]> = {
  downtown: ['dt_trade0', 'dt_trade1', 'dt_trade2', 'dt_trade3', 'dt_trade4'],
  // Glitz: glass-and-gold towers among the villas.
  uptown: ['up_tower0', 'up_villa0', 'up_tower1', 'up_manor', 'up_villa1', 'up_tower0', 'up_terrace'],
  // The poor quarter: shacks of scrap, a few old sheds and cottages.
  west: ['wt_shack0', 'wt_shack1', 'wt_shack2', 'wt_shack3', 'wt_shack4', 'wt_shack0', 'wt_shack2', 'wt_shed1', 'wt_cottage'],
  east: ['et_house0', 'et_house1', 'et_row', 'et_house0', 'et_row'],
};

/** A row of buildings: fronts along the line from a to b, facing `yaw` (0 = +Z). */
interface Frontage {
  a: [number, number];
  b: [number, number];
  yaw: number;
}

const FRONTAGES: Record<DistrictId, Frontage[]> = {
  downtown: [
    // Main Street, both sides, up to Exchange Street.
    { a: [-7, 227], b: [-7, 269], yaw: Math.PI / 2 },
    { a: [7, 227], b: [7, 269], yaw: -Math.PI / 2 },
    // Exchange Street: the north side either side of the Exchange, the south side.
    { a: [-44, 279], b: [-11, 279], yaw: Math.PI },
    { a: [11, 279], b: [30, 279], yaw: Math.PI },
    { a: [-44, 269], b: [-8, 269], yaw: 0 },
    { a: [8, 269], b: [44, 269], yaw: 0 },
    // Facing the square on the west side.
    { a: [-43, 227], b: [-43, 266], yaw: Math.PI / 2 },
  ],
  uptown: [
    { a: [-16, 340], b: [38, 340], yaw: 0 },
    { a: [-38, 373], b: [20, 373], yaw: Math.PI },
    { a: [-31, 346], b: [-31, 368], yaw: Math.PI / 2 },
    { a: [31, 346], b: [31, 368], yaw: -Math.PI / 2 },
  ],
  west: [
    // Shacks crowd both sides of Yard Lane and the alleys behind it.
    { a: [-84, 180.5], b: [-145, 180.5], yaw: Math.PI },
    { a: [-84, 171.5], b: [-145, 171.5], yaw: 0 },
    { a: [-84, 191], b: [-130, 191], yaw: Math.PI },
    { a: [-84, 187], b: [-130, 187], yaw: 0 },
    { a: [-84, 199], b: [-100, 199], yaw: 0 },
    { a: [-84, 164], b: [-116, 164], yaw: Math.PI },
  ],
  east: [
    { a: [84, 181], b: [145, 181], yaw: Math.PI },
    { a: [84, 171], b: [145, 171], yaw: 0 },
  ],
};

/** Ground kept clear of buildings: [x, z, half-width, half-depth]. */
function keepClear(id: DistrictId): [number, number, number, number][] {
  const d = DISTRICTS[id];
  const out: [number, number, number, number][] = [
    [d.ruin.x, d.ruin.z, 5, 5],
    [d.sewer.x, d.sewer.z, 3, 3],
  ];
  if (id === 'downtown') {
    out.push([SHOP_PLOT.center.x, SHOP_PLOT.center.y, SHOP_PLOT.size.x / 2 + 1, SHOP_PLOT.size.y / 2 + 1]);
    out.push([0, 289, 11, 9]); // the Exchange
    out.push([36, 290, 10, 12]); // foot of the uptown ramp
  }
  if (id === 'uptown') out.push([-28, 333, 7, 8], [0, 357, 5, 5], [17, 354, 5.5, 5.5], [-17, 356, 3, 3], [0, 346, 2, 2]); // ramp top, observatory, fountain, gazebo, statue
  if (id === 'west') {
    out.push([-124, 157, 7.5, 5.5], [-141, 160, 2.5, 6.5], [-108, 200, 3, 3]);
    // Yard clutter and washing lines (see index.ts).
    for (const [x, z] of [[-112, 154], [-92, 154], [-138, 168], [-133, 152], [-145, 190], [-120, 204], [-142, 203], [-104, 154], [-140, 184], [-88, 204], [-112, 160],
      [-96, 157], [-131, 197], [-86, 196], [-146, 172], [-145, 160], [-114, 204], [-90, 162], [-125, 185], [-100, 166], [-93, 186], [-138, 160], [-117, 196]]) out.push([x, z, 2.2, 2.2]);
    out.push([-100, 184.3, 5, 1], [-125.5, 167.8, 4.5, 1], [-90, 198, 1, 4]);
  }
  if (id === 'east') out.push([92, 201, 3.5, 3.5], [124, 200, 3.5, 3.5], [141, 192, 3.5, 3.5], [116, 157, 5.5, 3.5], [103, 156, 1.5, 1.5], [127, 154, 1.5, 1.5]);
  return out;
}

export interface Placed {
  name: string;
  x: number;
  z: number;
  y: number;
  yaw: number;
}

/** Lines the district's streets with buildings, picked to fit. */
export function placeBuildings(id: DistrictId): Placed[] {
  const rand = mulberry32(id.length * 977 + id.charCodeAt(0));
  const d = DISTRICTS[id];
  const clear = keepClear(id);
  const placed: { x: number; z: number; hw: number; hd: number }[] = [];
  const out: Placed[] = [];
  const free = (x: number, z: number, hw: number, hd: number) =>
    clear.every(([cx, cz, w, h]) => Math.abs(x - cx) > hw + w || Math.abs(z - cz) > hd + h) &&
    placed.every((p) => Math.abs(x - p.x) > hw + p.hw - 0.01 || Math.abs(z - p.z) > hd + p.hd - 0.01);

  for (const f of FRONTAGES[id]) {
    const ax = f.a[0], az = f.a[1];
    const len = Math.hypot(f.b[0] - ax, f.b[1] - az);
    const dir = [(f.b[0] - ax) / len, (f.b[1] - az) / len];
    const back = [-Math.sin(f.yaw), -Math.cos(f.yaw)];
    let t = 0;
    while (t < len) {
      const name = PALETTE[id][Math.floor(rand() * PALETTE[id].length)];
      const s = SPECS[name];
      if (t + s.w > len + 0.5) {
        t += 1;
        continue;
      }
      const mid = t + s.w / 2;
      const x = ax + dir[0] * mid + back[0] * (s.d / 2);
      const z = az + dir[1] * mid + back[1] * (s.d / 2);
      const turned = Math.abs(Math.sin(f.yaw)) > 0.5;
      const hw = (turned ? s.d : s.w) / 2;
      const hd = (turned ? s.w : s.d) / 2;
      if (free(x, z, hw, hd)) {
        placed.push({ x, z, hw, hd });
        out.push({ name, x, z, y: d.height, yaw: f.yaw });
        t += s.w + 0.6 + rand() * 1.4;
      } else t += 1.5;
    }
  }
  return out;
}

/** A building's collider, its footprint turned to its yaw. */
export function collideBuilding(world: CollisionWorld, p: Placed, s: BuildingSpec) {
  const turned = Math.abs(Math.sin(p.yaw)) > 0.5;
  world.addBox(new THREE.Vector3(p.x, p.y + s.h / 2 - 0.5, p.z), new THREE.Vector3(turned ? s.d : s.w, s.h + 1, turned ? s.w : s.d));
}

/** Puts a model at a spot, standing on the district's ground. */
export function put(name: string, x: number, y: number, z: number, yaw = 0, scale = 1) {
  const m = model(name);
  m.position.set(x, y, z);
  m.rotation.y = yaw;
  m.scale.setScalar(scale);
  return m;
}

/**
 * The far-away stand-in for a building: a box of its walls and a roof block
 * in its own colours, a few dozen triangles instead of thousands.
 */
export function proxyGeometry(p: Placed, s: BuildingSpec) {
  const wall = new THREE.Color(s.wall);
  const roof = new THREE.Color(s.roof);
  const body = new THREE.BoxGeometry(s.w, s.h, s.d).translate(0, s.h / 2, 0);
  const cap = new THREE.BoxGeometry(s.w * 0.8, Math.max(0.3, s.top - s.h), s.d * 0.8).translate(0, s.h + Math.max(0.3, s.top - s.h) / 2, 0);
  const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw), new THREE.Vector3(1, 1, 1));
  return [paint(body, wall).applyMatrix4(m), paint(cap, roof).applyMatrix4(m)];
}
