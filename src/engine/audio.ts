// Code-generated sound on the Web Audio API.
//
// The graph: every sound goes to the sfx, music or ambience bus, those mix into
// the master bus, and a compressor and limiter keep the mix loud without
// clipping. A reverb send gives each place its own room (setSpace).
//
// How other code uses it (see also full-game-plan.md in project memory):
// - `sfx.explode(pos)`: every sound takes an optional world position; with
//   one, it is panned and quieter and duller with distance from the listener.
// - `setListener(camera)` once a frame (main.ts does this).
// - `setSpace('ruin')` when you enter a place: 'field', 'town', 'ruin',
//   'sewer', 'shop', 'hall'.
// - Loops return a handle: `const s = sfx.skateLoop(); s.set(speed, boost); s.stop()`.
// - `setVolume('music', 0.5)` and `getVolume`; saved between visits.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

type Bus = 'master' | 'sfx' | 'music' | 'ambience';

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let pinkBuffer: AudioBuffer | null = null;
const buses = {} as Record<Bus, GainNode>;
let reverbIn: GainNode | null = null;
let reverbs: { conv: ConvolverNode; gain: GainNode }[] = [];
let activeReverb = 0;
let crunch: WaveShaperNode | null = null;
let currentSpace: Space = 'field';

/** Bus trims under the user's volume, chosen so the mix sits well. */
const TRIM: Record<Bus, number> = { master: 0.9, sfx: 0.42, music: 1, ambience: 0.35 };
const volumes: Record<Bus, number> = { master: 1, sfx: 1, music: 1, ambience: 1 };
try {
  const saved = JSON.parse(localStorage.getItem('volumes') ?? '{}') as Partial<Record<Bus, number>>;
  Object.assign(volumes, saved);
} catch {
  /* first visit */
}

export function setVolume(bus: Bus, value: number) {
  volumes[bus] = Math.max(0, Math.min(1, value));
  localStorage.setItem('volumes', JSON.stringify(volumes));
  if (ctx && buses[bus]) buses[bus].gain.setTargetAtTime(volumes[bus] * TRIM[bus], ctx.currentTime, 0.05);
}
export const getVolume = (bus: Bus) => volumes[bus];

export function unlockAudio() {
  if (!ctx) build();
  if (ctx && ctx.state === 'suspended') void ctx.resume();
}

function build() {
  ctx = new AudioContext({ latencyHint: 'interactive' });
  const sr = ctx.sampleRate;

  noiseBuffer = ctx.createBuffer(1, sr * 2, sr);
  const white = noiseBuffer.getChannelData(0);
  for (let i = 0; i < white.length; i++) white[i] = Math.random() * 2 - 1;
  // Pink-ish noise for rumbles, wind and air: less hiss, more body.
  pinkBuffer = ctx.createBuffer(1, sr * 2, sr);
  const pink = pinkBuffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < pink.length; i++) {
    const w = white[i];
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    pink[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
  }

  // Glue compressor, then a brick-wall-ish limiter.
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -18;
  glue.knee.value = 8;
  glue.ratio.value = 3;
  glue.attack.value = 0.006;
  glue.release.value = 0.2;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.08;
  glue.connect(limiter).connect(ctx.destination);

  for (const bus of ['master', 'sfx', 'music', 'ambience'] as Bus[]) {
    buses[bus] = ctx.createGain();
    buses[bus].gain.value = volumes[bus] * TRIM[bus];
  }
  buses.master.connect(glue);
  buses.sfx.connect(buses.master);
  buses.music.connect(buses.master);
  buses.ambience.connect(buses.master);

  reverbIn = ctx.createGain();
  reverbs = [0, 1].map(() => {
    const conv = ctx!.createConvolver();
    const gain = ctx!.createGain();
    gain.gain.value = 0;
    reverbIn!.connect(conv).connect(gain).connect(buses.master);
    return { conv, gain };
  });
  // The music gets a touch of the room too.
  const musicSend = ctx.createGain();
  musicSend.gain.value = 0.12;
  buses.music.connect(musicSend).connect(reverbIn);

  crunch = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 2.6) / Math.tanh(2.6);
  }
  crunch.curve = curve;
  crunch.oversample = '2x';
  crunch.connect(buses.sfx);

  applySpace(currentSpace, true);
}

/** Shared audio graph for other synth modules (music, ambience). */
export function audioGraph() {
  return ctx && noiseBuffer && pinkBuffer
    ? { ctx, master: buses.master, music: buses.music, ambience: buses.ambience, sfx: buses.sfx, reverb: reverbIn!, noiseBuffer, pinkBuffer }
    : null;
}

