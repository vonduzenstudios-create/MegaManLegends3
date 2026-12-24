import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { Folk } from '../folkModel';
import { Npc } from '../npc';
import { game } from '../state';
import type { Effects } from '../effects';
import { buildShopInterior, SHOP_NAME, type ShopInterior } from './interior';
import { Junk } from './junk';
import { shopSfx } from './sounds';
import { knownRecipes, recipeReady, ShopScreen, type Tab } from './ui';
import type { Reward } from './catalog';
import { Sprocket } from './sprocket';

export { SHOP_NAME } from './interior';
export { Junk } from './junk';

/** Max life that Kettle Plating adds. */
export const PLATING_LIFE = 20;
const CANTEEN_FLAG = 'canteen.full';

/** What the shop needs from the player, without depending on the Player class. */
export interface ShopPlayer {
  readonly pos: THREE.Vector3;
  life: number;
  maxLife: number;
  specialAmmo: number;
}

export interface ShopContext {
  scene: THREE.Scene;
  world: CollisionWorld;
  effects: Effects;
  /** Fade out, run `act`, fade in. */
  travel(act: () => void): void;
  /** Put the player at a spot, facing yaw, and snap the camera behind. */
  placePlayer(pos: THREE.Vector3, yaw: number): void;
  player(): ShopPlayer | null;
  openDialog(name: string, lines: string[], then?: () => void): void;
  /** Show a big area title. */
  showArea(name: string): void;
}

const GREETINGS = [
  'Welcome to the Rattletrap! Mind the floor. And the ceiling.',
  'Back again? Got anything that rattles?',
  'Don\u2019t touch the big robot. He bites. Well, he used to.',
  'If it\u2019s broke, I fix it. If it\u2019s junk, I fix it better.',
];

/**
 * Dobbin Wick's repair shop. Owns the room, the keeper, the menus, the
 * junk lying around the world and what bought and refined things do to
 * the player. Whoever owns the street places a door that calls `enter`.
 */
export class RepairShop {
  readonly interior: ShopInterior;
  readonly keeper: Npc;
  readonly junk: Junk;
  readonly screen: ShopScreen;
  private sprocket: Sprocket;
  private exitTo: { pos: THREE.Vector3; yaw: number } | null = null;
  private visits = 0;
  private toastEl: HTMLElement;
  private canteenEl: HTMLElement | null = null;

