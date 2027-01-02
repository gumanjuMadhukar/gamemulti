import { memo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { heard, murmurWave, playWorldSound, WorldSoundKind } from '../audio/worldSounds';
import { soundEngine } from '../audio/soundEngine';
import { footfall, honk, playStreet, STREET, StreetKind } from '../audio/streetSounds';
import { voiceChatEngine } from '../audio/voiceChatEngine';
import type { CallKind, Caller } from '../data/streetCalls';
import { SHOPS } from '../data/shops';
import type { WareKind } from '../data/goods';
import { roadsNear } from '../world/valleyStore';
import { agents, ride } from '../utils/rideState';
import { PAGODA_SPECS } from '../world/monuments';
import { SQUARES } from './SquareLife';

/** Places that make a sound every now and then: metres it carries, and seconds between, at least and at most */
interface Source { kind: WorldSoundKind | StreetKind; x: number; z: number; range: number; every: [number, number]; when?: 'day' | 'night' }
const SOURCES: Source[] = [
  ...PAGODA_SPECS.map((p): Source => ({ kind: 'bell', x: p.x, z: p.z, range: 85, every: [16, 42] })),
  ...SQUARES.flatMap((s) => s.pigeons.map(([x, z]): Source => ({ kind: 'pigeon', x, z, range: 26, every: [3, 8], when: 'day' }))),
  // Workshops in the houses around the squares
  { kind: 'hammer', x: 12053, z: 3686, range: 38, every: [9, 22], when: 'day' },
  { kind: 'chisel', x: 12079, z: 3699, range: 30, every: [7, 18], when: 'day' },
  { kind: 'sewing', x: 12060, z: 3670, range: 20, every: [6, 15], when: 'day' },
  { kind: 'grinder', x: 12046, z: 3697, range: 48, every: [25, 60], when: 'day' },
  { kind: 'sizzle', x: 12061.5, z: 3693, range: 15, every: [3, 6] },
  { kind: 'hammer', x: 1826, z: 3426, range: 42, every: [7, 16], when: 'day' },
  { kind: 'chisel', x: 1799, z: 3420, range: 30, every: [8, 18], when: 'day' },
  { kind: 'sewing', x: 272, z: -1198, range: 20, every: [6, 15], when: 'day' }
];
// What each real shop sounds like from the street
const AT_WORK: Partial<Record<WareKind, StreetKind[]>> = { tea: ['pouring', 'teaspoon'], cafe: ['teaspoon', 'plates', 'message'], restaurant: ['frying', 'chopping', 'plates'], newari: ['frying', 'grinding'], laphing: ['chopping', 'cooker'], sweets: ['frying', 'paperbag'], curd: ['plates'], fruit: ['coins', 'paperbag'], craft: ['notes', 'singingbowl'], wood: ['saw', 'nails'], paper: ['paperbag', 'notes'], music: ['madal', 'sarangi', 'singingbowl', 'dhime'], clothes: ['loom'], khukuri: ['spanner'], shoes: ['nails'], beauty: ['oldradio'], houseware: ['plates', 'washing'], pottery: ['potterswheel'], store: ['coins', 'shutter'], phone: ['ringtone', 'ringtone2'], lodge: ['keys', 'sweeping', 'doorcreak'] };
SOURCES.push(
  ...SHOPS.flatMap((s, i): Source[] => (s.door ? (AT_WORK[s.door] ?? []).map((kind, k) => ({ kind, x: s.x, z: s.z, range: 17, every: [7 + ((i + k) % 5) * 2, 22 + ((i * 3 + k) % 7) * 3], when: 'day' })) : [])),
  ...SQUARES.flatMap((s): Source[] => [{ kind: 'conch', x: s.x, z: s.z, range: 90, every: [70, 170] }, { kind: 'smallbells', x: s.x + 6, z: s.z - 9, range: 40, every: [14, 40] }, { kind: 'shehnai', x: s.x - 12, z: s.z + 8, range: 45, every: [60, 140], when: 'day' }, { kind: 'handpump', x: s.x + 21, z: s.z + 17, range: 24, every: [18, 50], when: 'day' }, { kind: 'camera', x: s.x + 2, z: s.z + 1, range: 18, every: [6, 16], when: 'day' }, { kind: 'flag', x: s.x - 5, z: s.z - 4, range: 24, every: [6, 15] }]),
  { kind: 'prayerwheel', x: 5458, z: -1888, range: 45, every: [5, 12] }, { kind: 'gong', x: 5440, z: -1880, range: 110, every: [40, 100] }, { kind: 'prayerwheel', x: -1612, z: -1180, range: 40, every: [6, 14] }, { kind: 'gong', x: -1620, z: -1200, range: 90, every: [50, 120] }, { kind: 'damaru', x: 4128, z: -690, range: 50, every: [20, 50] }, { kind: 'conch', x: 4125, z: -697, range: 110, every: [50, 120] }
);
/** Heard now and then from somewhere around: in a town, in the country, and after dark */
const TOWN: StreetKind[] = ['cooker', 'sweeping', 'washing', 'chopping', 'plates', 'ringtone', 'message', 'oldradio', 'nails', 'saw', 'drill', 'bricks', 'mixer', 'shovel', 'shutter', 'doorcreak', 'cough', 'laughman', 'laughwoman', 'whistling', 'throat', 'sneeze', 'clapping', 'baby', 'tyrepump', 'kickstart', 'spanner', 'cat', 'myna', 'koel', 'kitebird', 'keys', 'ball', 'puppy', 'chick', 'loom', 'grinding', 'yawn'];
const COUNTRY: StreetKind[] = ['koel', 'myna', 'parakeet', 'kitebird', 'bee', 'leaves', 'gust', 'buffalo', 'kid', 'duck', 'chick', 'stream', 'handpump', 'firewood', 'whistling', 'cicada'];
const DARK: StreetKind[] = ['owl', 'frogs', 'howl', 'whine', 'cicada', 'cat', 'oldradio', 'baby', 'cough', 'leaves', 'firewood', 'yawn'];
const PLAY: StreetKind[] = ['giggle', 'kidscheer', 'ball', 'football', 'skipping', 'marbles', 'kite', 'refwhistle', 'schoolbell'];
const ROAD: StreetKind[] = ['truckpass', 'buspass', 'motopass', 'sportpass', 'brakes', 'airbrake', 'reversing', 'ambulance'];
const any = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
const CROWD = { silent: 0.1, traffic: 0.4, busy: 0.75, jatra: 1.3 };
const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);

