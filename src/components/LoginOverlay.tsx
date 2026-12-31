import { useEffect, useState } from 'react';
import { CITY_LIST, CityId } from '../data/cities';
import { JoinOptions, RoomListItem } from '../net/multiplayer';
import { GameMode } from '../types';
import { TeamId } from '../utils/arenaState';
import { Icon } from './Icon';

const JACKET_COLORS = [
  { label: 'Crimson', value: '#991b1b' },
  { label: 'Royal Blue', value: '#1d4ed8' },
  { label: 'Forest Green', value: '#15803d' },
  { label: 'Saffron', value: '#b45309' }
];

const MODE_CARDS: { id: GameMode; tag: string; title: string; desc: string; accent: string }[] = [
  { id: 'Battle Arena', tag: 'PVP / BOTS', title: 'Battle Arena', desc: 'PUBG / Mini Militia shooter with M416, Shotgun, ADS zoom & team-up squads.', accent: '#ef4444' },
  { id: 'Checkpoint Race', tag: 'MOTOGP', title: 'Checkpoint Race', desc: 'High-speed Battle Race circuit with glowing arrows, gates & Road Rash kicks.', accent: '#f97316' },
  { id: 'Free Ride', tag: 'OPEN WORLD', title: 'Free Ride', desc: 'Explore Nepal OSM streets, New Road Gate, shops, hospital & passenger lifts.', accent: '#22c55e' },
  { id: 'Helicopter', tag: 'AERIAL', title: 'Helicopter', desc: 'Pilot a Nepal Mountain Rescue chopper over temples, lakes & Himalayan valleys.', accent: '#38bdf8' },
  { id: 'Collect & Earn', tag: 'MISSIONS', title: 'Collect & Earn', desc: 'Hunt brass mohar coins, earn NPR & upgrade your Bullet 350 in the Garage.', accent: '#eab308' }
];

const TEAMS: { id: TeamId; label: string; color: string }[] = [
  { id: 'alpha', label: 'Alpha Squad', color: '#ef4444' },
  { id: 'bravo', label: 'Bravo Squad', color: '#3b82f6' },
  { id: 'solo', label: 'Solo Free-For-All', color: '#a855f7' }
];

