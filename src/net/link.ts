import { useSyncExternalStore } from 'react';
import { nodeUrl } from './server';

/** How the connection to the game server is doing, for the warnings on screen. */
export type LinkMode = 'idle' | 'online' | 'reconnecting' | 'solo';
export type LinkHealth = 'good' | 'slow' | 'unstable' | 'stalled';
export interface Link {
  mode: LinkMode;
  health: LinkHealth;
  /** Typical round trip in ms, or -1 when unknown */
  ping: number;
  /** When the next attempt to reconnect starts, in performance.now() ms */
  retryAt: number;
  /** Whether the server answers at all; null until it has been asked */
  reachable: boolean | null;
}

let link: Link = { mode: 'idle', health: 'good', ping: -1, retryAt: 0, reachable: null };
const subs = new Set<() => void>();
export function setLink(next: Partial<Link>) {
  if ((Object.keys(next) as (keyof Link)[]).every((k) => link[k] === next[k])) return;
  link = { ...link, ...next };
  subs.forEach((f) => f());
}
const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const now = () => link;
export const useLink = () => useSyncExternalStore(watch, now);

const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Judges a connection from its round trips. Loading hitches also delay answers, so one bad answer is not enough. */
export class Pulse {
  private trips: number[] = [];
  private bad = 0;
  private heard = performance.now();
  /** heldUp: this device was busy meanwhile, so the time says nothing about the network, only that the server answers */
  trip(ms: number, heldUp = false) {
    this.heard = performance.now();
    if (heldUp) return;
    this.trips.push(ms);
    if (this.trips.length > 6) this.trips.shift();
  }
  /** After the tab slept: silence while nobody was asking means nothing */
  wake() { this.heard = performance.now(); this.trips = []; this.bad = 0; }
  get silence() { return performance.now() - this.heard; }
  get ping() { return this.trips.length ? Math.max(1, Math.round(median(this.trips))) : -1; }
  /** Call about once a second */
  judge(): LinkHealth {
    if (this.silence > 5000) return 'stalled';
    const p = this.ping;
    const swing = this.trips.length > 3 ? this.trips.reduce((n, t) => n + Math.abs(t - p), 0) / this.trips.length : 0;
    const now: LinkHealth = swing > 120 ? 'unstable' : p > 220 ? 'slow' : 'good';
    this.bad = now === 'good' ? Math.max(0, this.bad - 1) : Math.min(5, this.bad + 1);
    return this.bad >= 3 ? (now === 'good' ? 'unstable' : now) : 'good';
  }
}

/** Asks the server itself, never the browser's saved copy, whether it is running */
export async function askServer() {
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), 5000);
  let ok = false;
  try {
    const url = nodeUrl('/api/health');
    const r = await fetch(url, { cache: 'no-store', signal: stop.signal, mode: url.startsWith('/') ? 'same-origin' : 'no-cors' });
    // A proxy that answers for a server that is down says 500 or more
    ok = r.type === 'opaque' || r.status < 500;
  } catch { /* not reachable */ }
  window.clearTimeout(timer);
  setLink({ reachable: ok });
}
