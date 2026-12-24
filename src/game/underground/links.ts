import { DISTRICTS, type DistrictId } from '../level/cityLayout';
import type { District } from './maps';

export interface SurfaceSpot {
  x: number;
  z: number;
  /** The way you face on coming up: 0 looks north (+Z), PI/2 looks east (+X). */
  yaw: number;
}

/**
 * Where each district's two ways down sit on the surface, read from the city
 * layout (src/game/level/cityLayout.ts), which keeps the ground there clear.
 * The city gives the yaw of someone walking in; coming up a stairway you face
 * the other way. Manholes have no front, so you come up facing the same way.
 */
const BY_LETTER: Record<District, DistrictId> = { N: 'uptown', S: 'downtown', W: 'west', E: 'east' };
const spots = (kind: 'ruin' | 'sewer', turn: number) =>
  Object.fromEntries(
    (Object.keys(BY_LETTER) as District[]).map((d) => {
      const e = DISTRICTS[BY_LETTER[d]][kind];
      return [d, { x: e.x, z: e.z, yaw: e.facing + turn }];
    }),
  ) as Record<District, SurfaceSpot>;

export const SURFACE: Record<'sewer' | 'vault', Record<District, SurfaceSpot>> = {
  vault: spots('ruin', Math.PI),
  sewer: spots('sewer', 0),
};

/** Which ways down are open from the start; the rest unbolt from below. */
export const OPEN_FROM_START: Record<'sewer' | 'vault', District[]> = {
  sewer: ['S'],
  vault: [],
};
