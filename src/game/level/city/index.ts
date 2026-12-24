import * as THREE from 'three';
import type { CollisionWorld } from '../../../engine/collision';
import { celRamp } from '../../../engine/models';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { terrainHeight } from '../layout';
import { DISTRICTS, DISTRICT_LIST, ROADS, roadAt, type District, type DistrictId } from '../cityLayout';
import { dirtMaterial, flagstoneMaterial, marbleMaterial, streetMaterial } from '../paving';
import { collideBuilding, placeBuildings, proxyGeometry, put, SPECS } from './buildings';
import { textTexture } from '../market';

export interface CityPart {
  district: District | null;
  /** Static scenery to bake: drawn up close. */
  scenery: THREE.Group;
  /** Simple stand-ins for the buildings, drawn instead of them from far away. */
  proxies: THREE.Group | null;
}

export interface City {
  parts: CityPart[];
  /** Things that move (windmill sails); added to the scene as they are. */
  moving: THREE.Group;
  update(dt: number, time: number): void;
  /** Area name for a spot, or null outside every district. */
  areaAt(p: THREE.Vector3): string | null;
}

type Collide = (x: number, y: number, z: number, w: number, h: number, d: number) => void;

/** Builds the four city districts and the roads between them. */
export function buildCity(world: CollisionWorld): City {
  const collide: Collide = (x, y, z, w, h, d) => world.addBox(new THREE.Vector3(x, y + h / 2, z), new THREE.Vector3(w, h, d));
  const roads = new THREE.Group();
  const street = streetMaterial();
  // West Town's lane is left as bare dirt.
  for (const road of ROADS) if (road.name !== 'yard lane') roads.add(roadMesh(road.points, road.half, street));
  roads.add(signposts(collide));

  const parts: CityPart[] = [{ district: null, scenery: roads, proxies: null }];
  const grounds: Record<DistrictId, THREE.Material> = {
    downtown: flagstoneMaterial(),
    east: flagstoneMaterial(),
    uptown: marbleMaterial(),
    west: dirtMaterial(),
  };
  const proxyMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: celRamp });
  const moving = new THREE.Group();
  const sails: THREE.Object3D[] = [];

  for (const d of DISTRICT_LIST) {
    const scenery = new THREE.Group();
    scenery.add(groundPatch(d.center.x, d.center.y, d.half.x * 2, d.half.y * 2, grounds[d.id]));
    const proxies = new THREE.Group();
    for (const p of placeBuildings(d.id)) {
      const s = SPECS[p.name];
      scenery.add(put(p.name, p.x, p.y, p.z, p.yaw));
      collideBuilding(world, p, s);
      const block = new THREE.Mesh(mergeGeometries(proxyGeometry(p, s))!, proxyMat);
      block.position.set(p.x, 0, p.z);
      block.geometry.translate(-p.x, 0, -p.z);
      proxies.add(block);
    }
    LANDMARKS[d.id](scenery, d, collide, (o) => {
      moving.add(o);
      sails.push(o);
    });
    parts.push({ district: d, scenery, proxies: proxies.children.length ? proxies : null });
  }

  return {
    parts,
    moving,
    update(dt) {
      for (const s of sails) s.rotateZ(dt * 0.6);
    },
    areaAt(p) {
      for (const d of DISTRICT_LIST) {
        if (Math.abs(p.x - d.center.x) < d.half.x + 2 && Math.abs(p.z - d.center.y) < d.half.y + 2) return d.name;
      }
      return null;
    },
  };
}

// --- each district's landmarks and street furniture -----------------------

type Landmarks = (g: THREE.Group, d: District, collide: Collide, addMoving: (o: THREE.Object3D) => void) => void;

const lamp = (g: THREE.Group, collide: Collide, x: number, y: number, z: number, yaw: number) => {
  g.add(put('lamp', x, y, z, yaw));
  collide(x, y, z, 0.3, 3.2, 0.3);
};
const tree = (g: THREE.Group, collide: Collide, kind: number, x: number, y: number, z: number, s = 1) => {
  g.add(put(`tree${kind}`, x, y - 0.1, z, x * 1.7 + z, s));
  collide(x, y - 1, z, 0.6 * s, 3.5 * s, 0.6 * s);
};

