import { useEffect, useMemo, useState } from 'react';
import { bindsFor, Situation, SITUATIONS } from '../data/controls';
import { VICE_MISSIONS } from '../data/missions';

/** Key caps by row: what is printed, the name used in the table of controls, and the width in key units */
const ROWS: [string, string?, number?][][] = [
  [['Esc'], ['', '-', 0.6], ['F1'], ['F2'], ['F3'], ['F4'], ['', '-', 0.5], ['F5'], ['F6'], ['F7'], ['F8'], ['', '-', 0.5], ['F9'], ['F10'], ['F11'], ['F12']],
  [['`'], ['1'], ['2'], ['3'], ['4'], ['5'], ['6'], ['7'], ['8'], ['9'], ['0'], ['-'], ['='], ['Back', 'Backspace', 1.9]],
  [['Tab', 'Tab', 1.45], ['Q'], ['W'], ['E'], ['R'], ['T'], ['Y'], ['U'], ['I'], ['O'], ['P'], ['['], [']'], ['\\', '\\', 1.45]],
  [['Caps', 'Caps', 1.7], ['A'], ['S'], ['D'], ['F'], ['G'], ['H'], ['J'], ['K'], ['L'], [';'], ["'"], ['Enter', 'Enter', 2.2]],
  [['Shift', 'Shift', 2.2], ['Z'], ['X'], ['C'], ['V'], ['B'], ['N'], ['M'], [','], ['.'], ['/'], ['Shift', '-', 2.7]],
  [['Ctrl', 'Ctrl', 1.5], ['Win', '-', 1.2], ['Alt', 'Alt', 1.3], ['Space', 'Space', 6.2], ['Alt', '-', 1.3], ['Fn', '-', 1.2], ['Ctrl', '-', 1.5]]
];

const MANUAL: [string, string[]][] = [
  ['Getting around', ['Hold W to ride and Shift for full throttle. Your bike leans into corners, so slow down before you turn.', 'Click the small map for the whole valley. Search for a temple or town, follow the orange line, or choose Travel to.', 'Traffic keeps left. Hitting people or vehicles costs you health and money.', 'Fill up at a petrol station with E when the fuel bar runs low.']],
  ['Getting off and looking about', ['Stop, then press F. Walk with W A S D and sprint with Shift.', 'You can climb Nyatapola and the other great temples by their front steps.', 'Press N to greet people with a namaste.']],
  ['Shops', ['Look for a red sign and press E at the counter.', 'Pick something with the number keys, type it, or press Speak and say “biscuit dinus”.', 'The shopkeeper fetches it, you pay, and it goes into your bag. Press Z to eat and get health back.']],
  ['Cars', ['Walk up to any car, taxi or tempo and press F. The driver gets out, not happily.', 'In Vice City mode the police notice: that adds a star. Stay out of sight until it fades.', 'Steer with A and D and slide with Space. Leave the car with F, and it will wait for you.']],
  ['Battle Arena', ['Open the trip menu with M and choose Battle Arena. Pick a map and your team size, then Start.', 'Buy weapons with B. Aim with the right mouse button and fire with the left.', 'Stay inside the white circle. Crouch behind cover to be harder to hit.']],
  ['Classic match: landing and looting', ['Open the trip menu with M, choose Classic Battle, then your team size and how good the bots should be. Friends who type the same party code land on your team.', 'Press F to jump from the plane and steer with the mouse. Hold W to dive faster; the parachute opens by itself.', 'Everyone starts with a pistol. Walk over weapons, armour, backpacks and medicine and press F. Level 3 armour and backpacks are the best, and the strongest sniper rifle only comes in the red airdrops.', 'Shotguns win up close, rifles in the middle, snipers from far away. Hits to the head hurt most.']],
  ['Classic match: staying alive', ['Blue hurts: be inside the white circle before it closes. It hurts more each time.', 'At zero health you are down, not dead. A teammate can hold F beside you for 8 seconds to get you up.', 'If a teammate dies, pick up their tag and take it to a blue tower on the map to call them back. Towers work for the first 10 minutes.', 'The last team alive wins. After 15 minutes the match ends for everyone.']]
];

