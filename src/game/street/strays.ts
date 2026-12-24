import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { model } from '../../engine/models';
import { terrainHeight } from '../level/layout';
import { openGround } from './routes';
import { streetSfx } from './sounds';

/**
 * The strays of West Town. Cats loaf on warm spots, wander, come over to be
 * petted if you walk up slowly and bolt if you charge in. Possums forage by
 * the scrap heaps and play dead when startled, then sneak off.
 *
 * Pivots match tools/blender/street.py (CAT and POSSUM there).
 */

interface Build {
  hip: number;
  legs: [number, number][];
  neck: [number, number, number];
  tail: [number, number, number];
  /** Height of the middle of the body, where it rolls over. */
  core: number;
  /** Half its width, which is how high it lies on its side. */
  side: number;
}
const CAT: Build = { hip: 0.2, legs: [[0.055, 0.13], [0.055, -0.13]], neck: [0, 0.29, 0.19], tail: [0, 0.27, -0.21], core: 0.24, side: 0.1 };
const POSSUM: Build = { hip: 0.13, legs: [[0.07, 0.15], [0.07, -0.15]], neck: [0, 0.2, 0.21], tail: [0, 0.17, -0.23], core: 0.17, side: 0.11 };

type Mood = 'loaf' | 'sit' | 'wander' | 'flee' | 'approach' | 'petted' | 'forage' | 'dead' | 'sneak';

const SEEN_WITHIN = 45;

export class Stray {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3();
  yaw: number;
  mood: Mood;
  private core = new THREE.Group();
  private legs: THREE.Object3D[] = [];
  private head: THREE.Object3D;
  private tail: THREE.Object3D;
  private goal = new THREE.Vector2();
  private timer: number;
  private phase = 0;
  private roll = 0;
  private sink = 0;
  private speed = 0;
  private voiceIn: number;
  private readonly b: Build;

