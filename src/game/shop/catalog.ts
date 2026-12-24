/**
 * Everything the repair shop deals in: the junk you find lying around and
 * what it can be refined into.
 *
 * Junk is written to sound worthless. Its real use only shows up once you
 * hand it to the shopkeeper, who has a recipe for nearly everything.
 *
 * Gauntlet parts and special weapons are described in weapons/catalogue.ts;
 * this file only names their ids. Ownership lives in game state (state.ts).
 */
import { getPart, getSpecial, PARTS, SPECIAL_STAT_LABEL, type SpecialStat } from '../weapons/catalogue';

export interface JunkDef {
  id: string;
  name: string;
  /** What it looks like to you when you pick it up. */
  blurb: string;
  /** What the shop pays if you'd rather sell it. Always a bad deal. */
  sell: number;
  /** Tint for the pickup and the menu icon. */
  color: number;
  rarity: 'common' | 'uncommon' | 'rare';
}

const junk = (id: string, name: string, blurb: string, sell: number, color: number, rarity: JunkDef['rarity']): JunkDef => ({
  id: `junk.${id}`,
  name,
  blurb,
  sell,
  color,
  rarity,
});

export const JUNK: JunkDef[] = [
  junk('bent-spring', 'Bent Spring', 'A coil spring bent into a sad question mark.', 4, 0xb8b8c0, 'common'),
  junk('gear-clump', 'Gear Clump', 'Four little gears rusted into one lump. They still try to turn.', 5, 0xa8643a, 'common'),
  junk('copper-snarl', 'Copper Snarl', 'A bird\u2019s nest of copper wire.', 4, 0xd9824a, 'common'),
  junk('sooty-cell', 'Sooty Cell', 'A battery cell, black with soot. Warm to the touch, oddly.', 6, 0x50504a, 'common'),
  junk('cracked-lens', 'Cracked Lens', 'A thick glass lens with a crack straight through.', 6, 0x9fe8ff, 'common'),
  junk('porcelain-shard', 'Porcelain Shard', 'A blue-and-white chip off a Graven. Pretty, and that\u2019s all.', 3, 0x7ea8ff, 'common'),
  junk('dented-kettle', 'Dented Kettle', 'Someone\u2019s kettle. It has seen things.', 8, 0xc9a640, 'uncommon'),
  junk('brass-valve', 'Brass Valve', 'A stuck brass valve. The wheel spins but nothing happens.', 9, 0xe0b84a, 'uncommon'),
  junk('fused-beads', 'Fused Beads', 'Glass beads melted together into a lumpy marble.', 7, 0x8affc8, 'uncommon'),
  junk('music-box', 'Broken Music Box', 'Plays three notes and then gives up.', 10, 0xd07ad0, 'uncommon'),
  junk('clay-pot', 'Scorched Clay Pot', 'A little pot, baked black. Still warm inside.', 9, 0xb0603a, 'uncommon'),
  junk('sumper-eye', 'Sumper Eye', 'The glass eye off a sewer drone. It still follows you around the room.', 8, 0x7fe0ff, 'uncommon'),
  junk('glow-sludge', 'Jar of Glow Sludge', 'Sewer goo that glows green. Please don\u2019t drink it.', 7, 0x9aff4a, 'uncommon'),
  junk('lamp-bulb', 'Old Lamp Bulb', 'A big glass bulb with a snapped filament.', 5, 0xfff0b0, 'common'),
  junk('roller-wheels', 'Rusted Roller Wheels', 'A pair of skate wheels, rusted solid on their axle.', 12, 0xc0583a, 'rare'),
  junk('thruster-nozzle', 'Cracked Thruster Nozzle', 'A scorched little nozzle. Smells like an airship.', 14, 0x5a6a80, 'rare'),
  junk('humming-stone', 'Humming Stone', 'A teal pebble from the ruin. It hums when nobody\u2019s talking.', 15, 0x4af0d8, 'rare'),
  junk('compass-needle', 'Lost Compass Needle', 'A needle off a compass. It points at you, not north.', 15, 0xff6a5a, 'rare'),
];

