import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { DISTRICTS, DISTRICT_LIST, districtAt, type DistrictId } from '../level/cityLayout';
import { terrainHeight } from '../level/layout';
import type { Npc } from '../npc';
import { buildRoadGraph, findLoop, openGround, parkingSpots, polyLength, sample, type RoadGraph } from './routes';
import { Car, type Blocker, type CarKind } from './vehicles';
import { CROWD, pickLook, Walker } from './walkers';
import { CAT_COATS, Stray } from './strays';
import { EngineVoice, setEar, streetSfx } from './sounds';

/**
 * Life on the city streets: traffic on the roads, passers-by in every
 * district dressed the way their district lives, and the stray cats and
 * possums of West Town.
 *
 * main.ts builds one after the level and calls `step` with the rest of the
 * simulation, `frame` once per frame, and `interaction` for the F prompt.
 */

/** Which cars turn up where: West Town runs on old wrecks, uptown on limousines. */
const FLEET: Record<DistrictId | 'road', CarKind[]> = {
  west: ['jalopy', 'jalopy', 'jalopy', 'truck'],
  east: ['truck', 'truck', 'van', 'jalopy'],
  downtown: ['cab', 'cab', 'van', 'cab', 'coupe'],
  uptown: ['limo', 'coupe', 'limo'],
  road: ['cab', 'van', 'truck', 'jalopy', 'cab'],
};
const ROAD_CARS = 13;
const SEEN_CARS = 110;

/** West Town's strays keep to the scrap heaps, wrecks, lean-tos and burn barrels. */
const STRAY_SPOTS: [number, number][] = [
  [-112, 154], [-92, 154], [-133, 152], [-104, 154], [-140, 184], [-112, 160],
  [-145, 160], [-114, 204], [-90, 162], [-125, 185], [-100, 166], [-93, 186],
];

export interface StreetPlayer {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

export class StreetLife {
  readonly group = new THREE.Group();
  readonly cars: Car[] = [];
  readonly walkers: Walker[] = [];
  readonly strays: Stray[] = [];
  readonly graph: RoadGraph;
  private engine = new EngineVoice();
  private frustum = new THREE.Frustum();
  private projView = new THREE.Matrix4();
  private camPos = new THREE.Vector3();
  private blockers: Blocker[] = [];
  private playerBlocker: Blocker;
  private active = true;

  constructor(world: CollisionWorld, seed = 7) {
    const rng = mulberry(seed);
    this.graph = buildRoadGraph(world);

    // Traffic on the road graph, spread out by length.
    const total = this.graph.edges.reduce((s, e) => s + e.length, 0);
    for (let i = 0; i < ROAD_CARS && this.graph.edges.length; i++) {
      let pick = ((i + rng() * 0.5) / ROAD_CARS) * total;
      const edge = this.graph.edges.find((e) => (pick -= e.length) <= 0) ?? this.graph.edges[0];
      const fraction = 0.15 + rng() * 0.7;
      const mid = sample(edge.points, edge.length * fraction).p;
      const where = districtAt(mid.x, mid.y, 2)?.id ?? 'road';
      const kinds = FLEET[where];
      const car = new Car(kinds[Math.floor(rng() * kinds.length)], this.graph, rng);
      car.startOnEdge(edge, fraction, rng() < 0.5);
      this.add(car);
    }

    // Uptown has no streets on the mesa: a couple of limousines cruise a loop of open ground, more sit parked.
    const loop = findLoop(world, 'uptown');
    if (loop) {
      for (const [k, f] of [['limo', 0], ['coupe', 0.5]] as [CarKind, number][]) {
        const car = new Car(k, null, rng);
        car.startOnLoop(loop, f);
        this.add(car);
      }
    }
    const avoid = loop ? loop.filter((_, i) => i % 2 === 0) : [];
    for (const [id, n] of [['uptown', 4], ['downtown', 2], ['west', 2]] as [DistrictId, number][]) {
      for (const spot of parkingSpots(world, id, n, avoid, rng)) {
        const kinds = FLEET[id];
        const car = new Car(kinds[Math.floor(rng() * kinds.length)], null, rng);
        car.park(spot.pos.x, spot.pos.y, spot.yaw);
        this.add(car);
        avoid.push(spot.pos);
      }
    }

    // Passers-by.
    for (const d of DISTRICT_LIST) {
      let made = 0;
      for (let tries = 0; tries < 300 && made < CROWD[d.id]; tries++) {
        const x = d.center.x + (rng() * 2 - 1) * (d.half.x - 2);
        const z = d.center.y + (rng() * 2 - 1) * (d.half.y - 2);
        if (Math.abs(terrainHeight(x, z) - d.height) > 0.5 || !openGround(world, x, z, 0.45)) continue;
        const w = new Walker(pickLook(d.id, rng), d.id, new THREE.Vector2(x, z), world, rng);
        this.walkers.push(w);
        this.group.add(w.body.root);
        made++;
      }
    }

    // Strays in West Town: cats mostly, a few possums by the heaps.
    const west = DISTRICTS.west;
    STRAY_SPOTS.forEach(([x, z], i) => {
      const kind = i % 3 === 1 ? 'possum' : 'cat';
      for (let k = 0; k < 6; k++) {
        const px = x + (rng() - 0.5) * 4;
        const pz = z + (rng() - 0.5) * 4;
        if (!openGround(world, px, pz, 0.3) || Math.abs(px - west.center.x) > west.half.x + 6) continue;
        const s = new Stray(kind, CAT_COATS[i % CAT_COATS.length], new THREE.Vector2(px, pz), world, rng);
        this.strays.push(s);
        this.group.add(s.root);
        break;
      }
    });

    this.playerBlocker = { pos: new THREE.Vector3(), honkable: true };
  }

