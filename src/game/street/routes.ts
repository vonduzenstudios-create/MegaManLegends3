import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { terrainHeight } from '../level/layout';
import { DISTRICTS, ROADS, roadAt, type DistrictId } from '../level/cityLayout';

/**
 * Where cars can drive: the drivable ROADS cut into a graph at every
 * junction, with each piece checked against the city's colliders so a car
 * never noses into a building that was put across a road end.
 */

export interface Edge {
  id: number;
  /** Centre line, start to end. */
  points: THREE.Vector2[];
  /** Node ids at each end. */
  a: number;
  b: number;
  half: number;
  length: number;
}

export interface RoadGraph {
  edges: Edge[];
  /** Edges touching each node. */
  nodes: { pos: THREE.Vector2; edges: number[] }[];
}

/** Roads too steep or narrow to drive. */
const WALK_ONLY = new Set(['uptown ramp']);
/** Endpoints this close are one junction. */
const MERGE = 3;
/** Pieces shorter than this that lead nowhere are dropped. */
const STUB = 9;
/** A car is about this wide; it is checked at its lane. */
const CAR_RADIUS = 0.85;

export function laneOffset(half: number) {
  return Math.min(half * 0.45, 2.3);
}

export function buildRoadGraph(world: CollisionWorld): RoadGraph {
  const roads = ROADS.filter((r) => !WALK_ONLY.has(r.name)).map((r) => ({ half: r.half, pts: r.points.map((p) => new THREE.Vector2(p[0], p[1])) }));

  // 1. Cut points: where another road's end touches this road, or two roads cross.
  const cuts = roads.map(() => [] as number[]);
  const along = (pts: THREE.Vector2[], i: number, t: number) => {
    let s = 0;
    for (let k = 0; k < i; k++) s += pts[k].distanceTo(pts[k + 1]);
    return s + pts[i].distanceTo(pts[i + 1]) * t;
  };
  roads.forEach((r, ri) => {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i];
      const b = r.pts[i + 1];
      roads.forEach((o, oi) => {
        if (oi === ri) return;
        for (const end of [o.pts[0], o.pts[o.pts.length - 1]]) {
          const t = projectT(end, a, b);
          if (t > 0.02 && t < 0.98 && distToSeg(end, a, b) < 2.5) cuts[ri].push(along(r.pts, i, t));
        }
        for (let j = 0; j < o.pts.length - 1; j++) {
          const hit = crossT(a, b, o.pts[j], o.pts[j + 1]);
          if (hit !== null && hit > 0.02 && hit < 0.98) cuts[ri].push(along(r.pts, i, hit));
        }
      });
    }
  });

  // 2. Split every road at its cuts into pieces.
  const pieces: { pts: THREE.Vector2[]; half: number }[] = [];
  roads.forEach((r, ri) => {
    const total = along(r.pts, r.pts.length - 2, 1);
    const marks = [0, ...cuts[ri].sort((x, y) => x - y).filter((s, i, arr) => i === 0 || s - arr[i - 1] > 1), total];
    for (let k = 0; k < marks.length - 1; k++) {
      const pts = slice(r.pts, marks[k], marks[k + 1]);
      if (pts.length >= 2) pieces.push({ pts, half: r.half });
    }
  });

  // 3. Junctions.
  const nodes: RoadGraph['nodes'] = [];
  const nodeAt = (p: THREE.Vector2) => {
    let n = nodes.findIndex((q) => q.pos.distanceTo(p) < MERGE);
    if (n < 0) {
      n = nodes.length;
      nodes.push({ pos: p.clone(), edges: [] });
    }
    return n;
  };
  let edges: Edge[] = [];
  for (const p of pieces) {
    const e: Edge = { id: 0, points: p.pts, a: nodeAt(p.pts[0]), b: nodeAt(p.pts[p.pts.length - 1]), half: p.half, length: 0 };
    e.points[0] = nodes[e.a].pos.clone();
    e.points[e.points.length - 1] = nodes[e.b].pos.clone();
    edges.push(e);
  }

  // 4. Cut each piece back where either lane runs into something solid.
  edges = edges.flatMap((e) => clearPart(e, world, nodes));
  const degree = new Map<number, number>();
  for (const e of edges) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
  // Two roads meeting along the same stretch can give the same piece twice.
  edges = edges.filter((e, i) => !edges.slice(0, i).some((o) => ((o.a === e.a && o.b === e.b) || (o.a === e.b && o.b === e.a)) && Math.abs(polyLength(o.points) - polyLength(e.points)) < 2));
  edges = edges.filter((e) => {
    e.length = polyLength(e.points);
    const deadEnd = degree.get(e.a) === 1 || degree.get(e.b) === 1;
    return !(deadEnd && e.length < STUB) && e.length > 2;
  });
  edges.forEach((e, i) => (e.id = i));
  for (const n of nodes) n.edges = [];
  for (const e of edges) {
    nodes[e.a].edges.push(e.id);
    if (e.b !== e.a) nodes[e.b].edges.push(e.id);
  }
  return { edges, nodes };
}

