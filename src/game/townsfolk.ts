import * as THREE from 'three';
import type { CollisionWorld } from '../engine/collision';
import { MARKET, MARKET_GATE_Z, MARKET_HEIGHT } from './level/layout';
import { Folk, type FolkId } from './folkModel';
import { Npc } from './npc';

interface Resident {
  name: string;
  look: FolkId;
  height?: number;
  /** Offset from the plaza centre. */
  at: [number, number];
  yaw: number;
  wander: number;
  lines: string[];
}

const RESIDENTS: Resident[] = [
  {
    name: 'Pear Seller',
    look: 'vendor',
    at: [-6, 10.8],
    yaw: Math.PI,
    wander: 0,
    lines: ['Sunpears! Crisp, sweet and picked this morning.', "They only turn this gold up here on the Rise. Something in the old stone, my gran used to say."],
  },
  {
    name: 'Kid',
    look: 'kid', height: 0.8,
    at: [7, -6],
    yaw: 0,
    wander: 2.5,
    lines: ["See that can? Bet you can't kick it into the fountain!"],
  },
  {
    name: 'Parts Dealer',
    look: 'dealer',
    at: [19, 10],
    yaw: -Math.PI / 2,
    wander: 0,
    lines: [
      "An airship engine? You'd need a Graven core to rebuild one of those.",
      "There's supposed to be a big one deep in the old ruin by the gate. Nobody's opened that door in years.",
    ],
  },
  {
    name: 'Old Man',
    look: 'elder',
    at: [-6.6, -5.4],
    yaw: Math.PI / 4,
    wander: 0,
    lines: ['A ship came down in the south field this morning.', 'Shook my teacup right off the table, it did.'],
  },
  {
    name: 'Gate Guard',
    look: 'guard',
    at: [2.6, MARKET_GATE_Z - MARKET.y + 2.2],
    yaw: Math.PI,
    wander: 0,
    lines: [
      'Welcome to Saffron Rise!',
      'That ruin door to the west of the gate is sealed tight. Something big moves around down there at night.',
    ],
  },
  {
    name: 'Baker',
    look: 'baker',
    at: [5.5, 15],
    yaw: Math.PI,
    wander: 2,
    lines: ['The crocus on the fountain was cast by my grandfather.', 'He was a terrible metalworker, but we love it anyway.'],
  },
  {
    name: 'Traveler',
    look: 'traveler',
    at: [-12, -2],
    yaw: Math.PI / 2,
    wander: 4,
    lines: ['I came here for the pears and stayed for the music.', "Someone's always playing that tune."],
  },
];

export function buildTownsfolk(world: CollisionWorld) {
  return RESIDENTS.map(
    (r) =>
      new Npc(
        r.name,
        new Folk(r.look, r.height),
        [...r.lines],
        new THREE.Vector3(MARKET.x + r.at[0], MARKET_HEIGHT, MARKET.y + r.at[1]),
        world,
        r.wander,
        r.yaw,
      ),
  );
}
