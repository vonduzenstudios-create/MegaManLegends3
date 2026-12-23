import * as THREE from 'three';
import type { CollisionWorld } from '../engine/collision';
import type { Folk } from './folkModel';

export const TALK_RANGE = 2.6;
const WALK_SPEED = 1.1;
/** Past this distance people aren't worth animating or drawing. */
const SEEN_WITHIN = 60;

/** Someone to talk to. Wanders near home and turns to face the player. */
export class Npc {
  readonly pos = new THREE.Vector3();
  yaw = 0;
  private target = new THREE.Vector3();
  private wait = Math.random() * 3;
  private walking = false;

  constructor(
    readonly name: string,
    readonly body: Folk,
    readonly lines: string[],
    private home: THREE.Vector3,
    private world: CollisionWorld,
    private wanderRadius = 0,
    yaw = 0,
  ) {
    this.pos.copy(home);
    this.target.copy(home);
    this.yaw = yaw;
    this.sync();
  }

  get talkPoint() {
    return this.pos;
  }

  update(dt: number, playerPos: THREE.Vector3, talking: boolean) {
    const toPlayer = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    let faceYaw: number | null = null;
    this.walking = false;

    if (toPlayer < TALK_RANGE + 1.5 || talking) {
      faceYaw = Math.atan2(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    } else if (this.wanderRadius > 0) {
      const dx = this.target.x - this.pos.x;
      const dz = this.target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.2) {
        this.wait -= dt;
        if (this.wait <= 0) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * this.wanderRadius;
          this.target.set(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r);
          this.wait = 2 + Math.random() * 4;
        }
      } else {
        const step = Math.min(d, WALK_SPEED * dt);
        const nx = this.pos.x + (dx / d) * step;
        const nz = this.pos.z + (dz / d) * step;
        // Don't wander into walls or props.
        if (this.world.sphereHits(new THREE.Vector3(nx, this.pos.y + 0.9, nz), 0.35)) this.target.copy(this.pos);
        else {
          this.pos.x = nx;
          this.pos.z = nz;
          this.walking = true;
          faceYaw = Math.atan2(dx, dz);
        }
      }
    }
    this.pos.y = this.world.floorAt(this.pos.x, this.pos.z, 0.2, this.pos.y + 0.5);
    if (faceYaw !== null) {
      const diff = Math.atan2(Math.sin(faceYaw - this.yaw), Math.cos(faceYaw - this.yaw));
      this.yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 6);
    }
    this.body.root.visible = toPlayer < SEEN_WITHIN;
    if (this.body.root.visible) this.body.update(this.walking, faceYaw !== null && !this.walking, dt);
    this.sync();
  }

  private sync() {
    this.body.root.position.copy(this.pos);
    this.body.root.rotation.y = this.yaw;
  }
}