export const junkById = new Map(JUNK.map((j) => [j.id, j]));

/**
 * Things only the shop knows about. Their ids are given into game state like
 * any item; the systems that care read them (the skates thread reads 'skates').
 */
export const GEAR: { id: string; name: string; desc: string }[] = [
  { id: 'skates', name: 'Gale Skates', desc: 'Jet skates built from a thruster and some old wheels.' },
  { id: 'gear.kettle-plating', name: 'Kettle Plating', desc: 'Hammered plates under your jacket. Twenty more life.' },
  { id: 'gear.scrap-magnet', name: 'Scrap Magnet', desc: 'Chits and junk drift to you from much further away.' },
  { id: 'skates.speed', name: 'Skate Afterburner', desc: 'A second burner on the Gale Skates. Top speed up by a fifth.' },
  { id: 'gear.energy-canteen', name: 'Energy Canteen', desc: 'A canteen of life energy. Drink it with T or D-pad down; the shop refills it.' },
];
const gearById = new Map(GEAR.map((g) => [g.id, g]));

/** What a recipe or a shelf item hands over. */
export type Reward =
  | { kind: 'item'; id: string }
  | { kind: 'special'; id: string }
  | { kind: 'special-level'; id: string; stat: SpecialStat };

export interface Recipe {
  id: string;
  makes: Reward;
  needs: Record<string, number>;
  /** The shopkeeper's fee for the work, in Chits. */
  fee: number;
  /** What the shopkeeper says when you bring the parts in. */
  pitch: string;
  /** An item you must already own for this to make sense (an upgrade to it). */
  requires?: string;
}

const seekers = 'special.twin-seekers';
const level = (id: string, stat: SpecialStat): Reward => ({ kind: 'special-level', id, stat });
const item = (id: string): Reward => ({ kind: 'item', id });

/**
 * Refining is the cheap road to good parts: a fraction of the shelf price,
 * if you've been picking things up. A few things can only be refined.
 */
