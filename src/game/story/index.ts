import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { DISTRICTS } from '../level/cityLayout';
import { MARKET, RUIN } from '../level/layout';
import { Folk, type FolkId } from '../folkModel';
import { Npc } from '../npc';
import { game } from '../state';
import * as S from './script';
import type { Line } from './script';
import './story.css';

export type { Line } from './script';

export interface StoryContext {
  scene: THREE.Scene;
  world: CollisionWorld;
  /** Play a scene of lines, one speaker per line; then runs when it closes. */
  play(lines: Line[], then?: () => void): void;
  /** True while any dialogue box or menu is open. */
  busy(): boolean;
  /** Bex, once she's standing by the Marigold. */
  bex(): Npc | null;
  /** Where Bex waits, for the objective marker. */
  bexSpot: THREE.Vector3;
}

interface Cast {
  key: 'wren' | 'rook' | 'hollis' | 'vane';
  name: string;
  look: FolkId;
  height: number;
  at: [number, number];
  yaw: number;
  wander: number;
}

/**
 * Where the story's people stand. Spots come from the city thread: the
 * downtown square by the signal mast, the West Town salvage yard by the
 * crane, the East Town windmills and the Uptown observatory gardens.
 */
const CAST: Cast[] = [
  { key: 'wren', name: S.WREN, look: 'traveler', height: 0.94, at: [-21, 246], yaw: Math.PI / 2, wander: 1.5 },
  { key: 'rook', name: S.ROOK, look: 'elder', height: 0.97, at: [-136, 172.4], yaw: 0, wander: 0 },
  { key: 'hollis', name: S.HOLLIS, look: 'baker', height: 1.05, at: [97, 195], yaw: -Math.PI / 2, wander: 1 },
  // In front of the observatory steps, on the plaza (its plinth at z 345-347 is out of reach).
  { key: 'vane', name: S.VANE, look: 'guard', height: 1.02, at: [0, 341.5], yaw: Math.PI, wander: 0 },
];

/** Story progress lives in shared flags, so it saves with everything else. */
const F = {
  intro: 'story.intro',
  dealer: 'story.dealer',
  drained: 'story.bex.drained',
  wren1: 'story.wren.met',
  rook: 'story.rook',
  hollis: 'story.hollis',
  vane1: 'story.vane.met',
  witnesses: 'story.witnesses',
  grates: 'story.grates.seen',
  reliquary: 'story.reliquary.seen',
  wren2: 'story.wren.proof',
  vane2: 'story.vane.confronted',
  done: 'story.done',
} as const;
const has = (f: string) => game.flag(f) === true;

/** The world's own progress flags the story listens to. */
const BOSS = 'boss.vaultback';
const GRATES = 'runnels.grates';
const RELIQUARY = 'chest.undervault.reliquary';

interface Objective {
  text: string;
  /** A spot on the surface to point at, if any. */
  target?: THREE.Vector3;
}

const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);
const MANHOLE = v(DISTRICTS.downtown.sewer.x, DISTRICTS.downtown.sewer.z);

/**
 * Kit and Bex's story: the people who tell it, what they say at each point,
 * the scenes that play as the world's flags change, the objective line on
 * the HUD with its compass, and the prologue and closing credits.
 */
export class Story {
  readonly npcs: Npc[] = [];
  private byKey = new Map<Cast['key'], Npc>();
  private queue: { lines: Line[]; then?: () => void }[] = [];
  private hud: HTMLDivElement;
  private hudText: HTMLDivElement;
  private hudArrow: HTMLDivElement;
  private hudDist: HTMLSpanElement;
  private card: HTMLDivElement;
  private cardText: HTMLDivElement;
  private cardHint: HTMLDivElement;
  private pages: string[] = [];
  private page = 0;
  private cardThen: (() => void) | null = null;
  private lastObjective = '';
  private started = false;

  constructor(private ctx: StoryContext) {
    for (const c of CAST) {
      const y = ctx.world.floorAt(c.at[0], c.at[1], 0.1, 200);
      const npc = new Npc(c.name, new Folk(c.look, c.height), [], new THREE.Vector3(c.at[0], y, c.at[1]), ctx.world, c.wander, c.yaw);
      ctx.scene.add(npc.body.root);
      this.npcs.push(npc);
      this.byKey.set(c.key, npc);
    }

    this.hud = div('story-objective');
    this.hud.hidden = true;
    this.hudArrow = div('story-arrow', this.hud);
    const body = div('story-objective-body', this.hud);
    div('story-objective-label', body).textContent = 'OBJECTIVE';
    this.hudText = div('story-objective-text', body);
    this.hudDist = document.createElement('span');
    this.hudDist.className = 'story-dist';
    body.appendChild(this.hudDist);
    document.body.appendChild(this.hud);

    this.card = div('story-card');
    this.card.hidden = true;
    this.cardText = div('story-card-text', this.card);
    this.cardHint = div('story-card-hint', this.card);
    this.card.addEventListener('click', () => this.advance());
    document.body.appendChild(this.card);

    // Scenes that answer things the player does in the world.
    game.subscribe((kind, id) => {
      if (kind !== 'flags' || !this.started) return;
      if (id === GRATES && !has(F.grates)) {
        game.setFlag(F.grates);
        this.queue.push({ lines: S.GRATES_OPENED });
      }
      if (id === RELIQUARY && !has(F.reliquary)) {
        game.setFlag(F.reliquary);
        this.queue.push({ lines: S.RELIQUARY_FOUND });
      }
    });
  }

