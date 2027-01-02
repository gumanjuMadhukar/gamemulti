import { nodeUrl } from '../net/server';
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CITY_LIST, CityId } from '../data/cities';
import { LANDMARKS, TIME_PRESETS, WEATHER_PRESETS } from '../data/kathmandu';
import { ChatMessage } from '../net/multiplayer';
import { CameraMode, DeathBoxItem, GameMode, HudState, LandmarkPin, PostMatchSummary, RoadSeg, TimeMode, UserSettings, WeatherMode } from '../types';
import { gameModeManager } from '../utils/gameModeManager';
import { AREA_MODE_ORDER, AREA_MODES, AreaMode } from '../utils/areaMode';
import { TANK_LITRES } from '../utils/bikeSim';
import { ride } from '../utils/rideState';
import { drive, parkedBikeState } from '../utils/driveState';
import { QUALITY, QualityLevel } from '../utils/quality';
import { Icon } from './Icon';
import { TouchControls } from './TouchControls';
import { fillScreen, onTouchChange, tapKey, touchOn } from '../touch/input';
import { ControlsLayoutEditor } from './ControlsLayoutEditor';
import { ControlsGuideModal } from './ControlsGuideModal';
import { bindsFor } from '../data/controls';
import { MouseHint } from './MouseHint';
import { playerAct } from '../utils/playerAct';
import { InteractiveMap } from './InteractiveMap';
import { RADIO_STATIONS, radioEngine } from '../audio/radioEngine';
import { computeGpsRoute, cardinalLabel } from '../utils/gpsRouter';
import { ARENA_WEAPONS, arenaState } from '../utils/arenaState';
import { aaaTelemetry } from '../scene/AAASystems';
import { renderStats } from '../scene/RenderPipeline';
import { VALLEY_CITIES } from '../world/valleyStore';

/** Which of the three old kingdoms the rider is in, roughly: the rivers between them are the border */
const valleyCity = (x: number, z: number) => (x > 7000 ? 'Bhaktapur' : z > 1900 && x > -1900 ? 'Lalitpur' : 'Kathmandu');
import { viceState } from '../utils/viceState';

