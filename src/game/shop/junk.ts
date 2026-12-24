import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { shopSfx } from './sounds';
import type { Effects } from '../effects';
import { game } from '../state';
import { JUNK, junkById, type JunkDef } from './catalog';
import { junkMesh } from './junkMesh';

interface Piece {
  def: JunkDef;
  mesh: THREE.Group;
  sparkle: THREE.Mesh;
  vel: THREE.Vector3;
  /** Placed junk remembers being picked up; this is its flag. */
  flag: string | null;
  delay: number;
  life: number;
}

const sparkleGeo = new THREE.OctahedronGeometry(0.05, 0);

/** Drop odds by rarity when a Graven goes down. */
const DROP_WEIGHTS = { common: 10, uncommon: 4, rare: 1 } as const;

/**
 * Junk lying about the world. It glints so you notice it, and it goes
 * straight into your pockets: only the repair shop knows what it's good for.
 */
export class Junk {
  private pieces: Piece[] = [];
  /** Shows "Found: …" on screen; main hooks this up to the HUD. */
  onFound: (def: JunkDef, count: number) => void = () => {};

  constructor(
    private scene: THREE.Scene,
    private world: CollisionWorld,
    private effects: Effects,
  ) {}

  /**
   * Leave a piece of junk at a spot for the player to find. `key` names it,
   * so once it's picked up it stays gone (saved with the game).
   */
  place(pos: THREE.Vector3, id: string, key: string) {
    const flag = `junk.found.${key}`;
    if (game.flag(flag)) return;
    const p = this.spawn(pos, id, flag);
    if (p) p.vel.set(0, 0, 0);
  }

  /** Pop a piece of junk out of something, e.g. a beaten enemy. */
  drop(pos: THREE.Vector3, id: string) {
    this.spawn(pos, id, null);
  }

  /** A random piece by rarity, for enemy drops. Rare finds come from `pool` if given. */
  dropRandom(pos: THREE.Vector3, pool: readonly JunkDef[] = JUNK.filter((j) => j.rarity !== 'rare')) {
    const total = pool.reduce((s, j) => s + DROP_WEIGHTS[j.rarity], 0);
    let r = Math.random() * total;
    for (const j of pool) {
      r -= DROP_WEIGHTS[j.rarity];
      if (r <= 0) return this.drop(pos, j.id);
    }
  }

  private spawn(pos: THREE.Vector3, id: string, flag: string | null) {
    const def = junkById.get(id);
    if (!def) return null;
    const mesh = junkMesh(id, def.color);
    mesh.scale.setScalar(1.6);
    const sparkle = new THREE.Mesh(sparkleGeo, new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, depthWrite: false }));
    sparkle.position.y = 0.55;
    mesh.add(sparkle);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const a = Math.random() * Math.PI * 2;
    const p: Piece = { def, mesh, sparkle, vel: new THREE.Vector3(Math.cos(a) * 2, 6, Math.sin(a) * 2), flag, delay: flag ? 0 : 0.5, life: 30 };
    this.pieces.push(p);
    return p;
  }

  /** Drop everything that isn't placed (on retry, like other drops). */
  clearDrops() {
    this.pieces = this.pieces.filter((p) => {
      if (p.flag) return true;
      this.scene.remove(p.mesh);
      return false;
    });
  }

  update(dt: number, who: { pos: THREE.Vector3 } | null, time: number) {
    const reach = game.has('gear.scrap-magnet') ? 6 : 2.4;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      const m = p.mesh;
      p.delay -= dt;
      if (!p.flag) p.life -= dt;
      const floor = this.world.floorAt(m.position.x, m.position.z, 0.1, m.position.y + 0.5);
      if (p.vel.lengthSq() > 0) {
        p.vel.y -= 22 * dt;
        m.position.addScaledVector(p.vel, dt);
        if (m.position.y < floor) {
          m.position.y = floor;
          p.vel.y = Math.abs(p.vel.y) > 2 ? -p.vel.y * 0.35 : 0;
          p.vel.x *= 0.5;
          p.vel.z *= 0.5;
          if (p.vel.y === 0) p.vel.set(0, 0, 0);
        }
      } else m.position.y = floor + 0.05;
      m.rotation.y += dt * 1.2;
      // Twinkle so it catches your eye from across a room.
      const tw = Math.max(0, Math.sin(time * 3 + i * 1.7));
      p.sparkle.scale.setScalar(0.4 + tw * tw * 1.6);
      p.sparkle.rotation.z = time * 2;
      (p.sparkle.material as THREE.MeshBasicMaterial).opacity = 0.3 + tw * 0.7;
      m.visible = p.life > 4 || Math.floor(p.life * 8) % 2 === 0;

      let collected = false;
      if (who && p.delay <= 0) {
        const chest = who.pos.clone().setY(who.pos.y + 0.6);
        const d = chest.distanceTo(m.position);
        if (d < reach) m.position.lerp(chest, Math.min(1, dt * 6));
        collected = d < 0.9;
      }
      if (collected) {
        game.give(p.def.id);
        if (p.flag) game.setFlag(p.flag);
        shopSfx.junk();
        this.effects.burst(m.position, { color: p.def.color, count: 8, speed: 2.5, gravity: 2 });
        this.onFound(p.def, game.count(p.def.id));
      }
      if (collected || p.life <= 0) {
        this.scene.remove(m);
        (p.sparkle.material as THREE.Material).dispose();
        this.pieces.splice(i, 1);
      }
    }
  }
}
