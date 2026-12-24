import * as THREE from 'three';
import { Input, type InputState } from './engine/input';
import { CollisionWorld } from './engine/collision';
import * as audio from './engine/audio';
import { setListener, setSpace, sfx, unlockAudio } from './engine/audio';
import { RenderPipeline } from './engine/render';
import { Music } from './engine/music';
import { Ambience } from './engine/ambience';
import { Player } from './game/player';
import { CameraRig } from './game/cameraRig';
import { Projectiles } from './game/projectiles';
import { Effects } from './game/effects';
import { Can } from './game/can';
import { buildLevel } from './game/level';
import { buildTownsfolk } from './game/townsfolk';
import { Npc, TALK_RANGE } from './game/npc';
import { Story, type Line } from './game/story';
import { bossTheme, marketTheme, ruinTheme } from './game/songs';
import { EnemyShots } from './game/combat';
import { Pickups } from './game/pickups';
import { type Enemy, type EnemyContext, Flyer, Hopper, Turret } from './game/enemies';
import { Boss, BOSS_NAME } from './game/boss';
import { buildRuinInterior, ORIGIN } from './game/level/ruinInterior';
import { buildUnderground, type Environment } from './game/underground';
import { RUIN } from './game/level/layout';
import { SPECIAL_MAX } from './game/player';
import { CHARACTERS, type CharacterId } from './game/characters';
import type { AnimState } from './game/playerModel';
import { Folk } from './game/folkModel';
import { loadCharacters, loadScenery, model, surroundings } from './engine/models';
import type { Kickable, Target } from './game/types';
import { game } from './game/state';
import { spareValue } from './game/weapons/catalogue';
import { GearMenu } from './game/ui/gearMenu';
import { RepairShop, SHOP_NAME } from './game/shop';
import { buildStorefront } from './game/shop/storefront';
import { MARKET, MARKET_HEIGHT } from './game/level/layout';
import { StreetLife } from './game/street';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
const render = new RenderPipeline(canvas, scene, camera);
const renderer = render.renderer;

// Lighting: soft sky fill plus a sun that casts shadows around the player.
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8a9a6a, 1.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -30;
sun.shadow.camera.right = sun.shadow.camera.top = 30;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 140;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
render.setSun(sun);
const SUN_OFFSET = new THREE.Vector3(30, 46, -14);
/** The title camera looks the other way, so the sun swings round to match. */
const TITLE_SUN = new THREE.Vector3(26, 40, 34);

// Everything below builds straight from the Blender models, so fetch them first.
await Promise.all([loadScenery(['crash', 'nature', 'town', 'city', 'ruin', 'gravens', 'items', 'sewer', 'street']), loadCharacters('kit'), loadCharacters('folk'), loadCharacters('streetfolk')]);
document.getElementById('loading')?.remove();

const world = new CollisionWorld();
const level = buildLevel(scene, world);
const ruin = buildRuinInterior(scene, world);

// Outdoors and underground share one scene; swap the sky, fog and light.
const fieldSky = { background: scene.background, fog: scene.fog };
const ruinSky = { background: new THREE.Color(0x07080d), fog: new THREE.Fog(0x0b0f1a, 14, 60) };
const runnelsSky = { background: new THREE.Color(0x0d0907), fog: new THREE.Fog(0x120d09, 18, 70) };
const shopSky = { background: new THREE.Color(0x1a120c), fog: new THREE.Fog(0x2a1c12, 10, 40) };
function setEnvironment(env: Environment | boolean, shop = false) {
  const kind: Environment = env === true ? 'ruin' : env === false ? 'field' : env;
  const inside = kind !== 'field';
  const drains = kind === 'runnels';
  const sky = shop ? shopSky : drains ? runnelsSky : inside ? ruinSky : fieldSky;
  scene.background = sky.background;
  scene.fog = sky.fog;
  hemi.color.set(drains ? 0xd8b48a : inside ? 0x8aa0c8 : 0xcfe8ff);
  hemi.groundColor.set(drains ? 0x30261c : inside ? 0x2a2430 : 0x8a9a6a);
  hemi.intensity = inside ? 1.7 : 1.55;
  sun.intensity = drains ? 1.2 : inside ? 1.5 : 2.2;
  surroundings.sky.value.set(drains ? 0xa8875a : inside ? 0x4f86a8 : 0x9fd4ff);
  surroundings.ground.value.set(drains ? 0x2e2418 : inside ? 0x2a2630 : 0x6f7f4c);
  surroundings.rim.value.set(drains ? 0xffcf8a : inside ? 0x7fe4ff : 0xdff1ff);
  if (shop) {
    // Warm lamplight and a dim sun leaking through the tin.
    hemi.color.set(0xffe0b0);
    hemi.groundColor.set(0x3a2818);
    hemi.intensity = 1.1;
    sun.intensity = 0.25;
    surroundings.sky.value.set(0xc8a070);
    surroundings.ground.value.set(0x3a2818);
    surroundings.rim.value.set(0xffd090);
  }
  render.setLook(shop ? 'shop' : drains ? 'sewer' : inside ? 'ruin' : 'field');
  setSpace(shop ? 'shop' : drains ? 'sewer' : inside ? 'ruin' : 'field');
}