/** Keep the part of an edge both lanes can drive from its start; the rest becomes a dead end. */
function clearPart(e: Edge, world: CollisionWorld, nodes: RoadGraph['nodes']): Edge[] {
  const lane = laneOffset(e.half);
  const len = polyLength(e.points);
  const probe = new THREE.Vector3();
  const blockedAt = (s: number) => {
    const { p, dir } = sample(e.points, s);
    for (const side of [-1, 1]) {
      const x = p.x - dir.y * lane * side;
      const z = p.y + dir.x * lane * side;
      probe.set(x, terrainHeight(x, z) + 1.05, z);
      if (world.sphereHits(probe, CAR_RADIUS)) return true;
    }
    return false;
  };
  // Clear from both ends inward: keep the longest run that touches a junction.
  let fromA = 0;
  while (fromA < len && !blockedAt(fromA)) fromA += 1;
  if (fromA >= len) return [e];
  let fromB = len;
  while (fromB > 0 && !blockedAt(fromB)) fromB -= 1;
  const out: Edge[] = [];
  const back = 4.5;
  if (fromA - back > STUB) {
    const pts = slice(e.points, 0, fromA - back);
    nodes.push({ pos: pts[pts.length - 1].clone(), edges: [] });
    out.push({ ...e, points: pts, b: nodes.length - 1 });
  }
  if (len - fromB - back > STUB) {
    const pts = slice(e.points, fromB + back, len);
    nodes.push({ pos: pts[0].clone(), edges: [] });
    out.push({ ...e, points: pts, a: nodes.length - 1 });
  }
  return out;
}

// --- uptown: no streets on the mesa, so cars cruise a loop of open ground ------

/** A closed loop on uptown's open ground that a car fits along, or null. */
export function findLoop(world: CollisionWorld, id: DistrictId): THREE.Vector2[] | null {
  const d = DISTRICTS[id];
  const probe = new THREE.Vector3();
  const clear = (x: number, z: number) => {
    probe.set(x, d.height + 1.5, z);
    return !world.sphereHits(probe, 1.3) && Math.abs(terrainHeight(x, z) - d.height) < 0.3;
  };
  const candidates: { cx: number; cz: number; hx: number; hz: number }[] = [];
  for (let hx = d.half.x - 4; hx >= 8; hx -= 3)
    for (let hz = d.half.y - 4; hz >= 6; hz -= 3)
      for (const ox of [0, -4, 4, -8, 8]) for (const oz of [0, -4, 4, -8, 8]) candidates.push({ cx: d.center.x + ox, cz: d.center.y + oz, hx, hz });
  for (const c of candidates) {
    const loop = roundedRect(c.cx, c.cz, c.hx, c.hz, 3.5);
    let ok = true;
    for (let s = 0; s < polyLength(loop, true) && ok; s += 1.2) {
      const { p } = sample(loop, s, true);
      ok = clear(p.x, p.y);
    }
    if (ok) return loop;
  }
  return null;
}

