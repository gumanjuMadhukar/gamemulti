import { createContext, ReactNode, useContext, useEffect, useId, useRef, useState } from 'react';
import { ApiError, num } from './api';

// ---- Messages
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastHost({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; bad: boolean; id: number } | null>(null);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toast) return;
    // Re-opened each time, because the newest popover is the one drawn above an open dialog
    host.current?.setAttribute('popover', 'manual');
    host.current?.hidePopover?.();
    host.current?.showPopover?.();
    const t = setTimeout(() => setToast(null), toast.bad ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <ToastContext.Provider value={(text, bad = false) => setToast({ text, bad, id: Date.now() })}>
      {children}
      <div ref={host} className="mgr-toast-host" role="status">{toast && <div key={toast.id} className={`mgr-toast ${toast.bad ? 'bad' : ''}`}>{toast.text}</div>}</div>
    </ToastContext.Provider>
  );
}

// ---- Layout
export function Panel({ title, side, children }: { title?: ReactNode; side?: ReactNode; children: ReactNode }) {
  return (
    <section className="mgr-panel">
      {(title || side) && <header><h2>{title}</h2><div className="mgr-side">{side}</div></header>}
      {children}
    </section>
  );
}

/** Shown in place of content while a page has nothing to display yet, or above it after a failed refresh. */
export function LoadState({ error, loading, empty }: { error: ApiError | null; loading: boolean; empty: boolean }) {
  if (error) return <p className="mgr-note bad" role="alert">{error.message}</p>;
  if (loading && empty) return <p className="mgr-note">Loading…</p>;
  return null;
}

export type Tone = 'good' | 'warn' | 'bad' | 'idle';
const MARK: Record<Tone, string> = { good: '●', warn: '▲', bad: '■', idle: '○' };
/** State is always said in words; the shape and colour only make it quicker to spot. */
export const Status = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`mgr-status ${tone}`}><i aria-hidden="true">{MARK[tone]}</i>{children}</span>;

export function Tile({ label, value, change, note }: { label: string; value: ReactNode; change?: { now: number; before: number }; note?: string }) {
  let delta: ReactNode = null;
  if (change && change.before > 0) {
    const pct = Math.round(((change.now - change.before) / change.before) * 100);
    delta = <span className={pct > 0 ? 'up' : pct < 0 ? 'down' : ''}>{pct > 0 ? '▲' : pct < 0 ? '▼' : ''} {Math.abs(pct)}% <em>vs previous period</em></span>;
  }
  return <div className="mgr-tile"><small>{label}</small><b>{value}</b>{delta || (note && <span>{note}</span>)}</div>;
}

export function Table({ head, rows, empty }: { head: ReactNode[]; rows: { key: string | number; cells: ReactNode[]; onOpen?: () => void }[]; empty: string }) {
  if (!rows.length) return <p className="mgr-note">{empty}</p>;
  return (
    <div className="mgr-scroll">
      <table className="mgr-table">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.onOpen ? 'open' : ''} onClick={r.onOpen}>{r.cells.map((c, i) => <td key={i}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, per, total, onPage }: { page: number; per: number; total: number; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(total / per));
  return (
    <div className="mgr-pager">
      <span>{num(total)} {total === 1 ? 'result' : 'results'}</span>
      {last > 1 && <><button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page} of {last}</span><button type="button" disabled={page >= last} onClick={() => onPage(page + 1)}>Next</button></>}
    </div>
  );
}

/** Search box that waits for a pause in typing. */
export function Search({ placeholder, onSearch }: { placeholder: string; onSearch: (q: string) => void }) {
  const [v, setV] = useState('');
  const cb = useRef(onSearch);
  cb.current = onSearch;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => cb.current(v.trim()), 300);
    return () => clearTimeout(t);
  }, [v]);
  return <input type="search" aria-label={placeholder} placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} />;
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}

// ---- Dialogs
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={`mgr-modal ${wide ? 'wide' : ''}`} aria-labelledby={id} onClose={onClose} onMouseDown={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <header><h2 id={id}>{title}</h2><button type="button" className="quiet" aria-label="Close" onClick={() => ref.current?.close()}>✕</button></header>
      <div className="mgr-modal-body">{children}</div>
    </dialog>
  );
}

export interface Field {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'textarea' | 'checkbox' | 'select' | 'color';
  value?: string | number | boolean;
  options?: readonly (readonly [string, string])[];
  help?: string;
  required?: boolean;
  step?: string;
  readOnly?: boolean;
}
export type Values = Record<string, string | boolean>;
export interface Ask { title: string; text?: ReactNode; fields?: Field[]; submit: string; danger?: boolean; run: (v: Values) => Promise<string | void> }

