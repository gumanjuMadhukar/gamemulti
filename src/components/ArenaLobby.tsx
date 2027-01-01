import { useEffect, useState } from 'react';
import { BATTLE_MAP_THEMES, BattleMapId } from '../data/battleMaps';
import { RemotePlayer } from '../net/multiplayer';
import { DownloadProgress, ManifestChunk, MatchMode, PlayerProfile, TeamSize } from '../types';
import { downloadAndCacheChunk, fetchManifest, getCachedChunkIds } from '../utils/assetManager';
import { ARENA_WEAPONS, arenaState, TeamId } from '../utils/arenaState';
import { rankTierOf } from '../utils/ranks';

export function ArenaLobby({
  profile,
  playerName,
  roomCode,
  mpOnline,
  team,
  remotePlayers,
  onPickTeam,
  onOpenLoadout,
  onOpenSeasons,
  onOpenSettings,
  onOpenRoom,
  onOpenStore,
  onOpenAdmin,
  onLaunchCityMode,
  onStart,
  onExit
}: {
  profile: PlayerProfile;
  playerName: string;
  roomCode: string;
  mpOnline: boolean;
  team: TeamId;
  remotePlayers: Map<string, RemotePlayer>;
  onPickTeam: (t: TeamId) => void;
  onOpenLoadout: () => void;
  onOpenSeasons: () => void;
  onOpenSettings: () => void;
  onOpenRoom: () => void;
  onOpenStore?: () => void;
  onOpenAdmin?: () => void;
  onLaunchCityMode?: (mode: 'Vice City' | 'Checkpoint Race') => void;
  onStart: (opts: { matchMode: MatchMode; teamSize: TeamSize; mapId: string }) => void;
  onExit: () => void;
}) {
  const [matchMode, setMatchMode] = useState<MatchMode>('classic');
  const [teamSize, setTeamSize] = useState<TeamSize>('squad');
  const [mapId, setMapId] = useState('kathmandu');
  const [weapon, setWeapon] = useState(arenaState.weaponIdx);
  const [botsOn, setBotsOn] = useState(arenaState.botsEnabled);
  const [chunks, setChunks] = useState<ManifestChunk[]>([]);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [downloads, setDownloads] = useState<Record<string, DownloadProgress>>({});
  const [matching, setMatching] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [showMail, setShowMail] = useState(false);

  const tier = rankTierOf(profile.rankPoints);
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode || 'SOLO'}`;

  useEffect(() => {
    let alive = true;
    fetchManifest().then(async (list) => {
      if (!alive) return;
      setChunks(list);
      const cached = await getCachedChunkIds(list);
      if (alive) setCachedIds(cached);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!matching) {
      setCountdown(null);
      return;
    }
    setCountdown(3);
    const id = window.setInterval(() => {
      setCountdown((p) => (p === null || p <= 0 ? 0 : p - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [matching]);

  useEffect(() => {
    if (matching && countdown === 0) {
      arenaState.weaponIdx = weapon;
      arenaState.botsEnabled = botsOn;
      onStart({ matchMode, teamSize, mapId });
    }
  }, [matching, countdown, weapon, botsOn, matchMode, teamSize, mapId, onStart]);

  const handleDownload = async (chunk: ManifestChunk) => {
    const ok = await downloadAndCacheChunk(chunk, (p) => {
      setDownloads((prev) => ({ ...prev, [chunk.id]: p }));
    });
    if (ok) {
      setCachedIds((prev) => new Set([...prev, chunk.id]));
      setMapId(chunk.id);
    }
  };

  const mapList = (Object.keys(BATTLE_MAP_THEMES) as BattleMapId[]).map((id) => ({
    theme: BATTLE_MAP_THEMES[id],
    chunk: chunks.find((c) => c.id === id)
  }));
  const selectedTheme = BATTLE_MAP_THEMES[(mapId in BATTLE_MAP_THEMES ? mapId : 'kathmandu') as BattleMapId];
  const isMapReady = true;
  const copyLink = () => {
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  };

  return (
    <div className="pubg-lobby">
      {/* Subtle scrim so the live 3D operator showcase stays visible in the center! */}
      <div className="pl-vignette" />

      {/* Top Bar */}
      <header className="pl-topbar">
        <div className="pl-profile">
          <div className="pl-avatar">{playerName.slice(0, 2).toUpperCase()}</div>
          <div>
            <b>{profile.username}</b>
            <small>LV.{profile.level} · <span style={{ color: tier.color }}>{tier.name}</span> ({profile.rankPoints} RP)</small>
          </div>
        </div>

        <div className="pl-currencies">
          <span><b>BP</b> {profile.currencies.bp.toLocaleString('en-IN')}</span>
          <span><b>UC</b> {profile.currencies.uc}</span>
          <span><b>AG</b> {profile.currencies.silver}</span>
        </div>

        <div className="pl-top-actions">
          <button type="button" onClick={() => onOpenStore?.()} style={{ background: 'rgba(249,115,22,0.28)', borderColor: '#f97316' }}>Store</button>
          <button type="button" onClick={() => setShowMail(true)}>Mail</button>
          <button type="button" onClick={() => setShowKeys(true)}>Keys [F1]</button>
          <button type="button" onClick={copyLink}>{copied ? 'Copied!' : `Room ${roomCode || 'SOLO'}`}</button>
          <button type="button" onClick={onOpenSettings}>Settings</button>
          <button type="button" onClick={() => onOpenAdmin?.()}>Admin</button>
          <button type="button" onClick={onExit}>City</button>
        </div>
      </header>

      {/* Left Rail */}
      <nav className="pl-left-rail" aria-label="Lobby modules">
        <button type="button" onClick={onOpenLoadout}>
          <b>INVENTORY</b>
          <small>Outfits &amp; Skins</small>
        </button>
        <button type="button" onClick={onOpenSeasons}>
          <b>SEASONS</b>
          <small>Rank &amp; History</small>
        </button>
        <button type="button" onClick={onOpenRoom}>
          <b>SQUAD ({remotePlayers.size + 1})</b>
          <small>{mpOnline ? 'Online WS' : 'Local / Bots'}</small>
        </button>
        <button type="button" onClick={() => onLaunchCityMode?.('Vice City')}>
          <b>VICE CITY</b>
          <small>Crime &amp; Missions</small>
        </button>
        <button type="button" onClick={() => onLaunchCityMode?.('Checkpoint Race')}>
          <b>STREET RACE</b>
          <small>Circuit &amp; Nitro</small>
        </button>
        <div className="pl-team-switch">
          <small>ARENA SIDE</small>
          <div>
            <button type="button" className={team === 'alpha' ? 'a on' : 'a'} onClick={() => onPickTeam('alpha')}>Alpha</button>
            <button type="button" className={team === 'bravo' ? 'b on' : 'b'} onClick={() => onPickTeam('bravo')}>Bravo</button>
          </div>
        </div>
      </nav>

      {/* Right Compact Loadout Strip */}
      <aside className="pl-right-strip">
        <small>PRIMARY LOADOUT</small>
        {ARENA_WEAPONS.filter((w) => w.id !== 'knife').map((w, i) => (
          <button key={w.id} type="button" className={weapon === i ? 'active' : ''} onClick={() => setWeapon(i)}>
            <kbd>{w.key}</kbd> {w.label}
          </button>
        ))}
        <button type="button" className="pl-bot-toggle" onClick={() => { setBotsOn((v) => !v); arenaState.botsEnabled = !botsOn; }}>
          Bots: {botsOn ? 'ON' : 'OFF'}
        </button>
      </aside>

      {/* Bottom-Left Mode, Team Size, IndexedDB Map DLC Downloader & START */}
      <section className="pl-bottom-left">
        <div className="pl-mode-row">
          {(['classic', 'ranked', 'arcade'] as MatchMode[]).map((m) => (
            <button key={m} type="button" className={matchMode === m ? 'active' : ''} onClick={() => setMatchMode(m)}>
              {m === 'classic' ? 'CLASSIC BR' : m === 'ranked' ? 'RANKED' : 'ARCADE CS'}
            </button>
          ))}
        </div>

        <div className="pl-size-row">
          {(['solo', 'duo', 'squad'] as TeamSize[]).map((s) => (
            <button key={s} type="button" className={teamSize === s ? 'active' : ''} onClick={() => setTeamSize(s)}>
              {s.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="pl-maps">
          {mapList.map(({ theme, chunk }) => {
            const dl = chunk ? downloads[chunk.id] : undefined;
            const isCached = !chunk || chunk.required || cachedIds.has(chunk.id);
            const kb = chunk ? Math.max(1, Math.round(chunk.sizeBytes / 1024)) : 0;
            return (
              <div key={theme.id} className={`pl-map-item ${mapId === theme.id ? 'selected' : ''}`}>
                <button type="button" className="pl-map-pick" onClick={() => setMapId(theme.id)}>
                  <b>{theme.name}</b>
                  <small>{theme.styleTag}</small>
                </button>
                {chunk && !isCached ? (
                  dl?.status === 'downloading' ? (
                    <div className="pl-dlc-prog">
                      <i style={{ width: `${dl.pct}%` }} />
                      <span>{dl.pct}% · {dl.speedMbps} MB/s</span>
                    </div>
                  ) : (
                    <button type="button" className="pl-dlc-btn" onClick={() => handleDownload(chunk)} title={`Cache ${kb} KB bundle offline`}>
                      Cache
                    </button>
                  )
                ) : (
                  <span className="pl-dlc-ok">1 km Ready</span>
                )}
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.3, padding: '2px 2px 0' }}>
          <b style={{ color: '#fde047' }}>{selectedTheme.name}:</b> {selectedTheme.description}
        </div>

        <div className="pl-start-row">
          {matching ? (
            <>
              <button type="button" className="pl-start" onClick={() => { arenaState.weaponIdx = weapon; arenaState.botsEnabled = botsOn; onStart({ matchMode, teamSize, mapId }); }}>
                DEPLOY ({countdown}s)
              </button>
              <button type="button" className="pl-cancel" onClick={() => setMatching(false)}>CANCEL</button>
            </>
          ) : (
            <button
              type="button"
              className="pl-start"
              disabled={!isMapReady}
              onClick={() => setMatching(true)}
            >
              {isMapReady ? 'START' : 'DOWNLOAD MAP FIRST'}
            </button>
          )}
        </div>
      </section>

      {showKeys && (
        <div className="buy-backdrop" onClick={() => setShowKeys(false)} style={{ zIndex: 280 }}>
          <div style={{ position: 'relative', maxWidth: 'min(980px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
            <img src="/assets/arena/keybinds_overlay.jpg" alt="Tactical Keybinds" style={{ width: '100%', borderRadius: 12, border: '1px solid rgba(255,255,255,0.22)', display: 'block' }} />
            <button type="button" className="tdm-exit" style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(15,23,42,0.9)' }} onClick={() => setShowKeys(false)}>Close [Esc]</button>
          </div>
        </div>
      )}

      {showMail && (
        <div className="buy-backdrop" onClick={() => setShowMail(false)} style={{ zIndex: 280 }}>
          <div className="buy-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <header className="buy-head">
              <div><span className="cs-badge">SYSTEM NOTICES</span><h3>Mail &amp; Patch Notes</h3></div>
              <button type="button" className="x" onClick={() => setShowMail(false)}>✕</button>
            </header>
            <div className="buy-row" style={{ display: 'block', cursor: 'default' }}>
              <b>Season 01 Live — Cloud Sync Ready</b>
              <small>Email login, Rank Tiers (Bronze–Conqueror), IndexedDB DLC maps, CS2 spray patterns, and Death Boxes enabled.</small>
            </div>
            <div className="buy-row" style={{ display: 'block', cursor: 'default' }}>
              <b>Welcome Operator Kit</b>
              <small>1,500 BP Cash, 120 UC Credits, and starter Himalayan Ranger gear added to your account.</small>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
