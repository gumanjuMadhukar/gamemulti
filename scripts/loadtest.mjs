// Fills the multiplayer server with pretend players in real rooms and reports how it copes.
//   node scripts/loadtest.mjs [ws://127.0.0.1:4173] [rooms=100] [players per room=10] [seconds=15]
// Only point it at a server you run yourself.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const PROCS = 3, RATE_MS = 80;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

if (process.argv[2] === 'child') {
  const [base, from, to, size, secs] = [process.argv[3], ...process.argv.slice(4).map(Number)];
  const people = [], delays = [];
  let got = 0, bytes = 0, seen = 0, failed = 0, measuring = false;
  const join = (code) => new Promise((ok) => {
    const ws = new WebSocket(`${base}/ws?room=${code}`);
    const me = { ws, x: Math.random() * 20, n: 0 };
    const late = setTimeout(() => { failed++; ws.terminate(); ok(); }, 15000);
    ws.on('open', () => ws.send(JSON.stringify({ type: 'join_room', v: 2, name: 'Load', color: '#336699', code })));
    ws.on('message', (d) => {
      const s = String(d);
      if (s.startsWith('{"type":"welcome"')) { clearTimeout(late); people.push(me); ok(); return; }
      if (!measuring) return;
      bytes += d.length; got++;
      const m = JSON.parse(s);
      if (m.type === 'pong') delays.push(performance.now() - m.t);
      else if (m.type === 'moves') seen += m.p.length;
      else if (m.type === 'player_move') seen++;
    });
    ws.on('error', () => {});
  });
  const jobs = [];
  for (let r = from; r < to; r++) for (let i = 0; i < size; i++) jobs.push(`LT${String(r).padStart(5, '0')}`);
  for (let i = 0; i < jobs.length; i += 50) await Promise.all(jobs.slice(i, i + 50).map(join));
  process.send('ready');
  await new Promise((ok) => process.once('message', ok));
  // Spread the sending over time, as real players are
  for (const p of people) setTimeout(() => { p.timer = setInterval(() => { p.x += 0.1; p.ws.send(JSON.stringify({ type: 'move', x: p.x, y: 0.72, z: 8, yaw: 1, speed: 2, mounted: false })); if (++p.n % 25 === 0) p.ws.send(JSON.stringify({ type: 'ping', t: performance.now() })); }, RATE_MS); }, Math.random() * RATE_MS);
  await sleep(2000);
  measuring = true;
  await sleep(secs * 1000);
  measuring = false;
  process.send({ people: people.length, failed, got, seen, bytes, delays, dropped: people.filter((p) => p.ws.readyState !== 1).length });
  for (const p of people) { clearInterval(p.timer); p.ws.terminate(); }
  setTimeout(() => process.exit(0), 300);
} else {
  const base = process.argv[2] || 'ws://127.0.0.1:4173', [rooms, size, secs] = [100, 10, 15].map((d, i) => Number(process.argv[3 + i]) || d);
  const kids = Array.from({ length: PROCS }, (_, i) => fork(fileURLToPath(import.meta.url), ['child', base, Math.floor((i * rooms) / PROCS), Math.floor(((i + 1) * rooms) / PROCS), size, secs].map(String)));
  const next = (k) => new Promise((ok) => k.once('message', ok));
  await Promise.all(kids.map(next));
  const ends = kids.map(next);
  for (const k of kids) k.send('go');
  const all = await Promise.all(ends);
  const sum = (key) => all.reduce((n, a) => n + a[key], 0), d = all.flatMap((a) => a.delays).sort((a, b) => a - b), at = (q) => (d.length ? d[Math.floor((d.length - 1) * q)].toFixed(1) : '?');
  const people = sum('people'), wanted = people * (size - 1) * (1000 / RATE_MS) * secs;
  console.log(JSON.stringify({
    rooms, players: people, couldNotJoin: sum('failed'), dropped: sum('dropped'), pingMs: { typical: at(0.5), worst1in20: at(0.95), worst1in100: at(0.99) },
    movesDelivered: `${((sum('seen') / wanted) * 100).toFixed(0)}% (a full batch also repeats your own)`, messagesPerPlayerPerSec: +(sum('got') / people / secs).toFixed(1), kbPerPlayerPerSec: +(sum('bytes') / people / secs / 1024).toFixed(1)
  }, null, 1));
}
