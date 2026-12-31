import { useEffect, useRef, useState } from 'react';
import { CITY_LIST, CityId } from '../data/cities';
import { LANDMARKS, TIME_PRESETS, WEATHER_PRESETS } from '../data/kathmandu';
import { ChatMessage } from '../net/multiplayer';
import { CameraMode, GameMode, HudState, LandmarkPin, RoadSeg, TimeMode, WeatherMode } from '../types';

const GAME_MODE_LIST: GameMode[] = ['Free Ride', 'Checkpoint Race', 'Collect & Earn', 'Battle Arena'];

const TIME_ORDER: TimeMode[] = ['morning', 'golden', 'dusk', 'night'];
const WEATHER_ORDER: WeatherMode[] = ['clear', 'rain', 'mist'];
const CAM_ORDER: CameraMode[] = ['chase', 'close', 'fpv'];

export function HUD({
  state,
  roads,
  pins,
  mpOnline,
  onlineCount,
  roomCode,
  chatLog,
  onSendChat,
  onOpenRoom,
  onSelectCity,
  onSelectMode,
  onStartVoice,
  onStopVoice,
  onTimeChange,
  onWeatherChange,
  onCameraChange,
  onToggleLight,
  onToggleSound,
  onSelectTarget
}: {
  state: HudState;
  roads: RoadSeg[];
  pins: LandmarkPin[];
  mpOnline: boolean;
  onlineCount: number;
  roomCode: string;
  chatLog: ChatMessage[];
  onSendChat: (text: string) => void;
  onOpenRoom: () => void;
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
  const mapRef = useRef<HTMLCanvasElement>(null);
  const [chatInput, setChatInput] = useState('');
  const next = <T,>(arr: T[], cur: T) => arr[(arr.indexOf(cur) + 1) % arr.length];

  useEffect(() => {
    const cvs = mapRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const w = cvs.width;
    const h = cvs.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(20, 14, 11, 0.9)';
    ctx.fillRect(0, 0, w, h);

    const scale = 0.28;
    const toX = (wx: number) => w / 2 + (wx - state.playerX) * scale;
    const toY = (wz: number) => h / 2 + (wz - state.playerZ) * scale;

    // OSM Roads on minimap
    ctx.strokeStyle = 'rgba(224, 176, 96, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const r of roads) {
      const dx = (Math.sin(r.rotY) * r.len) / 2;
      const dz = (Math.cos(r.rotY) * r.len) / 2;
      ctx.moveTo(toX(r.x - dx), toY(r.z - dz));
      ctx.lineTo(toX(r.x + dx), toY(r.z + dz));
    }
    ctx.stroke();

    // Navigation route line to destination
    const targetLm = LANDMARKS.find((l) => l.id === state.targetId);
    if (targetLm) {
      ctx.strokeStyle = '#ffcf6e';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      ctx.lineTo(toX(targetLm.x), toY(targetLm.z));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Landmarks
    for (const lm of LANDMARKS) {
      const isTarget = lm.id === state.targetId;
      ctx.fillStyle = isTarget ? '#ffcf6e' : '#c8331f';
      ctx.beginPath();
      ctx.arc(toX(lm.x), toY(lm.z), isTarget ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player heading arrow at center
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-state.playerYaw);
    ctx.fillStyle = '#f5f0e6';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [roads, state.playerX, state.playerZ, state.playerYaw, state.targetId]);

  const targetLm = LANDMARKS.find((l) => l.id === state.targetId) || LANDMARKS[4];

  return (
    <div className="hud">
      {/* Floating 3D Landmark Pins */}
      <div className="pins-layer">
        {pins.map((p) => (
          <div key={p.id} className="lm-pin" style={{ left: p.sx, top: p.sy }}>
            <span className="lm-ico">🛕</span>
            <span>
              <b>{p.name}</b>
              <small>{p.dist} m</small>
            </span>
          </div>
        ))}
      </div>

      {/* Nepali + English Contextual Speech Bubble */}
      {state.nearTempleFast && (
        <div className="npc-bubble">
          <div className="ne" lang="ne">मन्दिर अगाडि यसरी चलाउने?</div>
          <div className="en">Riding like that in front of a temple?</div>
        </div>
      )}

      {state.toast && <div className="toast">{state.toast}</div>}
      {state.prompt && <div className="interact-prompt">{state.prompt}</div>}

      {/* Top Bar */}
      <div className="hud-top">
        <div className="nav-card">
          <div className="pill wallet-pill">
            <span className={`mp-dot ${mpOnline ? 'on' : ''}`} />
            <span>{mpOnline ? `${onlineCount} online` : 'Solo'}</span>
            <span className="sep">·</span>
            <span>Lv.{state.level}</span>
            <span className="sep">·</span>
            <span>HP <b>{state.hp}</b></span>
            <span className="sep">·</span>
            <span>NPR <b>{state.npr}</b></span>
            <span className="sep">·</span>
            <span>Coins {state.coinsCollected}</span>
          </div>
          <div className="nav-row">
            <select
              className="nav-select"
              value={state.cityId}
              onChange={(e) => {
                e.currentTarget.blur();
                onSelectCity(e.target.value as CityId);
              }}
              aria-label="Select City"
            >
              {CITY_LIST.map((c) => (
                <option key={c.id} value={c.id}>
                  Map: {c.name}
                </option>
              ))}
            </select>
            <span className="sep">·</span>
            <select
              className="nav-select"
              value={state.gameMode}
              onChange={(e) => {
                e.currentTarget.blur();
                onSelectMode(e.target.value as GameMode);
              }}
              aria-label="Select Mode"
            >
              {GAME_MODE_LIST.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          {state.gameMode === 'Checkpoint Race' && (
            <div className="pill race-pill">
              Checkpoint <b>{state.checkpointIdx + 1}/{state.checkpointTotal}</b> · {state.raceTimer.toFixed(1)}s
            </div>
          )}
          <div className="nav-row">
            <span
              className="nav-arrow"
              style={{ transform: `rotate(${state.targetBearingDeg}deg)` }}
            >
              ▲
            </span>
            <select
              className="nav-select"
              value={state.targetId}
              onChange={(e) => {
                e.currentTarget.blur();
                onSelectTarget(e.target.value);
              }}
              aria-label="Where to"
            >
              {LANDMARKS.map((lm) => (
                <option key={lm.id} value={lm.id}>
                  Go to: {lm.name}
                </option>
              ))}
            </select>
            <span className="nav-dist">{state.targetDist} m</span>
          </div>
        </div>

        <div className="btn-row">
          <button onClick={(e) => { e.currentTarget.blur(); onOpenRoom(); }}>
            Room {roomCode ? `${roomCode} ` : ''}({onlineCount})
          </button>
          <button onClick={(e) => { e.currentTarget.blur(); onCameraChange(next(CAM_ORDER, state.cameraMode)); }}>
            View: {state.cameraMode.toUpperCase()}
          </button>
          <button onClick={(e) => { e.currentTarget.blur(); onTimeChange(next(TIME_ORDER, state.timeMode)); }}>
            {TIME_PRESETS[state.timeMode].label}
          </button>
          <button onClick={(e) => { e.currentTarget.blur(); onWeatherChange(next(WEATHER_ORDER, state.weatherMode)); }}>
            {WEATHER_PRESETS[state.weatherMode].label}
          </button>
          <button onClick={(e) => { e.currentTarget.blur(); onToggleLight(); }}>Light: {state.headlightOn ? 'ON' : 'OFF'}</button>
          <button onClick={(e) => { e.currentTarget.blur(); onToggleSound(); }}>Sound: {state.soundOn ? 'ON' : 'OFF'}</button>
        </div>
      </div>

      {/* Proximity Chat Panel (45m Spatial Audio & Distance Fade) */}
      <div className="chat-panel">
        <div className="chat-log">
          {chatLog.map((m) => (
            <div key={m.id} className="chat-line" style={{ opacity: m.clarity }}>
              <b>{m.name}</b>
              <small>{m.dist > 0 ? `${m.dist}m` : 'you'}</small>: {m.text}
            </div>
          ))}
        </div>
        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            const txt = chatInput.trim();
            if (txt) onSendChat(txt);
            setChatInput('');
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          <input
            type="text"
            value={chatInput}
            maxLength={140}
            placeholder="Say something nearby (45m range)..."
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            onKeyUp={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            className={`mic-btn ${state.micActive ? 'live' : ''}`}
            onMouseDown={onStartVoice}
            onMouseUp={onStopVoice}
            onMouseLeave={() => { if (state.micActive) onStopVoice(); }}
            onTouchStart={onStartVoice}
            onTouchEnd={onStopVoice}
            title="Hold to talk (45m proximity voice)"
          >
            {state.micActive ? '● REC' : '🎤'}
          </button>
          <button type="submit">Send</button>
        </form>
      </div>

      {/* Bottom Bar */}
      <div className="hud-bottom">
        <div className="bottom-left">
          <canvas ref={mapRef} className="minimap" width={128} height={128} />
          <div className="place-block">
            <b>{state.areaName}</b>
            <span>Nav: {targetLm.name} ({state.targetDist} m) · {state.mounted ? 'WASD Ride' : 'WASD Walk'}</span>
          </div>
        </div>

        <div className="action-hint">
          <kbd>E</kbd> {state.mounted ? 'Walk' : 'Ride'} · <kbd>J</kbd> Punch · <kbd>K</kbd> Kick
        </div>

        <div className="speed-minimal">
          <span className="spd-num">{state.speedKmh}</span>
          <div className="spd-meta">
            <span className="spd-gear">{state.mounted ? (state.gear === 0 ? 'N' : state.gear) : 'W'}</span>
            <small>km/h</small>
          </div>
        </div>
      </div>
    </div>
  );
}
