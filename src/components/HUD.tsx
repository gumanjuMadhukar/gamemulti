import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { CITY_LIST, CityId } from '../data/cities';
import { LANDMARKS, TIME_PRESETS, WEATHER_PRESETS } from '../data/kathmandu';
import { ChatMessage } from '../net/multiplayer';
import { CameraMode, GameMode, HudState, LandmarkPin, RoadSeg, TimeMode, WeatherMode } from '../types';
import { TANK_LITRES } from '../utils/bikeSim';
import { ride } from '../utils/rideState';
import { QUALITY, QualityLevel } from '../utils/quality';
import { Icon } from './Icon';
import { TouchControls } from './TouchControls';
import { InteractiveMap } from './InteractiveMap';
import { ARENA_WEAPONS, arenaState } from '../utils/arenaState';

const MODES: { id: GameMode; about: string }[] = [
  { id: 'Free Ride', about: 'Explore the city at your own pace' },
  { id: 'Checkpoint Race', about: 'Six gates against the clock' },
  { id: 'Collect & Earn', about: 'Find brass mohars for NPR' },
  { id: 'Battle Arena', about: 'PUBG-style shooting & combat' },
  { id: 'Helicopter', about: 'Fly rescue chopper over Nepal' }
];
const TIME_ORDER: TimeMode[] = ['morning', 'golden', 'dusk', 'night'];
const WEATHER_ORDER: WeatherMode[] = ['clear', 'rain', 'mist'];
const CAM_ORDER: CameraMode[] = ['chase', 'close', 'fpv'];
const CAM_LABEL: Record<CameraMode, string> = { chase: 'Chase', close: 'Close', fpv: 'Helmet' };
const next = <T,>(arr: T[], cur: T) => arr[(arr.indexOf(cur) + 1) % arr.length];
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Heading strip: 0 degrees is north (-z), increasing clockwise */
function Compass({ yaw, x, z, targetId }: { yaw: number; x: number; z: number; targetId: string }) {
  const heading = (-yaw * 180) / Math.PI;
  const PX = 3.1;
  const marks = Array.from({ length: 24 }, (_, i) => i * 15);
  const names: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  const target = LANDMARKS.find((l) => l.id === targetId);
  const off = target ? wrap((Math.atan2(target.x - x, -(target.z - z)) * 180) / Math.PI - heading) : 0;
  return (
    <div className="compass" role="img" aria-label={`Heading ${Math.round(((heading % 360) + 360) % 360)} degrees`}>
      {marks.map((m) => {
        const d = wrap(m - heading);
        if (Math.abs(d) > 62) return null;
        return (
          <span key={m} className={names[m] ? 'cp-name' : 'cp-tick'} style={{ transform: `translateX(${d * PX}px) translateX(-50%)`, opacity: 1 - Math.abs(d) / 66 }}>
            {names[m]}
          </span>
        );
      })}
      {target && <i className="cp-target" style={{ transform: `translateX(${Math.max(-58, Math.min(58, off)) * PX}px) translateX(-50%)` }} />}
      <i className="cp-needle" />
    </div>
  );
}

