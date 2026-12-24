import * as THREE from 'three';

/**
 * Visual effects: GPU-drawn particle sprites (one draw call per blend mode),
 * pooled flash lights and shockwave rings.
 *
 * Every call is fire-and-forget and cheap; call them as often as you like.
 * Colours brighter than 1 (the `hot` option) bloom.
 */

const MAX = 4096;

interface BurstOpts {
  count?: number;
  color?: THREE.ColorRepresentation;
  speed?: number;
  size?: number;
  life?: number;
  gravity?: number;
  /** Multiplies the colour past white so it blooms (additive sprites only). */
  hot?: number;
  /** Air drag per second (0 = none). */
  drag?: number;
  /** Bias the burst along a direction (unit vector), 0..1 how strongly. */
  dir?: THREE.Vector3;
  spread?: number;
}

const vertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const fragment = /* glsl */ `
  uniform float uSoft;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    float a = mix(1.0 - smoothstep(0.55, 1.0, d), pow(1.0 - d, 1.6), uSoft) * vAlpha;
    // Cel-style smoke: two flat tones instead of a gradient.
    gl_FragColor = vec4(vColor * mix(1.0, 0.82 + 0.18 * step(0.0, -p.y + p.x * 0.3), 1.0 - uSoft), a);
  }`;

class ParticleLayer {
  readonly points: THREE.Points;
  count = 0;
  pos = new Float32Array(MAX * 3);
  col = new Float32Array(MAX * 3);
  size = new Float32Array(MAX);
  alpha = new Float32Array(MAX);
  vel = new Float32Array(MAX * 3);
  base = new Float32Array(MAX * 3);
  life = new Float32Array(MAX);
  maxLife = new Float32Array(MAX);
  startSize = new Float32Array(MAX);
  gravity = new Float32Array(MAX);
  drag = new Float32Array(MAX);
  grow = new Uint8Array(MAX);
  private geo = new THREE.BufferGeometry();
  private attrs: THREE.BufferAttribute[];
  readonly material: THREE.ShaderMaterial;

  constructor(additive: boolean) {
    const a = (arr: Float32Array, n: number) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    this.attrs = [a(this.pos, 3), a(this.col, 3), a(this.size, 1), a(this.alpha, 1)];
    this.geo.setAttribute('position', this.attrs[0]);
    this.geo.setAttribute('aColor', this.attrs[1]);
    this.geo.setAttribute('aSize', this.attrs[2]);
    this.geo.setAttribute('aAlpha', this.attrs[3]);
    this.material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uScale: { value: 500 }, uSoft: { value: additive ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    this.points.onBeforeRender = (renderer, _s, camera) => {
      const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 60;
      this.material.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    };
  }

  spawn(at: THREE.Vector3, color: THREE.Color, strength: number) {
    if (this.count >= MAX) return -1;
    const i = this.count++;
    this.pos.set([at.x, at.y, at.z], i * 3);
    this.base.set([color.r * strength, color.g * strength, color.b * strength], i * 3);
    this.grow[i] = 0;
    this.drag[i] = 0;
    return i;
  }

  update(dt: number) {
    for (let i = this.count - 1; i >= 0; i--) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.remove(i);
        continue;
      }
      const k = i * 3;
      const damp = this.drag[i] ? Math.exp(-this.drag[i] * dt) : 1;
      this.vel[k] *= damp;
      this.vel[k + 2] *= damp;
      this.vel[k + 1] = this.vel[k + 1] * damp + this.gravity[i] * dt;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      if (this.grow[i]) {
        this.size[i] = this.startSize[i] * (1 + (1 - t) * 3);
        this.alpha[i] = Math.min(0.8, t) * Math.min(1, (1 - t) * 6);
      } else {
        this.size[i] = this.startSize[i] * (0.35 + 0.65 * t);
        this.alpha[i] = Math.min(1, t * 1.6);
      }
      // Hot sparks cool from white-hot toward their colour.
      const heat = 1 + Math.max(0, t - 0.6) * 1.5;
      this.col[k] = this.base[k] * heat;
      this.col[k + 1] = this.base[k + 1] * heat;
      this.col[k + 2] = this.base[k + 2] * heat;
    }
    this.geo.setDrawRange(0, this.count);
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  private remove(i: number) {
    const j = --this.count;
    if (i === j) return;
    const copy3 = (arr: Float32Array) => arr.copyWithin(i * 3, j * 3, j * 3 + 3);
    copy3(this.pos);
    copy3(this.col);
    copy3(this.vel);
    copy3(this.base);
    for (const arr of [this.size, this.alpha, this.life, this.maxLife, this.startSize, this.gravity, this.drag]) arr[i] = arr[j];
    this.grow[i] = this.grow[j];
  }