const effects = new Effects(scene);
const targets: Target[] = [];
const kickables: Kickable[] = [];
const projectiles = new Projectiles(scene, world, effects, () => targets);

const shots = new EnemyShots(scene, world, effects);
const pickups = new Pickups(scene, world, effects);
// --- The Rattletrap repair shop and the junk lying around the world --------
const shop = new RepairShop({
  scene,
  world,
  effects,
  travel: (act) => travel(act),
  placePlayer(pos, yaw) {
    player!.place(pos, yaw);
    cam.yaw = yaw;
    cam.cut();
    setEnvironment(false, shop.interior.contains(pos));
  },
  player: () => player,
  openDialog: (name, lines, then) => openDialog(name, lines, null, then),
  showArea: (name) => showArea(name),
});
const junk = shop.junk;
// The shop's street front, on its plot in downtown.
const storefront = buildStorefront(world);
scene.add(storefront.group);
level.drawDistance.addMeshes(storefront.group);
level.smokePoints.push(storefront.smoke);
const SHOP_DOOR = storefront.door;
const SHOP_EXIT = storefront.exit;
const enemyCtx: EnemyContext = { scene, world, effects, shots, pickups, junk };
const enemies: Enemy[] = [
  ...ruin.spawns.hoppers.map((p) => new Hopper(enemyCtx, p)),
  ...ruin.spawns.turrets.map((p) => new Turret(enemyCtx, p)),
  ...ruin.spawns.flyers.map((p) => new Flyer(enemyCtx, p)),
];
targets.push(...enemies);
for (const p of ruin.healSpots) pickups.dropHealth(p.clone().setY(p.y + 0.4), 30, true);

// --- Below the city: the Runnels and the Undervault ------------------------
const under = buildUnderground(scene, world, enemyCtx, targets, {
  travel,
  place(pos, yaw) {
    player!.place(pos, yaw);
    cam.yaw = yaw;
    cam.cut();
  },
  setEnvironment,
  showArea,
  say: (title, lines) => openDialog(title, lines),
});

/**
 * Hand-placed junk to find. The city and ruin work add their own; these make
 * sure the jet skate parts and a first recipe are findable today.
 */
function placeJunk() {
  const ground = (x: number, z: number) => new THREE.Vector3(x, world.floorAt(x, z, 0.1, 200), z);
  // By the Marigold: a nozzle knocked off in the crash.
  junk.place(ground(-12, 10), 'junk.thruster-nozzle', 'crash.nozzle');
  junk.place(ground(7.5, 15), 'junk.bent-spring', 'crash.spring');
  junk.place(ground(-9, 58), 'junk.copper-snarl', 'path.copper');
  junk.place(ground(8, 104), 'junk.bent-spring', 'path.spring');
  // Saffron Rise.
  junk.place(new THREE.Vector3(MARKET.x - 17, MARKET_HEIGHT, MARKET.y - 18), 'junk.dented-kettle', 'market.kettle');
  junk.place(new THREE.Vector3(MARKET.x + 16, MARKET_HEIGHT, MARKET.y + 17), 'junk.cracked-lens', 'market.lens');
  junk.place(new THREE.Vector3(MARKET.x - 18, MARKET_HEIGHT, MARKET.y + 4), 'junk.music-box', 'market.musicbox');
  // Downtown, by the shop.
  junk.place(ground(4, 247), 'junk.sooty-cell', 'downtown.cell');
  junk.place(ground(-4, 268), 'junk.porcelain-shard', 'downtown.shard');
  // The ruin.
  const r = (x: number, z: number, y = 0) => new THREE.Vector3(ORIGIN.x + x, ORIGIN.y + y, ORIGIN.z + z);
  junk.place(r(-2.5, 12), 'junk.gear-clump', 'ruin.gear');
  junk.place(r(-11, 26), 'junk.roller-wheels', 'ruin.wheels');
  junk.place(r(11, 25), 'junk.sooty-cell', 'ruin.cell');
  junk.place(r(-1.5, 59), 'junk.humming-stone', 'ruin.stone');
  junk.place(r(5, 74), 'junk.brass-valve', 'ruin.valve');
}

