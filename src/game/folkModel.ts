import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { character } from '../engine/models';

export type FolkId = 'bex' | 'vendor' | 'kid' | 'dealer' | 'elder' | 'guard' | 'baker' | 'traveler';

const LOOK_EVERY = 9;

/**
 * A townsperson from folk.glb (tools/blender/folk.py). Everyone shares one
 * skeleton and set of clips; each person is a mesh on it.
 */
export class Folk {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly idle: THREE.AnimationAction;
  private readonly look: THREE.AnimationAction;
  private readonly walk: THREE.AnimationAction;
  private walkW = 0;
  private lookW = 0;
  private lookIn = 2 + Math.random() * LOOK_EVERY;

  /** `file` is the rigged file the person comes from: folk.glb, or streetfolk.glb for passers-by. */
  constructor(id: FolkId | (string & {}), height = 1, file = 'folk') {
    const { scene, animations } = character(file);
    const body = cloneSkinned(scene);
    const others: THREE.Object3D[] = [];
    body.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && !belongsTo(o, id)) others.push(o);
    });
    for (const o of others) o.removeFromParent();
    body.scale.setScalar(height);
    this.root.add(body);

    this.mixer = new THREE.AnimationMixer(body);
    const action = (name: string) => {
      const a = this.mixer.clipAction(THREE.AnimationClip.findByName(animations, name)!);
      a.play();
      a.setEffectiveWeight(0);
      return a;
    };
    this.idle = action('idle');
    this.look = action('idleLook');
    this.look.setLoop(THREE.LoopOnce, 1);
    this.walk = action('walk');
    // Nobody should breathe in step with their neighbour.
    this.idle.time = Math.random() * 2.8;
    this.idle.timeScale = 0.85 + Math.random() * 0.3;
    this.update(false, false, 0);
  }

  update(walking: boolean, attentive: boolean, dt: number) {
    const ease = (v: number, to: number, rate: number) => v + Math.sign(to - v) * Math.min(Math.abs(to - v), dt * rate);
    this.lookIn -= dt;
    if (this.lookIn < 0 && !walking && !attentive) {
      this.lookIn = LOOK_EVERY + Math.random() * LOOK_EVERY;
      this.look.reset().play();
    }
    const looking = this.look.isRunning() && !walking && !attentive;
    this.walkW = ease(this.walkW, walking ? 1 : 0, 5);
    this.lookW = ease(this.lookW, looking ? 1 : 0, 3);
    this.walk.setEffectiveWeight(this.walkW);
    this.look.setEffectiveWeight(this.lookW * (1 - this.walkW));
    this.idle.setEffectiveWeight((1 - this.lookW) * (1 - this.walkW));
    this.mixer.update(dt);
  }
}

/** Multi-material people load as a named group of meshes, others as one mesh. */
function belongsTo(o: THREE.Object3D, id: string) {
  return [o.name, o.parent?.name ?? ''].some((n) => n === id || n.startsWith(`${id}_`) || n.startsWith(`${id}-`));
}
