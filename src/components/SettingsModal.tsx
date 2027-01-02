import { ReactNode, useEffect, useState } from 'react';
import { Keybinds, UserSettings } from '../types';
import { ControlsLayoutEditor } from './ControlsLayoutEditor';
import { askForGyro, gyroStatus } from '../utils/gyro';
import { DEFAULT_SETTINGS } from '../utils/ranks';
import { Icon } from './Icon';

const BIND_LABELS: { key: keyof Keybinds; label: string }[] = [
  { key: 'moveForward', label: 'Forward' },
  { key: 'moveBack', label: 'Back, brake' },
  { key: 'moveLeft', label: 'Left' },
  { key: 'moveRight', label: 'Right' },
  { key: 'sprint', label: 'Sprint, full throttle' },
  { key: 'jump', label: 'Jump, handbrake' },
  { key: 'crouch', label: 'Crouch' },
  { key: 'interact', label: 'Interact' },
  { key: 'vehicle', label: 'Vehicle, pick up' },
  { key: 'reload', label: 'Reload' },
  { key: 'fireMode', label: 'Fire mode, city camera' },
  { key: 'grenade', label: 'Grenade' },
  { key: 'melee', label: 'Punch' },
  { key: 'heal', label: 'Heal, eat' },
  { key: 'holster', label: 'Put weapon away, horn' },
  { key: 'freeLook', label: 'Free look' }
];
const KEY_NAMES: Record<string, string> = { ' ': 'SPACE', control: 'CTRL', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→' };
const keyName = (k: string) => KEY_NAMES[k] ?? k.toUpperCase();

const TABS = ['graphics', 'touch', 'display', 'audio', 'sensitivity', 'gyroscope', 'controls', 'crosshair'] as const;
const GESTURES: [UserSettings['doubleTap'], string][] = [['none', 'Nothing'], ['aim', 'Aim'], ['jump', 'Jump'], ['crouch', 'Crouch'], ['reload', 'Reload'], ['heal', 'Heal'], ['view', 'Camera']];
type Tab = (typeof TABS)[number];
const SENS = ['sensitivity', 'touchSens', 'vehicleSens', 'adsSens', 'scope2xSens', 'scope4xSens', 'scope8xSens'] as const;

function Choice<T extends string | number>({ label, value, items, onPick, hint }: { label: string; value: T; items: [T, string][]; onPick: (v: T) => void; hint?: ReactNode }) {
  return (
    <div className="set-choice">
      <span>{label}</span>
      <div role="group" aria-label={label}>
        {items.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{name}</button>)}
      </div>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function SettingsModal({
  settings,
  onSave,
  onClose
}: {
  settings: UserSettings;
  onSave: (next: UserSettings) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('graphics');
  const [draft, setDraft] = useState<UserSettings>(() => structuredClone(settings));
  const [rebinding, setRebinding] = useState<keyof Keybinds | null>(null);
  const [gyroNote, setGyroNote] = useState('');
  const [arranging, setArranging] = useState(false);

  const patch = <K extends keyof UserSettings>(k: K, v: UserSettings[K]) => setDraft((p) => ({ ...p, [k]: v }));

  const slider = (k: { [K in keyof UserSettings]: UserSettings[K] extends number ? K : never }[keyof UserSettings], label: string, min: number, max: number, step = 0.05, show = (v: number) => `${Math.round(v * 100)}%`) => (
    <label>
      <span>{label} ({show(draft[k])})</span>
      <input type="range" min={min} max={max} step={step} value={draft[k]} onChange={(e) => patch(k, Number(e.target.value))} />
    </label>
  );
  const check = (k: { [K in keyof UserSettings]: UserSettings[K] extends boolean ? K : never }[keyof UserSettings], label: string) => (
    <label className="chk">
      <input type="checkbox" checked={draft[k]} onChange={(e) => patch(k, e.target.checked)} />
      <span>{label}</span>
    </label>
  );

  // The next key pressed anywhere becomes the new one; if it was in use, the two actions swap
  useEffect(() => {
    if (!rebinding) return;
    const press = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const key = (e.key ?? '').toLowerCase();
      if (key && key !== 'escape' && key !== 'tab' && !/^f\d+$/.test(key)) {
        setDraft((p) => {
          const binds = { ...p.keybinds };
          const other = (Object.keys(DEFAULT_SETTINGS.keybinds) as (keyof Keybinds)[]).find((k) => k !== rebinding && binds[k] === key);
          if (other) binds[other] = binds[rebinding];
          binds[rebinding] = key;
          return { ...p, keybinds: binds };
        });
      }
      setRebinding(null);
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [rebinding]);

  const pickGyro = async (mode: UserSettings['gyro']) => {
    patch('gyro', mode);
    setGyroNote('');
    if (mode === 'off') return;
    if (!window.isSecureContext) { setGyroNote('Browsers only share the gyroscope on secure (https) addresses.'); return; }
    if (!(await askForGyro())) setGyroNote(gyroStatus.denied ? 'The browser was told not to share motion. Allow “Motion & Orientation” for this site, then try again.' : 'This device has no gyroscope the browser can use.');
  };

  if (arranging) return <ControlsLayoutEditor start="battle" onClose={() => setArranging(false)} />;
  return (
    <div className="buy-backdrop" onClick={onClose} style={{ zIndex: 280 }}>
      <div className="settings-modal" role="dialog" aria-label="Settings" data-own-keys={rebinding ? '' : undefined} onClick={(e) => e.stopPropagation()}>
        <header className="buy-head">
          <h3>Settings</h3>
          <button type="button" className="x" aria-label="Close settings" onClick={onClose}><Icon name="close" /></button>
        </header>

        <div className="settings-tabs">
          {TABS.map((t) => <button key={t} type="button" className={tab === t ? 'active' : ''} aria-pressed={tab === t} onClick={() => { setTab(t); setRebinding(null); }}>{t.toUpperCase()}</button>)}
        </div>

        <div className="settings-body">
          {tab === 'graphics' && (
            <div className="set-list">
              <Choice label="Graphics" value={draft.quality} onPick={(v) => patch('quality', v)} items={[['low', 'Smooth'], ['medium', 'Balanced'], ['high', 'Ultra']]} />
              <Choice label="Frame rate" value={draft.fpsCap} onPick={(v) => patch('fpsCap', v)} items={[[30, '30'], [60, '60'], [90, '90'], [120, 'No limit']]} />
              <Choice label="Anti-aliasing" value={draft.aa} onPick={(v) => patch('aa', v)} items={[['off', 'Off'], ['smaa', 'SMAA'], ['msaa', 'MSAA 4x'], ['max', 'Both']]} hint={draft.quality === 'high' ? 'Both gives the smoothest edges. SMAA is lighter.' : 'On Smooth and Balanced, every choice except Off uses MSAA.'} />
              {slider('renderScale', 'Resolution', 0.6, 1.5, 0.1)}
              {check('dynamicRes', 'Lower the resolution briefly when the frame rate drops')}
              {slider('drawDistance', 'Draw distance', 0.6, 1.3, 0.1)}
              {check('shadows', 'Shadows')}
              {check('filmEffects', 'Film effects: light shafts, grain, lens edges (Ultra only)')}
            </div>
          )}

          {tab === 'display' && (
            <div className="set-list">
              <Choice label="Colour style" value={draft.style} onPick={(v) => patch('style', v)} items={[['classic', 'Classic'], ['colorful', 'Colorful'], ['realistic', 'Realistic'], ['soft', 'Soft'], ['movie', 'Movie']]} />
              {slider('brightness', 'Brightness', 0.7, 1.4)}
              {slider('fov', 'Field of view', 50, 80, 1, (v) => `${v}°`)}
              {check('showRadar', 'Show the radar')}
            </div>
          )}

          {tab === 'audio' && (
            <div className="set-list">
              {slider('masterVol', 'Everything', 0, 1)}
              {slider('sfxVol', 'Effects and weapons', 0, 1)}
              {slider('radioVol', 'Radio and music', 0, 1)}
              {slider('voiceVol', 'Voices', 0, 1)}
            </div>
          )}

          {tab === 'sensitivity' && (
            <div className="set-list">
              <div className="set-choice"><span>Quick setup</span><div role="group" aria-label="Quick setup">{([['Low', 0.7], ['Medium', 1], ['High', 1.4]] as const).map(([name, v]) => <button key={name} type="button" aria-pressed={SENS.every((k) => draft[k] === v)} onClick={() => setDraft((p) => ({ ...p, ...Object.fromEntries(SENS.map((k) => [k, v])) }))}>{name}</button>)}</div></div>
              {slider('sensitivity', 'Camera', 0.3, 2.5)}
              {slider('touchSens', 'Touch screen', 0.3, 2.5)}
              {slider('vehicleSens', 'In vehicles', 0.3, 2.5)}
              {slider('adsSens', 'Red dot and iron sights', 0.2, 2)}
              {slider('scope2xSens', '2x scope', 0.2, 2)}
              {slider('scope4xSens', '4x scope', 0.2, 2)}
              {slider('scope8xSens', '6x and sniper scopes', 0.2, 2)}
              {check('invertY', 'Invert up and down')}
            </div>
          )}

          {tab === 'gyroscope' && (
            <div className="set-list">
              <Choice label="Aim by moving the phone" value={draft.gyro} onPick={pickGyro} items={[['off', 'Off'], ['scope', 'Only when aiming'], ['always', 'Always on']]} hint={gyroNote || undefined} />
              {draft.gyro !== 'off' && (
                <>
                  {slider('gyroSens', 'Camera', 0.2, 4)}
                  {slider('gyroAdsSens', 'Red dot and iron sights', 0.2, 4)}
                  {slider('gyroScopeSens', 'Scopes', 0.2, 4)}
                  {check('gyroInvertY', 'Invert up and down')}
                  {check('gyroSteer', 'Steer vehicles by tilting the phone')}
                </>
              )}
            </div>
          )}

          {tab === 'touch' && (
            <div className="set-list">
              <button type="button" className="tdm-start" onClick={() => setArranging(true)}>Arrange the buttons</button>
              <Choice label="Movement stick" value={draft.stickMode} onPick={(v) => patch('stickMode', v)} items={[['fixed', 'Fixed'], ['float', 'Under the thumb'], ['follow', 'Follows the thumb']]} hint="Push it up and past the ring, then let go, to keep running." />
              <Choice label="Aim button" value={draft.touchAim} onPick={(v) => patch('touchAim', v)} items={[['tap', 'Tap'], ['hold', 'Hold'], ['both', 'Both']]} />
              <Choice label="Steering" value={draft.touchDrive} onPick={(v) => patch('touchDrive', v)} items={[['stick', 'Stick'], ['buttons', 'Arrows']]} />
              {slider('touchSens', 'Swipe speed', 0.3, 2.5)}
              {slider('touchAccel', 'Extra turn for quick swipes', 0, 1)}
              {slider('touchOpacity', 'Visibility of the buttons', 0.2, 1)}
              <Choice label="Double tap on the screen" value={draft.doubleTap} onPick={(v) => patch('doubleTap', v)} items={GESTURES} />
              <Choice label="Tap with two fingers" value={draft.twoFingerTap} onPick={(v) => patch('twoFingerTap', v)} items={GESTURES} />
              {check('leftFire', 'Second fire button for the left hand')}
              {check('haptics', 'Short vibration when a button is pressed')}
            </div>
          )}

          {tab === 'controls' && (
            <>
              <div className="set-list" style={{ marginBottom: 12 }}>
                <Choice label="Aim button" value={draft.adsToggle ? 'tap' : 'hold'} onPick={(v) => patch('adsToggle', v === 'tap')} items={[['hold', 'Hold'], ['tap', 'Tap']]} />
                {check('mouseSteer', 'Vehicles turn towards where the mouse looks')}
              </div>
              <div className="bind-grid">
                {BIND_LABELS.map((b) => (
                  <div key={b.key} className="bind-row">
                    <span>{b.label}</span>
                    <button type="button" aria-label={`Change the key for ${b.label}`} className={rebinding === b.key ? 'listening' : ''} onClick={() => setRebinding(b.key)}>
                      {rebinding === b.key ? 'Press a key' : keyName(draft.keybinds[b.key])}
                    </button>
                  </div>
                ))}
              </div>
            </>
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
              {slider('crosshairSize', 'Line length', 4, 18, 1, (v) => `${v}px`)}
              {slider('crosshairGap', 'Center gap', 2, 16, 1, (v) => `${v}px`)}
              {check('crosshairDot', 'Show the center dot')}
            </div>
          )}
        </div>

        <footer className="settings-foot">
          <button type="button" className="tdm-exit" style={{ marginRight: 'auto' }} onClick={() => setDraft({ ...structuredClone(DEFAULT_SETTINGS), quality: draft.quality })}>Reset all</button>
          <button type="button" className="tdm-exit" onClick={onClose}>Cancel</button>
          <button type="button" className="tdm-start" onClick={() => { onSave(draft); onClose(); }}>Save</button>
        </footer>
      </div>
    </div>
  );
}
