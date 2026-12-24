import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { sfx } from '../../engine/audio';
import { model } from '../../engine/models';
import type { Song } from '../../engine/music';
import { game } from '../state';
import { spareValue } from '../weapons/catalogue';
import { type Enemy, type EnemyContext, Flyer, Hopper, Turret } from '../enemies';
import type { Victim } from '../combat';
import type { Target } from '../types';
import { ORIGIN as OLD_VAULT } from '../level/ruinInterior';
import { ruinTheme } from '../songs';
import { yawOf } from './build';
import { lootName, junkFrom, CHEST_LOOT, HEAP_LOOT, type Loot } from './loot';
import { DISTRICT_NAME, type District } from './maps';
import { buildRunnels, type NetworkSpot } from './runnels';
import { runnelsTheme } from './songs';
import { Sumper } from './sumper';
import { buildUndervault } from './undervault';
import { OPEN_FROM_START, SURFACE } from './links';

export type Environment = 'field' | 'ruin' | 'runnels';

export interface UndergroundHooks {
  /** Fade out, run `act`, fade back in. */
  travel(act: () => void): void;
  /** Put the hero (and camera) at a spot, facing yaw. */
  place(pos: THREE.Vector3, yaw: number): void;
  setEnvironment(env: Environment): void;
  showArea(name: string): void;
  say(title: string, lines: string[]): void;
}

export interface Interaction {
  label: string;
  act: () => void;
  /** How far away it is, so the game can pick the nearest of several. */
  dist?: number;
}

interface Hero extends Victim {
  life: number;
  readonly maxLife: number;
}

const DISTRICTS: District[] = ['N', 'S', 'W', 'E'];
const RANGE = 2.2;

/**
 * Everything below the city: the Runnels (storm drains that join the four
 * districts, with a valve-barred shortcut cross through the cistern) and the
 * Undervault (old catacombs with a stairway up into each district, a crawlway
 * into the vault under the hill and a ladder up to the Runnels).
 *
 * Ways up unbolt from below the first time you climb them, so every trip down
 * opens a shortcut for next time.
 */
