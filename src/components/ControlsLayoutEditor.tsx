import { useEffect, useRef, useState } from 'react';
import { buzz } from '../touch/input';
import { Book, CONTROLS, copyBook, movesOf, Place, PLACE_NAMES, PRESETS, saveBook, Spot, spotsFor, unit } from '../touch/layout';
import { Button } from './TouchControls';

/** Put every button where your own thumbs want it: drag to move, pinch or slide to resize, hide what you never use. */
export function ControlsLayoutEditor({ start = 'foot', onClose }: { start?: Place; onClose: () => void }) {
  const [place, setPlace] = useState<Place>(start);
  const [book, setBook] = useState<Book>(copyBook);
  const [id, setId] = useState(CONTROLS[start][1].id);
  const [low, setLow] = useState(false);
  const [, turn] = useState(0);
  const past = useRef<Book[]>([]);
  const drag = useRef<{ id: string; fingers: Map<number, { x: number; y: number }>; dx: number; dy: number; span: number; scale: number } | null>(null);
  const safe = useRef<HTMLElement>(null);
  useEffect(() => { const f = () => turn((n) => n + 1); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);

  const u = unit();
  const spots = spotsFor(place, book);
  const cur = spots.find((s) => s.ctl.id === id) ?? spots[0];
  const remember = () => { past.current = [...past.current.slice(-40), structuredClone(book)]; };
  const edit = (f: (b: Book) => void) => setBook((b) => { const n = structuredClone(b); f(n); return n; });
  const change = (to: string, patch: Partial<Spot>) => edit((b) => { const m = movesOf(b, place); m[to] = { ...m[to], ...patch }; });
  const undo = () => { const b = past.current.pop(); if (b) setBook(b); };

  const begin = (e: React.PointerEvent, to: string) => {
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d = drag.current;
    if (d?.id === to) { d.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); const [a, b] = [...d.fingers.values()]; d.span = Math.hypot(a.x - b.x, a.y - b.y); d.scale = spots.find((s) => s.ctl.id === to)!.spot.scale; return; }
    const r = e.currentTarget.getBoundingClientRect();
    remember();
    setId(to);
    buzz(true);
    drag.current = { id: to, fingers: new Map([[e.pointerId, { x: e.clientX, y: e.clientY }]]), dx: r.left + r.width / 2 - e.clientX, dy: r.top + r.height / 2 - e.clientY, span: 0, scale: 1 };
  };
  const moving = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d?.fingers.has(e.pointerId)) return;
    d.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (d.fingers.size === 2) {
      const [a, b] = [...d.fingers.values()];
      change(d.id, { scale: Math.round(Math.max(0.5, Math.min(2, (d.scale * Math.hypot(a.x - b.x, a.y - b.y)) / (d.span || 1))) * 20) / 20 });
      return;
    }
    const W = window.innerWidth, H = window.innerHeight, x = Math.max(14, Math.min(W - 14, e.clientX + d.dx)), y = Math.max(14, Math.min(H - 14, e.clientY + d.dy));
    const pad = getComputedStyle(safe.current!), px = (s: string) => parseFloat(s) || 0;
    const h = x < W / 2 ? 'l' as const : 'r' as const, v = y < H / 2 ? 't' as const : 'b' as const;
    const step = (n: number) => Math.round(n / u / 2) * 2;
    change(d.id, { h, v, x: step(h === 'l' ? x - px(pad.paddingLeft) : W - x - px(pad.paddingRight)), y: step(v === 't' ? y - px(pad.paddingTop) * 0.6 : H - y - px(pad.paddingBottom) * 0.6) });
  };
  const end = (e: React.PointerEvent) => { const d = drag.current; if (!d) return; d.fingers.delete(e.pointerId); if (!d.fingers.size) drag.current = null; };

  return (
    <div className="tp-edit" role="dialog" aria-label="Arrange the buttons" onPointerMove={moving} onPointerUp={end} onPointerCancel={end}>
      <i ref={safe} className="tp-safe" />
      {spots.filter(({ ctl }) => !(ctl.when === 'buttons')).map(({ ctl, spot }) => (
        <Button key={ctl.id} ctl={ctl} spot={{ ...spot, opacity: spot.on ? Math.max(0.35, spot.opacity) : 0.22 }} u={u} className={`${ctl.id === cur.ctl.id ? 'picked' : ''} ${spot.on ? '' : 'gone'}`} onPointerDown={(e) => begin(e, ctl.id)} />
      ))}
      <section className={`tp-tools ${low ? 'low' : ''}`}>
        <div className="tp-row">
          <select aria-label="Which buttons" value={place} onChange={(e) => { const p = e.target.value as Place; setPlace(p); setId(CONTROLS[p][1].id); }}>{(Object.keys(PLACE_NAMES) as Place[]).map((p) => <option key={p} value={p}>{PLACE_NAMES[p]}</option>)}</select>
          <div className="tp-slots" role="group" aria-label="Saved layout">{[0, 1, 2].map((n) => <button key={n} type="button" aria-pressed={book.slot === n} aria-label={`Layout ${n + 1}`} onClick={() => { remember(); edit((b) => { b.slot = n; }); }}>{n + 1}</button>)}</div>
          <select aria-label="Start from" value="" onChange={(e) => { const p = PRESETS.find((q) => q.id === e.target.value); if (!p) return; remember(); edit((b) => { for (const k of Object.keys(CONTROLS) as Place[]) { const m = movesOf(b, k); for (const key of Object.keys(m)) delete m[key]; Object.assign(m, p.apply(k)); } }); }}>
            <option value="" disabled>Start from…</option>{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}: {p.about}</option>)}
          </select>
          <button type="button" onClick={undo} disabled={!past.current.length}>Undo</button>
          <button type="button" onClick={() => setLow((v) => !v)} aria-label="Move this panel out of the way">{low ? '↑' : '↓'}</button>
          <button type="button" aria-label="Close without saving" onClick={onClose}>Cancel</button>
          <button type="button" className="main" onClick={() => { saveBook(book); onClose(); }}>Save</button>
        </div>
        <div className="tp-row">
          <b>{cur.ctl.name}</b>
          <label>Size<input type="range" min={0.5} max={2} step={0.05} value={cur.spot.scale} onPointerDown={remember} onChange={(e) => change(cur.ctl.id, { scale: +e.target.value })} /><span>{Math.round(cur.spot.scale * 100)}%</span></label>
          <label>Visible<input type="range" min={0.1} max={1} step={0.05} value={cur.spot.opacity} onPointerDown={remember} onChange={(e) => change(cur.ctl.id, { opacity: +e.target.value })} /><span>{Math.round(cur.spot.opacity * 100)}%</span></label>
          {cur.ctl.act !== 'stick' && <button type="button" onClick={() => { remember(); change(cur.ctl.id, { on: !cur.spot.on }); }}>{cur.spot.on ? 'Hide' : 'Show'}</button>}
          <button type="button" onClick={() => { remember(); edit((b) => { delete movesOf(b, place)[cur.ctl.id]; }); }}>Reset button</button>
        </div>
      </section>
    </div>
  );
}
