import { apiUrl } from './server';
import { EquippedLoadout, InventoryCategory, MatchMode, PlayerProfile, PostMatchSummary, TeamSize, UserSettings } from '../types';
import { computeLocalRpDelta, DEFAULT_LOADOUT, DEFAULT_SETTINGS, rankTierOf } from '../utils/ranks';
import { normalizeSettings } from '../utils/settingsShape';

const TOKEN_KEY = 'empire.auth.token.v1';
const LOCAL_PROFILE_KEY = 'empire.local.profile.v1';

export function getAuthToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function createGuestProfile(username = 'Operator'): PlayerProfile {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PlayerProfile;
      return {
        ...parsed,
        username: username !== 'Operator' ? username : parsed.username,
        userSettings: normalizeSettings(parsed.userSettings),
        equippedLoadout: { ...DEFAULT_LOADOUT, ...parsed.equippedLoadout, weaponSkins: { ...DEFAULT_LOADOUT.weaponSkins, ...(parsed.equippedLoadout?.weaponSkins || {}) } }
      };
    }
  } catch {}
  return {
    id: 0,
    email: 'guest@local',
    username: username.trim() || 'Operator',
    avatarId: 'op-default',
    level: 1,
    xp: 0,
    rankTier: 'Bronze V',
    rankPoints: 1200,
    seasonId: 'S01',
    currencies: { bp: 1500, uc: 120, silver: 250 },
    stats: { matches: 0, wins: 0, kills: 0, damage: 0 },
    ownedInventory: [
      { itemId: 'outfit-ranger', category: 'outfit' },
      { itemId: 'helm-tac-olive', category: 'helmet' },
      { itemId: 'bag-assault-tan', category: 'backpack' },
      { itemId: 'skin-m4-graphite', category: 'weapon_skin' },
      { itemId: 'skin-p92-matte', category: 'weapon_skin' },
      { itemId: 'skin-s12-carbon', category: 'weapon_skin' },
      { itemId: 'skin-awm-olive', category: 'weapon_skin' },
      { itemId: 'skin-karambit-steel', category: 'weapon_skin' }
    ],
    equippedLoadout: structuredClone(DEFAULT_LOADOUT),
    claimedRewards: [],
    userSettings: structuredClone(DEFAULT_SETTINGS),
    matchHistory: [],
    isGuest: true
  };
}

export function saveLocalProfile(profile: PlayerProfile) {
  try { localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile)); } catch {}
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<{ ok: true; data: T } | { ok: false; error: string; offline?: boolean }> {
  const token = getAuthToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(apiUrl(url), { ...init, headers });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, error: 'Accounts are switched off on this server. On your own computer, start the game with “npm run local” to sign in, or play as a guest.', offline: true };
    }
    const json = await res.json();
    if (!res.ok || !json?.ok) return { ok: false, error: json?.error || `HTTP ${res.status}`, offline: !!json?.offline };
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: 'Offline mode — using local browser cloud cache.', offline: true };
  }
}

export async function restoreSession(): Promise<PlayerProfile | null> {
  if (!getAuthToken()) return null;
  const r = await apiFetch<{ profile: PlayerProfile }>('/api/auth.php?action=me', { method: 'GET' });
  if (r.ok) {
    saveLocalProfile(r.data.profile);
    return r.data.profile;
  }
  return null;
}

export async function registerAccount(email: string, username: string, password: string): Promise<{ ok: boolean; profile?: PlayerProfile; error?: string; offline?: boolean }> {
  const r = await apiFetch<{ token: string; profile: PlayerProfile }>('/api/auth.php?action=register', {
    method: 'POST',
    body: JSON.stringify({ email, username, password })
  });
  if (r.ok) {
    setAuthToken(r.data.token);
    saveLocalProfile(r.data.profile);
    return { ok: true, profile: r.data.profile };
  }
  return { ok: false, error: r.error, offline: r.offline };
}

