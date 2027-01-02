import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { arenaState } from '../utils/arenaState';
import { quickMatrices } from '../utils/matrices';
import { QualityPreset } from '../utils/quality';

/** Live render telemetry, read by the HUD without React re-render overhead */
export const renderStats = {
  drawCalls: 0,
  triangles: 0,
  effectiveDpr: 1,
  frameMs: 0,
  pingMs: -1,
  /** False while shaders are still being built behind the sign-in or loading screen */
  shadersReady: false
};

let tickAt = 0;
let stallAt = -Infinity;
/** Whether the page itself stood still at some point since then, or has only now come back from it */
export const heldUpSince = (t: number) => stallAt > t || performance.now() - tickAt > 200;

/**
 * play: full frame rate. menu: a full-screen panel covers a running game. lobby: the scene is only a
 * backdrop. hidden-ui: an opaque screen covers everything. loading: as hidden-ui, but the world is being set up. A hidden tab always renders nothing.
 */
export type RenderActivity = 'play' | 'menu' | 'lobby' | 'hidden-ui' | 'loading';

// 'menu' stays at 20 fps because the game clamps its step to 50 ms: any slower and the match would
// run in slow motion behind the panel.
const ACTIVITY_FPS: Record<RenderActivity, number> = { play: Infinity, menu: 30, lobby: 60, 'hidden-ui': 2, loading: 30 };
const MAX_STEP_SEC = 0.1;
const SAMPLE_SEC = 1;
const SETTLE_SAMPLES = 2;
const MIN_HOLD_OFF = 4;

/**
 * Owns the frame loop (the Canvas runs with frameloop="never"): caps the frame rate, throttles menus,
 * stops in hidden tabs, and steers resolution inside the preset's range to hold the target rate.
 */
