import { useState } from 'react';
import { ago, api, bytes, num, span, useLoad, when } from './api';
import { Ask, AskDialog, LoadState, Meter, Panel, Status, Table, useToast } from './ui';
import { PageProps } from './AdminApp';

interface Health {
  php: { version: string; memoryLimit: string; opcache: boolean; missing: string[] };
  host: { load: number[] | null; memory: { total: number; used: number } | null; disk: { total: number; used: number } | null };
  db: { version: string; uptimeSec: number; connections: number; maxConnections: number; slowQueries: number; tables: { name: string; approx_rows: number; bytes: number }[] };
  certificate: { daysLeft: number; expiresAt: string; issuer: string } | null;
  gameServer: { configured: boolean; up: boolean; latencyMs: number | null; rooms: number | null; uptimeSec: number | null; error: string };
  cpanel: { connected: boolean; configured: boolean; error: string; usages: { label: string; usage: number; maximum: number | null; formatter: string | null }[] };
  cronLastRun: string | null; encryptionReady: boolean;
}
interface ClientError { fingerprint: string; message: string; source: string; build: string; hits: number; resolved: number; last_seen: string }

export function Server({ isAdmin, go }: PageProps) {
  const toast = useToast();
  const { data: h, error, loading, reload } = useLoad<Health>('server.php', 30000);
  const errors = useLoad<{ errors: ClientError[] }>('server.php?view=errors', 60000);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [log, setLog] = useState(false);
  const amount = (u: Health['cpanel']['usages'][number], n: number) => (u.formatter === 'format_bytes' ? bytes(n) : u.formatter === 'format_bytes_per_second' ? `${bytes(n)}/s` : u.formatter === 'percent' ? `${n}%` : num(n));
  const open = errors.data?.errors.filter((e) => !e.resolved) || [];
  return (
    <>
      <LoadState error={error} loading={loading} empty={!h} />
      {h && <>
        <Panel title="Services" side={isAdmin && <><button type="button" onClick={() => setAsk({ title: 'Back up the cPanel account', text: 'cPanel writes a full backup (files, databases, email) to the home directory. It runs in the background and can use a lot of disk space.', submit: 'Start backup', run: async () => { await api('server.php', { action: 'backup' }); return 'cPanel has started the backup.'; } })} disabled={!h.cpanel.connected}>Back up</button><button type="button" onClick={() => setAsk({ title: 'Clean up the database', text: 'Removes expired sign-ins, visits older than 180 days and error reports older than 60 days. Players, matches and payments are not touched.', submit: 'Clean up', run: async () => { const r = await api<{ removed: Record<string, number> }>('server.php', { action: 'clean_up' }); return `Removed ${Object.values(r.removed).reduce((a, b) => a + b, 0)} old rows.`; } })}>Clean up</button></>}>
          <Table empty="" head={['Service', 'Status', 'Details']} rows={[
            { key: 'web', cells: [<b>Website (PHP)</b>, <Status tone={h.php.missing.length ? 'bad' : 'good'}>{h.php.missing.length ? `Missing: ${h.php.missing.join(', ')}` : 'Running'}</Status>, `PHP ${h.php.version}, ${h.php.memoryLimit} memory limit, OPcache ${h.php.opcache ? 'on' : 'off (turn it on in cPanel for faster pages)'}`] },
            { key: 'db', cells: [<b>Database</b>, <Status tone={h.db.connections > h.db.maxConnections * 0.8 ? 'warn' : 'good'}>Running</Status>, `${h.db.version}, up ${span(h.db.uptimeSec)}, ${h.db.connections} of ${h.db.maxConnections} connections, ${num(h.db.slowQueries)} slow queries on this server`] },
            { key: 'game', cells: [<b>Multiplayer server</b>, <Status tone={!h.gameServer.configured ? 'idle' : h.gameServer.up ? 'good' : 'bad'}>{!h.gameServer.configured ? 'Not connected' : h.gameServer.up ? 'Running' : 'Not answering'}</Status>, h.gameServer.up ? `${h.gameServer.latencyMs} ms away, ${h.gameServer.rooms} ${h.gameServer.rooms === 1 ? 'room' : 'rooms'}, up ${span(h.gameServer.uptimeSec || 0)}` : h.gameServer.error || (isAdmin ? <button type="button" onClick={() => go('connections')}>Connect</button> : '')] },
            { key: 'tls', cells: [<b>HTTPS certificate</b>, h.certificate ? <Status tone={h.certificate.daysLeft < 7 ? 'bad' : h.certificate.daysLeft < 21 ? 'warn' : 'good'}>{h.certificate.daysLeft} days left</Status> : <Status tone="warn">Could not be checked</Status>, h.certificate ? `Expires ${when(h.certificate.expiresAt)}, ${h.certificate.issuer}` : ''] },
            { key: 'cron', cells: [<b>Scheduled job</b>, <Status tone={!h.cronLastRun ? 'warn' : Date.now() - Date.parse(h.cronLastRun) > 3600000 ? 'bad' : 'good'}>{h.cronLastRun ? `Last ran ${ago(h.cronLastRun)}` : 'Never ran'}</Status>, 'Finishes interrupted payments and cleans up every 10 minutes'] },
            { key: 'cp', cells: [<b>cPanel</b>, <Status tone={h.cpanel.connected ? 'good' : h.cpanel.configured ? 'bad' : 'idle'}>{h.cpanel.connected ? 'Connected' : h.cpanel.configured ? 'Connection failed' : 'Not connected'}</Status>, h.cpanel.error || (!h.cpanel.configured && isAdmin ? <button type="button" onClick={() => go('connections')}>Connect</button> : '')] }
          ]} />
        </Panel>
        <div className="mgr-grid">
          <Panel title="Load">
            {h.host.load && <Meter label="Processor load" used={0} total={null} text={h.host.load.map((l) => l.toFixed(2)).join(' · ') + '  (1, 5, 15 min)'} />}
            {h.host.memory && <Meter label="Server memory" used={h.host.memory.used} total={h.host.memory.total} text={`${bytes(h.host.memory.used)} of ${bytes(h.host.memory.total)}`} />}
            {h.host.disk && <Meter label="Server disk" used={h.host.disk.used} total={h.host.disk.total} text={`${bytes(h.host.disk.used)} of ${bytes(h.host.disk.total)}`} />}
            {h.cpanel.usages.map((u) => <Meter key={u.label} label={u.label} used={u.usage} total={u.maximum} text={`${amount(u, u.usage)}${u.maximum ? ` of ${amount(u, u.maximum)}` : ''}`} />)}
            {!h.host.load && !h.host.memory && !h.cpanel.usages.length && <p className="mgr-note">This host hides its load from PHP. Connect cPanel to see your account’s usage.</p>}
          </Panel>
          <Panel title="Database tables"><div className="mgr-scroll tall"><Table empty="" head={['Table', 'Rows (estimate)', 'Size']} rows={h.db.tables.map((t) => ({ key: t.name, cells: [t.name, num(t.approx_rows ?? 0), bytes(Number(t.bytes) || 0)] }))} /></div></Panel>
        </div>
      </>}
      <Panel title="Errors in players’ browsers" side={open.length > 0 && <span className="mgr-note">{open.length} open</span>}>
        <LoadState error={errors.error} loading={errors.loading} empty={!errors.data} />
        {errors.data && <Table empty="No errors have been reported." head={['Error', 'Times', 'Last seen', 'Build', '']} rows={errors.data.errors.map((e) => ({ key: e.fingerprint, cells: [<><span className={e.resolved ? 'mgr-dim' : ''}>{e.message}</span><small>{e.source}</small></>, num(e.hits), ago(e.last_seen), e.build || '–', <button type="button" onClick={async () => { try { await api('server.php', { action: 'resolve_error', fingerprint: e.fingerprint, resolved: !e.resolved }); errors.reload(); } catch (x) { toast((x as Error).message, true); } }}>{e.resolved ? 'Reopen' : 'Mark fixed'}</button>] }))} />}
      </Panel>
      {isAdmin && <Panel title="Server error log" side={<button type="button" onClick={() => setLog((v) => !v)}>{log ? 'Hide' : 'Show'}</button>}>{log && <Log />}</Panel>}
      {ask && <AskDialog ask={ask} onDone={(c) => { setAsk(null); if (c) reload(); }} />}
    </>
  );
}

function Log() {
  const { data, error, loading, reload } = useLoad<{ source: string; hint?: string; lines: { at: number; text: string }[] }>('server.php?view=log');
  return (
    <>
      <LoadState error={error} loading={loading} empty={!data} />
      {data && <><p className="mgr-note">{data.source}. {data.hint} <button type="button" onClick={reload}>Refresh</button></p>{data.lines.length ? <pre className="mgr-log">{data.lines.map((l) => (l.at ? `${new Date(l.at * 1000).toLocaleString()}  ${l.text}` : l.text)).join('\n')}</pre> : <p className="mgr-note">The log is empty.</p>}</>}
    </>
  );
}
