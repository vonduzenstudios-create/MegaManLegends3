import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';

/**
 * The game's renderer: one HDR frame, then bloom, a colour grade and tone
 * mapping, with quality presets and dynamic resolution to hold the frame rate.
 *
 * How other code uses it (see also full-game-plan.md in project memory):
 * - `render.setLook('ruin')` when you enter a place. Looks are named below;
 *   add one to LOOKS for a new place.
 * - `render.kick({ flash, aberration, shake })` for a hit, a blast or a big
 *   landing: a short screen flash, colour fringing and camera shake.
 * - `render.speed = 0..1` each frame for speed lines at the screen edges
 *   (jet skates, falls).
 * - Anything brighter than 1.0 blooms. `surface('glow')` already is; for your
 *   own material, set colour values above 1 (e.g. `color.setScalar(2)`) or use
 *   `glowMaterial(color, strength)` from this file.
 */

export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

interface Quality {
  pixelRatio: number;
  shadowMap: number;
  softShadows: boolean;
  bloom: boolean;
  msaa: number;
  fxaa: boolean;
}

const QUALITIES: Record<QualityName, Quality> = {
  low: { pixelRatio: 0.85, shadowMap: 1024, softShadows: false, bloom: false, msaa: 0, fxaa: true },
  medium: { pixelRatio: 1, shadowMap: 2048, softShadows: false, bloom: true, msaa: 0, fxaa: true },
  high: { pixelRatio: 1.5, shadowMap: 2048, softShadows: true, bloom: true, msaa: 4, fxaa: false },
  ultra: { pixelRatio: 2, shadowMap: 4096, softShadows: true, bloom: true, msaa: 4, fxaa: false },
};
export const QUALITY_NAMES = Object.keys(QUALITIES) as QualityName[];

/** A place's grade. Colours are multipliers on the linear image. */
export interface Look {
  exposure: number;
  bloom: number;
  bloomRadius: number;
  saturation: number;
  contrast: number;
  /** Added to the shadows (cool or warm lift). */
  lift: THREE.ColorRepresentation;
  /** Multiplies the highlights. */
  gain: THREE.ColorRepresentation;
  vignette: number;
}

export const LOOKS = {
  // Bright midday valley: warm sun, cool shadows, rich colour.
  field: { exposure: 1.0, bloom: 0.45, bloomRadius: 0.55, saturation: 1.12, contrast: 1.06, lift: 0x0a1020, gain: 0xfff4e4, vignette: 0.28 },
  town: { exposure: 1.0, bloom: 0.5, bloomRadius: 0.6, saturation: 1.1, contrast: 1.05, lift: 0x120c18, gain: 0xfff0dc, vignette: 0.3 },
  // Underground: teal shadows, the glowing glass and brass do the talking.
  ruin: { exposure: 1.08, bloom: 0.85, bloomRadius: 0.7, saturation: 1.05, contrast: 1.12, lift: 0x04121a, gain: 0xe8fbff, vignette: 0.48 },
  sewer: { exposure: 1.05, bloom: 0.7, bloomRadius: 0.65, saturation: 0.92, contrast: 1.1, lift: 0x0a140a, gain: 0xeef8dc, vignette: 0.5 },
  shop: { exposure: 1.02, bloom: 0.6, bloomRadius: 0.6, saturation: 1.08, contrast: 1.06, lift: 0x140c06, gain: 0xffe8c8, vignette: 0.4 },
  boss: { exposure: 1.1, bloom: 1.0, bloomRadius: 0.75, saturation: 1.1, contrast: 1.16, lift: 0x14060a, gain: 0xfff0f0, vignette: 0.55 },
} satisfies Record<string, Look>;
export type LookName = keyof typeof LOOKS;

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uLift: { value: new THREE.Color() },
    uGain: { value: new THREE.Color(1, 1, 1) },
    uVignette: { value: 0.3 },
    uAberration: { value: 0 },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uSpeed: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation, uContrast, uVignette, uAberration, uSpeed, uTime, uAspect;
    uniform vec3 uLift, uGain;
    uniform vec4 uFlash;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec2 c = vUv - 0.5;
      float r = length(c * vec2(uAspect, 1.0));
      vec3 col;
      // Lens fringing, mostly at the edges; pulses on hits.
      float ab = uAberration * r * 0.02;
      if (ab > 0.00001) {
        col.r = texture2D(tDiffuse, vUv - c * ab).r;
        col.g = texture2D(tDiffuse, vUv).g;
        col.b = texture2D(tDiffuse, vUv + c * ab).b;
      } else col = texture2D(tDiffuse, vUv).rgb;

      // Speed: a short radial smear at the edges plus faint streaks.
      if (uSpeed > 0.001) {
        float edge = smoothstep(0.25, 0.75, r) * uSpeed;
        vec3 acc = col;
        for (int i = 1; i <= 5; i++) acc += texture2D(tDiffuse, vUv - c * edge * 0.035 * float(i)).rgb;
        col = acc / 6.0;
        float ang = atan(c.y, c.x);
        float streak = step(0.93, hash(vec2(floor(ang * 60.0), floor(uTime * 24.0))));
        col += streak * edge * 0.35 * smoothstep(0.35, 0.8, r);
      }

      // Grade in linear light: lift the shadows, tint the highlights.
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);
      col = col * uGain + uLift * (1.0 - smoothstep(0.0, 0.5, luma));

      col *= 1.0 - uVignette * smoothstep(0.35, 0.95, r);
      col = mix(col, uFlash.rgb, uFlash.a);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/** An unlit material that glows: values above 1 feed the bloom. */
