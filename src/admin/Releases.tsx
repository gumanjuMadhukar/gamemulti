import { useState } from 'react';
import { GameReleaseConfig } from '../types';
import { ago, api, span, title, useLoad, when } from './api';
import { Ask, AskDialog, LoadState, Panel, Status, Table, Tone } from './ui';
import { PageProps } from './AdminApp';

interface Run { id: number; status: string; conclusion: string | null; event: string; commit: string; sha: string; title: string; startedAt: string; updatedAt: string; url: string }
interface Deploys { live: { commit: string; builtAt: string } | null; runs: Run[]; problem: string; canDeploy: boolean }
const MODE: Record<string, [Tone, string]> = { live: ['good', 'Live'], beta: ['warn', 'Beta'], maintenance: ['bad', 'Maintenance'], disabled: ['bad', 'Switched off'] };

export function Releases({ isAdmin, go }: PageProps) {
  const modes = useLoad<{ releases: GameReleaseConfig[] }>('releases.php');
  const deploys = useLoad<Deploys>('releases.php?view=deploys', 20000);
  const [ask, setAsk] = useState<Ask | null>(null);
  const edit = (r: GameReleaseConfig): Ask => ({
    title: r.label, submit: 'Save and publish',
    text: r.id === 'global' ? 'Applies to the whole game, on top of each mode. Players notice within a minute.' : 'Players notice within a minute. Anyone in a match can finish it.',
    fields: [
      { name: 'status', label: 'Status', type: 'select', value: r.status, options: [['live', 'Live'], ['beta', 'Beta: open, marked as beta'], ['maintenance', 'Maintenance: closed for now'], ['disabled', 'Switched off']], help: 'Staff can still enter a closed mode to test it.' },
      { name: 'banner_message', label: 'Banner', value: r.banner_message, help: 'Shown at the top of the game. Leave empty for none.' },
      { name: 'xp_multiplier', label: 'XP multiplier', type: 'number', step: '0.1', value: r.xp_multiplier }, { name: 'bp_multiplier', label: 'BP multiplier', type: 'number', step: '0.1', value: r.bp_multiplier },
      { name: 'version', label: 'Version label', value: r.version },
      ...(r.id === 'global' ? [{ name: 'force_update', label: 'Require the newest version', type: 'checkbox' as const, value: !!r.force_update, help: 'Players on an older build must reload before they can go on.' }] : [])
    ],
    run: async (v) => { await api('releases.php', { id: r.id, ...v, xp_multiplier: Number(v.xp_multiplier), bp_multiplier: Number(v.bp_multiplier) }); return `${r.label} updated.`; }
  });
  const d = deploys.data;
  const good = d?.runs.filter((r) => r.conclusion === 'success') || [];
  const running = d?.runs.some((r) => r.status !== 'completed');
  const state = (r: Run): [Tone, string] => (r.status !== 'completed' ? ['warn', 'Running'] : r.conclusion === 'success' ? ['good', d?.live?.commit === r.commit ? 'Live now' : 'Succeeded'] : r.conclusion === 'cancelled' ? ['idle', 'Cancelled'] : ['bad', 'Failed']);
  const deploy = (r?: Run): Ask => ({
    title: r ? `Go back to ${r.commit}` : 'Deploy the newest version', submit: r ? 'Put this version live' : 'Deploy now', danger: !!r,
    text: r ? <><p>“{r.title}” from {when(r.startedAt)} replaces what is live now. The database is not rolled back.</p><p>The next push to develop deploys the newest code again.</p></> : 'Builds the develop branch and puts it on the live site. This usually takes about a minute.',
    run: async () => { await api('releases.php', { action: 'deploy', sha: r?.sha || '' }); setTimeout(deploys.reload, 4000); return 'Deploy started.'; }
  });
  return (
    <>
      <Panel title="Game modes">
        <LoadState error={modes.error} loading={modes.loading} empty={!modes.data} />
        {modes.data && <Table empty="" head={['Mode', 'Status', 'XP', 'BP', 'Banner', 'Version']} rows={modes.data.releases.map((r) => ({ key: r.id, onOpen: isAdmin ? () => setAsk(edit(r)) : undefined, cells: [isAdmin ? <button type="button" className="link"><b>{r.label}</b></button> : <b>{r.label}</b>, <Status tone={MODE[r.status][0]}>{MODE[r.status][1]}</Status>, `×${Number(r.xp_multiplier)}`, `×${Number(r.bp_multiplier)}`, r.banner_message || '–', r.version] }))} />}
      </Panel>
      <Panel title="Deploys to the live site" side={isAdmin && d && (d.canDeploy ? <button type="button" className="primary" disabled={running} onClick={() => setAsk(deploy())}>{running ? 'Deploy running' : 'Deploy newest'}</button> : <button type="button" onClick={() => go('connections')}>Connect GitHub to deploy from here</button>)}>
        <LoadState error={deploys.error} loading={deploys.loading} empty={!d} />
        {d && <>
          <p className="mgr-note">{d.live ? <>Live now: <b>{d.live.commit}</b>, built {ago(d.live.builtAt)}. This page is running <b>{__BUILD_ID__}</b>.</> : 'The live site has no build record yet, so this page cannot tell which version is live. The next deploy adds it.'}</p>
          {d.problem && <p className="mgr-note bad">{d.problem}</p>}
          <Table empty="No deploys found." head={['Version', 'Status', 'Started', 'Took', '']} rows={d.runs.map((r) => ({ key: r.id, cells: [
            <><b>{r.title}</b><small>{r.commit} · {r.event === 'push' ? 'pushed' : 'started by hand'}</small></>, <Status tone={state(r)[0]}>{state(r)[1]}</Status>, when(r.startedAt),
            r.status === 'completed' ? span((Date.parse(r.updatedAt) - Date.parse(r.startedAt)) / 1000).replace('0 min', 'under 1 min') : '–',
            <span className="mgr-row-actions"><a href={r.url} target="_blank" rel="noreferrer">Log</a>{d.canDeploy && good.includes(r) && d.live?.commit !== r.commit && <button type="button" disabled={running} onClick={() => setAsk(deploy(r))}>Go back to this</button>}</span>
          ] }))} />
        </>}
      </Panel>
      {ask && <AskDialog ask={ask} onDone={(c) => { setAsk(null); if (c) modes.reload(); }} />}
    </>
  );
}
