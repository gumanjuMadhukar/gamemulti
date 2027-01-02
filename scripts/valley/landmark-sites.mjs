/**
 * Places modelled by hand in src/scene/ValleyLandmarks.tsx, in game metres (x east, z south of Basantapur).
 * Mapped buildings whose centre is within `clear` metres are left out, so nothing is drawn twice.
 */
export const LANDMARK_SITES = [
  { id: 'boudha', x: 5444, z: -1926, clear: 42 },
  { id: 'swayambhu', x: -1617, z: -1193, clear: 9 },
  { id: 'pashupati', x: 4125, z: -697, clear: 8 },
  { id: 'nyatapola', x: 12081, z: 3644, clear: 9 },
  { id: 'bhairabnath', x: 12091, z: 3679, clear: 6 },
  { id: 'dattatreya', x: 12671, z: 3407, clear: 9 },
  { id: 'krishna', x: 1790, z: 3398, clear: 5 },
  { id: 'taleju', x: 1815, z: 3446, clear: 6 },
  { id: 'dharahara', x: 527, z: 407, clear: 10 },
  { id: 'dharahara-old', x: 500, z: 401, clear: 9 },
  { id: 'rani', x: 841, z: -400, clear: 8 },
  { id: 'ghantaghar', x: 936, z: -411, clear: 7 },
  { id: 'singha', x: 1508, z: 650, clear: 14 },
  { id: 'narayanhiti', x: 1313, z: -1273, clear: 12 },
  { id: 'stadium', x: 808, z: 1028, clear: 30 },
  { id: 'changu', x: 11936, z: -1350, clear: 6 },
  { id: 'chabahil', x: 3852, z: -1298, clear: 6 },
  { id: 'annapurna', x: 535, z: -352, clear: 4 }
];
