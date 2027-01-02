import { useState, useSyncExternalStore } from 'react';
import { LEVELS, SIZES } from '../../shared/royale.mjs';
import { game, play, toLobby, versionOf, watch } from './session';

const TELL: Record<string, string> = { easy: 'Bots miss often and hit softly', normal: 'A fair fight', hard: 'Sharp aim, quick reactions', expert: 'They rarely miss' };
const remembered = (() => { try { return JSON.parse(localStorage.getItem('empire_classic_v1') || '{}'); } catch { return {}; } })();

/** `squad` is how many are in the room; only its host can start for all of them */
export function RoyaleLobby({ name, party, squad = 1, onSquad, onExit }: { name: string; party: string; squad?: number; onSquad?: (size: string, level: string) => void; onExit: () => void }) {
  useSyncExternalStore(watch, versionOf);
  const [size, setSize] = useState<string>(remembered.size ?? 'squad');
  const [level, setLevel] = useState<string>(remembered.level ?? 'normal');
  const [code, setCode] = useState(party === 'SOLO' ? '' : party);
  const [, redraw] = useState(0);
  const go = (online: boolean) => {
    try { localStorage.setItem('empire_classic_v1', JSON.stringify({ size, level })); } catch { /* not remembered */ }
    play({ name, size, level, online, party: code });
    redraw((n) => n + 1);
  };
  const waiting = game.phase === 'waiting';
  return (
    <div className="rg-lobby" role="dialog" aria-label="Classic match">
      <div>
        <h1>Classic · Bhaktapur</h1>
        <p>40 players drop over 3 × 3 km of the real city. Find weapons, armour and backpacks, stay inside the shrinking circle, and be the last team standing. A match ends after 15 minutes at the latest.</p>
        {waiting ? (
          <div className="rg-wait">
            <h2>{game.online ? 'Looking for players' : 'Preparing the match'}</h2>
            {game.queue && <><p>{game.queue.n} {game.queue.n === 1 ? 'player' : 'players'} ready, starting in {game.queue.left}s. Bots fill the empty places.</p><p>{game.queue.names.slice(0, 12).join(', ')}</p></>}
            <button type="button" onClick={() => { toLobby(); redraw((n) => n + 1); }}>Cancel</button>
          </div>
        ) : (
          <>
            <h2>Team</h2>
            <div className="rg-choice">{Object.keys(SIZES).map((k) => <button key={k} type="button" aria-pressed={size === k} onClick={() => setSize(k)}><b>{k[0].toUpperCase() + k.slice(1)}</b><small>{['', 'On your own', 'Two players', '', 'Four players'][SIZES[k]]}</small></button>)}</div>
            <h2>Difficulty of the bots</h2>
            <div className="rg-choice">{Object.keys(LEVELS).map((k) => <button key={k} type="button" aria-pressed={level === k} onClick={() => setLevel(k)}><b>{LEVELS[k].name}</b><small>{TELL[k]}</small></button>)}</div>
            <label>Party code, to be on the same team as friends<input value={code} maxLength={8} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Anything you agree on" /></label>
            {game.error && <p className="rg-error">{game.error}</p>}
            <div className="rg-go">{onSquad && <button type="button" className="main" onClick={() => onSquad(size, level)}>Play online with your room ({squad})</button>}<button type="button" className={onSquad ? 'main plain' : 'main'} onClick={() => go(true)}>Play online with real players</button><button type="button" className="main plain" onClick={() => go(false)}>Play offline with bots</button><button type="button" onClick={() => { toLobby(); onExit(); }}>Back to the city</button></div>
            <p className="rg-keys"><kbd>W A S D</kbd> move <kbd>Shift</kbd> sprint <kbd>C</kbd> crouch <kbd>Space</kbd> jump <kbd>F</kbd> pick up, revive <kbd>Tab</kbd> backpack <kbd>1 2 3</kbd> weapons <kbd>R</kbd> reload <kbd>6 7 8</kbd> heal <kbd>G</kbd> grenade <kbd>M</kbd> map <kbd>V</kbd> first person <kbd>B</kbd> fire mode</p>
          </>
        )}
      </div>
    </div>
  );
}
