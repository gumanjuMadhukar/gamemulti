import { Component, ErrorInfo, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { EffectComposer, Bloom, BrightnessContrast, ChromaticAberration, HueSaturation, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { radioEngine } from './audio/radioEngine';
import { soundEngine } from './audio/soundEngine';
import { BATTLE_MAP_THEMES, BattleMapId } from './data/battleMaps';
import { CityId, NEPAL_CITIES } from './data/cities';
import { FUEL_PRICE, LANDMARKS } from './data/kathmandu';
import { ChatMessage, JoinOptions, MultiplayerClient, playProximityChime, RemotePlayer, RoomInfo, VOICE_RANGE } from './net/multiplayer';
import { Atmosphere } from './scene/Atmosphere';
import { MissionObjects, Waypoint } from './scene/MissionObjects';
import { ArenaShooter } from './scene/ArenaShooter';
import { ArenaLobby } from './components/ArenaLobby';
import { ArenaBuyMenu } from './components/ArenaBuyMenu';
import { BootScreen } from './components/BootScreen';
import { MissionBoard } from './components/MissionBoard';
import { SettingsModal } from './components/SettingsModal';
import { StoreModal } from './components/StoreModal';
import { AdminPortal } from './admin/AdminPortal';
import { RenderPipeline } from './scene/RenderPipeline';
import { RaceMode } from './scene/modes/RaceMode';
import { claimSeasonReward, createGuestProfile, purchaseCosmetic, restoreSession, submitMatchResult, syncLoadout, syncSettings } from './net/apiClient';
import { COSMETIC_CATALOG } from './utils/ranks';
import { gameModeManager } from './utils/gameModeManager';
import { ViceCityWorld } from './scene/ViceCityWorld';
import { HelicopterMode } from './scene/HelicopterMode';
import { arenaState, resetArenaMatch, TeamId } from './utils/arenaState';
import { addWantedHeat, clearViceMission, viceState } from './utils/viceState';
import { OSMWorld } from './scene/OSMWorld';
import { tryCityInteract } from './scene/CityServices';
import { isTyping, PlayerBike } from './scene/PlayerBike';
import { RemotePlayers } from './scene/RemotePlayers';
import { RideEffects } from './scene/RideEffects';
import { HUD } from './components/HUD';
import { GaragePanel, GarageUpgrades } from './components/GaragePanel';
import { LoginOverlay } from './components/LoginOverlay';
import { RoomPanel } from './components/RoomPanel';
import { initialQuality, QUALITY, QualityLevel, saveQuality } from './utils/quality';
import { TANK_LITRES } from './utils/bikeSim';
import { ride } from './utils/rideState';
import { loadProgress, saveProgress } from './utils/storage';
import { BuildingFootprint, CameraMode, Collectible, GameMode, HomeState, HudState, LandmarkPin, PlayerProfile, PostMatchSummary, RoadSeg, TimeMode, WeatherMode } from './types';

const TIME_ORDER: TimeMode[] = ['morning', 'golden', 'dusk', 'night', 'vice'];
const WEATHER_ORDER: WeatherMode[] = ['clear', 'rain', 'mist'];
const CAM_ORDER: CameraMode[] = ['chase', 'close', 'fpv'];

const NIGHT_GLOW: Record<TimeMode, number> = { morning: 0, golden: 0, dusk: 0.45, night: 0.7, vice: 0.52 };

class CanvasErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(err: Error) {
    return { error: err?.message || '3D scene failed to initialize.' };
  }
  componentDidCatch(err: Error, info: ErrorInfo) {
    console.error('Empire Rule 3D Canvas error:', err, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#0f172a', color: '#f8fafc', padding: 24, textAlign: 'center', zIndex: 9999 }}>
          <div style={{ maxWidth: 460 }}>
            <h2 style={{ marginBottom: 8 }}>3D Engine Error</h2>
            <p style={{ color: '#cbd5e1', marginBottom: 16 }}>{this.state.error}</p>
            <button type="button" onClick={() => window.location.reload()} style={{ padding: '10px 18px', borderRadius: 8, border: 0, background: '#ea580c', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function makeCoins(): Collectible[] {
  return Array.from({ length: 14 }, (_, i) => ({
    id: `coin-${i}`,
    x: Math.cos(i * 0.95) * (10 + (i % 4) * 14),
    z: Math.sin(i * 0.95) * (10 + (i % 4) * 14),
    kind: 'coin',
    taken: false
  }));
}

function makeCheckpoints(): Collectible[] {
  return [
    { id: 'cp-0', x: 0, z: -18, kind: 'checkpoint', taken: false },
    { id: 'cp-1', x: 26, z: -26, kind: 'checkpoint', taken: false },
    { id: 'cp-2', x: 42, z: 12, kind: 'checkpoint', taken: false },
    { id: 'cp-3', x: -16, z: 32, kind: 'checkpoint', taken: false },
    { id: 'cp-4', x: -34, z: -6, kind: 'checkpoint', taken: false },
    { id: 'cp-5', x: 0, z: 8, kind: 'checkpoint', taken: false }
  ];
}

export default function App() {
  const initialSave = useRef(loadProgress()).current;
  const [roads, setRoads] = useState<RoadSeg[]>([]);
  const [buildings, setBuildings] = useState<BuildingFootprint[]>([]);
  const [pins, setPins] = useState<LandmarkPin[]>([]);
  const [coins, setCoins] = useState<Collectible[]>(makeCoins);
  const [checkpoints] = useState<Collectible[]>(makeCheckpoints);
  const [quality, setQuality] = useState<QualityLevel>(initialQuality);
  const [menuOpen, setMenuOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [missionBoardOpen, setMissionBoardOpen] = useState(false);
  const [buyMenuOpen, setBuyMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(() => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin'));
  const [bootDone, setBootDone] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile>(() => createGuestProfile());
  const [postMatch, setPostMatch] = useState<PostMatchSummary | null>(null);
  const [upgrades, setUpgrades] = useState<GarageUpgrades>({
    engineLevel: initialSave.engineLevel,
    gripLevel: initialSave.gripLevel,
    bikeColor: initialSave.bikeColor
  });
  const [respawnKey, setRespawnKey] = useState(0);
  const [riderColor, setRiderColor] = useState('#7f1d1d');
  const [arenaTeam, setArenaTeam] = useState<TeamId>('alpha');
  const [arenaStarted, setArenaStarted] = useState(false);
  const [activeMapId, setActiveMapId] = useState<BattleMapId>('kathmandu');
  const focusRef = useRef({ x: 0, z: 8 });
  const [joined, setJoined] = useState(false);
  const [mpOnline, setMpOnline] = useState(false);
  const [roomInfo, setRoomInfo] = useState<RoomInfo | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [roomOpen, setRoomOpen] = useState(false);
  const [lobbyError, setLobbyError] = useState('');
  const [remotePlayers, setRemotePlayers] = useState<Map<string, RemotePlayer>>(new Map());
  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const hudPosRef = useRef({ x: 0, z: 8, yaw: 0, soundOn: true });
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [homeState, setHomeState] = useState<HomeState>({
    doorOpen: false,
    winLeftOpen: false,
    winRightOpen: false,
    winUpOpen: false
  });
  const [hud, setHud] = useState<HudState>({
    speedKmh: 0,
    rpm: 900,
    gear: 0,
    mounted: true,
    floorY: 0,
    playerX: 0,
    playerZ: 8,
    playerYaw: 0,
    areaName: NEPAL_CITIES[initialSave.lastCity].subtitle,
    cityId: initialSave.lastCity,
    gameMode: 'Free Ride',
    osmRoads: 0,
    osmBuildings: 0,
    timeMode: 'golden',
    weatherMode: 'clear',
    cameraMode: 'chase',
    headlightOn: false,
    fuel: initialSave.fuel,
    engineOn: true,
    indicator: 0,
    soundOn: true,
    nearTempleFast: false,
    toast: '',
    targetId: 'home',
    targetDist: 15,
    targetBearingDeg: 0,
    prompt: '',
    npr: initialSave.npr,
    xp: initialSave.xp,
    level: initialSave.level,
    hp: 100,
    armor: 50,
    wantedStars: 0,
    chiyaCount: initialSave.chiyaCount,
    momoCount: initialSave.momoCount,
    coinsCollected: initialSave.coinsCollected,
    missionsCompleted: initialSave.missionsCompleted,
    wins: initialSave.wins,
    raceTimer: 0,
    raceActive: false,
    checkpointIdx: 0,
    checkpointTotal: checkpoints.length,
    shakingHands: false,
    attacking: '',
    micActive: false
  });

  const hudRef = useRef(hud);
  hudRef.current = hud;
  useEffect(() => {
    ride.bike.fuel = initialSave.fuel;
    for (const id of initialSave.completedMissions || []) viceState.completedIds.add(id);
    restoreSession().then((p) => { if (p) setProfile(p); });
  }, [initialSave]);

  // Apply equipped weapon skin & sensitivity settings dynamically
  useEffect(() => {
    const skin = COSMETIC_CATALOG.find((c) => c.id === profile.equippedLoadout.weaponSkins.rifle);
    if (skin) {
      arenaState.skinColor = skin.color;
      arenaState.skinAccent = skin.accent;
    }
    const outfit = COSMETIC_CATALOG.find((c) => c.id === profile.equippedLoadout.outfitId);
    if (outfit) setRiderColor(outfit.color);
    arenaState.sensitivity = profile.userSettings.sensitivity;
    arenaState.invertY = profile.userSettings.invertY;
  }, [profile]);

  // Keep HUD armor / wantedStars / buyMenu synced cleanly
  useEffect(() => {
    if (!joined) return;
    const id = setInterval(() => {
      setHud((p) => {
        if (p.armor === arenaState.armor && p.wantedStars === viceState.wantedStars) return p;
        return { ...p, armor: arenaState.armor, wantedStars: viceState.wantedStars };
      });
      setBuyMenuOpen(arenaState.buyMenuOpen);
    }, 120);
    return () => clearInterval(id);
  }, [joined]);

  // Auto-save progress to localStorage whenever progression changes
  useEffect(() => {
    saveProgress({
      npr: hud.npr,
      xp: hud.xp,
      level: hud.level,
      chiyaCount: hud.chiyaCount,
      momoCount: hud.momoCount,
      coinsCollected: hud.coinsCollected,
      missionsCompleted: hud.missionsCompleted,
      wins: hud.wins,
      lastCity: hud.cityId,
      bestRaceSec: null,
      engineLevel: upgrades.engineLevel,
      gripLevel: upgrades.gripLevel,
      bikeColor: upgrades.bikeColor,
      fuel: hud.fuel,
      completedMissions: Array.from(viceState.completedIds),
      bestArenaKills: Math.max(initialSave.bestArenaKills || 0, arenaState.kills)
    });
  }, [hud.npr, hud.xp, hud.level, hud.chiyaCount, hud.momoCount, hud.coinsCollected, hud.missionsCompleted, hud.wins, hud.cityId, hud.fuel, upgrades.engineLevel, upgrades.gripLevel, upgrades.bikeColor, initialSave.bestArenaKills]);

  // Race timer tick
  useEffect(() => {
    if (hud.gameMode !== 'Checkpoint Race' || !joined) return;
    const id = setInterval(() => {
      setHud((p) => ({ ...p, raceTimer: p.raceTimer + 0.1 }));
    }, 100);
    return () => clearInterval(id);
  }, [hud.gameMode, joined]);

  const showToast = useCallback((msg: string) => {
    setHud((prev) => ({ ...prev, toast: msg }));
    setTimeout(() => {
      setHud((prev) => (prev.toast === msg ? { ...prev, toast: '' } : prev));
    }, 2600);
  }, []);

  const handleOsmLoaded = useCallback((r: RoadSeg[], b: BuildingFootprint[]) => {
    setRoads(r);
    setBuildings(b);
    setHud((prev) => ({ ...prev, osmRoads: r.length, osmBuildings: b.length }));
  }, []);

  const handleTelemetry = useCallback(
    (t: {
      speedKmh: number;
      rpm: number;
      gear: number;
      mounted: boolean;
      floorY: number;
      playerX: number;
      playerZ: number;
      playerYaw: number;
      areaName: string;
      nearTempleFast: boolean;
      targetDist: number;
      targetBearingDeg: number;
      prompt: string;
      fuel: number;
      engineOn: boolean;
      indicator: HudState['indicator'];
    }) => {
      hudPosRef.current.x = t.playerX;
      hudPosRef.current.z = t.playerZ;
      hudPosRef.current.yaw = t.playerYaw;
      mpRef.current?.sendMove(t.playerX, t.floorY + 0.72, t.playerZ, t.playerYaw, t.speedKmh / 3.6, t.mounted);

      // Collect nearby coins
      setCoins((prev) => {
        let collectedNow = 0;
        const next = prev.map((c) => {
          if (!c.taken && Math.hypot(t.playerX - c.x, t.playerZ - c.z) < 2.2) {
            collectedNow++;
            return { ...c, taken: true };
          }
          return c;
        });
        if (collectedNow > 0) {
          soundEngine.chime(820);
          setHud((h) => {
            const nextXp = h.xp + collectedNow * 20;
            return {
              ...h,
              npr: h.npr + collectedNow * 25,
              xp: nextXp,
              level: Math.floor(nextXp / 200) + 1,
              coinsCollected: h.coinsCollected + collectedNow,
              toast: `+${collectedNow * 25} NPR · +${collectedNow * 20} XP!`
            };
          });
        }
        return collectedNow > 0 ? next : prev;
      });

      // Race checkpoint detection
      setHud((h) => {
        if (h.gameMode === 'Checkpoint Race') {
          const cp = checkpoints[h.checkpointIdx];
          if (cp && Math.hypot(t.playerX - cp.x, t.playerZ - cp.z) < 3.6) {
            soundEngine.chime(760);
            if (h.checkpointIdx + 1 >= checkpoints.length) {
              const nextXp = h.xp + 120;
              return {
                ...h,
                ...t,
                checkpointIdx: 0,
                raceTimer: 0,
                npr: h.npr + 250,
                xp: nextXp,
                level: Math.floor(nextXp / 200) + 1,
                missionsCompleted: h.missionsCompleted + 1,
                wins: h.wins + 1,
                toast: `Race Finished! +250 NPR · +120 XP (${h.raceTimer.toFixed(1)}s)`
              };
            }
            return {
              ...h,
              ...t,
              checkpointIdx: h.checkpointIdx + 1,
              toast: `Checkpoint ${h.checkpointIdx + 1}/${checkpoints.length}!`
            };
          }
        }
        return { ...h, ...t };
      });
    },
    [checkpoints]
  );

  const handleJoin = useCallback(
    (opts: JoinOptions) => {
      setLobbyError('');
      setRiderColor(opts.color);
      if (opts.team) setArenaTeam(opts.team);
      if (opts.city && opts.city in NEPAL_CITIES) {
        const nextCity = opts.city as CityId;
        setHud((p) => ({ ...p, cityId: nextCity, areaName: NEPAL_CITIES[nextCity].subtitle }));
      }
      const allowedModes: GameMode[] = ['Free Ride', 'Checkpoint Race', 'Collect & Earn', 'Battle Arena', 'Vice City', 'Helicopter'];
      if (opts.mode && allowedModes.includes(opts.mode as GameMode)) {
        const picked = opts.mode as GameMode;
        setHud((p) => ({
          ...p,
          gameMode: picked,
          timeMode: picked === 'Vice City' ? 'vice' : picked === 'Battle Arena' ? 'morning' : p.timeMode,
          raceTimer: 0,
          checkpointIdx: 0
        }));
        setArenaStarted(false);
        if (picked === 'Vice City') {
          radioEngine.setStation('vice86');
          viceState.radioStation = 'vice86';
        }
      }
      mpRef.current?.disconnect();
      const client = new MultiplayerClient(
        (map) => setRemotePlayers(map),
        (room, id) => {
          setRoomInfo(room);
          setMyId(id);
          if (room) setJoined(true);
        },
        (msg) => {
          const me = hudPosRef.current;
          const dist = Math.round(Math.hypot(msg.x - me.x, msg.z - me.z));
          if (dist > VOICE_RANGE && msg.id !== client.myId) return;
          const clarity = dist <= 10 ? 1 : Math.max(0.25, 1 - (dist - 10) / (VOICE_RANGE - 10));
          if (msg.id !== client.myId) {
            playProximityChime(msg.x, msg.z, me.x, me.z, me.yaw, me.soundOn);
          }
          setChatLog((prev) => [
            ...prev.slice(-7),
            { id: `${msg.ts}-${msg.id}`, senderId: msg.id, name: msg.name, text: msg.text, dist, clarity, ts: msg.ts }
          ]);
        },
        (connected) => setMpOnline(connected),
        (errorMsg) => {
          setLobbyError(errorMsg);
          if (/Solo Mode/i.test(errorMsg)) {
            setJoined(true);
            setRoomInfo({
              code: opts.code || 'SOLO',
              name: opts.roomName || 'Nepal Solo',
              mode: opts.mode || 'Free Ride',
              maxPlayers: 1,
              hostId: 'local',
              count: 1,
              players: [{ id: 'local', name: opts.name, color: opts.color, x: 0, y: 0.72, z: 8, yaw: 0, speed: 0, mounted: true }]
            });
            setMyId('local');
            showToast('Solo Mode active — progress auto-saved locally');
          }
        },
        (reason) => {
          setJoined(false);
          setRoomOpen(false);
          setRoomInfo(null);
          setRemotePlayers(new Map());
          setLobbyError(reason);
        }
      );

      client.onVoice = (msg) => {
        const me = hudPosRef.current;
        if (!me.soundOn) return;
        const dist = Math.hypot(msg.x - me.x, msg.z - me.z);
        if (dist > VOICE_RANGE) return;
        const vol = dist <= 10 ? 1 : Math.max(0.08, 1 - (dist - 10) / (VOICE_RANGE - 10));
        try {
          const audio = new Audio(msg.audio);
          audio.volume = vol;
          audio.play().catch(() => {});
        } catch {}
      };

      client.onAction = (msg) => {
        const me = hudPosRef.current;
        if (Math.hypot(msg.x - me.x, msg.z - me.z) < 3.5) {
          setHud((p) => {
            const dmg = msg.kind === 'kick' ? 18 : 12;
            return { ...p, hp: Math.max(0, p.hp - dmg), toast: `${msg.name} hit you with a ${msg.kind}! (-${dmg} HP)` };
          });
        }
      };

      mpRef.current = client;
      client.connectAndEnter(opts);
    },
    [showToast]
  );

  const handleLeaveRoom = useCallback(() => {
    mpRef.current?.disconnect();
    mpRef.current = null;
    setJoined(false);
    setRoomOpen(false);
    setRoomInfo(null);
    setRemotePlayers(new Map());
    setChatLog([]);
    const u = new URL(window.location.href);
    u.searchParams.delete('room');
    window.history.replaceState({}, '', u.toString());
  }, []);

  const handleSendChat = useCallback((text: string) => {
    mpRef.current?.sendChat(text);
  }, []);

  const handleAttack = useCallback((kind: 'punch' | 'kick') => {
    mpRef.current?.sendAction(kind);
    showToast(kind === 'kick' ? 'Road Rash Kick! [K]' : 'Punch! [J]');
  }, [showToast]);

  const handleStartVoice = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return showToast('Mic not supported in this browser');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') mpRef.current?.sendVoice(reader.result);
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      recorderRef.current = rec;
      rec.start();
      setHud((p) => ({ ...p, micActive: true }));
    } catch {
      showToast('Allow microphone permission to talk nearby');
    }
  }, [showToast]);

  const handleStopVoice = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setHud((p) => ({ ...p, micActive: false }));
  }, []);

  const handleToggleHome = useCallback((key: keyof HomeState) => {
    setHomeState((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleBuy = useCallback((item: 'chiya' | 'momo') => {
    const cost = item === 'chiya' ? 40 : 120;
    setHud((prev) => {
      if (prev.npr < cost) return { ...prev, toast: `Not enough NPR! Need NPR ${cost}` };
      soundEngine.chime(item === 'chiya' ? 680 : 760);
      return {
        ...prev,
        npr: prev.npr - cost,
        hp: Math.min(100, prev.hp + (item === 'momo' ? 35 : 15)),
        chiyaCount: item === 'chiya' ? prev.chiyaCount + 1 : prev.chiyaCount,
        momoCount: item === 'momo' ? prev.momoCount + 1 : prev.momoCount,
        toast: item === 'chiya' ? 'Bought Hot Masala Chiya! (+15 HP)' : 'Bought Steamed Momo! (+35 HP)'
      };
    });
  }, []);

  const handleCrash = useCallback((damage: number, message: string, fine = 0) => {
    if (hudRef.current.gameMode === 'Vice City' && /knocked someone|collided with traffic/i.test(message)) {
      addWantedHeat(1, 1);
      radioEngine.siren();
    }
    setHud((p) => ({
      ...p,
      hp: Math.max(0, p.hp - damage),
      npr: Math.max(0, p.npr - fine),
      wantedStars: viceState.wantedStars,
      toast: [message, damage && `-${damage} health`, fine && `NPR ${fine} compensation paid`].filter(Boolean).join(' · ')
    }));
  }, []);

  // No health left: WASTED overlay in Vice City, treated at Bir Hospital, then back at the start
  useEffect(() => {
    if (hud.hp > 0) return;
    if (hud.gameMode === 'Vice City' && !viceState.wastedActive) {
      viceState.wastedActive = true;
      viceState.wantedStars = 0;
      viceState.heatSec = 0;
      viceState.bustedMeter = 0;
      clearViceMission();
      radioEngine.missionFailed();
      viceState.banner = { kind: 'wasted', title: 'WASTED', subtitle: 'Discharged from Bir Hospital', reward: 'Medical bill -NPR 150 · Heat Cleared', ts: performance.now() / 1000 };
      window.setTimeout(() => {
        viceState.wastedActive = false;
        setRespawnKey((n) => n + 1);
      }, 2800);
      setHud((p) => ({ ...p, hp: 100, wantedStars: 0, npr: Math.max(0, p.npr - 150), toast: 'WASTED · Treated at Bir Hospital (-NPR 150)' }));
      return;
    }
    setRespawnKey((n) => n + 1);
    setHud((p) => ({ ...p, hp: 100, npr: Math.max(0, p.npr - 150), toast: 'Treated at Bir Hospital · NPR 150. Ride safely.' }));
  }, [hud.hp, hud.gameMode]);

  const handleRefuel = useCallback(() => {
    const { bike } = ride;
    const room = TANK_LITRES - bike.fuel;
    let litres = Math.min(room, hudRef.current.npr / FUEL_PRICE);
    let cost = Math.round(litres * FUEL_PRICE);
    let toast = `${litres.toFixed(1)} L petrol · NPR ${cost}`;
    if (litres < 1 && bike.fuel < 1) {
      // Nobody should be stranded for good
      litres = 1;
      cost = 0;
      toast = 'No money? The attendant gives you 1 litre. Collect coins and come back.';
    }
    if (litres < 0.1) return showToast('Not enough NPR for petrol');
    bike.fuel = Math.min(TANK_LITRES, bike.fuel + litres);
    bike.engineOn = true;
    soundEngine.chime(520);
    setHud((p) => ({ ...p, npr: Math.max(0, p.npr - cost), fuel: Math.round(bike.fuel * 10) / 10 }));
    showToast(toast);
  }, [showToast]);

  const handleMapFailed = useCallback(() => showToast('The city map could not be loaded. Check your connection.'), [showToast]);

  const handleShakeHands = useCallback((name: string) => {
    soundEngine.chime(620);
    setHud((prev) => ({
      ...prev,
      shakingHands: true,
      toast: `Shook hands with ${name} — "Namaste! सन्चै हुनुहुन्छ?"`
    }));
    setTimeout(() => setHud((prev) => ({ ...prev, shakingHands: false })), 1600);
  }, []);

  const handleBuyUpgrade = useCallback((kind: 'engine' | 'grip', cost: number) => {
    setHud((prev) => {
      if (prev.npr < cost) return { ...prev, toast: `Not enough NPR! Need NPR ${cost}` };
      setUpgrades((u) => {
        if (kind === 'engine' && u.engineLevel < 3) return { ...u, engineLevel: u.engineLevel + 1 };
        if (kind === 'grip' && u.gripLevel < 3) return { ...u, gripLevel: u.gripLevel + 1 };
        return u;
      });
      soundEngine.chime(780);
      return {
        ...prev,
        npr: prev.npr - cost,
        toast: kind === 'engine' ? 'Engine tuned! Higher top speed.' : 'Tires & brakes upgraded!'
      };
    });
  }, []);

  const handleBikeColor = useCallback((bikeColor: string) => {
    setUpgrades((u) => ({ ...u, bikeColor }));
    showToast('Fuel tank repainted!');
  }, [showToast]);

  const handleSelectCity = useCallback((cityId: CityId) => {
    setHud((p) => ({ ...p, cityId, areaName: NEPAL_CITIES[cityId].subtitle, osmRoads: 0, osmBuildings: 0 }));
    setCoins(makeCoins());
    showToast(`Riding to ${NEPAL_CITIES[cityId].name}`);
  }, [showToast]);

  const handleSelectMode = useCallback((gameMode: GameMode) => {
    setHud((p) => ({
      ...p,
      gameMode,
      timeMode: gameMode === 'Vice City' ? 'vice' : gameMode === 'Battle Arena' ? 'morning' : p.timeMode === 'vice' ? 'golden' : p.timeMode,
      raceTimer: 0,
      checkpointIdx: 0,
      hp: 100
    }));
    setMissionBoardOpen(false);
    viceState.missionBoardOpen = false;
    if (gameMode === 'Battle Arena') {
      resetArenaMatch();
      setArenaStarted(false);
      setBuyMenuOpen(false);
    } else {
      arenaState.buyMenuOpen = false;
      setBuyMenuOpen(false);
    }
    if (gameMode === 'Vice City') {
      radioEngine.setStation('vice86');
      viceState.radioStation = 'vice86';
    } else {
      clearViceMission();
      radioEngine.stopRadio();
    }
    if (gameMode === 'Collect & Earn') setCoins(makeCoins());
    showToast(`Mode: ${gameMode}`);
  }, [showToast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!joined || isTyping(e)) return;
      const k = e.key.toLowerCase();
      if (k === 'm') setMenuOpen((v) => !v);
      if (k === 'b' && hudRef.current.gameMode !== 'Battle Arena') { setGarageOpen((v) => !v); setMenuOpen(false); setRoomOpen(false); setMissionBoardOpen(false); }
      if (k === 'q' && hudRef.current.gameMode === 'Vice City') {
        setMissionBoardOpen((v) => {
          const next = !v;
          viceState.missionBoardOpen = next;
          return next;
        });
        setMenuOpen(false); setGarageOpen(false); setRoomOpen(false);
      }
      if (k === 'y' && hudRef.current.gameMode === 'Vice City') {
        const order: ('off' | 'vice86' | 'ktmfm' | 'chill')[] = ['off', 'vice86', 'ktmfm', 'chill'];
        const nextSt = order[(order.indexOf(viceState.radioStation) + 1) % order.length];
        viceState.radioStation = nextSt;
        radioEngine.setStation(nextSt);
        showToast(`Radio: ${nextSt === 'off' ? 'OFF' : nextSt === 'vice86' ? 'Vice Synth 86' : nextSt === 'ktmfm' ? 'Kathmandu FM' : 'Himalayan Chill'}`);
      }
      if (k === 'escape') { setMenuOpen(false); setRoomOpen(false); setGarageOpen(false); setMissionBoardOpen(false); viceState.missionBoardOpen = false; arenaState.buyMenuOpen = false; setBuyMenuOpen(false); }
      if (k === 'c' && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, cameraMode: CAM_ORDER[(CAM_ORDER.indexOf(p.cameraMode) + 1) % CAM_ORDER.length] }));
      if (k === 't' && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, timeMode: TIME_ORDER[(TIME_ORDER.indexOf(p.timeMode) + 1) % TIME_ORDER.length] }));
      if (k === 'r' && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, weatherMode: WEATHER_ORDER[(WEATHER_ORDER.indexOf(p.weatherMode) + 1) % WEATHER_ORDER.length] }));
      if (k === 'l' && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, headlightOn: !p.headlightOn }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [joined]);

  useEffect(() => {
    const onCity = (e: Event) => {
      const { key, x, z } = (e as CustomEvent<{ key: 'f' | 'g'; x: number; z: number }>).detail;
      tryCityInteract(
        key,
        x,
        z,
        hud.npr,
        (cost, hpGain, label) => {
          soundEngine.chime(660);
          setHud((p) => ({
            ...p,
            npr: Math.max(0, p.npr - cost),
            hp: hpGain > 0 ? Math.min(100, p.hp + hpGain) : p.hp,
            toast: label
          }));
        },
        (fare, xp, msg) => {
          setHud((p) => {
            const nextXp = p.xp + xp;
            return {
              ...p,
              npr: p.npr + fare,
              xp: nextXp,
              level: Math.floor(nextXp / 200) + 1,
              missionsCompleted: p.missionsCompleted + 1,
              toast: msg
            };
          });
        },
        (tx, tz) => {
          window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: tx, z: tz } }));
        },
        (id) => setHud((p) => ({ ...p, targetId: id })),
        showToast
      );
    };
    window.addEventListener('empire:city-interact', onCity);
    return () => window.removeEventListener('empire:city-interact', onCity);
  }, [hud.npr, showToast]);

  useEffect(() => () => { mpRef.current?.disconnect(); }, []);

  const q = QUALITY[quality];
  const pickQuality = (v: QualityLevel) => { setQuality(v); saveQuality(v); };
  const targetLm = LANDMARKS.find((l) => l.id === hud.targetId) || LANDMARKS[1];

  return (
    <>
      <CanvasErrorBoundary>
      <Canvas
        shadows="soft"
        dpr={q.dpr}
        camera={{ fov: 56, near: 0.05, far: 1400, position: [0, 3, 14] }}
        gl={{ antialias: false, powerPreference: 'high-performance', toneMappingExposure: 1.48 }}
      >
        <RenderPipeline enabled={profile.userSettings.fpsCap >= 30} targetFps={profile.userSettings.fpsCap} batterySaver={quality === 'low'} />
        <Atmosphere
          timeMode={hud.timeMode}
          weatherMode={hud.weatherMode}
          quality={q}
          focus={focusRef}
          arenaTheme={hud.gameMode === 'Battle Arena' && arenaStarted ? BATTLE_MAP_THEMES[activeMapId] : null}
        />

        <Physics gravity={[0, -9.81, 0]}>
          {hud.gameMode !== 'Battle Arena' && (
            <OSMWorld
              cityId={hud.cityId}
              homeState={homeState}
              shakingHands={hud.shakingHands}
              quality={q}
              night={NIGHT_GLOW[hud.timeMode]}
              wet={hud.weatherMode === 'rain'}
              onLoaded={handleOsmLoaded}
              onFailed={handleMapFailed}
            />
          )}
          <PlayerBike
            active={joined && (hud.gameMode !== 'Battle Arena' || arenaStarted)}
            color={riderColor}
            focus={focusRef}
            cameraMode={hud.cameraMode}
            weatherMode={hud.weatherMode}
            headlightOn={hud.headlightOn}
            dark={NIGHT_GLOW[hud.timeMode]}
            hasHome={hud.cityId === 'kathmandu' && hud.gameMode !== 'Battle Arena'}
            inArena={hud.gameMode === 'Battle Arena' && arenaStarted}
            respawnKey={respawnKey}
            targetId={hud.targetId}
            buildings={hud.gameMode === 'Battle Arena' ? [] : buildings}
            homeState={homeState}
            engineLevel={upgrades.engineLevel}
            gripLevel={upgrades.gripLevel}
            bikeColor={upgrades.bikeColor}
            onToggleHome={handleToggleHome}
            onBuy={handleBuy}
            onShakeHands={handleShakeHands}
            onAttack={handleAttack}
            onCrash={handleCrash}
            onRefuel={handleRefuel}
            onTelemetry={handleTelemetry}
            onPins={setPins}
            onToast={showToast}
          />
          <RemotePlayers players={remotePlayers} localX={hud.playerX} localZ={hud.playerZ} />
          {hud.gameMode === 'Battle Arena' && arenaStarted && (
            <ArenaShooter
              key={activeMapId}
              mapId={activeMapId}
              team={arenaTeam}
              remotePlayers={remotePlayers}
              onKill={(nprReward, xpReward, weapon) => {
                setHud((p) => {
                  const nextXp = p.xp + xpReward;
                  return {
                    ...p,
                    npr: p.npr + nprReward,
                    xp: nextXp,
                    level: Math.floor(nextXp / 200) + 1,
                    wins: p.wins + 1,
                    toast: `Eliminated with ${weapon}! +NPR ${nprReward} · +${xpReward} XP`
                  };
                });
              }}
              onRemoteHit={(_targetId, kind) => mpRef.current?.sendAction(kind)}
              onPickup={(label) => {
                setHud((p) => ({ ...p, hp: Math.min(100, p.hp + 25), armor: arenaState.armor, toast: label }));
              }}
              onHeal={(amt, label) => {
                setHud((p) => ({ ...p, hp: Math.min(100, p.hp + amt), toast: label }));
              }}
              onMatchEnd={(placement) => {
                if (document.pointerLockElement) document.exitPointerLock();
                submitMatchResult(profile, {
                  mode: gameModeManager.matchMode,
                  mapId: gameModeManager.mapId,
                  teamSize: gameModeManager.teamSize,
                  placement,
                  totalPlayers: gameModeManager.totalPlayers,
                  kills: arenaState.kills,
                  headshots: arenaState.headshots,
                  damage: arenaState.damageDealt,
                  survivalSec: Math.round(gameModeManager.elapsedSec)
                }).then(({ profile: nextProf, summary }) => {
                  setProfile(nextProf);
                  setPostMatch(summary);
                });
              }}
              onPlayerHit={(dmg, attacker) => {
                setHud((p) => {
                  if (arenaState.respawnLeftSec > 0) return p;
                  const nextHp = p.hp - dmg;
                  if (nextHp <= 0) {
                    arenaState.deaths += 1;
                    arenaState.streak = 0;
                    if (gameModeManager.matchMode !== 'arcade') {
                      // Classic / Ranked BR: elimination finishes match & logs RP to MySQL!
                      if (document.pointerLockElement) document.exitPointerLock();
                      const place = Math.max(2, gameModeManager.aliveCount);
                      submitMatchResult(profile, {
                        mode: gameModeManager.matchMode,
                        mapId: gameModeManager.mapId,
                        teamSize: gameModeManager.teamSize,
                        placement: place,
                        totalPlayers: gameModeManager.totalPlayers,
                        kills: arenaState.kills,
                        headshots: arenaState.headshots,
                        damage: arenaState.damageDealt,
                        survivalSec: Math.round(gameModeManager.elapsedSec)
                      }).then(({ profile: nextProf, summary }) => {
                        setProfile(nextProf);
                        setPostMatch(summary);
                      });
                      return { ...p, hp: 100, toast: `Eliminated by ${attacker} (#${place})` };
                    }
                    arenaState.respawnLeftSec = 3.0;
                    if (arenaTeam === 'alpha') arenaState.bravoScore += 1;
                    if (arenaTeam === 'bravo') arenaState.alphaScore += 1;
                    return { ...p, hp: 100, toast: `Eliminated by ${attacker}! Respawning in 3s...` };
                  }
                  return { ...p, hp: nextHp };
                });
              }}
            />
          )}
        </Physics>

        <RideEffects light={1 - NIGHT_GLOW[hud.timeMode] * 1.1} wet={hud.weatherMode === 'rain'} />
        <MissionObjects
          gameMode={hud.gameMode}
          coins={coins}
          checkpoints={checkpoints}
          checkpointIdx={hud.checkpointIdx}
        />
        {hud.gameMode === 'Vice City' && (
          <ViceCityWorld
            roads={roads}
            onMissionPassed={(m) => {
              setHud((p) => {
                const nextXp = p.xp + m.rewardXp;
                return {
                  ...p,
                  npr: p.npr + m.rewardNpr,
                  xp: nextXp,
                  level: Math.floor(nextXp / 200) + 1,
                  missionsCompleted: p.missionsCompleted + 1,
                  toast: `MISSION PASSED: ${m.title} (+NPR ${m.rewardNpr})`
                };
              });
            }}
            onMissionFailed={(m, reason) => showToast(`${m.title} Failed: ${reason}`)}
            onPoliceHit={(dmg, msg) => handleCrash(dmg, msg)}
            onBusted={(bail, msg) => {
              setHud((p) => ({ ...p, wantedStars: 0, hp: 100, npr: Math.max(0, p.npr - bail), toast: msg }));
            }}
            onIncome={(amount, msg) => {
              setHud((p) => ({ ...p, npr: p.npr + amount, toast: msg }));
            }}
            onSetTarget={() => {}}
            onToast={showToast}
          />
        )}
        {hud.gameMode === 'Checkpoint Race' && (
          <RaceMode
            onRaceFinish={(placement, driftScore, sec) => {
              const prize = placement === 1 ? 450 : 200;
              setHud((p) => ({ ...p, npr: p.npr + prize, toast: `Race P${placement}! +NPR ${prize} · Drift ${driftScore} (${sec.toFixed(1)}s)` }));
              submitMatchResult(profile, { mode: 'arcade', mapId: hud.cityId, teamSize: 'solo', placement, totalPlayers: 4, kills: 0, headshots: 0, damage: driftScore, survivalSec: Math.round(sec) }).then(({ profile: nextProf }) => setProfile(nextProf));
            }}
            onToast={showToast}
          />
        )}
        {hud.gameMode === 'Helicopter' && <HelicopterMode />}

        {joined && hud.gameMode !== 'Battle Arena' && hud.gameMode !== 'Vice City' && <Waypoint x={targetLm.x} z={targetLm.z + (targetLm.id === 'home' ? 1.6 : 0)} radius={1.3} color="#ff7a3c" />}

        {/* Cinematic 35mm film optics: N8AO contact shadows, soft halation bloom, subtle lens CA, grain & desaturated ACES tone curve */}
        <EffectComposer key={quality} multisampling={0}>
          {q.ao ? <N8AO halfRes aoRadius={1.8} distanceFalloff={1.1} intensity={2.7} /> : <></>}
          {q.bloom ? <Bloom mipmapBlur luminanceThreshold={0.95} luminanceSmoothing={0.35} intensity={0.42} radius={0.72} /> : <></>}
          <ChromaticAberration
            blendFunction={BlendFunction.NORMAL}
            offset={new THREE.Vector2(0.00055, 0.00035)}
            radialModulation
            modulationOffset={0.35}
          />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <HueSaturation saturation={-0.12} />
          <BrightnessContrast brightness={-0.01} contrast={0.11} />
          <Noise opacity={0.028} premultiply />
          <Vignette offset={0.28} darkness={0.52} />
          {q.smaa ? <SMAA /> : <></>}
        </EffectComposer>
      </Canvas>
      </CanvasErrorBoundary>

      {adminOpen ? (
        <AdminPortal
          profile={profile}
          onExit={() => {
            setAdminOpen(false);
            if (window.location.pathname.startsWith('/admin')) window.history.replaceState({}, '', '/');
          }}
        />
      ) : !bootDone ? (
        <BootScreen onReady={() => setBootDone(true)} />
      ) : !joined ? (
        <LoginOverlay
          initialError={lobbyError}
          initialCity={hud.cityId}
          onAuthenticated={(p) => setProfile(p)}
          onJoin={handleJoin}
        />
      ) : hud.gameMode === 'Battle Arena' && !arenaStarted ? (
        <ArenaLobby
          profile={profile}
          playerName={profile.username || roomInfo?.players.find((p) => p.id === myId)?.name || 'Operator'}
          roomCode={roomInfo?.code || 'SOLO'}
          mpOnline={mpOnline}
          team={arenaTeam}
          remotePlayers={remotePlayers}
          onPickTeam={(t) => {
            setArenaTeam(t);
            setRiderColor(t === 'alpha' ? '#5e2c2a' : t === 'bravo' ? '#2c3e54' : '#46523c');
          }}
          onOpenLoadout={() => setGarageOpen(true)}
          onOpenSeasons={() => setMissionBoardOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRoom={() => setRoomOpen(true)}
          onOpenStore={() => setStoreOpen(true)}
          onOpenAdmin={() => setAdminOpen(true)}
          onLaunchCityMode={(m) => handleSelectMode(m)}
          onStart={({ matchMode, teamSize, mapId }) => {
            const safeMapId = (mapId in BATTLE_MAP_THEMES ? mapId : 'kathmandu') as BattleMapId;
            const [sx, sz] = BATTLE_MAP_THEMES[safeMapId].spawnPoints[0];
            arenaState.activeMapId = safeMapId;
            setActiveMapId(safeMapId);
            gameModeManager.configure(matchMode, teamSize, safeMapId);
            arenaState.fpv = true;
            arenaState.aimPitch = 0;
            setPostMatch(null);
            setArenaStarted(true);
            window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: sx, z: sz, yaw: 0 } }));
          }}
          onExit={() => handleSelectMode('Free Ride')}
        />
      ) : (
        <>
          <HUD
            state={hud}
            roads={roads}
            pins={pins}
            mpOnline={mpOnline}
            onlineCount={roomInfo?.count ?? remotePlayers.size + (mpOnline ? 1 : 0)}
            roomCode={roomInfo?.code || ''}
            chatLog={chatLog}
            quality={quality}
            menuOpen={menuOpen}
            userSettings={profile.userSettings}
            postMatch={postMatch}
            onClosePostMatch={() => setPostMatch(null)}
            onMenu={(open) => { setMenuOpen(open); if (open) { setRoomOpen(false); setGarageOpen(false); } }}
            onQuality={pickQuality}
            onSendChat={handleSendChat}
            onOpenRoom={() => { setRoomOpen((v) => !v); setMenuOpen(false); setGarageOpen(false); }}
            onOpenGarage={() => { setGarageOpen((v) => !v); setMenuOpen(false); setRoomOpen(false); }}
            onSelectCity={handleSelectCity}
            onSelectMode={handleSelectMode}
            onOpenMissions={() => { setMissionBoardOpen((v) => { const n = !v; viceState.missionBoardOpen = n; return n; }); setMenuOpen(false); setGarageOpen(false); setRoomOpen(false); }}
            onOpenBuyMenu={() => { arenaState.buyMenuOpen = true; setBuyMenuOpen(true); }}
            onArenaRematch={() => {
              resetArenaMatch();
              setArenaStarted(false);
              setBuyMenuOpen(false);
              setPostMatch(null);
              setHud((p) => ({ ...p, hp: 100, armor: 100 }));
            }}
            onStartVoice={handleStartVoice}
            onStopVoice={handleStopVoice}
            onTimeChange={(timeMode) => setHud((p) => ({ ...p, timeMode }))}
            onWeatherChange={(weatherMode) => setHud((p) => ({ ...p, weatherMode }))}
            onCameraChange={(cameraMode) => setHud((p) => ({ ...p, cameraMode }))}
            onToggleLight={() => setHud((p) => ({ ...p, headlightOn: !p.headlightOn }))}
            onToggleSound={() =>
              setHud((p) => {
                const next = !p.soundOn;
                soundEngine.enabled = next;
                radioEngine.enabled = next;
                if (!next) radioEngine.stopRadio();
                else if (p.gameMode === 'Vice City' && viceState.radioStation !== 'off') radioEngine.setStation(viceState.radioStation);
                hudPosRef.current.soundOn = next;
                return { ...p, soundOn: next };
              })
            }
            onSelectTarget={(targetId) => setHud((p) => ({ ...p, targetId }))}
          />
          {buyMenuOpen && hud.gameMode === 'Battle Arena' && (
            <ArenaBuyMenu
              npr={hud.npr}
              onSpend={(cost, label) => {
                if (hudRef.current.npr < cost) { showToast(`Need NPR ${cost}`); return false; }
                soundEngine.chime(720);
                setHud((p) => ({ ...p, npr: p.npr - cost, armor: arenaState.armor, toast: label }));
                return true;
              }}
              onClose={() => { arenaState.buyMenuOpen = false; setBuyMenuOpen(false); }}
            />
          )}
        </>
      )}

      {/* Global Drawers / Modals accessible from BOTH Lobby Dashboard AND In-Game HUD */}
      {bootDone && joined && missionBoardOpen && (
        <MissionBoard
          profile={profile}
          initialTab={hud.gameMode === 'Vice City' ? 'story' : 'seasons'}
          onClaimReward={(task) => {
            claimSeasonReward(profile, task.id, task.bpReward, task.xpReward).then((next) => {
              setProfile(next);
              soundEngine.chime(880);
              showToast(`Claimed +${task.bpReward} BP & +${task.xpReward} XP!`);
            });
          }}
          onStartMission={(m) => {
            viceState.activeMissionId = m.id;
            viceState.stageIdx = 0;
            viceState.timeLeftSec = m.timeLimitSec;
            viceState.banner = { kind: 'start', title: `${m.code}: ${m.title}`, subtitle: m.stages[0].label, ts: performance.now() / 1000 };
            showToast(`Mission Started: ${m.title}`);
          }}
          onCancelMission={() => {
            clearViceMission();
            showToast('Mission cancelled');
          }}
          onClose={() => { viceState.missionBoardOpen = false; setMissionBoardOpen(false); }}
        />
      )}
      {bootDone && joined && garageOpen && (
        <GaragePanel
          npr={hud.npr}
          upgrades={upgrades}
          profile={profile}
          onUpgrade={handleBuyUpgrade}
          onColor={handleBikeColor}
          onEquipLoadout={(nextLoadout, previewColor) => {
            if (previewColor) setRiderColor(previewColor);
            syncLoadout(profile, nextLoadout).then((p) => {
              setProfile(p);
              showToast('Loadout equipped & synced!');
            });
          }}
          onPurchaseItem={(item) => {
            purchaseCosmetic(profile, item.id, item.category, item.costBp).then((next) => {
              if (!next) { showToast(`Need ${item.costBp} BP!`); return; }
              setProfile(next);
              soundEngine.chime(820);
              showToast(`Unlocked ${item.name}!`);
            });
          }}
          onClose={() => setGarageOpen(false)}
        />
      )}
      {bootDone && joined && storeOpen && (
        <StoreModal
          profile={profile}
          onProfileUpdate={(p) => setProfile(p)}
          onToast={showToast}
          onClose={() => setStoreOpen(false)}
        />
      )}
      {bootDone && joined && settingsOpen && (
        <SettingsModal
          settings={profile.userSettings}
          onSave={(next) => {
            pickQuality(next.quality);
            syncSettings(profile, next).then((p) => {
              setProfile(p);
              showToast('Settings saved & synced!');
            });
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {bootDone && joined && roomOpen && roomInfo && (
        <RoomPanel
          room={roomInfo}
          myId={myId}
          localX={hud.playerX}
          localZ={hud.playerZ}
          onClose={() => setRoomOpen(false)}
          onKick={(id) => mpRef.current?.kickPlayer(id)}
          onPromote={(id) => mpRef.current?.promoteHost(id)}
          onToggleMute={(id) => mpRef.current?.toggleMute(id)}
          onLeave={handleLeaveRoom}
        />
      )}
    </>
  );
}