/** Keyboard and mouse diagram for each situation, and a short manual */
export function ControlsGuideModal({ onClose, start = 'foot' }: { onClose: () => void; start?: Situation }) {
  const [tab, setTab] = useState<Situation | 'manual' | 'missions'>(start);
  const [lit, setLit] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'F10') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
      // Press any key to see what it does
      const name = e.key === ' ' ? 'Space' : e.key === 'Control' ? 'Ctrl' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (/^F\d+$|^Alt$|^Tab$/.test(name)) e.preventDefault();
      setLit(name);
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const binds = useMemo(() => (tab === 'manual' || tab === 'missions' ? [] : bindsFor(tab)), [tab]);
  const does = (k: string) => binds.filter((b) => b.keys.includes(k)).map((b) => b.does).join(', ');
  const groups = ['Move', 'Act', 'Fight', 'View', 'Menus'] as const;

  return (
    <div className="guide" role="dialog" aria-modal="true" aria-label="Controls and manual" onClick={onClose}>
      <div className="guide-card" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Controls</h2>
          <nav>
            {SITUATIONS.map((s) => <button key={s.id} type="button" aria-pressed={tab === s.id} onClick={() => setTab(s.id)}>{s.name}</button>)}
            <button type="button" aria-pressed={tab === 'manual'} onClick={() => setTab('manual')}>How to play</button>
            <button type="button" aria-pressed={tab === 'missions'} onClick={() => setTab('missions')}>Missions</button>
          </nav>
          <button type="button" className="guide-back" onClick={onClose}>Back <kbd>Esc</kbd></button>
        </header>
        {binds.length > 0 && (
          <>
            <div className="guide-board">
              <div className="guide-keys">
                {ROWS.map((row, r) => (
                  <div key={r}>
                    {row.map(([cap, name = cap, w = 1], i) => {
                      const what = name === '-' ? '' : does(name);
                      return cap ? (
                        <span key={i} style={{ flexGrow: w }} className={`${what ? 'on' : ''} ${lit === name && what ? 'lit' : ''}`} title={what || undefined}>
                          <b>{cap}</b>{what && <i>{what}</i>}
                        </span>
                      ) : <span key={i} style={{ flexGrow: w }} className="gap" />;
                    })}
                  </div>
                ))}
              </div>
              <div className="guide-mouse">
                <svg viewBox="0 0 150 210" aria-hidden="true">
                  <path d="M75 6C34 6 16 34 16 74v62c0 40 24 68 59 68s59-28 59-68V74c0-40-18-68-59-68Z" fill="#26282b" stroke="#f0a92b" strokeWidth="2.5" />
                  <path d="M16 88h118M75 6v82" stroke="#f0a92b" strokeWidth="2" fill="none" />
                  <rect x="66" y="30" width="18" height="36" rx="9" fill="#4a3a17" stroke="#f0a92b" strokeWidth="2" />
                </svg>
                <dl>
                  {([['LMB', 'Left button'], ['RMB', 'Right button'], ['Scroll', 'Wheel'], ['Mouse', 'Move']] as const).map(([k, name]) => does(k) && <div key={k}><dt>{name}</dt><dd>{does(k)}</dd></div>)}
                </dl>
              </div>
            </div>
            <div className="guide-list">
              {groups.map((g) => {
                const list = binds.filter((b) => b.group === g);
                return list.length > 0 && (
                  <section key={g}>
                    <h3>{g}</h3>
                    {list.map((b) => <p key={b.keys.join() + b.does}><span>{b.keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>{b.does}</p>)}
                  </section>
                );
              })}
            </div>
          </>
        )}
        {tab === 'manual' && <div className="guide-text">{MANUAL.map(([t, lines]) => <section key={t}><h3>{t}</h3>{lines.map((l) => <p key={l}>{l}</p>)}</section>)}</div>}
        {tab === 'missions' && (
          <div className="guide-text">
            <section><h3>How missions work</h3><p>Press L to open the mission list and start one. Follow the orange line on the map to each marker before the time runs out.</p><p>Story missions belong to Vice City mode, which you choose in the trip menu (M).</p></section>
            {VICE_MISSIONS.map((m, i) => <section key={m.id}><h3>{i + 1}. {m.title}</h3><p>{m.briefing}</p>{m.stages.map((s, n) => <p key={n} className="stage">{n + 1}. {s.label}</p>)}</section>)}
          </div>
        )}
      </div>
    </div>
  );
}