// --- The boss -------------------------------------------------------------
const minions: Enemy[] = [];
let bossDefeated = false;
let coreItem: THREE.Group | null = null;
const boss = new Boss(enemyCtx, ruin.arenaCenter, {
  summon(pos) {
    const h = new Hopper(enemyCtx, pos);
    minions.push(h);
    enemies.push(h);
    targets.push(h);
  },
  minions: () => minions.filter((m) => m.alive).length,
  defeated(pos) {
    bossDefeated = true;
    for (const m of minions) if (m.alive) m.die();
    pickups.dropChits(pos.clone().setY(pos.y + 2), 1000);
    coreItem = buildCoreItem();
    coreItem.position.copy(pos).setY(pos.y + 1.3);
    scene.add(coreItem);
    ruin.setGate(false);
  },
});
targets.push(boss);

/** The Graven core: what you came down here for. */
function buildCoreItem() {
  const g = new THREE.Group();
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  g.add(model('graven_core'), model('graven_cage'), halo);
  return g;
}

// --- The sealed ruin door: shoot its crystal core to open it --------------
const door = level.ruinDoor;
door.door.updateMatrixWorld(true);
let doorOpen = false;
let doorSink = 0;
const doorCore = {
  center: door.core.getWorldPosition(new THREE.Vector3()),
  radius: 0.7,
  hp: 6,
  get alive() {
    return !doorOpen;
  },
  hit(damage: number) {
    if (doorOpen) return;
    this.hp -= damage;
    effects.burst(this.center, { color: 0x9fefff, count: 8, speed: 3 });
    if (this.hp <= 0) openDoor();
  },
};
targets.push(doorCore);
function openDoor(quiet = false) {
  if (doorOpen) return;
  doorOpen = true;
  game.setFlag('door.ruin');
  door.core.visible = false;
  world.removeBox(door.collider);
  if (quiet) {
    // Opened in an earlier session: already sunk into the floor.
    door.door.position.y -= 5.8;
    return;
  }
  effects.explosion(doorCore.center);
  sfx.explode();
  sfx.rumble();
  doorSink = 5.8;
  shake = 0.6;
  showArea('THE RUIN IS OPEN');
}

const can = new Can(world, level.canStart);
scene.add(can.group);
kickables.push(can);

// Traffic, passers-by and West Town's strays, built once every collider is in.
const street = new StreetLife(world);
scene.add(street.group);
const npcs: Npc[] = buildTownsfolk(world);
for (const n of npcs) scene.add(n.body.root);
const kid = npcs.find((n) => n.name === 'Kid');
// Bex waits by the Marigold once the game starts; the story owns what she says.
let companion: Npc | null = null;
const story = new Story({
  scene,
  world,
  play: (lines, then) => playScene(lines, then),
  busy: () => dialog !== null || shop.menuOpen || gear.open || transition !== null || mode !== 'play',
  bex: () => companion,
  bexSpot: level.companionSpot,
});
npcs.push(...story.npcs);

const input = new Input(canvas);
const cam = new CameraRig(camera, world);
// Keep the camera out of the boss's body.
cam.obstacles.push({
  center: boss.center,
  radius: 3.2,
  get active() {
    return boss.active;
  },
});
const music = new Music();
const ambience = new Ambience();

// --- HUD elements ---
const $ = (id: string) => document.getElementById(id)!;
const startEl = $('start');
const lockEl = $('lock-reticle');
const lifeEl = $('life-fill');
const promptEl = $('prompt');
const dialogEl = $('dialog');
const dialogName = $('dialog-name');
const dialogText = $('dialog-text');
const areaEl = $('area-name');
const selectEl = $('select');
const hudEl = $('hud');
const chitsEl = $('chits-count');
const specialEl = $('special');
const skatesEl = $('skates');
const skateKeyEl = skatesEl.querySelector('.skate-key')!;
const pipsEl = $('special-pips');
const specialNameEl = $('special-name');
const gear = new GearMenu(document.body);
const bossEl = $('boss');
const bossFill = $('boss-fill');
const overlayEl = $('overlay');
const fadeEl = $('fade');
$('boss-name').textContent = BOSS_NAME;
for (let i = 0; i < SPECIAL_MAX; i++) pipsEl.appendChild(document.createElement('i'));

canvas.addEventListener('mousedown', unlockAudio);
window.addEventListener('keydown', unlockAudio);
window.addEventListener('gamepadconnected', () => unlockAudio());

