import * as THREE from 'three';
import { mulberry32 } from '../../engine/noise';

const HORIZON = '#cfe9ff';

/** A painted sky wrapped around the world: cel clouds over far mesas. */
export function buildSky() {
  const W = 4096;
  const H = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const rand = mulberry32(12);
  const horizon = H * 0.5;

  const grad = g.createLinearGradient(0, 0, 0, horizon);
  grad.addColorStop(0, '#1f6fd0');
  grad.addColorStop(0.45, '#4fa3ec');
  grad.addColorStop(0.85, '#a5d6fb');
  grad.addColorStop(1, HORIZON);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, horizon + 1);
  g.fillStyle = HORIZON;
  g.fillRect(0, horizon, W, H - horizon);

  // Draws twice when a shape crosses the seam, so the sky tiles.
  const wrapped = (x: number, r: number, draw: (x: number) => void) => {
    draw(x);
    if (x + r > W) draw(x - W);
    if (x - r < 0) draw(x + W);
  };

  // Layered cumulus: a cool underside, a white body, and a warm sunlit crown.
  for (let i = 0; i < 34; i++) {
    const cx = (i / 34) * W + rand() * 110;
    const high = rand();
    const cy = horizon - 90 - high * 560;
    const size = (0.22 + rand() * 0.4) * (1.1 - high * 0.4);
    const puffs = Array.from({ length: 9 }, (_, k) => {
      const t = k / 8 - 0.5;
      return { dx: (t * 420 + (rand() - 0.5) * 30) * size, r: (34 + Math.max(0, 1 - Math.abs(t) * 2.1) * 78 + rand() * 38) * size };
    });
    const layer = (color: string, dy: number, k: number) => {
      g.fillStyle = color;
      wrapped(cx, 480 * size, (x) => {
        g.save();
        g.beginPath();
        g.rect(x - 480 * size, cy - 400 * size, 960 * size, 400 * size + 16 * size);
        g.clip();
        g.beginPath();
        for (const p of puffs) {
          g.moveTo(x + p.dx + p.r, cy);
          g.arc(x + p.dx, cy - p.r * 0.35 + dy * size, Math.max(1, p.r * k), 0, Math.PI * 2);
        }
        g.fill();
        g.restore();
      });
    };
    layer('#b4d4f0', 10, 1.03);
    layer('#f2f9ff', -12, 0.94);
    layer('#fffaf0', -34, 0.68);
  }

  // Two ranges of hazy mesas on the horizon.
  const ridge = (color: string, base: number, height: number, seed: number) => {
    const r = mulberry32(seed);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, horizon + 4);
    let x = 0;
    while (x < W) {
      const w = 120 + r() * 260;
      const h = base + r() * height;
      g.lineTo(x + w * 0.16, horizon - h * 0.55);
      g.lineTo(x + w * 0.24, horizon - h);
      g.lineTo(x + w * 0.72, horizon - h * (0.94 + r() * 0.1));
      g.lineTo(x + w * 0.82, horizon - h * 0.5);
      x += w;
      g.lineTo(Math.min(x, W), horizon - base * 0.3);
    }
    g.lineTo(W, horizon + 4);
    g.fill();
  };
  ridge('#b3d3ee', 52, 92, 3);
  ridge('#a3c8e4', 28, 60, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}
