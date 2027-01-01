import { useState } from 'react';
import { Keybinds, UserSettings } from '../types';
import { Icon } from './Icon';

const BIND_LABELS: { key: keyof Keybinds; label: string }[] = [
  { key: 'moveForward', label: 'Move Forward' },
  { key: 'moveBack', label: 'Move Backward' },
  { key: 'moveLeft', label: 'Strafe Left' },
  { key: 'moveRight', label: 'Strafe Right' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'jump', label: 'Jump / Vault' },
  { key: 'crouch', label: 'Crouch' },
  { key: 'prone', label: 'Prone' },
  { key: 'leanLeft', label: 'Lean Left' },
  { key: 'leanRight', label: 'Lean Right' },
  { key: 'freeLook', label: 'Free Look (360°)' },
  { key: 'reload', label: 'Reload' },
  { key: 'fireMode', label: 'Fire Mode (Auto/Semi)' },
  { key: 'interact', label: 'Interact / Loot' }
];

export function SettingsModal({
  settings,
  onSave,
  onClose
}: {
  settings: UserSettings;
  onSave: (next: UserSettings) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'graphics' | 'audio' | 'controls' | 'crosshair' | 'sensitivity'>('graphics');
  const [draft, setDraft] = useState<UserSettings>(() => structuredClone(settings));
  const [rebinding, setRebinding] = useState<keyof Keybinds | null>(null);

  const patch = <K extends keyof UserSettings>(k: K, v: UserSettings[K]) => {
    setDraft((p) => ({ ...p, [k]: v }));
  };

  const listenBind = (k: keyof Keybinds, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (rebinding !== k) return;
    e.preventDefault();
    const val = e.key === ' ' ? ' ' : e.key.toLowerCase();
    setDraft((p) => ({ ...p, keybinds: { ...p.keybinds, [k]: val } }));
    setRebinding(null);
  };

  return (
    <div className="buy-backdrop" onClick={onClose} style={{ zIndex: 280 }}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <header className="buy-head">
          <div>
            <span className="cs-badge">SYSTEM CONFIGURATION · SYNCED TO MYSQL</span>
            <h3>Settings</h3>
          </div>
          <button type="button" className="x" onClick={onClose}><Icon name="close" /></button>
        </header>

        <div className="settings-tabs">
          {(['graphics', 'audio', 'controls', 'crosshair', 'sensitivity'] as const).map((t) => (
            <button key={t} type="button" className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="settings-body">
          {tab === 'graphics' && (
            <div className="set-list">
              <label>
                <span>Quality Preset</span>
                <select value={draft.quality} onChange={(e) => patch('quality', e.target.value as UserSettings['quality'])}>
                  <option value="low">Smooth (Performance)</option>
                  <option value="medium">Balanced (HD)</option>
                  <option value="high">Ultra (Cinematic)</option>
                </select>
              </label>
              <label>
                <span>WebGL Render Scale ({Math.round(draft.renderScale * 100)}%)</span>
                <input type="range" min={0.6} max={1.5} step={0.1} value={draft.renderScale} onChange={(e) => patch('renderScale', Number(e.target.value))} />
              </label>
              <label>
                <span>Target FPS Cap</span>
                <select value={draft.fpsCap} onChange={(e) => patch('fpsCap', Number(e.target.value))}>
                  <option value={30}>30 FPS</option>
                  <option value={60}>60 FPS</option>
                  <option value={90}>90 FPS</option>
                  <option value={120}>120 FPS (Uncapped)</option>
                </select>
              </label>
              <label className="chk">
                <input type="checkbox" checked={draft.shadows} onChange={(e) => patch('shadows', e.target.checked)} />
                <span>Real-time Soft Shadows</span>
              </label>
            </div>
          )}

          {tab === 'audio' && (
            <div className="set-list">
              <label>
                <span>Master Volume ({Math.round(draft.masterVol * 100)}%)</span>
                <input type="range" min={0} max={1} step={0.05} value={draft.masterVol} onChange={(e) => patch('masterVol', Number(e.target.value))} />
              </label>
              <label>
                <span>SFX &amp; Weapons ({Math.round(draft.sfxVol * 100)}%)</span>
                <input type="range" min={0} max={1} step={0.05} value={draft.sfxVol} onChange={(e) => patch('sfxVol', Number(e.target.value))} />
              </label>
              <label>
                <span>Radio &amp; Music ({Math.round(draft.radioVol * 100)}%)</span>
                <input type="range" min={0} max={1} step={0.05} value={draft.radioVol} onChange={(e) => patch('radioVol', Number(e.target.value))} />
              </label>
            </div>
          )}

          {tab === 'controls' && (
            <div className="bind-grid">
              {BIND_LABELS.map((b) => (
                <div key={b.key} className="bind-row">
                  <span>{b.label}</span>
                  <button
                    type="button"
                    className={rebinding === b.key ? 'listening' : ''}
                    onClick={() => setRebinding(b.key)}
                    onKeyDown={(e) => listenBind(b.key, e)}
                  >
                    {rebinding === b.key ? 'Press key...' : draft.keybinds[b.key] === ' ' ? 'SPACE' : draft.keybinds[b.key].toUpperCase()}
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'crosshair' && (
            <div className="set-list">
              <div className="xh-preview">
                <div className="crosshair-demo" style={{ ['--ch-col' as string]: draft.crosshairColor, ['--ch-sz' as string]: `${draft.crosshairSize}px`, ['--ch-gap' as string]: `${draft.crosshairGap}px` }}>
                  <i /><i /><i /><i />
                  {draft.crosshairDot && <span />}
                </div>
              </div>
              <label>
                <span>Color</span>
                <input type="color" value={draft.crosshairColor} onChange={(e) => patch('crosshairColor', e.target.value)} />
              </label>
              <label>
                <span>Line Length ({draft.crosshairSize}px)</span>
                <input type="range" min={4} max={18} step={1} value={draft.crosshairSize} onChange={(e) => patch('crosshairSize', Number(e.target.value))} />
              </label>
              <label>
                <span>Center Gap ({draft.crosshairGap}px)</span>
                <input type="range" min={2} max={16} step={1} value={draft.crosshairGap} onChange={(e) => patch('crosshairGap', Number(e.target.value))} />
              </label>
              <label className="chk">
                <input type="checkbox" checked={draft.crosshairDot} onChange={(e) => patch('crosshairDot', e.target.checked)} />
                <span>Show Center Precision Dot</span>
              </label>
            </div>
          )}

          {tab === 'sensitivity' && (
            <div className="set-list">
              <label>
                <span>Look Sensitivity ({draft.sensitivity.toFixed(2)}×)</span>
                <input type="range" min={0.3} max={2.5} step={0.05} value={draft.sensitivity} onChange={(e) => patch('sensitivity', Number(e.target.value))} />
              </label>
              <label>
                <span>2x Scope ADS ({draft.scope2xSens.toFixed(2)}×)</span>
                <input type="range" min={0.2} max={2.0} step={0.05} value={draft.scope2xSens} onChange={(e) => patch('scope2xSens', Number(e.target.value))} />
              </label>
              <label>
                <span>4x Scope ADS ({draft.scope4xSens.toFixed(2)}×)</span>
                <input type="range" min={0.2} max={1.8} step={0.05} value={draft.scope4xSens} onChange={(e) => patch('scope4xSens', Number(e.target.value))} />
              </label>
              <label>
                <span>8x Sniper Scope ({draft.scope8xSens.toFixed(2)}×)</span>
                <input type="range" min={0.1} max={1.4} step={0.05} value={draft.scope8xSens} onChange={(e) => patch('scope8xSens', Number(e.target.value))} />
              </label>
              <label className="chk">
                <input type="checkbox" checked={draft.invertY} onChange={(e) => patch('invertY', e.target.checked)} />
                <span>Invert Vertical Mouse Axis (Y)</span>
              </label>
            </div>
          )}
        </div>

        <footer className="settings-foot">
          <button type="button" className="tdm-exit" onClick={onClose}>Cancel</button>
          <button type="button" className="tdm-start" onClick={() => { onSave(draft); onClose(); }}>
            Save &amp; Sync Settings
          </button>
        </footer>
      </div>
    </div>
  );
}
