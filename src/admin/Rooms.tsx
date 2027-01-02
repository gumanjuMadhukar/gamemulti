import { useState } from 'react';
import { api, num, span, useLoad } from './api';
import { Ask, AskDialog, LoadState, Panel, Table, Tile } from './ui';
import { PageProps } from './AdminApp';

interface Room { code: string; name: string; mode: string; maxPlayers: number; hostId: string; createdAt: number; players: { id: string; name: string; muted: boolean }[] }
interface Data { players: number; uptimeSec: number; memoryMb: number; lagMs: number; latencyMs: number; rooms: Room[] }

export function Rooms({ isAdmin, go }: PageProps) {
  const { data, error, loading, reload } = useLoad<Data>('rooms.php', 5000);
  const [ask, setAsk] = useState<Ask | null>(null);
  const post = (b: object) => api<{ reached: number }>('rooms.php', b);
  const announce = (r?: Room): Ask => ({
    title: r ? `Message to room ${r.code}` : 'Message to everyone playing', submit: 'Send', fields: [{ name: 'text', label: 'Message', type: 'textarea', required: true, help: 'Up to 200 characters.' }],
    run: async (v) => { const x = await post({ action: 'announce', room: r?.code || '', text: v.text }); return `Sent to ${x.reached} ${x.reached === 1 ? 'player' : 'players'}.`; }
  });
  return (
    <>
      <LoadState error={error} loading={loading} empty={!data} />
      {error?.data.notConnected === true && isAdmin && <div className="mgr-filters"><button type="button" className="primary" onClick={() => go('connections')}>Connect the game server</button></div>}
      {data && <>
        {isAdmin && <div className="mgr-filters"><button type="button" className="primary" disabled={!data.players} onClick={() => setAsk(announce())}>Message everyone</button></div>}
        <div className="mgr-tiles">
          <Tile label="Players connected" value={num(data.players)} /><Tile label="Rooms" value={num(data.rooms.length)} />
          <Tile label="Server delay" value={`${data.lagMs} ms`} note={data.lagMs > 50 ? 'High: the server is struggling to keep up' : 'Healthy'} /><Tile label="Memory" value={`${data.memoryMb} MB`} /><Tile label="Running for" value={span(data.uptimeSec)} />
        </div>
        <Panel title="Rooms">
          <Table empty="Nobody is in a multiplayer room right now." head={['Room', 'Mode', 'Players', 'Open for', '']} rows={data.rooms.map((r) => ({ key: r.code, cells: [
            <><b>{r.code}</b><small>{r.name}</small></>, r.mode,
            <ul className="mgr-chips">{r.players.map((p) => <li key={p.id}>{p.name}{p.id === r.hostId && ' (host)'}<button type="button" aria-label={`Remove ${p.name}`} onClick={() => setAsk({ title: `Remove ${p.name}`, text: 'They are taken out of this room but can join again. To keep them out, suspend their account.', submit: 'Remove player', danger: true, run: async () => { await post({ action: 'kick', room: r.code, playerId: p.id }); return `${p.name} was removed.`; } })}>✕</button></li>)}</ul>,
            span((Date.now() - r.createdAt) / 1000),
            isAdmin && <span className="mgr-row-actions"><button type="button" onClick={() => setAsk(announce(r))}>Message</button><button type="button" onClick={() => setAsk({ title: `Close room ${r.code}`, text: `All ${r.players.length} players are sent back to the lobby.`, submit: 'Close room', danger: true, run: async () => { await post({ action: 'close_room', room: r.code }); return 'Room closed.'; } })}>Close</button></span>
          ] }))} />
        </Panel>
      </>}
      {ask && <AskDialog ask={ask} onDone={(c) => { setAsk(null); if (c) reload(); }} />}
    </>
  );
}