  clear() {
    this.count = 0;
  }
}

interface Flash {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  peak: number;
}

interface Ring {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  radius: number;
}

const ringGeo = new THREE.RingGeometry(0.85, 1, 48, 1).rotateX(-Math.PI / 2);
const tmpColor = new THREE.Color();
const tmpVec = new THREE.Vector3();

export class Effects {
  private glow = new ParticleLayer(true);
  private soft = new ParticleLayer(false);
  private flashes: Flash[] = [];
  private rings: Ring[] = [];
  private ringPool: THREE.Mesh[] = [];

  constructor(private scene: THREE.Scene) {
    scene.add(this.glow.points, this.soft.points);
    // A fixed number of lights, so materials never recompile mid-fight.
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 10, 2);
      scene.add(light);
      this.flashes.push({ light, life: 0, maxLife: 1, peak: 0 });
    }
  }

  /** Bright additive sparks. Bright colours bloom; `hot` pushes them further. */
  burst(pos: THREE.Vector3, opts: BurstOpts = {}) {
    const { count = 10, color = 0xffe680, speed = 5, size = 0.08, life = 0.35, gravity = -6, hot = 1.6, drag = 0, dir, spread = 1 } = opts;
    tmpColor.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.glow.spawn(pos, tmpColor, hot);
      if (i < 0) return;
      tmpVec.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
      if (dir) tmpVec.multiplyScalar(spread).add(dir).normalize();
      tmpVec.multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      this.glow.vel.set([tmpVec.x, tmpVec.y, tmpVec.z], i * 3);
      this.glow.life[i] = this.glow.maxLife[i] = life * (0.6 + Math.random() * 0.4);
      // Sprites are drawn as discs; scale up from the old mesh radius.
      this.glow.startSize[i] = size * 2.6 * (0.6 + Math.random() * 0.8);
      this.glow.gravity[i] = gravity;
      this.glow.drag[i] = drag;
    }
  }

  /** Flat-shaded puffs that block light: dust, smoke, debris clouds. */
  puff(pos: THREE.Vector3, opts: { count?: number; color?: THREE.ColorRepresentation; speed?: number; size?: number; life?: number; rise?: number; jitter?: number } = {}) {
    const { count = 1, color = 0x555055, speed = 0.4, size = 0.4, life = 2.5, rise = 1.6, jitter = 0.6 } = opts;
    tmpColor.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.soft.spawn(pos, tmpColor, 1);
      if (i < 0) return;
      this.soft.pos[i * 3] += (Math.random() - 0.5) * jitter;
      this.soft.pos[i * 3 + 2] += (Math.random() - 0.5) * jitter;
      this.soft.vel.set([(Math.random() - 0.5) * speed * 2, rise * (0.7 + Math.random() * 0.5), (Math.random() - 0.5) * speed * 2], i * 3);
      this.soft.life[i] = this.soft.maxLife[i] = life * (0.8 + Math.random() * 0.4);
      this.soft.startSize[i] = size * 2.2 * (0.8 + Math.random() * 0.5);
      this.soft.gravity[i] = 0.1;
      this.soft.drag[i] = 1.2;
      this.soft.grow[i] = 1;
    }
  }

  /** A brief light that lights up the surroundings (max three at once). */
  light(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0xffc060, intensity = 30, range = 9, life = 0.25) {
    const f = this.flashes.reduce((a, b) => (a.life / a.maxLife < b.life / b.maxLife ? a : b));
    f.light.position.copy(pos);
    f.light.color.set(color);
    f.light.distance = range;
    f.life = f.maxLife = life;
    f.peak = intensity;
    f.light.intensity = intensity;
  }

  /** An expanding ground ring, for stomps, landings and blasts. */
  shockwave(pos: THREE.Vector3, opts: { color?: THREE.ColorRepresentation; radius?: number; life?: number } = {}) {
    const { color = 0xfff0c0, radius = 4, life = 0.45 } = opts;
    const mesh =
      this.ringPool.pop() ??
      new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    (mesh.material as THREE.MeshBasicMaterial).color.set(color).multiplyScalar(1.6);
    mesh.position.copy(pos).setY(pos.y + 0.05);
    mesh.scale.setScalar(0.1);
    this.scene.add(mesh);
    this.rings.push({ mesh, life, maxLife: life, radius });
  }

  explosion(pos: THREE.Vector3, scale = 1) {
    this.burst(pos, { count: Math.round(26 * scale), color: 0xffa030, speed: 8 * scale, size: 0.11 * scale, life: 0.55, gravity: 2, hot: 2.2, drag: 2.5 });
    this.burst(pos, { count: Math.round(14 * scale), color: 0xfff4d0, speed: 4 * scale, size: 0.22 * scale, life: 0.25, gravity: 0, hot: 3 });
    this.burst(pos, { count: Math.round(16 * scale), color: 0xffd070, speed: 12 * scale, size: 0.05, life: 0.8, gravity: -14, hot: 2.5 });
    this.puff(pos, { count: Math.round(7 * scale), color: 0x6a6266, speed: 1.4 * scale, size: 0.26 * scale, life: 1.1, rise: 1.4, jitter: 0.7 * scale });
    this.shockwave(pos.clone().setY(pos.y - 0.4), { color: 0xffc070, radius: 3.5 * scale, life: 0.4 });
    this.light(pos, 0xffa040, 60 * scale, 12 * scale, 0.35);
  }

  /** A shot leaving the barrel. */
  muzzle(pos: THREE.Vector3, dir: THREE.Vector3, color: THREE.ColorRepresentation = 0xc8ff80) {
    this.burst(pos, { count: 6, color, speed: 6, size: 0.07, life: 0.12, gravity: 0, hot: 2.4, dir, spread: 0.5 });
    this.light(pos, color, 12, 5, 0.08);
  }

  /** Something hit a surface or a body. */
  impact(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0xffe680) {
    this.burst(pos, { count: 10, color, speed: 5, size: 0.08, life: 0.3, gravity: -9, hot: 2 });
    this.burst(pos, { count: 1, color: 0xffffff, speed: 0, size: 0.35, life: 0.08, gravity: 0, hot: 2 });
    this.light(pos, color, 14, 4, 0.1);
  }

  /** One trail sprite; call each frame from a moving thing (shots, jet skates). */
  trail(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0x9cff5a, size = 0.12, life = 0.22) {
    tmpColor.set(color);
    const i = this.glow.spawn(pos, tmpColor, 1.8);
    if (i < 0) return;
    this.glow.vel.fill(0, i * 3, i * 3 + 3);
    this.glow.life[i] = this.glow.maxLife[i] = life;
    this.glow.startSize[i] = size * 2.4;
    this.glow.gravity[i] = 0;
  }

  /** Jet exhaust: hot core sparks plus a little dust if near the ground. */
  jet(pos: THREE.Vector3, back: THREE.Vector3, grounded: boolean) {
    this.burst(pos, { count: 2, color: 0x7fd8ff, speed: 3, size: 0.06, life: 0.18, gravity: 0, hot: 2.4, dir: back, spread: 0.35 });
    if (grounded && Math.random() < 0.5) this.puff(pos, { count: 1, color: 0xd8cfb0, speed: 0.8, size: 0.18, life: 0.5, rise: 0.4, jitter: 0.2 });
  }

  dust(pos: THREE.Vector3, count = 6) {
    this.puff(pos, { count, color: 0xd8cfb0, speed: 1.2, size: 0.16, life: 0.55, rise: 0.6, jitter: 0.4 });
  }

  /** One rising, swelling smoke puff. Call every frame for a plume. */
  smoke(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0x555055) {
    this.puff(pos, { color });
  }

  update(dt: number) {
    this.glow.update(dt);
    this.soft.update(dt);
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life = Math.max(0, f.life - dt);
      const t = f.life / f.maxLife;
      f.light.intensity = f.peak * t * t;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        this.ringPool.push(r.mesh);
        this.rings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.2 + r.radius * (1 - (1 - t) * (1 - t)));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
    }
  }

  clear() {
    this.glow.clear();
    this.soft.clear();
  }
}
