import { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';

const TIPS = [
  'Counter-strafe (stop briefly before firing) to reset Counter-Strike weapon accuracy.',
  'Lean left/right with Q & E around concrete cover to expose less of your hitbox.',
  'Wooden crates allow wallbang penetration at reduced damage; steel containers stop bullets.',
  'Hold Left Alt to 360° Free-Look while sprinting toward the shrinking Blue Zone.',
  'Press F near a fallen enemy Death Box to loot weapons, armor plates, ammo & medkits.',
  'Toggle Auto / Single fire mode with [B] during long-range engagements.'
];

export function BootScreen({ onReady }: { onReady: () => void }) {
  // The page behind redraws many times a second with a new function each time, which must not start the bar again
  const ready = useRef(onReady);
  ready.current = onReady;
  const [stage, setStage] = useState<'splash' | 'loading'>('splash');
  const [pct, setPct] = useState(0);
  const [status, setStatus] = useState('Initializing WebGL Tactical Engine...');
  const [tipIdx] = useState(() => Math.floor(Math.random() * TIPS.length));

  useEffect(() => {
    const t = window.setTimeout(() => setStage('loading'), 950);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (stage !== 'loading') return;
    let alive = true;
    const steps: { p: number; s: string }[] = [
      { p: 18, s: 'Unlocking spatial Web Audio synthesizer...' },
      { p: 42, s: 'Verifying soldier rig & PBR shaders...' },
      { p: 68, s: 'Checking IndexedDB DLC map cache...' },
      { p: 88, s: 'Connecting to cloud profile & manifest...' },
      { p: 100, s: 'Deployment ready.' }
    ];
    let idx = 0;
    const id = window.setInterval(() => {
      if (!alive) return;
      const cur = steps[idx++];
      if (cur) {
        setPct(cur.p);
        setStatus(cur.s);
      } else {
        window.clearInterval(id);
        ready.current();
      }
    }, 340);
    return () => { alive = false; window.clearInterval(id); };
  }, [stage]);

  const skipAndUnlock = () => {
    soundEngine.init();
    onReady();
  };

  return (
    <div className="boot-screen" onClick={skipAndUnlock}>
      {stage === 'splash' ? (
        <div className="boot-splash">
          <div className="studio-emblem">ER</div>
          <h1>EMPIRE <span>RULE</span></h1>
          <small>BY MADHUKARGUMANJU · MULTI-MODE 3D ENGINE</small>
        </div>
      ) : (
        <div className="boot-loading">
          <div className="bl-brand">
            <b>EMPIRE RULE</b>
            <span>BY MADHUKARGUMANJU · SEASON 01</span>
          </div>
          <div className="bl-bar-wrap">
            <div className="bl-meta">
              <span>{status}</span>
              <b>{pct}%</b>
            </div>
            <div className="bl-track"><i style={{ width: `${pct}%` }} /></div>
            <p className="bl-tip"><b>TIP:</b> {TIPS[tipIdx]}</p>
            <small className="bl-hint">Click anywhere to unlock audio &amp; enter</small>
          </div>
        </div>
      )}
    </div>
  );
}