// --- Rooms --------------------------------------------------------------

export type Space = 'field' | 'town' | 'ruin' | 'sewer' | 'shop' | 'hall';
const SPACES: Record<Space, { length: number; decay: number; tone: number; wet: number; early: number }> = {
  field: { length: 0.6, decay: 4, tone: 0.5, wet: 0.08, early: 0.0 },
  town: { length: 1.1, decay: 3.5, tone: 0.55, wet: 0.14, early: 0.3 },
  ruin: { length: 3.2, decay: 2.2, tone: 0.35, wet: 0.36, early: 0.6 },
  hall: { length: 4.2, decay: 1.8, tone: 0.4, wet: 0.42, early: 0.5 },
  sewer: { length: 2.4, decay: 2.0, tone: 0.65, wet: 0.4, early: 0.9 },
  shop: { length: 0.5, decay: 4.5, tone: 0.6, wet: 0.12, early: 0.7 },
};

/** A generated impulse: early reflections then a filtered, decaying tail. */
function impulse(space: Space) {
  const s = SPACES[space];
  const sr = ctx!.sampleRate;
  const n = Math.floor(sr * s.length);
  const buf = ctx!.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      lp += (Math.random() * 2 - 1 - lp) * (s.tone * (1 - t * 0.7));
      d[i] = lp * Math.pow(1 - t, s.decay);
    }
    // Early reflections from nearby walls.
    for (let k = 0; k < 8; k++) {
      const at = Math.floor(sr * (0.007 + Math.random() * 0.05));
      if (at < n) d[at] += (Math.random() < 0.5 ? -1 : 1) * s.early * (0.6 - k * 0.06);
    }
  }
  return buf;
}

function applySpace(space: Space, instant = false) {
  if (!ctx) return;
  const next = 1 - activeReverb;
  reverbs[next].conv.buffer = impulse(space);
  const t = ctx.currentTime;
  const fade = instant ? 0.01 : 0.8;
  reverbs[activeReverb].gain.gain.setTargetAtTime(0, t, fade / 3);
  reverbs[next].gain.gain.setTargetAtTime(SPACES[space].wet * 3, t, fade / 3);
  activeReverb = next;
}

/** Change the room sound: call when the player enters a place. Safe every frame. */
export function setSpace(space: Space) {
  if (space === currentSpace) return;
  currentSpace = space;
  applySpace(space);
}

// --- Listener and positional voices --------------------------------------

const listener = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
/** Call once a frame with the camera, so positioned sounds pan and fade right. */
export function setListener(camera: { position: Vec3; matrixWorld: { elements: ArrayLike<number> } }) {
  listener.x = camera.position.x;
  listener.y = camera.position.y;
  listener.z = camera.position.z;
  const e = camera.matrixWorld.elements;
  const len = Math.hypot(e[0], e[2]) || 1;
  listener.rx = e[0] / len;
  listener.rz = e[2] / len;
}

/** Sounds started in the last few ms, by name, so bursts don't stack up. */
const recent = new Map<string, number>();

interface Voice {
  out: AudioNode;
  t: number;
  /** Pitch multiplier for natural variation. */
  p: number;
}

function voice(name: string, at: Vec3 | undefined, opts: { gap?: number; vary?: number; reverb?: number; crunchy?: boolean; range?: number } = {}): Voice | null {
  if (!ctx) return null;
  const { gap = 0.03, vary = 0.05, reverb = 1, crunchy = false, range = 14 } = opts;
  const now = ctx.currentTime;
  if ((recent.get(name) ?? -1) > now - gap) return null;
  recent.set(name, now);

  const gain = ctx.createGain();
  let out: AudioNode = gain;
  let send = 1;
  if (at) {
    const dx = at.x - listener.x;
    const dy = at.y - listener.y;
    const dz = at.z - listener.z;
    const dist = Math.hypot(dx, dy, dz);
    const level = 1 / (1 + Math.pow(Math.max(0, dist - 2) / range, 2));
    if (level < 0.02) return null;
    gain.gain.value = level;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.85, Math.min(0.85, ((dx * listener.rx + dz * listener.rz) / Math.max(dist, 1)) * 0.9));
    // Far sounds lose their top end, and sit further back in the room.
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = 18000 / (1 + dist / 25);
    gain.connect(air).connect(pan);
    out = pan;
    send = 1 + Math.min(1.5, dist / 20);
  }
  out.connect(crunchy && crunch ? crunch : buses.sfx);
  if (reverbIn) {
    const r = ctx.createGain();
    r.gain.value = 0.35 * reverb * send;
    out.connect(r).connect(reverbIn);
  }
  return { out: gain, t: now + 0.005, p: 1 + (Math.random() * 2 - 1) * vary };
}

