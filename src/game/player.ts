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
import { SkateGear, SKATE_ITEM, SKATE_LIFT } from './skates';
import { skateSfx, updateSkateSound } from '../engine/skateAudio';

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

// --- Jet skates ---
/** Top speed on flat ground with the stick held (m/s); upgrades raise it. */
const SKATE_TOP = 15;
const SKATE_TOP_UPGRADED = 18;
/** Thrust below cruising speed, then the slower pull to top speed. */
const SKATE_KICKOFF_ACCEL = 24;
const SKATE_ACCEL = 8;
const SKATE_COAST_DRAG = 1.6;
const SKATE_BRAKE = 26;
/** Speed bled per radian of carve, so tight turns cost momentum. */
const SKATE_CARVE_LOSS = 1.2;
/** Turn rate (rad/s) at a standstill and at top speed. */
const SKATE_TURN_SLOW = 9;
const SKATE_TURN_FAST = 2.6;
const SKATE_AIR_TURN = 1.4;
/** Strafing around a locked-on target. */
const SKATE_STRAFE = 10;
const SKATE_STRAFE_ACCEL = 16;
/** Speed given on deploy from a standstill. */
const SKATE_LAUNCH = 7;
/** Downhill pull as a fraction of gravity. */
const SKATE_SLOPE = 0.55;
const SKATE_JUMP_BONUS = 1.06;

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

  /** Jet skates: whether they're on, and the skating motion. */
  skating = false;
  /** Direction of travel while skating, separate from where the hero faces. */
  private skateHeading = 0;
  private skateSpeed = 0;
  private skateThrust = 0;
  private skateBraking = false;
  /** 0..1 deploy blend for the pose and the gear. */
  private skateBlend = 0;
  private stridePhase = 0;
  private strideAmp = 0;
  private skateLean = 0;
  readonly skateGear: SkateGear;
  /** What the camera needs to frame skating. */
  readonly skateCam = { skating: false, speed: 0, heading: 0 };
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
    this.skateGear = new SkateGear(this.rig);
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
    this.skateSpeed = 0;
    this.skateHeading = yaw;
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
    this.skateSpeed *= 0.3;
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
    if (input.skate && !this.dead) this.toggleSkates();
    if (this.skating && !this.hasSkates) this.skating = false;
    if (this.skating) {
      this.skate(dt, wish, hurt);
    } else {
      const speed = this.def.runSpeed * (kicking && this.grounded ? 0.15 : 1);
      // Coming off skates at speed slides to a stop instead of halting dead.
      const sliding = Math.hypot(this.vel.x, this.vel.z) > this.def.runSpeed * 1.2;
      const accel = hurt ? 4 : this.grounded ? (sliding ? 16 : GROUND_ACCEL) : AIR_ACCEL;
      const targetVX = wish.x * speed;
      const targetVZ = wish.z * speed;
      this.vel.x = approach(this.vel.x, targetVX, accel * dt);
      this.vel.z = approach(this.vel.z, targetVZ, accel * dt);
      this.skateThrust = 0;
      this.skateBraking = false;
    }

    // --- Jumping (coyote time + variable height) ---
    this.coyote = this.grounded ? COYOTE_TIME : this.coyote - dt;
    if (input.jump && this.coyote > 0 && !kicking) {
      this.vel.y = this.def.jumpSpeed * (this.skating ? SKATE_JUMP_BONUS : 1);
      this.coyote = 0;
      this.grounded = false;
      this.justJumped = true;
      sfx.jump(this.pos);
    }
    if (!input.jumpHeld && this.vel.y > 0 && !this.grounded) this.vel.y *= Math.pow(JUMP_CUT, dt * 20);
    this.vel.y -= GRAVITY * dt;

    const before = Math.hypot(this.vel.x, this.vel.z);
    const res = this.ctx.world.moveCylinder(this.pos, this.vel, RADIUS, HEIGHT, dt, this.grounded);
    this.landingSpeed = res.landingSpeed;
    if (this.skating) {
      // Walls take the speed the collision removed; a hard hit thumps.
      const after = Math.hypot(this.vel.x, this.vel.z);
      if (res.hitWall) {
        if (before - after > 6) {
          skateSfx.bonk(before - after);
          this.ctx.effects.dust(this.pos, 8);
        }
        this.skateSpeed = Math.min(this.skateSpeed, after);
        if (after > 0.5) this.skateHeading = Math.atan2(this.vel.x, this.vel.z);
      }
      if (res.landingSpeed > 3) {
        skateSfx.land(res.landingSpeed);
        this.ctx.effects.dust(this.pos, 6);
      }
    } else if (res.landingSpeed > 6) {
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
    } else if (this.skating) {
      // Face the way you're rolling; a slow skate still turns to the stick.
      faceYaw = this.skateSpeed > 1 || wish.lengthSq() < 0.01 ? this.skateHeading : Math.atan2(wish.x, wish.z);
      if (this.skateSpeed <= 1 && wish.lengthSq() >= 0.01) this.skateHeading = faceYaw;
    } else if (this.aimTimer > 0) {
      faceYaw = camYaw;
    } else if (wish.lengthSq() > 0.01) {
      faceYaw = Math.atan2(wish.x, wish.z);
    }
    if (faceYaw !== null && !kicking) this.yaw = turnToward(this.yaw, faceYaw, TURN_SPEED * dt);
    this.skateCam.skating = this.skating;
    this.skateCam.speed = this.skating ? Math.hypot(this.vel.x, this.vel.z) : 0;
    this.skateCam.heading = this.skateHeading;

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

  /** The skates are owned once refined at the shop (or forced on for testing). */
  get hasSkates() {
    return game.has(SKATE_ITEM);
  }

  private toggleSkates() {
    if (!this.hasSkates) return;
    this.skating = !this.skating;
    if (this.skating) {
      const hv = Math.hypot(this.vel.x, this.vel.z);
      this.skateHeading = hv > 1 ? Math.atan2(this.vel.x, this.vel.z) : this.yaw;
      this.skateSpeed = Math.max(hv, this.grounded ? SKATE_LAUNCH : hv);
      this.skateThrust = 1;
      skateSfx.deploy();
      this.ctx.effects.burst(this.pos.clone().setY(this.pos.y + 0.1), { color: 0x7ff6ff, count: 12, speed: 3, size: 0.06, gravity: 1 });
    } else {
      skateSfx.stow();
    }
  }

  /** Top speed, raised by the speed upgrade. */
  get skateTop() {
    return game.has('skates.speed') ? SKATE_TOP_UPGRADED : SKATE_TOP;
  }

  /**
   * Skating: momentum along a heading that turns toward the stick. Slow
   * turns are tight, fast ones carve wide and bleed speed; pulling the stick
   * against the heading brakes; slopes pull you downhill. With lock-on held
   * you strafe freely around the target instead.
   */
  private skate(dt: number, wish: THREE.Vector3, hurt: boolean) {
    const top = this.skateTop;
    const wishLen = Math.min(1, wish.length());
    this.skateBraking = false;
    let thrust = 0;
    if (hurt) {
      // Knockback: let the hit's push play out, then pick up where it left us.
      this.skateSpeed = Math.hypot(this.vel.x, this.vel.z);
      if (this.skateSpeed > 0.5) this.skateHeading = Math.atan2(this.vel.x, this.vel.z);
    } else if (!this.grounded) {
      // Airborne: keep momentum, a little steering.
      if (wishLen > 0.1) {
        const wishYaw = Math.atan2(wish.x, wish.z);
        const d = wrapAngle(wishYaw - this.skateHeading);
        if (Math.abs(d) < 2.2) this.skateHeading = turnToward(this.skateHeading, wishYaw, SKATE_AIR_TURN * dt);
      }
      this.vel.x = Math.sin(this.skateHeading) * this.skateSpeed;
      this.vel.z = Math.cos(this.skateHeading) * this.skateSpeed;
    } else if (this.lockTarget) {
      this.vel.x = approach(this.vel.x, wish.x * SKATE_STRAFE, SKATE_STRAFE_ACCEL * dt);
      this.vel.z = approach(this.vel.z, wish.z * SKATE_STRAFE, SKATE_STRAFE_ACCEL * dt);
      this.skateSpeed = Math.hypot(this.vel.x, this.vel.z);
      if (this.skateSpeed > 0.3) this.skateHeading = Math.atan2(this.vel.x, this.vel.z);
      thrust = wishLen;
    } else {
      let speed = this.skateSpeed;
      if (wishLen > 0.1) {
        const wishYaw = Math.atan2(wish.x, wish.z);
        const d = wrapAngle(wishYaw - this.skateHeading);
        if (Math.abs(d) > 2.3 && speed > 2.5) {
          // Stick pulled back against the roll: dig in and brake.
          speed = Math.max(0, speed - SKATE_BRAKE * wishLen * dt);
          this.skateBraking = true;
        } else {
          const t = Math.min(1, speed / top);
          const rate = THREE.MathUtils.lerp(SKATE_TURN_SLOW, SKATE_TURN_FAST, t);
          const before = this.skateHeading;
          this.skateHeading = turnToward(this.skateHeading, wishYaw, rate * dt);
          speed -= Math.abs(wrapAngle(this.skateHeading - before)) * SKATE_CARVE_LOSS * speed * 0.15;
          const goal = top * wishLen;
          const accel = speed < top * 0.45 ? SKATE_KICKOFF_ACCEL : SKATE_ACCEL;
          if (speed < goal) {
            speed = Math.min(goal, speed + accel * dt);
            thrust = 0.35 + 0.65 * wishLen;
          } else speed = Math.max(goal, speed - SKATE_COAST_DRAG * dt);
        }
      } else {
        speed = Math.max(0, speed - SKATE_COAST_DRAG * dt * (speed < 2 ? 3 : 1));
      }
      // Hills: sample the ground ahead and behind.
      const hx = Math.sin(this.skateHeading);
      const hz = Math.cos(this.skateHeading);
      const g = this.ctx.world.groundHeight;
      const e = 0.6;
      const slope = (g(this.pos.x + hx * e, this.pos.z + hz * e) - g(this.pos.x - hx * e, this.pos.z - hz * e)) / (2 * e);
      if (Math.abs(this.pos.y - g(this.pos.x, this.pos.z)) < 0.05) speed -= THREE.MathUtils.clamp(slope, -0.6, 0.6) * GRAVITY * SKATE_SLOPE * dt;
      speed = THREE.MathUtils.clamp(speed, 0, top * 1.35);
      this.skateSpeed = speed;
      this.vel.x = hx * speed;
      this.vel.z = hz * speed;
    }
    this.skateThrust = damp(this.skateThrust, thrust, thrust > this.skateThrust ? 14 : 5, dt);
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

    // Jet-skate stance: crouched, leaning into speed, with long side-pushing
    // strides while the jets push and a tuck when coasting fast.
    this.skateBlend = approach(this.skateBlend, this.skating ? 1 : 0, dt / 0.16);
    if (this.skateBlend > 0 && this.grounded) {
      const sk = this.skateBlend;
      const t = Math.min(1, hSpeed / this.skateTop);
      const pushing = this.skating && this.skateThrust > 0.25 && !this.lockTarget && t < 0.97;
      this.strideAmp = damp(this.strideAmp, pushing ? 1 - t * 0.5 : 0, 6, dt);
      this.stridePhase += dt * (5 + t * 3);
      const ps = Math.sin(this.stridePhase);
      const pushL = Math.max(0, ps) * this.strideAmp;
      const pushR = Math.max(0, -ps) * this.strideAmp;
      const tuck = t * (1 - this.strideAmp);
      const crouchThigh = -0.75 - 0.3 * tuck;
      const crouchKnee = 1.3 + 0.4 * tuck;
      const mix = (a: number, b: number) => lerp(a, b, sk);
      legL = mix(legL, crouchThigh + pushL * 1.0);
      legR = mix(legR, crouchThigh + pushR * 1.0);
      kneeL = mix(kneeL, crouchKnee - pushL * 0.8);
      kneeR = mix(kneeR, crouchKnee - pushR * 0.8);
      // Lean forward with speed and into carves.
      this.skateLean = damp(this.skateLean, this.skateBraking ? -0.1 : 0.5 + 0.25 * t, 6, dt);
      lean = mix(lean, this.skateLean);
      // Arms swing across the body with the stride, or tuck back at speed.
      armL = mix(armL, -ps * 0.6 * this.strideAmp + 0.5 * tuck);
      armR = mix(armR, ps * 0.6 * this.strideAmp + 0.5 * tuck);
      elbowL = mix(elbowL, -0.6);
      elbowR = mix(elbowR, -0.6);
      bob = mix(bob, -0.06 - 0.03 * Math.abs(ps) * this.strideAmp);
      r.legL.rotation.z = lerp(r.legL.rotation.z, (0.08 + pushL * 0.45) * sk, Math.min(1, dt * 18));
      r.legR.rotation.z = lerp(r.legR.rotation.z, -(0.08 + pushR * 0.45) * sk, Math.min(1, dt * 18));
    } else {
      r.legL.rotation.z = lerp(r.legL.rotation.z, 0, Math.min(1, dt * 18));
      r.legR.rotation.z = lerp(r.legR.rotation.z, 0, Math.min(1, dt * 18));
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
      st.skate = this.grounded ? this.skateBlend : this.skateBlend * 0.4;
      st.skateLift = SKATE_LIFT;
      r.drive(st, dt);
    }
    this.skateGear.update(
      dt,
      { deployed: this.skateBlend, speed: hSpeed, thrust: this.skateThrust, grounded: this.grounded, braking: this.skateBraking },
      dt > 0 ? this.ctx.effects : null,
    );
    if (dt > 0) {
      updateSkateSound({
        rolling: this.skating && this.grounded ? 1 : 0,
        speed: this.skating ? hSpeed : 0,
        thrust: this.skating ? this.skateThrust : 0,
        braking: this.skateBraking,
      });
    }
    this.prevYaw = this.yaw;
    this.justJumped = false;
    this.landingSpeed = 0;
  }
}

function approach(v: number, target: number, step: number) {
  return v < target ? Math.min(v + step, target) : Math.max(v - step, target);
}

/** Frame-rate independent exponential ease toward a target. */
function damp(v: number, target: number, rate: number, dt: number) {
  return target + (v - target) * Math.exp(-rate * dt);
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
