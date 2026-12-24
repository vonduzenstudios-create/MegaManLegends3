/**
 * The two underground networks, drawn as grids of six-metre cells. The top
 * line of each map is north (+Z), like the overworld.
 *
 *   #  solid rock
 *   .  tunnel; in the Runnels a water channel runs down the middle
 *   =  dry tunnel (no channel)
 *   C  a big chamber: the Runnels cistern or the Undervault crossing
 *   G  an iron grate across the tunnel, raised by the cistern valve
 *   V  the valve that raises every grate
 *   L  a chest
 *   J  a junk heap to rummage through
 *   N S W E  a shaft or stairway up to uptown, downtown, west town, east town
 *   X  where the Runnels' floor has fallen through into the Undervault
 *   O  a crawlway into the old vault under the hillside (the boss's ruin)
 *
 * Links are named by the letter's district, so the city only has to say where
 * each district's two entrances sit on the surface.
 */

export const CELL = 6;

/**
 * The Runnels: a ring of drains joining all four districts, and a cross of
 * shortcuts through the cistern in the middle, barred until its valve turns.
 */
export const RUNNELS = [
  '######N######',
  '#J....=....V#',
  '#.####.####.#',
  '#.####.####.#',
  '#.####G####.#',
  '#.###CCC###.#',
  'W...GCCCG...E',
  '#.###CCC###.#',
  '#.####G####.#',
  '#.####.###..#',
  '#.####.###L.#',
  '#X....=.....#',
  '######S######',
];

/**
 * The Undervault: older than the drains. Four stairways come down from the
 * districts into a pillared crossing; a crawlway at the south end breaks into
 * the vault under the hill, and a ladder climbs to the Runnels.
 */
export const UNDERVAULT = [
  '####N########',
  '####.########',
  '#L..=...#...E',
  '#.#####.##.##',
  '#.###CCC=..##',
  '#.###CCC##L##',
  'W...=CCC=...#',
  '####.CCC#.###',
  '###J.#=##.###',
  '####.#.##.L##',
  '#X...#.##.###',
  '####.#O##.###',
  '#########S###',
];

export type District = 'N' | 'S' | 'W' | 'E';
export const DISTRICT_NAME: Record<District, string> = { N: 'UPTOWN', S: 'DOWNTOWN', W: 'WEST TOWN', E: 'EAST TOWN' };
