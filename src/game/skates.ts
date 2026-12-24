import * as THREE from 'three';
import { surface, type Surface } from '../engine/models';
import type { PlayerRig } from './playerModel';
import type { Effects } from './effects';

/**
 * Gale Skates: the hero's jet skates, an original design for this game.
 *
 * A brass under-frame clamps to each boot, riding on three dark wheels with
 * teal hub lights; a copper thruster bell sits behind the heel and throws a
 * flame while the skates push. The gear is built in code and follows the
 * model's foot bones every frame, so it works for any rig.
 */

export const SKATE_ITEM = 'skates';
export const SKATE_NAME = 'Gale Skates';

/** How far the skates lift the soles off the ground (wheels plus frame). */
export const SKATE_LIFT = 0.075;

const BRASS = 0xc89b45;
const COPPER = 0xb5633a;
const RUBBER = 0x24212a;
const TEAL = 0x5ff4e2;
const FLAME_CORE = 0xfff2c0;
const FLAME_EDGE = 0x52d8ff;

function painted(geo: THREE.BufferGeometry, color: number) {
  const c = new THREE.Color(color).convertSRGBToLinear();
  const n = geo.getAttribute('position').count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geo;
}

const ink = new THREE.MeshBasicMaterial({ color: 0x0b0a12, side: THREE.BackSide });

function part(geo: THREE.BufferGeometry, color: number, kind: Surface, outline = true) {
  const mesh = new THREE.Mesh(painted(geo, color), surface(kind));
  mesh.castShadow = kind !== 'glow';
  if (outline && kind !== 'glow') {
    const hull = new THREE.Mesh(geo, ink);
    hull.scale.setScalar(1.12);
    hull.raycast = () => {};
    mesh.add(hull);
  }
  return mesh;
}

/** One skate, +Z toward the toe, origin at the sole of the boot. */
function buildSkate() {
  const g = new THREE.Group();
  // Frame: a long plate with a raised heel cup.
  const plate = part(new THREE.BoxGeometry(0.085, 0.018, 0.27), BRASS, 'metal');
  plate.position.set(0, -0.012, 0.03);
  g.add(plate);
  const cuff = part(new THREE.BoxGeometry(0.095, 0.05, 0.05), COPPER, 'metal');
  cuff.position.set(0, 0.012, -0.085);
  g.add(cuff);
  // Side rails holding the wheel axles.
  for (const s of [-1, 1]) {
    const rail = part(new THREE.BoxGeometry(0.012, 0.03, 0.24), BRASS, 'metal');
    rail.position.set(s * 0.034, -0.035, 0.03);
    g.add(rail);
  }
  // Three wheels with glowing hubs.
  const wheelGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.034, 16).rotateZ(Math.PI / 2);
  const hubGeo = new THREE.TorusGeometry(0.016, 0.004, 6, 14).rotateY(Math.PI / 2);
  const wheels: THREE.Object3D[] = [];
  for (const z of [-0.07, 0.03, 0.13]) {
    const w = new THREE.Group();
    w.position.set(0, -0.047, z);
    w.add(part(wheelGeo, RUBBER, 'matte'));
    for (const s of [-1, 1]) {
      const hub = part(hubGeo, TEAL, 'glow', false);
      hub.position.x = s * 0.018;
      w.add(hub);
    }
    wheels.push(w);
    g.add(w);
  }
  // Thruster bell behind the heel, angled slightly down.
  const bell = part(new THREE.CylinderGeometry(0.022, 0.032, 0.06, 14, 1, true).rotateX(Math.PI / 2), COPPER, 'metal');
  bell.position.set(0, 0.0, -0.135);
  bell.rotation.x = 0.18;
  g.add(bell);
  const throat = part(new THREE.CircleGeometry(0.02, 14).rotateY(Math.PI), TEAL, 'glow', false);
  throat.position.set(0, 0.002, -0.16);
  throat.rotation.x = 0.18;
  g.add(throat);
  // Flame: two nested additive cones pointing back.
  const flame = new THREE.Group();
  flame.position.set(0, 0.004, -0.165);
  flame.rotation.x = 0.18;
  const cone = (r: number, len: number, color: number, opacity: number) => {
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(r, len, 12, 1, true).translate(0, -len / 2, 0).rotateX(Math.PI / 2 + Math.PI),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    m.raycast = () => {};
    return m;
  };
  flame.add(cone(0.03, 0.2, FLAME_EDGE, 0.55), cone(0.016, 0.13, FLAME_CORE, 0.9));
  g.add(flame);
  return { group: g, wheels, flame };
}

const FOOT_BONES = { L: ['footL', 'foot.L', 'LeftFoot', 'mixamorigLeftFoot'], R: ['footR', 'foot.R', 'RightFoot', 'mixamorigRightFoot'] };