const MAP = 168;
/** Heading-up map. Roads are cached as one path so each redraw is a single stroke. */
const MiniMap = memo(function MiniMap({ roads, x, z, yaw, targetId }: { roads: RoadSeg[]; x: number; z: number; yaw: number; targetId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const path = useMemo(() => {
    const p = new Path2D();
    for (const r of roads) {
      const dx = (Math.sin(r.rotY) * r.len) / 2;
      const dz = (Math.cos(r.rotY) * r.len) / 2;
      p.moveTo(r.x - dx, r.z - dz);
      p.lineTo(r.x + dx, r.z + dz);
    }
    return p;
  }, [roads]);

  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    const k = 0.72;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, MAP, MAP);
    c.fillStyle = '#14181b';
    c.fillRect(0, 0, MAP, MAP);
    c.save();
    c.translate(MAP / 2, MAP * 0.6);
    c.rotate(yaw);
    c.scale(k, k);
    c.translate(-x, -z);
    c.lineCap = 'round';
    c.lineWidth = 9;
    c.strokeStyle = '#0b0d0f';
    c.stroke(path);
    c.lineWidth = 5.5;
    c.strokeStyle = '#4d565c';
    c.stroke(path);
    const target = LANDMARKS.find((l) => l.id === targetId);
    if (target) {
      c.lineWidth = 2.4;
      c.strokeStyle = '#ff7a3c';
      c.setLineDash([6, 6]);
      c.beginPath();
      c.moveTo(x, z);
      c.lineTo(target.x, target.z);
      c.stroke();
      c.setLineDash([]);
    }
    for (const lm of LANDMARKS) {
      c.beginPath();
      c.arc(lm.x, lm.z, lm.id === targetId ? 6 : 3.6, 0, 7);
      c.fillStyle = lm.id === targetId ? '#ff7a3c' : '#d9dcdd';
      c.fill();
    }
    if (ride.pump) {
      c.translate(ride.pump.x, ride.pump.z);
      c.rotate(-yaw);
      c.fillStyle = '#e8b23a';
      c.fillRect(-7, -7, 14, 14);
      c.fillStyle = '#14181b';
      c.font = '700 12px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('P', 0, 1);
    }
    c.restore();
    c.save();
    c.translate(MAP / 2, MAP * 0.6);
    c.beginPath();
    c.moveTo(0, -9);
    c.lineTo(6.5, 7);
    c.lineTo(0, 3.5);
    c.lineTo(-6.5, 7);
    c.closePath();
    c.fillStyle = '#fff';
    c.strokeStyle = '#0b0d0f';
    c.lineWidth = 3;
    c.stroke();
    c.fill();
    c.restore();
  }, [path, x, z, yaw, targetId]);
  return <canvas ref={ref} className="minimap" width={MAP * 2} height={MAP * 2} role="img" aria-label="Map of nearby streets" />;
});

/** Rev counter with speed, gear, fuel and warning lamps. The red line starts at 5,500 rpm. */
function Gauge({ kmh, rpm, gear, mounted, fuel, engineOn, indicator }: Pick<HudState, 'rpm' | 'gear' | 'mounted' | 'fuel' | 'engineOn' | 'indicator'> & { kmh: number }) {
  const R = 74;
  const C = 2 * Math.PI * R;
  const SWEEP = 240 / 360;
  const f = Math.min(1, rpm / 7000);
  const arc = (from: number, to: number) => ({ strokeDasharray: `${(to - from) * SWEEP * C} ${C}`, transform: `rotate(${150 + from * 240}deg)`, transformOrigin: '90px 90px' });
  return (
    <div className="gauge">
      <svg viewBox="0 0 180 150" aria-hidden="true">
        <circle className="g-track" cx="90" cy="90" r={R} style={arc(0, 1)} />
        <circle className="g-red" cx="90" cy="90" r={R} style={arc(5.5 / 7, 1)} />
        {mounted && <circle className={`g-fill ${rpm > 5500 ? 'hot' : ''}`} cx="90" cy="90" r={R} style={arc(0, f)} />}
        {Array.from({ length: 8 }, (_, i) => {
          const a = ((150 + (i / 7) * 240) * Math.PI) / 180;
          return <text key={i} className="g-num" x={90 + Math.cos(a) * 60} y={93 + Math.sin(a) * 60}>{i}</text>;
        })}
      </svg>
      <div className="g-read">
        <span className="g-speed">{kmh}</span>
        <span className="g-unit">km/h</span>
      </div>
      <span className="g-gear">{mounted ? gear || 'N' : 'On foot'}</span>
      {mounted && (
        <>
          <span className={`g-turn left ${indicator === -1 || indicator === 2 ? 'on' : ''}`}><Icon name="turnLeft" size={20} /></span>
          <span className={`g-turn right ${indicator === 1 || indicator === 2 ? 'on' : ''}`}><Icon name="turnRight" size={20} /></span>
          <div className={`g-fuel ${fuel < 2.5 ? 'low' : ''}`} role="img" aria-label={`Fuel ${fuel.toFixed(1)} of ${TANK_LITRES} litres`}>
            <Icon name="fuel" size={14} />
            <div><i style={{ width: `${(fuel / TANK_LITRES) * 100}%` }} /></div>
          </div>
          {!engineOn && <span className="g-off">{fuel > 0 ? 'Engine off' : 'No petrol'}</span>}
        </>
      )}
    </div>
  );
}

