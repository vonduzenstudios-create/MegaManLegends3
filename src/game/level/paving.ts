import * as THREE from 'three';
import { celRamp } from '../../engine/models';

const COMMON = /* glsl */ `
  varying vec3 vPave;
  float pHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  /** One stone: x = 1 inside, 0 in the joint; y = 1 on its lit upper edge. */
  vec2 stone(vec2 uv, vec2 size, float joint) {
    vec2 d = min(uv, 1.0 - uv) * size;
    float e = min(d.x, d.y);
    float aa = fwidth(e) + 0.004;
    return vec2(smoothstep(joint, joint + aa, e), 1.0 - smoothstep(joint + 0.03, joint + 0.03 + aa, e));
  }
`;

/** Shares one set-up between floors whose pattern is worked out per pixel, so it stays sharp up close. */
function patterned(key: string, body: string, uniforms: Record<string, THREE.IUniform>) {
  const mat = new THREE.MeshToonMaterial({ gradientMap: celRamp });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vPave;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPave = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${COMMON}\nuniform vec2 uCentre;\nuniform float uRadius;\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ ${body} }`);
  };
  mat.customProgramCacheKey = () => `paving-${key}`;
  return mat;
}

/** Town paving: rings of setts around the fountain, squared flags outside. */
export function pavingMaterial(centre: THREE.Vector2, radius: number) {
  return patterned(
    'plaza',
    /* glsl */ `
      vec2 g = vPave.xz - uCentre;
      float r = length(g);
      vec2 s; vec2 id;
      vec3 a = vec3(0.60, 0.49, 0.35), b = vec3(0.74, 0.62, 0.46);
      if (r < uRadius) {
        float ring = floor(r / 0.62);
        float n = max(6.0, floor(6.2832 * (ring + 0.5) * 0.62 / 0.92));
        float t = (atan(g.x, g.y) / 6.2832 + 0.5) * n + pHash(vec2(ring, 3.0));
        id = vec2(mod(floor(t), n), ring);
        s = stone(vec2(fract(t), fract(r / 0.62)), vec2(6.2832 * r / n, 0.62), 0.028);
        // Every fifth ring is laid in teal and saffron tile.
        if (mod(ring, 6.0) == 0.0 && ring > 5.0) {
          a = mod(id.x, 2.0) < 0.5 ? vec3(0.09, 0.33, 0.34) : vec3(0.80, 0.42, 0.08);
          b = a * 1.18;
        }
      } else {
        float row = floor(g.y / 0.85);
        float x = g.x / 1.35 + pHash(vec2(row, 1.0));
        id = vec2(floor(x), row) + 50.0;
        s = stone(vec2(fract(x), fract(g.y / 0.85)), vec2(1.35, 0.85), 0.032);
      }
      float h = pHash(id);
      vec3 c = mix(a, b, floor(h * 4.0) / 3.0);
      c *= 1.0 + 0.10 * s.y;
      diffuseColor.rgb = mix(vec3(0.27, 0.21, 0.16), c, s.x);
    `,
    { uCentre: { value: centre }, uRadius: { value: radius } },
  );
}

/** Ruin floor: big fitted slabs, some inlaid with a faint glowing trace. */
export function ruinFloorMaterial(centre: THREE.Vector2, radius: number) {
  return patterned(
    'ruin',
    /* glsl */ `
      vec2 g = vPave.xz - uCentre;
      float r = length(g);
      vec2 id; vec2 s;
      if (r < uRadius) {
        float ring = floor(r / 1.5);
        float n = max(5.0, floor(6.2832 * (ring + 0.5) * 1.5 / 2.4));
        float t = (atan(g.x, g.y) / 6.2832 + 0.5) * n + 0.5 * mod(ring, 2.0);
        id = vec2(mod(floor(t), n), ring);
        s = stone(vec2(fract(t), fract(r / 1.5)), vec2(6.2832 * r / n, 1.5), 0.03);
      } else {
        vec2 q = g / 2.0;
        id = floor(q) + 90.0;
        vec2 f = fract(q);
        // Split some slabs in two so the grid never looks printed.
        if (pHash(id) < 0.35) { float half_ = floor(f.x * 2.0); id += half_ * 0.37; f.x = fract(f.x * 2.0); s = stone(f, vec2(1.0, 2.0), 0.03); }
        else s = stone(f, vec2(2.0), 0.03);
      }
      float h = pHash(id + 0.5);
      vec3 c = mix(vec3(0.15, 0.15, 0.20), vec3(0.24, 0.23, 0.28), floor(h * 4.0) / 3.0);
      c *= 1.0 + 0.22 * s.y;
      diffuseColor.rgb = mix(vec3(0.05, 0.05, 0.075), c, s.x);
    `,
    { uCentre: { value: centre }, uRadius: { value: radius } },
  );
}

/** City streets: small setts in courses, worn smooth and darker toward the middle. */
export function streetMaterial() {
  return patterned(
    'street',
    /* glsl */ `
      vec2 g = vPave.xz;
      float row = floor(g.y / 0.55);
      float x = g.x / 0.8 + 0.5 * mod(row, 2.0) + pHash(vec2(row, 7.0)) * 0.2;
      vec2 id = vec2(floor(x), row);
      vec2 s = stone(vec2(fract(x), fract(g.y / 0.55)), vec2(0.8, 0.55), 0.03);
      float h = pHash(id);
      vec3 c = mix(vec3(0.50, 0.46, 0.42), vec3(0.66, 0.60, 0.52), floor(h * 4.0) / 3.0);
      if (h > 0.93) c = vec3(0.62, 0.42, 0.26);
      c *= 1.0 + 0.10 * s.y;
      diffuseColor.rgb = mix(vec3(0.24, 0.21, 0.19), c, s.x);
    `,
    {},
  );
}

/** Pavements and yards: big square flags. */
export function flagstoneMaterial() {
  return patterned(
    'flags',
    /* glsl */ `
      vec2 q = vPave.xz / 1.6;
      vec2 id = floor(q);
      vec2 f = fract(q);
      if (pHash(id) < 0.3) { id += floor(f.y * 2.0) * 0.41; f.y = fract(f.y * 2.0); }
      vec2 s = stone(f, vec2(1.6, pHash(id) < 0.3 ? 0.8 : 1.6), 0.035);
      float h = pHash(id + 0.3);
      vec3 c = mix(vec3(0.70, 0.64, 0.55), vec3(0.82, 0.76, 0.66), floor(h * 4.0) / 3.0);
      c *= 1.0 + 0.08 * s.y;
      diffuseColor.rgb = mix(vec3(0.36, 0.32, 0.28), c, s.x);
    `,
    {},
  );
}
