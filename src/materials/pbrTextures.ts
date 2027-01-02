import * as THREE from 'three';
import { rng } from '../utils/textures';

/**
 * Procedural PBR texture sheets: painted once at startup, tileable, mipmapped, 512px at most.
 * Sheets that get tinted per building or prop (stucco, sand, planks, steel) are painted pale and
 * near-neutral, so the material colour multiplies in without turning muddy.
 */
export interface PbrMapSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  /** Only where roughness really varies; an even surface uses the material's scalar and saves a fetch. */
  roughnessMap?: THREE.CanvasTexture;
}

export interface SharedPbrLibrary {
  asphalt: PbrMapSet;
  sand: PbrMapSet;
  stucco: PbrMapSet;
  rustMetal: PbrMapSet;
  corrugated: PbrMapSet;
  planks: PbrMapSet;
  woodCrate: PbrMapSet;
}

const SIZE = 512;
const MAX_ANISOTROPY = 4;
type RGB = [number, number, number];
type Ctx = CanvasRenderingContext2D;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function makeCanvas(size: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = MAX_ANISOTROPY;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Tileable fractal noise in 0..1; every octave's lattice wraps at the sheet edge. */
function fractal(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  const r = rng(seed);
  let amp = 0.5;
  let total = 0;
  for (let o = 0, n = cells; o < octaves && n <= size; o++, n *= 2, amp *= 0.5) {
    const lattice = Float32Array.from({ length: n * n }, r);
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * n;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const wy = fy * fy * (3 - 2 * fy);
      const row0 = y0 * n;
      const row1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * n;
        const x0 = Math.floor(gx);
        const x1 = (x0 + 1) % n;
        const fx = gx - x0;
        const wx = fx * fx * (3 - 2 * fx);
        const top = lattice[row0 + x0] + (lattice[row0 + x1] - lattice[row0 + x0]) * wx;
        const bottom = lattice[row1 + x0] + (lattice[row1 + x1] - lattice[row1 + x0]) * wx;
        out[y * size + x] += (top + (bottom - top) * wy) * amp;
      }
    }
    total += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

interface Texel { rgb: RGB; height: number; rough: number }

/** Paint albedo, height and (optionally) roughness together so their details always line up. */
function paint(
  size: number,
  withRough: boolean,
  shade: (x: number, y: number, i: number, out: Texel) => void,
  overlay?: (albedo: Ctx, bump: Ctx, rough: Ctx | null) => void
): PbrMapSet {
  const [ac, ax] = makeCanvas(size);
  const [bc, bx] = makeCanvas(size);
  const [rc, rx] = withRough ? makeCanvas(size) : [null, null];
  const a = ax.createImageData(size, size);
  const b = bx.createImageData(size, size);
  const ro = rx ? rx.createImageData(size, size) : null;
  const t: Texel = { rgb: [0, 0, 0], height: 0.5, rough: 1 };
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      shade(x, y, i, t);
      const p = i * 4;
      a.data[p] = t.rgb[0];
      a.data[p + 1] = t.rgb[1];
      a.data[p + 2] = t.rgb[2];
      b.data[p] = b.data[p + 1] = b.data[p + 2] = t.height * 255;
      a.data[p + 3] = b.data[p + 3] = 255;
      if (ro) {
        ro.data[p] = ro.data[p + 1] = ro.data[p + 2] = t.rough * 255;
        ro.data[p + 3] = 255;
      }
    }
  }
  ax.putImageData(a, 0, 0);
  bx.putImageData(b, 0, 0);
  if (rx && ro) rx.putImageData(ro, 0, 0);
  overlay?.(ax, bx, rx);
  const set: PbrMapSet = { map: toTexture(ac, true), bumpMap: toTexture(bc, false) };
  if (rc) set.roughnessMap = toTexture(rc, false);
  return set;
}

function mixInto(out: RGB, a: RGB, b: RGB, k: number) {
  out[0] = a[0] + (b[0] - a[0]) * k;
  out[1] = a[1] + (b[1] - a[1]) * k;
  out[2] = a[2] + (b[2] - a[2]) * k;
}

function scaleRgb(c: RGB, k: number) {
  c[0] *= k;
  c[1] *= k;
  c[2] *= k;
}

