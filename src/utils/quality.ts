export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  label: string;
  /** Range the resolution governor may use; the top is also capped by the display itself. */
  dpr: [number, number];
  /** The player's own resolution setting; above 1 the scene is drawn larger than the screen and scaled down */
  scale?: number;
  /** False keeps the resolution fixed instead of lowering it to hold the frame rate */
  dynamic?: boolean;
  shadowSize: number;
  /** Half-width of the sun's shadow window, in metres around the player. */
  shadowRange: number;
  /** City streets: a sharp shadow map this far around the player, and a wide one behind it redrawn every `ms` */
  cascade?: { near: number; far: number; ms: number };
  /** Shortest gap between shadow redraws for moving soldiers; still scenes redraw far less often. */
  shadowRefreshMs: number;
  dustMotes: number;
  /** Kathmandu Valley: how far the city is drawn, and how far its balconies, wires and lamps are, in metres */
  viewDistance: number;
  detailDistance: number;
  trees: number;
  /** Size of the shared wall textures in pixels */
  citySheet: number;
  /** Film post-processing. City modes only: Battle Arena always renders straight to the screen. */
  post: boolean;
  ao: boolean;
  smaa: boolean;
  bloom: boolean;
  pedestrians: number;
  vehicles: number;
  anisotropy: number;
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { label: 'Performance', dpr: [0.7, 1], shadowSize: 1024, shadowRange: 32, shadowRefreshMs: 66, dustMotes: 40, viewDistance: 380, detailDistance: 70, trees: 500, citySheet: 512, post: false, ao: false, smaa: false, bloom: false, pedestrians: 5, vehicles: 6, anisotropy: 4 },
  medium: { label: 'Balanced', dpr: [0.85, 1.25], shadowSize: 1024, shadowRange: 40, cascade: { near: 28, far: 115, ms: 400 }, shadowRefreshMs: 33, dustMotes: 80, viewDistance: 500, detailDistance: 110, trees: 1100, citySheet: 1024, post: false, ao: false, smaa: true, bloom: true, pedestrians: 8, vehicles: 9, anisotropy: 8 },
  high: { label: 'Cinematic', dpr: [1, 1.5], shadowSize: 2048, shadowRange: 60, cascade: { near: 34, far: 160, ms: 200 }, shadowRefreshMs: 16, dustMotes: 110, viewDistance: 680, detailDistance: 150, trees: 2200, citySheet: 1024, post: true, ao: true, smaa: true, bloom: true, pedestrians: 12, vehicles: 12, anisotropy: 16 }
};

const KEY = 'empire-rule-quality';

/**
 * Settings fixed when the WebGL context is created, so a new preset changes them on the next load.
 * "default" lets the system pick the GPU instead of always waking the discrete one.
 */
export function contextOptions(): {
  antialias: boolean;
  powerPreference: WebGLPowerPreference;
  stencil: boolean;
  preserveDrawingBuffer: boolean;
} {
  return {
    // Phones too: their graphics chips smooth edges inside each tile, which costs them very little
    antialias: savedAa() !== 'off',
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: false
  };
}

const AA_KEY = 'empire-rule-aa';
function savedAa() { try { return localStorage.getItem(AA_KEY); } catch { return null; } }
/** Kept on its own because it has to be known before the picture is created. Returns whether a reload is needed. */
export function saveAa(aa: string) {
  const was = savedAa();
  try { localStorage.setItem(AA_KEY, aa); } catch { /* only for this session */ }
  return (was === 'off') !== (aa === 'off');
}

/** Saved choice first, otherwise a guess from the GPU name (integrated GPUs start on Performance). */
export function initialQuality(): QualityLevel {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    if (/RTX|RX \d{4}|Apple M\d|Arc/i.test(name)) return 'high';
    if (/NVIDIA|GeForce|Radeon RX|Iris Xe/i.test(name)) return 'medium';
  } catch {
    // Storage or WebGL probing blocked: fall through to the safe tier
  }
  return 'low';
}

export function saveQuality(q: QualityLevel) {
  try {
    localStorage.setItem(KEY, q);
  } catch {
    // Private browsing: the choice just lasts for this session
  }
}
