import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CAPACITY, GUNS, ITEMS, LEVELS, MATCH_SECONDS, nameOf } from '../../shared/royale.mjs';
import { ControlsGuideModal } from '../components/ControlsGuideModal';
import { TouchControls } from '../components/TouchControls';
import { ControlsLayoutEditor } from '../components/ControlsLayoutEditor';
import { onTouchChange, touchOn } from '../touch/input';
import { mouseLook } from '../utils/mouseLook';
import { hands } from './RoyaleScene';
import { again, game, say, toLobby, versionOf, watch } from './session';

const now = () => performance.now() / 1000;
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const DOING: Record<string, string> = { bandage: 'Using bandage', aid: 'Using first aid kit', drink: 'Drinking', revive: 'Reviving teammate', tag: 'Picking up teammate’s tag', recall: 'Calling teammate back' };

let houses: HTMLCanvasElement | null = null;
/** The whole battlefield drawn once: one pixel for every two metres */
function town() {
  if (houses || !game.field) return houses;
  const f = game.field, c = document.createElement('canvas');
  c.width = c.height = f.n;
  const x = c.getContext('2d')!, im = x.createImageData(f.n, f.n);
  for (let j = 0; j < f.n; j++) for (let i = 0; i < f.n; i++) { const k = (j * f.n + i) * 4, s = f.solid(f.ox + (i + 0.5) * f.cell, f.oz + (j + 0.5) * f.cell); im.data.set(s ? [196, 120, 84, 255] : [66, 74, 58, 255], k); }
  x.putImageData(im, 0, 0);
  return (houses = c);
}
function draw(x: CanvasRenderingContext2D, S: number, metres: number, cx: number, cz: number, big: boolean) {
  const f = game.field, map = town();
  if (!f || !map) return;
  const k = S / metres, sx = (wx: number) => (wx - cx) * k + S / 2, sz = (wz: number) => (wz - cz) * k + S / 2;
  x.fillStyle = '#2c3328'; x.fillRect(0, 0, S, S);
  x.imageSmoothingEnabled = big;
  x.drawImage(map, sx(f.ox), sz(f.oz), f.n * f.cell * k, f.n * f.cell * k);
  const [zx, zz, zr, nx, nz, nr] = game.zone;
  x.save(); x.beginPath(); x.rect(0, 0, S, S); x.moveTo(sx(zx) + zr * k, sz(zz)); x.arc(sx(zx), sz(zz), Math.max(0, zr * k), 0, 7, true); x.fillStyle = 'rgba(40,110,230,.34)'; x.fill('evenodd'); x.restore();
  x.lineWidth = 2; x.strokeStyle = '#4a93ff'; x.beginPath(); x.arc(sx(zx), sz(zz), Math.max(0, zr * k), 0, 7); x.stroke();
  x.strokeStyle = '#fff'; x.beginPath(); x.arc(sx(nx), sz(nz), Math.max(1, nr * k), 0, 7); x.stroke();
  const p = game.plane;
  if (game.st === 'plane' || big) { x.setLineDash([6, 6]); x.strokeStyle = 'rgba(255,255,255,.6)'; x.beginPath(); x.moveTo(sx(p.x0), sz(p.z0)); x.lineTo(sx(p.x0 + p.dx * p.len), sz(p.z0 + p.dz * p.len)); x.stroke(); x.setLineDash([]); }
  for (const [tx, tz] of game.towers) { x.fillStyle = '#6fa8ff'; x.fillRect(sx(tx) - 4, sz(tz) - 4, 8, 8); }
  for (const [, dx, , dz] of game.drops) { x.fillStyle = '#ff4b3a'; x.beginPath(); x.arc(sx(dx), sz(dz), 5, 0, 7); x.fill(); }
  for (const [id, , st] of game.mates) { const q = game.others.get(id)?.slice(-1)[0]; if (!q || st === 'dead') continue; x.fillStyle = st === 'down' ? '#ff6a4a' : '#57e08a'; x.beginPath(); x.arc(sx(q.x), sz(q.z), big ? 6 : 4, 0, 7); x.fill(); }
  // Out of the zone: the way in
  if (Math.hypot(hands.x - nx, hands.z - nz) > nr) { x.strokeStyle = 'rgba(255,255,255,.75)'; x.setLineDash([3, 5]); x.beginPath(); x.moveTo(sx(hands.x), sz(hands.z)); x.lineTo(sx(nx), sz(nz)); x.stroke(); x.setLineDash([]); }
  x.save(); x.translate(sx(hands.x), sz(hands.z)); x.rotate(-hands.yaw); x.fillStyle = '#ffd34d'; x.strokeStyle = '#000'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke(); x.restore();
}
function Map2({ big }: { big: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const S = big ? 900 : 340;
  useEffect(() => { const t = window.setInterval(() => { const x = ref.current?.getContext('2d'), f = game.field; if (x && f) draw(x, S, big ? f.half * 2 : 260, big ? f.cx : hands.x, big ? f.cz : hands.z, big); }, big ? 200 : 66); return () => window.clearInterval(t); }, [big, S]);
  return <canvas ref={ref} width={S} height={S} />;
}

function Gear({ kind }: { kind: 'vest' | 'helm' | 'bag' }) {
  const lv = game[kind], hp = kind === 'vest' ? game.vestHp / [1, 200, 220, 250][lv] : kind === 'helm' ? game.helmHp / [1, 200, 220, 250][lv] : game.load / CAPACITY[game.bag];
  return <span className={`rg-gear l${lv}`}><b>{{ vest: 'Vest', helm: 'Helmet', bag: 'Bag' }[kind]}</b><i>{lv ? `Lv ${lv}` : 'None'}</i><em style={{ width: `${Math.round(Math.min(1, hp || 0) * 100)}%` }} /></span>;
}

function Bag() {
  const near = hands.pick.map((id) => game.loot.get(id)).filter((l) => !!l);
  const close = () => { hands.bagOpen = false; };
  return (
    <div className="rg-bag" role="dialog" aria-label="Backpack">
      <section><h3>On the ground</h3>{near.length ? near.map((l) => <button key={l!.id} type="button" onClick={() => say({ t: 'p', id: l!.id })}>{nameOf(l!.k)}{l!.n > 1 && <i>{l!.n}</i>}<em>Take</em></button>) : <p>Nothing within reach</p>}</section>
      <section>
        <h3>Backpack <i>{Math.round(game.load)} / {game.cap}</i></h3>
        {Object.entries(game.pack).map(([k, n]) => <div key={k}><span>{nameOf(k)}</span><i>{n}</i>{['bandage', 'aid', 'drink'].includes(k) && <button type="button" onClick={() => say({ t: 'u', k })}>Use</button>}<button type="button" onClick={() => say({ t: 'drop', k, n: Math.min(n, ITEMS[k]?.n ?? 1) })}>Drop</button></div>)}
        {!Object.keys(game.pack).length && <p>Empty</p>}
      </section>
      <section>
        <h3>Weapons</h3>
        {game.guns.map((g, i) => g && <div key={i}><span>{i + 1}. {nameOf(g.k)}{g.scope > 0 && `, ${g.scope}x scope`}</span><i>{g.mag}/{GUNS[g.k].mag}</i>{i < 2 && <button type="button" onClick={() => say({ t: 'drop', k: `gun${i}` })}>Drop</button>}</div>)}
        <button type="button" className="rg-close" onClick={close}>Close <kbd>Tab</kbd></button>
      </section>
    </div>
  );
}

export function RoyaleHud({ onLeave }: { onLeave: () => void }) {
  useSyncExternalStore(watch, versionOf);
  const [map, setMap] = useState(false);
  const [locked, setLocked] = useState(false);
  const [guide, setGuide] = useState(false);
  const [menu, setMenu] = useState(false);
  const [arrange, setArrange] = useState(false);
  const touching = useSyncExternalStore(onTouchChange, touchOn);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.code === 'F10' && !e.repeat) { e.preventDefault(); document.exitPointerLock?.(); setGuide(true); } if (e.code === 'KeyM' && !e.repeat && (e.target as HTMLElement)?.tagName !== 'INPUT') setMap((v) => !v); };
    const lock = () => setLocked(!!document.pointerLockElement);
    window.addEventListener('keydown', key, true);
    document.addEventListener('pointerlockchange', lock);
    return () => { window.removeEventListener('keydown', key, true); document.removeEventListener('pointerlockchange', lock); };
  }, []);
  const t = now(), g = game.guns[game.slot], gun = g && GUNS[g.k], dead = game.st === 'dead', hurt = Math.max(0, 1 - (t - game.ouchAt) / 0.7);
  const since = game.diedAt ? t - game.diedAt : 0;
  const standing = game.mates.filter((m) => m[2] !== 'dead');
  useEffect(() => { if (dead && !game.watching && standing.length && since > 4) game.watching = standing[0][0]; if (dead && game.watching && !standing.some((m) => m[0] === game.watching)) game.watching = standing[0]?.[0] ?? ''; });
  if (game.phase === 'loading') return <div className="rg-load"><div><h1>Classic · Bhaktapur</h1><p>{game.size[0].toUpperCase() + game.size.slice(1)}, {LEVELS[game.level].name.toLowerCase()} bots, 40 players, {MATCH_SECONDS / 60} minutes</p><span className="rg-bar"><i /></span><small>Flying in…</small></div></div>;
  const [, , , , , , , moving, left] = game.zone;
  const ouch = Math.atan2(-(game.ouch.x - hands.x), -(game.ouch.z - hands.z)) - hands.yaw;
  const tip = dead ? null : game.st === 'plane' ? ['F', 'Jump out of the plane'] : game.st === 'fall' ? null : game.help ? ['F', { revive: 'Hold to revive your teammate', tag: 'Hold to pick up your teammate’s tag', recall: 'Hold to call your teammate back' }[game.help]!] : null;
  const pick = hands.pick.map((id) => game.loot.get(id)).filter((l) => !!l);
  return (
    <div className={`rg ${dead ? 'dead' : ''} ${game.st === 'plane' || game.st === 'fall' ? 'in-air' : ''}`}>
      {guide && <ControlsGuideModal start="classic" onClose={() => setGuide(false)} />}
      <div className="rg-hurt" style={{ opacity: dead ? Math.min(0.85, since * 0.5) : Math.max(hurt * 0.8, game.st === 'down' ? 0.7 : game.hp < 30 && game.st === 'alive' ? 0.35 + Math.sin(t * 5) * 0.12 : 0) }} />
      {hurt > 0 && !dead && <i className="rg-from" style={{ transform: `rotate(${-ouch}rad)`, opacity: hurt }} />}
      {hands.scoped && !dead && <div className="rg-scope"><i /></div>}
      {!hands.scoped && game.st === 'alive' && !hands.bagOpen && <div className="rg-cross" style={{ ['--gap' as string]: `${5 + hands.bloom * 5}px`, opacity: hands.aim && gun?.kind !== 'shotgun' ? 0.75 : 1 }}><i /><i /><i /><i /></div>}
      {t - game.hitAt < 0.22 && <div className={`rg-hit ${game.hitKill ? 'kill' : game.hitHead ? 'head' : ''}`} />}

      <header className="rg-top"><b>{game.alive} <small>alive</small></b><b>{game.kills} <small>kills</small></b><b>{clock(MATCH_SECONDS - game.T)} <small>left</small></b><span className={moving ? 'hot' : ''}>{moving ? 'Zone shrinking' : 'Zone shrinks in'} {clock(left)}</span>{game.online && <small>{game.ping >= 0 ? `${game.ping} ms` : 'Online'}</small>}</header>
      <div className="rg-map"><Map2 big={false} /></div>
      <div className="rg-feed">{game.feed.filter((f) => t - f.at < 8).map((f) => <p key={f.id} className={f.mine ? 'mine' : ''}>{f.text}</p>)}</div>
      {t - game.noteAt < 4 && <p className="rg-note">{game.note}</p>}

      <div className="rg-team">{game.mates.map(([id, hp, st, kills, down]) => <p key={id} className={st}><b>{game.names.get(id)?.name}</b><span>{st === 'dead' ? 'Out' : st === 'down' ? `Needs help, ${down}s` : `${kills} kills`}</span><em><i style={{ width: `${st === 'dead' ? 0 : hp}%` }} /></em></p>)}</div>

      {!dead && game.st !== 'plane' && game.st !== 'fall' && (
        <footer className="rg-low">
          <div className="rg-gears"><Gear kind="helm" /><Gear kind="vest" /><Gear kind="bag" /></div>
          <div className={`rg-hp ${game.st === 'down' ? 'down' : game.hp < 30 ? 'low' : ''}`}><i style={{ width: `${game.st === 'down' ? (game.down / 75) * 100 : game.hp}%` }} /><b>{game.st === 'down' ? `Knocked down. Bleeding out in ${game.down}s` : Math.ceil(game.hp)}</b>{game.boost > 0 && <em style={{ width: `${game.boost}%` }} />}</div>
          <div className="rg-guns">{game.guns.map((q, i) => <span key={i} data-key={i + 1} className={i === game.slot ? 'on' : ''}><kbd>{i + 1}</kbd>{q ? nameOf(q.k) : 'Empty'}</span>)}</div>
          {gun && <div className="rg-ammo"><b>{game.reloading > 0 ? '…' : g!.mag}</b><span>{game.pack[gun.ammo] ?? 0}</span><small>{gun.name}{gun.auto ? (hands.auto ? ', auto' : ', single') : ''}</small></div>}
          <div className="rg-meds"><span data-key="6"><kbd>6</kbd>Bandage {game.pack.bandage ?? 0}</span><span data-key="7"><kbd>7</kbd>First aid {game.pack.aid ?? 0}</span><span data-key="8"><kbd>8</kbd>Drink {game.pack.drink ?? 0}</span><span><kbd>G</kbd>Grenade {game.pack.nade ?? 0}</span></div>
        </footer>
      )}
      {game.act && game.act[0] !== 'reload' && <div className="rg-act"><b>{DOING[game.act[0]]}</b><span>{game.act[1].toFixed(1)}s</span><i style={{ width: `${(1 - game.act[1] / game.act[2]) * 100}%` }} /></div>}
      {tip && !game.act && <p className="rg-tip" data-key="f"><kbd>{tip[0]}</kbd>{tip[1]}</p>}
      {game.st === 'fall' && <p className="rg-tip">{hands.x !== 0 && (touching ? 'Stick forward dives faster, drag the screen to steer' : 'W to dive faster, S to slow down, mouse to steer')}</p>}
      {!tip && pick.length > 0 && !hands.bagOpen && game.st === 'alive' && <div className="rg-pick">{pick.slice(0, 5).map((l, i) => <p key={l!.id} className={i ? '' : 'first'} onPointerDown={(e) => { if (e.pointerType !== 'mouse') say({ t: 'p', id: l!.id }); }}>{!i && <kbd>F</kbd>}{nameOf(l!.k)}{l!.n > 1 && <i>{l!.n}</i>}</p>)}</div>}
      {hands.bagOpen && game.st === 'alive' && <Bag />}
      {!dead && !hands.bagOpen && !game.end && <TouchControls place="classic" />}
      {map && <div className="rg-big" onClick={() => setMap(false)}><Map2 big /><p>White circle: next safe zone. Blue squares: recall towers. {touching ? 'Tap to close' : <><kbd>M</kbd> closes</>}</p></div>}
      {touching && !map && !game.end && !dead && <button type="button" className="rg-menu" aria-label="Menu" onClick={() => setMenu(true)}>☰</button>}
      {menu && <div className="rg-pause" role="dialog" aria-label="Menu"><div><h2>Match menu</h2><button type="button" className="main" onClick={() => setMenu(false)}>Keep playing</button><button type="button" onClick={() => { setMenu(false); setArrange(true); }}>Arrange buttons</button><button type="button" onClick={() => { setMenu(false); toLobby(); onLeave(); }}>Leave match</button></div></div>}
      {arrange && <ControlsLayoutEditor start="classic" onClose={() => setArrange(false)} />}
      {!locked && !touching && !hands.bagOpen && !map && !dead && !game.end && !mouseLook.refused && <p className="rg-tip lower">Click to take control. <kbd>Esc</kbd> frees the mouse, <kbd>F10</kbd> shows all keys. <button type="button" onClick={() => { toLobby(); onLeave(); }}>Leave match</button></p>}

      {dead && since > 1.6 && !game.end && (
        <div className="rg-dead"><h1>{game.killer?.name ? `Killed by ${game.killer.name}` : `Killed by ${game.killer?.how ?? 'the zone'}`}</h1>{game.killer?.name && <p>{game.killer.how}</p>}<p>{standing.length ? `Watching ${game.names.get(game.watching)?.name ?? 'your team'}. They can bring you back at a recall tower${game.T < 600 ? '' : ', but the time for that is over'}.` : ''}</p>{standing.length > 0 && since > 4 && <button type="button" onClick={() => { const i = standing.findIndex((m) => m[0] === game.watching); game.watching = standing[(i + 1) % standing.length][0]; }}>Next teammate</button>}<button type="button" onClick={() => { document.exitPointerLock?.(); toLobby(); onLeave(); }}>Leave match</button></div>
      )}
      {game.end && (since > 4 || !dead) && (
        <div className="rg-end" role="dialog" aria-label="Result">
          <h1>{game.end.place === 1 ? 'Winner winner, momo dinner!' : `Place ${game.end.place} of ${game.end.teams}`}</h1>
          <dl><div><dt>Kills</dt><dd>{game.end.kills}</dd></div><div><dt>Damage</dt><dd>{game.end.damage}</dd></div><div><dt>Survived</dt><dd>{clock(game.end.time)}</dd></div></dl>
          {game.end.place !== 1 && game.killer && <p>{game.killer.name ? `${game.killer.name} got you with ${game.killer.how}.` : `You were killed by ${game.killer.how}.`}</p>}
          <button type="button" className="main" onClick={() => { document.exitPointerLock?.(); again(); }}>Play again</button>
          <button type="button" onClick={() => { document.exitPointerLock?.(); toLobby(); onLeave(); }}>Lobby</button>
        </div>
      )}
    </div>
  );
}