/** Spots on open ground in a district where a car can sit parked. */
export function parkingSpots(world: CollisionWorld, id: DistrictId, count: number, avoid: THREE.Vector2[], rng: () => number) {
  const d = DISTRICTS[id];
  const probe = new THREE.Vector3();
  const out: { pos: THREE.Vector2; yaw: number }[] = [];
  for (let tries = 0; tries < 400 && out.length < count; tries++) {
    const x = d.center.x + (rng() * 2 - 1) * (d.half.x - 4);
    const z = d.center.y + (rng() * 2 - 1) * (d.half.y - 4);
    const yaw = Math.floor(rng() * 4) * (Math.PI / 2);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // Never on a road: traffic would queue behind it.
    let ok = Math.abs(terrainHeight(x, z) - d.height) < 0.3 && roadAt(x, z).edge > 2.5;
    for (const k of [-2, 0, 2]) {
      probe.set(x + fx * k, d.height + 1.45, z + fz * k);
      if (!ok || world.sphereHits(probe, 1.25)) ok = false;
    }
    if (!ok) continue;
    const p = new THREE.Vector2(x, z);
    if (avoid.some((a) => a.distanceTo(p) < 5) || out.some((o) => o.pos.distanceTo(p) < 7)) continue;
    out.push({ pos: p, yaw });
  }
  return out;
}

/** Open spot for someone to stand or walk to, or null. */
export function openGround(world: CollisionWorld, x: number, z: number, r = 0.4) {
  const probe = new THREE.Vector3(x, terrainHeight(x, z) + 0.95, z);
  return !world.sphereHits(probe, r);
}

/** Whether a straight walk from a to b stays clear. */
export function clearLine(world: CollisionWorld, ax: number, az: number, bx: number, bz: number, r = 0.35) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.6);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (!openGround(world, ax + (bx - ax) * t, az + (bz - az) * t, r)) return false;
  }
  return true;
}

export { roadAt };

// --- polyline helpers -------------------------------------------------------------

export function polyLength(pts: THREE.Vector2[], closed = false) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += pts[i].distanceTo(pts[i + 1]);
  if (closed) s += pts[pts.length - 1].distanceTo(pts[0]);
  return s;
}

/** Point and unit direction at distance s along a polyline. */
export function sample(pts: THREE.Vector2[], s: number, closed = false) {
  const n = closed ? pts.length : pts.length - 1;
  if (closed) {
    const total = polyLength(pts, true);
    s = ((s % total) + total) % total;
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const l = a.distanceTo(b);
    if (s <= l || i === n - 1) {
      const t = l > 0 ? Math.max(0, Math.min(1, s / l)) : 0;
      const dir = b.clone().sub(a).normalize();
      return { p: a.clone().lerp(b, t), dir };
    }
    s -= l;
  }
  return { p: pts[0].clone(), dir: new THREE.Vector2(0, 1) };
}

function slice(pts: THREE.Vector2[], s0: number, s1: number) {
  const out = [sample(pts, s0).p];
  let s = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    s += pts[i - 1].distanceTo(pts[i]);
    if (s > s0 + 0.01 && s < s1 - 0.01) out.push(pts[i].clone());
  }
  out.push(sample(pts, s1).p);
  return out;
}

function roundedRect(cx: number, cz: number, hx: number, hz: number, r: number) {
  const pts: THREE.Vector2[] = [];
  const corners: [number, number, number][] = [
    [cx + hx - r, cz + hz - r, 0],
    [cx + hx - r, cz - hz + r, Math.PI / 2],
    [cx - hx + r, cz - hz + r, Math.PI],
    [cx - hx + r, cz + hz - r, (3 * Math.PI) / 2],
  ];
  // Clockwise seen from above (+Z up the page, +X right): a right-hand loop.
  for (const [x, z, a0] of corners) for (let k = 0; k <= 4; k++) {
    const a = a0 + (k / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(x + Math.sin(a) * r, z + Math.cos(a) * r));
  }
  return pts;
}

function projectT(p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) {
  const abx = b.x - a.x;
  const abz = b.y - a.y;
  return ((p.x - a.x) * abx + (p.y - a.y) * abz) / (abx * abx + abz * abz);
}

function distToSeg(p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) {
  const t = Math.max(0, Math.min(1, projectT(p, a, b)));
  return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.y - (a.y + (b.y - a.y) * t));
}

/** Where segment ab crosses cd, as a fraction along ab, or null. */
function crossT(a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2, d: THREE.Vector2) {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  return u >= 0 && u <= 1 ? t : null;
}