const LANDMARKS: Record<DistrictId, Landmarks> = {
  downtown(g, d, collide) {
    const y = d.height;
    // The Exchange closes the north end of Main Street, facing south.
    g.add(put('dt_exchange', 0, y, 290, Math.PI));
    collide(0, y, 290, 18, 10, 12);
    collide(0, y + 8, 293.5, 4.2, 22, 4.2);
    for (let i = 0; i < 8; i++) collide(-9 + 1.2 + (i * (18 - 2.4)) / 7, y, 290 - 7.6, 0.9, 7, 0.9);
    // Lamps down Main Street and along Exchange Street.
    for (let z = 230; z <= 268; z += 12) for (const s of [-1, 1]) lamp(g, collide, s * 5.8, y, z, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    for (let x = -38; x <= 38; x += 14) if (Math.abs(x) > 8) lamp(g, collide, x, y, 278.2, Math.PI);
    // The square on the west side, with the signal mast.
    g.add(put('dt_mast', -25, y, 248));
    collide(-25, y, 248, 1.4, 10, 1.4);
    for (const [x, z] of [[-30, 236], [-21, 236], [-30, 260], [-21, 260], [-25, 230]]) tree(g, collide, 2, x, y, z, 0.9);
    for (const [x, z, yaw] of [[-25, 243, 0], [-25, 253, Math.PI], [-21, 248, -Math.PI / 2]]) g.add(put('bench', x, y, z, yaw));
    for (const [x, z, yaw] of [[-4, 236, 0.1], [4.2, 247, Math.PI + 0.2], [-4.2, 262, 0]]) {
      g.add(put('city_cart', x, y, z, yaw + Math.PI / 2));
      collide(x, y, z, 1.4, 1.6, 2.4);
    }
    // Hoardings greet you coming up from Saffron Rise; a newsstand on the square.
    for (const [x, z, ad] of [[-15, 223, 0], [15, 223, 1], [-40, 284, 2]] as [number, number, number][]) {
      const b = put('dt_billboard', x, y, z, Math.PI);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 2.75), new THREE.MeshBasicMaterial({ map: advert(ad) }));
      face.position.set(0, 5.5, 0.07);
      b.add(face);
      g.add(b);
      for (const s of [-1, 1]) collide(x + s * 2.6, y, z - 0.2, 0.3, 5, 0.3);
    }
    g.add(put('dt_newsstand', -17, y, 243, -Math.PI / 2));
    collide(-17, y, 243, 1.7, 2.3, 2.5);
    for (const [x, z] of [[-6, 232], [6.2, 241], [-6.1, 266], [12, 276]]) {
      g.add(put('barrel', x, y, z, x));
      collide(x, y, z, 0.8, 1.0, 0.8);
    }
  },

  uptown(g, d, collide) {
    const y = d.height;
    g.add(put('up_observatory', 0, y, 357));
    collide(0, y, 357, 6.4, 16, 6.4);
    collide(0, y, 357, 8.4, 1.2, 8.4);
    // The gilded fountain, the emblem statue and the gazebo in the gardens.
    g.add(put('up_fountain', 17, y, 354));
    collide(17, y, 354, 9.4, 0.75, 9.4);
    collide(17, y, 354, 2.2, 4.6, 2.2);
    g.add(put('up_statue', 0, y, 346));
    collide(0, y, 346, 2.4, 4.8, 2.4);
    g.add(put('up_gazebo', -17, y, 356));
    collide(-17, y, 356, 1.8, 1.0, 1.8);
    // A gilded gate where the ramp arrives.
    const gate = put('up_gate', -28, y, 329.5);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.8), new THREE.MeshBasicMaterial({ map: textTexture('UPTOWN', '#22303c', '#f3cf6a', 1024, 186) }));
    for (const s of [-1, 1]) {
      const f = board.clone();
      f.position.set(0, 6.9, s * 0.07);
      f.rotation.y = s < 0 ? Math.PI : 0;
      gate.add(f);
    }
    g.add(gate);
    for (const s of [-1, 1]) collide(-28 + s * 4.2, y, 329.5, 1.2, 6.2, 1.2);
    for (const [x, z, k] of [[-12, 348, 0], [12, 364, 0], [-6, 366, 1], [22, 364, 1], [-24, 364, 0]]) tree(g, collide, k, x, y, z, 1.0);
    for (const [x, z, yaw] of [[-6, 357, Math.PI / 2], [6, 357, -Math.PI / 2], [10, 349, 0.8]]) g.add(put('bench', x, y, z, yaw));
    // Gold lamps and clipped topiary line the promenades.
    for (const [x, z] of [[-9, 341.5], [9, 341.5], [-9, 371.5], [9, 371.5], [-26, 346], [26, 366], [-26, 366], [26, 346], [-21, 336], [-35, 336]]) {
      g.add(put('up_goldlamp', x, y, z, 0));
      collide(x, y, z, 0.6, 3.7, 0.6);
    }
    for (const [x, z] of [[-4, 344], [4, 344], [-24, 360], [24, 352], [-13, 342], [13, 342], [-13, 372], [13, 372], [5, 366], [-24, 352]]) {
      g.add(put('up_topiary', x, y, z, x));
      collide(x, y, z, 0.9, 1.1, 0.9);
    }
    mesaEdge(g, d, collide);
  },

  west(g, d, collide) {
    const y = d.height;
    // The salvage yard where people scrape a living: warehouse, crane, water tower.
    g.add(put('wt_warehouse', -124, y, 157, 0));
    collide(-124, y, 157, 14, 7, 10);
    g.add(put('wt_crane', -141, y, 160, Math.PI / 2));
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) collide(-141 + sz * 1.6, y, 160 + sx * 5.8, 0.6, 8, 0.6);
    g.add(put('wt_watertower', -108, y, 200));
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) collide(-108 + sx * 1.8, y, 200 + sz * 1.8, 0.5, 9, 0.5);
    collide(-108, y + 9, 200, 5, 4, 5);
    // Scrap heaps, tyres and dead cars.
    for (const [x, z, k] of [[-112, 154, 0], [-92, 154, 1], [-138, 168, 0], [-133, 152, 1], [-145, 190, 1], [-120, 204, 0], [-142, 203, 1]]) {
      g.add(put(`wt_scrap${k}`, x, y, z, x * 0.7));
      collide(x, y, z, 2.4, 1.0, 2.4);
    }
    for (const [x, z, yaw] of [[-104, 154, 0.3], [-140, 184, 1.4], [-88, 204, 2.6], [-112, 160, 0.05]]) {
      g.add(put('wt_wreck', x, y, z, yaw));
      collide(x, y, z, Math.abs(Math.sin(yaw)) > 0.5 ? 2 : 4, 1.7, Math.abs(Math.sin(yaw)) > 0.5 ? 4 : 2);
    }
    for (const [x, z] of [[-96, 157], [-131, 197], [-86, 196], [-146, 172]]) {
      g.add(put('wt_tyres', x, y, z, x));
      collide(x, y, z, 1, 1.4, 1);
    }
    // Lean-tos and burn barrels where people gather.
    for (const [x, z, yaw] of [[-145, 160, Math.PI / 2], [-114, 204, Math.PI], [-90, 162, 0.2]]) {
      g.add(put('wt_leanto', x, y, z, yaw));
      collide(x, y, z, 0.4, 1.9, 0.4);
    }
    for (const [x, z] of [[-125, 185], [-100, 166], [-93, 186], [-138, 160], [-117, 196]]) {
      g.add(put('wt_burnbarrel', x, y, z));
      collide(x, y, z, 0.7, 0.9, 0.7);
    }
    // Broken fences round the yards.
    for (const [x, z, yaw] of [[-88, 151, 0], [-91, 151, 0.1], [-116, 151, -0.06], [-146, 180, Math.PI / 2], [-146, 196, Math.PI / 2], [-128, 205.5, 0], [-131, 205.5, 0.05]]) {
      g.add(put('wt_fence', x, y, z, yaw));
    }
    // Washing strung between the shacks.
    laundry(g, collide, y, [-96, 184.3], [-104, 184.3]);
    laundry(g, collide, y, [-122, 167.8], [-129, 167.8]);
    laundry(g, collide, y, [-90, 195], [-90, 201]);
    // Only two street lamps, and one of them is out.
    lamp(g, collide, -86, y, 180.6, Math.PI);
    g.add(put('lamp', -126, y, 180.6, Math.PI + 0.3));
  },

  east(g, d, collide, addMoving) {
    const y = d.height;
    for (const [x, z] of [[92, 201], [124, 200], [141, 192]]) {
      g.add(put('et_windmill', x, y, z, Math.PI));
      collide(x, y, z, 5, 12, 5);
      const s = put('et_sails', x, y + 11.2, z - 3.1, Math.PI);
      addMoving(s);
    }
    g.add(put('et_greenhouse', 116, y, 157, 0));
    collide(116, y, 157, 10.2, 4.6, 6.2);
    for (const [x, z] of [[103, 156], [127, 154]]) {
      g.add(put('et_windpump', x, y, z, 0.4));
      collide(x, y, z, 2, 8, 2);
    }
    for (const [x, z, k] of [[86, 158, 2], [96, 162, 0], [108, 196, 2], [132, 205, 0], [145, 160, 2], [84, 194, 0]]) tree(g, collide, k, x, y, z, 0.95);
    for (const [x, z] of [[112, 166], [100, 192]]) {
      g.add(put('planter', x, y, z, x));
      collide(x, y, z, 0.9, 1.1, 0.9);
    }
    for (let x = 88; x <= 142; x += 14) lamp(g, collide, x, y, 171.6, 0);
    // Allotments behind the mills: vegetable beds inside picket fences, hay and hens.
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = 100 + i * 4;
      const z = 201 + j * 2.6;
      g.add(put('et_vegbed', x, y, z));
      collide(x, y, z, 3, 0.45, 1.4);
    }
    for (const [x, z, yaw] of [[99.5, 198.5, 0], [102.5, 198.5, 0], [113.5, 198.5, 0], [116.5, 198.5, 0], [97.3, 201, Math.PI / 2], [97.3, 204, Math.PI / 2]]) {
      g.add(put('et_picket', x, y, z, yaw));
      collide(x, y, z, Math.abs(Math.sin(yaw)) > 0.5 ? 0.2 : 3, 1, Math.abs(Math.sin(yaw)) > 0.5 ? 3 : 0.2);
    }
    for (const [x, z] of [[131, 196], [146, 200], [88, 196]]) {
      g.add(put('et_hay', x, y, z, x));
      collide(x, y, z, 1.6, 1.4, 1.6);
    }
    g.add(put('et_coop', 120, y, 205, Math.PI));
    collide(120, y, 205, 1.9, 1.7, 1.3);
  },
};

