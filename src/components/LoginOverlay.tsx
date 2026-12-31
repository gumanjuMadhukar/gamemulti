import { useEffect, useState } from 'react';
import { JoinOptions, RoomListItem } from '../net/multiplayer';

const JACKET_COLORS = [
  { label: 'Crimson', value: '#7f1d1d' },
  { label: 'Royal Blue', value: '#1e3a8a' },
  { label: 'Forest Green', value: '#14532d' },
  { label: 'Saffron', value: '#b45309' }
];

const GAME_MODES = ['Free Ride', 'Basantapur Meetup', 'City Race'];

export function LoginOverlay({
  initialError,
  onJoin
}: {
  initialError?: string;
  onJoin: (opts: JoinOptions) => void;
}) {
  const urlCode = new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';
  const [tab, setTab] = useState<'join' | 'create'>(urlCode ? 'join' : 'create');
  const [name, setName] = useState('Aarav');
  const [color, setColor] = useState(JACKET_COLORS[0].value);
  const [code, setCode] = useState(urlCode);
  const [roomName, setRoomName] = useState('Kathmandu Squad');
  const [mode, setMode] = useState(GAME_MODES[0]);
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
        .then((d) => {
          if (d?.rooms) setRooms(d.rooms);
        })
        .catch(() => {});
    };
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = name.trim() || 'Rider';
    if (tab === 'create') {
      onJoin({ action: 'create', name: safeName, color, roomName, mode, maxPlayers });
    } else {
      onJoin({ action: 'join', name: safeName, color, code: code.trim().toUpperCase() || 'KTM101' });
    }
  };

  return (
    <div className="login-overlay">
      <form className="login-card room-lobby" onSubmit={submit}>
        <div className="login-badge">PUBG-STYLE ROOMS · PROXIMITY AUDIO</div>
        <h1>Yatra</h1>
        <p className="login-np" lang="ne">यात्रा</p>

        {initialError && <div className="lobby-error">{initialError}</div>}

        <label className="login-label" htmlFor="player-name">Your Rider Name</label>
        <input
          id="player-name"
          className="login-input"
          type="text"
          maxLength={18}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter your name"
          autoFocus
        />

        <div className="color-row">
          {JACKET_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`color-dot ${color === c.value ? 'active' : ''}`}
              style={{ background: c.value }}
              title={c.label}
              onClick={() => setColor(c.value)}
            />
          ))}
        </div>

        <div className="lobby-tabs">
          <button type="button" className={tab === 'create' ? 'active' : ''} onClick={() => setTab('create')}>
            Create Room
          </button>
          <button type="button" className={tab === 'join' ? 'active' : ''} onClick={() => setTab('join')}>
            Join Room
          </button>
        </div>

        {tab === 'create' ? (
          <div className="lobby-fields">
            <label className="login-label" htmlFor="room-name">Room Name</label>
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
                <label className="login-label">Mode</label>
                <select className="login-input" value={mode} onChange={(e) => setMode(e.target.value)}>
                  {GAME_MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="login-label">Max Riders</label>
                <select className="login-input" value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
                  {[4, 8, 12, 16, 24].map((n) => (
                    <option key={n} value={n}>{n} Players</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : (
          <div className="lobby-fields">
            <label className="login-label" htmlFor="room-code">Room Code (or paste shared link code)</label>
            <input
              id="room-code"
              className="login-input code-input"
              type="text"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. KTM482"
            />
            {rooms.length > 0 && (
              <div className="active-rooms">
                <div className="ar-title">Live Rooms</div>
                {rooms.map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    className="ar-item"
                    onClick={() => onJoin({ action: 'join', name: name.trim() || 'Rider', color, code: r.code })}
                  >
                    <span><b>{r.name}</b> <small>{r.mode} · {r.code}</small></span>
                    <span className="ar-count">{r.count}/{r.maxPlayers}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <button type="submit" className="join-btn">
          {tab === 'create' ? 'Create & Enter Kathmandu' : 'Join Room'}
        </button>
      </form>
    </div>
  );
}