// --- Title screen -------------------------------------------------------
// The hero stands by the crash site and looks around until the player starts.
const PLAYER_ID: CharacterId = new URLSearchParams(location.search).get('hero') === 'zero' ? 'zero' : 'kit';
const preview = CHARACTERS[PLAYER_ID].build();
preview.root.position.set(level.spawn.x, world.groundHeight(level.spawn.x, level.spawn.z), level.spawn.z);
scene.add(preview.root);
{
  const card = $('card-hero');
  card.innerHTML = `<div class="name">${CHARACTERS[PLAYER_ID].name}</div><div class="tag">${CHARACTERS[PLAYER_ID].tagline}</div>`;
  card.classList.add('active');
  card.addEventListener('click', () => {
    unlockAudio();
    startGame();
  });
}

type Mode = 'select' | 'play' | 'gameover' | 'victory';
let mode: Mode = 'select';
hudEl.hidden = true;
let player: Player | null = null;

function startGame() {
  if (mode !== 'select') return;
  mode = 'play';
  scene.remove(preview.root);

  player = new Player({ world, projectiles, effects, targets, kickables }, CHARACTERS[PLAYER_ID]);
  player.place(level.spawn, level.spawnYaw);
  // Pick up where the last session left off (?newgame starts over).
  if (new URLSearchParams(location.search).has('newgame')) game.reset();
  else game.load();
  chestOpen = game.flag('chest.ruin.seekers') === true;
  // What an earlier session already did stays done: the door, the guardian.
  if (game.flag('door.ruin')) openDoor(true);
  if (game.flag('boss.vaultback')) {
    bossDefeated = true;
    boss.laidToRest();
  }
  shop.syncLife();
  placeJunk();
  // ?skates gives the Gale Skates without refining them, for testing.
  if (new URLSearchParams(location.search).has('skates') && !game.has('skates')) game.give('skates');
  scene.add(player.rig.root);
  cam.yaw = level.spawnYaw;

  // Bex stays behind with the ship.
  companion = new Npc(
    'Bex',
    new Folk('bex'),
    [],
    level.companionSpot,
    world,
    0,
    level.companionYaw,
  );
  npcs.push(companion);
  scene.add(companion.body.root);

  selectEl.hidden = true;
  hudEl.hidden = false;
  story.start();
}

// --- Dialogue -----------------------------------------------------------
let dialog: { name: string; lines: string[]; index: number; npc: Npc | null; then?: () => void; names?: string[] } | null = null;

/** A scene with a speaker per line (the story's conversations). */
function playScene(lines: Line[], then?: () => void) {
  openDialog('', lines.map((l) => l[1]), null, then);
  dialog!.names = lines.map((l) => l[0]);
  showLine();
}

function openDialog(name: string, lines: string[], npc: Npc | null = null, then?: () => void) {
  dialog = { name, lines, index: 0, npc, then };
  dialogEl.hidden = false;
  showLine();
}
function showLine() {
  if (!dialog) return;
  dialogName.textContent = dialog.names ? dialog.names[dialog.index] : dialog.name;
  dialogName.hidden = !dialogName.textContent;
  dialogText.textContent = dialog.lines[dialog.index];
  sfx.talk();
}
function advanceDialog() {
  if (!dialog) return;
  dialog.index++;
  if (dialog.index >= dialog.lines.length) {
    const then = dialog.then;
    dialog = null;
    dialogEl.hidden = true;
    then?.();
  } else showLine();
}

const RUIN_LINES = [
  "A massive stone door, carved with glowing rings. It doesn't budge an inch.",
  'The crystal in the middle hums faintly. Maybe a few arc shots would wake it up.',
];
let chestOpen = false;
function openChest() {
  if (!player || chestOpen) return;
  chestOpen = true;
  game.setFlag('chest.ruin.seekers');
  game.unlockSpecial('special.twin-seekers');
  game.equipSpecial('special.twin-seekers');
  game.give('part.long-barrel');
  player.specialAmmo = player.specialMax;
  sfx.chest();
  effects.burst(ruin.chestSpot.clone().setY(ruin.chestSpot.y + 0.8), { color: 0xffe14a, count: 20, speed: 4, gravity: 0 });
  openDialog('Got the Twin Seekers!', [
    'A shoulder-mounted launcher that fires two homing missiles at once.',
    'Press Q, middle click or RB to fire. Ammo recharges over time, and lock-on picks the target.',
    'Under it, wrapped in oilcloth: a Long Barrel gauntlet part. Press Tab or View to fit it. Shots fly farther, but hit a little softer.',
  ]);
}