export interface SkateVisualState {
  /** 0..1, how much the skates are deployed (they fold away when walking). */
  deployed: number;
  /** Forward speed in m/s, spins the wheels. */
  speed: number;
  /** 0..1 jet push. */
  thrust: number;
  grounded: boolean;
  braking: boolean;
}

/** The pair of skates on the hero's feet, plus their trail effects. */
export class SkateGear {
  private readonly sides: { root: THREE.Group; wheels: THREE.Object3D[]; flame: THREE.Group; bone: THREE.Object3D | null; ankle: number }[] = [];
  private wheelSpin = 0;
  private sparkTimer = 0;
  private trailTimer = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly fwd = new THREE.Vector3();

  constructor(private readonly rig: PlayerRig) {
    for (const side of ['L', 'R'] as const) {
      const s = buildSkate();
      s.group.visible = false;
      rig.root.add(s.group);
      this.sides.push({ root: s.group, wheels: s.wheels, flame: s.flame, bone: null, ankle: 0.07 });
      void side;
    }
  }

  private findBones() {
    (['L', 'R'] as const).forEach((side, i) => {
      const s = this.sides[i];
      if (s.bone) return;
      for (const name of FOOT_BONES[side]) {
        const b = this.rig.root.getObjectByName(name);
        if (b && (b as THREE.Bone).isBone) {
          s.bone = b;
          return;
        }
      }
    });
  }

  /** Root-space positions of the soles, for the trail effects. */
  solePositions() {
    return this.sides.map((s) => s.root.getWorldPosition(new THREE.Vector3()));
  }

  update(dt: number, st: SkateVisualState, effects: Effects | null) {
    this.findBones();
    const show = st.deployed > 0.02;
    this.wheelSpin += (st.speed / 0.028) * dt;
    const root = this.rig.root;
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    const rootQInv = root.getWorldQuaternion(this.tmpQ).invert();
    for (const s of this.sides) {
      s.root.visible = show && root.visible;
      if (!show) continue;
      // Fold up out of sight under the boot as they retract.
      const k = st.deployed;
      s.root.scale.setScalar(0.35 + 0.65 * k);
      if (s.bone) {
        // Bone head sits at the ankle; the sole is a fixed drop below it
        // along the foot's own up, and the toe follows the bone's direction.
        s.bone.getWorldPosition(this.tmp);
        this.tmp.applyMatrix4(rootInv);
        const boneQ = s.bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQInv);
        const along = this.fwd.set(0, 1, 0).applyQuaternion(boneQ);
        // Keep the skate's long axis close to the bone but level-ish.
        const yaw = Math.atan2(along.x, along.z);
        const pitch = -Math.atan2(along.y, Math.hypot(along.x, along.z)) * 0.5;
        s.root.position.set(this.tmp.x, this.tmp.y - ((root.userData.ankleHeight as number | undefined) ?? s.ankle), this.tmp.z);
        s.root.rotation.set(pitch, yaw, 0, 'YXZ');
        s.root.position.addScaledVector(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), 0.03);
      } else {
        // Code-built rigs: hang under the shin proxies.
        const shin = this.sides.indexOf(s) === 0 ? this.rig.shinL : this.rig.shinR;
        shin.getWorldPosition(this.tmp);
        this.tmp.applyMatrix4(rootInv);
        s.root.position.set(this.tmp.x, Math.max(0, this.tmp.y - 0.42), this.tmp.z);
        s.root.rotation.set(0, 0, 0);
      }
      for (const w of s.wheels) w.rotation.x = this.wheelSpin;
      const f = st.thrust * k;
      s.flame.visible = f > 0.03;
      const flicker = 0.75 + Math.random() * 0.5;
      s.flame.scale.set(0.6 + 0.6 * f, 0.6 + 0.6 * f, (0.25 + 1.4 * f) * flicker);
    }

    if (!effects || !show) return;
    // Sparks from the frames when braking hard, dust and jet trails at speed.
    this.sparkTimer -= dt;
    this.trailTimer -= dt;
    if (st.braking && st.grounded && st.speed > 3 && this.sparkTimer <= 0) {
      this.sparkTimer = 0.03;
      for (const s of this.sides) {
        const p = s.root.getWorldPosition(this.tmp);
        effects.burst(p, { count: 3, color: Math.random() < 0.5 ? 0xffc25a : 0xfff0b0, speed: 4, size: 0.035, life: 0.25, gravity: -9 });
      }
    }
    if (this.trailTimer <= 0 && st.speed > 4) {
      this.trailTimer = 0.05;
      for (const s of this.sides) {
        const p = s.root.getWorldPosition(this.tmp);
        if (st.grounded && Math.random() < 0.6) effects.dust(p, 1);
        if (st.thrust > 0.3) {
          s.flame.getWorldPosition(p);
          effects.burst(p, { count: 1, color: FLAME_EDGE, speed: 0.6, size: 0.05, life: 0.22, gravity: 0.5 });
        }
      }
    }
  }
}