  /** True while the prologue or the credits fill the screen. */
  get blocking() {
    return !this.card.hidden;
  }

  /** Call once the save has loaded and the hero is placed. */
  start() {
    this.started = true;
    this.hud.hidden = false;
    // Saves from before the story knew about these beats catch up quietly.
    if (game.flag(GRATES) && !has(F.grates)) game.setFlag(F.grates);
    if (game.flag(RELIQUARY) && !has(F.reliquary)) game.setFlag(F.reliquary);
    if (has(F.intro)) return;
    this.showCard(S.PROLOGUE, 'F / Y / Enter  \u25b6', () => {
      game.setFlag(F.intro);
      this.ctx.play(S.INTRO);
    });
  }

  /** The line shown when the Vaultback's core is picked up. */
  coreFound() {
    return S.CORE_FOUND;
  }

  /**
   * Talk to someone. Returns true if the story had something to say, so
   * the caller falls back to the person's ordinary lines otherwise.
   */
  talk(npc: Npc): boolean {
    const play = (lines: Line[], then?: () => void) => this.ctx.play(lines, then);
    const say = (who: string, lines: string[]) => play(lines.map((t) => [who, t] as Line));
    const I = S.IDLE;
    if (npc === this.ctx.bex()) {
      if (has(F.done)) say(S.BEX, I.bex.after);
      else if (has(F.vane2)) play(S.BEX_END, () => this.ending());
      else if (game.flag(BOSS) && !has(F.drained)) play(S.BEX_DRAINED, () => game.setFlag(F.drained));
      else if (has(F.drained)) say(S.BEX, I.bex.asking);
      else say(S.BEX, has(F.dealer) ? I.bex.ruin : I.bex.early);
      return true;
    }
    if (npc.name === 'Parts Dealer' && !game.flag(BOSS)) {
      play(S.DEALER_HINT, () => game.setFlag(F.dealer));
      return true;
    }
    const key = [...this.byKey].find(([, n]) => n === npc)?.[0];
    if (!key) return false;
    const met = has(F.wren1);
    switch (key) {
      case 'wren':
        if (has(F.vane2)) say(S.WREN, I.wren.after);
        else if (has(F.wren2)) say(S.WREN, I.wren.printing);
        else if (has(F.reliquary) && met) play(S.WREN_PROOF, () => game.setFlag(F.wren2));
        else if (has(F.drained) && !met) play(S.WREN_FIRST, () => game.setFlag(F.wren1));
        else if (met) say(S.WREN, this.witnesses() < 3 ? I.wren.asking : I.wren.digging);
        else say(S.WREN, I.wren.before);
        return true;
      case 'rook':
        if (has(F.done)) say(S.ROOK, I.rook.after);
        else if (met && !has(F.rook)) play(S.ROOK_TALK, () => this.witness(F.rook));
        else if (has(F.rook)) say(S.ROOK, [S.ROOK_TALK[4][1]]);
        else say(S.ROOK, I.rook.before);
        return true;
      case 'hollis':
        if (has(F.done)) say(S.HOLLIS, I.hollis.after);
        else if (met && !has(F.hollis)) play(S.HOLLIS_TALK, () => this.witness(F.hollis));
        else if (has(F.hollis)) say(S.HOLLIS, [S.HOLLIS_TALK[4][1]]);
        else say(S.HOLLIS, I.hollis.before);
        return true;
      case 'vane':
        if (has(F.vane2)) say(S.VANE, I.vane.after);
        else if (has(F.wren2)) play(S.VANE_CONFRONT, () => game.setFlag(F.vane2));
        else if (met && !has(F.vane1)) play(S.VANE_FIRST, () => this.witness(F.vane1));
        else if (has(F.vane1)) say(S.VANE, I.vane.middle);
        else say(S.VANE, I.vane.before);
        return true;
    }
  }

  private witnesses() {
    return [F.rook, F.hollis, F.vane1].filter(has).length;
  }