export async function loginAccount(email: string, password: string): Promise<{ ok: boolean; profile?: PlayerProfile; error?: string; offline?: boolean }> {
  const r = await apiFetch<{ token: string; profile: PlayerProfile }>('/api/auth.php?action=login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
  if (r.ok) {
    setAuthToken(r.data.token);
    saveLocalProfile(r.data.profile);
    return { ok: true, profile: r.data.profile };
  }
  return { ok: false, error: r.error, offline: r.offline };
}

export async function logoutAccount() {
  if (getAuthToken()) await apiFetch('/api/auth.php?action=logout', { method: 'POST' });
  setAuthToken(null);
}

export async function syncLoadout(profile: PlayerProfile, equippedLoadout: EquippedLoadout): Promise<PlayerProfile> {
  const next: PlayerProfile = { ...profile, equippedLoadout };
  saveLocalProfile(next);
  if (!profile.isGuest && getAuthToken()) {
    const r = await apiFetch<{ profile: PlayerProfile }>('/api/profile.php', {
      method: 'POST',
      body: JSON.stringify({ section: 'loadout', equippedLoadout })
    });
    if (r.ok) { saveLocalProfile(r.data.profile); return r.data.profile; }
  }
  return next;
}

export async function syncSettings(profile: PlayerProfile, userSettings: UserSettings): Promise<PlayerProfile> {
  const next: PlayerProfile = { ...profile, userSettings };
  saveLocalProfile(next);
  if (!profile.isGuest && getAuthToken()) {
    const r = await apiFetch<{ profile: PlayerProfile }>('/api/profile.php', {
      method: 'POST',
      body: JSON.stringify({ section: 'settings', userSettings })
    });
    if (r.ok) { saveLocalProfile(r.data.profile); return r.data.profile; }
  }
  return next;
}

export async function purchaseCosmetic(profile: PlayerProfile, itemId: string, category: InventoryCategory, costBp: number): Promise<PlayerProfile | null> {
  if (profile.currencies.bp < costBp) return null;
  if (!profile.isGuest && getAuthToken()) {
    const r = await apiFetch<{ profile: PlayerProfile }>('/api/profile.php', {
      method: 'POST',
      body: JSON.stringify({ section: 'unlock_item', itemId, costBp })
    });
    if (!r.ok) return null;
    saveLocalProfile(r.data.profile);
    return r.data.profile;
  }
  const has = profile.ownedInventory.some((i) => i.itemId === itemId);
  const next: PlayerProfile = {
    ...profile,
    currencies: { ...profile.currencies, bp: profile.currencies.bp - costBp },
    ownedInventory: has ? profile.ownedInventory : [...profile.ownedInventory, { itemId, category }]
  };
  saveLocalProfile(next);
  return next;
}

export async function claimSeasonReward(profile: PlayerProfile, rewardId: string, bp: number, xp: number): Promise<PlayerProfile> {
  if (profile.claimedRewards.includes(rewardId)) return profile;
  if (!profile.isGuest && getAuthToken()) {
    const r = await apiFetch<{ profile: PlayerProfile }>('/api/profile.php', {
      method: 'POST',
      body: JSON.stringify({ section: 'claim_reward', rewardId })
    });
    if (!r.ok) return profile;
    saveLocalProfile(r.data.profile);
    return r.data.profile;
  }
  const nextXp = profile.xp + xp;
  const next: PlayerProfile = {
    ...profile,
    xp: nextXp,
    level: Math.floor(nextXp / 500) + 1,
    currencies: { ...profile.currencies, bp: profile.currencies.bp + bp },
    claimedRewards: [...profile.claimedRewards, rewardId]
  };
  saveLocalProfile(next);
  return next;
}

export async function submitMatchResult(
  profile: PlayerProfile,
  payload: { mode: MatchMode; mapId: string; teamSize: TeamSize; placement: number; totalPlayers: number; kills: number; headshots: number; damage: number; survivalSec: number }
): Promise<{ profile: PlayerProfile; summary: PostMatchSummary }> {
  if (!profile.isGuest && getAuthToken()) {
    const r = await apiFetch<{ profile: PlayerProfile; summary: Omit<PostMatchSummary, 'mapId' | 'teamSize' | 'survivalSec' | 'syncedToCloud'> }>('/api/match_result.php', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (r.ok) {
      saveLocalProfile(r.data.profile);
      return {
        profile: r.data.profile,
        summary: { ...r.data.summary, mapId: payload.mapId, teamSize: payload.teamSize, survivalSec: payload.survivalSec, syncedToCloud: true }
      };
    }
  }
  const rpDelta = computeLocalRpDelta(payload.mode, payload.placement, payload.totalPlayers, payload.kills, payload.headshots, payload.damage);
  const ratio = 1 - (payload.placement - 1) / Math.max(1, payload.totalPlayers - 1);
  const xpEarned = Math.round(60 + ratio * 140 + payload.kills * 28 + payload.headshots * 10 + payload.survivalSec * 0.25);
  const bpEarned = Math.round(80 + ratio * 180 + payload.kills * 35 + (payload.placement === 1 ? 150 : 0));
  const newXp = profile.xp + xpEarned;
  const newRp = Math.max(800, profile.rankPoints + rpDelta);
  const tier = rankTierOf(newRp).name;
  const next: PlayerProfile = {
    ...profile,
    xp: newXp,
    level: Math.floor(newXp / 500) + 1,
    rankPoints: newRp,
    rankTier: tier,
    currencies: { ...profile.currencies, bp: profile.currencies.bp + bpEarned },
    stats: {
      matches: profile.stats.matches + 1,
      wins: profile.stats.wins + (payload.placement === 1 ? 1 : 0),
      kills: profile.stats.kills + payload.kills,
      damage: profile.stats.damage + payload.damage
    },
    matchHistory: [
      {
        id: Date.now(),
        mode: payload.mode,
        map_id: payload.mapId,
        team_size: payload.teamSize,
        placement: payload.placement,
        total_players: payload.totalPlayers,
        kills: payload.kills,
        headshots: payload.headshots,
        damage: payload.damage,
        survival_sec: payload.survivalSec,
        rp_delta: rpDelta,
        xp_earned: xpEarned,
        bp_earned: bpEarned,
        played_at: new Date().toISOString()
      },
      ...profile.matchHistory
    ].slice(0, 20)
  };
  saveLocalProfile(next);
  return {
    profile: next,
    summary: { ...payload, rpDelta, xpEarned, bpEarned, rankTier: tier, rankPoints: newRp, syncedToCloud: false }
  };
}
