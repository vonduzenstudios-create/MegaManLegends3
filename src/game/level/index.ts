import * as THREE from 'three';
import type { Box, CollisionWorld } from '../../engine/collision';
import { batchStatic } from '../../engine/staticBatch';
import { mulberry32 } from '../../engine/noise';
import { model } from '../../engine/models';
import { BOUNDS, CRASH, MARKET, MARKET_HEIGHT, PATH_SAMPLES, RUIN, SPAWN, terrainHeight } from './layout';
import { buildGroundCover, buildTerrain, openGround } from './terrain';
import { buildMarket, FOUNTAIN_RADIUS, PLAZA_HALF, textTexture } from './market';
import { buildRuinEntrance } from './ruin';
import { fence } from './props';
import { buildSky } from './sky';
import { CITY_START_Z, WORLD } from './cityLayout';
import { buildCity } from './city';
import { DrawDistance } from '../../engine/drawDistance';

/** Past this distance city buildings are drawn as their simple stand-ins. */
const NEAR_DETAIL = 100;

export interface Level {
  spawn: THREE.Vector3;
  spawnYaw: number;
  canStart: THREE.Vector3;
  /** Where Bex waits, by the buggy. */
  companionSpot: THREE.Vector3;
  companionYaw: number;
  smokePoints: THREE.Vector3[];
  ruinDoorFront: THREE.Vector3;
  ruinDoor: {
    door: THREE.Group;
    core: THREE.Object3D;
    dark: THREE.Mesh;
    collider: Box;
  };
  fountainCenter: THREE.Vector3;
  update(dt: number, time: number): void;
  inMarket(p: THREE.Vector3): boolean;
  /** City district name at a spot, or null outside the city districts. */
  districtAt(p: THREE.Vector3): string | null;
  /** Hides far-off scenery; call with the camera position each frame. */
  drawDistance: DrawDistance;
  inFountain(p: THREE.Vector3): boolean;
}

