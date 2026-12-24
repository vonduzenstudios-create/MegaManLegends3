import * as THREE from 'three';
import { model } from '../../engine/models';
import { terrainHeight } from '../level/layout';
import { laneOffset, polyLength, sample, type Edge, type RoadGraph } from './routes';

/** The cars from tools/blender/street.py: wheel spots must match the models. */
export type CarKind = 'jalopy' | 'cab' | 'van' | 'truck' | 'limo' | 'coupe';

interface CarSpec {
  wheel: string;
  radius: number;
  /** Axle positions along the car (front, back) and half the track. */
  axles: [number, number];
  track: number;
  /** Half length and half width, for bumping and braking. */
  half: [number, number];
  cruise: number;
  horn: 'old' | 'plain' | 'posh';
  /** How rough the engine sounds, 0..1. */
  rough: number;
}

export const CARS: Record<CarKind, CarSpec> = {
  jalopy: { wheel: 'veh_wheel_rust', radius: 0.32, axles: [1.25, -1.2], track: 0.82, half: [2.0, 0.9], cruise: 6, horn: 'old', rough: 1 },
  cab: { wheel: 'veh_wheel_plain', radius: 0.34, axles: [1.35, -1.3], track: 0.86, half: [2.2, 0.95], cruise: 9, horn: 'plain', rough: 0.3 },
  van: { wheel: 'veh_wheel_big', radius: 0.38, axles: [1.55, -1.45], track: 0.94, half: [2.4, 1.0], cruise: 7.5, horn: 'plain', rough: 0.5 },
  truck: { wheel: 'veh_wheel_big', radius: 0.38, axles: [1.55, -1.4], track: 0.92, half: [2.4, 1.0], cruise: 7, horn: 'old', rough: 0.8 },
  limo: { wheel: 'veh_wheel_chrome', radius: 0.34, axles: [2.05, -1.95], track: 0.94, half: [3.05, 1.0], cruise: 5, horn: 'posh', rough: 0 },
  coupe: { wheel: 'veh_wheel_chrome', radius: 0.34, axles: [1.4, -1.35], track: 0.9, half: [2.3, 0.95], cruise: 8, horn: 'posh', rough: 0.1 },
};

const ACCEL = 2.6;
const BRAKE = 9;
const LOOK_AHEAD = 2.6;

export interface Blocker {
  pos: THREE.Vector3;
  /** Whether a horn at this one makes sense (the player). */
  honkable?: boolean;
}

/** A car: a body and four spinning wheels. Drives a road graph, a fixed loop, or sits parked. */
export class Car {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  readonly spec: CarSpec;
  private readonly body: THREE.Group;
  private readonly wheels: THREE.Object3D[] = [];
  private spin = 0;

  // Route following.
  private path: THREE.Vector2[] = [];
  private closed = false;
  private s = 0;
  private edge: Edge | null = null;
  /** Node the car is heading to along `edge`. */
  private toward = 0;
  private stuck = 0;
  private honkIn = 0;
  private cruise: number;

