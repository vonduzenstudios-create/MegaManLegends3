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
  /** Kiln Mortar shell: falls under gravity and bursts with splash damage. */
  mortar?: { splash: number };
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
const MORTAR_GRAVITY = 18;
const mortarCoreMat = new THREE.MeshBasicMaterial({ color: 0xffd0a0 });
const mortarGlowMat = new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.5, depthWrite: false });
// Green at base power, through gold, to hot orange at full attack.
const glowMats = [0x9cff5a, 0xc8ff4a, 0xffe14a, 0xffb030, 0xff7a2a].map(
  (color) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.8), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
);
glowMats[0] = glowMat;
const glowFor = (damage: number) => glowMats[Math.min(glowMats.length - 1, Math.max(0, Math.round((damage - 1) * 0.9)))];

export class Projectiles {
  private shots: Shot[] = [];
  private bolts: { line: THREE.Line; life: number }[] = [];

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
  fireMissile(origin: THREE.Vector3, dir: THREE.Vector3, target: Target | null, damage = 4) {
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
      damage,
      homing: target,
    });
  }

  /** Kiln Mortar: a lobbed shell that bursts on impact and hurts everything near. */
  fireMortar(origin: THREE.Vector3, vel: THREE.Vector3, damage: number, splash = 3.2) {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(coreGeo, mortarCoreMat);
    shell.scale.setScalar(1.8);
    const glow = new THREE.Mesh(glowGeo, mortarGlowMat);
    glow.scale.setScalar(1.9);
    group.add(shell, glow);
    group.position.copy(origin);
    this.scene.add(group);
    this.shots.push({ missile: true, mortar: { splash }, group, vel: vel.clone(), travelled: 0, range: 80, damage, homing: null });
  }

  /**
   * Tether Coil: an arc that jumps from target to target, nearest first.
   * Returns how many it hit.
   */
  chainArc(from: THREE.Vector3, first: Target | null, opts: { damage: number; jumps: number; reach: number }) {
    const hit = new Set<Target>();
    let cur: Target | null = first;
    let at = from.clone();
    while (cur && hit.size <= opts.jumps) {
      hit.add(cur);
      this.bolt(at, cur.center);
      cur.hit(opts.damage, cur.center.clone().sub(at).normalize());
      this.effects.burst(cur.center, { color: 0x9fe8ff, count: 10, speed: 4, gravity: 0 });
      at = cur.center.clone();
      let next: Target | null = null;
      let best = opts.reach;
      for (const t of this.targets()) {
        if (!t.alive || hit.has(t)) continue;
        const d = t.center.distanceTo(at);
        if (d < best) {
          best = d;
          next = t;
        }
      }
      cur = next;
    }
    if (hit.size) sfx.hit();
    return hit.size;
  }

  /** A jagged lightning line that fades out. */
  private bolt(a: THREE.Vector3, b: THREE.Vector3) {
    const pts: THREE.Vector3[] = [];
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      if (i > 0 && i < n) p.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.5));
      pts.push(p);
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xc8f4ff, transparent: true }));
    this.scene.add(line);
    this.bolts.push({ line, life: 0.18 });
  }

  /** Shots grow and warm in color as the gauntlet's attack goes up. */
  fire(origin: THREE.Vector3, dir: THREE.Vector3, opts: { range?: number; damage?: number; homing?: Target | null; size?: number } = {}) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(coreGeo, coreMat);
    const glow = new THREE.Mesh(glowGeo, glowFor(opts.damage ?? 1));
    group.add(core, glow);
    if (opts.size) group.userData.size = opts.size;
    group.userData.trail = (glow.material as THREE.MeshBasicMaterial).color.clone().multiplyScalar(1 / 1.8).getHex();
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
    sfx.arcShot(origin, Math.min(2, 0.8 + (opts.damage ?? 1) * 0.2));
    this.effects.muzzle(origin, dir, group.userData.trail as number);
  }

  update(dt: number) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      (b.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, b.life / 0.18);
      if (b.life <= 0) {
        this.scene.remove(b.line);
        b.line.geometry.dispose();
        this.bolts.splice(i, 1);
      }
    }
    const tmp = new THREE.Vector3();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (s.mortar) {
        this.updateMortar(s, dt, i);
        continue;
      }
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
        const size = (s.group.userData.size as number) ?? 1;
        s.group.scale.setScalar(size * (1 + Math.sin(s.travelled * 3) * 0.15));
        this.effects.trail(s.group.position, (s.group.userData.trail as number) ?? 0x9cff5a, 0.11 * size, 0.14);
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

  private updateMortar(s: Shot, dt: number, i: number) {
    s.vel.y -= MORTAR_GRAVITY * dt;
    s.group.position.addScaledVector(s.vel, dt);
    s.travelled += s.vel.length() * dt;
    if (Math.random() < 0.6) this.effects.burst(s.group.position, { color: 0xff8a40, count: 1, speed: 0.4, size: 0.1, life: 0.35, gravity: -1 });
    const p = s.group.position;
    let boom = s.travelled > s.range || this.world.sphereHits(p, SHOT_RADIUS * 1.5);
    if (!boom) for (const t of this.targets()) if (t.alive && p.distanceToSquared(t.center) < (t.radius + 0.3) ** 2) boom = true;
    if (!boom) return;
    const splash = s.mortar!.splash;
    for (const t of this.targets()) {
      if (!t.alive) continue;
      const d = t.center.distanceTo(p) - t.radius;
      if (d < splash) t.hit(s.damage * (d < splash * 0.4 ? 1 : 0.6), t.center.clone().sub(p).normalize());
    }
    this.effects.explosion(p);
    this.effects.burst(p, { count: 14, color: 0xff6a20, speed: splash * 3, size: 0.2, life: 0.4, gravity: 0 });
    sfx.hit();
    this.scene.remove(s.group);
    this.shots.splice(i, 1);
  }
}