export function RenderPipeline({
  activity,
  fpsCap,
  quality,
  dpr,
  onDpr,
  composed
}: {
  activity: RenderActivity;
  fpsCap: number;
  quality: QualityPreset;
  dpr: number;
  onDpr: (dpr: number) => void;
  /** The picture goes through the film effects instead of straight to the screen */
  composed: boolean;
}) {
  const get = useThree((s) => s.get);
  const live = useRef({ activity, fpsCap, quality, dpr, onDpr, composed });
  live.current = { activity, fpsCap, quality, dpr, onDpr, composed };

  useEffect(() => {
    // Shaders drawn into the film effects differ from those drawn to the screen (no tone mapping, linear colour)
    const offscreen = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    let raf = 0;
    let due = 0;
    let last = 0;
    // Scene time only moves while frames are drawn, so nothing jumps after a pause
    let sceneTime = get().clock.elapsedTime;
    let frames = 0;
    let sampleStart = 0;
    let compiledAt = 0;
    let linked = false;
    let known = -1;
    const uploaded = new WeakSet<THREE.Texture>();
    let waiting: THREE.Texture[] = [];
    /** Pictures not yet in graphics memory. Sending them all in the first frame would stop it for a second. */
    const findTextures = (used: Iterable<THREE.Material>) => {
      const found = new Set<THREE.Texture>();
      for (const m of used) for (const v of Object.values(m)) {
        const t = v as THREE.Texture | null;
        const img = t?.isTexture ? (t.image as { complete?: boolean; width?: number } | undefined) : undefined;
        if (t && img?.width && img.complete !== false && !uploaded.has(t) && !(t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) found.add(t);
      }
      waiting = [...found];
    };
    const standing = (scene: THREE.Scene) => scene.getObjectByName('valley-tiles') || scene.getObjectByName('taumadhi-square-lobby') || scene.children.some((c) => c.name.startsWith('battle-arena-'));
    if (import.meta.env.PROD) get().gl.debug.checkShaderErrors = false; // its log lookup waits for the compiler
    let settle = SETTLE_SAMPLES;
    let slow = 0;
    let steady = 0;
    let holdOff = MIN_HOLD_OFF;
    let sinceRaise = Infinity;
    // Frame rate and resolution before a run of reductions, to see whether they help at all
    let before = { fps: 0, dpr: 0, steps: 0 };
    let leaveIt = 0;
    quickMatrices(get().scene);

    const resetSample = (now: number) => { frames = 0; sampleStart = now; };

    const steerResolution = (fps: number) => {
      const { activity: mode, fpsCap: cap, quality: q, dpr: cur, onDpr: set } = live.current;
      // Shader and model loading stalls say nothing about how fast this scene runs
      if (mode !== 'play') { settle = SETTLE_SAMPLES; return; }
      if (settle > 0) { settle--; return; }
      if (q.dynamic === false) return;
      const target = Math.min(cap, 60);
      const max = maxDpr(q);
      const min = Math.min(q.dpr[0], max);
      sinceRaise++;
      if (leaveIt > 0) { leaveIt--; return; }
      slow = fps < target * 0.9 ? slow + 1 : 0;
      steady = fps > target * 0.95 ? steady + 1 : 0;
      if (slow >= 2 && cur > min) {
        // If the last raise caused this, wait longer before trying that again
        holdOff = sinceRaise < 6 ? Math.min(60, holdOff * 2) : MIN_HOLD_OFF;
        slow = 0;
        if (!before.steps) before = { fps, dpr: cur, steps: 0 };
        if (before.steps >= 3 && fps < before.fps * 1.1) {
          // The processor is the limit, not the picture: a blurry game would run no faster, so give the sharpness back
          const sharp = before.dpr;
          before = { fps: 0, dpr: 0, steps: 0 };
          leaveIt = 45;
          set(sharp);
          return;
        }
        before.steps++;
        set(Math.max(min, Number((cur - 0.15).toFixed(2))));
      } else if (steady >= holdOff && cur < max) {
        steady = 0;
        before.steps = 0;
        sinceRaise = 0;
        set(Math.min(max, Number((cur + 0.1).toFixed(2))));
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const woke = performance.now();
      if (woke - tickAt > 200) stallAt = woke;
      tickAt = woke;
      const { activity: mode, fpsCap: cap } = live.current;
      const fps = Math.min(ACTIVITY_FPS[mode], cap >= 120 ? Infinity : cap);
      if (now < due) return;
      // 3% slack: a 59.9 Hz display must not lose a frame to a 60 fps cap
      const interval = fps === Infinity ? 0 : 970 / fps;
      due = Math.max(due + interval, now);
      if (due - now > interval) due = now + interval;

      const dt = last ? Math.min((now - last) / 1000, MAX_STEP_SEC) : 1 / 60;
      last = now;
      sceneTime += dt;
      const state = get();
      if (mode === 'hidden-ui' || mode === 'loading') {
        // Nobody can see the picture, so use the time to compile shaders in parallel instead of drawing.
        // Drawing would wait for each one in turn and freeze the page.
        const { gl } = state;
        const draw = gl.render;
        gl.render = () => {};
        try { state.advance(sceneTime, true); } finally { gl.render = draw; }
        // Only once the world stands: shaders depend on its lights, so earlier ones would be thrown away
        for (const end = performance.now() + 10; waiting.length && performance.now() < end;) { const t = waiting.pop()!; uploaded.add(t); gl.initTexture(t); }
        if (!waiting.length && now - compiledAt > 300 && (standing(state.scene) || now > 8000)) {
          compiledAt = now;
          const was = gl.getRenderTarget();
          if (live.current.composed) gl.setRenderTarget(offscreen);
          const used = gl.compile(state.scene, state.camera) as unknown as Set<THREE.Material>;
          gl.setRenderTarget(was);
          findTextures(used);
          linked = [...used].every((m) => {
            const p = (gl.properties.get(m) as { currentProgram?: { program?: WebGLProgram; isReady(): boolean } }).currentProgram;
            // One that has been thrown away since has nothing left to wait for
            return !p?.program || p.isReady();
          });
          // Twice the same: nothing is still being added to the world
          renderStats.shadersReady = linked && !waiting.length && used.size === known;
          known = used.size;
        }
        resetSample(now);
        return;
      }
      const t0 = performance.now();
      state.advance(sceneTime, true);
      renderStats.frameMs = renderStats.frameMs * 0.85 + (performance.now() - t0) * 0.15;
      renderStats.drawCalls = state.gl.info.render.calls;
      renderStats.triangles = state.gl.info.render.triangles;
      renderStats.effectiveDpr = state.viewport.dpr;

      frames++;
      const span = (now - sampleStart) / 1000;
      if (span >= SAMPLE_SEC) {
        const measured = frames / span;
        arenaState.fps = Math.round(measured);
        // A long gap is a stall or a resumed tab, not a sustained rate
        if (span < SAMPLE_SEC * 1.5) steerResolution(measured);
        resetSample(now);
      }
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      due = 0;
      resetSample(performance.now());
      raf = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else start();
    };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      offscreen.dispose();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [get]);

  return null;
}

/** Highest pixel ratio a preset may use on this display. Only the player's own setting goes above the display's. */
export function maxDpr(q: QualityPreset) {
  return Math.min((window.devicePixelRatio || 1) * Math.max(1, q.scale ?? 1), q.dpr[1], 2);
}