export const RECIPES: Recipe[] = [
  { id: 'r.long-barrel', makes: item('part.long-barrel'), needs: { 'junk.bent-spring': 2, 'junk.copper-snarl': 1 }, fee: 150, pitch: 'Straighten those springs into a pipe and your shots go twice as far.' },
  { id: 'r.heavy-coil', makes: item('part.heavy-coil'), needs: { 'junk.copper-snarl': 2, 'junk.sooty-cell': 1 }, fee: 200, pitch: 'That cell is still holding a charge! Wrap it in copper and it\u2019ll cook.' },
  { id: 'r.hair-trigger', makes: item('part.hair-trigger'), needs: { 'junk.gear-clump': 2, 'junk.bent-spring': 1 }, fee: 180, pitch: 'Bust those gears apart and they\u2019ll make a trigger that never stops.' },
  { id: 'r.cell-stack', makes: item('part.cell-stack'), needs: { 'junk.sooty-cell': 2, 'junk.copper-snarl': 1 }, fee: 150, pitch: 'Scrub the soot off, tape them together. Bam: more shots.' },
  { id: 'r.focus-lens', makes: item('part.focus-lens'), needs: { 'junk.cracked-lens': 1, 'junk.fused-beads': 1, 'junk.humming-stone': 1 }, fee: 500, pitch: 'Grind the beads into that crack, set the stone behind it... oh, that\u2019s pretty.' },
  { id: 'r.scatter-choke', makes: item('part.scatter-choke'), needs: { 'junk.dented-kettle': 1, 'junk.gear-clump': 1 }, fee: 400, pitch: 'Punch holes in the kettle spout and it sprays like a garden hose.' },
  { id: 'r.overcharger', makes: item('part.overcharger'), needs: { 'junk.sooty-cell': 2, 'junk.brass-valve': 1, 'junk.humming-stone': 1 }, fee: 700, pitch: 'This is a terrible idea. I love it. Stand back.' },
  { id: 'r.salvaged-scope', makes: item('part.salvaged-scope'), needs: { 'junk.cracked-lens': 2, 'junk.compass-needle': 1 }, fee: 350, pitch: 'Two lenses and a needle that always finds you? Point it the other way and it finds them.' },
  { id: 'r.spring-feed', makes: item('part.spring-feed'), needs: { 'junk.music-box': 1, 'junk.bent-spring': 2, 'junk.gear-clump': 1 }, fee: 900, pitch: 'A music box is just a clockwork feeder that sings. Let\u2019s teach it a new song.' },
  { id: 'r.lodestar-core', makes: item('part.lodestar-core'), needs: { 'junk.humming-stone': 3, 'junk.compass-needle': 1, 'junk.fused-beads': 2 }, fee: 2500, pitch: 'Three of these stones, all humming the same note? Kid, I don\u2019t think this is junk at all.' },
  { id: 'r.kiln-mortar', makes: { kind: 'special', id: 'special.kiln-mortar' }, needs: { 'junk.clay-pot': 2, 'junk.dented-kettle': 1, 'junk.sooty-cell': 1 }, fee: 1200, pitch: 'Pots that stay hot, a kettle for a barrel... I can make you a mortar out of this.' },
  { id: 'r.tether-coil', makes: { kind: 'special', id: 'special.tether-coil' }, needs: { 'junk.copper-snarl': 3, 'junk.humming-stone': 1, 'junk.sooty-cell': 1 }, fee: 1200, pitch: 'All this wire wants to arc somewhere. Let\u2019s give it a target.' },
  { id: 'r.seekers-ammo', makes: level(seekers, 'ammo'), needs: { 'junk.brass-valve': 1, 'junk.copper-snarl': 1 }, fee: 400, pitch: 'A valve and some wire make a fine missile feed. Two more, easy.' },
  { id: 'r.seekers-power', makes: level(seekers, 'power'), needs: { 'junk.clay-pot': 1, 'junk.sooty-cell': 1 }, fee: 500, pitch: 'Pack the warheads with whatever\u2019s glowing in that pot. Boom, but more.' },
  { id: 'r.seekers-recharge', makes: level(seekers, 'recharge'), needs: { 'junk.music-box': 1, 'junk.gear-clump': 1 }, fee: 500, pitch: 'The music box drum spins true. Perfect for a quick loader.' },
  { id: 'r.seekers-ammo-2', makes: level(seekers, 'ammo'), needs: { 'junk.sumper-eye': 2, 'junk.brass-valve': 1 }, fee: 900, pitch: 'Those drone eyes track things on their own. A missile feed that never misses a beat.' },
  { id: 'r.seekers-power-2', makes: level(seekers, 'power'), needs: { 'junk.glow-sludge': 2, 'junk.clay-pot': 1 }, fee: 1200, pitch: 'Sludge in a hot pot makes a nasty little warhead. Don\u2019t tell the guard.' },
  { id: 'r.seekers-recharge-2', makes: level(seekers, 'recharge'), needs: { 'junk.lamp-bulb': 2, 'junk.humming-stone': 1 }, fee: 1100, pitch: 'Put the stone in the bulb and it charges itself. I have no idea why.' },
  { id: 'r.skates', makes: item('skates'), needs: { 'junk.roller-wheels': 1, 'junk.thruster-nozzle': 1 }, fee: 300, pitch: 'Wheels and a thruster? Kid, you just brought me a pair of jet skates.' },
  { id: 'r.skates-speed', makes: item('skates.speed'), needs: { 'junk.glow-sludge': 2, 'junk.brass-valve': 1, 'junk.lamp-bulb': 1 }, fee: 800, requires: 'skates', pitch: 'Sludge burns hot, the valve meters it, the bulb\u2019s your pilot light. Your skates are about to get rude.' },
  { id: 'r.kettle-plating', makes: item('gear.kettle-plating'), needs: { 'junk.dented-kettle': 1, 'junk.porcelain-shard': 3 }, fee: 250, pitch: 'Beat the kettle flat, glaze it with those shards. Tough as a Graven.' },
  { id: 'r.scrap-magnet', makes: item('gear.scrap-magnet'), needs: { 'junk.humming-stone': 1, 'junk.copper-snarl': 1, 'junk.fused-beads': 1 }, fee: 300, pitch: 'Wrap the stone in copper and everything shiny comes running.' },
];

