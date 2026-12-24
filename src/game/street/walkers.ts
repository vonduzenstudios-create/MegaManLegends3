import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { Npc } from '../npc';
import { Folk } from '../folkModel';
import { terrainHeight } from '../level/layout';
import { DISTRICTS, roadAt, type DistrictId } from '../level/cityLayout';
import { clearLine, openGround } from './routes';

/** The passers-by in streetfolk.glb (tools/blender/street.py). */
export type WalkerLook =
  | 'wt_drifter' | 'wt_hoodie' | 'wt_shawl' | 'wt_scrapper'
  | 'dt_clerk' | 'dt_courier' | 'dt_shopper' | 'dt_porter'
  | 'et_farmer' | 'et_miller' | 'et_gardener'
  | 'up_gent' | 'up_lady' | 'up_dandy' | 'up_socialite';

const NAMES: Record<WalkerLook, string> = {
  wt_drifter: 'Drifter', wt_hoodie: 'Yard Lane Kid', wt_shawl: 'Neighbour', wt_scrapper: 'Scrap Picker',
  dt_clerk: 'Clerk', dt_courier: 'Courier', dt_shopper: 'Shopper', dt_porter: 'Porter',
  et_farmer: 'Farmer', et_miller: 'Miller', et_gardener: 'Gardener',
  up_gent: 'Gentleman', up_lady: 'Lady', up_dandy: 'Dandy', up_socialite: 'Socialite',
};

/** Who lives where. A few from elsewhere mix in, so no street is all one kind. */
const LOCALS: Record<DistrictId, WalkerLook[]> = {
  west: ['wt_drifter', 'wt_hoodie', 'wt_shawl', 'wt_scrapper'],
  downtown: ['dt_clerk', 'dt_courier', 'dt_shopper', 'dt_porter'],
  east: ['et_farmer', 'et_miller', 'et_gardener'],
  uptown: ['up_gent', 'up_lady', 'up_dandy', 'up_socialite'],
};
/** Visitors who turn up in each district. */
const VISITORS: Record<DistrictId, WalkerLook[]> = {
  west: ['dt_porter', 'et_farmer', 'dt_courier'],
  downtown: ['up_gent', 'et_farmer', 'wt_hoodie', 'up_lady', 'et_miller', 'wt_scrapper'],
  east: ['dt_courier', 'dt_porter', 'wt_shawl'],
  uptown: ['dt_courier', 'dt_clerk'],
};
export const CROWD: Record<DistrictId, number> = { west: 11, downtown: 14, east: 8, uptown: 9 };

/** Small talk. Ambient lines only: the story's characters live elsewhere. */
const TALK: Record<DistrictId, string[][]> = {
  west: [
    ['Spare a Chit?', '...No? Fair enough. Times are lean out here.'],
    ['The scrap haulers pay by the kilo.', 'My back pays the rest.'],
    ['Mind the cats. They own Yard Lane, we just rent it.'],
    ['Possums got in the bins again.', "Can't blame them. Nobody else eats well round here either."],
    ['The roof leaks when it rains. The other roof leaks when it doesn\'t.'],
    ['Uptown folk drive through with the windows up.', 'Like poor is something you catch.'],
    ["Burn barrel's lit if you're cold. Everyone shares out here."],
  ],
  downtown: [
    ['Cabs never stop when you actually need one.'],
    ['If it rattles, the Rattletrap can fix it.', 'If it doesn\'t rattle yet, give it a week.'],
    ['The Exchange clock runs three minutes fast. Always has.'],
    ["Look both ways. The vans don't brake for anybody."],
    ['Rents went up again. I sell twice as much and keep half.'],
    ['Deliveries, deliveries. This city runs on my legs.'],
  ],
  east: [
    ["Wind's good today. The mills will grind till dark."],
    ['Flour in my hair, flour in my tea, flour in my dreams.'],
    ['Best greens in the city come out of our glasshouses.'],
    ['The trucks haul our grain into downtown.', 'Uptown buys it back as cake at ten times the price.'],
    ['Listen to those sails. You never stop hearing them, but you stop noticing.'],
  ],
  uptown: [
    ['Darling, your boots are positively muddy.'],
    ['We had the fountain gilded. Twice. The first gold was the wrong gold.'],
    ['Are you lost? The ramp down to the rest of the city is that way.'],
    ['My driver says the air down in West Town is bad for the paintwork.'],
    ['One simply cannot get good help these days. Or good parking.'],
    ['Oh, a digger! How rustic. Do you have a card?'],
  ],
};

