import { useState } from 'react';
import { money, num, title, useLoad } from './api';
import { Bars, Choice, DailyChart, LoadState, Panel, Status, Tile } from './ui';
import { PageProps } from './AdminApp';

type Pair = { now: number; before: number };
interface Data {
  days: number; dates: string[];
  online: { mode: string; n: number }[];
  totals: { players: number; signups: Pair; visits: Pair; matches: Pair; avgMinutes: number; npr: Pair | null; usd: Pair | null };
  daily: { visits: number[]; signups: number[]; matches: number[]; npr: number[] | null };
  byMode: Row[]; byDevice: Row[]; byQuality: Row[];
  attention: { manualPayments: number; openErrors: number; notLive: { label: string; status: string }[] };
}
type Row = { label: string; n: number; fps: number | null };

export function Overview({ go }: PageProps) {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const { data, error, loading } = useLoad<Data>(`overview.php?days=${days}`, 30000);
  const bars = (rows: Row[]) => rows.map((r) => ({ label: title(r.label || 'unknown'), value: r.n, note: r.fps ? `${r.fps} FPS on average` : undefined }));
  const online = data?.online.reduce((a, o) => a + o.n, 0) ?? 0;
  const a = data?.attention;
  return (
    <>
      <div className="mgr-filters"><Choice label="Period" value={days} onChange={setDays} options={[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']]} /></div>
      <LoadState error={error} loading={loading} empty={!data} />
      {data && a && (
        <div className={loading ? 'mgr-dim' : ''}>
          {(a.manualPayments > 0 || a.openErrors > 0 || a.notLive.length > 0) && (
            <ul className="mgr-todo">
              {a.manualPayments > 0 && <li><Status tone="warn">{a.manualPayments} bank {a.manualPayments === 1 ? 'transfer is' : 'transfers are'} waiting for approval</Status><button type="button" onClick={() => go('payments')}>Review</button></li>}
              {a.openErrors > 0 && <li><Status tone="warn">{a.openErrors} game {a.openErrors === 1 ? 'error' : 'errors'} reported this week</Status><button type="button" onClick={() => go('server')}>See errors</button></li>}
              {a.notLive.map((m) => <li key={m.label}><Status tone="bad">{m.label} is {m.status === 'disabled' ? 'switched off' : 'in maintenance'}</Status><button type="button" onClick={() => go('releases')}>Change</button></li>)}
            </ul>
          )}
          <div className="mgr-tiles">
            <Tile label="Online now" value={num(online)} note={data.online.map((o) => `${o.n} ${o.mode}`).join(' · ') || 'Nobody at the moment'} />
            <Tile label="Visits" value={num(data.totals.visits.now)} change={data.totals.visits} />
            <Tile label="New accounts" value={num(data.totals.signups.now)} change={data.totals.signups} note={`${num(data.totals.players)} in total`} />
            <Tile label="Matches" value={num(data.totals.matches.now)} change={data.totals.matches} note="By signed-in players" />
            <Tile label="Average visit" value={`${data.totals.avgMinutes} min`} />
            {data.totals.npr && <Tile label="Top-ups" value={money(data.totals.npr.now, 'NPR')} change={data.totals.npr} note={data.totals.usd!.now > 0 ? `plus ${money(data.totals.usd!.now, 'USD')} by card` : undefined} />}
          </div>
          <div className="mgr-grid">
            <Panel title="Visits per day"><DailyChart label="Visits" dates={data.dates} values={data.daily.visits} /></Panel>
            <Panel title="Matches per day"><DailyChart label="Matches" dates={data.dates} values={data.daily.matches} /></Panel>
            <Panel title="New accounts per day"><DailyChart label="New accounts" dates={data.dates} values={data.daily.signups} /></Panel>
            {data.daily.npr && <Panel title="Top-ups per day, NPR"><DailyChart label="Top-ups" dates={data.dates} values={data.daily.npr} format={(n) => money(n, 'NPR')} /></Panel>}
          </div>
          <div className="mgr-grid three">
            <Panel title="Visits by mode"><Bars rows={bars(data.byMode)} empty="No visits in this period." /></Panel>
            <Panel title="Visits by device"><Bars rows={bars(data.byDevice)} empty="No visits in this period." /></Panel>
            <Panel title="Visits by graphics preset"><Bars rows={bars(data.byQuality)} empty="No visits in this period." /></Panel>
          </div>
        </div>
      )}
    </>
  );
}
