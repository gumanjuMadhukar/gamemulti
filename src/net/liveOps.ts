import { apiUrl, IS_APP } from './server';
import { useEffect, useState } from 'react';
import { GameReleaseConfig } from '../types';

/** What the admin panel controls from outside: which modes are open, banners, and required updates. */
export interface LiveOps { releases: GameReleaseConfig[]; newBuild: boolean }

const CHECK_MS = 60_000;
const json = async (url: string) => {
  const r = await fetch(url, { cache: 'no-store' });
  return r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : null;
};

export function useLiveOps(): LiveOps {
  const [state, setState] = useState<LiveOps>({ releases: [], newBuild: false });
  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (document.hidden) return;
      // Without a PHP API (local play, outage) everything simply stays open
      const [manifest, build] = await Promise.all([json(apiUrl('/api/manifest.php')).catch(() => null), __BUILD_ID__ === 'dev' || IS_APP ? null : json('/build.json').catch(() => null)]);
      if (!alive) return;
      const releases: GameReleaseConfig[] = Array.isArray(manifest?.releases) ? manifest.releases : [];
      const newBuild = !!build?.commit && build.commit !== __BUILD_ID__;
      setState((p) => (JSON.stringify(p.releases) === JSON.stringify(releases) && p.newBuild === newBuild ? p : { releases, newBuild }));
    };
    check();
    const id = window.setInterval(check, CHECK_MS);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  return state;
}

export const closed = (r?: GameReleaseConfig) => r?.status === 'maintenance' || r?.status === 'disabled';

/** Which release switch a mode belongs to. Free roaming only follows the global one. */
export function releaseIdFor(gameMode: string, matchMode?: string) {
  if (gameMode === 'Classic Battle') return 'pubg';
  if (gameMode === 'Battle Arena') return matchMode === 'arcade' ? 'csgo' : 'pubg';
  return gameMode === 'Vice City' ? 'vice' : gameMode === 'Checkpoint Race' ? 'race' : '';
}
