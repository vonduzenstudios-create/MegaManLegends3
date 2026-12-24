import * as THREE from 'three';
import { audioGraph } from '../../engine/audio';

/**
 * Street sounds, synthesised like the rest of the game's audio: car horns
 * and engines, cats and possums. They play on the sfx bus, quieter, duller
 * and panned with distance from the camera.
 */

const ear = new THREE.Vector3();
const right = new THREE.Vector3();
let lastCamera: THREE.Camera | null = null;

export function setEar(camera: THREE.Camera) {
  lastCamera = camera;
  ear.setFromMatrixPosition(camera.matrixWorld);
  right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
}

/** A one-off voice placed at `at`, or null if too far or audio isn't running. */
function voice(at: THREE.Vector3, range = 16, maxDist = 45) {
  const g = audioGraph();
  if (!g || !lastCamera) return null;
  const d = at.distanceTo(ear);
  if (d > maxDist) return null;
  const { ctx } = g;
  const level = 1 / (1 + Math.pow(Math.max(0, d - 2) / range, 2));
  const gain = ctx.createGain();
  gain.gain.value = level;
  const pan = ctx.createStereoPanner();
  const side = right.dot(at.clone().sub(ear).normalize());
  pan.pan.value = THREE.MathUtils.clamp(side * 0.8, -1, 1);
  const air = ctx.createBiquadFilter();
  air.type = 'lowpass';
  air.frequency.value = 18000 / (1 + d / 12);
  gain.connect(air).connect(pan).connect(g.sfx);
  const send = ctx.createGain();
  send.gain.value = 0.25;
  gain.connect(send).connect(g.reverb);
  return { ctx, out: gain, t: ctx.currentTime + 0.01, noise: g.noiseBuffer };
}

type V = NonNullable<ReturnType<typeof voice>>;

function osc(v: V, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, attack = 0.01) {
  const o = v.ctx.createOscillator();
  o.type = type;
  const t = v.t + delay;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = v.ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.setValueAtTime(vol, t + Math.max(attack, dur - 0.05));
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(v.out);
  o.start(t);
  o.stop(t + dur + 0.05);
  return o;
}

function hiss(v: V, dur: number, vol: number, freq: number, q = 1, delay = 0) {
  const s = v.ctx.createBufferSource();
  s.buffer = v.noise;
  s.loop = true;
  const f = v.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = v.ctx.createGain();
  const t = v.t + delay;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.03);
  g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f).connect(g).connect(v.out);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
}

/** A formant: a bandpass that makes an oscillator sound like a mouth shape. */
function vowel(v: V, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, formants: [number, number][], delay = 0) {
  const o = v.ctx.createOscillator();
  o.type = type;
  const t = v.t + delay;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.linearRampToValueAtTime(f1, t + dur);
  const g = v.ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.04);
  g.gain.linearRampToValueAtTime(vol * 0.8, t + dur * 0.7);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g);
  for (const [from, to] of formants) {
    const f = v.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 6;
    f.frequency.setValueAtTime(from, t);
    f.frequency.linearRampToValueAtTime(to, t + dur);
    g.connect(f).connect(v.out);
  }
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const streetSfx = {
  /** Two-note horn; posh cars get a brighter chord, old ones a sour bleat. */
  honk(at: THREE.Vector3, kind: 'old' | 'plain' | 'posh' = 'plain', long = false) {
    const v = voice(at, 22, 70);
    if (!v) return;
    const dur = long ? 0.7 : 0.22;
    const [a, b] = kind === 'posh' ? [523, 659] : kind === 'old' ? [330, 349] : [415, 494];
    for (const f of [a, b]) {
      osc(v, 'square', f, f * 0.99, dur, 0.035);
      osc(v, 'sawtooth', f * 1.003, f, dur, 0.02);
    }
    if (!long) for (const f of [a, b]) osc(v, 'square', f, f * 0.99, 0.2, 0.03, 0.3);
  },
  /** A cat's meow: a falling, then rising, pitch through "ee-ah-oo" mouth shapes. */
  meow(at: THREE.Vector3, size = 1) {
    const v = voice(at, 10, 30);
    if (!v) return;
    const p = (620 + Math.random() * 180) / size;
    vowel(v, 'sawtooth', p, p * 1.2, 0.18, 0.12, [[2400, 1400], [800, 1100]]);
    vowel(v, 'sawtooth', p * 1.2, p * 0.8, 0.32, 0.12, [[1400, 700], [1100, 500]], 0.16);
  },
  /** A short purr while being petted. */
  purr(at: THREE.Vector3, seconds = 1.6) {
    const v = voice(at, 6, 20);
    if (!v) return;
    const n = Math.round(seconds / 0.24);
    for (let i = 0; i < n; i++) {
      hiss(v, 0.13, 0.22, 140, 2.5, i * 0.24);
      osc(v, 'triangle', 26, 24, 0.13, 0.12, i * 0.24, 0.03);
    }
  },
  /** A possum's warning: a raspy hiss and a few clicks. */
  possumHiss(at: THREE.Vector3) {
    const v = voice(at, 8, 25);
    if (!v) return;
    hiss(v, 0.5, 0.25, 3200, 0.8);
    for (let i = 0; i < 3; i++) hiss(v, 0.025, 0.35, 1800, 4, 0.55 + i * 0.07);
  },
  /** A cat scrambling away. */
  scamper(at: THREE.Vector3) {
    const v = voice(at, 8, 25);
    if (!v) return;
    for (let i = 0; i < 6; i++) hiss(v, 0.03, 0.18, 2400 + Math.random() * 800, 2, i * 0.055);
  },
};

/**
 * One engine voice that follows the nearest moving car: a rumble at a pitch
 * that rises with its speed. Cheaper and calmer than one voice per car.
 */
export class EngineVoice {
  private nodes: { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode } | null = null;

  update(pos: THREE.Vector3 | null, speed: number, rough: number) {
    const g = audioGraph();
    if (!g) return;
    const { ctx } = g;
    if (!this.nodes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const sub = ctx.createOscillator();
      sub.type = 'square';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 300;
      filter.Q.value = 3;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain).connect(pan).connect(g.sfx);
      osc.start();
      sub.start();
      this.nodes = { osc, sub, gain, pan, filter };
    }
    const n = this.nodes;
    const t = ctx.currentTime;
    if (!pos) {
      n.gain.gain.setTargetAtTime(0, t, 0.2);
      return;
    }
    const d = pos.distanceTo(ear);
    const level = Math.max(0, 1 - d / 30) ** 2 * 0.14;
    const base = 38 + speed * 4.5 + rough * 6 * Math.sin(t * 13);
    n.osc.frequency.setTargetAtTime(base, t, 0.1);
    n.sub.frequency.setTargetAtTime(base * 0.5 + rough * 3, t, 0.1);
    n.filter.frequency.setTargetAtTime(220 + speed * 60, t, 0.1);
    n.gain.gain.setTargetAtTime(level, t, 0.15);
    n.pan.pan.setTargetAtTime(THREE.MathUtils.clamp(right.dot(pos.clone().sub(ear).normalize()) * 0.7, -1, 1), t, 0.1);
  }

  stop() {
    if (!this.nodes) return;
    const ctx = audioGraph()?.ctx;
    if (ctx) this.nodes.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }
}
