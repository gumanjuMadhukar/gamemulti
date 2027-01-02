/**
 * One Arena match shared by the people of a room. The server keeps teams, score and time; each player's own game
 * decides whether a shot that reached them hurts. Bots are moved by one player's computer, the "runner", which
 * tells the others where they are.
 */
const TARGET = 40;
const MINUTES = 10;
/** A fallen player is back after 2.5 s. Until then nobody can hit them or count them twice. */
const DOWN_MS = 2300;
const MAPS = new Set(['bhaktapur', 'kathmandu', 'patan', 'pokhara', 'mustang']);
const ZONES = new Set(['head', 'chest', 'limb']);
const finite = (v, most = 20000) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-most, Math.min(most, n)) : 0; };
const point = (p) => (Array.isArray(p) ? [0, 1, 2].map((i) => Number(finite(p[i]).toFixed(2))) : [0, 0, 0]);
const label = (s) => String(s ?? '').replace(/[<>\u0000-\u001f]/g, '').slice(0, 24);

/** Only known choices get through, whatever a page sends */
export function readPlan(p) {
  const mode = p?.mode === 'arcade' ? 'arcade' : p?.mode === 'classic' ? 'classic' : 'tdm';
  return {
    mode, map: MAPS.has(p?.map) ? p.map : 'bhaktapur', size: ['solo', 'duo', 'squad'].includes(p?.size) ? p.size : 'squad',
    level: ['easy', 'normal', 'hard', 'expert'].includes(p?.level) ? p.level : 'normal', bots: p?.bots !== false
  };
}

