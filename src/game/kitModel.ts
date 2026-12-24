import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { character } from '../engine/models';
import { buildClipRig, type ClipRigSpec } from './clipRig';

/** Kit Marrow, the hero: modelled, rigged and animated by tools/blender/kit.py. */
const KIT: ClipRigSpec = {
  bones: {
    torso: 'spine',
    head: 'head',
    armL: 'upper_armL',
    armR: 'upper_armR',
    forearmL: 'forearmL',
    forearmR: 'forearmR',
    legL: 'thighL',
    legR: 'thighR',
    shinL: 'shinL',
    shinR: 'shinR',
  },
  chest: 'chest',
  shoulderL: 'clavicleL',
  handL: 'handL',
  muzzle: { bone: 'forearmL', reach: 0.15 },
  chains: ['L', 'R'].map((s) => ({
    bones: [1, 2, 3, 4].map((i) => `scarf${i}${s}`),
    gains: [0.8, 0.75, 0.7, 0.6],
    back: 1 as const,
    flutter: 0.12,
  })),
  hips: 'hips',
  feet: ['footL', 'footR'],
  landStart: 0,
  jumpAirborne: 0.3,
};

export function buildKitModel() {
  const { scene, animations } = character('kit');
  return buildClipRig(KIT, (use) => use({ model: cloneSkinned(scene), clips: animations }));
}
