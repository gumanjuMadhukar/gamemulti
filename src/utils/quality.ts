export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  label: string;
  dpr: [number, number];
  shadowSize: number;
  shadowRange: number;
  ao: boolean;
  smaa: boolean;
  bloom: boolean;
  pedestrians: number;
  vehicles: number;
  anisotropy: number;
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { label: 'Performance', dpr: [0.6, 0.85], shadowSize: 1024, shadowRange: 32, ao: false, smaa: false, bloom: false, pedestrians: 5, vehicles: 6, anisotropy: 4 },
  medium: { label: 'Balanced', dpr: [0.75, 1], shadowSize: 2048, shadowRange: 48, ao: false, smaa: true, bloom: true, pedestrians: 8, vehicles: 9, anisotropy: 8 },
  high: { label: 'Cinematic', dpr: [1, 1.75], shadowSize: 4096, shadowRange: 70, ao: true, smaa: true, bloom: true, pedestrians: 12, vehicles: 12, anisotropy: 16 }
};

const KEY = 'empire-rule-quality';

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
