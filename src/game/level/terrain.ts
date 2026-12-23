import * as THREE from 'three';
import { celRamp, model } from '../../engine/models';
import { fbm, mulberry32 } from '../../engine/noise';
import { BOUNDS, CRASH, MARKET, MARKET_RADIUS, pathDistance, terrainHeight } from './layout';

const GRASS_A = new THREE.Color(0x7dc456);
const GRASS_B = new THREE.Color(0x63a846);
const GRASS_DRY = new THREE.Color(0xa6c25a);
const DIRT = new THREE.Color(0xd8b878);
const DIRT_DARK = new THREE.Color(0xa8875a);
const SCORCH = new THREE.Color(0x5a4a3a);
const CLIFF = new THREE.Color(0x6f9448);

const NOISE_GLSL = /* glsl */ `
  float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
  }
`;

/** Painted detail on the ground: brushy patches in the grass, pebbles in the dirt. */
function groundMaterial() {
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: celRamp });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vGround;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGround = position;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec3 vGround;\n${NOISE_GLSL}\nvoid main() {`).replace(
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
      {
        vec2 g = vGround.xz;
        float dirt = smoothstep(0.02, 0.16, diffuseColor.r - diffuseColor.g * 0.72);
        float warp = vnoise(g * 0.7) * 2.0;
        // Grass: broad soft patches, then short strokes that fade with distance.
        float patches = smoothstep(0.42, 0.58, vnoise(g * 0.33 + warp * 0.35));
        float strokes = smoothstep(0.60, 0.72, vnoise(vec2(g.x * 5.0 + warp, g.y * 1.9)));
        float near = 1.0 - smoothstep(14.0, 42.0, length(vViewPosition));
        vec3 grass = diffuseColor.rgb * mix(0.86, 1.08, patches) * (1.0 + strokes * 0.16 * near);
        // Dirt: worn streaks and scattered pebbles.
        float wear = smoothstep(0.45, 0.62, vnoise(g * vec2(1.7, 0.9) + 7.0));
        vec2 cell = floor(g * 2.6);
        vec2 o = vec2(hash2(cell), hash2(cell + 19.0)) * 0.6 + 0.2;
        float d = length(fract(g * 2.6) - o);
        float size = 0.06 + 0.13 * hash2(cell + 5.0);
        float has = step(0.62, hash2(cell + 31.0));
        vec3 soil = diffuseColor.rgb * mix(0.90, 1.05, wear);
        soil = mix(soil, diffuseColor.rgb * 0.72, has * near * (1.0 - smoothstep(size, size + 0.03, d - 0.02)));
        soil = mix(soil, vec3(0.62, 0.56, 0.47), has * near * (1.0 - smoothstep(size - 0.02, size, d)));
        diffuseColor.rgb = mix(grass, soil, dirt);
      }`,
    );
  };
  return mat;
}

/** Heightfield mesh with grass, path dirt and cliff colours baked into vertices. */
export function buildTerrain() {
  const width = BOUNDS.maxX - BOUNDS.minX + 20;
  const depth = BOUNDS.maxZ - BOUNDS.minZ + 20;
  const geo = new THREE.PlaneGeometry(width, depth, Math.round(width), Math.round(depth));
  geo.rotateX(-Math.PI / 2);
  geo.translate((BOUNDS.minX + BOUNDS.maxX) / 2, 0, (BOUNDS.minZ + BOUNDS.maxZ) / 2);

  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);

    const n = fbm(x * 0.08, z * 0.08, 3, 21);
    c.copy(GRASS_A).lerp(GRASS_B, n * 0.6 + 0.5);
    c.lerp(GRASS_DRY, Math.max(0, fbm(x * 0.02, z * 0.02, 2, 5)) * 0.8);

    const pd = pathDistance(x, z);
    const edgeWobble = fbm(x * 0.5, z * 0.5, 2, 33) * 0.6;
    if (pd < 2.8 + edgeWobble) c.copy(DIRT).lerp(DIRT_DARK, Math.max(0, n) * 0.5);
    else if (pd < 3.4 + edgeWobble) c.lerp(DIRT, 0.45);

    const dCrash = Math.hypot(x - CRASH.x + 6, z - CRASH.y + 2);
    if (dCrash < 9) c.lerp(SCORCH, (1 - dCrash / 9) * 0.7);
    else if (dCrash < 15) c.lerp(DIRT, (1 - (dCrash - 9) / 6) * 0.5);

    // Steep ground reads as rock.
    const slope = Math.abs(terrainHeight(x + 0.5, z) - y) + Math.abs(terrainHeight(x, z + 0.5) - y);
    if (slope > 0.5) c.lerp(CLIFF, Math.min(0.8, (slope - 0.5) * 1.5));

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, groundMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

