import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { mulberry32 } from '../../engine/noise';
import { batchStatic } from '../../engine/staticBatch';
import { toon } from '../../engine/toon';
import { JUNK } from './catalog';
import { junkMesh } from './junkMesh';

/**
 * The Rattletrap: Dobbin Wick's repair shop. A single room built in code,
 * patched together from mismatched sheet metal, far west of the overworld
 * (the ruin sits far east) so neither can ever see the other.
 *
 * It's self-contained: whoever owns the street just needs a door that calls
 * `enter`, and gets told where to put the player back on the way out.
 * Local coordinates: the door is at the south wall (−Z), the counter north.
 */
export const SHOP_ORIGIN = new THREE.Vector3(-1000, 0, 0);
export const SHOP_NAME = 'THE RATTLETRAP';

const W = 14;
const D = 11;
const H = 5;

export interface ShopInterior {
  readonly entry: THREE.Vector3;
  readonly entryYaw: number;
  /** Where the keeper stands, behind the counter. */
  readonly keeperSpot: THREE.Vector3;
  readonly keeperYaw: number;
  /** Stand here and talk to buy or sell. */
  readonly counterFront: THREE.Vector3;
  /** Stand here to refine junk. */
  readonly benchFront: THREE.Vector3;
  contains(p: THREE.Vector3): boolean;
  atExit(p: THREE.Vector3): boolean;
  /** A burst of sparks and a clank from the press, for finished refining. */
  hammer(): void;
  update(dt: number, time: number): void;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

/** Corrugated sheet metal: stripes, streaks of rust, a few rivets. */
function corrugated(base: string, rust: string, seed: number) {
  const rand = mulberry32(seed);
  return canvasTexture(256, 256, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      const grad = g.createLinearGradient(x, 0, x + 16, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0.16)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.22)');
      g.fillStyle = grad;
      g.fillRect(x, 0, 16, 256);
    }
    for (let i = 0; i < 14; i++) {
      g.fillStyle = rust;
      g.globalAlpha = 0.15 + rand() * 0.35;
      const x = rand() * 256;
      const len = 30 + rand() * 140;
      g.fillRect(x, rand() * 80, 3 + rand() * 9, len);
    }
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(30,20,15,0.7)';
    for (let x = 8; x < 256; x += 32) {
      g.beginPath();
      g.arc(x, 10, 2.5, 0, Math.PI * 2);
      g.arc(x, 246, 2.5, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function planks() {
  const rand = mulberry32(7);
  return canvasTexture(
    256,
    256,
    (g) => {
      for (let y = 0; y < 256; y += 32) {
        const tone = 90 + rand() * 40;
        g.fillStyle = `rgb(${tone + 30},${tone * 0.72},${tone * 0.45})`;
        g.fillRect(0, y, 256, 32);
        g.fillStyle = 'rgba(40,22,10,0.8)';
        g.fillRect(0, y, 256, 2);
        const seam = rand() * 256;
        g.fillRect(seam, y, 2, 32);
        g.strokeStyle = 'rgba(60,35,15,0.25)';
        for (let k = 0; k < 4; k++) {
          g.beginPath();
          const yy = y + 6 + rand() * 20;
          g.moveTo(0, yy);
          g.bezierCurveTo(80, yy + rand() * 6 - 3, 170, yy + rand() * 6 - 3, 256, yy);
          g.stroke();
        }
      }
      // Oil stains.
      for (let i = 0; i < 5; i++) {
        g.fillStyle = 'rgba(20,15,10,0.18)';
        g.beginPath();
        g.ellipse(rand() * 256, rand() * 256, 10 + rand() * 30, 8 + rand() * 20, rand() * 3, 0, Math.PI * 2);
        g.fill();
      }
    },
    [3, 2.5],
  );
}

function signTexture() {
  return canvasTexture(512, 160, (g) => {
    g.fillStyle = '#2d2a26';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#e8c070';
    g.lineWidth = 8;
    g.strokeRect(10, 10, 492, 140);
    g.fillStyle = '#ffcf5a';
    g.font = 'bold 64px "Trebuchet MS", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save();
    g.translate(256, 66);
    g.rotate(-0.03);
    g.fillText('RATTLETRAP', 0, 0);
    g.restore();
    g.font = 'bold 26px "Trebuchet MS", system-ui, sans-serif';
    g.fillStyle = '#e8e0d0';
    g.fillText('REPAIRS \u00b7 PARTS \u00b7 NO REFUNDS', 256, 122);
  });
}

function noticeTexture() {
  return canvasTexture(256, 320, (g) => {
    g.fillStyle = '#efe4c4';
    g.fillRect(0, 0, 256, 320);
    g.fillStyle = '#4a3a2a';
    g.font = 'bold 30px "Trebuchet MS", system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('BRING ME', 128, 50);
    g.fillText('YOUR JUNK', 128, 86);
    g.font = '20px "Trebuchet MS", system-ui, sans-serif';
    const lines = ['Springs, gears, wire,', 'lenses, kettles,', 'anything that rattles.', '', 'I turn it into', 'something useful.', '', '- D. Wick'];
    lines.forEach((l, i) => g.fillText(l, 128, 130 + i * 24));
  });
}

export function buildShopInterior(scene: THREE.Scene, world: CollisionWorld): ShopInterior {
  const O = SHOP_ORIGIN;
  const statics = new THREE.Group();
  const outside = world.groundHeight;
  world.groundHeight = (x, z) => (x < -500 ? O.y : outside(x, z));

  const at = (x: number, y: number, z: number) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);
  const collide = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    world.addBox(at(x, y + h / 2, z), new THREE.Vector3(w, h, d));
  const rand = mulberry32(1337);

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = statics) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.copy(at(x, y, z));
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, seg = 12, parent: THREE.Object3D = statics) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.copy(at(x, y, z));
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // --- Shell: plank floor, walls of mismatched sheet metal, beams ----------
  const floorMat = new THREE.MeshToonMaterial({ map: planks() });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.copy(at(0, 0.01, 0));
  floor.receiveShadow = true;
  statics.add(floor);

