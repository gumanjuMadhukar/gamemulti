import { nodeUrl, shareUrl } from './server';
import type { RemotePlayer, RoomListItem } from './multiplayer';

const ask = async (path: string) => {
  try {
    const r = await fetch(nodeUrl(path), { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
};

/** Open rooms that match a code, a room name or a player's name; null when the server cannot be reached */
export const findRooms = async (q = ''): Promise<RoomListItem[] | null> => (await ask(`/api/rooms${q ? `?q=${encodeURIComponent(q)}` : ''}`))?.rooms ?? null;
/** One room by its code, private ones too. `undefined` when the server cannot be reached, null when there is no such room. */
export async function lookUp(code: string): Promise<RoomListItem | null | undefined> {
  const d = await ask(`/api/room?code=${encodeURIComponent(code)}`);
  return d ? d.room ?? null : undefined;
}
export const quickRoom = (not: string): Promise<{ roomCode: string; created: boolean } | null> => ask(`/api/matchmake?not=${encodeURIComponent(not)}`);

/** 'KTM4F7Q', or a pasted invite link, as a code */
export function readCode(text: string) {
  const t = text.trim(), from = /[?&]room=([A-Za-z0-9]+)/.exec(t);
  return (from?.[1] ?? t).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

/** The phone's own share sheet where there is one; otherwise the link is copied. Says what to show, if anything. */
export async function invite(code: string, host: string): Promise<'' | 'Link copied' | 'Copy the link by hand'> {
  const url = shareUrl(code);
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: 'Empire Rule', text: `${host} invites you to room ${code}`, url }); return ''; } catch (e) { if ((e as Error).name === 'AbortError') return ''; }
  }
  try { await navigator.clipboard.writeText(url); return 'Link copied'; } catch { return 'Copy the link by hand'; }
}

const CITIES: Record<string, string> = { valley: 'In the Kathmandu Valley', lobby: 'In the lobby', classic: 'In Classic', 'arena:match': 'In the squad match', 'arena:alone': 'In a match alone', sky: 'Flying' };
export const whereabouts = (p: Pick<RemotePlayer, 'place'>) => CITIES[p.place ?? ''] ?? (p.place ? `In ${p.place[0].toUpperCase()}${p.place.slice(1)}` : 'Just arrived');
export const MODE_NAMES: Record<string, string> = { tdm: 'Team deathmatch', arcade: 'Arcade', classic: 'Classic', ranked: 'Ranked' };