/** Is this spot clear for scenery (not on the path, plaza or crash site)? */
export function openGround(x: number, z: number, margin = 0) {
  if (pathDistance(x, z) < 4 + margin) return false;
  if (Math.hypot(x - MARKET.x, z - MARKET.y) < MARKET_RADIUS + 3 + margin) return false;
  if (Math.hypot(x - CRASH.x, z - CRASH.y) < 15 + margin) return false;
  return true;
}

/** Instanced grass and flowers, swaying in the wind. */
export function buildGroundCover() {
  const group = new THREE.Group();
  const wind = { value: 0 };
  const rand = mulberry32(42);

  const foliage = (sway: number) => {
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: celRamp, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.wind = wind;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'uniform float wind;\nvoid main() {')
        // Light blades like the ground they stand on, not edge-on.
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          vec2 root = instanceMatrix[3].xz;
          float gust = sin(wind * 1.7 + root.x * 0.35 + root.y * 0.22) + 0.5 * sin(wind * 3.9 + root.x * 1.3);
          transformed.xz += vec2(0.8, 0.35) * gust * position.y * position.y * ${sway.toFixed(2)};`,
        );
    };
    mat.customProgramCacheKey = () => `foliage-${sway}`;
    return mat;
  };
  const geometry = (name: string) => (model(name).children[0] as THREE.Mesh).geometry;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();

  // Grass is split into strips along the valley so far-off strips are culled.
  const STRIP = 24;
  const strips = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) / STRIP);
  const lists: { matrix: THREE.Matrix4; color: THREE.Color }[][] = Array.from({ length: strips }, () => []);
  const flowers: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
  const palette = [0xffffff, 0xffc93a, 0xff8fae, 0xa98cff, 0xff8a4a].map((h) => new THREE.Color(h));

  const spot = (x: number, z: number, margin: number) => {
    if (Math.abs(x) > BOUNDS.maxX - 6 || z < BOUNDS.minZ + 6 || z > BOUNDS.maxZ - 6) return false;
    // Grass hugs the path edges too; only keep it off the dirt itself.
    if (pathDistance(x, z) < 3 + margin) return false;
    if (Math.hypot(x - MARKET.x, z - MARKET.y) < MARKET_RADIUS + margin) return false;
    p.set(x, terrainHeight(x, z) - 0.02, z);
    return true;
  };
  const anywhere = (): [number, number] => [BOUNDS.minX + rand() * (BOUNDS.maxX - BOUNDS.minX), BOUNDS.minZ + rand() * (BOUNDS.maxZ - BOUNDS.minZ)];

  for (let tuft = 0; tuft < 22000; tuft++) {
    const [x, z] = anywhere();
    // Meadow patches: thick in places, sparse in others.
    const thick = fbm(x * 0.09, z * 0.09, 2, 77);
    if (rand() > 0.55 + thick * 1.4 || !spot(x, z, 0)) continue;
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    s.setScalar(0.65 + rand() * 0.6 + Math.max(0, thick) * 0.4);
    tint.copy(GRASS_B).lerp(GRASS_A, 0.35 + rand() * 0.65).lerp(GRASS_DRY, rand() * 0.25);
    lists[Math.min(strips - 1, Math.floor((z - BOUNDS.minZ) / STRIP))].push({ matrix: m.compose(p, q, s).clone(), color: tint.clone() });
  }
  // Flowers grow in drifts of one colour.
  for (let drift = 0; drift < 90; drift++) {
    const [cx, cz] = anywhere();
    const color = palette[Math.floor(rand() * palette.length)];
    for (let i = 0; i < 9; i++) {
      if (!spot(cx + (rand() - 0.5) * 5, cz + (rand() - 0.5) * 5, 0.5)) continue;
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      s.setScalar(0.8 + rand() * 0.6);
      flowers.push({ matrix: m.compose(p, q, s).clone(), color });
    }
  }

  const scatter = (name: string, mat: THREE.Material, items: typeof flowers, tinted: boolean) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geometry(name), mat, items.length);
    items.forEach((it, i) => {
      im.setMatrixAt(i, it.matrix);
      if (tinted) im.setColorAt(i, it.color);
    });
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  };
  const grassMat = foliage(0.35);
  const flowerMat = foliage(0.5);
  for (const list of lists) scatter('grass', grassMat, list, true);
  scatter('petals0', flowerMat, flowers.filter((_, i) => i % 9 < 5), true);
  scatter('petals1', flowerMat, flowers.filter((_, i) => i % 9 >= 5), true);
  scatter('stem', flowerMat, flowers, false);
  return { group, wind };
}
