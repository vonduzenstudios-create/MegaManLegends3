import * as THREE from 'three';
import { sfx } from '../../engine/audio';
import { model } from '../../engine/models';
import type { Victim } from '../combat';
import { Enemy, type EnemyContext } from '../enemies';

/**
 * Sumper: a copper drain-cleaning drone gone feral. It skitters toward you,
 * squats while its lamp eye flares, then rams. Shoot it while it winds up.
 */
export class Sumper extends Enemy {
  readonly radius = 0.6;
  private vel = new THREE.Vector3();
  private grounded = true;
  private body = model('sumper');
  private legs: THREE.Object3D[] = [];
  private phase: 'skitter' | 'windup' | 'dash' | 'recover' = 'skitter';
  private timer = 1 + Math.random() * 1.5;
  private gait = Math.random() * 6;
  private home: THREE.Vector3;

  constructor(ctx: EnemyContext, spawn: THREE.Vector3) {
    super(ctx, spawn, 4, 40);
    this.contact = 12;
    this.home = spawn.clone();
    this.yaw = Math.random() * Math.PI * 2;
    this.body.position.y = 0.45;
    this.root.add(this.body);
    for (let i = 0; i < 4; i++) {
      const leg = model('sumper_leg');
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      leg.position.set(Math.sin(a) * 0.4, 0.42, Math.cos(a) * 0.4);
      leg.rotation.y = a - Math.PI / 2;
      this.root.add(leg);
      this.legs.push(leg);
    }
  }

  die() {
    super.die();
    // Their lamp eyes often survive the wreck.
    const junk = this.ctx.junk as { drop?(pos: THREE.Vector3, id: string): void } | undefined;
    if (Math.random() < 0.4) junk?.drop?.(this.center.clone(), 'junk.sumper-eye');
  }

  protected onHit(dir: THREE.Vector3) {
    this.vel.x += dir.x * 4;
    this.vel.z += dir.z * 4;
    if (this.phase === 'windup') {
      // A hit on the wind-up knocks it off balance.
      this.phase = 'recover';
      this.timer = 0.9;
    }
  }

  protected think(dt: number, victim: Victim | null) {
    this.timer -= dt;
    let speed = 0;
    if (victim && this.awake) {
      const dx = victim.pos.x - this.pos.x;
      const dz = victim.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (this.phase === 'skitter') {
        this.faceToward(victim.pos, dt * 5);
        speed = dist > 2 ? 3.2 : 0;
        if (this.timer <= 0 && dist < 11 && this.canSee(this.center, victim)) {
          this.phase = 'windup';
          this.timer = 0.55;
          sfx.lockOn();
        }
      } else if (this.phase === 'windup') {
        this.faceToward(victim.pos, dt * 8);
        if (this.timer <= 0) {
          this.phase = 'dash';
          this.timer = 0.55;
          sfx.swing();
        }
      } else if (this.phase === 'dash') {
        speed = 11;
        if (Math.random() < 0.5) this.ctx.effects.dust(this.pos, 1);
        if (this.timer <= 0) {
          this.phase = 'recover';
          this.timer = 0.7;
        }
      } else if (this.timer <= 0) {
        this.phase = 'skitter';
        this.timer = 1.6 + Math.random() * 1.4;
      }
    } else {
      // Idle: potter about near home, scrubbing.
      if (this.timer <= 0) {
        this.timer = 1.5 + Math.random() * 2;
        this.yaw += (Math.random() - 0.5) * 2.5;
        if (this.pos.distanceTo(this.home) > 4) this.faceToward(this.home, 9);
      }
      speed = this.timer > 1 ? 1.2 : 0;
    }

    const want = new THREE.Vector3(Math.sin(this.yaw) * speed, 0, Math.cos(this.yaw) * speed);
    const grip = this.phase === 'dash' ? 20 : 8;
    this.vel.x += (want.x - this.vel.x) * Math.min(1, dt * grip);
    this.vel.z += (want.z - this.vel.z) * Math.min(1, dt * grip);
    this.vel.y -= 25 * dt;
    const res = this.ctx.world.moveCylinder(this.pos, this.vel, 0.5, 0.8, dt, this.grounded);
    this.grounded = res.grounded;
    if (res.hitWall && this.phase === 'dash') {
      this.phase = 'recover';
      this.timer = 1.1;
      this.ctx.effects.burst(this.center, { color: 0xffb347, count: 8, speed: 3 });
      sfx.hit();
    }
    this.center.set(this.pos.x, this.pos.y + 0.45, this.pos.z);

    // Legs scuttle in pairs; the body bobs and squats before a charge.
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.gait += dt * (4 + moving * 3);
    this.legs.forEach((leg, i) => {
      const s = Math.sin(this.gait + (i % 2) * Math.PI);
      leg.rotation.z = s * 0.35 * Math.min(1, moving / 2);
      leg.rotation.x = Math.max(0, s) * 0.2 * Math.min(1, moving / 2);
    });
    const squat = this.phase === 'windup' ? 0.12 : 0;
    this.body.position.y += (0.45 - squat + Math.abs(Math.sin(this.gait * 2)) * 0.03 * Math.min(1, moving) - this.body.position.y) * Math.min(1, dt * 12);
    this.body.rotation.x = this.phase === 'dash' ? 0.25 : this.phase === 'windup' ? -0.15 : 0;
  }
}