  private witness(flag: string) {
    game.setFlag(flag);
    if (this.witnesses() === 3 && !has(F.witnesses)) {
      game.setFlag(F.witnesses);
      if (!game.flag(GRATES)) this.queue.push({ lines: S.WITNESSES_DONE });
    }
  }

  /** Where the story stands, as the HUD tells it. Read straight from flags, so any order works. */
  objective(): Objective | null {
    if (!has(F.intro)) return null;
    const wren = this.byKey.get('wren')!.pos;
    if (has(F.done)) return { text: 'Explore Saffron Rise. Find every piece of junk worth refining.' };
    if (has(F.vane2)) return { text: 'Return to Bex at the Marigold', target: this.ctx.bexSpot };
    if (has(F.wren2)) return { text: 'Confront Ottoline Vane at the Uptown observatory', target: this.byKey.get('vane')!.pos };
    if (!game.flag(BOSS)) {
      if (!has(F.dealer)) return { text: 'Ask about engine parts in the Saffron Rise market', target: v(MARKET.x + 19, MARKET.y + 10) };
      return { text: 'Find a Graven core in the sealed ruin west of the market gate', target: v(RUIN.x + 2, RUIN.y) };
    }
    if (!has(F.drained)) return { text: 'Bring the Graven core to Bex at the Marigold', target: this.ctx.bexSpot };
    if (!has(F.wren1)) return { text: 'Find Wren of the Rise Crier in the downtown square', target: wren };
    if (has(F.reliquary)) return { text: 'Tell Wren what you found under the city', target: wren };
    const n = this.witnesses();
    if (n < 3) {
      const next = (['rook', 'hollis', 'vane'] as const).find((k) => !has({ rook: F.rook, hollis: F.hollis, vane: F.vane1 }[k]))!;
      const where = { rook: 'Auntie Rook in West Town', hollis: 'Hollis at the East Town mills', vane: 'Ottoline Vane in Uptown' }[next];
      return { text: `Ask around the city (${n}/3): ${where}`, target: this.byKey.get(next)!.pos };
    }
    if (!game.flag(GRATES)) return { text: 'Follow the cable into the Runnels. Turn the cistern valve', target: MANHOLE };
    return { text: 'Follow the cable down to the Undervault and find what it feeds on', target: MANHOLE };
  }

  /** Each frame: queued scenes, the objective line and its compass. */
  update(playerPos: THREE.Vector3, camForward: THREE.Vector3, visible: boolean) {
    if (!this.started) return;
    if (this.queue.length && !this.ctx.busy() && !this.blocking) {
      const next = this.queue.shift()!;
      this.ctx.play(next.lines, next.then);
    }
    const o = visible ? this.objective() : null;
    this.hud.hidden = !o;
    if (!o) return;
    if (o.text !== this.lastObjective) {
      this.lastObjective = o.text;
      this.hudText.textContent = o.text;
      this.hud.classList.remove('fresh');
      void this.hud.offsetWidth;
      this.hud.classList.add('fresh');
    }
    // The compass only makes sense on the surface: the shop, ruin and underground sit far away.
    const onSurface = Math.abs(playerPos.x) < 500 && playerPos.z > -500;
    const t = o.target;
    if (t && onSurface) {
      const dx = t.x - playerPos.x;
      const dz = t.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const near = dist < 6;
      // Angle of the target relative to where the camera looks, clockwise.
      const ang = Math.atan2(dx, dz) - Math.atan2(camForward.x, camForward.z);
      this.hudArrow.style.transform = `rotate(${-ang}rad)`;
      this.hudArrow.hidden = near;
      this.hudDist.textContent = near ? 'here' : `${Math.round(dist)} m`;
    } else {
      this.hudArrow.hidden = true;
      this.hudDist.textContent = '';
    }
  }

  /** Advance the prologue or credits; returns true if it used the press. */
  advance() {
    if (this.card.hidden) return false;
    this.page++;
    if (this.page < this.pages.length) this.showPage();
    else {
      this.card.hidden = true;
      const then = this.cardThen;
      this.cardThen = null;
      then?.();
    }
    return true;
  }

  private ending() {
    game.setFlag(F.done);
    this.card.classList.add('credits');
    this.showCard(['THE END', S.CREDITS.join('\n')], 'Press F / Y / Enter to keep exploring', () => this.card.classList.remove('credits'));
  }

  private showCard(pages: string[], hint: string, then: () => void) {
    this.pages = pages;
    this.page = 0;
    this.cardThen = then;
    this.cardHint.textContent = hint;
    this.card.hidden = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.showPage();
  }

  private showPage() {
    this.cardText.textContent = this.pages[this.page];
    this.cardText.classList.remove('in');
    void this.cardText.offsetWidth;
    this.cardText.classList.add('in');
  }
}

function div(className: string, parent?: HTMLElement) {
  const el = document.createElement('div');
  el.className = className;
  parent?.appendChild(el);
  return el;
}