function nearestInteraction(p: THREE.Vector3) {
  let best: { label: string; act: () => void } | null = null;
  let bestDist = TALK_RANGE;
  for (const n of npcs) {
    const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
    if (d < bestDist && Math.abs(n.pos.y - p.y) < 1.5) {
      bestDist = d;
      best = {
        label: `Talk to ${n.name}`,
        act: () => {
          if (!story.talk(n)) openDialog(n.name, n.lines, n);
          else if (dialog) dialog.npc = n;
        },
      };
    }
  }
  if (!doorOpen && p.distanceTo(level.ruinDoorFront) < 3.2) best = { label: 'Inspect the door', act: () => openDialog('Ruin door', RUIN_LINES) };
  if (!chestOpen && p.distanceTo(ruin.chestSpot) < 2.2) best = { label: 'Open the chest', act: openChest };
  if (Math.hypot(p.x - SHOP_DOOR.x, p.z - SHOP_DOOR.z) < 2.4 && Math.abs(p.y - SHOP_DOOR.y) < 1.5)
    best = { label: 'Enter the Rattletrap', act: () => shop.enter(SHOP_EXIT) };
  const inShop = shop.interaction(p);
  if (inShop) best = inShop;
  if (!best) best = street.interaction(p, openDialog);
  return under.interaction(p) ?? best;
}

// --- Area names and the can-in-fountain challenge -------------------------
let areaTimer = 0;
let lastArea = '';
function showArea(name: string) {
  areaEl.textContent = name;
  areaEl.classList.add('show');
  areaTimer = 3;
}

let canResetTimer = 0;
let canScored = false;

// --- Travel between the surface and the ruin ------------------------------
let transition: { t: number; done: boolean; act: () => void } | null = null;
function travel(act: () => void) {
  if (!transition) transition = { t: 0, done: false, act };
}
function enterRuin() {
  travel(() => {
    player!.place(ruin.entry, ruin.entryYaw);
    cam.yaw = ruin.entryYaw;
    cam.cut();
    setEnvironment(true);
  });
}
function leaveRuin() {
  travel(() => {
    player!.place(level.ruinDoorFront.clone().setY(level.ruinDoorFront.y - 0.8), Math.PI / 2);
    cam.yaw = Math.PI / 2;
    cam.cut();
    setEnvironment(false);
  });
}

// --- Game over and victory -------------------------------------------------
let reachedCheckpoint = false;
let deathTimer = 0;
let playTime = 0;
function showOverlay(title: string, text: string, hint: string, lost: boolean) {
  overlayEl.hidden = false;
  overlayEl.classList.toggle('lost', lost);
  $('overlay-title').textContent = title;
  $('overlay-text').textContent = text;
  $('overlay-hint').textContent = hint;
  if (document.pointerLockElement) document.exitPointerLock();
}
function retry() {
  const p = player!;
  overlayEl.hidden = true;
  mode = 'play';
  shots.clear();
  pickups.clearDrops();
  junk.clearDrops();
  for (const m of minions) if (m.alive) m.despawn();
  if (!bossDefeated) {
    boss.reset();
    ruin.setGate(false);
  }
  const died = p.pos.clone();
  p.revive();
  const below = under.respawn(died);
  if (below) {
    p.place(below.pos, below.yaw);
    cam.yaw = below.yaw;
  } else if (ruin.contains(died)) {
    p.place(reachedCheckpoint ? ruin.checkpoint : ruin.entry, 0);
    cam.yaw = 0;
  } else {
    // Fell on the surface: get up where you fell, or back at the Marigold if that's nowhere.
    const floor = world.floorAt(died.x, died.z, 0.1, died.y + 2);
    const safe = Number.isFinite(floor) && floor > -50;
    p.place(safe ? new THREE.Vector3(died.x, floor, died.z) : level.spawn, safe ? cam.yaw : level.spawnYaw);
    if (!safe) cam.yaw = level.spawnYaw;
  }
  cam.cut();
}
function collectCore() {
  scene.remove(coreItem!);
  coreItem = null;
  sfx.victory();
  mode = 'victory';
  const found: string[] = [];
  if (!game.flag('boss.vaultback')) {
    game.setFlag('boss.vaultback');
    if (!game.hasSpecial('special.kiln-mortar')) {
      game.unlockSpecial('special.kiln-mortar');
      found.push('the Kiln Mortar');
    }
    if (game.has('part.lodestar-core')) {
      const chits = spareValue('part.lodestar-core');
      game.addChits(chits);
      found.push(`a spare Lodestar Core, worth ${chits} Chits`);
    } else {
      game.give('part.lodestar-core');
      found.push('a Lodestar Core part');
    }
  }
  const mins = Math.floor(playTime / 60);
  const secs = Math.floor(playTime % 60).toString().padStart(2, '0');
  const loot = found.length ? `\n\nFound in the core housing: ${found.join(' and ')}. Press R to switch specials, Tab to fit parts.` : '';
  showOverlay(
    'GRAVEN CORE RECOVERED',
    `${story.coreFound()}\n\nChits collected: ${pickups.chits}   ·   Time: ${mins}:${secs}${loot}`,
    'Press Enter / A to keep exploring',
    false,
  );
}
overlayEl.addEventListener('click', () => {
  if (mode === 'gameover') retry();
  else if (mode === 'victory') {
    overlayEl.hidden = true;
    mode = 'play';
  }
});