/** Two posts with a sagging line of washing between them. */
function laundry(g: THREE.Group, collide: Collide, y: number, a: [number, number], b: [number, number]) {
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2;
  for (const [x, z] of [a, b]) {
    g.add(put('wt_laundrypost', x, y, z, yaw));
    collide(x, y, z, 0.2, 2.6, 0.2);
  }
  const at = (t: number) => new THREE.Vector3(a[0] + (b[0] - a[0]) * t, y + 2.4 - Math.sin(t * Math.PI) * 0.35, a[1] + (b[1] - a[1]) * t);
  const line = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => at(i / 8)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(line, 16, 0.012, 4), new THREE.MeshBasicMaterial({ color: 0xd8d0c0 })));
  const colors = [0xe8e2d0, 0x3a6ea5, 0xc8524a, 0xf0c040, 0x5f9a5a, 0xb58ae0];
  const n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.9);
  for (let i = 1; i < n; i++) {
    const p = at(i / n);
    const h = 0.5 + ((i * 37) % 5) * 0.08;
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, h),
      new THREE.MeshToonMaterial({ color: colors[(((i * 7 + Math.round(a[0])) % colors.length) + colors.length) % colors.length], side: THREE.DoubleSide, gradientMap: celRamp }),
    );
    cloth.position.set(p.x, p.y - h / 2, p.z);
    cloth.rotation.y = yaw;
    g.add(cloth);
  }
}

