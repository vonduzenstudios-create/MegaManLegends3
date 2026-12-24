/**
 * Gauntlet parts and special weapons: what each id is and what it does.
 * Ownership lives in game state (state.ts); this file only describes ids.
 *
 * The arc gauntlet has four gauges, each 0..GAUGE_MAX:
 *   attack (damage per shot), energy (shots in the air at once),
 *   range (how far a shot flies), rapid (how fast it fires).
 * Parts push gauges up and usually pull another down, so a build is a choice.
 */

export type Gauge = 'attack' | 'energy' | 'range' | 'rapid';
export type GaugeSet = Record<Gauge, number>;

export const GAUGES: Gauge[] = ['attack', 'energy', 'range', 'rapid'];
export const GAUGE_MAX = 7;
export const GAUGE_LABEL: Record<Gauge, string> = { attack: 'Attack', energy: 'Energy', range: 'Range', rapid: 'Rapid' };

/** The bare gauntlet. Matches the demo's shot: 1 damage, 4 shots, 22 m, 0.14 s. */
export const BASE_GAUGES: GaugeSet = { attack: 0, energy: 1, range: 2, rapid: 4 };

export interface PartDef {
  id: string;
  name: string;
  desc: string;
  /** Gauge changes while equipped. */
  mods: Partial<GaugeSet>;
  /** Shop price in Chits, or null if it can only be refined or found. */
  price: number | null;
}

const part = (id: string, name: string, desc: string, mods: Partial<GaugeSet>, price: number | null): PartDef => ({
  id: `part.${id}`,
  name,
  desc,
  mods,
  price,
});

export const PARTS: PartDef[] = [
  part('heavy-coil', 'Heavy Coil', 'A fat copper winding. Hits harder, cycles slower.', { attack: 2, rapid: -1 }, 1200),
  part('long-barrel', 'Long Barrel', 'A pipe extension. Shots fly much farther but lose some bite.', { range: 3, attack: -1 }, 900),
  part('hair-trigger', 'Hair Trigger', 'A filed-down sear. Fires fast, falls short.', { rapid: 2, range: -1 }, 1000),
  part('cell-stack', 'Cell Stack', 'Spare power cells taped together. More shots in the air.', { energy: 2, attack: -1 }, 800),
  part('focus-lens', 'Focus Lens', 'A cracked lens that tightens the beam. Strong and far, but slow.', { attack: 1, range: 2, rapid: -2 }, 2400),
  part('scatter-choke', 'Scatter Choke', 'Sprays shots in a hurry. Short range.', { rapid: 3, energy: 1, range: -2 }, 2000),
  part('overcharger', 'Overcharger', 'Runs the coil hot. Big hits, few shots.', { attack: 3, energy: -1, rapid: -1 }, 3200),
  part('salvaged-scope', 'Salvaged Scope', 'Old survey optics bolted on top.', { range: 2, rapid: -1, energy: 1 }, 1500),
  part('spring-feed', 'Spring Feed', 'A clockwork loader. Quicker and fuller, no penalty.', { rapid: 1, energy: 1 }, 4500),
  part('lodestar-core', 'Lodestar Core', 'A humming crystal from deep in the ruins. Better at everything.', { attack: 2, energy: 1, range: 1, rapid: 1 }, null),
];

const partById = new Map(PARTS.map((p) => [p.id, p]));
export const getPart = (id: string) => partById.get(id);

/** Gauges for a set of equipped part ids, clamped to 0..GAUGE_MAX. */
export function gaugesFor(partIds: readonly string[]): GaugeSet {
  const g = { ...BASE_GAUGES };
  for (const id of partIds) {
    const p = getPart(id);
    if (!p) continue;
    for (const k of GAUGES) g[k] += p.mods[k] ?? 0;
  }
  for (const k of GAUGES) g[k] = Math.max(0, Math.min(GAUGE_MAX, g[k]));
  return g;
}

const DAMAGE = [1, 1.5, 2, 2.5, 3, 4, 5, 6];
const INTERVAL = [0.36, 0.3, 0.24, 0.19, 0.14, 0.11, 0.085, 0.065];

export interface ShotStats {
  damage: number;
  maxShots: number;
  range: number;
  interval: number;
}

/** What the gauges mean for the shot itself. */
export function shotStats(g: GaugeSet): ShotStats {
  return {
    damage: DAMAGE[g.attack],
    maxShots: 3 + g.energy,
    range: 14 + g.range * 4,
    interval: INTERVAL[g.rapid],
  };
}

// --- Special weapons ---------------------------------------------------------

export type SpecialStat = 'power' | 'ammo' | 'recharge';
export const SPECIAL_STATS: SpecialStat[] = ['power', 'ammo', 'recharge'];
export const SPECIAL_STAT_LABEL: Record<SpecialStat, string> = { power: 'Power', ammo: 'Ammo', recharge: 'Recharge' };
export const SPECIAL_MAX_LEVEL = 3;

export interface SpecialDef {
  id: string;
  name: string;
  desc: string;
  /** Per level 0..SPECIAL_MAX_LEVEL. */
  damage: number[];
  ammo: number[];
  /** Seconds to refill one round. */
  recharge: number[];
  /** Chits for upgrade level 1, 2, 3 (the shop may also want refined items). */
  upgradeCost: number[];
}

export const SPECIALS: SpecialDef[] = [
  {
    id: 'special.twin-seekers',
    name: 'Twin Seekers',
    desc: 'Shoulder launcher. Two homing missiles curl in on the target.',
    damage: [4, 5, 6.5, 8],
    ammo: [6, 8, 10, 12],
    recharge: [3.5, 3, 2.5, 2],
    upgradeCost: [1500, 4000, 9000],
  },
  {
    id: 'special.kiln-mortar',
    name: 'Kiln Mortar',
    desc: 'Lobs a glowing clay shell that bursts and hurts everything nearby.',
    damage: [6, 8, 10, 13],
    ammo: [4, 5, 6, 8],
    recharge: [5, 4.4, 3.8, 3],
    upgradeCost: [2000, 5000, 11000],
  },
  {
    id: 'special.tether-coil',
    name: 'Tether Coil',
    desc: 'A crackling arc that leaps from one foe to the next.',
    damage: [3, 4, 5, 6.5],
    ammo: [5, 6, 8, 10],
    recharge: [3, 2.6, 2.2, 1.8],
    upgradeCost: [1800, 4500, 10000],
  },
];

const specialById = new Map(SPECIALS.map((s) => [s.id, s]));
export const getSpecial = (id: string) => specialById.get(id);

/** Cost of the next level of one stat, or null when maxed. */
export function nextUpgradeCost(def: SpecialDef, level: number) {
  return level >= SPECIAL_MAX_LEVEL ? null : def.upgradeCost[level];
}

/** Chits handed over instead of a gauntlet part you already own. */
export function spareValue(id: string) {
  return Math.round((getPart(id)?.price ?? 2000) / 2 / 50) * 50 || 500;
}
