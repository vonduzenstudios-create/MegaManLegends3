import * as THREE from 'three';
import { fbm, smoothstep } from '../../engine/noise';

/**
 * The city north of the valley: four districts around Saffron Rise, joined
 * by avenues. +Z is north. Saffron Rise (the old market town) sits at
 * (0, 166) on a plateau at height 6.
 *
 *            Uptown (mesa, h 18)
 *                   |  ramp
 *   West Town -- Downtown (h 6) -- East Town
 *     (h 3)  \      |            /  (h 9)
 *             \  Saffron Rise   /
 *                   |
 *                 valley
 *
 * Every district has one ruin entrance and one sewer entrance on the
 * surface; the parts below ground are built elsewhere and only need these
 * positions. `facing` is the yaw a player walking in would face (0 = +Z).
 */

export type DistrictId = 'downtown' | 'uptown' | 'west' | 'east';

export interface Entrance {
  /** Centre of the doorway or hatch on the ground. */
  x: number;
  z: number;
  /** Yaw of someone walking in (0 looks toward +Z, PI/2 toward +X). */
  facing: number;
}

export interface District {
  id: DistrictId;
  name: string;
  /** Centre and half size of the flat, built-up area. */
  center: THREE.Vector2;
  half: THREE.Vector2;
  /** Ground height of the district. */
  height: number;
  /** How far the ground takes to ease from the district into the hills. */
  blend: number;
  ruin: Entrance;
  sewer: Entrance;
}

export const DISTRICTS: Record<DistrictId, District> = {
  downtown: {
    id: 'downtown',
    name: 'DOWNTOWN',
    center: new THREE.Vector2(0, 262),
    half: new THREE.Vector2(44, 36),
    height: 6,
    blend: 12,
    ruin: { x: -34, z: 290, facing: 0 },
    sewer: { x: -12, z: 238, facing: 0 },
  },
  uptown: {
    id: 'uptown',
    name: 'UPTOWN',
    center: new THREE.Vector2(0, 356),
    half: new THREE.Vector2(40, 30),
    height: 18,
    // A mesa: steep cliffs all round, reached by the ramp from downtown.
    blend: 3,
    ruin: { x: 28, z: 378, facing: 0 },
    sewer: { x: -22, z: 350, facing: 0 },
  },
  west: {
    id: 'west',
    name: 'WEST TOWN',
    center: new THREE.Vector2(-112, 178),
    half: new THREE.Vector2(34, 28),
    height: 3,
    blend: 12,
    ruin: { x: -136, z: 198, facing: -Math.PI / 2 },
    sewer: { x: -100, z: 160, facing: 0 },
  },
  east: {
    id: 'east',
    name: 'EAST TOWN',
    center: new THREE.Vector2(112, 178),
    half: new THREE.Vector2(34, 28),
    height: 9,
    blend: 12,
    ruin: { x: 136, z: 158, facing: Math.PI / 2 },
    sewer: { x: 100, z: 196, facing: 0 },
  },
};

export const DISTRICT_LIST = Object.values(DISTRICTS);

/**
 * The plot left empty in downtown for the repair shop. The shop is built
 * as its own piece: its front faces west, onto Main Street (x = 0).
 */
export const SHOP_PLOT = {
  center: new THREE.Vector2(17, 256),
  /** Width along X and depth along Z. */
  size: new THREE.Vector2(14, 14),
  height: 6,
  /** Yaw the shop front faces: -PI/2 = toward -X, the street. */
  facing: -Math.PI / 2,
};

/** Whole playable area, valley and city together. */
export const WORLD = { minX: -160, maxX: 160, minZ: -28, maxZ: 400 };

/** Below this line the valley's own terrain rules; above it the city's. */
export const CITY_START_Z = 140;

/** A road: points with their heights, and its half width. */
export interface Road {
  name: string;
  points: [number, number, number][];
  half: number;
  /** Width over which the ground eases into the road's grade: small for a walled ramp. */
  ease?: number;
}