/** Painted adverts for the downtown hoardings (made-up local firms). */
function advert(kind: number) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 460;
  const x = c.getContext('2d')!;
  const ads = [
    { bg: '#c8402c', fg: '#fff3d0', big: 'SPROCKET SODA', small: 'Fizz that fixes your day!', accent: '#f6c344' },
    { bg: '#23485a', fg: '#ffe3a0', big: 'KILN COFFEE', small: 'Roasted hot as a Graven core', accent: '#d9653a' },
    { bg: '#f2e0b4', fg: '#3a2a1e', big: 'MARROW & SONS', small: 'Salvage bought and sold · Since forever', accent: '#2f8e92' },
  ][kind];
  x.fillStyle = ads.bg;
  x.fillRect(0, 0, 1024, 460);
  x.fillStyle = ads.accent;
  x.fillRect(0, 360, 1024, 100);
  x.beginPath();
  x.arc(880, 150, 110, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = ads.fg;
  x.textAlign = 'left';
  x.font = 'bold 118px "Trebuchet MS", system-ui, sans-serif';
  x.fillText(ads.big, 40, 200, 760);
  x.font = 'bold 52px "Trebuchet MS", system-ui, sans-serif';
  x.fillText(ads.small, 40, 300, 900);
  x.fillStyle = ads.bg;
  x.font = 'bold 44px "Trebuchet MS", system-ui, sans-serif';
  x.fillText('AT ALL GOOD SHOPS DOWNTOWN', 40, 425);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Stone walls dress the cliffs round the uptown mesa, with a balustrade along the top. */
function mesaEdge(g: THREE.Group, d: District, collide: Collide) {
  const y = d.height;
  const { x: cx, y: cz } = d.center;
  const { x: hx, y: hz } = d.half;
  const sides: [number, number, number, number, number][] = [
    // start x, start z, step x, step z, yaw (outward)
    [cx - hx + 2, cz - hz, 4, 0, Math.PI],
    [cx - hx + 2, cz + hz, 4, 0, 0],
    [cx - hx, cz - hz + 2, 0, 4, -Math.PI / 2],
    [cx + hx, cz - hz + 2, 0, 4, Math.PI / 2],
  ];
  for (const [sx, sz, dx, dz, yaw] of sides) {
    const n = Math.round((dx ? hx * 2 : hz * 2) / 4);
    const out = [Math.sin(yaw), Math.cos(yaw)];
    for (let i = 0; i < n; i++) {
      const x = sx + dx * i;
      const z = sz + dz * i;
      if (roadAt(x + out[0] * 2, z + out[1] * 2).edge < 3) continue;
      const below = Math.min(terrainHeight(x + out[0] * 3, z + out[1] * 3), y - 1);
      const tall = y - below + 1.5;
      const wall = put('city_wall', x + out[0] * 0.2, y + 0.2 - 6.1 * (tall / 6), z + out[1] * 0.2, yaw);
      wall.scale.set(1.01, tall / 6, 1);
      g.add(wall);
      g.add(put('up_balustrade', x - out[0] * 0.5, y, z - out[1] * 0.5, yaw));
      collide(x - out[0] * 0.5, y, z - out[1] * 0.5, dx ? 4 : 0.5, 1.1, dx ? 0.5 : 4);
    }
  }
}

/** Finger posts where the avenues leave Saffron Rise and enter each district. */
function signposts(collide: Collide) {
  const g = new THREE.Group();
  const spots: [number, number, string[]][] = [
    [-26, 191, ['WEST TOWN', 'DOWNTOWN']],
    [26, 191, ['EAST TOWN', 'DOWNTOWN']],
    [6.5, 224, ['DOWNTOWN', 'SAFFRON RISE']],
    [-76, 181, ['WEST TOWN', 'DOWNTOWN']],
    [76, 181, ['EAST TOWN', 'DOWNTOWN']],
    [29, 298, ['UPTOWN', 'DOWNTOWN']],
  ];
  for (const [x, z, names] of spots) {
    const y = terrainHeight(x, z);
    const post = put('city_signpost', x, y, z);
    names.forEach((name, i) => {
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.34, 0.06),
        new THREE.MeshBasicMaterial({ map: textTexture(name, '#5a3622', '#ffe3a0', 512, 116) }),
      );
      board.position.set(0.55, 2.7 - i * 0.45, 0);
      board.rotation.y = i * 1.9 + 0.4;
      board.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), board.rotation.y);
      post.add(board);
    });
    g.add(post);
    collide(x, y, z, 0.3, 3.2, 0.3);
  }
  return g;
}