interface ToneOpts {
  type?: OscillatorType;
  from: number;
  to?: number;
  dur: number;
  vol?: number;
  delay?: number;
  attack?: number;
  /** Curve of the pitch glide: exponential (default) or linear. */
  glide?: 'exp' | 'lin';
  /** Vibrato depth in cents and rate in Hz. */
  vib?: [number, number];
  detune?: number;
  /** Lowpass the tone at this frequency. */
  lp?: number;
  /** Frequency-modulate with a sine at ratio × carrier and this index. */
  fm?: [number, number];
}

function tone(v: Voice, o: ToneOpts) {
  const c = ctx!;
  const { type = 'sine', from, to = from, dur, vol = 0.5, delay = 0, attack = 0.002, glide = 'exp', vib, detune = 0, lp, fm } = o;
  const t = v.t + delay;
  const osc = c.createOscillator();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(from * v.p, t);
  if (to !== from) {
    if (glide === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(to * v.p, 1), t + dur);
    else osc.frequency.linearRampToValueAtTime(Math.max(to * v.p, 1), t + dur);
  }
  const stops: AudioScheduledSourceNode[] = [osc];
  if (vib) {
    const lfo = c.createOscillator();
    lfo.frequency.value = vib[1];
    const depth = c.createGain();
    depth.gain.value = vib[0];
    lfo.connect(depth).connect(osc.detune);
    stops.push(lfo);
  }
  if (fm) {
    const mod = c.createOscillator();
    mod.frequency.setValueAtTime(from * v.p * fm[0], t);
    if (to !== from) mod.frequency.exponentialRampToValueAtTime(Math.max(to * v.p * fm[0], 1), t + dur);
    const idx = c.createGain();
    idx.gain.setValueAtTime(from * fm[1], t);
    idx.gain.exponentialRampToValueAtTime(Math.max(1, to * fm[1] * 0.2), t + dur);
    mod.connect(idx).connect(osc.frequency);
    stops.push(mod);
  }
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  let node: AudioNode = osc;
  if (lp) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(v.out);
  for (const s of stops) {
    s.start(t);
    s.stop(t + dur + 0.05);
  }
}

interface NoiseOpts {
  dur: number;
  vol?: number;
  delay?: number;
  attack?: number;
  filter?: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
  pink?: boolean;
}

function noise(v: Voice, o: NoiseOpts) {
  const c = ctx!;
  const { dur, vol = 0.4, delay = 0, attack = 0.002, filter = 'lowpass', from, to = from, q = 0.8, pink = false } = o;
  const t = v.t + delay;
  const src = c.createBufferSource();
  src.buffer = pink ? pinkBuffer : noiseBuffer;
  src.playbackRate.value = v.p;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  if (to !== from) f.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f).connect(g).connect(v.out);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.05);
}

/** A low thump: the body of every impact. */
function thump(v: Voice, from: number, to: number, dur: number, vol: number, delay = 0) {
  tone(v, { type: 'sine', from, to, dur, vol, delay, attack: 0.001 });
  tone(v, { type: 'triangle', from: from * 2, to: to * 1.5, dur: dur * 0.4, vol: vol * 0.35, delay });
}

/** A short metallic ring: inharmonic partials, like struck sheet metal. */
function ring(v: Voice, base: number, dur: number, vol: number, delay = 0) {
  const partials = [1, 2.76, 5.4, 8.93];
  partials.forEach((r, i) => tone(v, { type: 'sine', from: base * r, dur: dur / (1 + i * 0.6), vol: vol / (1 + i), delay }));
}

const notes = (v: Voice, seq: number[], step: number, opts: Omit<ToneOpts, 'from' | 'dur' | 'delay'> & { last?: number } = {}) =>
  seq.forEach((f, i) => {
    const last = i === seq.length - 1;
    tone(v, { type: 'square', vol: 0.1, lp: 3500, ...opts, from: f, dur: last ? (opts.last ?? 0.5) : step * 1.4, delay: i * step });
    tone(v, { type: 'triangle', vol: 0.06, from: f * 2, dur: last ? (opts.last ?? 0.5) : step, delay: i * step });
  });

// --- Looping sounds ------------------------------------------------------