export function buildUnderground(scene: THREE.Scene, world: CollisionWorld, ctx: EnemyContext, targets: Target[], hooks: UndergroundHooks) {
  const runnels = buildRunnels(scene, world);
  const vault = buildUndervault(scene, world);

  // --- Gravens and Sumpers ---------------------------------------------------
  const runnelsFoes: Enemy[] = [...runnels.spawns.sumpers.map((p) => new Sumper(ctx, p)), ...runnels.spawns.flyers.map((p) => new Flyer(ctx, p))];
  const vaultFoes: Enemy[] = [
    ...vault.spawns.hoppers.map((p) => new Hopper(ctx, p)),
    ...vault.spawns.turrets.map((p) => new Turret(ctx, p)),
    ...vault.spawns.flyers.map((p) => new Flyer(ctx, p)),
  ];
  targets.push(...runnelsFoes, ...vaultFoes);

  // The crossing's guardians wake when you first walk in, and the reliquary stays sealed until they fall.
  let ambush: Enemy[] | null = null;

  // --- Loot toasts ---------------------------------------------------------
  const toast = document.createElement('div');
  toast.id = 'loot-toast';
  Object.assign(toast.style, {
    position: 'fixed',
    left: '50%',
    bottom: '22%',
    transform: 'translateX(-50%)',
    padding: '8px 18px',
    borderRadius: '6px',
    background: 'rgba(20, 16, 12, 0.82)',
    border: '1px solid rgba(255, 196, 120, 0.6)',
    color: '#ffe6bf',
    font: '600 15px/1.3 system-ui, sans-serif',
    letterSpacing: '0.04em',
    pointerEvents: 'none',
    opacity: '0',
    transition: 'opacity 0.25s',
    zIndex: '20',
    whiteSpace: 'pre',
    textAlign: 'center',
  });
  document.body.appendChild(toast);
  let toastTimer = 0;
  const queue: string[] = [];
  function note(text: string) {
    queue.push(text);
  }

  function grant(loot: Loot): string[] {
    const got: string[] = [];
    if (loot.chits) {
      game.addChits(loot.chits);
      got.push(`${loot.chits} Chits`);
    }
    for (const id of loot.items ?? []) {
      // A second copy of a gauntlet part is no use: it comes as Chits instead.
      if (id.startsWith('part.') && game.has(id)) {
        const chits = spareValue(id);
        game.addChits(chits);
        got.push(`${chits} Chits (you already have ${lootName(id)})`);
        continue;
      }
      game.give(id);
      got.push(lootName(id));
    }
    return got;
  }

  // --- Surface entrances ----------------------------------------------------
  const ground = (x: number, z: number) => world.floorAt(x, z, 0.3, world.groundHeight(x, z) + 1.5);
  const isOpen = (kind: 'sewer' | 'vault', d: District) => OPEN_FROM_START[kind].includes(d) || game.flag(`door.${kind}.${d}`) === true;
  const lids: Record<District, THREE.Object3D> = {} as never;
  const seals: Record<District, { mesh: THREE.Object3D; box: ReturnType<CollisionWorld['addBox']> | null; at: THREE.Vector3; size: THREE.Vector3 }> = {} as never;
  const surfaceSpots: { pos: THREE.Vector3; kind: 'sewer' | 'vault'; d: District }[] = [];
  for (const d of DISTRICTS) {
    const s = SURFACE.sewer[d];
    const y = ground(s.x, s.z);
    const frame = model('hatch_frame');
    frame.position.set(s.x, y + 0.01, s.z);
    const lid = model('hatch_lid');
    lid.position.set(-0.64, 0.02, 0);
    frame.add(lid);
    scene.add(frame);
    lids[d] = lid;
    surfaceSpots.push({ pos: new THREE.Vector3(s.x, y, s.z), kind: 'sewer', d });

    const v = SURFACE.vault[d];
    const vy = ground(v.x, v.z);
    const kiosk = new THREE.Group();
    kiosk.position.set(v.x, vy, v.z);
    kiosk.rotation.y = v.yaw;
    for (const side of [-1, 1]) {
      const col = model('ruin_col0');
      col.position.set(side * 2.0, 0, -0.2);
      col.scale.set(0.8, 1.15, 0.8);
      col.rotation.y = side * 0.4;
      kiosk.add(col);
      const jamb = model('vault_jamb');
      jamb.position.set(side * 1.45, 0, 0);
      jamb.scale.set(1, 3.6, 1.2);
      kiosk.add(jamb);
    }
    const lintel = model('vault_lintel');
    lintel.position.set(0, 3.6, 0);
    lintel.scale.set(4.6, 1.2, 1.4);
    const key = model('vault_key');
    key.position.set(0, 3.7, 0.12);
    key.scale.setScalar(1.3);
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.6), new THREE.MeshBasicMaterial({ color: 0x05060a }));
    dark.position.set(0, 1.8, -0.05);
    const slab = model('vault_gate');
    slab.scale.set(0.38, 0.6, 0.5);
    slab.position.set(0, 1.8, 0.15);
    kiosk.add(lintel, key, dark, slab);
    scene.add(kiosk);
    const fwd = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    for (const k of [-1, 1]) {
      const p = kiosk.position.clone().addScaledVector(side, k * 1.8);
      world.addBox(p.setY(vy + 2.2), new THREE.Vector3(1.4, 4.4, 1.4));
    }
    // The stairway behind the door is only painted on; you go down by the prompt.
    world.addBox(kiosk.position.clone().addScaledVector(fwd, -0.9).setY(vy + 2), Math.abs(fwd.x) > 0.5 ? new THREE.Vector3(1.2, 4, 3.4) : new THREE.Vector3(3.4, 4, 1.2));
    const at = kiosk.position.clone().setY(vy + 1.8);
    const size = Math.abs(fwd.x) > 0.5 ? new THREE.Vector3(0.6, 3.6, 3.2) : new THREE.Vector3(3.2, 3.6, 0.6);
    seals[d] = { mesh: slab, box: world.addBox(at, size), at, size };
    surfaceSpots.push({ pos: kiosk.position.clone().addScaledVector(fwd, 1.2), kind: 'vault', d });
  }

  // A crack in the old vault's west hall leads back into the Undervault.
  const crack = new THREE.Vector3(OLD_VAULT.x - 12.4, OLD_VAULT.y, OLD_VAULT.z + 28);
  {
    const gap = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.5), new THREE.MeshBasicMaterial({ color: 0x030306 }));
    gap.position.copy(crack).add(new THREE.Vector3(-0.55, 0.75, 0));
    gap.rotation.y = Math.PI / 2;
    scene.add(gap);
    for (let i = 0; i < 4; i++) {
      const r = model(`vault_rubble${i % 2}`);
      r.position.copy(crack).add(new THREE.Vector3(0.4 + (i % 2) * 0.5, 0, (i < 2 ? -1 : 1) * (1.1 + i * 0.2)));
      r.scale.setScalar(0.6);
      r.rotation.y = i * 1.7;
      scene.add(r);
    }
  }

  // --- Travel -------------------------------------------------------------
  let lastAnchor: { pos: THREE.Vector3; yaw: number } | null = null;
  function goTo(pos: THREE.Vector3, yaw: number, env: Environment, area?: string, after?: () => void) {
    hooks.travel(() => {
      hooks.place(pos, yaw);
      hooks.setEnvironment(env);
      if (env !== 'field') lastAnchor = { pos: pos.clone(), yaw };
      if (area) hooks.showArea(area);
      after?.();
    });
  }
  const surfaceExit = (kind: 'sewer' | 'vault', d: District) => {
    const s = SURFACE[kind][d];
    let yaw = s.yaw;
    if (kind === 'sewer') {
      // A manhole has no front: come up facing the most open way, not a wall.
      const eye = new THREE.Vector3(s.x, ground(s.x, s.z) + 1.2, s.z);
      let room = -1;
      for (let i = 0; i < 8; i++) {
        const a = s.yaw + (i * Math.PI) / 4;
        const r = world.raycast(eye, new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 30);
        if (r > room + 0.5) {
          room = r;
          yaw = a;
        }
      }
    }
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const p = new THREE.Vector3(s.x, 0, s.z).addScaledVector(fwd, kind === 'sewer' ? 1.6 : 2.6);
    p.y = ground(p.x, p.z);
    return { pos: p, yaw };
  };
  function climbOut(kind: 'sewer' | 'vault', d: District) {
    const first = !isOpen(kind, d);
    if (first) game.setFlag(`door.${kind}.${d}`);
    const out = surfaceExit(kind, d);
    goTo(out.pos, out.yaw, 'field', DISTRICT_NAME[d], () => {
      if (first) {
        sfx.rumble();
        note(kind === 'sewer' ? 'You knock the bolts loose.\nShortcut open from the street.' : 'The stone slab grinds aside.\nShortcut open from the street.');
      }
    });
  }

  // --- Interactions --------------------------------------------------------
  function spotAction(s: NetworkSpot): Interaction | null {
    switch (s.kind) {
      case 'chest': {
        if (game.flag(`chest.${s.id}`)) return null;
        return {
          label: 'Open the chest',
          act: () => {
            game.setFlag(`chest.${s.id}`);
            sfx.chest();
            ctx.effects.burst(s.pos.clone().setY(s.pos.y + 0.8), { color: 0xffe14a, count: 20, speed: 4, gravity: 0 });
            const got = grant(CHEST_LOOT[s.id] ?? { chits: 200 });
            hooks.say('Found!', got.map((g) => `Got ${g}.`));
          },
        };
      }
      case 'junk':
        if (game.flag(`searched.${s.id}`)) return null;
        return {
          label: 'Rummage through the junk',
          act: () => {
            game.setFlag(`searched.${s.id}`);
            sfx.kick();
            ctx.effects.dust(s.pos, 10);
            const got = grant(HEAP_LOOT[s.id] ?? { items: [junkFrom('common'), junkFrom('common')] });
            note(`Found ${got.join(', ')}`);
          },
        };
      case 'valve':
        if (game.flag('runnels.grates')) return null;
        return {
          label: 'Turn the valve',
          act: () => {
            game.setFlag('runnels.grates');
            valveSpin = 1.6;
            sfx.rumble();
            runnels.setGrates(true);
            hooks.showArea('THE GRATES ARE UP');
            note('Somewhere, iron bars grind upward.\nThe cistern shortcuts are open.');
          },
        };
      case 'ladder':
        if (s.id === 'runnels') return { label: 'Climb up to the Runnels', act: () => goTo(runnels.hole.pos, runnels.hole.yaw, 'runnels', 'THE RUNNELS') };
        return { label: `Climb up to ${titleCase(DISTRICT_NAME[s.id as District])}`, act: () => climbOut('sewer', s.id as District) };
      case 'hole':
        return { label: 'Climb down through the hole', act: () => goTo(vault.ladder.pos, vault.ladder.yaw, 'ruin', 'THE UNDERVAULT') };
      case 'crawl':
        return {
          label: 'Squeeze through the gap',
          act: () => goTo(crack.clone().add(new THREE.Vector3(1.6, 0, 0)), Math.PI / 2, 'ruin', 'ANCIENT RUIN'),
        };
    }
  }

  function interaction(p: THREE.Vector3): Interaction | null {
    let best: { d: number; i: Interaction } | null = null;
    const consider = (pos: THREE.Vector3, i: Interaction | null, range = RANGE) => {
      if (!i) return;
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < range && Math.abs(pos.y - p.y) < 2 && (!best || d < best.d)) best = { d, i };
    };
    if (p.z < -1000) {
      for (const s of runnels.spots) consider(s.pos, spotAction(s));
      for (const s of vault.spots) consider(s.pos, spotAction(s));
      if (reliquaryReady() && !game.flag('chest.undervault.reliquary')) consider(vault.reliquary.pos, { label: 'Open the reliquary', act: openReliquary }, 2.6);
    } else if (p.x > 500) {
      consider(crack, { label: 'Squeeze through the crack', act: () => goTo(vault.crawl.pos, vault.crawl.yaw, 'ruin', 'THE UNDERVAULT') });
    } else {
      for (const s of surfaceSpots) {
        const open = isOpen(s.kind, s.d);
        const label = s.kind === 'sewer' ? (open ? 'Climb down into the Runnels' : 'Inspect the manhole') : open ? 'Go down the stairs' : 'Inspect the stone door';
        consider(s.pos, {
          label,
          act: () => {
            if (!open) {
              hooks.say(s.kind === 'sewer' ? 'Manhole' : 'Stone door', [
                s.kind === 'sewer' ? 'The cover is bolted shut from underneath.' : 'A slab seals the stairway. It looks like it slides from the other side.',
                'There must be another way down into the tunnels.',
              ]);
              return;
            }
            sfx.land();
            if (s.kind === 'sewer') {
              const l = runnels.links[s.d];
              goTo(l.pos, l.yaw, 'runnels', 'THE RUNNELS');
            } else {
              const l = vault.links[s.d];
              goTo(l.pos, l.yaw, 'ruin', 'THE UNDERVAULT');
            }
          },
        }, 2.8);
      }
    }
    if (!best) return null;
    const { i, d } = best as { i: Interaction; d: number };
    return { ...i, dist: d };
  }

  function reliquaryReady() {
    return ambush !== null && ambush.every((e) => !e.alive);
  }
  function openReliquary() {
    game.setFlag('chest.undervault.reliquary');
    sfx.chest();
    ctx.effects.burst(vault.reliquary.pos.clone().setY(vault.reliquary.pos.y + 1), { color: 0x9fefff, count: 30, speed: 5, gravity: 0 });
    const got = grant(CHEST_LOOT['undervault.reliquary']);
    hooks.say('The reliquary opens', got.map((g) => `Got ${g}.`));
  }

  let valveSpin = 0;
  let wasInWater = false;
  let splashTimer = 0;

  const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());

  return {
    runnels,
    vault,
    /** Is this point anywhere underground (not counting the old vault)? */
    contains: (p: THREE.Vector3) => p.z < -1000,
    interaction,
    /** Fixed-step update for the creatures down here. */
    step(dt: number, hero: Hero | null) {
      if (!hero) return;
      const foes = runnels.grid.contains(hero.pos) ? runnelsFoes : vault.grid.contains(hero.pos) ? vaultFoes : null;
      if (foes) for (const e of foes) e.update(dt, hero);
      if (ambush && vault.grid.contains(hero.pos)) for (const e of ambush) e.update(dt, hero);
    },
    /** Once a frame: triggers, area names and loot from kills. */
    frame(elapsed: number, time: number, hero: Hero | null) {
      runnels.update(elapsed, time);
      vault.update(elapsed, time);
      if (valveSpin > 0) {
        valveSpin -= elapsed;
        runnels.spinValve(elapsed);
      }
      // Keep world pieces in step with the save (it loads after the world is built).
      runnels.setGrates(game.flag('runnels.grates') === true);
      for (const d of DISTRICTS) {
        const goal = isOpen('sewer', d) ? -1.9 : 0;
        lids[d].rotation.z += (goal - lids[d].rotation.z) * Math.min(1, elapsed * 4);
        const seal = seals[d];
        const open = isOpen('vault', d);
        seal.mesh.position.y += ((open ? -3.6 : 1.8) - seal.mesh.position.y) * Math.min(1, elapsed * 3);
        seal.mesh.visible = seal.mesh.position.y > -3.4;
        if (open && seal.box) {
          world.removeBox(seal.box);
          seal.box = null;
        }
      }
      const done = game.flag('chest.undervault.reliquary') === true;
      vault.reliquary.lid.rotation.x += ((done ? -1.9 : 0) - vault.reliquary.lid.rotation.x) * Math.min(1, elapsed * 6);
      vault.reliquary.seal.visible = !done && !reliquaryReady();
      for (const s of [...runnels.spots, ...vault.spots]) {
        if (s.lid) s.lid.rotation.x += ((game.flag(`chest.${s.id}`) ? -1.9 : 0) - s.lid.rotation.x) * Math.min(1, elapsed * 6);
      }

      if (hero) {
        const p = hero.pos;
        // Climbing out of a district stairway.
        const top = vault.stairTop(p);
        if (top) climbOut('vault', top);
        // The crossing ambush.
        if (!ambush && !done && vault.inCrossing(p)) {
          ambush = vault.spawns.crossing.map((q, i) => (i < 4 ? new Hopper(ctx, q) : new Flyer(ctx, q)));
          targets.push(...ambush);
          sfx.rumble();
          hooks.showArea('GUARDIANS OF THE CROSSING');
        }
        // Splashes in the channels.
        const wet = runnels.inWater(p);
        splashTimer -= elapsed;
        if (wet && (!wasInWater || splashTimer <= 0)) {
          splashTimer = 0.35;
          ctx.effects.burst(p.clone().setY(p.y + 0.35), { color: 0x9fe0c8, count: wasInWater ? 3 : 14, speed: wasInWater ? 1.5 : 4, size: 0.1, life: 0.5, gravity: -9 });
          if (!wasInWater) sfx.land();
        }
        wasInWater = wet;
      }

      // Toasts, one at a time.
      if (toastTimer > 0) {
        toastTimer -= elapsed;
        if (toastTimer <= 0) toast.style.opacity = '0';
      } else if (queue.length) {
        toast.textContent = queue.shift()!;
        toast.style.opacity = '1';
        toastTimer = 2.6;
      }
    },
    /** Area name for the HUD, or null above ground. */
    area(p: THREE.Vector3) {
      if (runnels.grid.contains(p)) return runnels.inCistern(p) ? 'THE CISTERN' : 'THE RUNNELS';
      if (vault.grid.contains(p)) return vault.inCrossing(p) ? 'THE CROSSING' : 'THE UNDERVAULT';
      return null;
    },
    music(p: THREE.Vector3): Song | null {
      if (runnels.grid.contains(p)) return runnelsTheme;
      if (vault.grid.contains(p)) return ruinTheme;
      return null;
    },
    /** Where to come back after falling underground, or null. */
    respawn(p: THREE.Vector3) {
      if (p.z > -1000 || !lastAnchor) return null;
      if (ambush && !ambush.every((e) => !e.alive)) {
        for (const e of ambush) if (e.alive) e.despawn();
        ambush = null;
      }
      return lastAnchor;
    },
    /** Teleport straight to a link, for testing: under.debug('runnels', 'S'). */
    debug(where: 'runnels' | 'vault', d: District | 'X' = 'S') {
      if (where === 'runnels') {
        const l = d === 'X' ? runnels.hole : runnels.links[d];
        goTo(l.pos, l.yaw, 'runnels', 'THE RUNNELS');
      } else {
        const l = d === 'X' ? vault.ladder : vault.links[d];
        goTo(l.pos, l.yaw, 'ruin', 'THE UNDERVAULT');
      }
    },
    yawOf,
  };
}

export type Underground = ReturnType<typeof buildUnderground>;