function Segment<T extends string>({ label, items, value, onPick }: { label: string; items: { id: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="field">
      <h4>{label}</h4>
      <div className="segment">
        {items.map((i) => (
          <button key={i.id} aria-pressed={i.id === value} onClick={(e) => { e.currentTarget.blur(); onPick(i.id); }}>{i.label}</button>
        ))}
      </div>
    </div>
  );
}

export function HUD({
  state, roads, pins, mpOnline, onlineCount, roomCode, chatLog, quality, menuOpen, onMenu, onQuality,
  onSendChat, onOpenRoom, onOpenGarage, onSelectCity, onSelectMode, onStartVoice, onStopVoice, onTimeChange, onWeatherChange,
  onCameraChange, onToggleLight, onToggleSound, onSelectTarget
}: {
  state: HudState;
  roads: RoadSeg[];
  pins: LandmarkPin[];
  mpOnline: boolean;
  onlineCount: number;
  roomCode: string;
  chatLog: ChatMessage[];
  quality: QualityLevel;
  menuOpen: boolean;
  onMenu: (open: boolean) => void;
  onQuality: (q: QualityLevel) => void;
  onSendChat: (text: string) => void;
  onOpenRoom: () => void;
  onOpenGarage: () => void;
  onSelectCity: (city: CityId) => void;
  onSelectMode: (mode: GameMode) => void;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onTimeChange: (m: TimeMode) => void;
  onWeatherChange: (m: WeatherMode) => void;
  onCameraChange: (m: CameraMode) => void;
  onToggleLight: () => void;
  onToggleSound: () => void;
  onSelectTarget: (id: string) => void;
}) {
  const [chat, setChat] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const [, arenaTick] = useState(0);
  // Real smoothed FPS + live network RTT ping monitor
  useEffect(() => {
    let frames = 0;
    let lastT = performance.now();
    let raf = 0;
    const step = (now: number) => {
      frames++;
      if (now - lastT >= 500) {
        arenaState.fps = Math.round((frames * 1000) / (now - lastT));
        frames = 0;
        lastT = now;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!mpOnline) { arenaState.pingMs = 0; return; }
    const customWs = (import.meta as unknown as { env?: { VITE_WS_URL?: string } }).env?.VITE_WS_URL;
    const apiBase = customWs
      ? customWs.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/\/$/, '')
      : '';
    const checkPing = () => {
      const t0 = performance.now();
      fetch(`${apiBase}/api/health`).then(() => {
        arenaState.pingMs = Math.max(1, Math.round(performance.now() - t0));
      }).catch(() => {});
    };
    checkPing();
    const pid = setInterval(checkPing, 3500);
    return () => clearInterval(pid);
  }, [mpOnline]);

  useEffect(() => {
    if (state.gameMode !== 'Battle Arena') return;
    const id = setInterval(() => arenaTick((n) => n + 1), 80);
    return () => clearInterval(id);
  }, [state.gameMode]);
  const nowSec = performance.now() / 1000;
  const hitFlash = state.gameMode === 'Battle Arena' && nowSec - arenaState.hitAt < 0.16;
  const killFlash = state.gameMode === 'Battle Arena' && nowSec - arenaState.killAt < 0.28;
  const dmgFlash = state.gameMode === 'Battle Arena' && nowSec - arenaState.damageFlashAt < 0.3;
  const spreadPx = state.gameMode === 'Battle Arena' ? (arenaState.ads ? 4 : 10 + arenaState.spreadBloom * 220) : 10;
  const target = LANDMARKS.find((l) => l.id === state.targetId) || LANDMARKS[1];
  const city = CITY_LIST.find((c) => c.id === state.cityId)!;
  const tool = (icon: Parameters<typeof Icon>[0]['name'], label: string, key: string, run: () => void, on = false) => (
    <button className={`tool ${on ? 'on' : ''}`} aria-label={label} onClick={(e) => { e.currentTarget.blur(); run(); }}>
      <Icon name={icon} />
      <span className="tip">{label}{key && <kbd>{key}</kbd>}</span>
    </button>
  );
  // "[F] Open door · [G] Buy" becomes keycaps followed by their action
  const actions = state.prompt.split(' · ').filter(Boolean).map((p) => p.match(/^\[(\w)\]\s*(.*)$/)).filter((m): m is RegExpMatchArray => !!m);

  return (
    <div className="hud">
      {state.gameMode === 'Battle Arena' && (
        <>
          {dmgFlash && <div className="dmg-vignette" aria-hidden="true" />}
          {!arenaState.pointerLocked && (
            <div className="aim-pill">Click screen to lock 1:1 mouse aim · Tab toggle</div>
          )}
          {/* Dynamic PUBG-style crosshair with hit-marker flash */}
          <div className={`crosshair ${arenaState.ads ? 'ads' : ''} ${hitFlash ? 'hit' : ''}`} style={{ ['--gap' as string]: `${spreadPx}px` }} aria-hidden="true">
            <i /><i /><i /><i />
            {(hitFlash || killFlash) && <span className={`hitmark ${killFlash ? 'kill' : ''}`}>✕</span>}
          </div>

          {/* Squad Scoreboard + Kill Feed */}
          <div className="arena-score">
            <span className="sc-a">ALPHA {arenaState.alphaScore}/{arenaState.targetScore}</span>
            <span className="sc-vs">
              {Math.floor(arenaState.matchLeftSec / 60)}:{String(Math.floor(arenaState.matchLeftSec % 60)).padStart(2, '0')} · {arenaState.fps} FPS · {mpOnline ? `${arenaState.pingMs} ms` : 'Local'}
            </span>
            <span className="sc-b">BRAVO {arenaState.bravoScore}/{arenaState.targetScore}</span>
          </div>
          {(arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) && (
            <div className="respawn-overlay">
              <h2>{arenaState.alphaScore >= arenaState.targetScore ? 'ALPHA SQUAD VICTORY!' : 'BRAVO SQUAD VICTORY!'}</h2>
              <p>
                Kills: <b>{arenaState.kills}</b> · Headshots: <b>{arenaState.headshots}</b> · Accuracy:{' '}
                <b>{arenaState.shotsFired > 0 ? Math.round((arenaState.shotsHit / arenaState.shotsFired) * 100) : 0}%</b>
              </p>
            </div>
          )}
          {arenaState.lastPopup && nowSec - arenaState.lastPopup.ts < 0.7 && (
            <div className={`dmg-popup ${arenaState.lastPopup.zone}`}>{arenaState.lastPopup.label}</div>
          )}
          {arenaState.dropsNearPrompt && (
            <div className="loot-prompt">{arenaState.dropsNearPrompt}</div>
          )}
          {arenaState.respawnLeftSec > 0 && (
            <div className="respawn-overlay">
              <h2>ELIMINATED</h2>
              <p>Respawning in <b>{Math.ceil(arenaState.respawnLeftSec)}</b>s...</p>
            </div>
          )}
          {arenaState.killFeed.length > 0 && (
            <div className="kill-feed">
              {arenaState.killFeed.map((kf) => (
                <div key={kf.id} className={`kf-line ${kf.team}`}>{kf.text}</div>
              ))}
            </div>
          )}

          {/* Bottom Weapon Slots Bar */}
          <div className="weapon-bar">
            {ARENA_WEAPONS.map((w, i) => (
              <div key={w.id} className={`w-slot ${arenaState.weaponIdx === i ? 'active' : ''}`}>
                <kbd>{w.key}</kbd>
                <span>{w.label}</span>
                <b>{arenaState.reloading && arenaState.weaponIdx === i ? 'RELOAD...' : `${arenaState.ammo[i]}/${w.magSize}`}</b>
              </div>
            ))}
          </div>
        </>
      )}
      {state.gameMode === 'Helicopter' && (
        <div className="toast" role="status">Helicopter: W/S Move · A/D Turn · Space Ascend · Shift Descend</div>
      )}
      <div className="pins-layer" aria-hidden="true">
        {pins.map((p) => (
          <div key={p.id} className={`lm-pin ${p.id === state.targetId ? 'target' : ''}`} style={{ transform: `translate(${p.sx}px, ${p.sy}px) translate(-50%, -100%)` }}>
            <b>{p.name}</b>
            <span>{p.dist} m</span>
          </div>
        ))}
      </div>

      <section className="rider" aria-label="Rider status">
        <div className="rider-level"><small>Level</small><b>{state.level}</b></div>
        <div className="rider-bars">
          <div className="bar-row"><span>Health</span><b>{state.hp}%</b></div>
          <div className="bar"><i className={state.hp < 35 ? 'low' : 'hp'} style={{ width: `${state.hp}%` }} /></div>
          <div className="bar-row"><span>XP</span><b>{state.xp % 200} / 200</b></div>
          <div className="bar thin"><i className="xp" style={{ width: `${(state.xp % 200) / 2}%` }} /></div>
        </div>
        <dl>
          <div><dt>NPR</dt><dd>{state.npr.toLocaleString('en-IN')}</dd></div>
          <div><dt>Coins</dt><dd>{state.coinsCollected}</dd></div>
        </dl>
      </section>

      <section className="heading">
        <Compass yaw={state.playerYaw} x={state.playerX} z={state.playerZ} targetId={state.targetId} />
        <p><b>{target.name}</b> {state.targetDist} m</p>
        {state.gameMode === 'Checkpoint Race' && (
          <div className="race">
            <span>Gate <b>{state.checkpointIdx + 1}/{state.checkpointTotal}</b></span>
            <strong>{clock(state.raceTimer)}</strong>
          </div>
        )}
        {state.toast && <div className="toast" role="status">{state.toast}</div>}
      </section>

      <nav className="tools" aria-label="Ride controls">
        <button className="tool room" onClick={(e) => { e.currentTarget.blur(); onOpenRoom(); }}>
          <i className={mpOnline ? 'dot on' : 'dot'} />
          {mpOnline ? <><b>{roomCode}</b><Icon name="users" size={16} />{onlineCount}</> : 'Solo ride'}
        </button>
        {tool('wrench', 'Garage', 'B', onOpenGarage)}
        {tool('camera', `Camera: ${CAM_LABEL[state.cameraMode]}`, 'C', () => onCameraChange(next(CAM_ORDER, state.cameraMode)))}
        {tool('sun', `Time: ${TIME_PRESETS[state.timeMode].label}`, 'T', () => onTimeChange(next(TIME_ORDER, state.timeMode)))}
        {tool('cloud', `Weather: ${WEATHER_PRESETS[state.weatherMode].label}`, 'R', () => onWeatherChange(next(WEATHER_ORDER, state.weatherMode)))}
        {tool('light', `Headlight ${state.headlightOn ? 'on' : 'off'}`, 'L', onToggleLight, state.headlightOn)}
        {tool(state.soundOn ? 'sound' : 'mute', `Sound ${state.soundOn ? 'on' : 'off'}`, '', onToggleSound)}
        {tool('menu', 'Trip menu', 'M', () => onMenu(!menuOpen), menuOpen)}
      </nav>

      {menuOpen && (
        <aside className="panel trip" aria-label="Trip menu">
          <header><h3>Trip</h3><button className="x" aria-label="Close trip menu" onClick={() => onMenu(false)}><Icon name="close" /></button></header>
          <div className="field">
            <h4>City</h4>
            <div className="cities">
              {CITY_LIST.map((c) => (
                <button key={c.id} aria-pressed={c.id === state.cityId} onClick={(e) => { e.currentTarget.blur(); onSelectCity(c.id); }}>
                  <b>{c.name}</b><span lang="ne">{c.ne}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <h4>Mode</h4>
            <div className="rows">
              {MODES.map((m) => (
                <button key={m.id} aria-pressed={m.id === state.gameMode} onClick={(e) => { e.currentTarget.blur(); onSelectMode(m.id); }}>
                  <b>{m.id}</b><span>{m.about}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <h4>Destination</h4>
            <div className="rows">
              {LANDMARKS.map((l) => (
                <button key={l.id} aria-pressed={l.id === state.targetId} onClick={(e) => { e.currentTarget.blur(); onSelectTarget(l.id); }}>
                  <b>{l.name}</b><span>{Math.round(Math.hypot(l.x - state.playerX, l.z - state.playerZ))} m</span>
                </button>
              ))}
            </div>
          </div>
          <Segment label="Time of day" value={state.timeMode} onPick={onTimeChange} items={TIME_ORDER.map((id) => ({ id, label: TIME_PRESETS[id].label.replace(' Hour', '') }))} />
          <Segment label="Weather" value={state.weatherMode} onPick={onWeatherChange} items={[{ id: 'clear', label: 'Clear' }, { id: 'rain', label: 'Rain' }, { id: 'mist', label: 'Mist' }]} />
          <Segment label="Graphics" value={quality} onPick={onQuality} items={(Object.keys(QUALITY) as QualityLevel[]).map((id) => ({ id, label: QUALITY[id].label }))} />
          <div className="field">
            <h4>Mouse Aim Sensitivity</h4>
            <input
              type="range"
              min={0.4}
              max={2.4}
              step={0.1}
              defaultValue={arenaState.sensitivity}
              onChange={(e) => { arenaState.sensitivity = Number(e.target.value); }}
              style={{ width: '100%' }}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1', marginTop: 6 }}>
              <input
                type="checkbox"
                defaultChecked={arenaState.invertY}
                onChange={(e) => { arenaState.invertY = e.target.checked; }}
              />
              Invert Vertical Mouse Look (Y-Axis)
            </label>
          </div>
          <div className="field">
            <h4>More controls</h4>
            <dl className="controls">
              {([['Shift', 'Full throttle'], ['Space', 'Lock rear wheel'], ['Z', 'Signal left'], ['X', 'Signal right'], ['H', 'Horn'], ['E', 'Get on or off'], ['V', 'Hazard lights'], ['I', 'Engine on or off'], ['L', 'Headlight'], ['N', 'Namaste'], ['J', 'Punch'], ['K', 'Kick']] as const).map(([k, what]) => (
                <div key={k}><dt><kbd>{k}</kbd></dt><dd>{what}</dd></div>
              ))}
            </dl>
          </div>
          <p className="credit">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>
        </aside>
      )}

      <TouchControls />
      <section className="place" style={{ pointerEvents: 'auto', cursor: 'pointer' }} onClick={() => setMapOpen(true)} title="Click to open interactive map & Live GPS">
        <MiniMap roads={roads} x={state.playerX} z={state.playerZ} yaw={state.playerYaw} targetId={state.targetId} />
        <div className="place-name">
          <b>{state.areaName}</b>
          <span>{city.name} · Tap map for GPS</span>
        </div>
      </section>
      {mapOpen && (
        <InteractiveMap
          roads={roads}
          cityId={state.cityId}
          playerX={state.playerX}
          playerZ={state.playerZ}
          playerYaw={state.playerYaw}
          targetId={state.targetId}
          onSelectTarget={onSelectTarget}
          onSelectCity={onSelectCity}
          onClose={() => setMapOpen(false)}
        />
      )}

      <section className="center-low">
        {state.nearTempleFast && (
          <div className="caption"><b lang="ne">मन्दिर अगाडि यसरी चलाउने?</b><span>Riding like that in front of a temple?</span></div>
        )}
        {actions.length > 0 && (
          <div className="prompt">{actions.map((m) => <span key={m[1]}><kbd>{m[1]}</kbd>{m[2]}</span>)}</div>
        )}
        <div className="keys">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>{state.mounted ? 'Ride' : 'Walk'}</span>
          <span><kbd>E</kbd>{state.mounted ? 'Get off' : 'Get on'}</span>
          {state.mounted ? (
            <>
              <span><kbd>Shift</kbd>Full throttle</span>
              <span><kbd>Space</kbd>Skid</span>
              <span><kbd>Z</kbd><kbd>X</kbd>Signal</span>
              <span><kbd>H</kbd>Horn</span>
            </>
          ) : (
            <>
              <span><kbd>Shift</kbd>Run</span>
              <span><kbd>J</kbd>Punch</span>
              <span><kbd>K</kbd>Kick</span>
            </>
          )}
        </div>
      </section>

      <section className="right-low">
        <div className="chat">
          <div className="chat-log" aria-live="polite">
            {chatLog.map((m) => (
              <p key={m.id} style={{ opacity: m.clarity }}><b>{m.name}</b> <small>{m.dist > 0 ? `${m.dist} m` : 'you'}</small> {m.text}</p>
            ))}
          </div>
          <form onSubmit={(e) => {
            e.preventDefault();
            const txt = chat.trim();
            if (txt) onSendChat(txt);
            setChat('');
            (document.activeElement as HTMLElement | null)?.blur();
          }}>
            <input value={chat} maxLength={140} aria-label="Message riders nearby" placeholder="Talk to riders within 45 m" onChange={(e) => setChat(e.target.value)} />
            <button
              type="button" className={state.micActive ? 'live' : ''} aria-label="Hold to talk"
              onMouseDown={onStartVoice} onMouseUp={onStopVoice} onMouseLeave={() => { if (state.micActive) onStopVoice(); }}
              onTouchStart={onStartVoice} onTouchEnd={onStopVoice}
            ><Icon name="mic" /></button>
            <button type="submit" aria-label="Send message"><Icon name="send" /></button>
          </form>
        </div>
        <Gauge kmh={state.speedKmh} rpm={state.rpm} gear={state.gear} mounted={state.mounted} fuel={state.fuel} engineOn={state.engineOn} indicator={state.indicator} />
      </section>
    </div>
  );
}
