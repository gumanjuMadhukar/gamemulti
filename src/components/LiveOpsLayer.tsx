import { closed, LiveOps } from '../net/liveOps';

/** Banner, update notice and the closed-for-maintenance screen, all set from the admin panel. */
export function LiveOpsLayer({ ops, screen, releaseId, staff, announcement, onLeaveMode }: {
  ops: LiveOps;
  screen: 'sign-in' | 'lobby' | 'playing';
  releaseId: string;
  staff: boolean;
  announcement: string;
  onLeaveMode: () => void;
}) {
  const global = ops.releases.find((r) => r.id === 'global');
  const mode = ops.releases.find((r) => r.id === releaseId);
  const shut = closed(global) ? global : closed(mode) ? mode : null;
  const mustUpdate = ops.newBuild && !!Number(global?.force_update);

  if (mustUpdate || (shut && !staff)) {
    return (
      <div className="live-gate" role="alertdialog" aria-labelledby="live-gate-title">
        <div>
          <h2 id="live-gate-title">{mustUpdate ? 'A new version is ready' : shut!.status === 'disabled' ? `${shut!.id === 'global' ? 'The game' : shut!.label} is closed` : 'Back soon'}</h2>
          <p>{mustUpdate ? 'Reload to keep playing. Your progress is saved.' : shut!.banner_message || (shut!.id === 'global' ? 'The game is being updated. Please try again in a little while.' : `${shut!.label} is being updated. The other modes are open.`)}</p>
          {mustUpdate || shut!.id === 'global'
            ? <button type="button" className="tdm-start" onClick={() => window.location.reload()}>{mustUpdate ? 'Reload' : 'Try again'}</button>
            : <button type="button" className="tdm-start" onClick={onLeaveMode}>Play something else</button>}
        </div>
      </div>
    );
  }

  // Standing banners stay out of a match, where they would cover the controls; announcements always show
  const inMenus = screen !== 'playing';
  const lines = [announcement, ...(inMenus ? ops.releases.filter((r) => r.banner_message).map((r) => (r.id === 'global' ? r.banner_message : `${r.label}: ${r.banner_message}`)) : [])].filter(Boolean);
  const offerUpdate = ops.newBuild && inMenus;
  if (!lines.length && !offerUpdate) return null;
  return (
    <div className={`live-banner ${screen}`} role="status">
      {lines.map((l) => <p key={l}>{l}</p>)}
      {offerUpdate && <p>A new version is ready. <button type="button" onClick={() => window.location.reload()}>Reload</button></p>}
    </div>
  );
}
