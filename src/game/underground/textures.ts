import * as THREE from 'three';
import { celRamp } from '../../engine/models';
import { mulberry32 } from '../../engine/noise';

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, rand: () => number) => void, seed = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, mulberry32(seed));
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const shade = (hex: [number, number, number], k: number) => `rgb(${hex.map((v) => Math.round(Math.min(255, v * k))).join(',')})`;

/** Walkway paving: bricks laid on edge in a herringbone, damp at the joints. One tile covers 3 m. */
export function walkwayMaterial() {
  const map = canvasTexture(512, (g, rand) => {
    g.fillStyle = '#2e1a14';
    g.fillRect(0, 0, 512, 512);
    const u = 32; // one brick is 2u x u
    for (let y = -2; y < 18; y++) {
      for (let x = -2; x < 18; x++) {
        const across = (x + y) % 2 === 0;
        const px = x * u;
        const py = y * u + (across ? 0 : 0);
        const base: [number, number, number] = [[150, 74, 52], [134, 64, 44], [162, 88, 64], [118, 60, 46]][Math.floor(rand() * 4)] as [number, number, number];
        const k = 0.85 + rand() * 0.25;
        g.fillStyle = shade(base, k);
        if (across) g.fillRect(px + 2, py + 2, u * 2 - 4, u - 4);
        else g.fillRect(px + 2, py + 2, u - 4, u * 2 - 4);
      }
    }
    // Grime pooling in patches.
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(30, 34, 20, ${0.08 + rand() * 0.12})`;
      g.beginPath();
      g.arc(rand() * 512, rand() * 512, 20 + rand() * 60, 0, Math.PI * 2);
      g.fill();
    }
  }, 5);
  return new THREE.MeshToonMaterial({ map, gradientMap: celRamp });
}

/** Silt and stones at the bottom of a channel. */
export function channelMaterial() {
  const map = canvasTexture(256, (g, rand) => {
    g.fillStyle = '#25261a';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      const v = 40 + rand() * 40;
      g.fillStyle = `rgb(${v}, ${v + 6}, ${v * 0.7})`;
      g.beginPath();
      g.ellipse(rand() * 256, rand() * 256, 2 + rand() * 7, 2 + rand() * 5, rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }, 9);
  return new THREE.MeshToonMaterial({ map, gradientMap: celRamp });
}

/** Murky green water with bright streaks that the game scrolls along. */
export function waterMaterial() {
  const map = canvasTexture(256, (g, rand) => {
    g.fillStyle = '#3f7a62';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(190, 255, 220, ${0.15 + rand() * 0.35})`;
      g.lineWidth = 1 + rand() * 2.5;
      const x = rand() * 256;
      const y = rand() * 256;
      const len = 10 + rand() * 40;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (rand() - 0.5) * 12, y + len / 2, x + (rand() - 0.5) * 8, y + len);
      g.stroke();
    }
  }, 13);
  return new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.78, depthWrite: false, color: 0xbfe8d6 });
}

/** A soft column of light falling down a shaft. */
export function lightShaft(radiusTop: number, radiusBottom: number, height: number, color = 0xfff2c0, opacity = 0.12) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 20, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
  );
  return mesh;
}

/** Quads laid flat at height y, with UVs in world metres / `tile`. */
export function flatQuads(rects: [number, number, number, number][], y: number, origin: THREE.Vector3, tile: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const [x0, z0, x1, z1] of rects) {
    const base = pos.length / 3;
    for (const [x, z] of [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ]) {
      pos.push(origin.x + x, origin.y + y, origin.z + z);
      uv.push((origin.x + x) / tile, (origin.z + z) / tile);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