// --- HUD ------------------------------------------------------------------
let shake = 0;
function updateHud() {
  if (!player) return;
  startEl.hidden = gear.open || input.pointerLocked || input.gamepadConnected || dialog !== null || story.blocking || mode !== 'play';
  lifeEl.style.width = `${(player.life / player.maxLife) * 100}%`;
  chitsEl.textContent = String(pickups.chits);
  const special = player.special;
  specialEl.hidden = !special;
  if (special) {
    specialNameEl.textContent = special.name.toUpperCase() + (game.specials.length > 1 ? '  ⟳R' : '');
    const max = player.specialMax;
    pipsEl.childNodes.forEach((n, i) => {
      const el = n as HTMLElement;
      el.style.display = i < max ? '' : 'none';
      el.classList.toggle('on', i < player!.specialAmmo);
    });
  }
  skatesEl.hidden = !player.hasSkates;
  skatesEl.classList.toggle('on', player.skating);
  skateKeyEl.textContent = input.gamepadConnected ? 'L3' : 'C';
  story.update(player.pos, cam.forward, mode === 'play' && !gear.open && !shop.menuOpen && !boss.active);
  bossEl.hidden = !boss.active;
  bossFill.style.width = `${(boss.hp / boss.maxHp) * 100}%`;
  if (player.lockTarget) {
    const p = player.lockTarget.center.clone().project(camera);
    lockEl.style.display = p.z < 1 ? 'block' : 'none';
    lockEl.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
    lockEl.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  } else {
    lockEl.style.display = 'none';
  }
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  render.setSize(w, h);
}
window.addEventListener('resize', resize);
resize();

// --- Main loop: variable frame time split into small physics steps ---
const MAX_STEP = 1 / 120;
let last = performance.now();
let time = 0;
let smokeTimer = 0;
let rawConfirm = false;
const idle: Partial<InputState> = {
  moveX: 0,
  moveY: 0,
  jump: false,
  jumpHeld: false,
  fire: false,
  firePressed: false,
  kick: false,
  special: false,
  cycleSpecial: false,
  skate: false,
  lockOn: false,
};

// Standing still on the title screen; clip-driven rigs idle and look around.
const TITLE_ANIM: AnimState = {
  speed: 0,
  vel: new THREE.Vector3(),
  yawRate: 0,
  grounded: true,
  justJumped: false,
  landingSpeed: 0,
  kick: -1,
  aiming: false,
  hurt: false,
  dead: false,
  lookDir: null,
};

function updateSelect(state: InputState, elapsed: number) {
  if (state.confirm) startGame();
  preview.drive?.(TITLE_ANIM, elapsed);
  const k = Math.min(1, elapsed * 8);
  preview.root.rotation.y = Math.sin(time * 1.5) * 0.3;
  preview.armR.rotation.x = THREE.MathUtils.lerp(preview.armR.rotation.x, -2.7 + Math.sin(time * 8) * 0.25, k);
  preview.armR.rotation.z = 0.3;
  preview.armL.rotation.z = 0.12;
  // Camera looks south at the hero, who faces north toward it.
  const focus = level.spawn.clone().add(new THREE.Vector3(0, 0.9, 0));
  camera.position.set(focus.x + Math.sin(time * 0.2) * 0.3, focus.y + 0.3, focus.z + 4.6);
  camera.lookAt(focus);
}

