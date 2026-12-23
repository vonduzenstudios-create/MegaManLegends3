import type { PlayerRig } from './playerModel';
import { buildKitModel } from './kitModel';
import { buildZeroModel } from './zeroModel';

/** Kit is the hero. Zero, the previous one, is only reachable with ?hero=zero. */
export type CharacterId = 'kit' | 'zero';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  tagline: string;
  build: () => PlayerRig;
  runSpeed: number;
  jumpSpeed: number;
  maxLife: number;
  /** kick: a running kick. swing: an overhead tool swing (unused for now). */
  melee: 'kick' | 'swing';
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  kit: {
    id: 'kit',
    name: 'Kit Marrow',
    tagline: 'A rapid-fire arc gauntlet and a can-launching kick.',
    build: buildKitModel,
    runSpeed: 6.5,
    jumpSpeed: 10.5,
    maxLife: 100,
    melee: 'kick',
  },
  zero: {
    id: 'zero',
    name: 'Zero',
    tagline: 'Rapid arm-cannon fire and a can-launching kick.',
    build: buildZeroModel,
    runSpeed: 6.5,
    jumpSpeed: 10.5,
    maxLife: 100,
    melee: 'kick',
  },
};
