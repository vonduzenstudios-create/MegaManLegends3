import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPacked } from './assets';

/**
 * Models made in Blender (tools/blender) and how the game shades them.
 *
 * Models carry no textures: colour, ambient occlusion and edge wear are baked
 * into vertex colours, and each part names one of four surfaces: matte,
 * metal, glass or glow. All surfaces share a soft-stepped cel ramp, a rim
 * light and a cheap painted reflection, so everything reads as one world.
 */

export type Surface = 'matte' | 'metal' | 'glass' | 'glow';

/** Tints shared by every surface; the game swaps them when you go underground. */
export const surroundings = {
  sky: { value: new THREE.Color(0x9fd4ff) },
  ground: { value: new THREE.Color(0x6f7f4c) },
  rim: { value: new THREE.Color(0xdff1ff) },
  rimStrength: { value: 0.34 },
};

/** How far past white glowing parts go; above 1 they bloom. */
export const glowStrength = { value: 1.9 };

/** Cel ramp: three clear bands with slightly feathered edges. */
export const celRamp = (() => {
  const n = 128;
  const data = new Uint8Array(n);
  const step = (a: number, b: number, x: number) => {
    const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    data[i] = 255 * (0.3 + 0.36 * step(0.46, 0.53, x) + 0.34 * step(0.7, 0.76, x));
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
})();

function makeSurface(kind: Surface): THREE.Material {
  if (kind === 'glow') {
    // Glow is pushed past white so the renderer's bloom picks it up.
    const glow = new THREE.MeshBasicMaterial({ name: kind, vertexColors: true });
    glow.onBeforeCompile = (shader) => {
      shader.uniforms.uGlow = glowStrength;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform float uGlow;\nvoid main() {')
        .replace('#include <opaque_fragment>', 'outgoingLight *= uGlow;\n#include <opaque_fragment>');
    };
    glow.customProgramCacheKey = () => 'surface-glow';
    return glow;
  }
  const mat = new THREE.MeshToonMaterial({ name: kind, vertexColors: true, gradientMap: celRamp });
  const gloss = { matte: 0, metal: 0.75, glass: 0.9 }[kind];
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSky = surroundings.sky;
    shader.uniforms.uGround = surroundings.ground;
    shader.uniforms.uRim = surroundings.rim;
    shader.uniforms.uRimStrength = surroundings.rimStrength;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uSky;\nuniform vec3 uGround;\nuniform vec3 uRim;\nuniform float uRimStrength;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 toEye = normalize(vViewPosition);
        float facing = saturate(dot(normal, toEye));
        vec3 worldN = inverseTransformDirection(normal, viewMatrix);
        ${
          gloss
            ? /* glsl */ `
        // Painted reflection: bright sky, a dark horizon line, warm ground.
        vec3 r = inverseTransformDirection(reflect(-toEye, normal), viewMatrix);
        vec3 env = mix(uGround * 0.55, uSky, smoothstep(-0.05, 0.12, r.y));
        env = mix(env, vec3(1.0), smoothstep(0.62, 0.70, r.y) * 0.75);
        env *= mix(0.35, 1.0, smoothstep(0.0, 0.18, abs(r.y + 0.02)));
        float lit = saturate(dot(reflectedLight.directDiffuse, vec3(0.6)));
        ${
          kind === 'metal'
            ? 'outgoingLight = outgoingLight * 0.62 + env * diffuseColor.rgb * (0.55 + lit) * float(0.75);'
            : 'outgoingLight = outgoingLight * 0.7 + env * (0.16 + 0.5 * pow(1.0 - facing, 2.0));'
        }`
            : ''
        }
        // Rim light from the sky, stepped like the rest of the shading.
        float rim = smoothstep(0.62, 0.80, 1.0 - facing) * smoothstep(-0.35, 0.55, worldN.y);
        outgoingLight += uRim * (diffuseColor.rgb * 0.8 + 0.06) * rim * uRimStrength;
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `surface-${kind}`;
  return mat;
}

const surfaces = new Map<Surface, THREE.Material>();
export function surface(kind: Surface) {
  let m = surfaces.get(kind);
  if (!m) surfaces.set(kind, (m = makeSurface(kind)));
  return m;
}

/**
 * Ink outline as an inverted hull. It reuses the model's own geometry and
 * pushes it along `aOutline` (welded normals), coloured as a dark shade of
 * whatever it surrounds.
 */
function makeOutline(thickness: number) {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.thickness = { value: thickness };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float thickness;\nattribute vec3 aOutline;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        vec3 ink = aOutline;
        #ifdef USE_SKINNING
          ink = (skinMatrix * vec4(ink, 0.0)).xyz;
        #endif
        float inkLength = length(aOutline);
        if (inkLength > 0.0) mvPosition.xyz += normalize(normalMatrix * ink) * inkLength * thickness * clamp(-mvPosition.z * 0.12, 0.5, 3.0);
        gl_Position = projectionMatrix * mvPosition;`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb = diffuseColor.rgb * 0.14 + vec3(0.006, 0.005, 0.014);',
    );
  };
  mat.customProgramCacheKey = () => 'ink-outline';
  return mat;
}
const outlines = { scenery: makeOutline(0.02), character: makeOutline(0.0125) };
/** Is this one of the ink outline materials? */
export const isOutline = (m: THREE.Material) => m === outlines.scenery || m === outlines.character;

/** Unpack quantised attributes and add outline directions. */
function unpack(geo: THREE.BufferGeometry) {
  const floats = (name: string, size: number, fn = (v: number) => v) => {
    const a = geo.getAttribute(name);
    const out = new Float32Array(a.count * size);
    const get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = fn(get[k].call(a, i));
    return out;
  };
  const color = geo.getAttribute('color');
  const n = color.count;
  const pos = floats('position', 3);
  const nor = floats('normal', 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));

  // Weld by position so hard-edged corners don't split the outline open.
  const ids = new Int32Array(n);
  const seen = new Map<string, number>();
  const sums: number[] = [];
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] * 8192)},${Math.round(pos[i * 3 + 1] * 8192)},${Math.round(pos[i * 3 + 2] * 8192)}`;
    let id = seen.get(key);
    if (id === undefined) {
      seen.set(key, (id = sums.length / 3));
      sums.push(0, 0, 0);
    }
    ids[i] = id;
    for (let k = 0; k < 3; k++) sums[id * 3 + k] += nor[i * 3 + k];
  }
  const ink = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const j = ids[i] * 3;
    const l = color.getW(i) / (Math.hypot(sums[j], sums[j + 1], sums[j + 2]) || 1);
    for (let k = 0; k < 3; k++) ink[i * 3 + k] = sums[j + k] * l;
  }
  geo.setAttribute('aOutline', new THREE.BufferAttribute(ink, 3));
  // Stored as square roots; see tools/pack-models.mjs.
  geo.setAttribute('color', new THREE.BufferAttribute(floats('color', 3, (v) => v * v), 3));
}