  constructor(private ctx: ShopContext) {
    this.interior = buildShopInterior(ctx.scene, ctx.world);
    this.keeper = new Npc('Dobbin', new Folk('dealer', 1.04), [], this.interior.keeperSpot, ctx.world, 0, this.interior.keeperYaw);
    ctx.scene.add(this.keeper.body.root);
    this.sprocket = new Sprocket(ctx.scene, ctx.world, this.interior);
    this.junk = new Junk(ctx.scene, ctx.world, ctx.effects);
    this.screen = new ShopScreen({
      granted: (r) => this.applyReward(r),
      refined: () => this.interior.hammer(),
      closed: () => {},
    });

    this.toastEl = document.createElement('div');
    this.toastEl.id = 'junk-toast';
    document.body.appendChild(this.toastEl);
    this.junk.onFound = (def, count) => {
      const t = document.createElement('div');
      t.className = 't';
      const hint = knownRecipes().some((r) => recipeReady(r) && def.id in r.needs) ? 'Dobbin could make something with this.' : def.blurb;
      t.innerHTML = `Found: <b>${def.name}</b>${count > 1 ? ` (\u00d7${count})` : ''}<small>${hint}</small>`;
      this.toastEl.appendChild(t);
      setTimeout(() => t.remove(), 3300);
    };

    // The canteen: one free life refill you carry around.
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyT') this.drinkCanteen();
    });
    game.subscribe((kind, id) => {
      if (kind === 'load' || id === 'gear.kettle-plating') this.syncLife();
      this.syncCanteen();
    });
  }

  get inside() {
    const p = this.ctx.player();
    return !!p && this.interior.contains(p.pos);
  }

  get menuOpen() {
    return this.screen.open;
  }

  /** Walk in through a street door. `exit` is where you come back out. */
  enter(exit: { pos: THREE.Vector3; yaw: number }) {
    this.exitTo = exit;
    this.ctx.travel(() => {
      this.ctx.placePlayer(this.interior.entry, this.interior.entryYaw);
      shopSfx.bell();
      this.ctx.showArea(SHOP_NAME);
      // A visit refills the canteen.
      if (game.has('gear.energy-canteen')) game.setFlag(CANTEEN_FLAG, true);
    });
  }

  leave() {
    const to = this.exitTo;
    if (!to) return;
    this.ctx.travel(() => {
      this.ctx.placePlayer(to.pos, to.yaw);
      shopSfx.bell();
    });
  }

  /** Talk prompts inside the shop, for the game's interaction list. */
  interaction(p: THREE.Vector3): { label: string; act: () => void; dist: number } | null {
    if (!this.interior.contains(p)) return null;
    const flat = (a: THREE.Vector3) => Math.hypot(a.x - p.x, a.z - p.z);
    const dc = flat(this.interior.counterFront);
    const db = flat(this.interior.benchFront);
    const dk = flat(this.keeper.pos);
    if (db < 1.8) return { label: 'Refine junk', act: () => this.openMenu('refine'), dist: db };
    if (dc < 2.2 || dk < 3) return { label: 'Talk to Dobbin', act: () => this.greet(), dist: Math.min(dc, dk) };
    return null;
  }

  private greet() {
    const first = this.visits === 0 && !game.flag('shop.met');
    this.visits++;
    if (first) {
      game.setFlag('shop.met');
      this.ctx.openDialog(
        'Dobbin',
        [
          'Whoa, a customer! Name\u2019s Dobbin Wick. This is the Rattletrap. Best repair shop in Saffron Rise. Only repair shop, too.',
          'See all that stuff lying around out there? Springs, lenses, busted kettles? Most folks walk right past it.',
          'Bring it to me. Half of it\u2019s worth something, if you know how to put it together. I know how.',
        ],
        () => this.openMenu(knownRecipes().some(recipeReady) ? 'refine' : 'buy'),
      );
      return;
    }
    this.openMenu(knownRecipes().some(recipeReady) ? 'refine' : 'buy');
  }

  openMenu(tab: Tab) {
    const ready = knownRecipes().filter(recipeReady).length;
    const line =
      tab === 'refine'
        ? ready
          ? `Ooh, you\u2019ve got enough for ${ready === 1 ? 'something' : `${ready} things`}! Let\u2019s get to work.`
          : 'Let\u2019s see what you dragged in.'
        : GREETINGS[(this.visits + 3) % GREETINGS.length];
    this.screen.show(tab, line);
  }

  private applyReward(r: Reward) {
    const p = this.ctx.player();
    if (r.kind !== 'item' || !p) return;
    if (r.id === 'life-tonic') {
      // Drunk on the spot; it doesn't stay in your pocket.
      game.take('life-tonic');
      p.life = p.maxLife;
    }
    if (r.id === 'gear.energy-canteen') game.setFlag(CANTEEN_FLAG, true);
  }

  /** Max life follows Kettle Plating; call once the player exists. */
  syncLife() {
    const p = this.ctx.player();
    if (!p) return;
    const base = 100;
    const max = base + (game.has('gear.kettle-plating') ? PLATING_LIFE : 0);
    if (p.maxLife !== max) {
      p.life += Math.max(0, max - p.maxLife);
      p.maxLife = max;
      p.life = Math.min(p.life, max);
    }
  }

  private drinkCanteen() {
    const p = this.ctx.player();
    if (!p || this.menuOpen || !game.has('gear.energy-canteen') || game.flag(CANTEEN_FLAG) !== true || p.life >= p.maxLife) return;
    game.setFlag(CANTEEN_FLAG, false);
    p.life = p.maxLife;
    this.ctx.effects.burst(p.pos.clone().setY(p.pos.y + 1), { color: 0x6ad8ff, count: 16, speed: 3, gravity: -2 });
    shopSfx.reveal();
  }

  private syncCanteen() {
    if (!game.has('gear.energy-canteen')) {
      this.canteenEl?.remove();
      this.canteenEl = null;
      return;
    }
    if (!this.canteenEl) {
      this.canteenEl = document.createElement('div');
      this.canteenEl.id = 'canteen';
      document.getElementById('hud')?.appendChild(this.canteenEl);
    }
    const full = game.flag(CANTEEN_FLAG) === true;
    this.canteenEl.classList.toggle('empty', !full);
    this.canteenEl.textContent = full ? '\u25c9 CANTEEN (T / D-pad down)' : '\u25cb Canteen empty: refill at the Rattletrap';
  }

  private padDown = false;
  update(dt: number, time: number) {
    const p = this.ctx.player();
    this.screen.pollGamepad();
    if (!this.menuOpen) {
      const pad = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected);
      const down = !!pad?.buttons[13]?.pressed;
      if (down && !this.padDown) this.drinkCanteen();
      this.padDown = down;
    }
    this.junk.update(dt, p, time);
    if (p && this.interior.contains(p.pos)) {
      this.interior.update(dt, time);
      this.sprocket.update(dt, time, p.pos);
      this.keeper.update(dt, p.pos, this.menuOpen);
      if (!this.menuOpen && this.interior.atExit(p.pos)) this.leave();
    }
  }
}