const SEEN_WITHIN = 58;
const ANIMATE_WITHIN = 34;

/**
 * A passer-by: strolls between open spots in their district, pauses, and
 * stops to talk. Cars give way to them (see vehicles.ts).
 */
export class Walker extends Npc {
  private goal = new THREE.Vector2();
  private pause = 0;
  private going = false;
  private pace: number;
  private skip = 0;
  private faceTo: number | null = null;

  constructor(
    readonly look: WalkerLook,
    readonly district: DistrictId,
    start: THREE.Vector2,
    private streetWorld: CollisionWorld,
    private rng: () => number,
  ) {
    const lines = TALK[district][Math.floor(rng() * TALK[district].length)];
    const home = new THREE.Vector3(start.x, terrainHeight(start.x, start.y), start.y);
    super(NAMES[look], new Folk(look, 0.92 + rng() * 0.14, 'streetfolk'), [...lines], home, streetWorld, 0, rng() * Math.PI * 2);
    this.pace = 1.0 + rng() * 0.45;
    this.pause = rng() * 4;
    this.goal.set(start.x, start.y);
  }

  /** Sitting this frame out (out of sight or in a dialog elsewhere). */
  hide() {
    this.body.root.visible = false;
  }

  override update(dt: number, playerPos: THREE.Vector3, talking: boolean, seen = true, camDist = 0) {
    const toPlayer = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    let walking = false;
    this.faceTo = null;
    if (talking || toPlayer < 2.2) {
      this.faceTo = Math.atan2(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    } else if (this.going) {
      const dx = this.goal.x - this.pos.x;
      const dz = this.goal.y - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) {
        this.going = false;
        this.pause = 1.5 + this.rng() * 6;
      } else {
        const step = Math.min(d, this.pace * dt);
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        walking = true;
        this.faceTo = Math.atan2(dx, dz);
      }
    } else {
      this.pause -= dt;
      if (this.pause <= 0) {
        if (this.pickGoal()) this.going = true;
        else this.pause = 1 + this.rng() * 2;
      }
    }
    this.pos.y = terrainHeight(this.pos.x, this.pos.z);
    if (this.faceTo !== null) {
      const diff = Math.atan2(Math.sin(this.faceTo - this.yaw), Math.cos(this.faceTo - this.yaw));
      this.yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 5);
    }
    const visible = seen && camDist < SEEN_WITHIN;
    this.body.root.visible = visible;
    if (visible) {
      // Far ones animate at half rate, which nobody can see at that distance.
      this.skip += dt;
      if (camDist < ANIMATE_WITHIN || this.skip > 0.06) {
        this.body.update(walking, this.faceTo !== null && !walking, this.skip);
        this.skip = 0;
      }
    }
    this.body.root.position.copy(this.pos);
    this.body.root.rotation.y = this.yaw;
  }

  /** Somewhere open in the district, reachable in a straight line. Pavement edges are preferred. */
  private pickGoal() {
    const d = DISTRICTS[this.district];
    for (let tries = 0; tries < 10; tries++) {
      const a = this.rng() * Math.PI * 2;
      const r = 6 + this.rng() * 18;
      const x = this.pos.x + Math.sin(a) * r;
      const z = this.pos.z + Math.cos(a) * r;
      if (Math.abs(x - d.center.x) > d.half.x - 1.5 || Math.abs(z - d.center.y) > d.half.y - 1.5) continue;
      // People walk beside roads rather than down the middle of them.
      const road = roadAt(x, z);
      if (road.edge < -0.6 && this.rng() < 0.85) continue;
      if (Math.abs(terrainHeight(x, z) - d.height) > 0.6) continue;
      if (!openGround(this.streetWorld, x, z, 0.4) || !clearLine(this.streetWorld, this.pos.x, this.pos.z, x, z)) continue;
      this.goal.set(x, z);
      return true;
    }
    return false;
  }
}

/** Pick a look for someone in a district: mostly locals, sometimes a visitor. */
export function pickLook(district: DistrictId, rng: () => number): WalkerLook {
  const pool = rng() < 0.78 ? LOCALS[district] : VISITORS[district];
  return pool[Math.floor(rng() * pool.length)];
}