function updatePlay(state: InputState, elapsed: number) {
  const p = player!;
  if (mode !== 'play' || transition || shop.menuOpen) state = { ...state, ...idle, talk: false, confirm: false, lookX: 0, lookY: 0 };
  if (mode === 'play') playTime += elapsed;
  // Gear menu pauses the game.
  if (gear.open) {
    gear.update(state);
    promptEl.style.display = 'none';
    return;
  }
  if (state.menu && mode === 'play' && !dialog && !transition && !shop.menuOpen) {
    gear.show();
    return;
  }
  if (story.blocking) {
    promptEl.style.display = 'none';
    if (state.talk || state.confirm || state.firePressed) story.advance();
    state = { ...state, ...idle, talk: false, confirm: false, lookX: 0, lookY: 0 };
  } else if (shop.menuOpen) promptEl.style.display = 'none';
  else if (dialog && (state.talk || state.confirm || state.firePressed)) advanceDialog();
  else {
    const interaction = nearestInteraction(p.pos);
    promptEl.style.display = interaction ? 'block' : 'none';
    if (interaction) promptEl.textContent = `F / Y  ${interaction.label}`;
    if (interaction && state.talk) interaction.act();
  }
  if (dialog) promptEl.style.display = 'none';

  const inRuin = ruin.contains(p.pos);
  const steps = Math.max(1, Math.ceil(elapsed / MAX_STEP));
  const dt = elapsed / steps;
  for (let i = 0; i < steps; i++) {
    let stepInput: InputState = i === 0 ? state : { ...state, lookX: 0, lookY: 0, jump: false, kick: false, firePressed: false, special: false, cycleSpecial: false, menu: false, skate: false };
    if (dialog) stepInput = { ...stepInput, ...idle };
    cam.update(dt, stepInput, p.pos, p.lockTarget, p.skateCam);
    p.update(dt, stepInput, cam.yaw, cam.forward, cam.aimPoint());
    can.nudge(p.pos, p.vel);
    can.update(dt);
    for (const n of npcs) {
      n.update(dt, p.pos, dialog?.npc === n);
      // Keep the player from walking through people.
      const dx = p.pos.x - n.pos.x;
      const dz = p.pos.z - n.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.7 && d > 1e-4 && Math.abs(p.pos.y - n.pos.y) < 1.2) {
        p.pos.x = n.pos.x + (dx / d) * 0.7;
        p.pos.z = n.pos.z + (dz / d) * 0.7;
      }
    }
    if (inRuin) {
      for (const e of enemies) e.update(dt, p);
      boss.update(dt, p);
      shots.update(dt, p);
    } else if (under.contains(p.pos)) {
      under.step(dt, p);
      shots.update(dt, p);
    }
    street.step(dt, p, dialog?.npc ?? null);
    pickups.update(dt, p, time);
    shop.update(dt, time + i * dt);
    projectiles.update(dt);
    effects.update(dt);
  }
  shake = Math.max(shake, boss.shake, render.shake);
  boss.shake = 0;
  render.shake = 0;
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.5;
    camera.position.y += (Math.random() - 0.5) * shake * 0.5;
    shake = Math.max(0, shake - elapsed * 2.5);
  }

  // --- The ruin: door, travel, boss fight, death -------------------------
  if (doorSink > 0) {
    const d = Math.min(doorSink, elapsed * 2.4);
    doorSink -= d;
    door.door.position.y -= d;
    if (Math.random() < 0.5) effects.dust(new THREE.Vector3(RUIN.x + 0.9, level.ruinDoorFront.y - 0.8, RUIN.y + (Math.random() - 0.5) * 4), 2);
    shake = Math.max(shake, 0.15);
  }
  if (mode === 'play' && !inRuin && doorOpen && doorSink <= 0 && p.pos.x < level.ruinDoorFront.x - 1.3 && Math.abs(p.pos.z - level.ruinDoorFront.z) < 2) {
    enterRuin();
  }
  if (mode === 'play' && ruin.atExit(p.pos)) leaveRuin();
  if (inRuin && p.pos.z - ORIGIN.z > 70) reachedCheckpoint = true;
  if (mode === 'play' && !bossDefeated && boss.state === 'dormant' && ruin.inArena(p.pos)) {
    ruin.setGate(true);
    boss.start();
    showArea('GUARDIAN CHAMBER');
  }
  if (coreItem) {
    coreItem.rotation.y += elapsed * 2;
    coreItem.position.y += Math.sin(time * 3) * 0.004;
    if (mode === 'play' && coreItem.position.distanceTo(p.pos.clone().setY(p.pos.y + 0.8)) < 1.4) collectCore();
  }
  if (mode === 'play' && p.dead) {
    deathTimer += elapsed;
    if (deathTimer > 1.4) {
      mode = 'gameover';
      deathTimer = 0;
      p.lockTarget = null;
      effects.explosion(p.head);
      showOverlay('GAME OVER', 'The Gravens got the better of you this time.', 'Press Enter / A to try again', true);
    }
  }
  if (mode === 'gameover' && rawConfirm) retry();
  else if (mode === 'victory' && rawConfirm) {
    overlayEl.hidden = true;
    mode = 'play';
  }

  // Can challenge: kick it into the fountain.
  if (!canScored && level.inFountain(can.center)) {
    canScored = true;
    canResetTimer = 2.5;
    effects.burst(can.center, { color: 0x9fe0ff, count: 24, speed: 5, size: 0.12, life: 0.7, gravity: -8 });
    sfx.canHit();
    showArea('NICE SHOT!');
    if (kid) kid.lines.splice(0, kid.lines.length, 'WHOA! Right in the fountain!', "Okay, okay. You're way better at this than me.");
  }
  if (canResetTimer > 0) {
    canResetTimer -= elapsed;
    if (canResetTimer <= 0) {
      can.reset(level.canStart);
      canScored = false;
    }
  }
  // Fell out of the world somehow? Put it back in town.
  if (can.center.y < -20) can.reset(level.canStart);

  // Area names, music and ambience.
  const inMarket = level.inMarket(p.pos);
  const nearRuin = p.pos.distanceTo(level.ruinDoorFront) < 14;
  under.frame(elapsed, time, p);
  const below = under.area(p.pos);
  const inShop = shop.inside;
  street.setActive(!inRuin && !inShop && !below);
  const district = inRuin || inShop || below ? null : level.districtAt(p.pos);
  const area = below ?? (inShop
    ? SHOP_NAME
    : inRuin
    ? 'ANCIENT RUIN'
    : district
      ? district
      : p.pos.z > 196 || Math.abs(p.pos.x) > 40
        ? 'CITY OUTSKIRTS'
        : inMarket
      ? 'SAFFRON RISE'
      : nearRuin
        ? 'RUIN ENTRANCE'
        : p.pos.z < 30
          ? 'CRASH SITE'
          : 'SOUTH FIELD PATH');
  if (area !== lastArea) {
    if (lastArea && !inShop) showArea(area);
    lastArea = area;
  }
  const belowSong = under.music(p.pos);
  if (inRuin) render.setLook(boss.active ? 'boss' : 'ruin');
  music.play(belowSong ? belowSong : inRuin ? (boss.active ? bossTheme : mode === 'victory' ? null : ruinTheme) : inMarket || inShop ? marketTheme : null);
  ambience.update(inRuin || inShop || belowSong ? 0 : inMarket ? 0.25 : 1);

  sun.position.copy(p.pos).add(SUN_OFFSET);
  sun.target.position.copy(p.pos);
}

