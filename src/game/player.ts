import * as THREE from 'three';
import type { CollisionWorld } from '../engine/collision';
import type { InputState } from '../engine/input';
import { sfx } from '../engine/audio';
import { screen } from '../engine/render';
import type { AnimState, PlayerRig } from './playerModel';
import type { CharacterDef } from './characters';
import type { Projectiles } from './projectiles';
import type { Effects } from './effects';
import type { Kickable, Target } from './types';
import { game } from './state';
import { gaugesFor, getSpecial, shotStats, type GaugeSet, type ShotStats, type SpecialDef } from './weapons/catalogue';

const GROUND_ACCEL = 45;
const AIR_ACCEL = 14;
const GRAVITY = 30;
const JUMP_CUT = 0.45;
const COYOTE_TIME = 0.1;
const TURN_SPEED = 14;
const RADIUS = 0.32;
const HEIGHT = 1.5;
const KICK_TIME = 0.42;
const KICK_HIT_AT = 0.12;
const LOCK_RANGE = 26;
const INVULN_TIME = 1.4;
const HURT_TIME = 0.35;
/** Most special ammo pips the HUD ever needs (a fully upgraded special). */
export const SPECIAL_MAX = 12;

export interface PlayerContext {
  world: CollisionWorld;
  projectiles: Projectiles;
  effects: Effects;
  targets: Target[];
  kickables: Kickable[];
}

export class Player {
  readonly rig: PlayerRig;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  grounded = true;
  life: number;
  readonly maxLife: number;
  lockTarget: Target | null = null;
  /** Gauntlet gauges and the shot they make, from the equipped parts. */
  gauges: GaugeSet = gaugesFor(game.parts);
  private shot: ShotStats = shotStats(this.gauges);
  /** Rounds left per special weapon id; each refills on its own. */
  private ammo = new Map<string, number>();
  private specialCharge = 0;
  private invuln = 0;
  private hurtTimer = 0;

  private coyote = 0;
  private fireCooldown = 0;
  private aimTimer = 0;
  private kickTimer = 0;
  private kickHitDone = false;
  private runPhase = 0;
  private aimPitch = 0;
  private wasLockHeld = false;
  private justJumped = false;
  private landingSpeed = 0;
  private prevYaw = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly animState: AnimState = {
    speed: 0,
    vel: new THREE.Vector3(),
    yawRate: 0,
    grounded: true,
    justJumped: false,
    landingSpeed: 0,
    kick: -1,
    aiming: false,
    hurt: false,
    dead: false,
    lookDir: null,
  };

  constructor(private ctx: PlayerContext, readonly def: CharacterDef) {
    this.rig = def.build();
    this.life = this.maxLife = def.maxLife;
    game.subscribe((kind) => {
      if (kind === 'parts' || kind === 'items' || kind === 'load') {
        this.gauges = gaugesFor(game.parts);
        this.shot = shotStats(this.gauges);
      }
    });
  }

  /** The equipped special weapon, if any. */
  get special(): SpecialDef | null {
    const id = game.equippedSpecial;
    return id ? (getSpecial(id) ?? null) : null;
  }

  get hasSpecial() {
    return this.special !== null;
  }

  private specialStat(def: SpecialDef, stat: 'damage' | 'ammo' | 'recharge') {
    const lvl = game.specialLevel(def.id, stat === 'damage' ? 'power' : stat);
    return def[stat][Math.min(lvl, def[stat].length - 1)];
  }

  get specialMax() {
    const def = this.special;
    return def ? this.specialStat(def, 'ammo') : 0;
  }

  get specialAmmo() {
    const def = this.special;
    return def ? Math.min(this.ammo.get(def.id) ?? this.specialMax, this.specialMax) : 0;
  }

  set specialAmmo(n: number) {
    const def = this.special;
    if (def) this.ammo.set(def.id, n);
  }

  /** Switch to the next unlocked special weapon. */
  cycleSpecial() {
    const list = game.specials;
    if (list.length < 2) return;
    const i = list.indexOf(game.equippedSpecial ?? '');
    game.equipSpecial(list[(i + 1) % list.length]);
    this.specialCharge = 0;
    sfx.lockOn();
  }