/** Swap in the game's surfaces and add outline hulls. */
function dress(root: THREE.Object3D, thickness: keyof typeof outlines) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const mesh of meshes) {
    const kind = (mesh.material as THREE.Material).name as Surface;
    unpack(mesh.geometry);
    mesh.material = surface(kind);
    if (kind === 'glow') continue;
    mesh.castShadow = true;
    // Characters don't shadow themselves: on small curved parts it reads as
    // dirt under cel shading. Their baked occlusion does that job.
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
    mesh.receiveShadow = !skinned;
    let hull: THREE.Mesh;
    if (skinned) {
      const s = new THREE.SkinnedMesh(mesh.geometry, outlines[thickness]);
      s.bind((mesh as THREE.SkinnedMesh).skeleton, (mesh as THREE.SkinnedMesh).bindMatrix);
      s.position.copy(mesh.position);
      s.quaternion.copy(mesh.quaternion);
      s.scale.copy(mesh.scale);
      mesh.parent!.add(s);
      mesh.frustumCulled = s.frustumCulled = false;
      hull = s;
    } else {
      hull = new THREE.Mesh(mesh.geometry, outlines[thickness]);
      mesh.add(hull);
    }
    hull.name = `${mesh.name}-ink`;
    hull.raycast = () => {};
  }
}

const parts = new Map<string, THREE.Object3D>();
const rigs = new Map<string, GLTF>();

async function parse(file: string) {
  return new GLTFLoader().parseAsync(await loadPacked(`models/${file}.glbz`), '');
}

/** Load scenery files; every top-level object becomes available by name. */
export async function loadScenery(files: string[]) {
  await Promise.all(
    files.map(async (file) => {
      const { scene } = await parse(file);
      scene.updateMatrixWorld(true);
      for (const node of [...scene.children]) {
        // Quantised meshes come with an unpacking transform; bake it in.
        const group = new THREE.Group();
        node.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const flat = new THREE.Mesh(m.geometry.clone(), m.material); // files share identical parts
          group.add(flat);
          flat.matrix.copy(m.matrixWorld);
          flat.matrix.decompose(flat.position, flat.quaternion, flat.scale);
        });
        dress(group, 'scenery');
        for (const m of group.children as THREE.Mesh[]) {
          m.updateMatrix();
          m.geometry.applyMatrix4(m.matrix);
          m.position.set(0, 0, 0);
          m.quaternion.identity();
          m.scale.set(1, 1, 1);
        }
        group.name = node.name;
        parts.set(node.name, group);
      }
    }),
  );
}

/** Load a rigged character file, dressed and ready to clone. */
export async function loadCharacters(file: string) {
  const gltf = await parse(file);
  dress(gltf.scene, 'character');
  rigs.set(file, gltf);
}

/** A copy of a scenery model (geometry and materials are shared). */
export function model(name: string): THREE.Group {
  const src = parts.get(name);
  if (!src) throw new Error(`No model called ${name}`);
  return src.clone() as THREE.Group;
}

export function character(file: string): GLTF {
  const g = rigs.get(file);
  if (!g) throw new Error(`Character file ${file} isn't loaded`);
  return g;
}

/** Give one model its own glow material, so it can pulse or change colour. */
export function ownGlow(root: THREE.Object3D) {
  const src = surface('glow') as THREE.MeshBasicMaterial;
  const mat = src.clone();
  mat.onBeforeCompile = src.onBeforeCompile;
  mat.customProgramCacheKey = src.customProgramCacheKey;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material === surface('glow')) m.material = mat;
  });
  return mat;
}