function frame(now: number) {
  // rAF timestamps can trail performance.now() on the first frame; never step backwards.
  const elapsed = THREE.MathUtils.clamp((now - last) / 1000, 0, 1 / 20);
  last = now;
  time += elapsed;

  const state = input.poll(elapsed);
  rawConfirm = state.confirm;
  if (mode === 'select') {
    updateSelect(state, elapsed);
    effects.update(elapsed);
    sun.position.copy(level.spawn).add(TITLE_SUN);
    sun.target.position.copy(level.spawn);
  } else updatePlay(state, elapsed);

  level.update(elapsed, time);
  ruin.update(elapsed, time);
  if (chestOpen) ruin.chestLid.rotation.x = THREE.MathUtils.lerp(ruin.chestLid.rotation.x, -1.9, Math.min(1, elapsed * 6));
  if (transition) {
    transition.t += elapsed;
    if (!transition.done && transition.t >= 0.35) {
      transition.done = true;
      transition.act();
    }
    fadeEl.style.opacity = String(transition.t < 0.35 ? transition.t / 0.35 : Math.max(0, 1 - (transition.t - 0.35) / 0.45));
    if (transition.t > 0.8) transition = null;
  }
  music.update();
  smokeTimer -= elapsed;
  if (smokeTimer <= 0) {
    smokeTimer = 0.09;
    for (const s of level.smokePoints) effects.smoke(s);
  }

  if (areaTimer > 0) {
    areaTimer -= elapsed;
    if (areaTimer <= 0) areaEl.classList.remove('show');
  }

  updateHud();
  level.drawDistance.update(camera.position);
  street.frame(camera);
  camera.updateMatrixWorld();
  setListener(camera);
  render.render(elapsed);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for poking at things from the dev console and tests.
Object.assign(window, {
  game: {
    scene,
    get player() {
      return player;
    },
    can,
    npcs,
    world,
    input,
    cam,
    level,
    street,
    renderer,
    render,
    effects,
    audio,
    startGame,
    advanceDialog,
    ruin,
    under,
    music,
    boss,
    enemies,
    pickups,
    shop,
    openDoor,
    enterRuin,
    gear,
    state: game,
    story,
    retry,
    get mode() {
      return mode;
    },
    get time() {
      return time;
    },
  },
});