  /** Put the player somewhere new (spawn, respawn). */
  place(pos: THREE.Vector3, yaw: number) {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.lockTarget = null;
    this.animate(0);
  }

  get dead() {
    return this.life <= 0;
  }

  /** Returns true if the hit landed (not blocked by mercy invulnerability). */
  takeDamage(amount: number, from: THREE.Vector3) {
    if (this.invuln > 0 || this.dead) return false;
    this.life = Math.max(0, this.life - amount);
    this.invuln = INVULN_TIME;
    this.hurtTimer = HURT_TIME;
    this.kickTimer = 0;
    const away = this.pos.clone().sub(from).setY(0);
    if (away.lengthSq() < 1e-4) away.copy(this.forward).negate();
    away.normalize();
    this.vel.set(away.x * 7, 5, away.z * 7);
    this.grounded = false;
    sfx.hurt();
    this.ctx.effects.impact(this.head, 0xffffff);
    screen.kick({ flash: 0.25, color: 0xff3030, aberration: 1.2, shake: 0.3 });
    return true;
  }

  revive() {
    this.life = this.maxLife;
    this.invuln = INVULN_TIME;
    this.hurtTimer = 0;
    this.ammo.clear();
  }

  get head() {
    return this.tmp.set(this.pos.x, this.pos.y + 1.35, this.pos.z);
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /**
   * @param camYaw camera yaw; movement is relative to it
   * @param aimPoint world point under the crosshair
   */
  update(dt: number, input: InputState, camYaw: number, camForward: THREE.Vector3, aimPoint: THREE.Vector3) {
    this.updateLock(input, camForward);
    this.invuln -= dt;
    this.hurtTimer -= dt;
    const hurt = this.hurtTimer > 0 || this.dead;
    if (hurt) input = { ...input, moveX: 0, moveY: 0, jump: false, fire: false, firePressed: false, kick: false, special: false };

    // --- Movement ---
    const camF = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw));
    const camR = new THREE.Vector3(-Math.cos(camYaw), 0, Math.sin(camYaw));
    const wish = camF.multiplyScalar(input.moveY).addScaledVector(camR, input.moveX);
    const kicking = this.kickTimer > 0;
    const speed = this.def.runSpeed * (kicking && this.grounded ? 0.15 : 1);
    const accel = hurt ? 4 : this.grounded ? GROUND_ACCEL : AIR_ACCEL;
    const targetVX = wish.x * speed;
    const targetVZ = wish.z * speed;
    this.vel.x = approach(this.vel.x, targetVX, accel * dt);
    this.vel.z = approach(this.vel.z, targetVZ, accel * dt);

    // --- Jumping (coyote time + variable height) ---
    this.coyote = this.grounded ? COYOTE_TIME : this.coyote - dt;
    if (input.jump && this.coyote > 0 && !kicking) {
      this.vel.y = this.def.jumpSpeed;
      this.coyote = 0;
      this.grounded = false;
      this.justJumped = true;
      sfx.jump(this.pos);
    }
    if (!input.jumpHeld && this.vel.y > 0 && !this.grounded) this.vel.y *= Math.pow(JUMP_CUT, dt * 20);
    this.vel.y -= GRAVITY * dt;

    const res = this.ctx.world.moveCylinder(this.pos, this.vel, RADIUS, HEIGHT, dt, this.grounded);
    this.landingSpeed = res.landingSpeed;
    if (res.landingSpeed > 6) {
      const hard = Math.min(1, (res.landingSpeed - 6) / 12);
      sfx.land(this.pos, hard);
      this.ctx.effects.dust(this.pos, 6 + Math.round(hard * 10));
      if (hard > 0.5) this.ctx.effects.shockwave(this.pos, { color: 0xd8cfb0, radius: 1.6, life: 0.3 });
    }
    this.grounded = res.grounded;

    // --- Facing ---
    let faceYaw: number | null = null;
    if (this.lockTarget) {
      faceYaw = Math.atan2(this.lockTarget.center.x - this.pos.x, this.lockTarget.center.z - this.pos.z);
    } else if (this.aimTimer > 0) {
      faceYaw = camYaw;
    } else if (wish.lengthSq() > 0.01) {
      faceYaw = Math.atan2(wish.x, wish.z);
    }
    if (faceYaw !== null && !kicking) this.yaw = turnToward(this.yaw, faceYaw, TURN_SPEED * dt);

