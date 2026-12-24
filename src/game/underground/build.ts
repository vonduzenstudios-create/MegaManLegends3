import * as THREE from 'three';
import type { Box, CollisionWorld } from '../../engine/collision';
import { model } from '../../engine/models';
import { DIRS, type Dir, Grid, type WallRun } from './grid';
import { CELL } from './maps';

/** Shared tools for assembling a network of cells from Blender kit pieces. */
export class Builder {
  readonly statics = new THREE.Group();
  /** Ceilings never cast shadows, so the sun-shadow light still reaches the floor. */
  readonly roofs = new THREE.Group();

  constructor(
    readonly grid: Grid,
    readonly world: CollisionWorld,
  ) {}

  /** World position from local coordinates. */
  at(x: number, y: number, z: number) {
    const o = this.grid.origin;
    return new THREE.Vector3(o.x + x, o.y + y, o.z + z);
  }

  collide(x: number, y: number, z: number, w: number, h: number, d: number): Box {
    return this.world.addBox(this.at(x, y + h / 2, z), new THREE.Vector3(w, h, d));
  }

  put(name: string, pos: THREE.Vector3, turn = 0, sx = 1, sy = 1, sz = 1, parent: THREE.Object3D = this.statics) {
    const m = model(name);
    m.position.copy(pos);
    m.rotation.y = turn;
    m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
  }

  /** Solid walls on every closed side, with one collision box per straight run. */
  walls(bay: (run: WallRun, mid: THREE.Vector2, width: number, index: number) => void) {
    const runs = this.grid.wallRuns();
    for (const run of runs) {
      const length = run.to - run.from;
      const n = Math.max(1, Math.round(length / 3));
      const w = length / n;
      for (let i = 0; i < n; i++) {
        const t = run.from + (i + 0.5) * w;
        const mid = run.axis === 'x' ? new THREE.Vector2(t, run.at) : new THREE.Vector2(run.at, t);
        bay(run, mid, w, i);
      }
      const cx = run.axis === 'x' ? (run.from + run.to) / 2 : run.at - run.facing.x * 0.5;
      const cz = run.axis === 'x' ? run.at - run.facing.y * 0.5 : (run.from + run.to) / 2;
      const sx = run.axis === 'x' ? length + 1 : 1;
      const sz = run.axis === 'x' ? 1 : length + 1;
      this.collide(cx, run.base, cz, sx, run.height - run.base, sz);
    }
    return runs;
  }

  /** Ceiling slabs over each row of cells that share a height. */
  ceilings(skip: (c: number, r: number) => boolean = () => false) {
    const g = this.grid;
    for (let r = 0; r < g.h; r++) {
      let start = -1;
      let height = 0;
      for (let c = 0; c <= g.w; c++) {
        const open = c < g.w && g.open(c, r);
        const h = open ? (skip(c, r) ? g.heightOf(g.at(c, r)) + 4 : g.heightOf(g.at(c, r))) : -1;
        if (start >= 0 && h !== height) {
          const a = g.local(start, r);
          const b = g.local(c - 1, r);
          this.collide((a.x + b.x) / 2, height, a.y, b.x - a.x + CELL, 1, CELL);
          start = -1;
        }
        if (open && start < 0) {
          start = c;
          height = h;
        }
      }
    }
  }

  /** Is the neighbour in this direction open? */
  opens(c: number, r: number, d: Dir) {
    const [dc, dr] = DIRS[d];
    return this.grid.open(c + dc, r + dr);
  }

  /** A straight tunnel cell: open on exactly two opposite sides. Returns its axis. */
  straight(c: number, r: number): 'x' | 'z' | null {
    const n = this.opens(c, r, 'n');
    const s = this.opens(c, r, 's');
    const e = this.opens(c, r, 'e');
    const w = this.opens(c, r, 'w');
    if (n && s && !e && !w) return 'z';
    if (e && w && !n && !s) return 'x';
    return null;
  }

  /** The one open side of a dead-end cell, if it is one. */
  deadEnd(c: number, r: number): Dir | null {
    const open = (Object.keys(DIRS) as Dir[]).filter((d) => this.opens(c, r, d));
    return open.length === 1 ? open[0] : null;
  }
}

/** Yaw that turns a model's +Z front to face along (x, z). */
export const yawOf = (x: number, z: number) => Math.atan2(x, z);