// --- ground ------------------------------------------------------------------

/** A ribbon of paving that follows the ground along a road. */
function roadMesh(points: [number, number, number][], half: number, material: THREE.Material) {
  const pts = points.map(([x, z]) => new THREE.Vector2(x, z));
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = a.distanceTo(b);
    const dir = b.clone().sub(a).normalize();
    const side = new THREE.Vector2(-dir.y, dir.x);
    // Run each segment a little past its ends so joints have no gaps.
    const ext = i < pts.length - 2 ? half : 0;
    const steps = Math.ceil(len + ext);
    const across = Math.max(2, Math.round(half));
    const base = pos.length / 3;
    for (let s = 0; s <= steps; s++) {
      const t = Math.min(len + ext, s);
      for (let k = 0; k <= across; k++) {
        const o = (k / across) * 2 - 1;
        const x = a.x + dir.x * t + side.x * o * half;
        const z = a.y + dir.y * t + side.y * o * half;
        pos.push(x, terrainHeight(x, z) + 0.05, z);
      }
    }
    for (let s = 0; s < steps; s++) {
      for (let k = 0; k < across; k++) {
        const r0 = base + s * (across + 1) + k;
        const r1 = r0 + across + 1;
        index.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Flat paving over a district's footprint. */
function groundPatch(cx: number, cz: number, w: number, d: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(cx, terrainHeight(cx, cz) + 0.03, cz);
  mesh.receiveShadow = true;
  return mesh;
}

export { DISTRICTS };