/** Draw something at all nine wrapped offsets so it crosses the sheet edge without a seam. */
function wrapped(ctx: Ctx, size: number, draw: () => void) {
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      ctx.save();
      ctx.translate(ox * size, oy * size);
      draw();
      ctx.restore();
    }
  }
}

function cracks(albedo: Ctx, bump: Ctx, size: number, count: number, seed: number, ink: string, width: number) {
  const r = rng(seed);
  for (let c = 0; c < count; c++) {
    const pts: [number, number][] = [[r() * size, r() * size]];
    let heading = r() * Math.PI * 2;
    const steps = 7 + Math.floor(r() * 9);
    for (let s = 0; s < steps; s++) {
      heading += (r() - 0.5) * 1.5;
      const [px, py] = pts[pts.length - 1];
      const len = 6 + r() * 16;
      pts.push([px + Math.cos(heading) * len, py + Math.sin(heading) * len]);
    }
    for (const [ctx, style, w] of [[albedo, ink, width], [bump, 'rgba(0,0,0,0.7)', width * 1.3]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.lineJoin = 'round';
      wrapped(ctx, size, () => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      });
    }
  }
}

/** Road sheet: U runs across the carriageway, V along it (one sheet = 12 m of road). */
function makeAsphalt(soft: Float32Array, fine: Float32Array): PbrMapSet {
  const r = rng(41);
  const sand: RGB = [176, 156, 124];
  return paint(SIZE, true, (x, _y, i, t) => {
    const u = x / SIZE;
    const grain = r();
    // Two wheel paths per lane, polished darker and smoother
    let wear = 0;
    for (const path of [0.18, 0.34, 0.66, 0.82]) wear = Math.max(wear, 1 - smooth(0.015, 0.06, Math.abs(u - path)));
    wear *= 0.55 + soft[i] * 0.6;
    const v = 84 + (soft[i] - 0.5) * 34 + (fine[i] - 0.5) * 30 + (grain - 0.5) * 26 - wear * 17;
    t.rgb[0] = v * 1.01;
    t.rgb[1] = v;
    t.rgb[2] = v * 0.965;
    // Wind-blown sand collects along both edges in ragged tongues
    const edge = Math.min(u, 1 - u);
    const drift = smooth(0.19, 0.02, edge + (soft[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.08);
    mixInto(t.rgb, t.rgb, sand, drift * 0.85);
    t.height = clamp01(0.5 + (grain - 0.5) * 0.3 * (1 - drift) + (fine[i] - 0.5) * 0.3);
    t.rough = 0.94 - wear * 0.06;
  }, (a, b) => {
    cracks(a, b, SIZE, 9, 43, 'rgba(26,24,22,0.6)', 1.3);
    // Dashed centre line, scuffed back to bare aggregate
    const chip = rng(47);
    for (let y = 40; y < SIZE; y += 256) {
      for (let py = 0; py < 128; py++) {
        for (let px = -4; px <= 4; px++) {
          if (chip() < 0.36) continue;
          a.fillStyle = `rgba(206,190,146,${0.35 + chip() * 0.4})`;
          a.fillRect(SIZE / 2 + px, y + py, 1, 1);
        }
      }
    }
  });
}

/** Pale wind-rippled ground, tinted by each map's ground colour (one sheet = 6 m). */
function makeSand(soft: Float32Array, fine: Float32Array): PbrMapSet {
  const r = rng(53);
  const low: RGB = [204, 186, 160];
  const high: RGB = [250, 242, 226];
  return paint(SIZE, false, (x, y, i, t) => {
    const phase = (y / SIZE) * 22 + (soft[i] - 0.5) * 7 + Math.sin((x / SIZE) * Math.PI * 2) * 0.35;
    const ripple = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
    const strength = smooth(0.4, 0.62, soft[(i + SIZE * 131) % soft.length]);
    const grain = r();
    mixInto(t.rgb, low, high, clamp01(0.5 + (soft[i] - 0.5) * 1.1 + (ripple - 0.5) * 0.2 * strength + (fine[i] - 0.5) * 0.5));
    scaleRgb(t.rgb, 0.94 + grain * 0.1);
    t.height = clamp01(0.42 + (ripple - 0.5) * 0.34 * strength + (fine[i] - 0.5) * 0.4 + grain * 0.06);
  }, (a, b) => {
    for (let n = 0; n < 190; n++) {
      const [x, y, s] = [r() * SIZE, r() * SIZE, 0.8 + r() * r() * 3.4];
      const tone = 130 + r() * 80;
      const angle = r() * 3;
      wrapped(a, SIZE, () => {
        a.fillStyle = 'rgba(70,54,38,0.35)';
        a.beginPath(); a.ellipse(x + s * 0.5, y + s * 0.6, s * 1.15, s * 0.9, angle, 0, 7); a.fill();
        a.fillStyle = `rgb(${tone},${tone * 0.93},${tone * 0.84})`;
        a.beginPath(); a.ellipse(x, y, s, s * 0.75, angle, 0, 7); a.fill();
      });
      wrapped(b, SIZE, () => {
        b.fillStyle = 'rgba(255,255,255,0.75)';
        b.beginPath(); b.ellipse(x, y, s, s * 0.75, angle, 0, 7); b.fill();
      });
    }
  });
}

/** Two storeys of plaster (one sheet = 6.3 m): grime and contact darkening rise from the base. */
const STUCCO_SPAN = 6.3;
function makeStucco(soft: Float32Array, fine: Float32Array): PbrMapSet {
  const r = rng(61);
  const px = (m: number) => (m / STUCCO_SPAN) * SIZE;
  const plaster: RGB = [236, 229, 216];
  const concrete: RGB = [190, 185, 176];
  const grime: RGB = [122, 100, 76];
  const set = paint(SIZE, false, (x, y, i, t) => {
    const up = 1 - y / SIZE; // 0 at street level, 1 at the top of the sheet
    const grain = r();
    const blotch = soft[i];
    mixInto(t.rgb, plaster, grime, smooth(0.5, 0.8, blotch) * 0.26);
    // Peeled patches expose rough concrete; a thin dark lip makes them read as chipped
    const peelField = soft[(i + SIZE * 211 + 97) % soft.length] + (fine[i] - 0.5) * 0.14;
    const peel = smooth(0.69, 0.71, peelField);
    const lip = smooth(0.67, 0.69, peelField) * (1 - peel);
    mixInto(t.rgb, t.rgb, concrete, peel * 0.85);
    // Rain streaks: noise sampled almost constant in height
    const streak = soft[((y >> 4) * SIZE + ((x * 3) % SIZE)) % soft.length];
    const base = smooth(0.21 + (blotch - 0.5) * 0.2, 0, up);
    mixInto(t.rgb, t.rgb, grime, clamp01(base * 0.62 + smooth(0.58, 0.8, streak) * 0.16));
    scaleRgb(t.rgb, (0.95 + grain * 0.08) * (1 - lip * 0.3) * (1 - smooth(0.07, 0, up) * 0.28));
    t.height = clamp01(0.62 + (fine[i] - 0.5) * 0.3 + (grain - 0.5) * 0.1 - peel * 0.26);
  }, (a, b) => {
    cracks(a, b, SIZE, 5, 67, 'rgba(68,56,44,0.36)', 0.9);
    // Subtle plaster weathering streaks & minor mortar wear (no polka-dot bullet speckles!)
    for (let n = 0; n < 6; n++) {
      const x = r() * SIZE;
      const w = 10 + r() * 24;
      wrapped(a, SIZE, () => {
        a.fillStyle = 'rgba(110,96,78,0.12)';
        a.fillRect(x, 0, w, SIZE);
      });
    }
  });
  // Mirrored upwards, so the street-level grime does not start again at roof height
  set.map.wrapT = set.bumpMap.wrapT = THREE.MirroredRepeatWrapping;
  return set;
}

/** Oxidised iron for railings, brackets, AC housings and barrels. */
function makeRustMetal(soft: Float32Array, fine: Float32Array): PbrMapSet {
  const S = 256;
  const r = rng(71);
  const iron: RGB = [84, 80, 76];
  const rustDark: RGB = [92, 54, 34];
  const rustLight: RGB = [158, 94, 54];
  return paint(S, true, (x, y, i, t) => {
    const n = y * 2 * SIZE + x * 2;
    const rust = smooth(0.43, 0.6, soft[n] * 0.65 + fine[n] * 0.35);
    const grain = r();
    mixInto(t.rgb, rustDark, rustLight, clamp01(fine[n] * 1.4 - 0.2));
    mixInto(t.rgb, iron, t.rgb, rust);
    scaleRgb(t.rgb, 0.88 + grain * 0.22);
    t.height = clamp01(0.45 + rust * (fine[n] - 0.3) * 0.7 + grain * 0.05);
    t.rough = 0.48 + rust * 0.44;
  });
}

/** Pale painted corrugated sheet with rust bleeding from its ribs, tinted per container. */
function makeCorrugated(soft: Float32Array, fine: Float32Array): PbrMapSet {
  const S = 256;
  const r = rng(73);
  const paintCol: RGB = [226, 224, 218];
  const rustCol: RGB = [142, 88, 56];
  return paint(S, true, (x, y, _i, t) => {
    const n = y * 2 * SIZE + x * 2;
    const rib = 0.5 + 0.5 * Math.sin((x / S) * Math.PI * 2 * 9);
    const profile = smooth(0.2, 0.8, rib);
    const rust = smooth(0.56, 0.7, soft[n] * 0.6 + fine[n] * 0.4 + (1 - y / S < 0.1 ? 0.06 : 0));
    mixInto(t.rgb, paintCol, rustCol, rust * 0.85);
    scaleRgb(t.rgb, (0.74 + profile * 0.26) * (0.95 + r() * 0.08));
    t.height = profile;
    t.rough = 0.62 + rust * 0.3;
  });
}

/** Pale weathered boards, four to a sheet. */
function shadeBoards(size: number, seed: number, soft: Float32Array, fine: Float32Array) {
  const r = rng(seed);
  const tones = Array.from({ length: 4 }, () => 0.84 + r() * 0.16);
  const pale: RGB = [226, 206, 176];
  const dark: RGB = [140, 112, 84];
  const board = size / 4;
  const k = SIZE / size;
  return (x: number, y: number, _i: number, t: Texel) => {
    const row = Math.floor(y / board);
    const inBoard = (y % board) / board;
    // Grain: noise stretched along the board, offset so neighbours differ
    const gx = (Math.floor((x * k) / 8) + row * 61) % SIZE;
    const gy = (y * k * 3 + Math.floor(soft[y * k * SIZE + x * k] * 14)) % SIZE;
    const grain = fine[gy * SIZE + gx];
    mixInto(t.rgb, dark, pale, clamp01(0.55 + (grain - 0.5) * 1.5 + (soft[y * k * SIZE + x * k] - 0.5) * 0.5));
    const gap = smooth(0.045, 0.015, Math.min(inBoard, 1 - inBoard));
    scaleRgb(t.rgb, tones[row] * (1 - gap * 0.72));
    t.height = clamp01(0.62 + (grain - 0.5) * 0.45 - gap * 0.6);
  };
}

function makePlanks(soft: Float32Array, fine: Float32Array): PbrMapSet {
  return paint(256, false, shadeBoards(256, 79, soft, fine));
}

/** One face of a military supply crate: boards, raised frame, dirty corners and steel brackets. */
function makeWoodCrate(soft: Float32Array, fine: Float32Array): PbrMapSet {
  const S = SIZE;
  const F = 52; // frame width
  const r = rng(89);
  const boards = shadeBoards(S, 83, soft, fine);
  return paint(S, false, (x, y, i, t) => {
    boards(x, y, i, t);
    const edge = Math.min(x, y, S - 1 - x, S - 1 - y);
    if (edge < F) {
      const upright = Math.min(x, S - 1 - x) < Math.min(y, S - 1 - y);
      const grain = fine[upright ? ((x * 3) % S) * S + (y >> 3) : ((y * 3) % S) * S + (x >> 3)];
      const v = 0.72 + (grain - 0.5) * 0.7;
      t.rgb[0] = 214 * v;
      t.rgb[1] = 190 * v;
      t.rgb[2] = 156 * v;
      t.height = clamp01(0.92 + (grain - 0.5) * 0.2);
    } else {
      // Recessed boards: shadow under the frame, painted in rather than computed
      t.height *= 0.55;
      scaleRgb(t.rgb, 0.62 + 0.38 * smooth(F, F + 26, edge));
    }
    const corner = Math.hypot(Math.min(x, S - x), Math.min(y, S - y)) / S;
    scaleRgb(t.rgb, 0.7 + 0.3 * smooth(0.02, 0.24, corner + (soft[i] - 0.5) * 0.14));
  }, (a, b) => {
    a.fillStyle = 'rgba(46,40,30,0.72)';
    a.textAlign = 'center';
    a.font = '700 50px "Arial Narrow", Arial, sans-serif';
    a.fillText('SUPPLY', S / 2, S / 2 - 8);
    a.font = '700 30px "Arial Narrow", Arial, sans-serif';
    a.fillText('LOT 27-B', S / 2, S / 2 + 34);
    // Scuff the stencil so it reads as old paint
    for (let n = 0; n < 420; n++) {
      a.fillStyle = `rgba(206,182,148,${r() * 0.5})`;
      a.fillRect(130 + r() * 252, 196 + r() * 100, 1 + r() * 7, 1);
    }
    const arm = 104;
    const band = 30;
    for (const [cx, cy, dx, dy] of [[0, 0, 1, 1], [S, 0, -1, 1], [0, S, 1, -1], [S, S, -1, -1]]) {
      for (const ctx of [a, b]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(dx, dy);
        ctx.fillStyle = ctx === a ? '#5b544b' : '#ffffff';
        ctx.fillRect(0, 0, arm, band);
        ctx.fillRect(0, 0, band, arm);
        if (ctx === a) {
          ctx.fillStyle = 'rgba(128,74,42,0.35)';
          for (let n = 0; n < 40; n++) ctx.fillRect(r() * arm, r() * band, 3 + r() * 9, 2 + r() * 4);
        }
        ctx.fillStyle = ctx === a ? '#2b2723' : '#707070';
        for (const [bx, by] of [[16, 15], [52, 15], [88, 15], [15, 52], [15, 88]]) {
          ctx.beginPath(); ctx.arc(bx, by, 4.5, 0, 7); ctx.fill();
        }
        ctx.restore();
      }
    }
  });
}

/**
 * Replaces the painted sheets with photographs once they have arrived. Each photograph is brought to the
 * average colour of the sheet it replaces, so every tint chosen for the maps still fits.
 */
function photograph(lib: SharedPbrLibrary) {
  const sheets: [PbrMapSet, string][] = [[lib.asphalt, 'asphalt'], [lib.sand, 'sand'], [lib.stucco, 'stucco'], [lib.rustMetal, 'rust'], [lib.corrugated, 'corrugated'], [lib.planks, 'planks']];
  const mean = (d: Uint8ClampedArray) => { const m = [0, 0, 0]; for (let i = 0; i < d.length; i += 64) for (let k = 0; k < 3; k++) m[k] += d[i + k]; return m.map((v) => v / (d.length / 64)); };
  for (const [set, name] of sheets) {
    for (const kind of ['d', 'h'] as const) {
      const tex = (kind === 'd' ? set.map : set.bumpMap) as THREE.Texture | undefined;
      if (!tex) continue;
      new THREE.ImageLoader().load(`/assets/arena/surfaces/${name}_${kind}.jpg`, (img) => {
        const old = tex.image as HTMLCanvasElement;
        const [c, x] = makeCanvas(1024);
        x.drawImage(img, 0, 0, 1024, 1024);
        if (kind === 'd') {
          const p = x.getImageData(0, 0, 1024, 1024), have = mean(p.data), want = mean((old.getContext('2d') as Ctx).getImageData(0, 0, old.width, old.width).data);
          const g = want.map((v, k) => v / Math.max(8, have[k]));
          for (let i = 0; i < p.data.length; i += 4) for (let k = 0; k < 3; k++) p.data[i + k] *= g[k];
          x.putImageData(p, 0, 0);
        }
        // The old sheet was smaller, and a texture on the card cannot change size in place
        tex.dispose();
        tex.image = c;
        tex.needsUpdate = true;
      });
    }
  }
}

let cached: SharedPbrLibrary | null = null;

/** The one shared texture library; the first call paints it, every later call reuses it. */
export function getSharedPbrLibrary(): SharedPbrLibrary {
  if (cached) return cached;
  const soft = fractal(SIZE, 4, 6, 11);
  const fine = fractal(SIZE, 32, 4, 23);
  cached = {
    asphalt: makeAsphalt(soft, fine),
    sand: makeSand(soft, fine),
    stucco: makeStucco(soft, fine),
    rustMetal: makeRustMetal(soft, fine),
    corrugated: makeCorrugated(soft, fine),
    planks: makePlanks(soft, fine),
    woodCrate: makeWoodCrate(soft, fine)
  };
  photograph(cached);
  return cached;
}
