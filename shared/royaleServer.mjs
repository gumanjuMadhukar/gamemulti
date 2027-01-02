import fs from 'node:fs';
import path from 'node:path';
import { LEVELS, Match, readField, SIZES } from './royale.mjs';

const WAIT = 20;
const TICK = 50;
const MAX_MATCHES = Number(process.env.EMPIRE_MAX_MATCHES || 12);

/** Runs Classic matches: gathers players, fills the rest with bots, and keeps every match's clock */
export function royaleServer(distDir, { onMatch } = {}) {
  let field = null;
  const load = () => {
    if (field) return field;
    for (const d of [distDir, path.join(distDir, '..', 'public')]) { const f = path.join(d, 'maps', 'royale', 'bhaktapur.json'); if (fs.existsSync(f)) return (field = readField(JSON.parse(fs.readFileSync(f, 'utf8')))); }
    return null;
  };
  /** Waiting groups: one per team size and difficulty */
  const lobbies = new Map();
  const matches = new Set();
  let next = 1;
  const send = (c, m) => { if (c.ws.readyState === 1 && c.ws.bufferedAmount < 400000) c.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };

  function begin(lobby) {
    lobbies.delete(lobby.key);
    onMatch?.(lobby.key);
    const people = [...lobby.people].filter((c) => c.ws.readyState === 1);
    if (!people.length) return;
    const match = new Match({ field: load(), size: lobby.size, level: lobby.level, total: 40 });
    // Friends with the same party code share a team; everyone else is put together in the order they came
    const teams = [];
    for (const c of [...people].sort((a, b) => (b.party ? 1 : 0) - (a.party ? 1 : 0))) {
      let t = teams.find((q) => q.n < SIZES[lobby.size] && (c.party ? q.party === c.party : true));
      if (!t) { t = { id: match.nextTeam++, n: 0, party: c.party }; teams.push(t); }
      t.n++;
      c.player = match.add(c.name, { id: c.id, team: t.id });
    }
    match.start();
    const game = { match, people, last: Date.now() };
    for (const c of people) { c.game = game; c.lobby = null; send(c, match.hello(c.player)); send(c, match.pack(c.player)); }
    matches.add(game);
  }

  const timer = setInterval(() => {
    const now = Date.now();
    for (const l of [...lobbies.values()]) { const left = Math.ceil((l.at - now) / 1000); if (left !== l.left) { l.left = left; for (const c of l.people) send(c, { t: 'queue', n: l.people.size, left, names: [...l.people].map((q) => q.name) }); } if (left <= 0 || l.people.size >= 40) begin(l); }
    for (const g of [...matches]) {
      const dt = Math.min(0.25, (now - g.last) / 1000);
      g.last = now;
      try { g.match.tick(dt); } catch (e) { console.error('Match stopped:', e); for (const c of g.people) { send(c, { t: 'note', text: 'This match had a problem and was stopped.' }); c.ws.close(); } matches.delete(g); continue; }
      const out = g.match.out;
      g.match.out = [];
      const shared = out.filter((m) => m.to === undefined).map((m) => JSON.stringify(m));
      for (const c of g.people) {
        for (const s of shared) send(c, s);
        for (const m of out) if (m.to === c.id) send(c, m);
        if (c.player.dirty) { c.player.dirty = false; send(c, g.match.pack(c.player)); }
        send(c, g.match.view(c.player));
      }
      g.people = g.people.filter((c) => c.ws.readyState === 1);
      if (!g.people.length || (g.match.over && (g.end ??= now) < now - 15000)) { matches.delete(g); for (const c of g.people) c.game = null; }
    }
  }, TICK);
  timer.unref?.();

  return {
    stats: () => ({ full: matches.size >= MAX_MATCHES, matches: matches.size, waiting: [...lobbies.values()].reduce((n, l) => n + l.people.size, 0), playing: [...matches].reduce((n, g) => n + g.people.length, 0) }),
    connect(ws) {
      const c = { ws, id: `h${next++}`, name: 'Player', party: '', lobby: null, game: null, player: null, n: 0, since: Date.now() };
      const leave = () => { if (c.lobby) { c.lobby.people.delete(c); if (!c.lobby.people.size) lobbies.delete(c.lobby.key); } if (c.game && c.player) c.game.match.quit(c.player); c.lobby = c.game = null; };
      ws.on('message', (data) => {
        // Nobody needs more than a hundred messages a second
        const now = Date.now();
        if (now - c.since > 1000) { c.since = now; c.n = 0; }
        if (++c.n > 100 || data.length > 4096) return;
        let m;
        try { m = JSON.parse(String(data)); } catch { return; }
        if (!m || typeof m !== 'object') return;
        if (m.t === 'ping') return send(c, { t: 'pong', n: m.n });
        if (m.t === 'join') {
          leave();
          if (!load()) return send(c, { t: 'note', text: 'The battlefield is missing on the server.' });
          const size = SIZES[m.size] ? m.size : 'squad', level = LEVELS[m.level] ? m.level : 'normal', key = `${size}:${level}`;
          if (!lobbies.has(key) && matches.size >= MAX_MATCHES) return send(c, { t: 'note', text: 'The server is full. Try again in a few minutes.' });
          c.name = String(m.name || 'Player').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 18) || 'Player';
          c.party = String(m.party || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
          const l = lobbies.get(key) ?? { key, size, level, people: new Set(), at: now + WAIT * 1000, left: 0 };
          lobbies.set(key, l);
          l.people.add(c);
          c.lobby = l;
          return;
        }
        if (m.t === 'leave') return leave();
        if (c.game && c.player) c.game.match.input(c.player, m);
      });
      ws.on('close', leave);
      ws.on('error', () => {});
    }
  };
}
