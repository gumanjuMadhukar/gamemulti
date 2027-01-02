import { useState } from 'react';
import { answers, ownServer, readAddress, switchServer } from '../net/server';

/** Only in the phone app: play on the official server, or on one you run yourself */
export function AppServer() {
  const now = ownServer();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(now);
  const [note, setNote] = useState('');
  const use = async () => {
    const to = readAddress(text);
    if (!to) { setNote('Type an address such as 192.168.1.20:4173.'); return; }
    setNote('Looking for the server…');
    if (await answers(to)) switchServer(to);
    else setNote('No game server answers there. Is it running, and is the phone on the same Wi-Fi?');
  };
  return (
    <div className="app-server">
      <button type="button" className="auth-guest-link" aria-expanded={open} onClick={() => setOpen(!open)}>Server: {now ? now.replace(/^https?:\/\//, '') : 'Empire Rule online'}</button>
      {open && (
        <div className="app-server-box" role="dialog" aria-label="Game server">
          <label className="login-label" htmlFor="app-server">Address of your own server</label>
          <input id="app-server" className="login-input" inputMode="url" autoCapitalize="none" autoCorrect="off" value={text} placeholder="192.168.1.20:4173" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); use(); } }} />
          {note && <p role="status">{note}</p>}
          <div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close">Close</button>
            {now && <button type="button" onClick={() => switchServer('')}>Official server</button>}
            <button type="button" className="main" onClick={use}>Use this server</button>
          </div>
        </div>
      )}
    </div>
  );
}