const MODES: { id: GameMode; about: string }[] = [
  { id: 'Free Ride', about: 'Explore the city at your own pace' },
  { id: 'Vice City', about: 'Neon sunset, 6 story missions & 1–5★ police' },
  { id: 'Checkpoint Race', about: 'Six gates against the clock' },
  { id: 'Collect & Earn', about: 'Find brass mohars for NPR' },
  { id: 'Battle Arena', about: 'PUBG TDM & CS2 tactical warehouse' },
  { id: 'Classic Battle', about: '40-player battle across Bhaktapur, 15 minutes' },
  { id: 'Helicopter', about: 'Fly rescue chopper over Nepal' }
];
const TIME_ORDER: TimeMode[] = ['morning', 'golden', 'dusk', 'night', 'vice'];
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
/** Heading-up Vice City-style GPS minimap with road-following route, edge destination pointer & police/mission blips. */
const MiniMap = memo(function MiniMap({ roads, x, z, yaw, targetId, isVice }: { roads: RoadSeg[]; x: number; z: number; yaw: number; targetId: string; isVice: boolean }) {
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
    c.fillStyle = isVice ? '#100a1d' : '#14181b';
    c.fillRect(0, 0, MAP, MAP);

    const hasMission = isVice && !!viceState.activeMissionId;
    const targetLm = LANDMARKS.find((l) => l.id === targetId);
    const destX = hasMission ? viceState.objectiveX : targetLm?.x;
    const destZ = hasMission ? viceState.objectiveZ : targetLm?.z;
    const destColor = hasMission ? (viceState.objectiveColor || '#00f5d4') : '#ff7a3c';

    c.save();
    c.translate(MAP / 2, MAP * 0.6);
    c.rotate(yaw);
    c.scale(k, k);
    c.translate(-x, -z);

    // Street base
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = 9;
    c.strokeStyle = isVice ? '#1d1230' : '#0b0d0f';
    c.stroke(path);
    c.lineWidth = 5.5;
    c.strokeStyle = isVice ? '#4f3a6e' : '#4d565c';
    c.stroke(path);

    // Real road-following GPS route line from player to destination!
    if (destX !== undefined && destZ !== undefined) {
      const gpsPts = computeGpsRoute(roads, x, z, destX, destZ);
      if (gpsPts.length >= 2) {
        c.beginPath();
        c.moveTo(gpsPts[0].x, gpsPts[0].z);
        for (let i = 1; i < gpsPts.length; i++) c.lineTo(gpsPts[i].x, gpsPts[i].z);
        // Outer neon glow
        c.lineWidth = 7.2;
        c.strokeStyle = hasMission ? 'rgba(0, 245, 212, 0.42)' : 'rgba(255, 122, 60, 0.35)';
        c.stroke();
        // Crisp inner route
        c.lineWidth = 3.2;
        c.strokeStyle = hasMission ? '#00f5d4' : '#ff9852';
        c.stroke();
      }
    }

    // Landmark pins
    for (const lm of LANDMARKS) {
      const active = !hasMission && lm.id === targetId;
      c.beginPath();
      c.arc(lm.x, lm.z, active ? 6 : 3.2, 0, 7);
      c.fillStyle = active ? '#ff7a3c' : (isVice ? 'rgba(255,255,255,0.45)' : '#d9dcdd');
      c.fill();
    }

    // Vice City blips: Mission starts, Businesses, Enemies, Police cruisers & Active Objective
    if (isVice) {
      const policeFlash = Math.floor(performance.now() / 180) % 2 === 0;
      for (const b of viceState.blips) {
        if (b.kind === 'business') {
          c.fillStyle = '#00f5d4';
          c.fillRect(b.x - 5, b.z - 5, 10, 10);
        } else if (b.kind === 'mission') {
          c.beginPath();
          c.arc(b.x, b.z, 6.2, 0, 7);
          c.fillStyle = '#ff2e97';
          c.fill();
          c.strokeStyle = '#fff';
          c.lineWidth = 1.6;
          c.stroke();
        } else if (b.kind === 'enemy') {
          c.beginPath();
          c.arc(b.x, b.z, 4.8, 0, 7);
          c.fillStyle = '#ef4444';
          c.fill();
        } else if (b.kind === 'police') {
          c.beginPath();
          c.arc(b.x, b.z, 6.8, 0, 7);
          c.fillStyle = policeFlash ? '#ef4444' : '#3b82f6';
          c.fill();
          c.strokeStyle = '#fff';
          c.lineWidth = 1.6;
          c.stroke();
        }
      }
    }

    // Destination beacon dot
    if (destX !== undefined && destZ !== undefined) {
      const pulse = 6.5 + Math.sin(performance.now() / 180) * 1.8;
      c.beginPath();
      c.arc(destX, destZ, pulse + 3.5, 0, 7);
      c.strokeStyle = destColor;
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.arc(destX, destZ, 5.2, 0, 7);
      c.fillStyle = destColor;
      c.fill();
    }

    // Parked findable vehicles: amber diamond for Bullet motorcycle, colored squares for cars/taxis/tempos
    c.save();
    c.translate(parkedBikeState.x, parkedBikeState.z);
    c.rotate(Math.PI / 4);
    c.fillStyle = '#f59e0b';
    c.fillRect(-4, -4, 8, 8);
    c.strokeStyle = '#090d12';
    c.lineWidth = 1.4;
    c.strokeRect(-4, -4, 8, 8);
    c.restore();
    for (const v of drive.left) {
      c.fillStyle = v.kind === 'taxi' ? '#facc15' : v.kind === 'tempo' ? '#34d399' : '#38bdf8';
      c.fillRect(v.x - 4.2, v.z - 4.2, 8.4, 8.4);
      c.strokeStyle = '#090d12';
      c.lineWidth = 1.2;
      c.strokeRect(v.x - 4.2, v.z - 4.2, 8.4, 8.4);
    }

    if (ride.pump) {
      c.save();
      c.translate(ride.pump.x, ride.pump.z);
      c.rotate(-yaw);
      c.fillStyle = '#e8b23a';
      c.fillRect(-6, -6, 12, 12);
      c.fillStyle = '#14181b';
      c.font = '700 10px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('P', 0, 1);
      c.restore();
    }
    c.restore();

    // Clamp destination arrow right onto the minimap perimeter when destination is off-screen!
    if (destX !== undefined && destZ !== undefined) {
      const dx = destX - x;
      const dz = destZ - z;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const sx = (dx * cos - dz * sin) * k;
      const sy = (dx * sin + dz * cos) * k;
      const distPx = Math.hypot(sx, sy);
      const edgeR = MAP * 0.44;
      if (distPx > edgeR) {
        const px = MAP / 2 + (sx / distPx) * edgeR;
        const py = MAP * 0.6 + (sy / distPx) * edgeR;
        const ang = Math.atan2(sy, sx);
        c.save();
        c.translate(px, Math.max(14, Math.min(MAP - 14, py)));
        c.rotate(ang);
        c.beginPath();
        c.moveTo(8, 0);
        c.lineTo(-5, -5.5);
        c.lineTo(-5, 5.5);
        c.closePath();
        c.fillStyle = destColor;
        c.strokeStyle = '#090d12';
        c.lineWidth = 2;
        c.stroke();
        c.fill();
        c.restore();
      }
      // Crisp distance chip inside bottom corner of minimap
      const dm = Math.round(Math.hypot(dx, dz));
      c.fillStyle = 'rgba(10, 12, 18, 0.85)';
      c.fillRect(6, MAP - 22, 62, 16);
      c.fillStyle = destColor;
      c.font = '700 10px sans-serif';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(`${dm}m ${cardinalLabel(dx, dz)}`, 10, MAP - 14);
    }

    // Soft FOV vision cone + rotating white player arrow
    c.save();
    c.translate(MAP / 2, MAP * 0.6);
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 26, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42);
    c.closePath();
    c.fillStyle = hasMission ? 'rgba(0, 245, 212, 0.16)' : 'rgba(255, 255, 255, 0.12)';
    c.fill();
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(6.5, 7);
    c.lineTo(0, 3.5);
    c.lineTo(-6.5, 7);
    c.closePath();
    c.fillStyle = '#fff';
    c.strokeStyle = '#0b0d0f';
    c.lineWidth = 2.6;
    c.stroke();
    c.fill();
    c.restore();
  }, [path, roads, x, z, yaw, targetId, isVice]);
  return <canvas ref={ref} className="minimap" width={MAP * 2} height={MAP * 2} role="img" aria-label="GPS minimap of nearby streets" />;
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
  state, roads, pins, mpOnline, onlineCount, roomCode, chatLog, quality, menuOpen, userSettings, postMatch, areaMode, onSelectAreaMode, onClosePostMatch, onMenu, onQuality,
  onSendChat, onOpenRoom, onOpenGarage, onSelectCity, onSelectMode, onOpenMissions, onOpenBuyMenu, onArenaRematch, onGoHome, onExit, onStartVoice, onStopVoice, onTimeChange, onWeatherChange,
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
  userSettings?: UserSettings;
  postMatch?: PostMatchSummary | null;
  areaMode: AreaMode;
  onSelectAreaMode: (mode: AreaMode) => void;
  onClosePostMatch?: () => void;
  onMenu: (open: boolean) => void;
  onQuality: (q: QualityLevel) => void;
  onSendChat: (text: string) => void;
  onOpenRoom: () => void;
  onOpenGarage: () => void;
  onSelectCity: (city: CityId) => void;
  onSelectMode: (mode: GameMode) => void;
  onOpenMissions?: () => void;
  onOpenBuyMenu?: () => void;
  onArenaRematch?: () => void;
  onGoHome?: () => void;
  onExit?: () => void;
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
  const [chatOpen, setChatOpen] = useState(false);
  const touching = useSyncExternalStore(onTouchChange, touchOn);
  const [keybindsOpen, setKeybindsOpen] = useState(false);
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);
  const [perfSnap, setPerfSnap] = useState({ fps: 0, frameMs: 0, pingMs: -1 });
  const [, arenaTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPerfSnap({
        fps: arenaState.fps,
        frameMs: Math.round(renderStats.frameMs * 10) / 10,
        pingMs: renderStats.pingMs
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onF10 = (e: KeyboardEvent) => {
      if (e.key === 'F10' || (e.key === 'F1' && !arenaState.active)) {
        e.preventDefault();
        setKeybindsOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setKeybindsOpen(false);
      }
    };
    window.addEventListener('keydown', onF10);
    return () => window.removeEventListener('keydown', onF10);
  }, []);
  // Live network RTT ping monitor (FPS is measured by RenderPipeline from frames actually drawn)
  useEffect(() => {
    if (!mpOnline) { arenaState.pingMs = 0; return; }
    const checkPing = () => {
      const t0 = performance.now();
      fetch(nodeUrl('/api/health')).then(() => {
        arenaState.pingMs = Math.max(1, Math.round(performance.now() - t0));
      }).catch(() => {});
    };
    checkPing();
  }, [mpOnline]);

  useEffect(() => {
    if (state.gameMode !== 'Battle Arena' && state.gameMode !== 'Vice City') return;
    const id = setInterval(() => arenaTick((n) => n + 1), touchOn() ? 160 : 80);
    return () => clearInterval(id);
  }, [state.gameMode]);
  const nowSec = performance.now() / 1000;
  const hitFlash = state.gameMode === 'Battle Arena' && nowSec - arenaState.hitAt < 0.16;
  const killFlash = state.gameMode === 'Battle Arena' && nowSec - arenaState.killAt < 0.28;
  const dmgFlash = state.gameMode === 'Battle Arena' && nowSec - arenaState.damageFlashAt < 0.35;
  const activeWeapon = ARENA_WEAPONS[arenaState.weaponIdx];
  const sniperScoped = state.gameMode === 'Battle Arena' && arenaState.ads && activeWeapon.id === 'sniper';
  const showScoreboard = state.gameMode === 'Battle Arena' && (arenaState.scoreboardOpen || !!arenaState.result || arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore);
  const spreadPx = state.gameMode === 'Battle Arena' ? (arenaState.ads ? 3 : (arenaState.crouching ? 6 : 10) + arenaState.spreadBloom * 220) : 10;
  const viceBanner = state.gameMode === 'Vice City' && viceState.banner && nowSec - viceState.banner.ts < 3.6 ? viceState.banner : null;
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

  const place = state.gameMode === 'Battle Arena' ? 'battle' : state.gameMode === 'Helicopter' ? 'heli' : state.mounted ? 'drive' : 'foot';

  return (
    <div className={`hud at-${place} ${state.gameMode === 'Vice City' ? 'in-vice' : ''} ${chatOpen ? 'chatting' : ''}`}>
      {/* Velocity-based Motion Blur radial speed-streak vignette */}
      {aaaTelemetry.motionBlurAmount > 0.04 && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 12,
            background: `radial-gradient(circle, transparent 48%, rgba(255,255,255,${(aaaTelemetry.motionBlurAmount * 0.14).toFixed(3)}) 100%)`,
            boxShadow: `inset 0 0 ${Math.round(aaaTelemetry.motionBlurAmount * 90)}px rgba(15,23,42,${(aaaTelemetry.motionBlurAmount * 0.45).toFixed(2)})`,
            transition: 'opacity 0.08s linear'
          }}
        />
      )}

      {/* Toggleable [F3] AAA Graphics & Physics Pipeline HUD */}
      {aaaTelemetry.hudOpen && (
        <aside
          style={{
            position: 'fixed',
            top: 76,
            left: 20,
            zIndex: 45,
            width: 242,
            padding: '10px 12px',
            borderRadius: 10,
            background: 'rgba(10, 14, 20, 0.9)',
            border: '1px solid rgba(56, 189, 248, 0.4)',
            fontSize: 11,
            color: '#e2e8f0',
            lineHeight: 1.55,
            pointerEvents: 'none'
          }}
        >
          <b style={{ color: '#38bdf8', letterSpacing: '0.08em', display: 'block', marginBottom: 4 }}>
            AAA RENDER PIPELINE [F9]
          </b>
          <div>{renderStats.drawCalls} draw calls · {Math.round(renderStats.triangles / 1000)}k tris · {renderStats.effectiveDpr.toFixed(2)}× resolution</div>
          <div>✓ Texture Mapping &amp; PBR Materials</div>
          <div>✓ GPU Instancing ({aaaTelemetry.instancedProps}+ props)</div>
          <div>✓ Raymarched Clouds &amp; Emissive Maps</div>
          <div>✓ Dynamic Lights &amp; Falloff ({aaaTelemetry.activeLights})</div>
          <div>✓ Hard-Surface / Proc. Architecture</div>
          <div>✓ Inverse Kinematics: {aaaTelemetry.ikActive ? 'ACTIVE' : 'OFF'}</div>
          <div>✓ Traffic Simulation: {aaaTelemetry.trafficCount} AI cars</div>
          <div>✓ Wet Surface Shading: {Math.round(aaaTelemetry.wetness * 100)}%</div>
          <div>✓ Fracture Physics Shards: {aaaTelemetry.fractureShards}</div>
          <div>✓ Volumetric Fire &amp; GPU Particles</div>
          <div>✓ Trail Renderers &amp; Motion Blur ({Math.round(aaaTelemetry.motionBlurAmount * 100)}%)</div>
        </aside>
      )}
      {state.gameMode === 'Battle Arena' && (
        <>
          {dmgFlash && !postMatch && !showScoreboard && (
            <>
              <div className="dmg-vignette" aria-hidden="true" />
              <div className="dmg-arc" style={{ transform: `translate(-50%, -50%) rotate(${arenaState.damageAngleDeg}deg)` }} aria-hidden="true" />
            </>
          )}
          {arenaState.flashBlindSec > 0 && (
            <div className="flash-blind" style={{ opacity: Math.min(0.95, arenaState.flashBlindSec) }} aria-hidden="true" />
          )}
          {sniperScoped && (
            <div className="sniper-scope" aria-hidden="true">
              <div className="scope-h" />
              <div className="scope-v" />
              <div className="scope-dot" />
            </div>
          )}
          {!arenaState.pointerLocked && !arenaState.buyMenuOpen && (
            <div className="aim-pill">Click screen to lock aim · [B] Buy · [G] Frag · [X] Flash · [H] Heal · [C] Crouch</div>
          )}
          {/* Dynamic CS2/PUBG crosshair honoring custom MySQL Settings */}
          {!sniperScoped && (
            <div
              className={`crosshair ${arenaState.ads ? 'ads' : ''} ${hitFlash ? 'hit' : ''}`}
              style={{
                ['--gap' as string]: `${userSettings ? Math.max(2, userSettings.crosshairGap + (spreadPx - 10) * 0.6) : spreadPx}px`,
                ['--ch-col' as string]: userSettings?.crosshairColor || '#fde047',
                ['--ch-sz' as string]: `${userSettings?.crosshairSize ?? 8}px`
              }}
              aria-hidden="true"
            >
              <i style={{ background: hitFlash ? '#ef4444' : arenaState.ads ? '#38bdf8' : (userSettings?.crosshairColor || '#fde047') }} />
              <i style={{ background: hitFlash ? '#ef4444' : arenaState.ads ? '#38bdf8' : (userSettings?.crosshairColor || '#fde047') }} />
              <i style={{ background: hitFlash ? '#ef4444' : arenaState.ads ? '#38bdf8' : (userSettings?.crosshairColor || '#fde047') }} />
              <i style={{ background: hitFlash ? '#ef4444' : arenaState.ads ? '#38bdf8' : (userSettings?.crosshairColor || '#fde047') }} />
              {userSettings?.crosshairDot && <span className="ch-dot" style={{ background: userSettings.crosshairColor }} />}
              {(hitFlash || killFlash) && <span className={`hitmark ${killFlash ? 'kill' : ''}`}>✕</span>}
            </div>
          )}

          {/* Circular Tactical Radar */}
          <div className="tactical-radar" aria-label="Tactical radar">
            <i className="tr-ring" />
            <span className="tr-me" />
            {arenaState.radarBlips.map((bl, idx) => {
              const rx = bl.x - state.playerX;
              const rz = bl.z - state.playerZ;
              const cos = Math.cos(state.playerYaw);
              const sin = Math.sin(state.playerYaw);
              const lx = Math.max(-44, Math.min(44, (rx * cos - rz * sin) * 0.62));
              const lz = Math.max(-44, Math.min(44, (rx * sin + rz * cos) * 0.62));
              return (
                <em
                  key={idx}
                  className={`tr-blip ${bl.kind}`}
                  style={{ transform: `translate(${lx}px, ${lz}px)` }}
                />
              );
            })}
          </div>

          {/* Kill Streak Announcement Banner */}
          {arenaState.streakBanner && nowSec - arenaState.streakBanner.ts < 2.2 && (
            <div className="streak-banner">
              <strong>{arenaState.streakBanner.label}</strong>
              <small>{arenaState.streakBanner.sub}</small>
            </div>
          )}

          {/* Squad Scoreboard + BR Alive/Zone Timer + Real FPS/RTT */}
          <div className="arena-score" data-key="tab">
            {(gameModeManager.matchMode === 'tdm' || gameModeManager.matchMode === 'arcade') ? (
              <>
                <span className="sc-a">ALPHA {arenaState.alphaScore}/{arenaState.targetScore}</span>
                <span className="sc-vs">
                  {gameModeManager.matchMode === 'tdm' ? '4v4 TDM · ' : ''}{Math.floor(arenaState.matchLeftSec / 60)}:{String(Math.floor(arenaState.matchLeftSec % 60)).padStart(2, '0')} · {arenaState.fps} FPS
                </span>
                <span className="sc-b">BRAVO {arenaState.bravoScore}/{arenaState.targetScore}</span>
              </>
            ) : (
              <>
                <span className="sc-a">{gameModeManager.matchMode.toUpperCase()}</span>
                <span className="sc-vs">
                  {gameModeManager.phase === 'staging'
                    ? `WARM-UP ${Math.ceil(gameModeManager.phaseTimer)}s`
                    : gameModeManager.phase === 'plane'
                      ? 'CARGO PLANE DROP'
                      : gameModeManager.phase === 'parachute'
                        ? 'PARACHUTING'
                        : `ZONE ${gameModeManager.zoneIdx + 1} (${gameModeManager.zoneState.toUpperCase()}) ${Math.max(0, Math.ceil(gameModeManager.zonePhaseLeft))}s`}
                  {' · '}{arenaState.fps} FPS
                </span>
                <span className="sc-b">ALIVE {gameModeManager.aliveCount}</span>
              </>
            )}
          </div>

          {gameModeManager.inBlueZone && (
            <div className="zone-warn">OUTSIDE SAFE ZONE — TAKING BLUE ZONE DAMAGE!</div>
          )}
          {gameModeManager.redActive && (
            <div className="red-warn">RED ZONE ARTILLERY INCOMING ({Math.ceil(gameModeManager.redTimer)}s)</div>
          )}
          {arenaState.radioCallout && nowSec - arenaState.radioCallout.ts < 3.0 && (
            <div className="radio-callout">{arenaState.radioCallout.text}</div>
          )}

          {/* Vicinity Death Box Loot UI ([F] / [Tab]) */}
          {arenaState.lootOpen && arenaState.nearDeathBox && (
            <div className="loot-drawer">
              <div className="ld-head">
                <b>{arenaState.nearDeathBox.ownerName}&apos;s Death Box</b>
                <button type="button" onClick={() => { arenaState.lootOpen = false; arenaTick((n) => n + 1); }}>✕</button>
              </div>
              {arenaState.nearDeathBox.items.map((it: DeathBoxItem) => (
                <button
                  key={it.id}
                  type="button"
                  className="ld-item"
                  onClick={() => {
                    if (it.kind === 'weapon' && typeof it.weaponIdx === 'number') {
                      arenaState.weaponIdx = it.weaponIdx;
                      arenaState.ammo[it.weaponIdx] = ARENA_WEAPONS[it.weaponIdx].magSize;
                    } else if (it.kind === 'ammo') {
                      arenaState.ammo[arenaState.weaponIdx] = ARENA_WEAPONS[arenaState.weaponIdx].magSize;
                    } else if (it.kind === 'medkit') arenaState.medkits += it.qty;
                    else if (it.kind === 'grenade') arenaState.grenades += it.qty;
                    else if (it.kind === 'armor') arenaState.armor = Math.min(100, arenaState.armor + it.qty);
                    arenaState.nearDeathBox!.items = arenaState.nearDeathBox!.items.filter((x) => x.id !== it.id);
                    if (arenaState.nearDeathBox!.items.length === 0) arenaState.lootOpen = false;
                    arenaTick((n) => n + 1);
                  }}
                >
                  <span>{it.label}</span>
                  <b>TAKE ×{it.qty}</b>
                </button>
              ))}
            </div>
          )}

          {/* Post-Match XP / RP Summary Modal synced to MySQL */}
          {postMatch && (
            <div className="respawn-overlay" style={{ pointerEvents: 'auto', zIndex: 270 }}>
              <div className="mvp-board">
                <span className="cs-badge">{postMatch.syncedToCloud ? 'SYNCED TO MYSQL CLOUD' : 'SAVED LOCALLY (GUEST)'}</span>
                <h2>{gameModeManager.matchMode === 'tdm' || gameModeManager.matchMode === 'arcade' ? (arenaState.result === 'draw' ? 'DRAW' : postMatch.placement === 1 ? 'VICTORY!' : 'DEFEAT') : postMatch.placement === 1 ? 'WINNER CHICKEN DINNER!' : `MATCH COMPLETE · #${postMatch.placement}/${postMatch.totalPlayers}`}</h2>
                <div className="pm-grid">
                  <div><small>KILLS</small><b>{postMatch.kills}</b></div>
                  <div><small>HEADSHOTS</small><b>{postMatch.headshots}</b></div>
                  <div><small>DAMAGE</small><b>{postMatch.damage}</b></div>
                  <div><small>RP DELTA</small><b style={{ color: postMatch.rpDelta >= 0 ? '#4ade80' : '#f87171' }}>{postMatch.rpDelta >= 0 ? `+${postMatch.rpDelta}` : postMatch.rpDelta}</b></div>
                  <div><small>XP EARNED</small><b style={{ color: '#38bdf8' }}>+{postMatch.xpEarned}</b></div>
                  <div><small>BP CASH</small><b style={{ color: '#fde047' }}>+{postMatch.bpEarned}</b></div>
                </div>
                <p style={{ textAlign: 'center', fontSize: 13, color: '#cbd5e1', marginTop: 10 }}>
                  Current Rank: <b>{postMatch.rankTier}</b> ({postMatch.rankPoints} RP)
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
                  <button type="button" className="tdm-start" onClick={() => { onClosePostMatch?.(); onArenaRematch?.(); }}>Return to Lobby</button>
                  <button type="button" className="tdm-exit" onClick={() => { onClosePostMatch?.(); onSelectMode('Free Ride'); }}>Back to City</button>
                </div>
              </div>
            </div>
          )}

          {/* Live MVP Scoreboard (Tab or Match End) */}
          {showScoreboard && (
            <div className="respawn-overlay" style={{ pointerEvents: 'auto' }}>
              <div className="mvp-board">
                <h2>
                  {arenaState.result === 'draw' ? 'DRAW' : arenaState.result === 'alpha' || arenaState.alphaScore >= arenaState.targetScore
                    ? 'ALPHA SQUAD VICTORY!'
                    : arenaState.result === 'bravo' || arenaState.bravoScore >= arenaState.targetScore
                      ? 'BRAVO SQUAD VICTORY!'
                      : 'MATCH SCOREBOARD'}
                </h2>
                <table>
                  <thead>
                    <tr><th>PLAYER</th><th>TEAM</th><th>K</th><th>D</th><th>HS</th><th>DMG</th></tr>
                  </thead>
                  <tbody>
                    {arenaState.scoreboardRows.map((row, idx) => (
                      <tr key={idx} className={row.isYou ? 'you' : ''}>
                        <td>{idx === 0 ? '★ ' : ''}{row.name}</td>
                        <td className={row.team}>{row.team.toUpperCase()}</td>
                        <td>{row.kills}</td>
                        <td>{row.deaths}</td>
                        <td>{row.headshots}</td>
                        <td>{row.damage}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(!!arenaState.result || arenaState.alphaScore >= arenaState.targetScore || arenaState.bravoScore >= arenaState.targetScore) && (
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
                    <button type="button" className="tdm-start" onClick={() => onArenaRematch?.()}>Play Again</button>
                    <button type="button" className="tdm-exit" onClick={() => onSelectMode('Free Ride')}>Back to City</button>
                  </div>
                )}
              </div>
            </div>
          )}

          {arenaState.lastPopup && nowSec - arenaState.lastPopup.ts < 0.7 && (
            <div className={`dmg-popup ${arenaState.lastPopup.zone}`}>{arenaState.lastPopup.label}</div>
          )}
          {arenaState.dropsNearPrompt && (
            <div className="loot-prompt" data-key="f">{arenaState.dropsNearPrompt}</div>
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

          {/* Active Tactical Augment Visual Overlays (F1 Cloak / F4 Smart Vision) */}
          {performance.now() / 1000 < arenaState.cloakUntil && (
            <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 14, boxShadow: 'inset 0 0 90px rgba(56,189,248,0.42)' }} aria-hidden="true" />
          )}
          {performance.now() / 1000 < arenaState.smartVisionUntil && (
            <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 14, boxShadow: 'inset 0 0 95px rgba(245,166,35,0.45)', background: 'rgba(245,166,35,0.06)' }} aria-hidden="true" />
          )}
          {/* Tactical Utility, Augment Abilities & Classic Controls Strip */}
          <div className="util-bar">
            <button type="button" onClick={() => onOpenBuyMenu?.()}><kbd>B</kbd> Buy</button>
            <button type="button" className="view-btn" onClick={() => { arenaState.fpv = !arenaState.fpv; arenaTick((n) => n + 1); }}><kbd>P</kbd> {arenaState.fpv ? '1P View' : '3P View'}</button>
            <button type="button" onClick={() => setKeybindsOpen((v) => !v)}><kbd>F10</kbd> Keys</button>
            <button type="button" onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); setLayoutEditorOpen(true); }}>Layout</button>
            {onGoHome && <button type="button" onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); onGoHome(); }}>Lobby</button>}
            {onExit && <button type="button" style={{ background: 'rgba(185,28,28,0.65)', color: '#fff' }} onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); onExit(); }}>Exit</button>}
            <span className={performance.now() / 1000 < arenaState.cloakUntil ? 'on' : ''}><kbd>F1</kbd> Cloak</span>
            <span className={performance.now() / 1000 < arenaState.armorActiveUntil ? 'on' : ''}><kbd>F2</kbd> Armor</span>
            <span><kbd>F3</kbd> Dash</span>
            <span className={performance.now() / 1000 < arenaState.smartVisionUntil ? 'on' : ''}><kbd>F4</kbd> Vision</span>
            <span><kbd>G/MMB</kbd> Frag ×{arenaState.grenades}</span>
            <span><kbd>Z</kbd> Med ×{arenaState.medkits}</span>
            <span className={arenaState.inCover || arenaState.holstered || arenaState.stance !== 'stand' ? 'on' : ''}>
              {arenaState.holstered ? 'HOLSTER [H]' : arenaState.inCover ? 'COVER [RMB]' : arenaState.stance.toUpperCase()}
            </span>
          </div>



          {/* Crisp CS2 Bottom-Right Ammo, Fire Mode & Weapon Readout */}
          <div className="cs-ammo">
            <small>{activeWeapon.label.toUpperCase()} · <span style={{ color: '#fde047' }}>{arenaState.fireMode.toUpperCase()}{touching ? '' : ' [V]'}</span></small>
            <strong>
              {activeWeapon.id === 'knife' ? 'MELEE' : arenaState.reloading ? 'RLD' : arenaState.ammo[arenaState.weaponIdx]}
              {activeWeapon.id !== 'knife' && <span> / {activeWeapon.magSize}</span>}
            </strong>
          </div>

          {/* Bottom Weapon Slots Bar (1..5 incl. Knife) */}
          <div className="weapon-bar">
            {ARENA_WEAPONS.map((w, i) => (
              <div key={w.id} data-key={w.key} className={`w-slot ${arenaState.weaponIdx === i ? 'active' : ''}`}>
                <kbd>{w.key}</kbd>
                <span>{w.label}</span>
                <b>{w.id === 'knife' ? 'MELEE' : arenaState.reloading && arenaState.weaponIdx === i ? 'RELOAD...' : `${arenaState.ammo[i]}/${w.magSize}`}</b>
              </div>
            ))}
          </div>
        </>
      )}

      {/* GTA Vice City Overlays: Wanted Stars, Mission Tracker, Passed/Failed Banner & Radio */}
      {state.gameMode === 'Vice City' && (
        <>
          <div className="wanted-stars" aria-label={`Wanted level ${state.wantedStars} stars`}>
            {[1, 2, 3, 4, 5].map((st) => (
              <span key={st} className={st <= state.wantedStars ? 'lit' : ''}>★</span>
            ))}
            {state.wantedStars > 0 && <small>HEAT {Math.ceil(viceState.heatSec)}s</small>}
          </div>

          <div className="vice-panel">
            <button type="button" className="vice-btn" onClick={() => onOpenMissions?.()}>
              <kbd>L</kbd> Missions ({viceState.completedIds.size}/6)
            </button>
            <div className="vice-radio">
              <span>♫</span>
              {RADIO_STATIONS.map((r) => {
                const short = r.id === 'off' ? 'Off' : r.id === 'vice86' ? 'Synth' : r.id === 'ktmfm' ? 'KTM' : 'Chill';
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={viceState.radioStation === r.id ? 'active' : ''}
                    onClick={() => {
                      viceState.radioStation = r.id;
                      radioEngine.setStation(r.id);
                      arenaTick((n) => n + 1);
                    }}
                  >
                    {short}
                  </button>
                );
              })}
            </div>
          </div>

          {viceState.bustedMeter > 4 && (
            <div className="busted-meter">
              <b>BUSTED</b>
              <div><i style={{ width: `${Math.min(100, viceState.bustedMeter)}%` }} /></div>
            </div>
          )}

          {viceState.activeMissionId && (
            <div className="mission-tracker">
              <div className="mt-head">
                <b>{viceState.objectiveLabel}</b>
                <span className={viceState.timeLeftSec < 15 ? 'low' : ''}>{Math.max(0, Math.ceil(viceState.timeLeftSec))}s</span>
              </div>
              <div className="mt-progress">
                <i style={{ width: `${Math.max(4, Math.min(100, ((viceState.stageIdx + 1) / Math.max(1, viceState.stageTotal)) * 100))}%` }} />
              </div>
              <small>
                {viceState.enemiesLeft > 0
                  ? `Targets left: ${viceState.enemiesLeft} · [LMB] Shoot or ram!`
                  : `Stage ${viceState.stageIdx + 1}/${Math.max(1, viceState.stageTotal)} · ${Math.round(Math.hypot(viceState.objectiveX - state.playerX, viceState.objectiveZ - state.playerZ))} m ${cardinalLabel(viceState.objectiveX - state.playerX, viceState.objectiveZ - state.playerZ)} (Follow GPS)`}
              </small>
            </div>
          )}

          {viceBanner && (
            <div className={`vice-banner ${viceBanner.kind}`}>
              <h2>{viceBanner.title}</h2>
              <p>{viceBanner.subtitle}</p>
              {viceBanner.reward && <b>{viceBanner.reward}</b>}
            </div>
          )}
        </>
      )}
      {state.gameMode === 'Helicopter' && !touching && (
        <div className="toast" role="status">Helicopter: W/S Move · A/D Turn · Space Ascend · Shift Descend</div>
      )}
      <div className="pins-layer" aria-hidden="true">
        {state.gameMode !== 'Battle Arena' && pins.map((p) => (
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
          {state.gameMode === 'Battle Arena' && (
            <>
              <div className="bar-row"><span>Armor {arenaState.helmet ? '+ Helm' : ''}</span><b>{state.armor}%</b></div>
              <div className="bar thin"><i className="armor" style={{ width: `${state.armor}%` }} /></div>
            </>
          )}
          <div className="bar-row"><span>XP</span><b>{state.xp % 200} / 200</b></div>
          <div className="bar thin"><i className="xp" style={{ width: `${(state.xp % 200) / 2}%` }} /></div>
        </div>
        <dl>
          <div><dt>NPR</dt><dd>{state.npr.toLocaleString('en-IN')}</dd></div>
          <div><dt>Coins</dt><dd>{state.coinsCollected}</dd></div>
        </dl>
      </section>

      <section className="heading">
        <Compass yaw={state.playerYaw} x={state.playerX} z={state.playerZ} targetId={state.gameMode === 'Battle Arena' ? '' : state.targetId} />
        {state.gameMode !== 'Battle Arena' && <p><b>{target.name}</b> {state.targetDist} m</p>}
        {state.gameMode === 'Checkpoint Race' && (
          <div className="race">
            <span>Gate <b>{state.checkpointIdx + 1}/{state.checkpointTotal}</b></span>
            <strong>{clock(state.raceTimer)}</strong>
          </div>
        )}
        {state.toast && state.gameMode !== 'Battle Arena' && <div className="toast" role="status">{state.toast}</div>}
      </section>

      <nav className="tools" aria-label="Ride controls">
        <span
          className="tool"
          title="Live FPS, frame time & network ping"
          style={{
            width: 'auto',
            padding: '0 9px',
            fontSize: 11,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            gap: 6,
            color: perfSnap.fps >= 55 ? '#86efac' : perfSnap.fps >= 30 ? '#fde047' : '#fca5a5',
            pointerEvents: 'none'
          }}
        >
          <span>{perfSnap.fps || '--'} FPS</span>
          <span style={{ color: '#94a3b8' }}>·</span>
          <span style={{ color: perfSnap.pingMs >= 0 && perfSnap.pingMs < 80 ? '#86efac' : perfSnap.pingMs >= 80 ? '#fde047' : '#cbd5e1' }}>
            {mpOnline && perfSnap.pingMs >= 0 ? `${perfSnap.pingMs} ms` : 'LOCAL'}
          </span>
        </span>
        <button className="tool room" onClick={(e) => { e.currentTarget.blur(); onOpenRoom(); }}>
          <i className={mpOnline ? 'dot on' : 'dot'} />
          {mpOnline ? <><b>{roomCode}</b><Icon name="users" size={16} />{onlineCount}</> : 'Solo ride'}
        </button>
        {tool('wrench', 'Inventory / Garage', 'I', onOpenGarage)}
        {tool('camera', `Camera: ${CAM_LABEL[state.cameraMode]}`, 'V', () => onCameraChange(next(CAM_ORDER, state.cameraMode)))}
        {tool('sun', `Time: ${TIME_PRESETS[state.timeMode].label}`, '[', () => onTimeChange(next(TIME_ORDER, state.timeMode)))}
        {tool('cloud', `Weather: ${WEATHER_PRESETS[state.weatherMode].label}`, ']', () => onWeatherChange(next(WEATHER_ORDER, state.weatherMode)))}
        {tool('light', `Headlight ${state.headlightOn ? 'on' : 'off'}`, 'N', onToggleLight, state.headlightOn)}
        {tool(state.soundOn ? 'sound' : 'mute', `Sound ${state.soundOn ? 'on' : 'off'}`, '', onToggleSound)}
        {onGoHome && (
          <button
            type="button"
            className="tool"
            title="Go to Home / Lobby Hub"
            onClick={(e) => { e.currentTarget.blur(); if (document.pointerLockElement) document.exitPointerLock(); onGoHome(); }}
            style={{ width: 'auto', padding: '0 10px', fontSize: 11, fontWeight: 700 }}
          >
            Home
          </button>
        )}
        {onExit && (
          <button
            type="button"
            className="tool"
            title="Exit to Sign-In Screen"
            onClick={(e) => { e.currentTarget.blur(); if (document.pointerLockElement) document.exitPointerLock(); onExit(); }}
            style={{ width: 'auto', padding: '0 10px', fontSize: 11, fontWeight: 700, color: '#fca5a5' }}
          >
            Exit
          </button>
        )}
        {touching && state.gameMode !== 'Battle Arena' && <button type="button" className={`tool keep ${chatOpen ? 'on' : ''}`} aria-label="Talk to riders nearby" aria-pressed={chatOpen} onClick={() => setChatOpen((v) => !v)}><Icon name="mic" /></button>}
        {tool('menu', 'Trip menu', 'M', () => onMenu(!menuOpen), menuOpen)}
      </nav>

      {state.gameMode !== 'Battle Arena' && !menuOpen && (
        <div className={`area-mode-bar ${state.gameMode === 'Vice City' ? 'vice' : ''}`} role="group" aria-label="Area crowd & event mode">
          {AREA_MODE_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              className={areaMode === id ? `on ${id}` : ''}
              title={AREA_MODES[id].desc}
              onClick={(e) => { e.currentTarget.blur(); onSelectAreaMode(id); }}
            >
              {AREA_MODES[id].label}
            </button>
          ))}
        </div>
      )}

      {menuOpen && (
        <aside className="panel trip" aria-label="Trip menu">
          <header><h3>Trip</h3><button className="x" aria-label="Close trip menu" onClick={() => onMenu(false)}><Icon name="close" /></button></header>
          {touching && (
            <div className="quick" role="group" aria-label="Quick actions">
              <button type="button" onClick={() => { onMenu(false); onOpenGarage(); }}><Icon name="wrench" />Garage</button>
              <button type="button" onClick={() => { onMenu(false); tapKey('o'); }}><Icon name="menu" />Settings</button>
              <button type="button" onClick={() => { onMenu(false); setLayoutEditorOpen(true); }}><Icon name="copy" />Buttons</button>
              <button type="button" onClick={() => { onMenu(false); onOpenMissions?.(); }}><Icon name="crown" />Missions</button>
              <button type="button" onClick={() => { onMenu(false); onOpenRoom(); }}><Icon name="users" />Squad</button>
              <button type="button" aria-pressed={state.soundOn} onClick={onToggleSound}><Icon name={state.soundOn ? 'sound' : 'mute'} />Sound</button>
              <button type="button" aria-pressed={state.headlightOn} onClick={onToggleLight}><Icon name="light" />Lights</button>
              <button type="button" onClick={() => { onMenu(false); fillScreen(); }}><Icon name="camera" />Full screen</button>
            </div>
          )}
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
          <Segment label="Area Mode" value={areaMode} onPick={onSelectAreaMode} items={AREA_MODE_ORDER.map((id) => ({ id, label: AREA_MODES[id].label }))} />
          <Segment label="Time of day" value={state.timeMode} onPick={onTimeChange} items={TIME_ORDER.map((id) => ({ id, label: TIME_PRESETS[id].label.replace(' Hour', '') }))} />
          <Segment label="Weather" value={state.weatherMode} onPick={onWeatherChange} items={[{ id: 'clear', label: 'Clear' }, { id: 'rain', label: 'Rain' }, { id: 'mist', label: 'Mist' }]} />
          <Segment label="Graphics" value={quality} onPick={onQuality} items={(Object.keys(QUALITY) as QualityLevel[]).map((id) => ({ id, label: QUALITY[id].label }))} />
          <div className="field for-mouse">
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
            <h4>Controls &amp; Navigation</h4>
            <div style={{ display: 'grid', gap: 6 }}>
              <button type="button" className="chip" onClick={() => { onMenu(false); setLayoutEditorOpen(true); }}>Arrange the touch buttons</button>
              {!touching && <button type="button" className="chip" onClick={() => { onMenu(false); setKeybindsOpen(true); }}>Open the keyboard guide and manual</button>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 4 }}>
                {onGoHome && (
                  <button type="button" className="chip" onClick={() => { onMenu(false); onGoHome(); }}>
                    Go to Home / Lobby
                  </button>
                )}
                {onExit && (
                  <button type="button" className="chip" style={{ borderColor: 'rgba(239,68,68,0.55)', color: '#fca5a5' }} onClick={() => { onMenu(false); onExit(); }}>
                    Exit to Sign-In
                  </button>
                )}
              </div>
            </div>
          </div>
          <p className="credit">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. People and animals: Microsoft Rocketbox (MIT).</p>
        </aside>
      )}

      <TouchControls
        place={place}
        vice={state.gameMode === 'Vice City'}
        free={state.gameMode === 'Free Ride'}
      />
      {layoutEditorOpen && <ControlsLayoutEditor start={place} onClose={() => setLayoutEditorOpen(false)} />}
      {keybindsOpen && <ControlsGuideModal start={state.gameMode === 'Battle Arena' ? 'battle' : state.mounted ? (playerAct.driving ? 'car' : 'bike') : 'foot'} onClose={() => setKeybindsOpen(false)} />}
      {state.gameMode !== 'Battle Arena' && (
        <section className="place" style={{ pointerEvents: 'auto', cursor: 'pointer' }} onClick={() => setMapOpen(true)} title="Click to open interactive map & Live GPS">
          {userSettings?.showRadar !== false && <MiniMap roads={roads} x={state.playerX} z={state.playerZ} yaw={state.playerYaw} targetId={state.targetId} isVice={state.gameMode === 'Vice City'} />}
          <div className="place-name">
            <b>{state.areaName}</b>
            <span>{VALLEY_CITIES.has(state.cityId) ? valleyCity(state.playerX, state.playerZ) : city.name} · Tap map for GPS</span>
          </div>
        </section>
      )}
      {mapOpen && (
        <InteractiveMap
          roads={roads}
          cityId={state.cityId}
          playerX={state.playerX}
          playerZ={state.playerZ}
          playerYaw={state.playerYaw}
          targetId={state.targetId}
          free={state.gameMode === 'Free Ride'}
          onSelectTarget={onSelectTarget}
          onClose={() => setMapOpen(false)}
        />
      )}

      {state.gameMode !== 'Battle Arena' && (
        <section className="center-low">
          {state.nearTempleFast && (
            <div className="caption"><b lang="ne">मन्दिर अगाडि यसरी चलाउने?</b><span>Riding like that in front of a temple?</span></div>
          )}
          {actions.length > 0 && (
            <div className="prompt">{actions.map((m) => <span key={m[1]} data-key={m[1].toLowerCase()}><kbd>{m[1]}</kbd>{m[2]}</span>)}</div>
          )}
          <MouseHint />
          <div className="keys">
            {bindsFor(state.mounted ? (playerAct.driving ? 'car' : 'bike') : 'foot').filter((b) => b.hint).map((b) => <span key={b.does}>{b.keys.map((k) => <kbd key={k}>{k}</kbd>)}{b.does}</span>)}
            {state.gameMode === 'Vice City' && <><span><kbd>L</kbd>Missions</span><span><kbd>LMB</kbd>Shoot</span></>}
          </div>
        </section>
      )}

      {state.gameMode !== 'Battle Arena' && (
        <section className="right-low">
          <div className="chat">
            <div className="chat-log" aria-live="polite">
              {chatLog.map((m) => (
                <p key={m.id} style={{ opacity: m.clarity }}><b>{m.name}</b> <small>{m.room ? 'to the room' : m.dist > 0 ? `${m.dist} m` : 'you'}</small> {m.text}</p>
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
      )}
    </div>
  );
}