export class ArenaMatch {
  constructor(plan, id, now = Date.now()) {
    Object.assign(this, { plan, id, endsAt: now + MINUTES * 60000, alpha: 0, bravo: 0, runner: null, over: false });
    /** Clients in the match, and their figures. Figures stay when someone drops out, so they can carry on. */
    this.in = new Map();
    this.stats = new Map();
    this.bots = new Map();
  }
  tell(msg, except = null) {
    const raw = JSON.stringify(msg);
    for (const c of this.in.values()) if (c !== except && c.ws.readyState === 1) c.ws.send(raw);
  }
  rows() {
    const people = [...this.stats.values()].map((s) => [s.id, s.name, s.team, s.k, s.d, s.h, s.dmg]);
    return [...people, ...[...this.bots].map(([id, b]) => [`b${id}`, '', b.team, b.k, b.d, 0, b.dmg])];
  }
  state() {
    return { id: this.id, ...this.plan, target: TARGET, left: Math.max(0, Math.round((this.endsAt - Date.now()) / 1000)), alpha: this.alpha, bravo: this.bravo, runner: this.runner?.id ?? '', people: [...this.in.values()].map((c) => [c.id, c.stat.team]), rows: this.rows() };
  }
  enter(c) {
    if (this.in.has(c.id)) return c.stat;
    // A copied browser tab has the same key; the second one is a player of its own
    if (this.in.has(this.stats.get(c.key)?.id)) c.key = c.id;
    const old = this.stats.get(c.key);
    const size = (team) => [...this.in.values()].filter((q) => q.stat.team === team).length;
    // Friends stay together on the side they chose, until that side is clearly too big
    const most = Math.max(4, Math.ceil((this.in.size + 1) / 2));
    let team = old?.team ?? (c.player.team === 'bravo' ? 'bravo' : 'alpha');
    if (size(team) >= most) team = team === 'alpha' ? 'bravo' : 'alpha';
    c.stat = old ? Object.assign(old, { id: c.id, team, name: c.player.name }) : { id: c.id, name: c.player.name, team, k: 0, d: 0, h: 0, dmg: 0 };
    Object.assign(c.stat, { downUntil: 0, hurtBy: new Map() });
    this.stats.set(c.key, c.stat);
    this.in.set(c.id, c);
    c.player.playing = true;
    c.player.team = team;
    this.pickRunner();
    return c.stat;
  }
  leave(c) {
    if (!this.in.delete(c.id)) return;
    c.player.playing = false;
    c.stat = null;
    if (this.runner === c) this.runner = null;
    this.pickRunner();
  }
  /** Someone whose game is on screen; a page in the background stands still, and the bots with it */
  pickRunner() {
    const people = [...this.in.values()], next = this.runner && !this.runner.player.away ? this.runner : people.find((c) => !c.player.away) ?? people[0] ?? null;
    if (next === this.runner) return;
    this.runner = next;
    if (next) this.tell({ type: 'runner', id: next.id });
  }
  receive(c, m) {
    if (this.over || !this.in.has(c.id)) return;
    const now = Date.now(), runs = this.runner === c;
    if (m.type === 'shot') this.tell({ type: 'shot', id: c.id, w: finite(m.w, 9) | 0, f: point(m.f), t: point(m.t) }, c);
    else if (m.type === 'nade') this.tell({ type: 'nade', id: c.id, kind: m.kind === 'flash' ? 'flash' : 'frag', p: point(m.p), v: point(m.v), bot: runs && (m.bot === 'alpha' || m.bot === 'bravo') ? m.bot : undefined }, c);
    else if (m.type === 'bots') {
      if (!runs || !Array.isArray(m.b) || m.b.length > 24) return;
      const shots = Array.isArray(m.s) ? m.s.slice(0, 24).map((s) => [finite(s?.[0], 99) | 0, ...point(s?.slice?.(1))]) : [];
      for (const b of m.b) { const id = finite(b?.[0], 99) | 0; if (!this.bots.has(id)) this.bots.set(id, { team: b[7] === 1 ? 'bravo' : 'alpha', k: 0, d: 0, dmg: 0 }); }
      this.tell({ type: 'bots', b: m.b.map((b) => (Array.isArray(b) ? b.slice(0, 8).map((v) => Number(finite(v).toFixed(2))) : [0])), s: shots }, c);
    } else if (m.type === 'hit') this.hit(c, m, now, runs);
    else if (m.type === 'died') this.died(c, m, now, runs);
  }
  hit(c, m, now, runs) {
    const n = Math.round(Math.max(1, Math.min(300, finite(m.n)))), zone = ZONES.has(m.zone) ? m.zone : 'chest', w = label(m.w), to = String(m.to ?? '');
    const bot = runs && Number.isInteger(m.bot) ? this.bots.get(m.bot) : null;
    const from = bot ? { id: `b${m.bot}`, team: bot.team, stat: bot } : { id: c.id, team: c.stat.team, stat: c.stat };
    if (!bot && now < c.stat.downUntil) return;
    if (/^b\d+$/.test(to)) {
      const b = this.bots.get(Number(to.slice(1)));
      if (!b || b.team === from.team) return;
      from.stat.dmg += n;
      if (!runs && this.runner) this.runner.ws.send(JSON.stringify({ type: 'bot_hit', bot: Number(to.slice(1)), by: from.id, n, zone, w }));
      return;
    }
    const target = this.in.get(to);
    if (!target || target.stat.team === from.team || now < target.stat.downUntil) return;
    from.stat.dmg += n;
    target.stat.hurtBy.set(from.id, now);
    const { x, z } = c.player;
    target.ws.send(JSON.stringify({ type: 'hurt', by: from.id, n, zone, w, x: bot ? finite(m.x) : x, z: bot ? finite(m.z) : z }));
  }
  /** Reported by the one who fell, or by the runner for a bot */
  died(c, m, now, runs) {
    const isBot = runs && Number.isInteger(m.bot), victim = isBot ? this.bots.get(m.bot) : c.stat;
    if (!victim || now < (victim.downUntil ?? 0)) return;
    victim.downUntil = now + DOWN_MS;
    victim.d++;
    const by = String(m.by ?? ''), byBot = /^b\d+$/.test(by) ? this.bots.get(Number(by.slice(1))) : null, byMan = this.in.get(by)?.stat;
    // A player's word is only taken for someone who really hit them
    let killer = byBot ?? byMan ?? null;
    if (killer && (killer.team === victim.team || (!isBot && !((victim.hurtBy.get(by) ?? 0) > now - 10000)))) killer = null;
    victim.hurtBy?.clear();
    const head = m.zone === 'head';
    if (killer) { killer.k++; if (head && killer.h !== undefined) killer.h++; }
    if (victim.team === 'alpha') this.bravo++; else this.alpha++;
    this.tell({ type: 'kill', id: isBot ? `b${m.bot}` : c.id, by: killer ? by : '', head, w: label(m.w), alpha: this.alpha, bravo: this.bravo, rows: this.rows() });
  }
  /** The result once the match is decided, or null */
  finish(now = Date.now()) {
    if (this.over || (this.alpha < TARGET && this.bravo < TARGET && now < this.endsAt)) return null;
    this.over = true;
    return { type: 'over', win: this.alpha === this.bravo ? 'draw' : this.alpha > this.bravo ? 'alpha' : 'bravo', alpha: this.alpha, bravo: this.bravo, rows: this.rows() };
  }
}