export const ROADS: Road[] = [
  // Out of Saffron Rise's two north corners, then west and east.
  { name: 'west avenue', points: [[-21, 190, 6], [-44, 180, 5], [-80, 176, 3]], half: 4 },
  { name: 'east avenue', points: [[21, 190, 6], [44, 180, 7], [80, 176, 9]], half: 4 },
  // North to downtown from both corners.
  { name: 'north lane west', points: [[-21, 190, 6], [-8, 208, 6], [0, 228, 6]], half: 3 },
  { name: 'north lane east', points: [[21, 190, 6], [8, 208, 6], [0, 228, 6]], half: 3 },
  // Main Street runs the length of downtown.
  { name: 'main street', points: [[0, 222, 6], [0, 300, 6]], half: 5 },
  // Back roads from the outer towns into downtown make a loop.
  { name: 'west road', points: [[-80, 196, 3], [-60, 222, 5], [-46, 240, 6]], half: 3.5 },
  { name: 'east road', points: [[80, 196, 9], [60, 222, 7], [46, 240, 6]], half: 3.5 },
  // Cross streets inside the districts.
  { name: 'exchange street', points: [[-44, 274, 6], [44, 274, 6]], half: 4 },
  { name: 'yard lane', points: [[-80, 176, 3], [-146, 176, 3]], half: 4 },
  { name: 'mill lane', points: [[80, 176, 9], [146, 176, 9]], half: 4 },
  // The ramp climbs the face of the uptown mesa.
  { name: 'uptown ramp', points: [[34, 294, 6], [-34, 316, 15], [-28, 330, 18]], half: 3.5, ease: 1.5 },
];

interface Segment {
  ax: number;
  az: number;
  ah: number;
  bx: number;
  bz: number;
  bh: number;
  half: number;
  ease: number;
  len2: number;
}
const SEGMENTS: Segment[] = ROADS.flatMap((r) =>
  r.points.slice(1).map((b, i) => {
    const a = r.points[i];
    return { ax: a[0], az: a[1], ah: a[2], bx: b[0], bz: b[1], bh: b[2], half: r.half, ease: r.ease ?? 6, len2: (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 };
  }),
);

/** Nearest road to (x, z): distance past its edge (negative = on it) and its height there. */
export function roadAt(x: number, z: number) {
  let best = Infinity;
  let height = 0;
  let ease = 6;
  for (const s of SEGMENTS) {
    const t = Math.max(0, Math.min(1, ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / s.len2));
    const d = Math.hypot(x - (s.ax + (s.bx - s.ax) * t), z - (s.az + (s.bz - s.az) * t)) - s.half;
    if (d < best) {
      best = d;
      height = s.ah + (s.bh - s.ah) * t;
      ease = s.ease;
    }
  }
  return { edge: best, height, ease };
}

/** Distance from (x, z) to a district's rectangle (0 inside). */
export function districtDistance(d: District, x: number, z: number) {
  const dx = Math.max(0, Math.abs(x - d.center.x) - d.half.x);
  const dz = Math.max(0, Math.abs(z - d.center.y) - d.half.y);
  return Math.hypot(dx, dz);
}

/** Which district (x, z) is in, if any, with a margin. */
export function districtAt(x: number, z: number, margin = 0): District | null {
  for (const d of DISTRICT_LIST) if (districtDistance(d, x, z) <= margin) return d;
  return null;
}

/** How much of (x, z) is taken by the city (districts or roads): 0..1. */
export function cityCover(x: number, z: number) {
  let cover = 1 - smoothstep(0, 2.5, roadAt(x, z).edge);
  for (const d of DISTRICT_LIST) cover = Math.max(cover, 1 - smoothstep(0, 3, districtDistance(d, x, z)));
  return cover;
}

const SAFFRON = { x: 0, z: 166, radius: 29, blend: 12, height: 6 };

/** Terrain height north of the valley. The valley's own function blends into it. */
export function cityHeight(x: number, z: number) {
  // Rolling hills between the districts.
  const hills = Math.max(fbm(x * 0.03, z * 0.03, 4, 51), -0.2) * 6 + fbm(x * 0.11, z * 0.11, 2, 13) * 0.5;
  let h = 6 + hills;

  // Ease into each flat area.
  const dSaffron = Math.hypot(x - SAFFRON.x, z - SAFFRON.z) - SAFFRON.radius;
  h = THREE.MathUtils.lerp(SAFFRON.height, h, smoothstep(0, SAFFRON.blend, dSaffron));
  for (const d of DISTRICT_LIST) {
    if (d.id === 'uptown') continue;
    h = THREE.MathUtils.lerp(d.height, h, smoothstep(0, d.blend, districtDistance(d, x, z)));
  }

  // Uptown stands on a mesa with cliffs all round.
  const up = DISTRICTS.uptown;
  const dUp = districtDistance(up, x, z);
  h = Math.max(h, THREE.MathUtils.lerp(up.height, 0, smoothstep(0, up.blend, dUp)));
  if (dUp <= 0) h = up.height;

  // Roads cut and fill to their own grade.
  const road = roadAt(x, z);
  h = THREE.MathUtils.lerp(road.height, h, smoothstep(0, road.ease, road.edge));

  // Ridges at the edge of the world.
  const edgeX = Math.max(0, Math.abs(x) - (WORLD.maxX - 14));
  const edgeZ = Math.max(0, z - (WORLD.maxZ - 14));
  h += Math.min(30, (edgeX * edgeX + edgeZ * edgeZ) * 0.06);
  return h;
}