  private add(car: Car) {
    this.cars.push(car);
    this.group.add(car.root);
  }

  /** Whether the player is somewhere the streets can be seen (not underground, in the ruin or a shop). */
  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    this.group.visible = on;
    if (!on) this.engine.stop();
  }

  /** One simulation step. */
  step(dt: number, player: StreetPlayer, talkingTo: Npc | null) {
    if (!this.active) return;
    const p = player.pos;
    // Cars give way to the player and to anyone walking.
    this.playerBlocker.pos.copy(p);
    this.blockers.length = 0;
    this.blockers.push(this.playerBlocker);
    for (const w of this.walkers) if (w.body.root.visible || w.pos.distanceToSquared(p) < 120 * 120) this.blockers.push({ pos: w.pos });
    for (const c of this.cars) {
      const honked = c.update(dt, this.blockers, this.cars);
      if (honked) streetSfx.honk(c.pos, c.spec.horn, this.rngHonk());
      c.pushOut(p, 0.45);
    }
    const playerSpeed = Math.hypot(player.vel.x, player.vel.z);
    for (const w of this.walkers) {
      const d = w.pos.distanceTo(this.camPos);
      const seen = d < 60 && this.frustum.intersectsSphere(sphere.set(w.pos.clone().setY(w.pos.y + 0.9), 1.2));
      w.update(dt, p, talkingTo === w, seen, d);
      // Keep the player out of people.
      const dx = p.x - w.pos.x;
      const dz = p.z - w.pos.z;
      const dd = Math.hypot(dx, dz);
      if (dd < 0.65 && dd > 1e-4 && Math.abs(p.y - w.pos.y) < 1.2) {
        p.x = w.pos.x + (dx / dd) * 0.65;
        p.z = w.pos.z + (dz / dd) * 0.65;
      }
    }
    for (const s of this.strays) s.update(dt, p, playerSpeed, s.pos.distanceTo(this.camPos));
  }

  /** Once a frame, after the camera has moved. */
  frame(camera: THREE.Camera) {
    camera.updateMatrixWorld();
    this.camPos.setFromMatrixPosition(camera.matrixWorld);
    this.projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projView);
    setEar(camera);
    if (!this.active) return;
    let nearest: Car | null = null;
    let best = 30;
    for (const c of this.cars) {
      const d = c.pos.distanceTo(this.camPos);
      c.root.visible = d < SEEN_CARS;
      if (c.moving && d < best) {
        best = d;
        nearest = c;
      }
    }
    this.engine.update(nearest?.pos ?? null, nearest?.speed ?? 0, nearest?.spec.rough ?? 0);
  }

  /** Something to talk to or pet near the player. `talk` opens a dialog. */
  interaction(p: THREE.Vector3, talk: (name: string, lines: string[], npc: Npc) => void) {
    if (!this.active) return null;
    let best: { label: string; act: () => void } | null = null;
    let bestDist = 2.4;
    for (const w of this.walkers) {
      const d = Math.hypot(w.pos.x - p.x, w.pos.z - p.z);
      if (d < bestDist && Math.abs(w.pos.y - p.y) < 1.5) {
        bestDist = d;
        best = { label: `Talk to the ${w.name}`, act: () => talk(w.name, w.lines, w) };
      }
    }
    for (const s of this.strays) {
      const it = s.interaction(p);
      if (it) {
        const d = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
        if (d < bestDist) {
          bestDist = d;
          best = it;
        }
      }
    }
    return best;
  }

  /** Total length of drivable road, for the debug console. */
  get roadLength() {
    return this.graph.edges.reduce((s, e) => s + polyLength(e.points), 0);
  }

  private honkCount = 0;
  private rngHonk() {
    return ++this.honkCount % 4 === 0;
  }
}

const sphere = new THREE.Sphere();

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
