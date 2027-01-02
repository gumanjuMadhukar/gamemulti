import { apiUrl } from './server';
import { useEffect } from 'react';
import { getAuthToken } from './apiClient';

// ---- Usage figures: a random id per tab, no IP address, no fingerprint
const sessionId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
const post = (body: object) => {
  const token = getAuthToken();
  return fetch(apiUrl('/api/track.php'), { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }).catch(() => {});
};

/** `fps` returns the current frame rate, or 0 outside a game. Pass a function that never changes. */
export function useHeartbeat(mode: string, quality: string, playing: boolean, fps: () => number) {
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const beat = () => {
      if (document.hidden) return;
      post({ sid: sessionId, mode, quality, build: __BUILD_ID__, device: matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop', fps: playing ? fps() : 0 });
    };
    beat();
    const id = window.setInterval(beat, 60_000);
    return () => window.clearInterval(id);
  }, [mode, quality, playing, fps]);
}

/** Crash reports, so the admin panel shows what breaks for real players. Each error is sent once per visit. */
export function reportErrors() {
  if (!import.meta.env.PROD) return;
  const sent = new Set<string>();
  const send = (error: string, source: string) => {
    // Errors from browser extensions and other sites' scripts arrive without any detail
    if (!error || error === 'Script error.' || sent.size >= 5 || sent.has(error)) return;
    sent.add(error);
    post({ error: error.slice(0, 300), source: source.replace(window.location.origin, '').slice(0, 200), build: __BUILD_ID__ });
  };
  window.addEventListener('error', (e) => send(e.message, `${e.filename || ''}:${e.lineno || 0}:${e.colno || 0}`));
  window.addEventListener('unhandledrejection', (e) => send(String(e.reason?.message || e.reason || ''), String(e.reason?.stack || '').split('\n')[1]?.trim() || 'promise'));
}
