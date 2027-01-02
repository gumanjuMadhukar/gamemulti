import { invite, MODE_NAMES } from '../net/rooms';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { BATTLE_MAP_THEMES, BattleMapId } from '../data/battleMaps';
import type { Plan, RoomInfo } from '../net/multiplayer';
import { DownloadProgress, ManifestChunk, MatchMode, PlayerProfile, TeamSize } from '../types';
import { downloadAndCacheChunk, fetchManifest, getCachedChunkIds } from '../utils/assetManager';
import { ARENA_WEAPONS, arenaState, TeamId } from '../utils/arenaState';
import { rankTierOf } from '../utils/ranks';
import { ControlsGuideModal } from './ControlsGuideModal';

export function ArenaLobby({
  profile,
  playerName,
  room,
  myId,
  mpOnline,
  team,
  onPickTeam,
  onOpenRooms,
  onSquadStart,
  onStopStart,
  onReady,
  onPlan,
  onEnterMatch,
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
  room: RoomInfo | null;
  myId: string | null;
  mpOnline: boolean;
  team: TeamId;
  onOpenRooms: () => void;
  /** The host starts for everyone in the room; `now` skips what is left of the countdown */
  onSquadStart: (plan: Plan, now?: boolean) => void;
  onStopStart: () => void;
  onReady: (on: boolean) => void;
  /** The host chose something else, which the others can see */
  onPlan: (plan: Plan) => void;
  onEnterMatch: () => void;
  onPickTeam: (t: TeamId) => void;
  onOpenLoadout: () => void;
  onOpenSeasons: () => void;
  onOpenSettings: () => void;
  onOpenRoom: () => void;
  onOpenStore?: () => void;
  onOpenAdmin?: () => void;
  onLaunchCityMode?: (mode: 'Classic Battle' | 'Vice City' | 'Checkpoint Race' | 'Helicopter') => void;
  onStart: (opts: { matchMode: MatchMode; teamSize: TeamSize; mapId: string }) => void;
  onExit: () => void;
}) {
  const [matchMode, setMatchMode] = useState<MatchMode>(room?.plan?.mode ?? 'tdm');
  const [teamSize, setTeamSize] = useState<TeamSize>(room?.plan?.size ?? 'squad');
  const [mapId, setMapId] = useState(room?.plan?.map ?? 'bhaktapur');
  const [weapon, setWeapon] = useState(arenaState.weaponIdx);
  const [botsOn, setBotsOn] = useState(arenaState.botsEnabled);
  const [chunks, setChunks] = useState<ManifestChunk[]>([]);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [downloads, setDownloads] = useState<Record<string, DownloadProgress>>({});
  const [matching, setMatching] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [copied, setCopied] = useState('');
  const [showKeys, setShowKeys] = useState(false);
  const [showMail, setShowMail] = useState(false);

  const tier = rankTierOf(profile.rankPoints);
  const roomCode = room?.code ?? 'SOLO';
  const people = room?.players ?? [];
  const me = people.find((p) => p.id === myId);
  const squad = mpOnline && people.length > 1;
  const isHost = !squad || room?.hostId === myId;
  const host = people.find((p) => p.id === room?.hostId);
  // Ranked, and every player for themselves, are played against bots only
  const together = mpOnline && matchMode !== 'ranked' && (squad || (matchMode !== 'classic' && !(matchMode === 'arcade' && teamSize === 'solo')));
  const plan: Plan = { mode: matchMode === 'ranked' ? 'tdm' : matchMode, map: mapId, size: teamSize, level: room?.plan?.level ?? 'normal', bots: botsOn };
  const running = mpOnline && room?.match ? room.match : null;
  const startsAt = useRef(0);
  const starting = mpOnline ? room?.starting : null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!starting) return;
    startsAt.current = performance.now() + starting.ms;
    const id = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [starting]);
  // The others see what the host is choosing, and follow a new host's choice from there
  const told = useRef('');
  const planText = JSON.stringify(plan);
  useEffect(() => {
    if (!squad || !isHost || matchMode === 'ranked' || planText === told.current) return;
    told.current = planText;
    const p = room?.plan;
    if (!p || p.mode !== plan.mode || p.map !== plan.map || p.size !== plan.size || p.bots !== plan.bots) onPlan(plan);
  });
  const theirs = squad && !isHost ? JSON.stringify(room?.plan) : '';
  useEffect(() => {
    if (!theirs) return;
    const p = JSON.parse(theirs) as Plan;
    setMatchMode(p.mode); setTeamSize(p.size); setMapId(p.map); setBotsOn(p.bots);
  }, [theirs]);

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

  const mapOrder: BattleMapId[] = ['bhaktapur', 'kathmandu', 'mustang', 'pokhara', 'patan'];
  const mapList = mapOrder.map((id) => ({
    theme: BATTLE_MAP_THEMES[id],
    chunk: chunks.find((c) => c.id === id)
  }));
  const selectedTheme = BATTLE_MAP_THEMES[(mapId in BATTLE_MAP_THEMES ? mapId : 'bhaktapur') as BattleMapId];
  const isMapReady = true;
  const share = async () => {
    setCopied(await invite(roomCode, playerName));
    window.setTimeout(() => setCopied(''), 2200);
  };
  const waiting = squad ? people.filter((p) => p.id !== room?.hostId && !p.ready).length : 0;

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
          <button type="button" onClick={() => setShowKeys(true)}>Keys [F10]</button>
          {mpOnline && <button type="button" onClick={share} title="Invite friends">{copied || roomCode}</button>}
          <button type="button" onClick={onOpenSettings}>Settings</button>
          {onOpenAdmin && <button type="button" onClick={onOpenAdmin}>Admin</button>}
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
        <button type="button" className="pl-rooms" onClick={onOpenRooms}>
          <b>ROOMS</b>
          <small>Find, join, create</small>
        </button>
        <button type="button" onClick={onOpenRoom}>
          <b>SQUAD ({Math.max(1, people.length)})</b>
          <small>{mpOnline ? 'Chat and invite' : 'Offline, with bots'}</small>
        </button>
        <button type="button" onClick={() => onLaunchCityMode?.('Classic Battle')}>
          <b>CLASSIC</b>
          <small>40 players · Bhaktapur</small>
        </button>
        <button type="button" onClick={() => onLaunchCityMode?.('Vice City')}>
          <b>VICE CITY</b>
          <small>Crime &amp; Missions</small>
        </button>
        <button type="button" onClick={() => onLaunchCityMode?.('Checkpoint Race')}>
          <b>STREET CAR</b>
          <small>Race &amp; Nitro</small>
        </button>
        <button type="button" onClick={() => onLaunchCityMode?.('Helicopter')}>
          <b>SMALL PLANE</b>
          <small>Sky Flight Mode</small>
        </button>
        <div className="pl-team-switch">
          <small>ARENA SIDE</small>
          <div>
            <button type="button" className={team === 'alpha' ? 'a on' : 'a'} onClick={() => onPickTeam('alpha')}>Alpha</button>
            <button type="button" className={team === 'bravo' ? 'b on' : 'b'} onClick={() => onPickTeam('bravo')}>Bravo</button>
          </div>
        </div>
      </nav>

      {/* Right Compact Loadout & Vehicle Strip */}
      <aside className="pl-right-strip">
        <small>PRIMARY LOADOUT</small>
        {ARENA_WEAPONS.filter((w) => w.id !== 'knife').map((w, i) => (
          <button key={w.id} type="button" className={weapon === i ? 'active' : ''} onClick={() => { setWeapon(i); arenaState.weaponIdx = i; }}>
            <kbd>{w.key}</kbd> {w.label}
          </button>
        ))}
        <button type="button" className="pl-bot-toggle" disabled={!isHost} onClick={() => { setBotsOn((v) => !v); arenaState.botsEnabled = !botsOn; }}>
          Bots: {botsOn ? 'ON' : 'OFF'}
        </button>
        <small style={{ marginTop: 8 }}>QUICK LAUNCH VEHICLE</small>
        <button type="button" onClick={() => onLaunchCityMode?.('Vice City')}>Drive Car · Vice</button>
        <button type="button" onClick={() => onLaunchCityMode?.('Helicopter')}>Fly Plane / Heli</button>
      </aside>

      {mpOnline && room && (
        <section className="pl-squad" aria-label="Your squad">
          <header>
            <div><b>{room.name}</b><small>{roomCode} · {room.open === false ? 'Private' : 'Public'} · {people.length}/{room.maxPlayers}</small></div>
            <button type="button" onClick={share}>{copied || 'Invite'}</button>
          </header>
          <ul>
            {people.slice(0, 8).map((p) => (
              <li key={p.id} className={p.team === 'bravo' ? 'b' : 'a'}>
                <i>{p.name.slice(0, 2).toUpperCase()}</i>
                <span>{p.id === room.hostId && <Icon name="crown" size={11} />}{p.id === myId ? 'You' : p.name}</span>
                <small>{p.playing ? 'In the match' : p.id === room.hostId ? 'Host' : p.ready ? 'Ready' : p.place && p.place !== 'lobby' && p.id !== myId ? 'Elsewhere' : 'Not ready'}</small>
              </li>
            ))}
            {people.length > 8 && <li><i>+{people.length - 8}</i><span>more</span></li>}
          </ul>
        </section>
      )}

      {/* Subtle Bottom-Center Live Showcase Badge */}
      <div className="pl-showcase-tag">
        <small>LIVE 3D BATTLEGROUND SHOWCASE</small>
        <b>TAUMADHI SQUARE · NYATAPOLA TEMPLE</b>
      </div>

      {/* Bottom-Left Mode, Team Size, IndexedDB Map DLC Downloader & START */}
      <section className="pl-bottom-left">
        <div className="pl-mode-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {(['tdm', 'classic', 'ranked', 'arcade'] as MatchMode[]).map((m) => (
            <button key={m} type="button" disabled={!isHost} className={matchMode === m ? 'active' : ''} onClick={() => {
              setMatchMode(m);
              if (m === 'tdm') setTeamSize('squad');
            }}>
              {m === 'tdm' ? 'TDM 4v4' : m === 'classic' ? 'CLASSIC BR' : m === 'ranked' ? 'RANKED' : 'ARCADE CS'}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 10, color: '#fbbf24', letterSpacing: '0.03em', padding: '0 2px' }}>
          {squad && matchMode === 'ranked'
            ? 'Ranked is played alone. Choose another mode to play with your squad.'
            : squad && matchMode === 'classic'
            ? 'Together: 40 players online, last team standing, same team as your room'
            : together && matchMode === 'arcade'
            ? 'RULES: Alpha against Bravo · First to 40 kills · Buy Menu [B]'
            : matchMode === 'tdm'
            ? 'RULES: 4v4 Teams · First to 40 kills · 2.5s Respawn · 3.5s Spawn Shield'
            : matchMode === 'arcade'
              ? 'RULES: Round Bomb Plant/Defuse · Respawns Active · Buy Menu [B]'
              : 'RULES: Last Squad Standing · 1 Life · Shrinking Blue Zone'}
        </div>

        <div className="pl-size-row">
          {(['solo', 'duo', 'squad'] as TeamSize[]).map((s) => (
            <button key={s} type="button" disabled={!isHost} className={teamSize === s ? 'active' : ''} onClick={() => setTeamSize(s)}>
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
                <button type="button" className="pl-map-pick" disabled={!isHost} onClick={() => setMapId(theme.id)}>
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
                  <span className={`pl-dlc-ok ${theme.id === 'bhaktapur' ? 'featured' : ''}`}>
                    {theme.id === 'bhaktapur' ? '★ 3D LIVE' : '1 km Ready'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.3, padding: '2px 2px 0' }}>
          <b style={{ color: '#fde047' }}>{selectedTheme.name}:</b> {selectedTheme.description}
        </div>

        <div className="pl-start-row">
          {running ? (
            <button type="button" className="pl-start" onClick={onEnterMatch}>
              JOIN MATCH<small>{MODE_NAMES[running.mode]} · {running.alpha}:{running.bravo}</small>
            </button>
          ) : starting ? (
            <>
              <button type="button" className="pl-start" disabled={!isHost} onClick={() => onSquadStart(plan, true)}>
                {isHost ? 'DEPLOY' : 'STARTING'} ({Math.max(0, Math.ceil((startsAt.current - performance.now()) / 1000))}s)
              </button>
              {isHost && <button type="button" className="pl-cancel" onClick={onStopStart}>CANCEL</button>}
            </>
          ) : squad && !isHost && !matching ? (
            <>
              <button type="button" className={`pl-start ready${me?.ready ? ' on' : ''}`} aria-pressed={!!me?.ready} onClick={() => onReady(!me?.ready)}>
                {me?.ready ? 'READY ✓' : 'READY'}<small>{me?.ready ? `Waiting for ${host?.name ?? 'the host'} to start` : `${host?.name ?? 'The host'} starts the match`}</small>
              </button>
              <button type="button" className="pl-alone" onClick={() => setMatching(true)}>Play alone</button>
            </>
          ) : matching ? (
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
              onClick={() => { if (together) { arenaState.weaponIdx = weapon; onSquadStart(plan); } else setMatching(true); }}
            >
              {squad && together ? 'START FOR ALL' : 'START'}{squad && together && <small>{waiting ? `${waiting} not ready yet` : 'Everyone is ready'}</small>}
            </button>
          )}
        </div>
      </section>

      {showKeys && <ControlsGuideModal onClose={() => setShowKeys(false)} />}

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
