import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { celRamp, model } from '../../engine/models';
import { pavingMaterial } from './paving';
import { MARKET, MARKET_GATE_Z, MARKET_HEIGHT } from './layout';

/** Half the width of the square town plaza. */
export const PLAZA_HALF = 20;
export const FOUNTAIN_RADIUS = 2.9;

/** Shop buildings come from tools/blender/town.py; w and h match them. */
interface ShopSpec {
  model: string;
  x: number;
  z: number;
  /** Which way the shop front faces. */
  face: 'n' | 's' | 'e' | 'w';
  w: number;
  h: number;
  sign: string;
}

const SHOPS: ShopSpec[] = [
  { model: 'shop_pears', x: -14, z: 23, face: 's', w: 7, h: 4.2, sign: 'PEARS' },
  { model: 'shop_inn', x: -4.5, z: 23, face: 's', w: 6, h: 5.4, sign: 'INN' },
  { model: 'shop_bakery', x: 5.5, z: 23, face: 's', w: 6.5, h: 4.4, sign: 'BAKERY' },
  { model: 'shop_cafe', x: 15, z: 23, face: 's', w: 6, h: 4.0, sign: 'CAFE' },
  { model: 'shop_parts', x: 23, z: 10, face: 'w', w: 7, h: 4.6, sign: 'PARTS' },
  { model: 'shop_tools', x: 23, z: -2, face: 'w', w: 6, h: 4.0, sign: 'TOOLS' },
  { model: 'shop_junk', x: 23, z: -13, face: 'w', w: 6.5, h: 4.4, sign: 'JUNK' },
  { model: 'shop_clothes', x: -23, z: 10, face: 'e', w: 7, h: 5.0, sign: 'CLOTHES' },
  { model: 'shop_books', x: -23, z: -2, face: 'e', w: 6, h: 4.0, sign: 'BOOKS' },
  { model: 'shop_smith', x: -23, z: -13, face: 'e', w: 6.5, h: 4.3, sign: 'SMITH' },
  { model: 'shop_post', x: -14.5, z: -23, face: 'n', w: 8, h: 4.4, sign: 'POST' },
  { model: 'shop_toys', x: 14.5, z: -23, face: 'n', w: 8, h: 4.6, sign: 'TOYS' },
];

const FACE_YAW = { s: Math.PI, n: 0, e: Math.PI / 2, w: -Math.PI / 2 };
const DEPTH = 5;