export function LoginOverlay({
  initialError,
  initialCity,
  onJoin
}: {
  initialError?: string;
  initialCity?: CityId;
  onJoin: (opts: JoinOptions) => void;
}) {
  const urlCode = new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';
  const [tab, setTab] = useState<'create' | 'join'>(urlCode ? 'join' : 'create');
  const [name, setName] = useState('Aarav');
  const [color, setColor] = useState(JACKET_COLORS[0].value);
  const [code, setCode] = useState(urlCode);
  const [roomName, setRoomName] = useState('Kathmandu Squad');
  const [mode, setMode] = useState<GameMode>('Battle Arena');
  const [city, setCity] = useState<CityId>(initialCity || 'kathmandu');
  const [team, setTeam] = useState<TeamId>('alpha');
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [rooms, setRooms] = useState<RoomListItem[]>([]);

  useEffect(() => {
    const customWs = (import.meta as unknown as { env?: { VITE_WS_URL?: string } }).env?.VITE_WS_URL;
    const apiBase = customWs
      ? customWs.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/\/$/, '')
      : '';
    const load = () => {
      fetch(`${apiBase}/api/rooms`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d?.rooms) setRooms(d.rooms); })
        .catch(() => {});
    };
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, []);

  const pickTeam = (t: TeamId) => {
    setTeam(t);
    if (t === 'alpha') setColor('#991b1b');
    if (t === 'bravo') setColor('#1d4ed8');
  };

  const launch = (action: 'create' | 'join', targetCode?: string, targetMode?: GameMode) => {
    const safeName = name.trim() || 'Rider';
    const pickedMode = targetMode || mode;
    if (action === 'create') {
      onJoin({ action: 'create', name: safeName, color, roomName, mode: pickedMode, city, team, maxPlayers });
    } else {
      onJoin({ action: 'join', name: safeName, color, code: (targetCode || code).trim().toUpperCase() || 'KTM101', mode: pickedMode, city, team });
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    launch(tab);
  };

  return (
    <div className="front-page">
      <div className="fp-shade" />
      <form className="fp-shell" onSubmit={submit}>
        {/* Top Hero Bar */}
        <header className="fp-header">
          <div>
            <span className="fp-badge">NEPAL 3D MULTIPLAYER · REAL OSM</span>
            <h1>Yatra <span lang="ne">यात्रा</span></h1>
            <p>Choose your mode, pick a Nepal city, team up in a live room, and deploy.</p>
          </div>
          <div className="fp-profile">
            <label htmlFor="player-name">Callsign</label>
            <input
              id="player-name"
              type="text"
              maxLength={18}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter callsign"
            />
            <div className="fp-colors" role="group" aria-label="Gear color">
              {JACKET_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={color === c.value ? 'active' : ''}
                  style={{ background: c.value }}
                  title={c.label}
                  onClick={() => setColor(c.value)}
                />
              ))}
            </div>
          </div>
        </header>

        {initialError && <div className="lobby-error">{initialError}</div>}

        {/* Main 2-column Layout: Mode Grid (left) + Room / Squad Panel (right) */}
        <div className="fp-grid">
          <section className="fp-modes" aria-label="Game modes">
            <h3>1. Select Mode</h3>
            <div className="mode-cards">
              {MODE_CARDS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`mode-card ${mode === m.id ? 'selected' : ''}`}
                  style={{ '--accent': m.accent } as React.CSSProperties}
                  onClick={() => setMode(m.id)}
                >
                  <span className="mc-tag">{m.tag}</span>
                  <b>{m.title}</b>
                  <small>{m.desc}</small>
                </button>
              ))}
            </div>

            <h3>2. Select City Map</h3>
            <div className="fp-cities">
              {CITY_LIST.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={city === c.id ? 'active' : ''}
                  onClick={() => setCity(c.id)}
                >
                  <b>{c.name}</b>
                  <span lang="ne">{c.ne}</span>
                </button>
              ))}
            </div>

            {mode === 'Battle Arena' && (
              <>
                <h3>3. Choose Squad Team</h3>
                <div className="fp-teams">
                  {TEAMS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={team === t.id ? 'active' : ''}
                      style={{ '--tcol': t.color } as React.CSSProperties}
                      onClick={() => pickTeam(t.id)}
                    >
                      <i style={{ background: t.color }} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>

          <aside className="fp-room">
            <div className="lobby-tabs">
              <button type="button" className={tab === 'create' ? 'active' : ''} onClick={() => setTab('create')}>
                Create Room
              </button>
              <button type="button" className={tab === 'join' ? 'active' : ''} onClick={() => setTab('join')}>
                Join Room ({rooms.length})
              </button>
            </div>

            {tab === 'create' ? (
              <div className="fp-room-body">
                <label className="login-label" htmlFor="room-name">Squad Room Name</label>
                <input
                  id="room-name"
                  className="login-input"
                  type="text"
                  maxLength={32}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                />
                <div className="field-split">
                  <div>
                    <label className="login-label" htmlFor="room-max">Max Players</label>
                    <select id="room-max" className="login-input" value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
                      {[4, 8, 12, 16, 24].map((n) => (
                        <option key={n} value={n}>Up to {n}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className="login-label">Summary</span>
                    <div className="fp-summary">{mode} · {CITY_LIST.find((c) => c.id === city)?.name}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="fp-room-body">
                <label className="login-label" htmlFor="room-code">Enter Room Code</label>
                <input
                  id="room-code"
                  className="login-input code-input"
                  type="text"
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. KTM482"
                />
                <div className="active-rooms">
                  <div className="ar-title">Live Online Rooms</div>
                  {rooms.length === 0 ? (
                    <p className="fp-empty">No open rooms right now — create one or jump straight into Solo.</p>
                  ) : (
                    rooms.map((r) => (
                      <button
                        key={r.code}
                        type="button"
                        className="ar-item"
                        onClick={() => launch('join', r.code, (MODE_CARDS.some((mc) => mc.id === r.mode) ? r.mode : mode) as GameMode)}
                      >
                        <span>
                          <b>{r.name}</b>
                          <small>{r.mode} · {r.code}</small>
                        </span>
                        <span className="ar-count"><Icon name="users" size={14} />{r.count}/{r.maxPlayers}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <button type="submit" className="fp-deploy">
              {tab === 'create' ? `DEPLOY · ${mode.toUpperCase()}` : 'JOIN ROOM & DEPLOY'}
            </button>
            <div className="fp-hint">
              Tip: In <b>Battle Arena</b>, press <kbd>Tab</kbd> for mouse-lock aim · <kbd>LMB</kbd> Fire · <kbd>RMB</kbd> ADS Zoom · <kbd>1/2/3</kbd> Weapons · <kbd>V</kbd> Reload
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
