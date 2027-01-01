import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

/** Live render telemetry read cleanly without React re-render overhead */
export const renderStats = {
  drawCalls: 0,
  triangles: 0,
  effectiveDpr: 1,
  tabHidden: false
};

/**
 * Adaptive Dynamic Resolution & Thermal Governor.
 * Monitors rolling frame times and smoothly adjusts `gl.setPixelRatio()` between 0.75x and 1.5x
 * native DPR to sustain a smooth 60 FPS without overheating laptops or draining mobile batteries.
 */
export function RenderPipeline({
  enabled = true,
  targetFps = 60,
  batterySaver = false
}: {
  enabled?: boolean;
  targetFps?: number;
  batterySaver?: boolean;
}) {
  const { gl } = useThree();
  const accumDt = useRef(0);
  const frameCount = useRef(0);
  const curDpr = useRef(Math.min(1.5, Math.max(0.75, window.devicePixelRatio || 1)));

  useEffect(() => {
    const onVis = () => {
      renderStats.tabHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const base = batterySaver ? 0.75 : Math.min(1.5, window.devicePixelRatio || 1);
    curDpr.current = base;
    gl.setPixelRatio(base);
    renderStats.effectiveDpr = base;
  }, [gl, batterySaver]);

  useFrame((_, rawDt) => {
    if (renderStats.tabHidden) return;
    renderStats.drawCalls = gl.info.render.calls;
    renderStats.triangles = gl.info.render.triangles;

    if (!enabled) return;
    accumDt.current += Math.min(rawDt, 0.1);
    frameCount.current += 1;

    if (accumDt.current >= 0.9) {
      const avgMs = (accumDt.current / frameCount.current) * 1000;
      const budgetMs = 1000 / Math.max(30, targetFps);
      const maxDpr = batterySaver ? 0.95 : Math.min(1.5, window.devicePixelRatio || 1);

      let next = curDpr.current;
      if (avgMs > budgetMs * 1.18 && next > 0.75) next = Math.max(0.75, Number((next - 0.1).toFixed(2)));
      else if (avgMs < budgetMs * 0.76 && next < maxDpr) next = Math.min(maxDpr, Number((next + 0.08).toFixed(2)));

      if (next !== curDpr.current) {
        curDpr.current = next;
        gl.setPixelRatio(next);
        renderStats.effectiveDpr = next;
      }
      accumDt.current = 0;
      frameCount.current = 0;
    }
  });

  return null;
}