export function textTexture(text: string, bg: string, fg: string, w = 256, h = 64, frame = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  if (frame) g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = fg;
  g.font = `bold ${Math.floor(h * 0.55)}px "Trebuchet MS", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A shop with its front at local +Z, carrying its painted name board. */
function shop(spec: ShopSpec) {
  const g = model(spec.model);
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.65),
    new THREE.MeshBasicMaterial({ map: textTexture(spec.sign, '#5a3622', '#ffe3a0', 512, 128) }),
  );
  board.position.set(0, 3.45, DEPTH / 2 + 0.085);
  g.add(board);
  return g;
}

/** Water spray for the fountain, animated each frame. */
export class FountainSpray {
  readonly group = new THREE.Group();
  private drops: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number }[] = [];
  private readonly origin: THREE.Vector3;
  private readonly floorY: number;
  private readonly water: THREE.Mesh;

  constructor(origin: THREE.Vector3, floorY: number, water: THREE.Mesh) {
    this.origin = origin;
    this.floorY = floorY;
    this.water = water;
    const geo = new THREE.SphereGeometry(0.07, 6, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 60; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      this.group.add(mesh);
      const drop = { mesh, vel: new THREE.Vector3(), age: 0 };
      this.reset(drop);
      drop.age = Math.random() * 1.2;
      this.drops.push(drop);
    }
  }

  private reset(d: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number }) {
    const a = Math.random() * Math.PI * 2;
    d.mesh.position.copy(this.origin);
    d.vel.set(Math.cos(a) * 1.3, 3.2 + Math.random() * 0.8, Math.sin(a) * 1.3);
    d.age = 0;
  }

  update(dt: number, time: number) {
    for (const d of this.drops) {
      d.age += dt;
      d.vel.y -= 9.8 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      if (d.mesh.position.y < this.floorY) this.reset(d);
    }
    this.water.position.y = this.floorY + Math.sin(time * 2) * 0.015;
  }
}

/** Builds Saffron Rise around the plaza centre and registers its colliders. */
export function buildMarket(world: CollisionWorld) {
  const scenery = new THREE.Group();
  const H = MARKET_HEIGHT;
  const cx = MARKET.x;
  const cz = MARKET.y;

  const collide = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    world.addBox(new THREE.Vector3(x, y + h / 2, z), new THREE.Vector3(w, h, d));

  // Paved plaza and the lane through the south entrance down to the gate.
  const paving = pavingMaterial(new THREE.Vector2(cx, cz), PLAZA_HALF - 4);
  const pave = (w: number, d: number, z: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), paving);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(cx, y, z);
    mesh.receiveShadow = true;
    scenery.add(mesh);
  };
  pave(PLAZA_HALF * 2 + 6, PLAZA_HALF * 2 + 6, cz, H + 0.04);
  pave(6, cz - PLAZA_HALF - MARKET_GATE_Z + 2, (MARKET_GATE_Z + cz - PLAZA_HALF) / 2 - 1, H + 0.03);

  // Shops.
  for (const spec of SHOPS) {
    const s = shop(spec);
    s.position.set(cx + spec.x, H, cz + spec.z);
    s.rotation.y = FACE_YAW[spec.face];
    scenery.add(s);
    const alongX = spec.face === 'n' || spec.face === 's';
    collide(cx + spec.x, H - 1, cz + spec.z, alongX ? spec.w : DEPTH, spec.h + 3, alongX ? DEPTH : spec.w);
  }

  // Fountain in the middle.
  const fountain = model('fountain');
  fountain.position.set(cx, H, cz);
  scenery.add(fountain);
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(FOUNTAIN_RADIUS - 0.05, 32),
    new THREE.MeshToonMaterial({ color: 0x6cc8f0, transparent: true, opacity: 0.85, gradientMap: celRamp }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, H + 0.6, cz);
  const spray = new FountainSpray(new THREE.Vector3(cx, H + 2.5, cz), H + 0.6, water);
  // The rim is a low wall you can hop onto; the pillar blocks.
  for (const [dx, dz, w, d] of [
    [0, FOUNTAIN_RADIUS, FOUNTAIN_RADIUS * 2 + 0.6, 0.6],
    [0, -FOUNTAIN_RADIUS, FOUNTAIN_RADIUS * 2 + 0.6, 0.6],
    [FOUNTAIN_RADIUS, 0, 0.6, FOUNTAIN_RADIUS * 2],
    [-FOUNTAIN_RADIUS, 0, 0.6, FOUNTAIN_RADIUS * 2],
  ]) {
    collide(cx + dx, H, cz + dz, w, 0.7, d);
  }
  collide(cx, H, cz, 1.0, 3.2, 1.0);

  // Fruit stalls, benches, barrels and lamps.
  for (const [x, z, yaw] of [
    [-9, 13, Math.PI],
    [-3, 13, Math.PI],
    [12, 6, -Math.PI / 2],
  ]) {
    const st = model('stall');
    st.position.set(cx + x, H, cz + z);
    st.rotation.y = yaw;
    scenery.add(st);
    const alongX = Math.abs(Math.sin(yaw)) < 0.5;
    collide(cx + x, H, cz + z, alongX ? 2.6 : 1.2, 0.9, alongX ? 1.2 : 2.6);
  }
  for (const [x, z, yaw] of [
    [-6, -6, Math.PI / 4],
    [6, -6, -Math.PI / 4],
    [-7, 6, (3 * Math.PI) / 4],
  ]) {
    const b = model('bench');
    b.position.set(cx + x, H, cz + z);
    b.rotation.y = yaw;
    scenery.add(b);
  }
  for (const [x, z] of [
    [18.5, 15],
    [19, 13.8],
    [-18.5, -17],
    [17.5, -7.5],
    [-18.6, 4],
  ]) {
    const b = model('barrel');
    b.rotation.y = x * 3;
    b.position.set(cx + x, H, cz + z);
    scenery.add(b);
    collide(cx + x, H, cz + z, 0.8, 1.0, 0.8);
  }
  for (const [x, z] of [
    [-5, -5],
    [5, -5],
    [-5, 5],
    [5, 5],
    [-4, -19],
    [4, -19],
  ]) {
    const l = model('lamp');
    l.position.set(cx + x, H, cz + z);
    l.rotation.y = Math.atan2(-x, -z);
    scenery.add(l);
    collide(cx + x, H, cz + z, 0.3, 3.2, 0.3);
  }

  // Crates and planters tucked beside the shopfronts.
  for (const [name, x, z, yaw, size] of [
    ['crates', 18.4, 5.4, 0.3, 1.4],
    ['crates', -18.9, -7.4, 2.0, 1.4],
    ['crates', 9.8, 19.4, 0.1, 1.4],
    ['planter', -9.9, 19.7, 0, 0.9],
    ['planter', 0.6, 19.7, 1, 0.9],
    ['planter', -19.6, 14.4, 2, 0.9],
    ['planter', 19.7, -5.9, 3, 0.9],
    ['planter', 9.6, -19.6, 4, 0.9],
    ['planter', -9.6, -19.6, 5, 0.9],
  ] as [string, number, number, number, number][]) {
    const o = model(name);
    o.position.set(cx + x, H, cz + z);
    o.rotation.y = yaw;
    scenery.add(o);
    collide(cx + x, H, cz + z, size, 1.1, size);
  }

  // Pennants strung across the plaza on sagging cords.
  const flagColors = [0xd9653a, 0xf2b632, 0x2f8e92, 0x5f9a5a, 0xfff4dc].map((h) => new THREE.Color(h));
  const flagGeo = (model('pennant').children[0] as THREE.Mesh).geometry;
  const cordMat = new THREE.MeshBasicMaterial({ color: 0x4a3a30 });
  const lines = [
    [-20, -20, 20, 20],
    [20, -20, -20, 20],
  ];
  const PER_LINE = 34;
  const flags = new THREE.InstancedMesh(
    flagGeo,
    new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: celRamp, side: THREE.DoubleSide }),
    lines.length * (PER_LINE - 1),
  );
  const pose = new THREE.Object3D();
  lines.forEach(([ax, az, bx, bz], k) => {
    const at = (t: number) =>
      new THREE.Vector3(cx + ax + (bx - ax) * t, H + 6.4 - Math.sin(t * Math.PI) * 1.4 + k * 0.12, cz + az + (bz - az) * t);
    const cord = new THREE.CatmullRomCurve3(Array.from({ length: 21 }, (_, i) => at(i / 20)));
    scenery.add(new THREE.Mesh(new THREE.TubeGeometry(cord, 40, 0.018, 5), cordMat));
    for (let i = 1; i < PER_LINE; i++) {
      pose.position.copy(at(i / PER_LINE));
      pose.rotation.set(0, Math.atan2(-(bz - az), bx - ax), 0);
      pose.updateMatrix();
      const n = k * (PER_LINE - 1) + i - 1;
      flags.setMatrixAt(n, pose.matrix);
      flags.setColorAt(n, flagColors[i % flagColors.length]);
    }
  });
  flags.computeBoundingSphere();

  // Market gate at the end of the path.
  const gate = model('gate');
  for (const sx of [-1, 1]) collide(cx + sx * 3.6, H - 2, MARKET_GATE_Z, 1.1, 7, 1.1);
  const gateSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.1),
    new THREE.MeshBasicMaterial({ map: textTexture('SAFFRON RISE', '#5a3622', '#ffe3a0', 1024, 216) }),
  );
  for (const s of [-1, 1]) {
    const face = gateSign.clone();
    face.position.set(0, 3.55, s * 0.08);
    face.rotation.y = s < 0 ? Math.PI : 0;
    gate.add(face);
  }
  gate.position.set(cx, H, MARKET_GATE_Z);
  scenery.add(gate);

  return { scenery, flags, water, spray, fountainCenter: new THREE.Vector3(cx, H, cz) };
}