  constructor(
    readonly kind: CarKind,
    private graph: RoadGraph | null,
    private rng: () => number,
  ) {
    this.spec = CARS[kind];
    this.cruise = this.spec.cruise * (0.85 + rng() * 0.3);
    this.body = model(`veh_${kind}`);
    this.root.add(this.body);
    const { axles, track, radius } = this.spec;
    for (const z of axles)
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * track, radius, z);
        const w = model(this.spec.wheel);
        if (side < 0) w.rotation.y = Math.PI;
        pivot.add(w);
        this.root.add(pivot);
        this.wheels.push(pivot);
      }
  }

  /** Start on an edge of the graph, at a fraction along it, driving toward one end. */
  startOnEdge(edge: Edge, fraction: number, forward: boolean) {
    this.edge = edge;
    this.toward = forward ? edge.b : edge.a;
    this.path = lane(edge, forward);
    this.closed = false;
    this.s = polyLength(this.path) * fraction;
    this.speed = this.cruise * 0.6;
    this.place(0);
  }

  /** Cruise a closed loop for ever. */
  startOnLoop(loop: THREE.Vector2[], fraction: number) {
    this.path = loop;
    this.closed = true;
    this.s = polyLength(loop, true) * fraction;
    this.speed = this.cruise * 0.6;
    this.place(0);
  }

  park(x: number, z: number, yaw: number) {
    this.path = [];
    this.pos.set(x, terrainHeight(x, z), z);
    this.yaw = yaw;
    this.speed = 0;
    this.sync(0);
  }

  get moving() {
    return this.path.length > 0;
  }

  /**
   * Drive on, slowing for corners and stopping for anything in front.
   * Returns the blocker it honked at this step, if any.
   */
  update(dt: number, blockers: Blocker[], cars: Car[]): Blocker | null {
    if (!this.moving) return null;
    let want = this.cruise;
    // Ease off for bends ahead.
    const here = sample(this.path, this.s, this.closed).dir;
    const ahead = this.peek(this.s + 9).dir;
    const bend = Math.acos(THREE.MathUtils.clamp(here.dot(ahead), -1, 1));
    want *= THREE.MathUtils.lerp(1, 0.35, Math.min(1, bend / 1.2));

    // Stop for people and cars in front.
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const reach = this.spec.half[0] + 1.5 + this.speed * 0.9;
    let blockedBy: Blocker | null = null;
    const check = (p: THREE.Vector3, size: number, b: Blocker | null) => {
      const dx = p.x - this.pos.x;
      const dz = p.z - this.pos.z;
      const f = dx * fx + dz * fz;
      const side = Math.abs(dx * fz - dz * fx);
      if (f > 0 && f < reach + size && side < this.spec.half[1] + size + 0.3 && Math.abs(p.y - this.pos.y) < 3) {
        const gap = f - this.spec.half[0] - size - 0.6;
        const allowed = Math.max(0, gap) * 1.4;
        if (allowed < want) {
          want = allowed;
          blockedBy = b;
        }
      }
    };
    // Someone dawdling in the road gets edged past after a while; the player never does.
    for (const b of blockers) if (b.honkable || this.stuck < 8) check(b.pos, 0.4, b);
    if (this.stuck < 5)
      for (const c of cars) {
        if (c === this) continue;
        // Ignore cars coming the other way, so two never wait on each other.
        const facing = Math.cos(c.yaw - this.yaw);
        if (facing > -0.3) check(c.pos, c.spec.half[0] * 0.8, null);
      }
    this.stuck = want < 0.3 ? this.stuck + dt : 0;

    this.speed = want > this.speed ? Math.min(want, this.speed + ACCEL * dt) : Math.max(want, this.speed - BRAKE * dt);
    this.advance(this.speed * dt);
    this.place(dt);

    // Honk at the player if they stand in the road.
    this.honkIn -= dt;
    const who = blockedBy as Blocker | null;
    if (who?.honkable && this.speed < 0.5 && this.honkIn <= 0) {
      this.honkIn = 3.5 + this.rng() * 3;
      return who;
    }
    return null;
  }

  /** Push a round body (the player) out of the car's box. Returns true on contact. */
  pushOut(p: THREE.Vector3, radius: number) {
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    if (dx * dx + dz * dz > 49 || p.y > this.pos.y + 2.0 || p.y < this.pos.y - 1.5) return false;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    let f = dx * fx + dz * fz;
    let s = dx * fz - dz * fx;
    const hl = this.spec.half[0] + radius;
    const hw = this.spec.half[1] + radius;
    if (Math.abs(f) >= hl || Math.abs(s) >= hw) return false;
    if (hl - Math.abs(f) < hw - Math.abs(s)) f = Math.sign(f || 1) * hl;
    else s = Math.sign(s || 1) * hw;
    p.x = this.pos.x + f * fx + s * fz;
    p.z = this.pos.z + f * fz - s * fx;
    return true;
  }

  private peek(s: number) {
    if (this.closed || s <= polyLength(this.path)) return sample(this.path, s, this.closed);
    return sample(this.path, polyLength(this.path));
  }

  private advance(ds: number) {
    this.s += ds;
    if (this.closed) return;
    const len = polyLength(this.path);
    if (this.s < len - 0.5 || !this.graph || !this.edge) return;
    // Pick the next road at the junction: anything but straight back, unless it's a dead end.
    const node = this.graph.nodes[this.toward];
    const options = node.edges.filter((id) => id !== this.edge!.id);
    const end = this.path[this.path.length - 1];
    const dirIn = sample(this.path, len).dir;
    let next: Edge;
    let forward: boolean;
    let connector: THREE.Vector2[];
    if (options.length === 0) {
      next = this.edge;
      forward = this.toward === next.a;
      const back = lane(next, forward);
      connector = uTurn(end, dirIn, back[0]);
    } else {
      next = this.graph.edges[options[Math.floor(this.rng() * options.length)]];
      forward = next.a === this.toward;
      const ln = lane(next, forward);
      connector = [end, ln[0]];
    }
    const nextLane = lane(next, forward);
    this.path = [...connector.slice(0, -1), ...nextLane];
    this.s -= len;
    this.edge = next;
    this.toward = forward ? next.b : next.a;
  }

  private place(dt: number) {
    const { p } = sample(this.path, this.s, this.closed);
    const look = this.peek(this.s + LOOK_AHEAD).p;
    const yaw = Math.atan2(look.x - p.x, look.y - p.y);
    if (dt === 0) this.yaw = yaw;
    else {
      const diff = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
      this.yaw += diff * Math.min(1, dt * 6);
    }
    this.pos.set(p.x, terrainHeight(p.x, p.y), p.y);
    this.sync(dt);
  }

  private sync(dt: number) {
    this.root.position.copy(this.pos);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const L = this.spec.axles[0];
    const front = terrainHeight(this.pos.x + fx * L, this.pos.z + fz * L);
    const back = terrainHeight(this.pos.x - fx * L, this.pos.z - fz * L);
    this.root.position.y = (front + back) / 2;
    this.root.rotation.set(-Math.atan2(front - back, 2 * L), this.yaw, 0, 'YXZ');
    this.spin += (this.speed * dt) / this.spec.radius;
    for (const w of this.wheels) w.rotation.x = this.spin;
    // A little body roll and bounce for the old ones.
    this.body.position.y = this.spec.rough * 0.012 * Math.sin(this.spin * 1.7) * Math.min(1, this.speed);
  }
}

/** The right-hand lane of an edge, driven in one direction. */
function lane(e: Edge, forward: boolean) {
  const pts = forward ? e.points : [...e.points].reverse();
  const off = laneOffset(e.half);
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const d = b.clone().sub(a).normalize();
    return new THREE.Vector2(p.x - d.y * off, p.y + d.x * off);
  });
}

/** A half circle from the end of one lane round to the start of the other. */
function uTurn(from: THREE.Vector2, dir: THREE.Vector2, to: THREE.Vector2) {
  const mid = from.clone().add(to).multiplyScalar(0.5);
  const r = from.distanceTo(to) / 2;
  const out = [from.clone()];
  const across = to.clone().sub(from).normalize();
  for (let k = 1; k <= 6; k++) {
    const a = (k / 6) * Math.PI;
    out.push(mid.clone().addScaledVector(across, -Math.cos(a) * r).addScaledVector(dir, Math.sin(a) * Math.max(r, 2)));
  }
  out.push(to.clone());
  return out;
}
