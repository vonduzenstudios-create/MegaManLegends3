/**
 * What the underground hands out. Item ids follow the shop's junk catalogue
 * (src/game/shop/catalog.ts) and the weapons catalogue (part.*); the shop
 * turns junk into upgrades.
 */

export interface Loot {
  chits?: number;
  items?: string[];
}

const COMMON = ['junk.bent-spring', 'junk.gear-clump', 'junk.copper-snarl', 'junk.sooty-cell', 'junk.cracked-lens', 'junk.lamp-bulb'];
const UNCOMMON = ['junk.dented-kettle', 'junk.brass-valve', 'junk.fused-beads', 'junk.music-box', 'junk.clay-pot'];

let pick = 0;
/** A junk id from a pool, cycling so two in a row are never the same. */
export function junkFrom(pool: 'common' | 'uncommon') {
  const list = pool === 'common' ? COMMON : UNCOMMON;
  pick = (pick + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  return list[pick];
}

/** Chests, by the id their network gives them (`<network>.<column>.<row>`). */
export const CHEST_LOOT: Record<string, Loot> = {
  // Runnels, the alcove off the south-east drain: one half of the jet skates.
  'runnels.10.10': { chits: 300, items: ['junk.roller-wheels', 'junk.glow-sludge'] },
  // Undervault, the dead end past the uptown stairs: the other half.
  'undervault.1.2': { items: ['junk.thruster-nozzle'] },
  'undervault.10.5': { items: ['part.focus-lens'] },
  'undervault.10.9': { chits: 500, items: ['junk.humming-stone', 'junk.compass-needle'] },
  // Sealed until the crossing's guardians fall.
  'undervault.reliquary': { chits: 1000, items: ['part.lodestar-core'] },
};

/** Junk heaps you can rummage through once. */
export const HEAP_LOOT: Record<string, Loot> = {
  'runnels.1.1': { items: ['junk.copper-snarl', 'junk.bent-spring', 'junk.lamp-bulb'] },
  'runnels.cistern': { items: ['junk.brass-valve', 'junk.gear-clump', 'junk.glow-sludge'] },
  'undervault.3.8': { items: ['junk.music-box', 'junk.porcelain-shard', 'junk.fused-beads'] },
};

/** What kills sometimes leave behind. */
export const KILL_LOOT = {
  sumper: { chance: 0.4, items: ['junk.sumper-eye', 'junk.sumper-eye', 'junk.lamp-bulb', 'junk.copper-snarl', 'junk.glow-sludge'] },
  graven: { chance: 0.25, items: ['junk.porcelain-shard', 'junk.porcelain-shard', 'junk.clay-pot', 'junk.fused-beads'] },
};

const NAMES: Record<string, string> = {
  'part.focus-lens': 'the Focus Lens',
  'part.lodestar-core': 'the Lodestar Core',
};

/** Display name for an id: the catalogue's if we know it, else made from the id. */
export function lootName(id: string) {
  if (NAMES[id]) return NAMES[id];
  const word = id.replace(/^[a-z]+\./, '').replace(/-/g, ' ');
  return `a ${word.replace(/\b\w/g, (m) => m.toUpperCase())}`;
}
