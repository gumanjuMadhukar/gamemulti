import { useEffect, useRef, useState } from 'react';
import { RemotePlayer } from '../net/multiplayer';
import { ARENA_WEAPONS, arenaState, TeamId } from '../utils/arenaState';

export function ArenaLobby({
  playerName,
  roomCode,
  mpOnline,
  team,
  remotePlayers,
  onPickTeam,
  onStart,
  onExit
}: {
  playerName: string;
  roomCode: string;
  mpOnline: boolean;
  team: TeamId;
  remotePlayers: Map<string, RemotePlayer>;
  onPickTeam: (t: TeamId) => void;
  onStart: () => void;
  onExit: () => void;
}) {
  const [ready, setReady] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [weapon, setWeapon] = useState(arenaState.weaponIdx);
  const [botsOn, setBotsOn] = useState(arenaState.botsEnabled);
  const [copied, setCopied] = useState(false);
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;

  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode || 'SOLO'}`;

  const copyLink = () => {
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  };

  // Stable countdown interval that is NEVER cancelled by parent telemetry re-renders!
  useEffect(() => {
    if (!ready) {
      setCountdown(null);
      return;
    }
    setCountdown(3);
    const id = setInterval(() => {
      setCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(id);
          arenaState.weaponIdx = weapon;
          arenaState.botsEnabled = botsOn;
          setTimeout(() => onStartRef.current(), 20);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [ready, weapon, botsOn]);

  const remotes = Array.from(remotePlayers.values());
  const alphaSlots = [
    ...(team === 'alpha' ? [{ name: `${playerName} (You)`, status: ready ? 'READY' : 'WAITING', you: true }] : []),
    ...remotes.filter((_, i) => i % 2 === 0).map((r) => ({ name: r.name, status: 'ONLINE', you: false })),
    ...(botsOn
      ? [
          { name: 'Alpha-Bot 02', status: 'READY', you: false },
          { name: 'Alpha-Bot 03', status: 'READY', you: false },
          { name: 'Alpha-Bot 04', status: 'READY', you: false }
        ]
      : [])
  ].slice(0, 4);

  const bravoSlots = [
    ...(team === 'bravo' ? [{ name: `${playerName} (You)`, status: ready ? 'READY' : 'WAITING', you: true }] : []),
    ...remotes.filter((_, i) => i % 2 === 1).map((r) => ({ name: r.name, status: 'ONLINE', you: false })),
    ...(botsOn
      ? [
          { name: 'Bravo-Bot 01', status: 'READY', you: false },
          { name: 'Bravo-Bot 02', status: 'READY', you: false },
          { name: 'Bravo-Bot 03', status: 'READY', you: false },
          { name: 'Bravo-Bot 04', status: 'READY', you: false }
        ]
      : [])
  ].slice(0, 4);

  return (
    <div className="tdm-lobby">
      <div className="tdm-card">
        <header className="tdm-head">
          <div>
            <span className="tdm-badge">4V4 TEAM DEATHMATCH · WAREHOUSE ARENA</span>
            <h2>Match Waiting Room</h2>
            <small>
              Room <b>{roomCode || 'SOLO'}</b> · {mpOnline ? 'Online Multiplayer Room' : 'Local Bot Match'} · First squad to <b>40 Eliminations</b> wins
            </small>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="tdm-exit" onClick={copyLink}>
              {copied ? '✓ Link Copied!' : `Share Link (${roomCode || 'SOLO'})`}
            </button>
            <button type="button" className="tdm-exit" onClick={onExit}>← Back to City</button>
          </div>
        </header>

        <div className="tdm-teams">
          <div className={`tdm-team alpha ${team === 'alpha' ? 'mine' : ''}`}>
            <div className="tdm-team-head">
              <b>ALPHA SQUAD (RED)</b>
              <button type="button" onClick={() => onPickTeam('alpha')}>
                {team === 'alpha' ? 'Joined' : 'Join Red'}
              </button>
            </div>
            {alphaSlots.length === 0 ? <div className="tdm-slot"><span>Waiting for players...</span></div> : alphaSlots.map((p, i) => (
              <div key={i} className={`tdm-slot ${p.you ? 'you' : ''}`}>
                <span>{p.name}</span>
                <em className={p.status === 'READY' || p.status === 'ONLINE' ? 'ok' : ''}>{p.status}</em>
              </div>
            ))}
          </div>

          <div className="tdm-vs">
            <strong>VS</strong>
            <small>{botsOn ? '4v4' : 'PvP'}</small>
          </div>

          <div className={`tdm-team bravo ${team === 'bravo' ? 'mine' : ''}`}>
            <div className="tdm-team-head">
              <b>BRAVO SQUAD (BLUE)</b>
              <button type="button" onClick={() => onPickTeam('bravo')}>
                {team === 'bravo' ? 'Joined' : 'Join Blue'}
              </button>
            </div>
            {bravoSlots.length === 0 ? <div className="tdm-slot"><span>Waiting for players...</span></div> : bravoSlots.map((p, i) => (
              <div key={i} className={`tdm-slot ${p.you ? 'you' : ''}`}>
                <span>{p.name}</span>
                <em className={p.status === 'READY' || p.status === 'ONLINE' ? 'ok' : ''}>{p.status}</em>
              </div>
            ))}
          </div>
        </div>

        <div className="tdm-loadout" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div>
            <small>Primary Weapon Loadout</small>
            <div className="tdm-weapons">
              {ARENA_WEAPONS.map((w, i) => (
                <button
                  key={w.id}
                  type="button"
                  className={weapon === i ? 'active' : ''}
                  onClick={() => setWeapon(i)}
                >
                  <kbd>{w.key}</kbd> {w.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <small>AI Squad Fill</small>
            <button
              type="button"
              className="tdm-exit"
              onClick={() => { setBotsOn((v) => !v); arenaState.botsEnabled = !botsOn; }}
            >
              {botsOn ? 'Bots: ON (4v4)' : 'Bots: OFF (Players Only)'}
            </button>
          </div>
        </div>

        <div className="tdm-footer">
          <div className="tdm-status">
            {countdown !== null
              ? <>Match launching in <b>{countdown}s</b>...</>
              : <>Invite friends via <code>?room={roomCode || 'SOLO'}</code> or press Ready to start</>}
          </div>
          <div className="tdm-btns" style={{ display: 'flex', gap: 8 }}>
            {ready ? (
              <>
                <button
                  type="button"
                  className="tdm-start"
                  onClick={() => {
                    arenaState.weaponIdx = weapon;
                    arenaState.botsEnabled = botsOn;
                    onStartRef.current();
                  }}
                >
                  ENTER NOW
                </button>
                <button type="button" className="tdm-cancel" onClick={() => setReady(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="tdm-start" onClick={() => setReady(true)}>
                READY &amp; START MATCH
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