  constructor(
    readonly kind: 'cat' | 'possum',
    coat: string,
    private home: THREE.Vector2,
    private world: CollisionWorld,
    private rng: () => number,
  ) {
    this.b = kind === 'cat' ? CAT : POSSUM;
    const prefix = kind === 'cat' ? `cat_${coat}` : 'possum';
    const size = kind === 'cat' ? 0.9 + rng() * 0.25 : 1 + rng() * 0.15;
    this.root.scale.setScalar(size);
    this.root.add(this.core);
    this.core.position.y = this.b.core;
    const at = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.position.set(x, y - this.b.core, z);
      this.core.add(o);
      return o;
    };
    at(model(`${prefix}_body`), 0, 0, 0);
    this.head = at(new THREE.Group().add(model(`${prefix}_head`)), ...this.b.neck);
    this.tail = at(new THREE.Group().add(model(`${prefix}_tail`)), ...this.b.tail);
    for (const [x, z] of this.b.legs) for (const s of [-1, 1]) this.legs.push(at(new THREE.Group().add(model(`${prefix}_leg`)), x * s, this.b.hip, z));
    this.pos.set(home.x, terrainHeight(home.x, home.y), home.y);
    this.yaw = rng() * Math.PI * 2;
    this.mood = kind === 'cat' ? (rng() < 0.5 ? 'loaf' : 'sit') : 'forage';
    this.timer = 2 + rng() * 6;
    this.voiceIn = 4 + rng() * 10;
  }

  /** What the player can do here, if close enough. */
  interaction(p: THREE.Vector3) {
    if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > 1.6 || this.mood === 'flee' || this.mood === 'sneak') return null;
    if (this.kind === 'cat') return { label: 'Pet the cat', act: () => this.pet() };
    if (this.mood === 'dead') return null;
    return { label: 'Poke the possum', act: () => this.startle() };
  }

  pet() {
    this.mood = 'petted';
    this.timer = 2.4;
    streetSfx.purr(this.pos, 2.2);
  }

  startle() {
    if (this.kind === 'possum') {
      if (this.mood !== 'dead') streetSfx.possumHiss(this.pos);
      this.mood = 'dead';
      this.timer = 6 + this.rng() * 4;
    } else {
      this.flee(this.pos.clone().add(new THREE.Vector3(this.rng() - 0.5, 0, this.rng() - 0.5)));
    }
  }

  update(dt: number, player: THREE.Vector3, playerSpeed: number, camDist: number) {
    const dx = player.x - this.pos.x;
    const dz = player.z - this.pos.z;
    const near = Math.hypot(dx, dz);
    this.timer -= dt;

    // Reactions to the player.
    const charging = playerSpeed > 5.5;
    if (this.kind === 'cat') {
      if ((charging && near < 6) || (near < 1.0 && this.mood !== 'petted' && this.mood !== 'approach' && playerSpeed > 2.5)) {
        if (this.mood !== 'flee') this.flee(player);
      } else if (near < 5 && near > 1.3 && playerSpeed < 2 && (this.mood === 'sit' || this.mood === 'loaf') && this.rng() < dt * 0.4) {
        this.mood = 'approach';
        this.timer = 6;
      }
    } else if (this.mood !== 'dead' && this.mood !== 'sneak' && near < (charging ? 4 : 1.6)) {
      this.startle();
    }

    let moving = 0;
    switch (this.mood) {
      case 'loaf':
      case 'sit':
      case 'forage':
        if (this.timer <= 0) this.wander();
        break;
      case 'petted':
        if (this.timer <= 0) {
          this.mood = 'sit';
          this.timer = 4 + this.rng() * 6;
        }
        break;
      case 'dead':
        if (this.timer <= 0 && near > 3) {
          this.mood = 'sneak';
          this.pickGoal(10, player);
        }
        break;
      case 'approach': {
        this.goal.set(player.x, player.z);
        if (near < 1.1 || this.timer <= 0) {
          this.mood = 'sit';
          this.timer = 5 + this.rng() * 5;
          streetSfx.meow(this.pos);
        } else moving = this.walk(dt, 0.9);
        break;
      }
      case 'wander':
      case 'flee':
      case 'sneak': {
        const pace = this.mood === 'flee' ? 4.5 : this.mood === 'sneak' ? 1.4 : this.kind === 'cat' ? 0.8 : 0.6;
        moving = this.walk(dt, pace);
        if (moving === 0 || this.timer <= 0) this.settle();
        break;
      }
    }

    // Now and then, say something.
    this.voiceIn -= dt;
    if (this.voiceIn <= 0 && near < 14) {
      this.voiceIn = 8 + this.rng() * 14;
      if (this.kind === 'cat' && this.mood !== 'flee') streetSfx.meow(this.pos, this.root.scale.x);
    }

    this.pose(dt, moving, near < 6 ? Math.atan2(dx, dz) : null);
    this.root.visible = camDist < SEEN_WITHIN;
  }

  private flee(from: THREE.Vector3) {
    this.mood = 'flee';
    this.timer = 3;
    streetSfx.scamper(this.pos);
    const away = Math.atan2(this.pos.x - from.x, this.pos.z - from.z);
    for (let k = 0; k < 8; k++) {
      const a = away + (this.rng() - 0.5) * 1.6;
      const x = this.pos.x + Math.sin(a) * 9;
      const z = this.pos.z + Math.cos(a) * 9;
      if (openGround(this.world, x, z, 0.3)) {
        this.goal.set(x, z);
        return;
      }
    }
    this.goal.set(this.home.x, this.home.y);
  }

  private wander() {
    this.mood = this.kind === 'cat' ? 'wander' : 'wander';
    this.timer = 8;
    this.pickGoal(5);
  }

  private settle() {
    this.mood = this.kind === 'cat' ? (this.rng() < 0.5 ? 'loaf' : 'sit') : 'forage';
    this.timer = 4 + this.rng() * 10;
  }

  private pickGoal(range: number, avoid?: THREE.Vector3) {
    for (let k = 0; k < 8; k++) {
      // Stay near home: strays have their spots.
      const x = this.home.x + (this.rng() - 0.5) * range * 2;
      const z = this.home.y + (this.rng() - 0.5) * range * 2;
      if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 5) continue;
      if (openGround(this.world, x, z, 0.3)) {
        this.goal.set(x, z);
        return;
      }
    }
    this.goal.set(this.home.x, this.home.y);
  }

  /** Step toward the goal; returns how fast it moved (0 when there or blocked). */
  private walk(dt: number, pace: number) {
    const dx = this.goal.x - this.pos.x;
    const dz = this.goal.y - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.15) return 0;
    this.speed = THREE.MathUtils.lerp(this.speed, pace, Math.min(1, dt * 4));
    const step = Math.min(d, this.speed * dt);
    const nx = this.pos.x + (dx / d) * step;
    const nz = this.pos.z + (dz / d) * step;
    if (!openGround(this.world, nx, nz, 0.22)) return 0;
    this.pos.x = nx;
    this.pos.z = nz;
    const want = Math.atan2(dx, dz);
    const diff = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.yaw += diff * Math.min(1, dt * 8);
    return this.speed;
  }

  private pose(dt: number, moving: number, lookYaw: number | null) {
    const k = Math.min(1, dt * 6);
    this.pos.y = terrainHeight(this.pos.x, this.pos.z);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    const lying = this.mood === 'dead';
    const loaf = this.mood === 'loaf' || this.mood === 'petted';
    const sit = this.mood === 'sit';
    this.roll = THREE.MathUtils.lerp(this.roll, lying ? Math.PI / 2 : 0, Math.min(1, dt * 10));
    this.sink = THREE.MathUtils.lerp(this.sink, loaf ? this.b.hip - 0.03 : sit ? this.b.hip * 0.45 : 0, k);
    this.core.rotation.z = this.roll;
    this.core.rotation.x = THREE.MathUtils.lerp(this.core.rotation.x, sit ? -0.45 : 0, k);
    this.core.position.y = lying ? THREE.MathUtils.lerp(this.b.core, this.b.side, this.roll / (Math.PI / 2)) : this.b.core - this.sink;

    // Legs: a diagonal walk, fast and long when running, tucked when loafing.
    const freq = moving > 2 ? 14 : 8;
    this.phase += dt * freq * Math.min(1.4, 0.4 + moving);
    const swing = moving > 0 ? Math.min(0.9, 0.35 + moving * 0.12) : 0;
    this.legs.forEach((l, i) => {
      const diag = i === 0 || i === 3 ? 0 : Math.PI;
      let target = Math.sin(this.phase + diag) * swing;
      if (sit && i >= 2) target = -1.3;
      if (lying) target = (i % 2 ? -0.3 : 0.3) + Math.sin(this.phase * 0.2 + i) * 0.03;
      l.rotation.x = THREE.MathUtils.lerp(l.rotation.x, target, Math.min(1, dt * 12));
      l.visible = !loaf;
    });

    // Head follows the player when they're near, droops when foraging or dead.
    const headYaw = lookYaw !== null && !lying && moving === 0 ? Math.atan2(Math.sin(lookYaw - this.yaw), Math.cos(lookYaw - this.yaw)) : 0;
    this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, THREE.MathUtils.clamp(headYaw, -1, 1), k);
    const nod = this.mood === 'forage' ? 0.55 + Math.sin(this.phase * 0.5 + performance.now() * 0.003) * 0.15 : lying ? 0.4 : this.mood === 'petted' ? 0.25 : sit ? 0.3 : 0;
    this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, nod, k);

    // Tail: swishes, and stands up when happy.
    const t = performance.now() * 0.001;
    this.tail.rotation.y = Math.sin(t * (this.mood === 'petted' ? 6 : 1.6) + this.home.x) * (this.kind === 'cat' ? 0.4 : 0.15);
    this.tail.rotation.x = THREE.MathUtils.lerp(this.tail.rotation.x, loaf ? 1.1 : this.mood === 'flee' ? -0.3 : lying ? 0.6 : 0, k);
    if (this.kind === 'possum' && this.mood === 'forage' && this.timer > 0 && this.rng() < dt * 0.2) this.timer = Math.min(this.timer, 1);
  }
}

export const CAT_COATS = ['ginger', 'grey', 'tux'];
