import type { District } from './maps';

export interface SurfaceSpot {
  x: number;
  z: number;
  /** The way you face on coming up: 0 looks north (+Z), PI/2 looks east (+X). */
  yaw: number;
}

/**
 * Where each district's two ways down sit on the surface. These match the
 * city layout (src/game/level/cityLayout.ts, DISTRICTS[...].ruin / .sewer);
 * the city keeps the ground there clear and flat.
 */
export const SURFACE: Record<'sewer' | 'vault', Record<District, SurfaceSpot>> = {
  vault: {
    N: { x: 28, z: 378, yaw: Math.PI },
    S: { x: -34, z: 290, yaw: Math.PI },
    W: { x: -136, z: 198, yaw: Math.PI / 2 },
    E: { x: 136, z: 158, yaw: -Math.PI / 2 },
  },
  sewer: {
    N: { x: -22, z: 350, yaw: 0 },
    S: { x: -12, z: 238, yaw: 0 },
    W: { x: -100, z: 160, yaw: 0 },
    E: { x: 100, z: 196, yaw: 0 },
  },
};

/** Which ways down are open from the start; the rest unbolt from below. */
export const OPEN_FROM_START: Record<'sewer' | 'vault', District[]> = {
  sewer: ['S'],
  vault: [],
};