    // --- Arc gauntlet ---
    this.fireCooldown -= dt;
    this.aimTimer -= dt;
    if (input.fire) this.aimTimer = 0.5;
    if (input.fire && this.fireCooldown <= 0 && !kicking) this.fireWeapon(aimPoint);
    const aimGoal = this.lockTarget ? this.lockTarget.center : aimPoint;
    const flat = Math.hypot(aimGoal.x - this.pos.x, aimGoal.z - this.pos.z);
    this.aimPitch = Math.atan2(aimGoal.y - (this.pos.y + 1.1), Math.max(flat, 0.5));

    // --- Special weapon ---
    const special = this.special;
    if (special && this.specialAmmo < this.specialMax) {
      this.specialCharge += dt;
      if (this.specialCharge >= this.specialStat(special, 'recharge')) {
        this.specialCharge = 0;
        this.specialAmmo = this.specialAmmo + 1;
      }
    }
    if (input.cycleSpecial) this.cycleSpecial();
    if (input.special && special && this.specialAmmo > 0 && !kicking) this.fireSpecial(special, camForward, aimPoint);

    // --- Kick ---
    if (input.kick && !kicking) {
      this.kickTimer = KICK_TIME;
      this.kickHitDone = false;
      if (this.def.melee === 'swing') sfx.swing();
      else sfx.kick();
    }
    if (this.kickTimer > 0) {
      this.kickTimer -= dt;
      if (!this.kickHitDone && KICK_TIME - this.kickTimer >= KICK_HIT_AT) {
        this.kickHitDone = true;
        this.doKickHit();
      }
    }

