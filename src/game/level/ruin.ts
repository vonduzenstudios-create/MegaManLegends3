import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { model, ownGlow } from '../../engine/models';
import { RUIN, terrainHeight } from './layout';

/** Leftover columns on the approach: distance out from the door, sideways offset, height. */
const COLUMNS: [number, number, number][] = [
  [8, 6.5, 3.2],
  [8, -6.5, 2.1],
  [12, 7, 1.4],
];

/**
 * The sealed ruin entrance, cut into the hillside west of the path.
 * The facade faces east (+X). Returns the static scenery, the moving door
 * (with its glowing ring and core), its collider and the spot in front of it.
 */
export function buildRuinEntrance(world: CollisionWorld) {
  const scenery = new THREE.Group();
  const base = terrainHeight(RUIN.x + 3, RUIN.y) - 0.2;
  const origin = new THREE.Vector3(RUIN.x, base, RUIN.y);

  const facade = model('ruin_facade');
  facade.position.copy(origin);
  facade.rotation.y = Math.PI / 2;
  scenery.add(facade);

  // Darkness behind the door, revealed once it sinks into the floor.
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 5.4), new THREE.MeshBasicMaterial({ color: 0x05060a }));
  dark.rotation.y = Math.PI / 2;
  dark.position.set(RUIN.x - 0.05, base + 3.1, RUIN.y);

  // The sealed door carries a glowing emblem. It is kept out of the static
  // batch because it moves.
  const door = new THREE.Group();
  door.position.copy(origin);
  door.rotation.y = Math.PI / 2;
  const ring = model('ruin_ring');
  ring.position.set(0, 3.2, 0.62);
  const core = model('ruin_core');
  core.position.set(0, 3.2, 0.72);
  door.add(model('ruin_door'), ring, core);
  const emblem = [ownGlow(ring), ownGlow(core)];

  const place = (name: string, x: number, z: number, turn: number, scale = 1) => {
    const m = model(name);
    m.position.set(RUIN.x + x, terrainHeight(RUIN.x + x, RUIN.y + z), RUIN.y + z);
    m.rotation.y = turn;
    m.scale.setScalar(scale);
    scenery.add(m);
    return m.position.y;
  };
  place('ruin_rubble0', 4.5, 6.2, 0.3, 1.5);
  place('ruin_rubble1', 5.5, -5.6, 0.8, 1.2);
  place('ruin_rubble0', 3.2, -7.4, 2.1, 1.7);
  place('ruin_rubble1', 7.2, 3.9, 1.2);

  // Colliders (world space; the facade is axis-aligned).
  const add = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    world.addBox(new THREE.Vector3(RUIN.x + x, base + y + h / 2, RUIN.y + z), new THREE.Vector3(w, h, d));
  add(0, -2, 3.3, 2.2, 9, 2.2);
  add(0, -2, -3.3, 2.2, 9, 2.2);
  add(-1.2, -2, 0, 3, 10, 4.4);
  // Wing walls running back into the hill.
  for (const s of [-1, 1]) add(-1, -2, s * 6.4, 1.7, 5.5, 4.1);
  const doorBox = add(0.3, 0, 0, 0.6, 5.8, 4.2);
  for (let i = 0; i < 3; i++) add(4.4 - i, 0, 0, 1, 0.3 * (i + 1), 5);
  add(1.8, 0, 0, 6, 0.4, 9);
  COLUMNS.forEach(([x, z, h], i) => {
    const y = place(`ruin_col${i}`, x, z, i * 0.7) - base;
    add(x, y - 1, z, 1.2, h + 1, 1.2);
  });

  const doorFront = new THREE.Vector3(RUIN.x + 2.5, base + 1.3, RUIN.y);
  return { scenery, door, ring, core, emblem, dark, doorBox, doorFront };
}
