import { useEffect, useState } from 'react';
import { RemotePlayer } from '../net/multiplayer';
import { ARENA_WEAPONS, arenaState, TeamId } from '../utils/arenaState';

export function ArenaLobby({
  playerName,
  team,
  remotePlayers,
  onPickTeam,
  onStart,
  onExit
}: {
  playerName: string;
  team: TeamId;
  remotePlayers: Map<string, RemotePlayer>;
  onPickTeam: (t: TeamId) => void;
  onStart: () => void;
  onExit: () => void;
}) {
  const [ready, setReady] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [weapon, setWeapon] = useState(arenaState.weaponIdx);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      arenaState.weaponIdx = weapon;
      onStart();
      return;
    }
    const id = setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(id);
  }, [countdown, onStart, weapon]);

  const handleConfirm = () => {
    setReady(true);
    setCountdown(3);
  };

  const remotes = Array.from(remotePlayers.values());
  const alphaSlots = [
    ...(team === 'alpha' ? [{ name: `${playerName} (You)`, status: ready ? 'READY' : 'WAITING', you: true }] : []),
    ...remotes.filter((_, i) => i % 2 === 0).map((r) => ({ name: r.name, status: 'READY', you: false })),
    { name: 'Alpha-Bot 02', status: 'READY', you: false },
    { name: 'Alpha-Bot 03', status: 'READY', you: false },
    { name: 'Alpha-Bot 04', status: 'READY', you: false }
  ].slice(0, 4);

  const bravoSlots = [
    ...(team === 'bravo' ? [{ name: `${playerName} (You)`, status: ready ? 'READY' : 'WAITING', you: true }] : []),
    ...remotes.filter((_, i) => i % 2 === 1).map((r) => ({ name: r.name, status: 'READY', you: false })),
    { name: 'Bravo-Bot 01', status: 'READY', you: false },
    { name: 'Bravo-Bot 02', status: 'READY', you: false },
    { name: 'Bravo-Bot 03', status: 'READY', you: false },
    { name: 'Bravo-Bot 04', status: 'READY', you: false }
  ].slice(0, 4);

  return (
    <div className="tdm-lobby">
      <div className="tdm-card">
        <header className="tdm-head">
          <div>
            <span className="tdm-badge">4V4 TEAM DEATHMATCH · WAREHOUSE ARENA</span>
            <h2>Match Waiting Room</h2>
            <small>First squad to <b>40 Eliminations</b> wins · Separate standalone battlefield map</small>
          </div>
          <button type="button" className="tdm-exit" onClick={onExit}>← Back to City</button>
        </header>

        <div className="tdm-teams">
          <div className={`tdm-team alpha ${team === 'alpha' ? 'mine' : ''}`}>
            <div className="tdm-team-head">
              <b>ALPHA SQUAD (RED)</b>
              <button type="button" onClick={() => onPickTeam('alpha')}>
                {team === 'alpha' ? 'Joined' : 'Join Red'}
              </button>
            </div>
            {alphaSlots.map((p, i) => (
              <div key={i} className={`tdm-slot ${p.you ? 'you' : ''}`}>
                <span>{p.name}</span>
                <em className={p.status === 'READY' ? 'ok' : ''}>{p.status}</em>
              </div>
            ))}
          </div>

          <div className="tdm-vs">
            <strong>VS</strong>
            <small>4v4</small>
          </div>

          <div className={`tdm-team bravo ${team === 'bravo' ? 'mine' : ''}`}>
            <div className="tdm-team-head">
              <b>BRAVO SQUAD (BLUE)</b>
              <button type="button" onClick={() => onPickTeam('bravo')}>
                {team === 'bravo' ? 'Joined' : 'Join Blue'}
              </button>
            </div>
            {bravoSlots.map((p, i) => (
              <div key={i} className={`tdm-slot ${p.you ? 'you' : ''}`}>
                <span>{p.name}</span>
                <em className={p.status === 'READY' ? 'ok' : ''}>{p.status}</em>
              </div>
            ))}
          </div>
        </div>

        <div className="tdm-loadout">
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

        <div className="tdm-footer">
          <div className="tdm-status">
            {countdown !== null
              ? <>Match launching in <b>{countdown}s</b>...</>
              : <>Queue Ready · 8/8 slots filled · Ping ~18 ms</>}
          </div>
          <div className="tdm-btns">
            {countdown !== null ? (
              <button type="button" className="tdm-cancel" onClick={() => { setCountdown(null); setReady(false); }}>
                Cancel
              </button>
            ) : (
              <button type="button" className="tdm-start" onClick={handleConfirm}>
                READY &amp; ENTER ARENA
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
