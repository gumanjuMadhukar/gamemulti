/** Reads the files written by scripts/valley/build.mjs. Used by the map worker and by the route planner. */
export const REGION = 1600;
export const TILE = 400;
/** Close-up detail (balconies, wires, lamps) is added in smaller squares */
export const CHUNK = 100;
const Q = 20;
const PER = REGION / TILE;

export const LINE = { trunk: 0, primary: 1, secondary: 2, tertiary: 3, residential: 4, service: 5, track: 6, pedestrian: 7, path: 8, steps: 9, river: 20, stream: 21, runway: 22, taxiway: 23 } as const;
export const KIND = { plain: 0, temple: 1, stupa: 2, school: 3, hospital: 4, commercial: 5, shed: 6, gompa: 7 } as const;
export const AREA = { water: 0, grass: 1, forest: 2, farm: 3, pitch: 4, bare: 5, paved: 6, runway: 7 } as const;

/** Points are [x, z, x, z, ...] in world metres */
export interface Building { kind: number; style: number; floors: number; pts: Float32Array; cx: number; cz: number; r: number }
export interface Line { cls: number; bridge: boolean; earth: boolean; width: number; name: string; pts: Float32Array }
export interface Tile { buildings: Building[]; areas: { kind: number; tris: Float32Array }[]; trees: Float32Array }
export interface Region { lines: Line[]; tiles: Tile[] }

export class ByteReader {
  private v: DataView;
  p = 0;
  constructor(buf: ArrayBuffer) { this.v = new DataView(buf); }
  u8() { return this.v.getUint8(this.p++); }
  u16() { this.p += 2; return this.v.getUint16(this.p - 2, true); }
  i16() { this.p += 2; return this.v.getInt16(this.p - 2, true); }
  u32() { this.p += 4; return this.v.getUint32(this.p - 4, true); }
  i32() { this.p += 4; return this.v.getInt32(this.p - 4, true); }
  rest() { return { buf: this.v.buffer as ArrayBuffer, at: this.p }; }
  str() { const n = this.u8(); this.p += n; return new TextDecoder().decode(new Uint8Array(this.v.buffer, this.p - n, n)); }
}

/** The files are gzipped on disk, so they stay small on any web server and inside an app. */
export async function fetchPacked(url: string): Promise<ByteReader | null> {
  const res = await fetch(url);
  if (!res.ok || !res.body) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers and proxies unpack gzip on the way
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.length && bytes[0] !== 0x3c ? new ByteReader(bytes.buffer) : null;
  const plain = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
  return new ByteReader(await plain.arrayBuffer());
}

export function decodeRegion(r: ByteReader, i: number, j: number): Region {
  const cx = (i + 0.5) * REGION;
  const cz = (j + 0.5) * REGION;
  const points = (n: number) => {
    const out = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) { out[k * 2] = cx + r.i16() / Q; out[k * 2 + 1] = cz + r.i16() / Q; }
    return out;
  };
  r.u8();
  const names = Array.from({ length: r.u16() }, () => r.str());
  const lines = Array.from({ length: r.u16() }, (): Line => {
    const cls = r.u8();
    const flags = r.u8();
    const width = r.u8() / 4;
    const name = names[r.u16()];
    return { cls, bridge: (flags & 1) !== 0, earth: (flags & 2) !== 0, width, name, pts: points(r.u8()) };
  });
  const tiles = Array.from({ length: PER * PER }, (): Tile => {
    const buildings = Array.from({ length: r.u16() }, (): Building => {
      const k = r.u8();
      const floors = r.u8();
      const pts = points(r.u8());
      const n = pts.length / 2;
      let x = 0;
      let z = 0;
      for (let q = 0; q < n; q++) { x += pts[q * 2] / n; z += pts[q * 2 + 1] / n; }
      let rad = 0;
      for (let q = 0; q < n; q++) rad = Math.max(rad, Math.hypot(pts[q * 2] - x, pts[q * 2 + 1] - z));
      return { kind: k >> 3, style: k & 7, floors, pts, cx: x, cz: z, r: rad };
    });
    const areas = Array.from({ length: r.u8() }, () => ({ kind: r.u8(), tris: points(r.u32()) }));
    return { buildings, areas, trees: points(r.u16()) };
  });
  return { lines, tiles };
}

export const tileIndex = (i: number, j: number) => (((j % PER) + PER) % PER) * PER + (((i % PER) + PER) % PER);
export const regionOfTile = (i: number, j: number): [number, number] => [Math.floor(i / PER), Math.floor(j / PER)];