/** Everything that can be heard in the streets besides vehicles and voices close by */
export const WorldSound = memo(function WorldSound({ night, areaMode }: { night: number; areaMode: keyof typeof CROWD }) {
  const s = useRef({ wait: 0, t: 0, due: SOURCES.map(() => Math.random() * 6), bird: 2, crow: 9, far: 20, cheer: 5, flute: 3, odd: 4, play: 7, road: 6, say: 3, plane: 60, drip: 2, wide: false, town: true, looked: 0, walked: 0, px: ride.x, pz: ride.z, left: false }).current;
  useFrame(({ camera }, raw) => {
    // The player's own steps, by distance, so that they fit any pace
    const moved = Math.hypot(ride.x - s.px, ride.z - s.pz);
    s.px = ride.x; s.pz = ride.z;
    if (!ride.mounted && moved < 2) {
      s.walked += moved;
      const run = moved / Math.max(raw, 0.001) > 3.4;
      if (s.walked > (run ? 1.25 : 0.74)) { s.walked = 0; s.left = !s.left; footfall(ride.wet && Math.random() < 0.5 ? 'water' : ride.surface, 1, s.left ? -0.12 : 0.12, run); }
    }
    s.wait += raw;
    if (s.wait < 0.2) return;
    const dt = Math.min(s.wait, 0.5);
    s.wait = 0;
    s.t += dt;
    const e = camera.matrixWorld.elements, dark = night > 0.5;
    SOURCES.forEach((q, i) => {
      if (s.t < s.due[i] || Math.abs(q.x - ride.x) > q.range || Math.abs(q.z - ride.z) > q.range) return;
      s.due[i] = s.t + between(q.every);
      if (q.when === 'day' && dark) return;
      const h = heard(q.x, q.z, ride, e, q.range);
      if (q.kind in STREET) playStreet(q.kind as StreetKind, h.gain, h.pan); else playWorldSound(q.kind as WorldSoundKind, h.gain, h.pan);
    });
    const around = (kind: WorldSoundKind, gain: number) => playWorldSound(kind, gain * (0.5 + Math.random() * 0.5), Math.random() * 1.8 - 0.9);
    if (s.t > s.bird) { s.bird = s.t + between(dark ? [0.9, 2.4] : [1.5, 6]); around(dark ? 'cricket' : 'sparrow', dark ? 0.5 : 0.45); }
    if (s.t > s.crow) { s.crow = s.t + between([9, 30]); if (!dark) around('crow', 0.22); }
    // A dog a few streets away
    if (s.t > s.far) { s.far = s.t + between(dark ? [10, 30] : [35, 90]); around('dog', 0.09); }

    const odd = (kind: StreetKind, gain: number) => playStreet(kind, gain * (0.5 + Math.random() * 0.5), Math.random() * 1.8 - 0.9);
    const lively = CROWD[areaMode];
    if (s.t > s.looked) { s.looked = s.t + 4; const r = roadsNear(ride.x, ride.z, 90); s.wide = r.some((q) => q.width >= 8.5); s.town = r.length > 14; }
    if (s.t > s.odd) { s.odd = s.t + between([3, 9]) / (0.5 + lively); odd(any(dark ? DARK : s.town ? TOWN : COUNTRY), 0.3); }
    if (s.t > s.plane) { s.plane = s.t + between([110, 260]); if (!dark) odd('plane', 0.5); }
    if (ride.wet && s.t > s.drip) { s.drip = s.t + between([0.8, 2.5]); odd('drip', 0.4); }
    if (s.t > s.road) { s.road = s.t + between([6, 16]); if (s.wide && lively > 0.3) { odd(any(ROAD), 0.34); if (Math.random() < 0.5) honk(any(['bus', 'truck', 'microbus', 'airhorn'] as const), 0.16, Math.random() * 1.6 - 0.8); } else if (Math.random() < 0.3) honk('bicycle', 0.3, Math.random() * 1.4 - 0.7); }

    let people = 0;
    for (const a of agents) if (a.kind === 'person') { const d = Math.hypot(a.x - ride.x, a.z - ride.z); if (d < 30) people += 1 - d / 30; }
    const square = SQUARES.find((q) => Math.hypot(q.x - ride.x, q.z - ride.z) < 70);
    const inSquare = square ? 1 - Math.hypot(square.x - ride.x, square.z - ride.z) / 70 : 0;
    // Somebody close by says something; children are heard from further off
    if (s.t > s.say) {
      s.say = s.t + between([2.2, 5.5]) / (0.4 + lively);
      const near = [...agents].filter((a) => a.kind === 'person' && a.voice && Math.hypot(a.x - ride.x, a.z - ride.z) < 15), a = near.length ? any(near) : null;
      if (a) { const h = heard(a.x, a.z, ride, e, 17), by = a.voice as Caller; voiceChatEngine.overhear(by === 'child' ? 'play' : any(square ? (['chat', 'chat', 'temple', 'vendor'] as CallKind[]) : (['chat', 'chat', 'vendor'] as CallKind[])), by, h.gain * 0.8, h.pan, Math.round(a.halfLen * 1000) + Math.floor(Math.random() * 40)); }
      else if (square && !dark) voiceChatEngine.overhear('vendor', any(['man', 'woman', 'elderWoman'] as Caller[]), 0.18, Math.random() * 1.6 - 0.8);
    }
    if (s.t > s.play) { s.play = s.t + between([5, 13]); if (!dark && (square || (s.town && Math.random() < 0.4))) { if (Math.random() < 0.6) voiceChatEngine.overhear('play', 'child', square ? 0.34 : 0.18, Math.random() * 1.6 - 0.8, Math.floor(Math.random() * 50)); else odd(any(PLAY), square ? 0.4 : 0.22); } }
    if (s.wide && lively > 0.3 && Math.random() < 0.006) voiceChatEngine.overhear('ride', 'man', 0.2, Math.random() * 1.6 - 0.8);
    soundEngine.murmur((people * 0.08 + inSquare * 0.55) * CROWD[areaMode] * (1 - night * 0.55), murmurWave);
    if (areaMode === 'jatra' && inSquare > 0) {
      if (s.t > s.cheer) { s.cheer = s.t + between([6, 15]); around('cheer', 0.5 * inSquare + 0.15); }
      if (s.t > s.flute) { s.flute = s.t + between([6, 12]); around('flute', 0.4 * inSquare + 0.15); }
    }
  });
  return null;
});
