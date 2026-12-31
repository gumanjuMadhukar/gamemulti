import * as THREE from 'three';

/** Deterministic random so every player sees the same city */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export type FacadeStyle = 'newari' | 'stucco' | 'painted' | 'concrete';
export interface FacadeMaps { map: THREE.Texture; bump: THREE.Texture; glow: THREE.Texture }

const SIGNS = [
  ['हिमाल किराना', '#7c1f1a'], ['Everest Trekking', '#1c3d5a'], ['नेवा: खाजा घर', '#3d2a14'], ['Thanka Art House', '#5a3a10'],
  ['Mobile & Repair', '#24303c'], ['काठमाडौं फेन्सी', '#4b1d3f'], ['Pashmina Store', '#16423c'], ['औषधि पसल', '#1b5139']
];

/**
 * One facade sheet: 4 bays wide by 4 floors tall. The bottom row is shopfronts, the other three are
 * upper floors. Colour, relief and lit-window sheets are painted together so they always line up.
 */
export function facadeSheet(style: FacadeStyle, brick: CanvasImageSource, seed: number): FacadeMaps {
  const S = 1024;
  const F = S / 4;
  const [cc, c] = canvas(S, S);
  const [bc, b] = canvas(S, S);
  const [gc, g] = canvas(S, S);
  const r = rng(seed);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, S, S);
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);

  const wall = { newari: '#8d4a36', stucco: '#d9d2c4', painted: '#c9b48a', concrete: '#a3a09a' }[style];
  const trim = { newari: '#2c1a10', stucco: '#6e675c', painted: '#54402b', concrete: '#4a4a4a' }[style];
  c.fillStyle = wall;
  c.fillRect(0, 0, S, S);
  if (style === 'newari') {
    const n = 7;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c.drawImage(brick, (i * S) / n, (j * S) / n, S / n + 1, S / n + 1);
    c.fillStyle = 'rgba(92,48,34,0.25)';
    c.fillRect(0, 0, S, S);
  }
  // Fine grain, then rain streaks and damp near floor lines
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = r() > 0.5 ? `rgba(0,0,0,${r() * 0.07})` : `rgba(255,255,255,${r() * 0.06})`;
    c.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3);
  }
  for (let i = 0; i < 90; i++) {
    const x = r() * S;
    const y = Math.floor(r() * 4) * F;
    const len = 30 + r() * 150;
    const grd = c.createLinearGradient(0, y, 0, y + len);
    grd.addColorStop(0, `rgba(42,36,30,${0.08 + r() * 0.16})`);
    grd.addColorStop(1, 'rgba(42,36,30,0)');
    c.fillStyle = grd;
    c.fillRect(x, y, 2 + r() * 16, len);
  }

  const box = (x: number, y: number, w: number, h: number, col: string, height: number) => {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
    b.fillStyle = `rgb(${height},${height},${height})`;
    b.fillRect(x, y, w, h);
  };
  const shade = (x: number, y: number, w: number, h: number, a: number) => {
    const grd = c.createLinearGradient(0, y, 0, y + h);
    grd.addColorStop(0, `rgba(0,0,0,${a})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grd;
    c.fillRect(x, y, w, h);
  };

  for (let floor = 0; floor < 3; floor++) {
    const y0 = floor * F;
    for (let bay = 0; bay < 4; bay++) {
      const wide = style === 'newari' ? 104 : 116;
      const tall = style === 'newari' ? 138 : 128;
      const x = bay * F + (F - wide) / 2;
      const y = y0 + 62;
      box(x - 12, y - 12, wide + 24, tall + 20, trim, 170);
      if (style === 'newari') {
        // Projecting carved lintel and sill typical of a Newari tikijhya
        box(x - 30, y - 20, wide + 60, 11, '#24140c', 215);
        box(x - 26, y + tall + 6, wide + 52, 13, '#24140c', 215);
      } else {
        box(x - 18, y + tall + 6, wide + 36, 9, '#8f897e', 210);
      }
      const glass = c.createLinearGradient(x, y, x + wide, y + tall);
      glass.addColorStop(0, '#46555e');
      glass.addColorStop(0.5, '#1d262c');
      glass.addColorStop(1, '#0f1417');
      box(x, y, wide, tall, '#111', 60);
      c.fillStyle = glass;
      c.fillRect(x, y, wide, tall);
      const curtain = r();
      if (curtain > 0.45) {
        c.fillStyle = ['rgba(171,150,120,.55)', 'rgba(120,70,60,.5)', 'rgba(150,160,160,.45)'][Math.floor(r() * 3)];
        c.fillRect(x, y, wide * (0.2 + r() * 0.2), tall);
        c.fillRect(x + wide * 0.76, y, wide * 0.24, tall);
      }
      if (r() > 0.42) {
        const lg = g.createLinearGradient(0, y, 0, y + tall);
        lg.addColorStop(0, '#ffc47a');
        lg.addColorStop(1, '#8a5524');
        g.fillStyle = lg;
        g.globalAlpha = 0.45 + r() * 0.5;
        g.fillRect(x, y, wide, tall);
        g.globalAlpha = 1;
      }
      const bar = (bx: number, by: number, bw: number, bh: number) => {
        box(bx, by, bw, bh, trim, 150);
        g.fillStyle = '#000';
        g.fillRect(bx, by, bw, bh);
      };
      if (style === 'newari') {
        // Lattice screen
        for (let k = 1; k < 9; k++) bar(x + (k * wide) / 9, y, 3, tall);
        for (let k = 1; k < 11; k++) bar(x, y + (k * tall) / 11, wide, 3);
        bar(x + wide / 2 - 5, y, 10, tall);
      } else {
        bar(x + wide / 2 - 3, y, 6, tall);
        bar(x, y + tall * 0.3, wide, 5);
        // Security grille
        for (let k = 1; k < 8; k++) box(x + (k * wide) / 8, y, 1.5, tall, 'rgba(20,20,20,.8)', 120);
      }
      shade(x, y, wide, 34, 0.7);
      shade(x - 18, y + tall + 18, wide + 36, 30, 0.35);
    }
    shade(0, y0, S, 26, 0.45);
    box(0, y0 + F - 9, S, 9, style === 'newari' ? '#3a2115' : '#8d877c', 200);
  }

  const y0 = 3 * F;
  for (let bay = 0; bay < 4; bay++) {
    const x = bay * F + 18;
    const w = F - 36;
    const [name, col] = SIGNS[Math.floor(r() * SIGNS.length)];
    box(x - 8, y0 + 40, w + 16, F - 40, trim, 160);
    box(x - 8, y0 + 14, w + 16, 40, col, 225);
    c.fillStyle = 'rgba(244,236,218,.92)';
    c.font = '600 23px Mukta, "Nirmala UI", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(name, x + w / 2, y0 + 35, w - 10);
    if (r() > 0.45) {
      box(x, y0 + 60, w, F - 62, '#0d0b0a', 40);
      const stock = ['#6d5238', '#7a2f28', '#2f5361', '#98804d', '#56603c', '#8a8378'];
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 15; k++) {
          const hh = 14 + r() * 18;
          c.fillStyle = stock[Math.floor(r() * stock.length)];
          c.globalAlpha = 0.75;
          c.fillRect(x + 8 + k * 13.5, y0 + 104 + row * 38 - hh, 11, hh);
        }
        c.globalAlpha = 1;
        c.fillStyle = '#35261a';
        c.fillRect(x, y0 + 104 + row * 38, w, 4);
      }
      g.fillStyle = 'rgba(255,188,112,.75)';
      g.fillRect(x, y0 + 60, w, F - 64);
      shade(x, y0 + 60, w, 90, 0.75);
    } else {
      const sh = ['#5f6b70', '#4c5a4d', '#6d5a48', '#58616e'][Math.floor(r() * 4)];
      box(x, y0 + 60, w, F - 62, sh, 90);
      for (let sy = y0 + 62; sy < S; sy += 8) {
        box(x, sy, w, 2, 'rgba(0,0,0,.35)', 60);
        box(x, sy + 3, w, 2, 'rgba(255,255,255,.08)', 130);
      }
      shade(x, y0 + 60, w, 40, 0.6);
    }
  }
  // Splash-back grime where the wall meets the street
  const grime = c.createLinearGradient(0, S - 60, 0, S);
  grime.addColorStop(0, 'rgba(38,32,26,0)');
  grime.addColorStop(1, 'rgba(38,32,26,.65)');
  c.fillStyle = grime;
  c.fillRect(0, S - 60, S, 60);

  return { map: toTexture(cc), bump: toTexture(bc, false), glow: toTexture(gc) };
}

/** Overlapping clay jhingati roof tiles */
export function roofTileTexture() {
  const [cv, c] = canvas(256, 256);
  const r = rng(77);
  c.fillStyle = '#43281c';
  c.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    for (let k = -1; k < 9; k++) {
      const x = k * 32 + (row % 2) * 16;
      const y = row * 32;
      const v = 0.75 + r() * 0.5;
      const grd = c.createLinearGradient(0, y, 0, y + 32);
      grd.addColorStop(0, `rgb(${52 * v},${32 * v},${24 * v})`);
      grd.addColorStop(1, `rgb(${134 * v},${82 * v},${58 * v})`);
      c.fillStyle = grd;
      c.fillRect(x + 1, y, 30, 30);
      if (r() > 0.8) {
        c.fillStyle = 'rgba(92,100,58,.35)';
        c.fillRect(x + 1, y + 12, 30, 18);
      }
    }
  }
  return toTexture(cv);
}

/** Dark, aged sal wood */
export function woodTexture() {
  const [cv, c] = canvas(256, 256);
  const r = rng(31);
  c.fillStyle = '#8a7362';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    c.fillStyle = r() > 0.5 ? `rgba(20,10,5,${r() * 0.3})` : `rgba(255,225,190,${r() * 0.14})`;
    c.fillRect(r() * 256, 0, 0.6 + r() * 2.4, 256);
  }
  return toTexture(cv);
}

/** Alpha-cut cluster of leaves for foliage cards */
export function leafTexture() {
  const [cv, c] = canvas(256, 256);
  const r = rng(19);
  c.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 112;
    const l = 0.45 + r() * 0.75;
    c.save();
    c.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
    c.rotate(r() * Math.PI * 2);
    c.fillStyle = `rgb(${78 * l},${104 * l},${46 * l})`;
    c.beginPath();
    c.ellipse(0, 0, 9 + r() * 5, 3.5 + r() * 2.5, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  return toTexture(cv);
}

/** Printed bazaar banner */
export function bannerTexture(ne: string, en: string, bg: string) {
  const [cv, c] = canvas(512, 128);
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 128);
  c.strokeStyle = 'rgba(240,220,170,.8)';
  c.lineWidth = 3;
  c.strokeRect(9, 9, 494, 110);
  c.fillStyle = '#f3e8cd';
  c.textAlign = 'center';
  c.font = '700 50px Mukta, "Nirmala UI", sans-serif';
  c.fillText(ne, 256, 66, 470);
  c.font = '500 24px Mukta, sans-serif';
  c.fillText(en, 256, 102, 470);
  return toTexture(cv);
}