    this.animate(dt);
  }

  private fireWeapon(aimPoint: THREE.Vector3) {
    this.rig.root.updateMatrixWorld(true);
    const muzzle = this.rig.muzzle.getWorldPosition(new THREE.Vector3());
    const goal = this.lockTarget ? this.lockTarget.center : aimPoint;
    const dir = goal.clone().sub(muzzle);
    // Never fire backwards out of the arm if the crosshair is behind us.
    if (dir.dot(this.forward) < 0.2) {
      const y = dir.normalize().y;
      dir.copy(this.forward).setY(y);
    }
    const shot = this.shot;
    if (this.ctx.projectiles.count >= shot.maxShots) return;
    this.fireCooldown = shot.interval;
    this.ctx.projectiles.fire(muzzle, dir, {
      homing: this.lockTarget,
      damage: shot.damage,
      range: shot.range,
      size: 1 + this.gauges.attack * 0.09,
    });
  }

  private fireSpecial(def: SpecialDef, camForward: THREE.Vector3, aimPoint: THREE.Vector3) {
    this.specialAmmo = this.specialAmmo - 1;
    this.specialCharge = 0;
    this.aimTimer = 0.5;
    const damage = this.specialStat(def, 'damage');
    const power = game.specialLevel(def.id, 'power');
    if (def.id === 'special.kiln-mortar') this.fireMortar(damage, power, camForward, aimPoint);
    else if (def.id === 'special.tether-coil') this.fireTether(damage, power, camForward);
    else this.fireSeekers(damage, camForward, aimPoint);
  }

  /** Kiln Mortar: lob a shell in an arc that lands on the target or the crosshair. */
  private fireMortar(damage: number, power: number, camForward: THREE.Vector3, aimPoint: THREE.Vector3) {
    const target = this.lockTarget ?? this.pickTarget(camForward, 30);
    const goal = (target ? target.center : aimPoint).clone();
    const origin = this.pos.clone().setY(this.pos.y + 1.3).addScaledVector(this.forward, 0.4);
    const flatV = goal.clone().sub(origin).setY(0);
    const dist = Math.min(30, Math.max(3, flatV.length()));
    const t = 0.55 + dist / 30; // flight time grows with distance
    const vel = flatV.normalize().multiplyScalar(dist / t);
    vel.y = (goal.y - origin.y + 0.5 * 18 * t * t) / t;
    this.ctx.projectiles.fireMortar(origin, vel, damage, 3 + power * 0.5);
    sfx.missile();
  }

  /** Tether Coil: an arc that leaps to more foes with each power level. */
  private fireTether(damage: number, power: number, camForward: THREE.Vector3) {
    const first = this.lockTarget ?? this.pickTarget(camForward, 16);
    this.rig.root.updateMatrixWorld(true);
    const from = this.rig.muzzle.getWorldPosition(new THREE.Vector3());
    if (!first) {
      // Nothing in reach: a harmless crackle so the shot still reads.
      this.ctx.effects.burst(from.addScaledVector(this.forward, 1.2), { color: 0x9fe8ff, count: 12, speed: 3, gravity: 0 });
    } else this.ctx.projectiles.chainArc(from, first, { damage, jumps: 2 + power, reach: 7 + power });
    sfx.laser();
  }

  /** Twin Seekers: two missiles, one from each side, curling in on the target. */
  private fireSeekers(damage: number, camForward: THREE.Vector3, aimPoint: THREE.Vector3) {
    const target = this.lockTarget ?? this.pickTarget(camForward, 34);
    const goal = target ? target.center : aimPoint;
    const f = this.forward;
    const right = new THREE.Vector3(f.z, 0, -f.x);
    for (const s of [-1, 1]) {
      const origin = this.pos.clone().setY(this.pos.y + 1.2).addScaledVector(right, s * 0.35);
      // Launch up and outward first so they arc in.
      const dir = goal.clone().sub(origin).normalize().addScaledVector(right, s * 0.8).setY(0.7);
      this.ctx.projectiles.fireMissile(origin, dir, target, damage);
    }
    sfx.missile();
  }

  /** The live target closest to where the camera is looking. */
  private pickTarget(camForward: THREE.Vector3, range: number) {
    let best: Target | null = null;
    let bestScore = Infinity;
    const look = new THREE.Vector3(camForward.x, 0, camForward.z).normalize();
    for (const t of this.ctx.targets) {
      if (!t.alive) continue;
      const to = t.center.clone().sub(this.pos);
      const dist = to.length();
      if (dist > range) continue;
      const facing = to.setY(0).normalize().dot(look);
      if (facing < 0.3) continue;
      const score = dist * (2 - facing);
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  private updateLock(input: InputState, camForward: THREE.Vector3) {
    if (input.lockOn && !this.wasLockHeld) {
      const best = this.pickTarget(camForward, LOCK_RANGE);
      this.lockTarget = best;
      if (best) sfx.lockOn();
    }
    if (!input.lockOn) this.lockTarget = null;
    if (this.lockTarget && (!this.lockTarget.alive || this.lockTarget.center.distanceTo(this.pos) > LOCK_RANGE * 1.3)) {
      this.lockTarget = null;
    }
    this.wasLockHeld = input.lockOn;
  }

  private doKickHit() {
    const f = this.forward;
    const swing = this.def.melee === 'swing';
    const hitPos = this.pos.clone().addScaledVector(f, swing ? 0.75 : 0.55).setY(this.pos.y + (swing ? 0.7 : 0.35));
    const hitR = swing ? 0.8 : 0.55;
    const dir = f.clone().setY(swing ? 0.35 : 0.55).normalize();
    for (const k of this.ctx.kickables) {
      if (k.center.distanceTo(hitPos) < hitR + k.radius) k.kick(dir, swing ? 13 : 11);
    }
    for (const t of this.ctx.targets) {
      if (t.alive && t.center.distanceTo(hitPos) < hitR + t.radius) {
        t.hit(swing ? 3 : 2, dir);
        this.ctx.effects.burst(t.center, { color: 0xffffff, count: 10 });
      }
    }
  }

  private animate(dt: number) {
    const r = this.rig;
    r.root.position.copy(this.pos);
    r.root.rotation.y = this.yaw;

    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    const run = Math.min(hSpeed / this.def.runSpeed, 1);
    this.runPhase += dt * (4 + hSpeed * 1.6);
    const s = Math.sin(this.runPhase);
    const c = Math.cos(this.runPhase);

    let legL = -s * 0.9 * run;
    let legR = s * 0.9 * run;
    let kneeL = Math.max(0, c) * 1.2 * run;
    let kneeR = Math.max(0, -c) * 1.2 * run;
    let armL = s * 0.7 * run;
    let armR = -s * 0.7 * run;
    let elbowL = -0.3 - 0.4 * run;
    let elbowR = -0.3 - 0.4 * run;
    let bob = Math.abs(c) * 0.06 * run;
    let lean = 0.18 * run;

    if (!this.grounded) {
      legL = -0.5;
      legR = 0.3;
      kneeL = 0.9;
      kneeR = 0.4;
      armL = -0.4;
      armR = 0.6;
      bob = 0;
      lean = 0.05;
    }

    if (this.kickTimer > 0 && this.def.melee === 'swing') {
      // Overhead wrench swing with the right arm.
      const t = 1 - this.kickTimer / KICK_TIME;
      const swing = t < 0.25 ? -t / 0.25 : -1 + Math.min(1, (t - 0.25) / 0.3) * 2.2;
      armR = -Math.PI * 0.5 + swing * 1.6;
      elbowR = -0.2;
      lean = 0.25 * Math.max(0, swing);
      legL = -0.3;
      legR = 0.3;
    } else if (this.kickTimer > 0) {
      const t = 1 - this.kickTimer / KICK_TIME;
      const swing = t < 0.3 ? t / 0.3 : 1 - (t - 0.3) / 0.7;
      legR = 0.5 - swing * 2.1;
      kneeR = 0.9 * (1 - swing);
      legL = 0.15;
      kneeL = 0.2;
      lean = -0.25 * swing;
      armR = 0.6 * swing;
      armL = -0.5 * swing;
    }

    // Gauntlet arm points at the target while aiming.
    const aiming = (this.aimTimer > 0 || this.lockTarget !== null) && this.kickTimer <= 0;
    if (aiming) {
      armL = -Math.PI / 2 - this.aimPitch;
      elbowL = 0;
    }
    // Mercy-invulnerability flicker; a hurt flinch leans back.
    r.root.visible = this.invuln <= 0 || this.dead || Math.floor(this.invuln * 16) % 2 === 0;
    if (this.hurtTimer > 0 || this.dead) {
      lean = -0.4;
      armL = armR = -0.8;
    }
    const k = Math.min(1, dt * 18);
    r.legL.rotation.x = lerp(r.legL.rotation.x, legL, k);
    r.legR.rotation.x = lerp(r.legR.rotation.x, legR, k);
    r.shinL.rotation.x = lerp(r.shinL.rotation.x, kneeL, k);
    r.shinR.rotation.x = lerp(r.shinR.rotation.x, kneeR, k);
    r.armL.rotation.x = lerp(r.armL.rotation.x, armL, aiming ? 1 : k);
    r.armR.rotation.x = lerp(r.armR.rotation.x, armR, k);
    r.forearmL.rotation.x = lerp(r.forearmL.rotation.x, elbowL, aiming ? 1 : k);
    r.forearmR.rotation.x = lerp(r.forearmR.rotation.x, elbowR, k);
    r.armL.rotation.z = 0.12;
    r.armR.rotation.z = -0.12;
    r.body.position.y = (r.body.userData.baseY ?? 0.78) + bob;
    r.torso.rotation.x = lerp(r.torso.rotation.x, lean, k);
    r.head.rotation.x = -r.torso.rotation.x * 0.6;

    if (r.drive) {
      const st = this.animState;
      st.speed = run;
      st.vel.copy(this.vel);
      st.yawRate = dt > 0 ? wrapAngle(this.yaw - this.prevYaw) / dt : 0;
      st.grounded = this.grounded;
      st.justJumped = this.justJumped;
      st.landingSpeed = this.landingSpeed;
      st.kick = this.kickTimer > 0 ? 1 - this.kickTimer / KICK_TIME : -1;
      st.aiming = aiming;
      st.hurt = this.hurtTimer > 0;
      st.dead = this.dead;
      st.lookDir = this.lockTarget ? this.lockTarget.center.clone().sub(this.head) : null;
      r.drive(st, dt);
    }
    this.prevYaw = this.yaw;
    this.justJumped = false;
    this.landingSpeed = 0;
  }
}

function approach(v: number, target: number, step: number) {
  return v < target ? Math.min(v + step, target) : Math.max(v - step, target);
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function wrapAngle(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function turnToward(current: number, target: number, maxStep: number) {
  const d = wrapAngle(target - current);
  return current + Math.sign(d) * Math.min(Math.abs(d), maxStep);
}
