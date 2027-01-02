import { useEffect, useRef, useState } from 'react';
import type { RoomListItem } from '../net/multiplayer';
import { findRooms, lookUp, MODE_NAMES, quickRoom, readCode } from '../net/rooms';
import { Icon } from './Icon';

const modeOf = (r: RoomListItem) => (r.mode === 'Battle Arena' ? 'Arena lobby' : r.mode);

/** Every open room, with search, a way in by code, and a form for a room of your own */
export function RoomBrowser({ here, name, onJoin, onCreate, onClose }: {
  here: string;
  name: string;
  onJoin: (code: string) => void;
  onCreate: (room: { name: string; maxPlayers: number; open: boolean }) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'find' | 'create'>('find');
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('');
  const [roomy, setRoomy] = useState(true);
  const [rooms, setRooms] = useState<RoomListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(`${name}'s room`);
  const [size, setSize] = useState(8);
  const [open, setOpen] = useState(true);
  const asked = useRef(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (document.hidden) return;
      const n = ++asked.current, list = await findRooms(q.trim());
      // An answer to an earlier search must not replace a newer one
      if (!alive || n !== asked.current) return;
      setFailed(!list);
      if (list) setRooms(list);
    };
    const first = window.setTimeout(load, q ? 250 : 0), id = window.setInterval(load, 3500);
    return () => { alive = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [q]);

  const enter = async (code: string) => {
    if (code === here) { setNote('You are already in this room.'); return; }
    setBusy(true);
    setNote('');
    const room = await lookUp(code);
    setBusy(false);
    if (room === undefined) setNote('The game server does not answer. Try again in a moment.');
    else if (!room) setNote(`There is no room ${code} right now. Check the code with your friend.`);
    else if (room.count >= room.maxPlayers) setNote(`Room ${code} is full (${room.count} of ${room.maxPlayers}).`);
    else onJoin(code);
  };
  const quick = async () => {
    setBusy(true);
    setNote('');
    const found = await quickRoom(here);
    setBusy(false);
    if (!found) setNote('The game server does not answer. Try again in a moment.');
    else if (found.created) setNote('Nobody else has an open room right now. Invite friends to yours.');
    else onJoin(found.roomCode);
  };

  const modes = [...new Set((rooms ?? []).map(modeOf))];
  const shown = (rooms ?? []).filter((r) => (!mode || modeOf(r) === mode) && (!roomy || r.code === here || r.count < r.maxPlayers));
  const code = readCode(q);
  // Private rooms are not listed, so a complete code can always be tried
  const byCode = /^KTM[A-Z0-9]{4}$/.test(code) && !shown.some((r) => r.code === code);

  return (
    <div className="buy-backdrop rooms-back" onClick={onClose}>
      <div className="buy-modal rooms" role="dialog" aria-label="Rooms" onClick={(e) => e.stopPropagation()}>
        <header className="buy-head">
          <h3>Rooms</h3>
          <button type="button" className="x" aria-label="Close rooms" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="lobby-tabs">
          <button type="button" className={tab === 'find' ? 'active' : ''} onClick={() => setTab('find')}>Find a room</button>
          <button type="button" className={tab === 'create' ? 'active' : ''} onClick={() => setTab('create')}>Create a room</button>
        </div>
        {tab === 'find' ? (
          <>
            <form className="rooms-search" onSubmit={(e) => { e.preventDefault(); if (/^KTM[A-Z0-9]{4}$/.test(code)) enter(code); }}>
              <input className="login-input" type="search" aria-label="Search rooms" placeholder="Room, player, code or invite link" value={q} onChange={(e) => { setQ(/[?&]room=/.test(e.target.value) ? readCode(e.target.value) : e.target.value.slice(0, 40)); setNote(''); }} />
              <button type="button" className="rooms-main" disabled={busy} onClick={quick}>Quick join</button>
            </form>
            <div className="rooms-filter">
              <select className="login-input" aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="">All modes</option>
                {modes.map((m) => <option key={m}>{m}</option>)}
              </select>
              <label><input type="checkbox" checked={roomy} onChange={(e) => setRoomy(e.target.checked)} /> Hide full rooms</label>
            </div>
            {note && <p className="rooms-note" role="status">{note}</p>}
            <div className="rooms-list">
              {byCode && (
                <div className="rooms-item">
                  <div><b>Room {code}</b><small>Not in the public list</small></div>
                  <button type="button" disabled={busy} onClick={() => enter(code)}>Join</button>
                </div>
              )}
              {shown.map((r) => {
                const full = r.count >= r.maxPlayers;
                return (
                  <div key={r.code} className={`rooms-item${r.code === here ? ' here' : ''}`}>
                    <div>
                      <b>{r.name}</b>
                      <small>{[r.playing ? `${MODE_NAMES[r.playing]} running` : modeOf(r), r.host && `host ${r.host}`, r.code].filter(Boolean).join(' · ')}</small>
                    </div>
                    <span className="rooms-count">{r.count}/{r.maxPlayers}</span>
                    <button type="button" disabled={busy || full || r.code === here} onClick={() => enter(r.code)}>{r.code === here ? 'You are here' : full ? 'Full' : 'Join'}</button>
                  </div>
                );
              })}
              {!shown.length && !byCode && <p className="rooms-empty">{failed ? 'The game server cannot be reached. You can keep playing alone.' : !rooms ? 'Looking for rooms…' : q || mode ? 'No open room matches.' : 'No open rooms yet.'}</p>}
            </div>
          </>
        ) : (
          <form className="rooms-form" onSubmit={(e) => { e.preventDefault(); onCreate({ name: title.trim() || `${name}'s room`, maxPlayers: size, open }); }}>
            <label>Name<input className="login-input" maxLength={32} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label>Players<select className="login-input" value={size} onChange={(e) => setSize(Number(e.target.value))}>{[2, 4, 8, 12, 16, 24].map((n) => <option key={n} value={n}>Up to {n}</option>)}</select></label>
            <div className="rooms-open" role="group" aria-label="Who can join">
              <button type="button" aria-pressed={open} onClick={() => setOpen(true)}><b>Public</b><small>Listed for everyone</small></button>
              <button type="button" aria-pressed={!open} onClick={() => setOpen(false)}><b>Private</b><small>Only with the code or link</small></button>
            </div>
            <button type="submit" className="rooms-main">Create room</button>
          </form>
        )}
      </div>
    </div>
  );
}