export function glowMaterial(color: THREE.ColorRepresentation, strength = 2, opts: THREE.MeshBasicMaterialParameters = {}) {
  const mat = new THREE.MeshBasicMaterial({ ...opts, color });
  mat.color.multiplyScalar(strength);
  return mat;
}

let active: RenderPipeline | null = null;
/**
 * Screen feedback from anywhere, without passing the renderer around:
 * `screen.kick({ flash: 0.3, color: 0xff4040, aberration: 1, shake: 0.4 })`,
 * `screen.speed(0.8)`, `screen.look('sewer')`.
 */
export const screen = {
  kick: (k: Parameters<RenderPipeline['kick']>[0]) => active?.kick(k),
  speed: (v: number) => {
    if (active) active.speed = Math.max(active.speed, v);
  },
  look: (name: LookName | Look) => active?.setLook(name),
};

export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private gradePass: ShaderPass;
  private fxaaPass: FXAAPass;
  private quality!: Quality;
  qualityName: QualityName;
  /** 0..1 speed-line strength; set it each frame. */
  speed = 0;
  /** Camera shake to apply, read and cleared by the game (0..1). */
  shake = 0;

  private look: Look = { ...LOOKS.field };
  private target: Look = { ...LOOKS.field };
  private flash = 0;
  private flashColor = new THREE.Color(1, 1, 1);
  private aberration = 0;
  private time = 0;
  private sun: THREE.DirectionalLight | null = null;

  /** Dynamic resolution: fraction of the preset's pixel ratio. */
  resolutionScale = 1;
  private frameTimes: number[] = [];
  private lastAdjust = 0;
  private goodFor = 0;
  private width = 1;
  private height = 1;
  private stats: HTMLElement | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {
    active = this;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.info.autoReset = false;

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.6, 1.0);
    this.composer.addPass(this.bloomPass);
    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(new OutputPass());
    this.fxaaPass = new FXAAPass();
    this.composer.addPass(this.fxaaPass);

    const params = new URLSearchParams(location.search);
    const asked = (params.get('quality') ?? localStorage.getItem('quality')) as QualityName | null;
    this.qualityName = asked && asked in QUALITIES ? asked : 'high';
    this.setQuality(this.qualityName);
    if (params.has('fps') || localStorage.getItem('showFps') === '1') this.toggleStats();

    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.toggleStats();
      } else if (e.code === 'F2') {
        e.preventDefault();
        const i = QUALITY_NAMES.indexOf(this.qualityName);
        this.setQuality(QUALITY_NAMES[(i + 1) % QUALITY_NAMES.length]);
      }
    });
  }

  /** The sun whose shadow follows the player; snapped to texels so it doesn't shimmer. */
  setSun(sun: THREE.DirectionalLight) {
    this.sun = sun;
    this.applyShadowQuality();
  }

  setQuality(name: QualityName) {
    this.qualityName = name;
    this.quality = QUALITIES[name];
    localStorage.setItem('quality', name);
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.needsUpdate = true;
    this.bloomPass.enabled = this.quality.bloom;
    this.fxaaPass.enabled = this.quality.fxaa;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples !== this.quality.msaa) {
        rt.dispose();
        rt.samples = this.quality.msaa;
      }
    }
    this.resolutionScale = 1;
    this.applyShadowQuality();
    this.setSize(this.width, this.height);
    // Shadow type changes need every material rebuilt.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) for (const mat of Array.isArray(m) ? m : [m]) mat.needsUpdate = true;
    });
  }

  private applyShadowQuality() {
    if (!this.sun) return;
    const size = this.quality.shadowMap;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.shadow.radius = this.quality.softShadows ? 3 : 1;
  }

  setSize(w: number, h: number) {
    this.width = w;
    this.height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio) * this.resolutionScale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w * dpr, h * dpr);
    this.gradePass.uniforms.uAspect.value = w / Math.max(1, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Fade to a place's grade over about a second. */
  setLook(name: LookName | Look) {
    this.target = typeof name === 'string' ? { ...LOOKS[name] } : { ...name };
  }

  /** A hit, a blast or a big landing. */
  kick({ flash = 0, color = 0xffffff, aberration = 0, shake = 0 }: { flash?: number; color?: THREE.ColorRepresentation; aberration?: number; shake?: number }) {
    if (flash > this.flash) {
      this.flash = flash;
      this.flashColor.set(color);
    }
    this.aberration = Math.max(this.aberration, aberration);
    this.shake = Math.max(this.shake, shake);
  }

  render(dt: number) {
    dt = Math.max(0, dt);
    this.time += dt;
    this.trackFrameTime(dt);
    this.blendLook(dt);
    this.snapSun();

    const u = this.gradePass.uniforms;
    const L = this.look;
    this.renderer.toneMappingExposure = L.exposure;
    this.bloomPass.strength = L.bloom;
    this.bloomPass.radius = L.bloomRadius;
    u.uSaturation.value = L.saturation;
    u.uContrast.value = L.contrast;
    (u.uLift.value as THREE.Color).set(L.lift);
    (u.uGain.value as THREE.Color).set(L.gain);
    u.uVignette.value = L.vignette;
    u.uAberration.value = 0.2 + this.aberration * 6;
    u.uSpeed.value = THREE.MathUtils.clamp(this.speed, 0, 1);
    u.uTime.value = this.time;
    (u.uFlash.value as THREE.Vector4).set(this.flashColor.r, this.flashColor.g, this.flashColor.b, Math.min(0.6, this.flash));
    this.flash = Math.max(0, this.flash - dt * 4);
    this.aberration = Math.max(0, this.aberration - dt * 3);

    this.renderer.info.reset();
    this.composer.render(dt);
    this.speed = 0;
    if (this.stats) this.drawStats();
  }

  private blendLook(dt: number) {
    const k = 1 - Math.exp(-dt * 3);
    const a = this.look as unknown as Record<string, number | THREE.ColorRepresentation>;
    const b = this.target as unknown as Record<string, number | THREE.ColorRepresentation>;
    for (const key of Object.keys(b)) {
      const tv = b[key];
      if (typeof tv === 'number' && key !== 'lift' && key !== 'gain') a[key] = THREE.MathUtils.lerp(a[key] as number, tv, k);
      else a[key] = new THREE.Color(a[key] as THREE.ColorRepresentation).lerp(new THREE.Color(tv), k).getHex();
    }
  }

  /** Move the shadow camera in whole texels so edges stay still while you walk. */
  private snapSun() {
    const sun = this.sun;
    if (!sun) return;
    const cam = sun.shadow.camera as THREE.OrthographicCamera;
    const texel = (cam.right - cam.left) / sun.shadow.mapSize.x;
    const dir = sun.position.clone().sub(sun.target.position);
    const rot = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    const inv = rot.clone().invert();
    const t = sun.target.position.clone().applyMatrix4(inv);
    const snapped = new THREE.Vector3(Math.round(t.x / texel) * texel, Math.round(t.y / texel) * texel, t.z).applyMatrix4(rot);
    const delta = snapped.sub(sun.target.position);
    sun.target.position.add(delta);
    sun.position.add(delta);
  }

  private trackFrameTime(dt: number) {
    if (dt <= 0) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 60) this.frameTimes.shift();
    this.lastAdjust += dt;
    if (this.lastAdjust < 0.5 || this.frameTimes.length < 30) return;
    this.lastAdjust = 0;
    const avg = this.frameTimes.reduce((s, v) => s + v, 0) / this.frameTimes.length;
    // Missing 60 fps: shrink the image a step. Comfortably there: grow it back.
    if (avg > 1 / 52 && this.resolutionScale > 0.6) {
      this.resolutionScale = Math.max(0.6, this.resolutionScale - 0.1);
      this.goodFor = 0;
      this.setSize(this.width, this.height);
    } else if (avg < 1 / 58) {
      this.goodFor += 0.5;
      if (this.goodFor >= 3 && this.resolutionScale < 1) {
        this.resolutionScale = Math.min(1, this.resolutionScale + 0.05);
        this.goodFor = 0;
        this.setSize(this.width, this.height);
      }
    } else this.goodFor = 0;
  }

  /** Average frames per second over the last second or so. */
  get fps() {
    if (!this.frameTimes.length) return 0;
    return this.frameTimes.length / this.frameTimes.reduce((s, v) => s + v, 0);
  }

  toggleStats() {
    if (this.stats) {
      this.stats.remove();
      this.stats = null;
      localStorage.setItem('showFps', '0');
      return;
    }
    const el = document.createElement('div');
    el.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:50;font:12px/1.35 ui-monospace,monospace;color:#dff;background:#0009;padding:6px 8px;border-radius:4px;pointer-events:none;white-space:pre';
    document.body.appendChild(el);
    this.stats = el;
    localStorage.setItem('showFps', '1');
  }

  private statTimer = 0;
  private drawStats() {
    this.statTimer += 1;
    if (this.statTimer % 15 !== 0 || !this.stats) return;
    const info = this.renderer.info.render;
    const ms = 1000 / Math.max(1, this.fps);
    const px = this.renderer.getPixelRatio();
    this.stats.textContent =
      `${this.fps.toFixed(0)} fps  ${ms.toFixed(1)} ms\n` +
      `quality ${this.qualityName} (F2)  res ${(this.resolutionScale * 100).toFixed(0)}%  px ${px.toFixed(2)}\n` +
      `draws ${info.calls}  tris ${(info.triangles / 1e6).toFixed(2)}M`;
  }
}