/** One dialog for every action: says what will happen, collects what is needed, shows errors in place. */
export function AskDialog({ ask, onDone }: { ask: Ask; onDone: (changed: boolean) => void }) {
  const toast = useToast();
  const [v, setV] = useState<Values>(() => Object.fromEntries((ask.fields || []).map((f) => [f.name, f.type === 'checkbox' ? !!f.value : String(f.value ?? '')])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      toast((await ask.run(v)) || 'Done.');
      onDone(true);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title={ask.title} onClose={() => onDone(false)}>
      <form onSubmit={submit} className="mgr-form">
        {ask.text && <div className="mgr-text">{ask.text}</div>}
        {(ask.fields || []).map((f) => <FieldInput key={f.name} f={f} value={v[f.name]} onChange={(x) => setV((p) => ({ ...p, [f.name]: x }))} />)}
        {error && <p className="mgr-note bad" role="alert">{error}</p>}
        <footer>
          <button type="button" className="quiet" onClick={() => onDone(false)}>Cancel</button>
          <button type="submit" className={ask.danger ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Working…' : ask.submit}</button>
        </footer>
      </form>
    </Modal>
  );
}

export function FieldInput({ f, value, onChange }: { f: Field; value: string | boolean; onChange: (v: string | boolean) => void }) {
  const common = { required: f.required, readOnly: f.readOnly };
  if (f.type === 'checkbox') return <label className="mgr-check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /><span>{f.label}{f.help && <small>{f.help}</small>}</span></label>;
  return (
    <label className="mgr-field">
      <span>{f.label}</span>
      {f.type === 'textarea' ? <textarea rows={4} {...common} value={String(value)} onChange={(e) => onChange(e.target.value)} />
        : f.type === 'select' ? <select value={String(value)} onChange={(e) => onChange(e.target.value)}>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          : <input type={f.type || 'text'} step={f.step} autoComplete="off" {...common} value={String(value)} onChange={(e) => onChange(e.target.value)} />}
      {f.help && <small>{f.help}</small>}
    </label>
  );
}

// ---- Charts: one series each, so the heading names it and no legend is needed
export function DailyChart({ label, dates, values, format = num }: { label: string; dates: string[]; values: number[]; format?: (n: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(480);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(220, e.contentRect.width)));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 150, L = 46, R = 12, T = 12, B = 22;
  const peak = Math.max(...values, 0);
  const pow = 10 ** Math.floor(Math.log10(Math.max(peak, 1)));
  const top = Math.max(4, [1, 2, 4, 5, 10].map((m) => m * pow).find((m) => m >= peak) || peak);
  const x = (i: number) => L + (i / Math.max(1, values.length - 1)) * (w - L - R);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const compact = (n: number) => (n >= 10000 ? `${n / 1000}K` : num(n));
  const pick = (px: number) => setAt(Math.max(0, Math.min(values.length - 1, Math.round(((px - L) / (w - L - R)) * (values.length - 1)))));
  return (
    <figure className="mgr-chart" ref={box}>
      <svg width={w} height={H} role="img" tabIndex={0} aria-label={`${label}, ${values.length} days, highest ${format(peak)}`}
        onPointerMove={(e) => pick(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAt((p) => Math.max(0, Math.min(values.length - 1, (p ?? values.length) + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
        {[0, top / 2, top].map((g) => <g key={g}><line className="grid" x1={L} x2={w - R} y1={y(g)} y2={y(g)} /><text x={L - 8} y={y(g) + 4} textAnchor="end">{compact(g)}</text></g>)}
        <text x={L} y={H - 4}>{day(dates[0])}</text>
        <text x={w - R} y={H - 4} textAnchor="end">{day(dates[dates.length - 1])}</text>
        <path className="wash" d={`${line}L${x(values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} />
        <path className="line" d={line} />
        {at !== null && <><line className="cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} /><circle cx={x(at)} cy={y(values[at])} r={4.5} /></>}
      </svg>
      {at !== null && <div className="mgr-tip" style={{ left: Math.min(w - 130, Math.max(0, x(at) - 60)) }}><b>{format(values[at])}</b><span>{day(dates[at])}</span></div>}
      <details><summary>Show as table</summary><div className="mgr-scroll tall"><table className="mgr-table"><tbody>{dates.map((d, i) => <tr key={d}><td>{day(d)}</td><td>{format(values[i])}</td></tr>).reverse()}</tbody></table></div></details>
    </figure>
  );
}

export function Bars({ rows, empty }: { rows: { label: string; value: number; note?: string }[]; empty: string }) {
  if (!rows.length) return <p className="mgr-note">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return <ul className="mgr-bars">{rows.map((r) => <li key={r.label} title={r.note}><span>{r.label}</span><i><b style={{ width: `${(r.value / max) * 100}%` }} /></i><em>{num(r.value)}</em>{r.note && <small>{r.note}</small>}</li>)}</ul>;
}

export function Meter({ label, used, total, text }: { label: string; used: number; total: number | null; text: string }) {
  const pct = total ? Math.min(100, (used / total) * 100) : 0;
  const tone: Tone = pct >= 90 ? 'bad' : pct >= 75 ? 'warn' : 'good';
  return (
    <div className="mgr-meter">
      <span>{label}</span><em>{text}{total && pct >= 75 ? <Status tone={tone}>{pct >= 90 ? 'Nearly full' : 'Filling up'}</Status> : null}</em>
      {total ? <div className={tone} role="meter" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><b style={{ width: `${pct}%` }} /></div> : null}
    </div>
  );
}
