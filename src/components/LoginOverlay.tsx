import { useEffect, useState } from 'react';
import { Icon } from './Icon';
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
    <div className="lobby">
      <form className="lobby-panel" onSubmit={submit}>
        <header className="lobby-title">
          <h1>Yatra <span lang="ne">यात्रा</span></h1>
          <p>Ride the real streets of Nepal with friends.</p>
        </header>

        {initialError && <div className="lobby-error">{initialError}</div>}

        <label className="login-label" htmlFor="player-name">Rider name</label>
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

        <span className="login-label" id="gear-label">Riding gear</span>
        <div className="color-row" role="group" aria-labelledby="gear-label">
          {JACKET_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`color-dot ${color === c.value ? 'active' : ''}`}
              style={{ background: c.value }}
              aria-label={c.label}
              aria-pressed={color === c.value}
              onClick={() => setColor(c.value)}
            />
          ))}
        </div>

        <div className="lobby-tabs">
          <button type="button" className={tab === 'create' ? 'active' : ''} onClick={() => setTab('create')}>
            New room
          </button>
          <button type="button" className={tab === 'join' ? 'active' : ''} onClick={() => setTab('join')}>
            Join a room
          </button>
        </div>

        {tab === 'create' ? (
          <div className="lobby-fields">
            <label className="login-label" htmlFor="room-name">Room name</label>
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
                <label className="login-label" htmlFor="room-mode">Mode</label>
                <select id="room-mode" className="login-input" value={mode} onChange={(e) => setMode(e.target.value)}>
                  {GAME_MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="login-label" htmlFor="room-max">Riders</label>
                <select id="room-max" className="login-input" value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
                  {[4, 8, 12, 16, 24].map((n) => (
                    <option key={n} value={n}>Up to {n}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : (
          <div className="lobby-fields">
            <label className="login-label" htmlFor="room-code">Room code</label>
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
                <div className="ar-title">Open now</div>
                {rooms.map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    className="ar-item"
                    onClick={() => onJoin({ action: 'join', name: name.trim() || 'Rider', color, code: r.code })}
                  >
                    <span><b>{r.name}</b> <small>{r.mode} · {r.code}</small></span>
                    <span className="ar-count"><Icon name="users" size={14} />{r.count}/{r.maxPlayers}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <button type="submit" className="join-btn">
          {tab === 'create' ? 'Start riding' : 'Join room'}
        </button>
      </form>
    </div>
  );
}