export interface LoopHandle {
  /** 0..1 intensity (speed, charge level); boost adds a jet roar. */
  set(level: number, boost?: number): void;
  stop(): void;
}

const silentLoop: LoopHandle = { set() {}, stop() {} };

function makeLoop(build: (c: AudioContext, out: GainNode) => (level: number, boost: number, t: number) => void, stopNodes: AudioScheduledSourceNode[]): LoopHandle {
  if (!ctx) return silentLoop;
  const c = ctx;
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(buses.sfx);
  const send = c.createGain();
  send.gain.value = 0.25;
  out.connect(send).connect(reverbIn!);
  const apply = build(c, out);
  out.gain.setTargetAtTime(1, c.currentTime, 0.05);
  let stopped = false;
  return {
    set(level, boost = 0) {
      if (!stopped) apply(Math.max(0, Math.min(1, level)), Math.max(0, Math.min(1, boost)), c.currentTime);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      out.gain.setTargetAtTime(0, c.currentTime, 0.06);
      for (const n of stopNodes) n.stop(c.currentTime + 0.5);
      setTimeout(() => out.disconnect(), 700);
    },
  };
}

// --- The sounds -----------------------------------------------------------

type At = Vec3 | undefined;

export const sfx = {
  /** Arc gauntlet shot: a zappy pew with a bright click and a short tail. */
  arcShot(at?: At, power = 1) {
    const v = voice('arcShot', at, { gap: 0.025, vary: 0.04 });
    if (!v) return;
    tone(v, { type: 'square', from: 1700, to: 380, dur: 0.11, vol: 0.13, lp: 6000 });
    tone(v, { type: 'sawtooth', from: 880, to: 220, dur: 0.09, vol: 0.07, fm: [1.5, 0.6] });
    tone(v, { type: 'sine', from: 260 * (2 - power * 0.5), to: 90, dur: 0.07, vol: 0.22 * power });
    noise(v, { dur: 0.03, vol: 0.18, filter: 'highpass', from: 5000 });
  },
  /** A charged buster shot: heavy, with a sub drop. */
  chargedShot(at?: At) {
    const v = voice('chargedShot', at, { crunchy: true });
    if (!v) return;
    tone(v, { type: 'sawtooth', from: 900, to: 120, dur: 0.35, vol: 0.18, fm: [0.5, 1.2], lp: 4000 });
    tone(v, { type: 'square', from: 2200, to: 400, dur: 0.18, vol: 0.08 });
    thump(v, 140, 38, 0.35, 0.5);
    noise(v, { dur: 0.3, vol: 0.25, filter: 'bandpass', from: 4000, to: 600, q: 1.2 });
  },
  jump(at?: At) {
    const v = voice('jump', at, { vary: 0.03, reverb: 0.5 });
    if (!v) return;
    noise(v, { dur: 0.12, vol: 0.12, filter: 'bandpass', from: 800, to: 2400, q: 1.5 });
    tone(v, { type: 'square', from: 240, to: 520, dur: 0.1, vol: 0.05, lp: 1800 });
  },
  land(at?: At, hard = 0.5) {
    const v = voice('land', at, { gap: 0.06 });
    if (!v) return;
    thump(v, 110, 45, 0.12, 0.25 + hard * 0.3);
    noise(v, { dur: 0.1 + hard * 0.1, vol: 0.18 + hard * 0.2, from: 1400, to: 200, pink: true });
  },
  /** Footstep on a surface: 'dirt', 'stone', 'metal', 'wood', 'water'. */
  step(at?: At, surface: 'dirt' | 'stone' | 'metal' | 'wood' | 'water' = 'stone') {
    const v = voice('step', at, { gap: 0.08, vary: 0.12, reverb: 0.6 });
    if (!v) return;
    if (surface === 'metal') ring(v, 520, 0.12, 0.05);
    if (surface === 'water') noise(v, { dur: 0.14, vol: 0.12, filter: 'bandpass', from: 1800, to: 600, q: 2 });
    if (surface === 'wood') tone(v, { type: 'triangle', from: 220, to: 160, dur: 0.06, vol: 0.12 });
    noise(v, { dur: 0.05, vol: surface === 'dirt' ? 0.1 : 0.08, filter: surface === 'dirt' ? 'lowpass' : 'bandpass', from: surface === 'dirt' ? 900 : 2600, q: 1 });
  },
  kick(at?: At) {
    const v = voice('kick', at, { crunchy: true });
    if (!v) return;
    noise(v, { dur: 0.09, vol: 0.3, filter: 'bandpass', from: 3000, to: 800, q: 1 });
    thump(v, 180, 50, 0.14, 0.55);
  },
  canHit(at?: At) {
    const v = voice('canHit', at);
    if (!v) return;
    ring(v, 1150, 0.4, 0.14);
    noise(v, { dur: 0.04, vol: 0.2, filter: 'highpass', from: 4000 });
    thump(v, 200, 90, 0.06, 0.15);
  },
  canBounce(strength: number, at?: At) {
    const vol = Math.min(strength / 8, 1);
    if (vol < 0.05) return;
    const v = voice('canBounce', at, { gap: 0.05, vary: 0.15 });
    if (!v) return;
    ring(v, 1300, 0.18, 0.08 * vol);
  },
  /** Your shot hit something. */
  hit(at?: At) {
    const v = voice('hit', at, { crunchy: true, gap: 0.03 });
    if (!v) return;
    noise(v, { dur: 0.1, vol: 0.28, filter: 'bandpass', from: 3500, to: 900, q: 1.4 });
    tone(v, { type: 'square', from: 620, to: 140, dur: 0.1, vol: 0.08, lp: 3000 });
    thump(v, 160, 60, 0.09, 0.3);
  },
  /** A Graven's porcelain shell cracks: glassy chips. */
  crack(at?: At) {
    const v = voice('crack', at, { gap: 0.04 });
    if (!v) return;
    for (let i = 0; i < 4; i++) tone(v, { type: 'sine', from: 2400 + Math.random() * 2600, dur: 0.06 + Math.random() * 0.08, vol: 0.06, delay: i * 0.018 });
    noise(v, { dur: 0.08, vol: 0.2, filter: 'highpass', from: 3000 });
  },
  swing(at?: At) {
    const v = voice('swing', at, { vary: 0.08 });
    if (!v) return;
    noise(v, { dur: 0.18, vol: 0.22, filter: 'bandpass', from: 500, to: 2200, q: 2, attack: 0.05 });
  },
  talk() {
    const v = voice('talk', undefined, { gap: 0.045, vary: 0.12, reverb: 0.2 });
    if (!v) return;
    tone(v, { type: 'square', from: 640, dur: 0.035, vol: 0.05, lp: 2400 });
  },
  lockOn() {
    const v = voice('lockOn', undefined, { reverb: 0.2, vary: 0 });
    if (!v) return;
    tone(v, { type: 'square', from: 1046, dur: 0.05, vol: 0.06, lp: 5000 });
    tone(v, { type: 'square', from: 1568, dur: 0.07, vol: 0.06, lp: 5000, delay: 0.055 });
  },
  explode(at?: At, size = 1) {
    const v = voice('explode', at, { crunchy: true, gap: 0.05, range: 30 });
    if (!v) return;
    noise(v, { dur: 0.08, vol: 0.4, filter: 'highpass', from: 2000 });
    noise(v, { dur: 0.7 * size, vol: 0.5, from: 2400, to: 120, pink: true, attack: 0.004 });
    noise(v, { dur: 1.2 * size, vol: 0.2, from: 500, to: 60, pink: true, delay: 0.05 });
    thump(v, 110, 28, 0.6 * size, 0.7);
    // Debris pattering down.
    for (let i = 0; i < 5; i++) noise(v, { dur: 0.03, vol: 0.06, filter: 'bandpass', from: 2000 + Math.random() * 3000, q: 3, delay: 0.25 + Math.random() * 0.5 });
  },
  enemyShot(at?: At) {
    const v = voice('enemyShot', at, { vary: 0.06 });
    if (!v) return;
    tone(v, { type: 'sawtooth', from: 420, to: 170, dur: 0.18, vol: 0.09, fm: [2, 0.8], lp: 2500 });
    noise(v, { dur: 0.06, vol: 0.08, filter: 'bandpass', from: 1500, q: 2 });
  },
  hurt() {
    const v = voice('hurt', undefined, { crunchy: true, vary: 0.03 });
    if (!v) return;
    tone(v, { type: 'square', from: 880, to: 200, dur: 0.2, vol: 0.12, lp: 3000 });
    thump(v, 130, 50, 0.15, 0.35);
    noise(v, { dur: 0.12, vol: 0.25, filter: 'bandpass', from: 2400, to: 700 });
  },
  chits(at?: At) {
    const v = voice('chits', at, { gap: 0.04, vary: 0.02, reverb: 0.5 });
    if (!v) return;
    tone(v, { type: 'sine', from: 1568, dur: 0.08, vol: 0.09, fm: [3.5, 0.3] });
    tone(v, { type: 'sine', from: 2093, dur: 0.25, vol: 0.09, fm: [3.5, 0.3], delay: 0.05 });
  },
  heal() {
    const v = voice('heal', undefined, { vary: 0 });
    if (!v) return;
    [523, 659, 784, 1047].forEach((f, i) => tone(v, { type: 'sine', from: f, dur: 0.3, vol: 0.07, delay: i * 0.05, fm: [2, 0.4], vib: [8, 6] }));
  },
  stomp(at?: At) {
    const v = voice('stomp', at, { crunchy: true, gap: 0.1, range: 40 });
    if (!v) return;
    thump(v, 80, 22, 0.8, 0.85);
    noise(v, { dur: 0.7, vol: 0.5, from: 900, to: 80, pink: true });
    ring(v, 140, 0.6, 0.08, 0.01);
  },
  roar(at?: At) {
    const v = voice('roar', at, { gap: 0.3, range: 50 });
    if (!v) return;
    tone(v, { type: 'sawtooth', from: 150, to: 58, dur: 1.5, vol: 0.18, attack: 0.15, vib: [40, 7], lp: 1600 });
    tone(v, { type: 'sawtooth', from: 152, to: 60, dur: 1.5, vol: 0.16, attack: 0.15, detune: 25, fm: [0.5, 0.8], lp: 1200 });
    tone(v, { type: 'square', from: 75, to: 30, dur: 1.4, vol: 0.12, attack: 0.2, lp: 400 });
    noise(v, { dur: 1.3, vol: 0.3, filter: 'bandpass', from: 700, to: 300, q: 1.5, attack: 0.15, pink: true });
  },
  charge(at?: At) {
    const v = voice('charge', at, { range: 40 });
    if (!v) return;
    tone(v, { type: 'sawtooth', from: 180, to: 1400, dur: 0.9, vol: 0.09, attack: 0.3, lp: 5000, vib: [30, 14] });
    tone(v, { type: 'sine', from: 90, to: 700, dur: 0.9, vol: 0.12, attack: 0.3 });
  },
  laser(at?: At) {
    const v = voice('laser', at, { range: 40 });
    if (!v) return;
    tone(v, { type: 'square', from: 1900, to: 1500, dur: 0.14, vol: 0.06, fm: [1.01, 2] });
    noise(v, { dur: 0.16, vol: 0.14, filter: 'highpass', from: 5000 });
    thump(v, 120, 60, 0.12, 0.2);
  },
  missile(at?: At) {
    const v = voice('missile', at, { range: 30 });
    if (!v) return;
    noise(v, { dur: 0.35, vol: 0.22, filter: 'bandpass', from: 1200, to: 4000, q: 0.8 });
    tone(v, { type: 'sawtooth', from: 280, to: 900, dur: 0.28, vol: 0.06, lp: 2500 });
    thump(v, 120, 50, 0.1, 0.25);
  },
  /** Twin Seekers launch: two staggered whooshes. */
  special(at?: At) {
    const v = voice('special', at);
    if (!v) return;
    for (const d of [0, 0.08]) {
      noise(v, { dur: 0.3, vol: 0.18, filter: 'bandpass', from: 900, to: 3500, q: 1.2, delay: d });
      tone(v, { type: 'square', from: 400, to: 1100, dur: 0.2, vol: 0.05, delay: d, lp: 3000 });
    }
  },
  rumble(at?: At) {
    const v = voice('rumble', at, { gap: 0.5, range: 60 });
    if (!v) return;
    noise(v, { dur: 2.4, vol: 0.5, from: 300, to: 120, pink: true, attack: 0.2 });
    tone(v, { type: 'sine', from: 48, to: 34, dur: 2.3, vol: 0.4, attack: 0.3, vib: [60, 9] });
    for (let i = 0; i < 6; i++) noise(v, { dur: 0.05, vol: 0.05, filter: 'bandpass', from: 1500 + Math.random() * 2000, q: 4, delay: Math.random() * 2 });
  },
  /** Heavy stone or metal door sliding. */
  door(at?: At) {
    const v = voice('door', at, { range: 30 });
    if (!v) return;
    noise(v, { dur: 1.4, vol: 0.3, filter: 'bandpass', from: 220, to: 160, q: 2, attack: 0.1, pink: true });
    tone(v, { type: 'sawtooth', from: 55, to: 50, dur: 1.4, vol: 0.06, lp: 300, attack: 0.1 });
    thump(v, 90, 30, 0.4, 0.5, 1.35);
  },
  chest() {
    const v = voice('chest', undefined, { vary: 0 });
    if (!v) return;
    notes(v, [523, 659, 784, 1047, 784, 1047], 0.1, { last: 0.6 });
  },
  victory() {
    const v = voice('victory', undefined, { vary: 0 });
    if (!v) return;
    notes(v, [392, 523, 659, 784, 659, 784, 1047], 0.14, { vol: 0.11, last: 1.1, vib: [10, 5] });
  },

  // --- Pickups, shop and menus (for the shop, refining and inventory) -----
  /** Picked up a piece of junk: a rattly clink. */
  junk(at?: At) {
    const v = voice('junk', at, { vary: 0.15 });
    if (!v) return;
    ring(v, 700 + Math.random() * 500, 0.15, 0.06);
    ring(v, 1100 + Math.random() * 700, 0.12, 0.05, 0.05);
    noise(v, { dur: 0.06, vol: 0.08, filter: 'bandpass', from: 3000, q: 2 });
  },
  /** Picked up something good (a part, a key item). */
  item() {
    const v = voice('item', undefined, { vary: 0 });
    if (!v) return;
    notes(v, [784, 988, 1175, 1568], 0.07, { vol: 0.08, last: 0.5, type: 'triangle' });
  },
  uiMove() {
    const v = voice('uiMove', undefined, { gap: 0.02, vary: 0, reverb: 0 });
    if (!v) return;
    tone(v, { type: 'square', from: 1200, dur: 0.025, vol: 0.04, lp: 4000 });
  },
  uiConfirm() {
    const v = voice('uiConfirm', undefined, { vary: 0, reverb: 0.2 });
    if (!v) return;
    tone(v, { type: 'square', from: 880, dur: 0.05, vol: 0.06, lp: 4000 });
    tone(v, { type: 'square', from: 1320, dur: 0.09, vol: 0.06, lp: 4000, delay: 0.045 });
  },
  uiBack() {
    const v = voice('uiBack', undefined, { vary: 0, reverb: 0.2 });
    if (!v) return;
    tone(v, { type: 'square', from: 990, to: 660, dur: 0.08, vol: 0.05, lp: 3000 });
  },
  uiError() {
    const v = voice('uiError', undefined, { vary: 0, reverb: 0.1 });
    if (!v) return;
    tone(v, { type: 'square', from: 180, dur: 0.18, vol: 0.07, lp: 1200 });
    tone(v, { type: 'square', from: 170, dur: 0.18, vol: 0.07, lp: 1200, delay: 0.01 });
  },
  /** Bought something: a till drawer and a coin. */
  buy() {
    const v = voice('buy', undefined, { vary: 0.02 });
    if (!v) return;
    ring(v, 2200, 0.5, 0.06);
    noise(v, { dur: 0.15, vol: 0.12, filter: 'bandpass', from: 900, q: 1.5, delay: 0.08 });
    thump(v, 150, 70, 0.08, 0.2, 0.2);
    tone(v, { type: 'sine', from: 2637, dur: 0.3, vol: 0.06, delay: 0.24, fm: [3.5, 0.3] });
  },
  /** Refining junk into a part: hammer clanks, a hiss, then a shimmer. */
  refine() {
    const v = voice('refine', undefined, { vary: 0.03 });
    if (!v) return;
    for (let i = 0; i < 3; i++) {
      ring(v, 420 + i * 30, 0.25, 0.09, i * 0.22);
      thump(v, 160, 70, 0.06, 0.2, i * 0.22);
    }
    noise(v, { dur: 0.5, vol: 0.14, filter: 'highpass', from: 3000, delay: 0.7 });
    [1047, 1319, 1568, 2093].forEach((f, i) => tone(v, { type: 'sine', from: f, dur: 0.5, vol: 0.05, delay: 1.0 + i * 0.06, fm: [2, 0.3] }));
  },
  /** Equipping a part. */
  equip() {
    const v = voice('equip', undefined, { vary: 0 });
    if (!v) return;
    noise(v, { dur: 0.05, vol: 0.12, filter: 'bandpass', from: 2500, q: 2 });
    ring(v, 900, 0.18, 0.06, 0.04);
    tone(v, { type: 'square', from: 660, to: 990, dur: 0.1, vol: 0.05, lp: 3000, delay: 0.06 });
  },
  splash(at?: At, size = 1) {
    const v = voice('splash', at, { gap: 0.08, vary: 0.1 });
    if (!v) return;
    noise(v, { dur: 0.35 * size, vol: 0.25, filter: 'bandpass', from: 2500, to: 700, q: 1 });
    for (let i = 0; i < 4; i++) tone(v, { type: 'sine', from: 900 + Math.random() * 1200, to: 1800, dur: 0.05, vol: 0.04, delay: 0.05 + Math.random() * 0.25 });
  },
  drip(at?: At) {
    const v = voice('drip', at, { gap: 0.2, vary: 0.2, reverb: 2 });
    if (!v) return;
    tone(v, { type: 'sine', from: 900, to: 1900, dur: 0.06, vol: 0.06, glide: 'lin' });
  },
  /** Jet skates kicking in. */
  skateStart(at?: At) {
    const v = voice('skateStart', at);
    if (!v) return;
    noise(v, { dur: 0.35, vol: 0.2, filter: 'bandpass', from: 600, to: 3000, q: 1.5 });
    tone(v, { type: 'sawtooth', from: 120, to: 480, dur: 0.3, vol: 0.06, lp: 2000 });
  },

  /** Jet skates: motor whine with speed, jet roar with boost. Returns a handle. */
  skateLoop(): LoopHandle {
    if (!ctx) return silentLoop;
    const nodes: AudioScheduledSourceNode[] = [];
    return makeLoop((c, out) => {
      const motor = c.createOscillator();
      motor.type = 'sawtooth';
      const motor2 = c.createOscillator();
      motor2.type = 'square';
      const mf = c.createBiquadFilter();
      mf.type = 'lowpass';
      mf.frequency.value = 900;
      const mg = c.createGain();
      mg.gain.value = 0;
      motor.connect(mf);
      motor2.connect(mf);
      mf.connect(mg).connect(out);
      const roll = c.createBufferSource();
      roll.buffer = pinkBuffer;
      roll.loop = true;
      const rf = c.createBiquadFilter();
      rf.type = 'bandpass';
      rf.Q.value = 0.7;
      const rg = c.createGain();
      rg.gain.value = 0;
      roll.connect(rf).connect(rg).connect(out);
      const jet = c.createBufferSource();
      jet.buffer = noiseBuffer;
      jet.loop = true;
      const jf = c.createBiquadFilter();
      jf.type = 'bandpass';
      jf.Q.value = 0.9;
      const jg = c.createGain();
      jg.gain.value = 0;
      jet.connect(jf).connect(jg).connect(out);
      for (const n of [motor, motor2, roll, jet]) n.start();
      nodes.push(motor, motor2, roll, jet);
      return (level, boost, t) => {
        motor.frequency.setTargetAtTime(70 + level * 160 + boost * 60, t, 0.08);
        motor2.frequency.setTargetAtTime((70 + level * 160 + boost * 60) * 1.502, t, 0.08);
        mf.frequency.setTargetAtTime(500 + level * 1800, t, 0.1);
        mg.gain.setTargetAtTime(0.03 + level * 0.05, t, 0.08);
        rf.frequency.setTargetAtTime(300 + level * 900, t, 0.1);
        rg.gain.setTargetAtTime(level * 0.25, t, 0.08);
        jf.frequency.setTargetAtTime(900 + boost * 1800, t, 0.1);
        jg.gain.setTargetAtTime(boost * 0.18, t, 0.05);
      };
    }, nodes);
  },

  /** Buster charging: a rising hum that sparkles when full. Returns a handle. */
  chargeLoop(): LoopHandle {
    if (!ctx) return silentLoop;
    const nodes: AudioScheduledSourceNode[] = [];
    return makeLoop((c, out) => {
      const a = c.createOscillator();
      a.type = 'sawtooth';
      const b = c.createOscillator();
      b.type = 'sine';
      const lfo = c.createOscillator();
      lfo.frequency.value = 18;
      const lfoG = c.createGain();
      lfoG.gain.value = 0;
      lfo.connect(lfoG).connect(a.detune);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      const g = c.createGain();
      a.connect(f);
      b.connect(f);
      f.connect(g).connect(out);
      for (const n of [a, b, lfo]) n.start();
      nodes.push(a, b, lfo);
      return (level, _boost, t) => {
        a.frequency.setTargetAtTime(160 + level * 700, t, 0.05);
        b.frequency.setTargetAtTime(80 + level * 350, t, 0.05);
        f.frequency.setTargetAtTime(800 + level * 4000, t, 0.05);
        lfoG.gain.setTargetAtTime(level >= 1 ? 40 : 6, t, 0.05);
        g.gain.setTargetAtTime(0.04 + level * 0.06, t, 0.05);
      };
    }, nodes);
  },
};