export interface StockItem {
  id: string;
  name: string;
  desc: string;
  makes: Reward;
  price: number;
  /** Consumables stack and can be bought again; everything else once. */
  consumable?: boolean;
}

/** What's on the shelves. Specials and their upgrades are added on the fly. */
export const STOCK: StockItem[] = [
  { id: 'life-tonic', name: 'Life Tonic', desc: 'Refills your life on the spot. Tastes like pennies.', makes: item('life-tonic'), price: 40, consumable: true },
  { id: 'gear.energy-canteen', name: 'Energy Canteen', desc: gearById.get('gear.energy-canteen')!.desc, makes: item('gear.energy-canteen'), price: 600 },
  { id: 'gear.scrap-magnet', name: 'Scrap Magnet', desc: gearById.get('gear.scrap-magnet')!.desc, makes: item('gear.scrap-magnet'), price: 1800 },
  ...PARTS.filter((p) => p.price !== null).map((p) => ({ id: p.id, name: p.name, desc: p.desc, makes: item(p.id), price: p.price! })),
  { id: 'special.kiln-mortar', name: 'Kiln Mortar', desc: getSpecial('special.kiln-mortar')!.desc, makes: { kind: 'special', id: 'special.kiln-mortar' }, price: 6000 },
  { id: 'special.tether-coil', name: 'Tether Coil', desc: getSpecial('special.tether-coil')!.desc, makes: { kind: 'special', id: 'special.tether-coil' }, price: 6500 },
  { id: 'junk.humming-stone', name: 'Humming Stone', desc: 'Fished one out of the river. Hums a bit flat, but it hums.', makes: item('junk.humming-stone'), price: 750, consumable: true },
  { id: 'junk.compass-needle', name: 'Lost Compass Needle', desc: 'A drawer full of compasses and only one needle worth a thing. Go on.', makes: item('junk.compass-needle'), price: 600, consumable: true },
  { id: 'junk.gear-clump', name: 'Gear Clump', desc: 'I\u2019ve got a bin full of these. Help yourself, for a price.', makes: item('junk.gear-clump'), price: 30, consumable: true },
  { id: 'junk.bent-spring', name: 'Bent Spring', desc: 'Springs. Bent ones. I won\u2019t pretend they\u2019re good.', makes: item('junk.bent-spring'), price: 25, consumable: true },
];

/** Display name for a reward. */
export function rewardName(r: Reward) {
  if (r.kind === 'special') return getSpecial(r.id)?.name ?? r.id;
  if (r.kind === 'special-level') return `${getSpecial(r.id)?.name ?? r.id} ${SPECIAL_STAT_LABEL[r.stat]} +1`;
  return nameOf(r.id);
}

export function rewardDesc(r: Reward) {
  if (r.kind === 'special') return getSpecial(r.id)?.desc ?? '';
  if (r.kind === 'special-level') {
    const s = getSpecial(r.id);
    return s ? `Raises the ${s.name}\u2019 ${SPECIAL_STAT_LABEL[r.stat].toLowerCase()} by one level.` : '';
  }
  return getPart(r.id)?.desc ?? gearById.get(r.id)?.desc ?? junkById.get(r.id)?.blurb ?? STOCK.find((s) => s.id === r.id)?.desc ?? '';
}

/** Display name for any item id the shop knows about. */
export function nameOf(id: string) {
  return junkById.get(id)?.name ?? getPart(id)?.name ?? gearById.get(id)?.name ?? getSpecial(id)?.name ?? STOCK.find((s) => s.id === id)?.name ?? id;
}
