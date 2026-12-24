import type * as THREE from 'three';

/** Joint pivots the animator drives. */
export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  /** Where arc shots leave from. */
  muzzle: THREE.Object3D;
  /**
   * Rigs with their own animation clips implement this. It runs after the
   * procedural joint animation each frame, so a model can play clips and
   * only borrow the proxy joints it needs (aiming arm, kicking leg).
   */
  drive?: (state: AnimState, dt: number) => void;
}

/** What the player is doing this frame, for clip-driven rigs. */
export interface AnimState {
  /** Horizontal speed as a fraction of top speed, 0..1. */
  speed: number;
  /** World-space velocity. */
  vel: THREE.Vector3;
  /** Facing change per second, radians. */
  yawRate: number;
  grounded: boolean;
  /** True on the frame a jump starts. */
  justJumped: boolean;
  /** Downward speed on the frame the player touched down, else 0. */
  landingSpeed: number;
  /** Kick progress 0..1, or -1 when not kicking. */
  kick: number;
  aiming: boolean;
  hurt: boolean;
  dead: boolean;
  /** World direction to the lock-on target, if any. */
  lookDir: THREE.Vector3 | null;
  /**
   * 0..1 blend into the jet-skate stance. The legs, torso and arms then come
   * from the proxy joints, and the hips drop so the feet sit on the skates.
   */
  skate?: number;
  /** How high above the ground the soles ride on skates. */
  skateLift?: number;
}
