import * as THREE from 'three';
import type { CollisionWorld } from '../engine/collision';
import type { Effects } from './effects';
import type { Target } from './types';
import { sfx } from '../engine/audio';
import { model } from '../engine/models';

const SHOT_SPEED = 30;
const SHOT_RADIUS = 0.14;

interface Shot {
  missile: boolean;
  group: THREE.Group;
  vel: THREE.Vector3;
  travelled: number;
  range: number;
  damage: number;
  homing: Target | null;
}

const coreGeo = new THREE.SphereGeometry(SHOT_RADIUS, 10, 8);
const glowGeo = new THREE.SphereGeometry(SHOT_RADIUS * 1.9, 10, 8);
const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffe0 });
const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9cff5a).multiplyScalar(1.8), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
coreMat.color.multiplyScalar(2.2);
const MISSILE_SPEED = 20;

export class Projectiles {
  private shots: Shot[] = [];

  constructor(
    private scene: THREE.Scene,
    private world: CollisionWorld,
    private effects: Effects,
    private targets: () => Target[],
  ) {}

  /** Arc shots in flight (missiles don't count toward the limit). */
  get count() {
    return this.shots.filter((s) => !s.missile).length;
  }

  /** Twin Seekers: a homing missile that curls toward its target. */
  fireMissile(origin: THREE.Vector3, dir: THREE.Vector3, target: Target | null) {
    const group = new THREE.Group();
    group.add(model('seeker'));
    group.position.copy(origin);
    this.scene.add(group);
    this.shots.push({
      missile: true,
      group,
      vel: dir.clone().normalize().multiplyScalar(MISSILE_SPEED * 0.5),
      travelled: 0,
      range: 45,
      damage: 4,
      homing: target,
    });
  }

  fire(origin: THREE.Vector3, dir: THREE.Vector3, opts: { range?: number; damage?: number; homing?: Target | null } = {}) {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(glowGeo, glowMat));
    group.position.copy(origin);
    this.scene.add(group);
    this.shots.push({
      missile: false,
      group,
      vel: dir.clone().normalize().multiplyScalar(SHOT_SPEED),
      travelled: 0,
      range: opts.range ?? 22,
      damage: opts.damage ?? 1,
      homing: opts.homing ?? null,
    });
    sfx.arcShot(origin);
    this.effects.muzzle(origin, dir);
  }

  update(dt: number) {
    const tmp = new THREE.Vector3();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      const speed = s.missile ? Math.min(MISSILE_SPEED * 1.4, s.vel.length() + dt * 30) : SHOT_SPEED;
      // Homing: gentle for locked-on arc shots, strong for missiles.
      if (s.homing?.alive) {
        tmp.subVectors(s.homing.center, s.group.position).normalize().multiplyScalar(speed);
        s.vel.lerp(tmp, Math.min(1, dt * (s.missile ? 5 : 10)));
      }
      s.vel.setLength(speed);
      const step = s.vel.length() * dt;
      s.group.position.addScaledVector(s.vel, dt);
      s.travelled += step;
      if (s.missile) {
        s.group.lookAt(tmp.copy(s.group.position).add(s.vel));
        this.effects.puff(s.group.position, { color: 0xdddddd, speed: 0.3, size: 0.12, life: 0.5, rise: 0.3, jitter: 0.05 });
        this.effects.trail(s.group.position, 0xffb050, 0.1, 0.12);
      } else {
        s.group.scale.setScalar(1 + Math.sin(s.travelled * 3) * 0.15);
        this.effects.trail(s.group.position, 0x9cff5a, 0.11, 0.14);
      }

      let dead = false;
      for (const t of this.targets()) {
        if (!t.alive) continue;
        if (s.group.position.distanceToSquared(t.center) < (t.radius + SHOT_RADIUS) ** 2) {
          t.hit(s.damage, s.vel.clone().normalize());
          if (s.missile) {
            this.effects.explosion(s.group.position, 0.7);
            sfx.explode(s.group.position, 0.6);
          } else this.effects.impact(s.group.position, 0xc8ff80);
          sfx.hit(s.group.position);
          dead = true;
          break;
        }
      }
      if (!dead && this.world.sphereHits(s.group.position, SHOT_RADIUS)) {
        if (s.missile) {
          this.effects.explosion(s.group.position, 0.7);
          sfx.explode(s.group.position, 0.6);
        } else this.effects.impact(s.group.position, 0xc8ff80);
        dead = true;
      }
      if (!dead && s.travelled > s.range) {
        this.effects.burst(s.group.position, { color: 0xc8ff80, count: 4, speed: 1.5, gravity: 0 });
        dead = true;
      }
      if (dead) {
        this.scene.remove(s.group);
        this.shots.splice(i, 1);
      }
    }
  }
}
