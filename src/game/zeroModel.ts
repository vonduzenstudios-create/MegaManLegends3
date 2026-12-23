import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadAsset } from '../engine/assets';
import { toon } from '../engine/toon';
import { buildClipRig, type ClipModel, type ClipRigSpec } from './clipRig';

/**
 * The previous hero, from a purchased rigged model (public/models/zero.glb,
 * made from the FBX by tools/convert-zero.mjs). Kept so the two can be
 * compared: open the game with ?hero=zero.
 */
const HEIGHT = 1.7;
const OUTLINE = 0.018;
// The model's eye decal pointed at a texture that didn't ship with the FBX.
const EYE_COLOR = 0x2a8a3e;

const ZERO: ClipRigSpec = {
  bones: {
    torso: 'mixamorigSpine',
    head: 'mixamorigHead',
    armL: 'mixamorigLeftArm',
    armR: 'mixamorigRightArm',
    forearmL: 'mixamorigLeftForeArm',
    forearmR: 'mixamorigRightForeArm',
    legL: 'mixamorigLeftUpLeg',
    legR: 'mixamorigRightUpLeg',
    shinL: 'mixamorigLeftLeg',
    shinR: 'mixamorigRightLeg',
  },
  chest: 'mixamorigSpine1',
  shoulderL: 'mixamorigLeftShoulder',
  handL: 'mixamorigLeftHand',
  muzzle: { bone: 'mixamorigLeftHand', reach: 0.1 },
  chains: [{ bones: ['mixamorigHair001', 'mixamorigHair002', 'mixamorigHair003'], gains: [0.5, 0.95, 1.4], back: -1, flutter: 0 }],
  landStart: 0.42,
  jumpAirborne: 0.45,
};

let loading: Promise<GLTF> | null = null;

const outlineMaterial = (() => {
  const mat = new THREE.MeshBasicMaterial({ color: 0x1a1a24, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.thickness = { value: OUTLINE };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float thickness;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        // Push the skinned hull out along its normal in view space, scaled
        // with distance like the outlines on the code-built meshes.
        vec3 outlineN = normalize(normalMatrix * objectNormal);
        mvPosition.xyz += outlineN * thickness * clamp(-mvPosition.z * 0.12, 0.6, 3.0);
        gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  return mat;
})();

export function buildZeroModel() {
  loading ??= loadAsset('models/zero.glb').then((data) => new GLTFLoader().parseAsync(data, ''));
  return buildClipRig(ZERO, (use) => void loading!.then((gltf) => use(prepare(gltf))));
}

function prepare(gltf: GLTF): ClipModel {
  const model = cloneSkinned(gltf.scene);
  const skinned: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
  });

  // Fit to game scale: feet on the ground, HEIGHT tall, facing +Z.
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const s = HEIGHT / (box.max.y - box.min.y);
  model.scale.setScalar(s);
  model.position.y = -box.min.y * s;

  // Cel-shade: swap every material for the shared toon ramp and give each
  // skinned mesh an inverted-hull twin for the ink outline.
  for (const mesh of skinned) {
    const mats = ([] as THREE.Material[]).concat(mesh.material);
    const toonMats = mats.map((m) => {
      const src = m as THREE.MeshStandardMaterial;
      return src.name.startsWith('Material') ? toon(EYE_COLOR) : toon(src.color);
    });
    mesh.material = Array.isArray(mesh.material) ? toonMats : toonMats[0];
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    // A single material draws the whole geometry, ignoring its groups.
    const hull = new THREE.SkinnedMesh(mesh.geometry, outlineMaterial);
    hull.bind(mesh.skeleton, mesh.bindMatrix);
    hull.frustumCulled = false;
    hull.raycast = () => {};
    mesh.parent!.add(hull);
    hull.position.copy(mesh.position);
    hull.quaternion.copy(mesh.quaternion);
    hull.scale.copy(mesh.scale);
  }
  return { model, clips: gltf.animations };
}
