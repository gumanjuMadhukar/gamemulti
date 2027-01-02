import { AppServer } from './AppServer';
import { IS_APP } from '../net/server';
import { findRooms, lookUp, MODE_NAMES, readCode } from '../net/rooms';
import { useEffect, useState } from 'react';
import { fillScreen } from '../touch/input';
import { soundEngine } from '../audio/soundEngine';
import { createGuestProfile, loginAccount, registerAccount } from '../net/apiClient';
import { CITY_LIST, CityId } from '../data/cities';
import { JoinOptions, RoomListItem } from '../net/multiplayer';
import { GameMode, PlayerProfile } from '../types';
import { TeamId } from '../utils/arenaState';

const JACKET_COLORS = [
  { label: 'Olive', value: '#46523c' },
  { label: 'Slate', value: '#2b3644' },
  { label: 'Sand', value: '#7a6346' },
  { label: 'Crimson', value: '#5e2426' }
];

export function LoginOverlay({
  initialError,
  initialCity,
  onJoin,
  onAuthenticated
}: {
  initialError?: string;
  initialCity?: CityId;
  onJoin: (opts: JoinOptions) => void;
  onAuthenticated?: (profile: PlayerProfile) => void;
}) {
  const urlCode = new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'guest'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('Operator');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState(initialError || '');

  const [color, setColor] = useState(JACKET_COLORS[0].value);
  const [city, setCity] = useState<CityId>(initialCity || 'kathmandu');
  const [mode, setMode] = useState<GameMode>('Battle Arena');
  const [team] = useState<TeamId>('alpha');
  const [roomCode, setRoomCode] = useState(urlCode);
  const [rooms, setRooms] = useState<RoomListItem[]>([]);
  /** The room of the code above: null when there is none by that name right now */
  const [friend, setFriend] = useState<RoomListItem | null | undefined>(undefined);

  useEffect(() => {
    findRooms().then((list) => { if (list) setRooms(list.filter((r) => r.count < r.maxPlayers)); });
  }, []);
  useEffect(() => { if (initialError) setAuthMsg(initialError); }, [initialError]);
  useEffect(() => {
    setFriend(undefined);
    if (!/^[A-Z0-9]{4,8}$/.test(roomCode)) return;
    let alive = true;
    const look = () => lookUp(roomCode).then((r) => { if (alive) setFriend(r); });
    const first = window.setTimeout(look, 300), id = window.setInterval(look, 5000);
    return () => { alive = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [roomCode]);

  const enterWithProfile = (profile: PlayerProfile) => {
    fillScreen();
    soundEngine.init();
    onAuthenticated?.(profile);
    onJoin({
      action: roomCode.trim() ? 'join' : 'create',
      code: roomCode.trim().toUpperCase() || undefined,
      name: profile.username,
      color,
      roomName: `${profile.username}'s Squad`,
      mode,
      city,
      team,
      follow: !!roomCode.trim(),
      maxPlayers: 12
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg('');
    if (authMode === 'guest') {
      enterWithProfile(createGuestProfile(username.trim() || 'Operator'));
      return;
    }

    setAuthBusy(true);
    if (authMode === 'register') {
      const res = await registerAccount(email.trim(), username.trim(), password);
      setAuthBusy(false);
      if (res.ok && res.profile) {
        enterWithProfile(res.profile);
      } else {
        setAuthMsg((res.error || 'Registration failed.'));
      }
    } else {
      const res = await loginAccount(email.trim(), password);
      setAuthBusy(false);
      if (res.ok && res.profile) {
        enterWithProfile(res.profile);
      } else {
        setAuthMsg((res.error || 'Login failed.'));
      }
    }
  };

  return (
    <div className="front-page auth-bg">
      <div className="fp-shade" />
      <form className="auth-shell" onSubmit={submit}>
        <header className="auth-head">
          <span className="fp-badge">EMPIRE RULE · BY MADHUKARGUMANJU · PHP 8.2 / MYSQL</span>
          <h1>EMPIRE <span>RULE</span></h1>
          <p>Sign in to sync Rank Tier, Inventory, Settings &amp; Match History across devices.</p>
        </header>

        <div className="lobby-tabs">
          <button type="button" className={authMode === 'login' ? 'active' : ''} onClick={() => { setAuthMode('login'); setAuthMsg(''); }}>
            Email Login
          </button>
          <button type="button" className={authMode === 'register' ? 'active' : ''} onClick={() => { setAuthMode('register'); setAuthMsg(''); }}>
            Create Account
          </button>
          <button type="button" className={authMode === 'guest' ? 'active' : ''} onClick={() => { setAuthMode('guest'); setAuthMsg(''); }}>
            Quick Guest
          </button>
        </div>

        {authMsg && <div className="lobby-error" role="alert">{authMsg}</div>}
        {friend && (
          <div className="invite-card" role="status">
            <b>{friend.host ? `${friend.host}'s room: ` : ''}{friend.name}</b>
            <small>{friend.count >= friend.maxPlayers ? `Full right now (${friend.count} of ${friend.maxPlayers})` : `${friend.count} of ${friend.maxPlayers} players · ${friend.playing ? `${MODE_NAMES[friend.playing]} running` : friend.mode === 'Battle Arena' ? 'Arena lobby' : friend.mode}${friend.people?.length ? ` · ${friend.people.slice(0, 4).join(', ')}` : ''}`}</small>
          </div>
        )}
        {friend === null && <div className="invite-card empty" role="status"><b>Room {roomCode}</b><small>Nobody is there yet. You will be its host until the others arrive.</small></div>}

        <div className="auth-fields">
          {(authMode === 'register' || authMode === 'guest') && (
            <div>
              <label className="login-label" htmlFor="auth-user">Unique Username</label>
              <input
                id="auth-user"
                className="login-input"
                type="text"
                maxLength={20}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. GhostKTM_99"
                required
              />
            </div>
          )}

          {authMode !== 'guest' && (
            <>
              <div>
                <label className="login-label" htmlFor="auth-email">Email Address</label>
                <input
                  id="auth-email"
                  className="login-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@example.com"
                  required
                />
              </div>
              <div>
                <label className="login-label" htmlFor="auth-pass">Password</label>
                <input
                  id="auth-pass"
                  className="login-input"
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  required
                />
              </div>
            </>
          )}

          <div className="field-split">
            <div>
              <label className="login-label" htmlFor="auth-mode">Initial Entry</label>
              <select id="auth-mode" className="login-input" value={mode} onChange={(e) => setMode(e.target.value as GameMode)}>
                <option value="Battle Arena">Tactical Lobby (Classic / Ranked / CS)</option>
                <option value="Vice City">Vice City Mode &amp; Missions</option>
                <option value="Free Ride">Open World Free Ride</option>
                <option value="Checkpoint Race">Checkpoint Race</option>
                <option value="Helicopter">Mountain Rescue Chopper</option>
              </select>
            </div>
            <div>
              <label className="login-label" htmlFor="auth-city">Region Map</label>
              <select id="auth-city" className="login-input" value={city} onChange={(e) => setCity(e.target.value as CityId)}>
                {CITY_LIST.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          <div className="field-split">
            <div>
              <label className="login-label" htmlFor="auth-room">Squad Room Code (Optional)</label>
              <input
                id="auth-room"
                className="login-input"
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(readCode(e.target.value))}
                placeholder={rooms[0]?.code ? `Active: ${rooms[0].code}` : 'Auto-create room'}
              />
            </div>
            <div>
              <span className="login-label">Gear Tint</span>
              <div className="fp-colors" style={{ marginTop: 8 }}>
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
          </div>
        </div>

        <button type="submit" className="fp-deploy" disabled={authBusy}>
          {authBusy ? 'AUTHENTICATING...' : authMode === 'register' ? 'REGISTER & ENTER LOBBY' : authMode === 'guest' ? 'DEPLOY AS GUEST' : 'LOGIN & ENTER LOBBY'}
        </button>
        {authMode !== 'guest' && (
          <button
            type="button"
            className="auth-guest-link"
            onClick={() => enterWithProfile(createGuestProfile(username.trim() || 'Operator'))}
          >
            Skip cloud login &amp; continue offline as Guest
          </button>
        )}
        {IS_APP && <AppServer />}
      </form>
    </div>
  );
}
