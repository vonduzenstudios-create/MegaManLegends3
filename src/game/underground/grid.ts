import * as THREE from 'three';
import { CELL } from './maps';

export type Dir = 'n' | 's' | 'e' | 'w';
export const DIRS: Record<Dir, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** A straight stretch of wall along one side of a row or column of cells. */
export interface WallRun {
  /** 'x' runs east-west (a north or south face), 'z' runs north-south. */
  axis: 'x' | 'z';
  /** Local coordinate of the wall plane on the other axis. */
  at: number;
  from: number;
  to: number;
  /** Unit direction the wall faces, into the open cell. */
  facing: THREE.Vector2;
  height: number;
  /** Bottom of the wall (above a lower neighbour's ceiling), usually 0. */
  base: number;
}

/**
 * A map of six-metre cells laid out around a world origin. Column c, row r has
 * its centre at origin + ((c - (w - 1) / 2) * CELL, 0, ((h - 1) / 2 - r) * CELL),
 * so the first map line is the north edge.
 */
export class Grid {
  readonly w: number;
  readonly h: number;

  constructor(
    readonly rows: string[],
    readonly origin: THREE.Vector3,
    readonly heightOf: (ch: string) => number,
  ) {
    this.h = rows.length;
    this.w = rows[0].length;
  }

  at(c: number, r: number) {
    return this.rows[r]?.[c] ?? '#';
  }

  open(c: number, r: number) {
    return this.at(c, r) !== '#';
  }

  /** Local x, z of a cell's centre. */
  local(c: number, r: number) {
    return new THREE.Vector2((c - (this.w - 1) / 2) * CELL, ((this.h - 1) / 2 - r) * CELL);
  }

  /** World position of a point given in cell units plus a local offset. */
  world(c: number, r: number, dx = 0, y = 0, dz = 0) {
    const l = this.local(c, r);
    return new THREE.Vector3(this.origin.x + l.x + dx, this.origin.y + y, this.origin.z + l.y + dz);
  }

  /** The cell a world position is in, or null outside the map. */
  cellOf(p: THREE.Vector3): [number, number] | null {
    const c = Math.round((p.x - this.origin.x) / CELL + (this.w - 1) / 2);
    const r = Math.round((this.h - 1) / 2 - (p.z - this.origin.z) / CELL);
    if (c < 0 || r < 0 || c >= this.w || r >= this.h) return null;
    return [c, r];
  }

  contains(p: THREE.Vector3) {
    const half = (CELL * Math.max(this.w, this.h)) / 2 + 4;
    return Math.abs(p.x - this.origin.x) < half && Math.abs(p.z - this.origin.z) < half && Math.abs(p.y - this.origin.y) < 40;
  }

  cells(match?: string) {
    const out: { c: number; r: number; ch: string }[] = [];
    for (let r = 0; r < this.h; r++) for (let c = 0; c < this.w; c++) {
      const ch = this.at(c, r);
      if (ch !== '#' && (!match || match.includes(ch))) out.push({ c, r, ch });
    }
    return out;
  }

  /** Every open cell's solid sides, merged into the longest straight runs. */
  wallRuns(): WallRun[] {
    const runs: WallRun[] = [];
    const half = CELL / 2;
    for (const [dc, dr] of Object.values(DIRS)) {
      const horizontal = dr !== 0;
      const outer = horizontal ? this.h : this.w;
      const inner = horizontal ? this.w : this.h;
      for (let a = 0; a < outer; a++) {
        let run: WallRun | null = null;
        for (let b = 0; b <= inner; b++) {
          const c = horizontal ? b : a;
          const r = horizontal ? a : b;
          let seg: { height: number; base: number } | null = null;
          if (b < inner && this.open(c, r)) {
            const mine = this.heightOf(this.at(c, r));
            if (!this.open(c + dc, r + dr)) seg = { height: mine, base: 0 };
            else {
              const theirs = this.heightOf(this.at(c + dc, r + dr));
              if (theirs < mine) seg = { height: mine, base: theirs };
            }
          }
          if (run && (!seg || seg.height !== run.height || seg.base !== run.base)) {
            runs.push(run);
            run = null;
          }
          if (!seg) continue;
          const l = this.local(c, r);
          const along = horizontal ? l.x : l.y;
          if (!run) {
            run = {
              axis: horizontal ? 'x' : 'z',
              at: horizontal ? l.y - dr * half : l.x + dc * half,
              from: along - half,
              to: along + half,
              facing: new THREE.Vector2(-dc, dr),
              height: seg.height,
              base: seg.base,
            };
          } else if (horizontal) run.to = along + half;
          else {
            // Rows run southward, so a column's runs grow toward smaller z.
            run.from = along - half;
          }
        }
      }
    }
    return runs;
  }
}