  const sheets = [
    new THREE.MeshToonMaterial({ map: corrugated('#6f8a8c', '#8a4a22', 1) }),
    new THREE.MeshToonMaterial({ map: corrugated('#a8743c', '#5a2e14', 2) }),
    new THREE.MeshToonMaterial({ map: corrugated('#8c8478', '#7a3a1a', 3) }),
    new THREE.MeshToonMaterial({ map: corrugated('#5c6f52', '#8a4a22', 4) }),
  ];
  /** A wall of panels, each a little crooked and a different colour. */
  function wall(cx: number, cz: number, length: number, turn: number, gap?: { from: number; to: number; top: number }) {
    const n = Math.round(length / 1.75);
    const pw = length / n;
    for (let i = 0; i < n; i++) {
      const t = -length / 2 + (i + 0.5) * pw;
      if (gap && t > gap.from && t < gap.to) {
        // Over the doorway: a short panel above it.
        const hh = H - gap.top;
        const p = new THREE.Mesh(new THREE.PlaneGeometry(pw + 0.08, hh), sheets[(i + 1) % sheets.length]);
        p.position.copy(at(cx + Math.cos(turn) * t, gap.top + hh / 2, cz - Math.sin(turn) * t));
        p.rotation.y = turn;
        statics.add(p);
        continue;
      }
      const p = new THREE.Mesh(new THREE.PlaneGeometry(pw + 0.12, H + 0.2), sheets[Math.floor(rand() * sheets.length)]);
      p.position.copy(at(cx + Math.cos(turn) * t, H / 2, cz - Math.sin(turn) * t));
      p.rotation.set(0, turn, (rand() - 0.5) * 0.05);
      p.position.addScaledVector(new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn)), (i % 2) * 0.03);
      p.receiveShadow = true;
      statics.add(p);
    }
  }
  wall(0, -D / 2, W, 0, { from: -1.4, to: 1.4, top: 2.8 });
  wall(0, D / 2, W, Math.PI);
  wall(-W / 2, 0, D, Math.PI / 2);
  wall(W / 2, 0, D, -Math.PI / 2);
  // Walls block you, and block the camera.
  collide(0, 0, -D / 2 - 0.3, W + 1, H, 0.6).max.x = O.x - 1.3;
  collide(0, 0, -D / 2 - 0.3, W + 1, H, 0.6).min.x = O.x + 1.3;
  collide(0, 0, D / 2 + 0.3, W + 1, H, 0.6);
  collide(-W / 2 - 0.3, 0, 0, 0.6, H, D + 1);
  collide(W / 2 + 0.3, 0, 0, 0.6, H, D + 1);
  collide(0, H, 0, W + 1, 0.4, D + 1);
  // Past the doorway: a little porch you walk out onto.
  collide(0, 0, -D / 2 - 2.2, 4, H, 0.4);

  const wood = toon(0x6a4628);
  const darkWood = toon(0x4a2e1a);
  const iron = toon(0x3c3c40);
  const brass = toon(0xc9a040);
  const red = toon(0xa83a2a);

  // Ceiling: dark planks with beams across.
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), toon(0x3a2a1e));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.copy(at(0, H, 0));
  statics.add(ceiling);
  for (let x = -W / 2 + 1.5; x < W / 2; x += 3) box(0.3, 0.35, D, darkWood, x, H - 0.2, 0);
  // Door frame.
  box(0.25, 2.9, 0.3, darkWood, -1.4, 1.45, -D / 2 + 0.05);
  box(0.25, 2.9, 0.3, darkWood, 1.4, 1.45, -D / 2 + 0.05);
  box(3.05, 0.25, 0.3, darkWood, 0, 2.9, -D / 2 + 0.05);
  // Daylight through the open door.
  const daylight = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.8), new THREE.MeshBasicMaterial({ color: 0xfff4d8 }));
  daylight.position.copy(at(0, 1.4, -D / 2 - 0.2));
  scene.add(daylight);

  // --- The counter, north wall ---------------------------------------------
  const counterZ = 2.4;
  box(6, 1.05, 0.9, wood, 0, 0.525, counterZ);
  box(6.2, 0.1, 1.05, darkWood, 0, 1.1, counterZ);
  collide(0, 0, counterZ, 6.2, 1.15, 1.05);
  collide(-3.6, 0, counterZ + 1.3, 1, 1.15, 2.6);
  collide(3.6, 0, counterZ + 1.3, 1, 1.15, 2.6);
  // Cash register, bell, a cracked mug.
  box(0.7, 0.4, 0.5, brass, 1.6, 1.35, counterZ);
  box(0.6, 0.18, 0.3, brass, 1.6, 1.62, counterZ - 0.05).rotation.x = -0.4;
  cyl(0.12, 0.16, 0.12, brass, -0.6, 1.22, counterZ - 0.2, 16);
  cyl(0.02, 0.02, 0.1, brass, -0.6, 1.32, counterZ - 0.2, 6);
  cyl(0.08, 0.07, 0.16, toon(0xd8d0c0), -2, 1.23, counterZ + 0.1, 10);
  // Shelves behind the counter, overflowing with junk.
  for (let s = 0; s < 3; s++) {
    const y = 1 + s * 1.05;
    box(8, 0.08, 0.6, wood, 0, y, D / 2 - 0.35);
    for (let i = 0; i < 9; i++) {
      const j = JUNK[Math.floor(rand() * JUNK.length)];
      const m = junkMesh(j.id, j.color);
      m.scale.setScalar(0.9 + rand() * 0.5);
      m.position.copy(at(-3.6 + i * 0.9 + (rand() - 0.5) * 0.3, y + 0.17, D / 2 - 0.35));
      m.rotation.set(rand() * 0.4, rand() * 6, rand() * 0.4);
      statics.add(m);
    }
  }
  for (const x of [-4, 4]) box(0.12, 3.2, 0.6, darkWood, x, 1.6, D / 2 - 0.35);
  collide(0, 0, D / 2 - 0.35, 8.2, 3.3, 0.7);

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.12), new THREE.MeshBasicMaterial({ map: signTexture() }));
  sign.position.copy(at(0, 4.15, D / 2 - 0.08));
  sign.rotation.set(0, Math.PI, 0.04);
  statics.add(sign);

  // --- The refining bench, east wall: a press, a furnace, an anvil ---------
  const benchX = W / 2 - 1.4;
  const benchZ = 0.6;
  box(1.6, 0.95, 3.4, darkWood, benchX, 0.475, benchZ);
  box(1.8, 0.1, 3.6, iron, benchX, 1.0, benchZ);
  collide(benchX, 0, benchZ, 1.9, 1.05, 3.7);
  // Furnace with a glowing mouth.
  box(1.4, 2.2, 1.4, toon(0x5a4a40), benchX + 0.1, 1.1, benchZ + 2.6);
  collide(benchX + 0.1, 0, benchZ + 2.6, 1.5, 2.3, 1.5);
  cyl(0.25, 0.3, 2.6, iron, benchX + 0.2, 3.5, benchZ + 2.7);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
  const furnaceGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), glowMat);
  furnaceGlow.position.copy(at(benchX - 0.62, 0.9, benchZ + 2.6));
  furnaceGlow.rotation.y = -Math.PI / 2;
  scene.add(furnaceGlow);
  const furnaceLight = new THREE.PointLight(0xff8a3a, 6, 7, 1.6);
  furnaceLight.position.copy(at(benchX - 1.2, 1.1, benchZ + 2.6));
  scene.add(furnaceLight);
  // Hydraulic press on the bench; its ram moves.
  box(0.18, 1.6, 0.18, iron, benchX, 1.85, benchZ - 0.6);
  box(0.18, 1.6, 0.18, iron, benchX, 1.85, benchZ + 0.6);
  box(0.5, 0.25, 1.5, iron, benchX, 2.7, benchZ);
  box(0.7, 0.12, 0.7, brass, benchX, 1.11, benchZ);
  const ram = new THREE.Group();
  const ramHead = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.45), red);
  const ramRod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8), toon(0xbfc4c8));
  ramRod.position.y = 0.5;
  ram.add(ramHead, ramRod);
  ram.position.copy(at(benchX, 2.2, benchZ));
  ram.traverse((o) => (o.castShadow = true));
  scene.add(ram);
  // A pressure gauge whose needle twitches.
  const gauge = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), toon(0xf0ead8));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 20), brass);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.01), red);
  needle.geometry.translate(0, 0.07, 0.01);
  gauge.add(face, rim, needle);
  gauge.position.copy(at(benchX - 0.27, 2.7, benchZ - 0.4));
  gauge.rotation.y = -Math.PI / 2;
  scene.add(gauge);
  // Tools hung on the wall above the bench.
  for (let i = 0; i < 5; i++) {
    const t = box(0.06, 0.6 + rand() * 0.3, 0.12, i % 2 ? iron : brass, W / 2 - 0.12, 2.6, benchZ - 1.4 + i * 0.6);
    t.rotation.x = (rand() - 0.5) * 0.4;
  }
  const notice = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1), new THREE.MeshBasicMaterial({ map: noticeTexture() }));
  notice.position.copy(at(W / 2 - 0.06, 2.2, benchZ - 2.6));
  notice.rotation.set(0, -Math.PI / 2, 0.06);
  statics.add(notice);

  // --- West side: a jumble of crates, tyres, barrels and a broken robot ----
  const crates = [
    [-W / 2 + 0.9, -3.6, 1.2],
    [-W / 2 + 0.8, -2.2, 1],
    [-W / 2 + 0.85, -2.9, 0.8, 1.1],
    [-W / 2 + 2.3, -4.2, 0.9],
  ];
  for (const [x, z, s, y = 0] of crates) {
    const c = box(s, s, s, toon(rand() < 0.5 ? 0x8a6238 : 0x9a7444), x, y + s / 2, z);
    c.rotation.y = (rand() - 0.5) * 0.5;
    if (!y) collide(x, 0, z, s, s, s);
  }
  for (let i = 0; i < 3; i++) {
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 8, 18), toon(0x26262a));
    tyre.position.copy(at(-W / 2 + 1, 0.17 + i * 0.32, 0.8));
    tyre.rotation.x = Math.PI / 2;
    tyre.rotation.z = rand();
    tyre.castShadow = true;
    statics.add(tyre);
  }
  collide(-W / 2 + 1, 0, 0.8, 1.2, 1, 1.2);
  for (const [x, z, c] of [
    [-W / 2 + 0.7, 2.4, 0x3a6a8a],
    [-W / 2 + 1.5, 3, 0xa84a2a],
  ] as const) {
    cyl(0.4, 0.4, 1.1, toon(c), x, 0.55, z, 14);
    cyl(0.42, 0.42, 0.06, iron, x, 0.3, z, 14);
    cyl(0.42, 0.42, 0.06, iron, x, 0.8, z, 14);
    collide(x, 0, z, 0.8, 1.1, 0.8);
  }
  // A big, slumped, half-taken-apart robot in the corner.
  {
    const bx = -W / 2 + 1.6;
    const bz = 4.3;
    const shell = toon(0xd8a030);
    box(1.4, 1.2, 1.1, shell, bx, 0.8, bz).rotation.z = 0.12;
    const head = cyl(0.45, 0.5, 0.6, shell, bx + 0.2, 1.65, bz - 0.1, 14);
    head.rotation.z = 0.5;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0x401010 }));
    eye.position.copy(at(bx + 0.45, 1.7, bz - 0.5));
    statics.add(eye);
    box(0.3, 0.9, 0.3, iron, bx - 0.85, 0.45, bz - 0.2).rotation.z = 1.2;
    collide(bx, 0, bz, 1.8, 2, 1.4);
  }

  // --- Pipes along the walls, one of them leaking steam --------------------
  const pipe = toon(0x8a7a5a);
  const pipeA = cyl(0.09, 0.09, D, pipe, -W / 2 + 0.25, H - 0.6, 0, 8);
  pipeA.rotation.x = Math.PI / 2;
  const pipeB = cyl(0.12, 0.12, W, pipe, 0, H - 0.9, D / 2 - 0.15, 8);
  pipeB.rotation.z = Math.PI / 2;
  const leak = at(-2.6, H - 0.9, D / 2 - 0.3);
  box(0.4, 0.4, 0.4, toon(0x6a5a40), -2.6, H - 0.9, D / 2 - 0.15);

  // --- A rug, because Dobbin tries ----------------------------------------
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 24),
    new THREE.MeshToonMaterial({
      map: canvasTexture(128, 128, (g) => {
        g.fillStyle = '#8a2a2a';
        g.fillRect(0, 0, 128, 128);
        g.strokeStyle = '#e8b85a';
        g.lineWidth = 6;
        for (const r of [56, 40, 20]) {
          g.beginPath();
          g.arc(64, 64, r, 0, Math.PI * 2);
          g.stroke();
        }
      }),
    }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.scale.y = 0.7;
  rug.position.copy(at(-0.5, 0.02, -1.6));
  rug.receiveShadow = true;
  statics.add(rug);

  scene.add(batchStatic(statics));

  // --- Hanging lamp that sways ---------------------------------------------
  const lamp = new THREE.Group();
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.2, 4), iron);
  cord.position.y = -0.6;
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.35, 14, 1, true), toon(0x3a6a4a));
  shade.material.side = THREE.DoubleSide;
  shade.position.y = -1.25;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0b0 }));
  bulb.position.y = -1.4;
  const lampLight = new THREE.PointLight(0xffd890, 18, 14, 1.4);
  lampLight.position.y = -1.5;
  lampLight.castShadow = true;
  lampLight.shadow.mapSize.set(512, 512);
  lampLight.shadow.bias = -0.002;
  lamp.add(cord, shade, bulb, lampLight);
  lamp.position.copy(at(0, H, 0));
  scene.add(lamp);
  const fill = new THREE.PointLight(0xbfd8ff, 4, 10, 1.5);
  fill.position.copy(at(0, 2.2, -D / 2 + 0.5));
  scene.add(fill);

  // --- Steam puffs from the leak -------------------------------------------
  const puffGeo = new THREE.SphereGeometry(1, 8, 6);
  const puffs: { mesh: THREE.Mesh; age: number }[] = [];
  let puffTimer = 0;
  let puffBurst = 0;

  // --- Sparks from the press -----------------------------------------------
  const sparkGeo = new THREE.BoxGeometry(0.03, 0.03, 0.12);
  const sparks: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];
  let ramT = 1;
  const anvil = at(benchX, 1.2, benchZ);

  function sparkBurst(n: number) {
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffc040 : 0xfff0a0 }));
      mesh.position.copy(anvil);
      const a = Math.random() * Math.PI * 2;
      const vel = new THREE.Vector3(Math.cos(a) * 3, 1.5 + Math.random() * 3, Math.sin(a) * 3);
      scene.add(mesh);
      sparks.push({ mesh, vel, life: 0.4 + Math.random() * 0.5 });
    }
  }

  const inside = (p: THREE.Vector3) => p.x > O.x - W / 2 - 1 && p.x < O.x + W / 2 + 1 && p.z > O.z - D / 2 - 3 && p.z < O.z + D / 2 + 1;

  return {
    entry: at(0, 0, -D / 2 + 1.4),
    entryYaw: 0,
    keeperSpot: at(0, 0, counterZ + 1),
    keeperYaw: Math.PI,
    counterFront: at(0, 0, counterZ - 1.1),
    benchFront: at(benchX - 1.5, 0, benchZ),
    contains: inside,
    atExit: (p) => inside(p) && p.z < O.z - D / 2 - 0.8,
    hammer() {
      ramT = 0;
    },
    update(dt, time) {
      // The lamp swings a little; every so often something knocks it.
      const swing = Math.sin(time * 1.3) * 0.06 + Math.sin(time * 0.37) * 0.04;
      lamp.rotation.set(swing, 0, Math.cos(time * 1.1) * 0.05);
      // And it flickers, because of course it does.
      const flick = Math.sin(time * 37) > 0.97 || (Math.sin(time * 0.7) > 0.995 && Math.sin(time * 50) > 0);
      lampLight.intensity = flick ? 6 : 18;
      (bulb.material as THREE.MeshBasicMaterial).color.setHex(flick ? 0x806840 : 0xfff0b0);
      furnaceLight.intensity = 5 + Math.sin(time * 9) * 0.8 + Math.sin(time * 23) * 0.5;
      glowMat.color.setRGB(1, 0.5 + Math.sin(time * 7) * 0.06, 0.15);
      needle.rotation.z = -0.6 + Math.sin(time * 3) * 0.1 + (Math.sin(time * 17) > 0.9 ? 0.4 : 0);

      // Press: slam down, bounce, rise.
      if (ramT < 1) {
        const before = ramT;
        ramT = Math.min(1, ramT + dt * 1.4);
        if (before < 0.18 && ramT >= 0.18) sparkBurst(26);
      }
      const drop = ramT < 0.18 ? (ramT / 0.18) ** 2 : ramT < 0.3 ? 1 - Math.sin(((ramT - 0.18) / 0.12) * Math.PI) * 0.1 : 1 - (ramT - 0.3) / 0.7;
      ram.position.y = O.y + 2.2 - Math.max(0, drop) * 0.85;

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life -= dt;
        s.vel.y -= 12 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        if (s.mesh.position.y < O.y + 1.05 && Math.abs(s.mesh.position.x - anvil.x) < 0.9 && Math.abs(s.mesh.position.z - anvil.z) < 1.8) {
          s.mesh.position.y = O.y + 1.05;
          s.vel.y *= -0.3;
        }
        s.mesh.lookAt(s.mesh.position.clone().add(s.vel));
        if (s.life <= 0) {
          scene.remove(s.mesh);
          (s.mesh.material as THREE.Material).dispose();
          sparks.splice(i, 1);
        }
      }

      // Steam: a steady wisp, and now and then a big hiss.
      puffTimer -= dt;
      if (puffTimer <= 0) {
        puffTimer = puffBurst > 0 ? 0.04 : 0.25;
        if (Math.random() < 0.006) puffBurst = 1.2;
        const mesh = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: 0xe8ecf0, transparent: true, opacity: 0.35, depthWrite: false }));
        mesh.position.copy(leak);
        scene.add(mesh);
        puffs.push({ mesh, age: 0 });
      }
      puffBurst = Math.max(0, puffBurst - dt);
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.age += dt;
        p.mesh.position.y -= dt * 0.3;
        p.mesh.position.z -= dt * 0.9;
        p.mesh.position.x += Math.sin(time * 2 + i) * dt * 0.2;
        p.mesh.scale.setScalar(0.08 + p.age * 0.35);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.35 * (1 - p.age / 1.6));
        if (p.age > 1.6) {
          scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          puffs.splice(i, 1);
        }
      }
    },
  };
}