export function buildLevel(scene: THREE.Scene, world: CollisionWorld): Level {
  scene.background = buildSky();
  scene.fog = new THREE.Fog(0xcfe9ff, 60, 210);
  world.groundHeight = terrainHeight;

  const rand = mulberry32(2026);
  const statics = new THREE.Group();
  const collide = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    world.addBox(new THREE.Vector3(x, y + h / 2, z), new THREE.Vector3(w, h, d));

  const drawDistance = new DrawDistance(230);
  const terrain = buildTerrain();
  scene.add(terrain);
  drawDistance.addMeshes(terrain);
  const cover = buildGroundCover();
  scene.add(cover.group);

  // Invisible walls round the world: the valley is a narrow strip, the city wide.
  const W = WORLD;
  const wall = (x0: number, z0: number, x1: number, z1: number) =>
    collide((x0 + x1) / 2, -20, (z0 + z1) / 2, Math.max(1, x1 - x0), 90, Math.max(1, z1 - z0));
  const neck = CITY_START_Z + 10;
  wall(BOUNDS.minX, BOUNDS.minZ, BOUNDS.minX, neck);
  wall(BOUNDS.maxX, BOUNDS.minZ, BOUNDS.maxX, neck);
  wall(BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX, BOUNDS.minZ);
  wall(W.minX, neck, BOUNDS.minX, neck);
  wall(BOUNDS.maxX, neck, W.maxX, neck);
  wall(W.minX, neck, W.minX, W.maxZ);
  wall(W.maxX, neck, W.maxX, W.maxZ);
  wall(W.minX, W.maxZ, W.maxX, W.maxZ);

  // --- Crash site --------------------------------------------------------
  // The Marigold is about 22 units long with its nose along local +Z.
  const ship = model('airship');
  const shipBase = new THREE.Vector3(CRASH.x - 8, terrainHeight(CRASH.x - 8, CRASH.y - 2) - 0.9, CRASH.y - 2);
  ship.position.copy(shipBase);
  ship.rotation.set(0.1, 0.55, -0.12, 'YXZ');
  statics.add(ship);
  ship.updateMatrixWorld(true);
  // Approximate the tilted hull with a row of boxes along its spine.
  for (let t = -9; t <= 9; t += 3) {
    const p = ship.localToWorld(new THREE.Vector3(0, 1.4, t));
    const w = t > 6 || t < -7 ? 4 : 6.5;
    collide(p.x, p.y - 2.5, p.z, w, 5.2, w);
  }
  for (const s of [-1, 1]) {
    const p = ship.localToWorld(new THREE.Vector3(s * 7.6, 1.6, -1.6));
    collide(p.x, p.y - 2, p.z, 2.4, 3.2, 2.4);
  }
  const smokePoints = [new THREE.Vector3(-7.6, 2.4, -1.5), new THREE.Vector3(-7.3, 2.2, -2.8)].map((p) => ship.localToWorld(p));

  // Debris thrown from the crash.
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const r = 9 + rand() * 6;
    const x = CRASH.x - 6 + Math.cos(a) * r;
    const z = CRASH.y - 2 + Math.sin(a) * r * 0.7;
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 4) continue;
    const panel = model(`debris${i % 3}`);
    panel.position.set(x, terrainHeight(x, z) - 0.03, z);
    panel.scale.setScalar(0.7 + rand() * 0.5);
    panel.rotation.set((rand() - 0.5) * 0.25, rand() * 6, (rand() - 0.5) * 0.25);
    statics.add(panel);
  }

  const car = model('buggy');
  const carPos = new THREE.Vector3(CRASH.x + 9, 0, CRASH.y + 1);
  carPos.y = terrainHeight(carPos.x, carPos.z);
  car.position.copy(carPos);
  car.rotation.y = -0.35;
  statics.add(car);
  collide(carPos.x, carPos.y, carPos.z, 3.2, 2.4, 4.4);

  const sign = model('sign');
  const signPos = new THREE.Vector3(SPAWN.x + 3.5, 0, SPAWN.z + 4);
  sign.position.set(signPos.x, terrainHeight(signPos.x, signPos.z), signPos.z);
  sign.rotation.y = Math.PI + 0.3;
  const signFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.4),
    new THREE.MeshBasicMaterial({ map: textTexture('MARKET  ↑', '#9a6238', '#fff0cf', 256, 90, false) }),
  );
  signFace.position.set(-0.02, 1.42, -0.145);
  signFace.rotation.y = Math.PI;
  sign.add(signFace);
  statics.add(sign);
  collide(sign.position.x, sign.position.y, sign.position.z, 0.3, 1.8, 0.3);

  // --- Scenery along the path --------------------------------------------
  const ruinClear = (x: number, z: number) => Math.hypot(x - RUIN.x - 4, z - RUIN.y) > 14;
  let trees = 0;
  for (let tries = 0; trees < 120 && tries < 4000; tries++) {
    const x = BOUNDS.minX + 4 + rand() * (BOUNDS.maxX - BOUNDS.minX - 8);
    const z = BOUNDS.minZ + 4 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 8);
    if (!openGround(x, z, 3) || !ruinClear(x, z)) continue;
    const s = 0.8 + rand() * 0.7;
    // Broadleaf woods down south, conifers on high ground, saffron trees near town.
    const roll = rand();
    const kind = z > 95 && roll < 0.55 ? 2 : roll < 0.7 - z * 0.002 ? (roll * 40) % 2 | 0 : 3 + ((roll * 40) % 2 | 0);
    const t = model(`tree${kind}`);
    t.scale.setScalar(s);
    const y = terrainHeight(x, z);
    t.position.set(x, y - 0.1, z);
    t.rotation.y = rand() * Math.PI * 2;
    statics.add(t);
    collide(x, y - 1, z, 0.6 * s, 3.5 * s, 0.6 * s);
    trees++;
  }
  let rocks = 0;
  for (let tries = 0; rocks < 45 && tries < 3000; tries++) {
    const x = BOUNDS.minX + 4 + rand() * (BOUNDS.maxX - BOUNDS.minX - 8);
    const z = BOUNDS.minZ + 4 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 8);
    if (!openGround(x, z, 1)) continue;
    const s = 0.4 + rand() * 1.3;
    const r = model(`rock${Math.floor(rand() * 3)}`);
    r.scale.setScalar(s * 0.95);
    const y = terrainHeight(x, z);
    r.position.set(x, y - s * 0.15, z);
    r.rotation.y = rand() * Math.PI * 2;
    statics.add(r);
    if (s > 0.8) collide(x, y - 1, z, s * 1.4, s * 0.6 + 1, s * 1.4);
    rocks++;
  }

  // Undergrowth you can run straight through.
  for (let n = 0, tries = 0; n < 150 && tries < 4000; tries++) {
    const x = BOUNDS.minX + 5 + rand() * (BOUNDS.maxX - BOUNDS.minX - 10);
    const z = BOUNDS.minZ + 5 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 10);
    if (!openGround(x, z, 0.4) || !ruinClear(x, z)) continue;
    const roll = rand();
    const b = model(roll < 0.4 ? 'fern' : roll < 0.65 ? 'bush0' : roll < 0.94 ? 'bush1' : 'log');
    b.position.set(x, terrainHeight(x, z) - 0.05, z);
    b.rotation.y = rand() * Math.PI * 2;
    b.scale.setScalar(0.8 + rand() * 0.6);
    statics.add(b);
    n++;
  }

  // Fences line the last stretch of path before the market.
  for (let i = 0; i < PATH_SAMPLES.length - 1; i += 6) {
    const a = PATH_SAMPLES[i];
    const b = PATH_SAMPLES[Math.min(i + 6, PATH_SAMPLES.length - 1)];
    if (a.y < 96 || b.y > 134) continue;
    const dir = new THREE.Vector2(b.x - a.x, b.y - a.y).normalize();
    const side = new THREE.Vector2(-dir.y, dir.x);
    for (const s of [-1, 1]) {
      const off = 4.2 * s;
      const p1 = new THREE.Vector3(a.x + side.x * off, 0, a.y + side.y * off);
      const p2 = new THREE.Vector3(b.x + side.x * off, 0, b.y + side.y * off);
      p1.y = terrainHeight(p1.x, p1.z);
      p2.y = terrainHeight(p2.x, p2.z);
      statics.add(fence(p1, p2));
    }
  }

  // --- Saffron Rise and the ruin -----------------------------------------
  const market = buildMarket(world);
  statics.add(market.scenery);
  const ruin = buildRuinEntrance(world);
  statics.add(ruin.scenery);

  // The ruin door moves and its emblem pulses, so it stays out of the batch.
  scene.add(ruin.door, ruin.dark);

  // Bake all other static scenery down to a handful of draw calls.
  const baked = batchStatic(statics, 32);
  scene.add(baked);
  drawDistance.addMeshes(baked);

  // --- The city north of Saffron Rise ------------------------------------
  // Buildings are drawn in full up close and as simple blocks further out.
  const city = buildCity(world);
  for (const part of city.parts) {
    const chunk = batchStatic(part.scenery, 32);
    scene.add(chunk);
    drawDistance.addMeshes(chunk, part.proxies ? { far: NEAR_DETAIL } : {});
    if (part.proxies) {
      const far = batchStatic(part.proxies, 32);
      scene.add(far);
      drawDistance.addMeshes(far, { near: NEAR_DETAIL });
    }
  }
  scene.add(city.moving);
  drawDistance.addMeshes(city.moving, { far: NEAR_DETAIL });
  scene.add(market.water, market.spray.group, market.flags);

  const fountainCenter = market.fountainCenter;
  return {
    spawn: new THREE.Vector3(SPAWN.x, terrainHeight(SPAWN.x, SPAWN.z), SPAWN.z),
    spawnYaw: 0,
    canStart: new THREE.Vector3(MARKET.x + 5, MARKET_HEIGHT, MARKET.y - 9),
    companionSpot: new THREE.Vector3(carPos.x - 2.2, terrainHeight(carPos.x - 2.2, carPos.z + 2.5), carPos.z + 2.5),
    companionYaw: -2.4,
    smokePoints,
    ruinDoorFront: ruin.doorFront,
    ruinDoor: { door: ruin.door, core: ruin.core, dark: ruin.dark, collider: ruin.doorBox },
    fountainCenter,
    update(dt, time) {
      market.spray.update(dt, time);
      city.update(dt, time);
      cover.wind.value = time;
      const pulse = 0.85 + Math.sin(time * 2.5) * 0.2;
      for (const m of ruin.emblem) m.color.setScalar(pulse);
      ruin.core.rotateY(dt * 1.5);
      ruin.ring.rotateZ(dt * 0.25);
    },
    inMarket(p) {
      return Math.abs(p.x - MARKET.x) < PLAZA_HALF + 6 && p.z > MARKET.y - PLAZA_HALF - 8 && p.z < MARKET.y + PLAZA_HALF + 6;
    },
    districtAt: (p) => city.areaAt(p),
    drawDistance,
    inFountain(p) {
      return Math.hypot(p.x - fountainCenter.x, p.z - fountainCenter.z) < FOUNTAIN_RADIUS - 0.1 && p.y < fountainCenter.y + 1.0;
    },
  };
}
