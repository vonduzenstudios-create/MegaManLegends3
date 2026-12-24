import type { Song } from '../../engine/music';

const hold = (chord: string) => `${chord} - - - - - - -`;
/** Drips: a high pluck now and then, never quite on the beat. */
const drips = 'A5 . . . . . . . | . . . . E6 . . . | . . . . . . C6 . | . . . . . . . . | . . A5 . . . . . | . . . . . . . . | . E6 . . . . . . | . . . . . D6 . .';

/**
 * "Runoff": an original, loping A-minor piece for the Runnels. A walking bass
 * under a muted pad, water-drop plucks and a lazy shuffle.
 */
export const runnelsTheme: Song = {
  bpm: 96,
  stepsPerBeat: 2,
  tracks: [
    {
      instrument: 'bass',
      volume: 0.17,
      pattern: 'A1 . C2 . E2 . G2 . | F1 . A1 . C2 . E2 . | D1 . F1 . A1 . C2 . | E1 . G#1 . B1 . D2 . | A1 . C2 . E2 . G2 . | F1 . A1 . C2 . F2 . | D1 . F1 . A1 . B1 . | E1 . . . E2 . E1 .',
    },
    {
      instrument: 'pad',
      volume: 0.04,
      pattern: [hold('A2+E3+C4'), hold('F2+C3+A3'), hold('D3+F3+A3'), hold('E3+G#3+B3'), hold('A2+E3+C4'), hold('F2+C3+A3'), hold('D3+F3+B3'), hold('E3+G#3+D4')].join(' | '),
    },
    { instrument: 'pluck', volume: 0.05, pattern: drips },
    {
      instrument: 'lead',
      volume: 0.045,
      pattern: `
        . . . . E4 - G4 - | A4 - - - . . . . | . . . . F4 - A4 - | G#4 - - - E4 - . . |
        . . . . E4 - G4 - | C5 - B4 - A4 - . . | . . F4 - A4 - B4 - | G#4 - - - - - . .
      `,
    },
    { instrument: 'drums', volume: 0.12, pattern: Array(8).fill('k . . h . h k . ').join(' | ') },
  ],
};
