import { Component, ErrorInfo, ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import { radioEngine } from './audio/radioEngine';
import { voiceChatEngine } from './audio/voiceChatEngine';
import { soundEngine } from './audio/soundEngine';
import { BATTLE_MAP_THEMES, arenaSpawn, ARENA_LIMIT, BattleMapId } from './data/battleMaps';
import { CityId, NEPAL_CITIES } from './data/cities';
import { clearMapPin, FUEL_PRICE, LANDMARKS } from './data/kathmandu';
import { arenaNet, dropMatch, hearArena, sayArena, takeMatch } from './net/arenaNet';
import { ChatMessage, JoinOptions, MatchState, Plan, MultiplayerClient, playProximityChime, RemotePlayer, RoomInfo, VOICE_RANGE } from './net/multiplayer';
import { Atmosphere } from './scene/Atmosphere';
import { MissionObjects, Waypoint } from './scene/MissionObjects';
import { ArenaShooter } from './scene/ArenaShooter';
import { TaumadhiSquareScene } from './scene/TaumadhiSquareScene';
import { AAASystems } from './scene/AAASystems';
import { ArenaLobby } from './components/ArenaLobby';
import { ArenaBuyMenu } from './components/ArenaBuyMenu';
import { BootScreen } from './components/BootScreen';
import { MissionBoard } from './components/MissionBoard';
import { FalchaDialog } from './components/FalchaDialog';
import { FalchaSite } from './scene/FalchaGatherings';
import { SettingsModal } from './components/SettingsModal';
import { StoreModal } from './components/StoreModal';
import { maxDpr, RenderActivity, RenderPipeline, renderStats } from './scene/RenderPipeline';
import { CityPostEffects } from './scene/CityPostEffects';
import { getSharedPbrLibrary } from './materials/pbrTextures';
import { RaceMode } from './scene/modes/RaceMode';
import { closed, releaseIdFor, useLiveOps } from './net/liveOps';
import { useHeartbeat } from './net/telemetry';
import { touch } from './touch/input';
import { LiveOpsLayer } from './components/LiveOpsLayer';
import { ConnectionNotice } from './components/ConnectionNotice';
import { claimSeasonReward, createGuestProfile, purchaseCosmetic, restoreSession, submitMatchResult, syncLoadout, syncSettings } from './net/apiClient';
import { COSMETIC_CATALOG } from './utils/ranks';
import { gameModeManager } from './utils/gameModeManager';
import { ViceCityWorld } from './scene/ViceCityWorld';
import { HelicopterMode } from './scene/HelicopterMode';
import { arenaState, resetArenaMatch, TeamId } from './utils/arenaState';
import { applySettings, normalizeSettings, pictureStyle, prefs } from './utils/controls';
import { AREA_MODES, AreaMode, areaModeState } from './utils/areaMode';
import { addWantedHeat, clearViceMission, viceState } from './utils/viceState';
import { OSMWorld } from './scene/OSMWorld';
import { ValleyWorld } from './scene/ValleyWorld';
import { ShopTalk } from './components/ShopTalk';
import { TalkPanel } from './components/TalkPanel';
import { RoyaleScene } from './royale/RoyaleScene';
import { RoyaleHud } from './royale/RoyaleHud';
import { RoyaleLobby } from './royale/RoyaleLobby';
import { game as royale, play as playRoyale, toLobby as leaveRoyale, watch as watchRoyale } from './royale/session';
import { playerAct } from './utils/playerAct';
import { teleportTo, travel } from './utils/travel';
import { TravelVeil } from './components/TravelVeil';
import { LampPool } from './scene/LampPool';
import { VALLEY_CITIES } from './world/valleyStore';
import { tryCityInteract } from './scene/CityServices';
import { isTyping, PlayerBike } from './scene/PlayerBike';
import { RemotePlayers } from './scene/RemotePlayers';
import { RideEffects } from './scene/RideEffects';
import { HUD } from './components/HUD';
import { GaragePanel, GarageUpgrades } from './components/GaragePanel';
import { LoginOverlay } from './components/LoginOverlay';
import { RoomPanel } from './components/RoomPanel';
import { RoomBrowser } from './components/RoomBrowser';
import { contextOptions, initialQuality, QUALITY, QualityLevel, saveAa, saveQuality } from './utils/quality';
import { TANK_LITRES } from './utils/bikeSim';
import { ride, agents } from './utils/rideState';
import { cityVehicleSpawns, drive, parkedBikeState, setParkedCars } from './utils/driveState';
import { clearJoinedSession, loadProgress, loadSession, saveProgress, saveSession } from './utils/storage';
import { BuildingFootprint, CameraMode, Collectible, GameMode, HomeState, HudState, LandmarkPin, MatchMode, PlayerProfile, PostMatchSummary, RoadSeg, TeamSize, TimeMode, WeatherMode } from './types';

const TIME_ORDER: TimeMode[] = ['morning', 'golden', 'dusk', 'night', 'vice'];
const WEATHER_ORDER: WeatherMode[] = ['clear', 'rain', 'mist'];
const CAM_ORDER: CameraMode[] = ['chase', 'close', 'fpv'];

const NIGHT_GLOW: Record<TimeMode, number> = { morning: 0, golden: 0, dusk: 0.45, night: 0.7, vice: 0.52 };

const currentFps = () => arenaState.fps;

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

function citySpawnFor(cityId: CityId) {
  if (cityId === 'patan') return { x: 1817, z: 3417, yaw: 0.96 };
  if (cityId === 'bhaktapur') return { x: 12070, z: 3688, yaw: -0.25 };
  return { x: 0, z: 8, yaw: 0 };
}

const MODES: GameMode[] = ['Free Ride', 'Checkpoint Race', 'Collect & Earn', 'Battle Arena', 'Classic Battle', 'Vice City', 'Helicopter'];
/** Something the host started while this player is busy with something else */
interface Offer { text: string; yes: string; go: () => void }

const royalePhase = () => `${royale.phase}:${royale.me}:${royale.plane.x0}`;

export default function App() {
  const initialSave = useRef(loadProgress()).current;
  const initialSession = useRef(loadSession()).current;
  const urlRoom = useRef(new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '').current;
  const resumeSession = useRef(Boolean(initialSession?.joined && (!urlRoom || urlRoom === initialSession.roomCode))).current;
  const hydratedRef = useRef(false);
  if (!hydratedRef.current) {
    hydratedRef.current = true;
    const startCity: CityId = resumeSession && initialSession && initialSession.cityId in NEPAL_CITIES
      ? initialSession.cityId
      : initialSave.lastCity;
    const fleet = cityVehicleSpawns(startCity);
    const spawn = citySpawnFor(startCity);
    if (resumeSession && initialSession) {
      ride.x = Number.isFinite(initialSession.playerX) ? initialSession.playerX : spawn.x;
      ride.z = Number.isFinite(initialSession.playerZ) ? initialSession.playerZ : spawn.z;
      ride.yaw = Number.isFinite(initialSession.playerYaw) ? initialSession.playerYaw : spawn.yaw;
      ride.spawn = spawn;
      ride.mounted = Boolean(initialSession.mounted);
      drive.car = initialSession.activeCar || null;
      playerAct.driving = Boolean(initialSession.activeCar);
      const pb = initialSession.parkedBike || fleet.bike;
      parkedBikeState.x = pb.x;
      parkedBikeState.z = pb.z;
      parkedBikeState.yaw = pb.yaw;
      setParkedCars(
        Array.isArray(initialSession.parkedCars) && initialSession.parkedCars.length > 0
          ? initialSession.parkedCars
          : fleet.cars,
        agents
      );
      areaModeState.mode = initialSession.areaMode || 'busy';
      if (initialSession.gameMode === 'Battle Arena' && initialSession.arenaStarted) {
        const safeMap = (initialSession.activeMapId in BATTLE_MAP_THEMES ? initialSession.activeMapId : 'bhaktapur') as BattleMapId;
        gameModeManager.configure(initialSession.matchMode || 'tdm', initialSession.teamSize || 'squad', safeMap);
        arenaState.team = initialSession.arenaTeam || 'alpha';
        arenaState.activeMapId = safeMap;
        arenaState.fpv = false;
        arenaState.spawnProtectUntil = performance.now() / 1000 + 3.5;
        // A match saved with a city position would resume far off the battlefield
        const at = arenaSpawn(safeMap, arenaState.team);
        if (Math.hypot(ride.x, ride.z) > ARENA_LIMIT) Object.assign(ride, at);
        ride.spawn = at;
        ride.mounted = false;
        drive.car = null;
        playerAct.driving = false;
      }
      if (initialSession.gameMode === 'Vice City') {
        viceState.radioStation = 'vice86';
      }
    } else {
      ride.x = spawn.x;
      ride.z = spawn.z;
      ride.yaw = spawn.yaw;
      ride.spawn = spawn;
      ride.mounted = false;
      drive.car = null;
      playerAct.driving = false;
      parkedBikeState.x = fleet.bike.x;
      parkedBikeState.z = fleet.bike.z;
      parkedBikeState.yaw = fleet.bike.yaw;
      setParkedCars(fleet.cars, agents);
    }
  }
  const resumedCity: CityId = resumeSession && initialSession && initialSession.cityId in NEPAL_CITIES
    ? initialSession.cityId
    : initialSave.lastCity;
  const resumedMode: GameMode = resumeSession && initialSession ? initialSession.gameMode : 'Free Ride';
  const resumedMapId: BattleMapId = resumeSession && initialSession && initialSession.activeMapId in BATTLE_MAP_THEMES
    ? initialSession.activeMapId
    : 'bhaktapur';
  const [roads, setRoads] = useState<RoadSeg[]>([]);
  const roadsRef = useRef(roads);
  roadsRef.current = roads;
  const [buildings, setBuildings] = useState<BuildingFootprint[]>([]);
  const [pins, setPins] = useState<LandmarkPin[]>([]);
  const [coins, setCoins] = useState<Collectible[]>(makeCoins);
  const [checkpoints] = useState<Collectible[]>(makeCheckpoints);
  const [quality, setQuality] = useState<QualityLevel>(initialQuality);
  const [dpr, setDpr] = useState(() => maxDpr(QUALITY[quality]));
  const glOptions = useRef({
    ...contextOptions(),
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.08,
    outputColorSpace: THREE.SRGBColorSpace
  }).current;
  const [menuOpen, setMenuOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [missionBoardOpen, setMissionBoardOpen] = useState(false);
  const [buyMenuOpen, setBuyMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  const ops = useLiveOps();
  const [announcement, setAnnouncement] = useState('');
  const [cityReady, setCityReady] = useState(false);
  const handleCityReady = useCallback(() => setCityReady(true), []);
  const [bootDone, setBootDone] = useState(() => Boolean(initialSession?.bootDone));
  const [profile, setProfile] = useState<PlayerProfile>(() => createGuestProfile(resumeSession && initialSession?.playerName ? initialSession.playerName : 'Operator'));
  const [postMatch, setPostMatch] = useState<PostMatchSummary | null>(null);
  const [upgrades, setUpgrades] = useState<GarageUpgrades>({
    engineLevel: initialSave.engineLevel,
    gripLevel: initialSave.gripLevel,
    bikeColor: initialSave.bikeColor
  });
  const [respawnKey, setRespawnKey] = useState(0);
  const [fallen, setFallen] = useState<'' | 'down' | 'dark' | 'cell'>('');
  const [riderColor, setRiderColor] = useState(() => (resumeSession && initialSession?.riderColor ? initialSession.riderColor : '#7f1d1d'));
  const [arenaTeam, setArenaTeam] = useState<TeamId>(() => (resumeSession && initialSession?.arenaTeam ? initialSession.arenaTeam : 'alpha'));
  const [arenaStarted, setArenaStarted] = useState(() => Boolean(resumeSession && initialSession?.arenaStarted));
  const [activeMapId, setActiveMapId] = useState<BattleMapId>(resumedMapId);
  const [areaMode, setAreaMode] = useState<AreaMode>(() => (resumeSession && initialSession?.areaMode ? initialSession.areaMode : 'busy'));
  const [nearFalcha, setNearFalcha] = useState<FalchaSite | null>(null);
  const [falchaOpen, setFalchaOpen] = useState(false);
  const focusRef = useRef({ x: ride.x, z: ride.z });
  const [joined, setJoined] = useState(resumeSession);
  const [mpOnline, setMpOnline] = useState(false);
  const [roomInfo, setRoomInfo] = useState<RoomInfo | null>(() => (
    resumeSession && initialSession
      ? {
          code: initialSession.roomCode || 'SOLO',
          name: initialSession.roomName || 'Nepal Solo',
          mode: initialSession.gameMode,
          maxPlayers: 12,
          hostId: 'local',
          count: 1,
          players: [{ id: 'local', name: initialSession.playerName || 'Operator', color: initialSession.riderColor || '#7f1d1d', x: ride.x, y: 0.72, z: ride.z, yaw: ride.yaw, speed: 0, mounted: ride.mounted }]
        }
      : null
  ));
  const [myId, setMyId] = useState<string | null>(resumeSession ? 'local' : null);
  const [roomOpen, setRoomOpen] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  /** Counts arrivals in a room, reconnects included, after which the server has to be told again where the player is */
  const [seated, setSeated] = useState(0);
  const [matchKey, setMatchKey] = useState('');
  const onSquadRef = useRef<(msg: Record<string, any>) => void>(() => {});
  const onSeatedRef = useRef<(room: RoomInfo) => void>(() => {});
  const ownRoomRef = useRef<(why: string) => void>(() => {});
  const joinedRef = useRef(joined);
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
    rpm: 0,
    gear: 0,
    mounted: ride.mounted,
    floorY: 0,
    playerX: ride.x,
    playerZ: ride.z,
    playerYaw: ride.yaw,
    areaName: NEPAL_CITIES[resumedCity].subtitle,
    cityId: resumedCity,
    gameMode: resumedMode,
    osmRoads: 0,
    osmBuildings: 0,
    timeMode: resumeSession && initialSession?.timeMode ? initialSession.timeMode : 'golden',
    weatherMode: resumeSession && initialSession?.weatherMode ? initialSession.weatherMode : 'clear',
    cameraMode: resumeSession && initialSession?.cameraMode ? initialSession.cameraMode : 'chase',
    headlightOn: false,
    fuel: initialSave.fuel,
    engineOn: true,
    indicator: 0,
    soundOn: true,
    nearTempleFast: false,
    toast: '',
    targetId: resumeSession && initialSession?.targetId
      ? initialSession.targetId
      : (resumedCity === 'bhaktapur' ? 'nyatapola' : resumedCity === 'patan' ? 'patan' : 'home'),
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

  // Paint the shared texture sheets behind the boot screen, so deploying never stalls on them
  useEffect(() => { getSharedPbrLibrary(); }, []);

  // Apply equipped weapon skin & sensitivity settings dynamically
  useEffect(() => {
    const skin = COSMETIC_CATALOG.find((c) => c.id === profile.equippedLoadout.weaponSkins.rifle);
    if (skin) {
      arenaState.skinColor = skin.color;
      arenaState.skinAccent = skin.accent;
    }
    const outfit = COSMETIC_CATALOG.find((c) => c.id === profile.equippedLoadout.outfitId);
    if (outfit) setRiderColor(outfit.color);
  }, [profile]);
  const settings = useMemo(() => normalizeSettings(profile.userSettings), [profile.userSettings]);
  useLayoutEffect(() => { applySettings(settings); }, [settings]);

  // Keep HUD armor / wantedStars / buyMenu synced cleanly (low overhead)
  const lastBuyOpen = useRef(false);
  useEffect(() => {
    if (!joined) return;
    const id = setInterval(() => {
      setHud((p) => {
        if (p.armor === arenaState.armor && p.wantedStars === viceState.wantedStars) return p;
        return { ...p, armor: arenaState.armor, wantedStars: viceState.wantedStars };
      });
      if (arenaState.buyMenuOpen !== lastBuyOpen.current) {
        lastBuyOpen.current = arenaState.buyMenuOpen;
        setBuyMenuOpen(arenaState.buyMenuOpen);
      }
    }, 220);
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

  const lastUi = useRef({ at: 0, prompt: '', mounted: false, mode: '' as string });
  lastUi.current.mode = hud.gameMode;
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
      // In a shared match the arena reports positions itself, more often and with the aim
      if (!arenaNet.on) mpRef.current?.sendMove(t.playerX, t.floorY + 0.72, t.playerZ, t.playerYaw, t.speedKmh / 3.6, t.mounted);

      // Throttle React HUD re-renders on BOTH desktop and mobile so the 3D loop stays silky smooth!
      const ui = lastUi.current, now = performance.now();
      const idleGap = t.speedKmh === 0 ? 280 : 120;
      const minGap = touch.on ? 240 : idleGap;
      if (ui.mode !== 'Checkpoint Race' && now - ui.at < minGap && ui.prompt === t.prompt && ui.mounted === t.mounted) return;
      Object.assign(ui, { at: now, prompt: t.prompt, mounted: t.mounted });

      // Collect nearby coins without allocating a new array when nothing is in range
      if (ui.mode === 'Collect & Earn' || ui.mode === 'Free Ride') {
        setCoins((prev) => {
          let hitAny = false;
          for (let i = 0; i < prev.length; i++) {
            const c = prev[i];
            if (!c.taken && Math.hypot(t.playerX - c.x, t.playerZ - c.z) < 2.2) { hitAny = true; break; }
          }
          if (!hitAny) return prev;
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
          return next;
        });
      }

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
      dropMatch();
      setOffer(null);
      setChatLog([]);
      const settle = (mode?: string, city?: string) => {
        if (city && city in NEPAL_CITIES) {
          const nextCity = city as CityId;
          setHud((p) => ({ ...p, cityId: nextCity, areaName: NEPAL_CITIES[nextCity].subtitle }));
        }
        if (mode && MODES.includes(mode as GameMode)) {
          const picked = mode as GameMode;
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
      };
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
          if (!msg.room && dist > VOICE_RANGE && msg.id !== client.myId) return;
          const clarity = msg.room || dist <= 10 ? 1 : Math.max(0.25, 1 - (dist - 10) / (VOICE_RANGE - 10));
          if (msg.room && msg.id !== client.myId) soundEngine.chime(700);
          else if (msg.id !== client.myId) {
            playProximityChime(msg.x, msg.z, me.x, me.z, me.yaw, me.soundOn);
            voiceChatEngine.enabled = me.soundOn;
            voiceChatEngine.speak(msg.text, msg.name, dist, VOICE_RANGE);
          }
          setChatLog((prev) => [
            ...prev.slice(-19),
            { id: `${msg.ts}-${msg.id}`, senderId: msg.id, name: msg.name, text: msg.text, dist: msg.room ? 0 : dist, clarity, ts: msg.ts, room: !!msg.room }
          ]);
        },
        (connected) => {
          setMpOnline(connected);
          // A match that loses its connection goes on here with bots, and returns to the others when the line is back
          if (!connected && arenaNet.on) { arenaNet.on = arenaNet.runner = false; if (!arenaNet.over) showToast('Connection lost. Bots play on until it is back.'); }
        },
        (errorMsg) => {
          setLobbyError(errorMsg);
          if (!/Solo Mode/i.test(errorMsg)) { showToast(errorMsg); return; }
          if (!joinedRef.current || !opts.follow) settle(opts.mode, opts.city);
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
        },
        (reason) => {
          ownRoomRef.current(reason);
        }
      );
      client.onSquad = (msg) => onSquadRef.current(msg);
      client.onRefused = (why) => {
        if (joinedRef.current) ownRoomRef.current(why);
        else { client.disconnect(); setLobbyError(why); }
      };
      client.onSeated = (room, first) => {
        // Whoever follows a friend's link wants to be where the friend is
        if (first) settle(...(opts.follow && room.players.length > 1 && MODES.includes(room.mode as GameMode) ? [room.mode, room.city] as const : [opts.mode, opts.city] as const));
        setSeated((n) => n + 1);
        onSeatedRef.current(room);
      };

      client.onVoice = (msg) => {
        const me = hudPosRef.current;
        if (!me.soundOn) return;
        const dist = Math.hypot(msg.x - me.x, msg.z - me.z);
        if (dist > VOICE_RANGE) return;
        const vol = dist <= 10 ? 1 : Math.max(0.08, 1 - (dist - 10) / (VOICE_RANGE - 10));
        try {
          const audio = new Audio(msg.audio);
          audio.volume = Math.min(1, vol * prefs.masterVol * prefs.voiceVol * 1.25);
          audio.play().catch(() => {});
        } catch {}
      };

      client.onAnnouncement = (text) => {
        setAnnouncement(text);
        window.setTimeout(() => setAnnouncement((cur) => (cur === text ? '' : cur)), 15000);
      };

      client.onAction = (msg) => {
        const me = hudPosRef.current;
        if (hudRef.current.gameMode !== 'Battle Arena' && Math.hypot(msg.x - me.x, msg.z - me.z) < 3.5) {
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

  // A reloaded page carries on where it was, and that includes the room: without this it would play alone unnoticed
  useEffect(() => {
    if (!resumeSession || !initialSession) return;
    const code = initialSession.roomCode && initialSession.roomCode !== 'SOLO' ? initialSession.roomCode : undefined;
    handleJoin({ action: code ? 'join' : 'create', code, name: initialSession.playerName || 'Operator', color: initialSession.riderColor || '#7f1d1d' });
  }, [handleJoin, initialSession, resumeSession]);

  const handleLeaveRoom = useCallback(() => {
    clearJoinedSession();
    dropMatch();
    setOffer(null);
    setBrowserOpen(false);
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
    // In a match the squad hears each other wherever they are
    mpRef.current?.sendChat(text, hudRef.current.gameMode === 'Battle Arena');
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

  /** The body drops where it was hit, the picture goes dark, and the player wakes up at the start */
  const fallDown = (then: () => void) => {
    playerAct.fallen = playerAct.frozen = true;
    playerAct.walkTo = null;
    if (document.pointerLockElement) document.exitPointerLock();
    setFallen('down');
    window.setTimeout(() => setFallen('dark'), 3200);
    window.setTimeout(() => { playerAct.fallen = playerAct.frozen = false; setRespawnKey((n) => n + 1); then(); }, 4300);
    window.setTimeout(() => setFallen(''), 5200);
  };
  /** Hands up, officers on both sides, then the ride to the station */
  const arrested = () => {
    Object.assign(playerAct, { arrested: true, frozen: true, walkTo: null });
    window.setTimeout(() => setFallen('cell'), 5000);
    window.setTimeout(() => {
      Object.assign(playerAct, { arrested: false, frozen: false, shot: null });
      viceState.bustedActive = false;
      window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: 0, z: 8, yaw: 0 } }));
    }, 6600);
    window.setTimeout(() => setFallen(''), 7400);
  };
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
      fallDown(() => { viceState.wastedActive = false; });
      setHud((p) => ({ ...p, hp: 100, wantedStars: 0, npr: Math.max(0, p.npr - 150), toast: 'WASTED · Treated at Bir Hospital (-NPR 150)' }));
      return;
    }
    fallDown(() => setHud((p) => ({ ...p, toast: 'Treated at Bir Hospital · NPR 150. Ride safely.' })));
    setHud((p) => ({ ...p, hp: 100, npr: Math.max(0, p.npr - 150) }));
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
    const cityTarget = cityId === 'bhaktapur' ? 'nyatapola' : cityId === 'patan' ? 'patan' : 'home';
    const cityArea = cityId === 'bhaktapur' ? 'Taumadhi Square' : NEPAL_CITIES[cityId].subtitle;
    setHud((p) => ({ ...p, cityId, targetId: cityTarget, areaName: cityArea, osmRoads: 0, osmBuildings: 0 }));
    clearMapPin();
    travel.marked = '';
    setCoins(makeCoins());
    showToast(`Riding to ${NEPAL_CITIES[cityId].name}`);
  }, [showToast]);

  const handleSelectAreaMode = useCallback((mode: AreaMode) => {
    areaModeState.mode = mode;
    setAreaMode(mode);
    soundEngine.chime(mode === 'jatra' ? 780 : 540);
    showToast(`Area Mode: ${AREA_MODES[mode].label} — ${AREA_MODES[mode].desc}`);
  }, [showToast]);

  const handleSelectMode = useCallback((gameMode: GameMode) => {
    setHud((p) => ({
      ...p,
      gameMode,
      // The Classic battlefield is Bhaktapur
      cityId: gameMode === 'Classic Battle' ? 'bhaktapur' : p.cityId,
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
      if (!joined || isTyping(e) || playerAct.frozen) return;
      const k = (e.key ?? '').toLowerCase();
      if (!k) return;
      // Classic F5 Quick Save / F8 Quick Load
      if (e.key === 'F5') {
        e.preventDefault();
        const snap = {
          cityId: hudRef.current.cityId,
          gameMode: hudRef.current.gameMode,
          timeMode: hudRef.current.timeMode,
          weatherMode: hudRef.current.weatherMode,
          hp: hudRef.current.hp,
          npr: hudRef.current.npr,
          xp: hudRef.current.xp,
          level: hudRef.current.level,
          x: ride.x,
          z: ride.z,
          yaw: ride.yaw
        };
        try {
          localStorage.setItem('empire_quicksave_v1', JSON.stringify(snap));
          soundEngine.chime(880);
          showToast('Quick Saved [F5]');
        } catch {
          showToast('Quick Save failed');
        }
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        try {
          const raw = localStorage.getItem('empire_quicksave_v1');
          if (!raw) { showToast('No Quick Save found (press F5 first)'); return; }
          const snap = JSON.parse(raw);
          setHud((p) => ({
            ...p,
            cityId: snap.cityId || p.cityId,
            gameMode: snap.gameMode || p.gameMode,
            timeMode: snap.timeMode || p.timeMode,
            weatherMode: snap.weatherMode || p.weatherMode,
            hp: typeof snap.hp === 'number' ? snap.hp : p.hp,
            npr: typeof snap.npr === 'number' ? snap.npr : p.npr,
            xp: typeof snap.xp === 'number' ? snap.xp : p.xp,
            level: typeof snap.level === 'number' ? snap.level : p.level
          }));
          if (typeof snap.x === 'number' && typeof snap.z === 'number') {
            window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: snap.x, z: snap.z, yaw: snap.yaw ?? 0 } }));
          }
          soundEngine.chime(660);
          showToast('Quick Loaded [F8]');
        } catch {
          showToast('Quick Load failed');
        }
        return;
      }
      // Classic Pause/Menu keys: M Map/Trip, I Inventory/Garage, O Options/Settings, L Mission Logs
      if (k === 'm') { if (document.pointerLockElement) document.exitPointerLock(); setMenuOpen((v) => !v); setGarageOpen(false); setSettingsOpen(false); setMissionBoardOpen(false); setRoomOpen(false); }
      if (k === 'i' && !e.repeat) { if (document.pointerLockElement) document.exitPointerLock(); setGarageOpen((v) => !v); setMenuOpen(false); setRoomOpen(false); setMissionBoardOpen(false); setSettingsOpen(false); }
      if (k === 'o' && !e.repeat) { if (document.pointerLockElement) document.exitPointerLock(); setSettingsOpen((v) => !v); setMenuOpen(false); setGarageOpen(false); setMissionBoardOpen(false); setRoomOpen(false); }
      if (k === 'l' && !e.repeat) {
        if (document.pointerLockElement) document.exitPointerLock();
        setMissionBoardOpen((v) => {
          const next = !v;
          viceState.missionBoardOpen = next;
          return next;
        });
        setMenuOpen(false); setGarageOpen(false); setRoomOpen(false); setSettingsOpen(false);
      }
      if (k === 'y' && hudRef.current.gameMode === 'Vice City') {
        const order: ('off' | 'vice86' | 'ktmfm' | 'chill')[] = ['off', 'vice86', 'ktmfm', 'chill'];
        const nextSt = order[(order.indexOf(viceState.radioStation) + 1) % order.length];
        viceState.radioStation = nextSt;
        radioEngine.setStation(nextSt);
        showToast(`Radio: ${nextSt === 'off' ? 'OFF' : nextSt === 'vice86' ? 'Vice Synth 86' : nextSt === 'ktmfm' ? 'Kathmandu FM' : 'Himalayan Chill'}`);
      }
      if (k === 'escape' || k === 'backspace') {
        if (document.pointerLockElement) {
          try { document.exitPointerLock(); } catch {}
        }
        setMenuOpen(false); setRoomOpen(false); setGarageOpen(false); setSettingsOpen(false);
        setStoreOpen(false); setMissionBoardOpen(false); viceState.missionBoardOpen = false;
        setFalchaOpen(false);
        arenaState.buyMenuOpen = false; setBuyMenuOpen(false);
      }
      if (k === 'e' && !e.repeat && nearFalcha && hudRef.current.gameMode !== 'Battle Arena' && !falchaOpen) {
        if (document.pointerLockElement) document.exitPointerLock();
        setFalchaOpen(true);
      }
      if (k === 't' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && hudRef.current.gameMode === 'Free Ride' && !document.querySelector('[role="dialog"]')) {
        const to = LANDMARKS.find((l) => l.id === travel.marked);
        if (to) { setMenuOpen(false); teleportTo(to.x, to.z, to.name, roadsRef.current, VALLEY_CITIES.has(hudRef.current.cityId)); }
        else showToast('Open the map and mark a place first');
      }
      if (k === 'v' && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, cameraMode: CAM_ORDER[(CAM_ORDER.indexOf(p.cameraMode) + 1) % CAM_ORDER.length] }));
      if (k === '[' && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, timeMode: TIME_ORDER[(TIME_ORDER.indexOf(p.timeMode) + 1) % TIME_ORDER.length] }));
      if (k === ']' && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, weatherMode: WEATHER_ORDER[(WEATHER_ORDER.indexOf(p.weatherMode) + 1) % WEATHER_ORDER.length] }));
      if (k === 'n' && ride.mounted && hudRef.current.gameMode !== 'Battle Arena') setHud((p) => ({ ...p, headlightOn: !p.headlightOn }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [joined, showToast, nearFalcha, falchaOpen]);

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

  const handlePay = useCallback((amount: number, label: string) => {
    setHud((p) => ({ ...p, npr: Math.max(0, p.npr - amount), toast: `Bought ${label}` }));
  }, []);
  ride.hp = hud.hp;
  useEffect(() => {
    const onEat = (e: Event) => {
      const { hp, label } = (e as CustomEvent<{ hp: number; label: string }>).detail;
      setHud((p) => ({ ...p, hp: Math.min(100, p.hp + hp), toast: `${label}: +${hp} health` }));
    };
    const onSlept = () => setHud((p) => ({ ...p, hp: 100, timeMode: 'morning', toast: 'Good morning! You slept well: full health' }));
    window.addEventListener('empire:eat', onEat);
    window.addEventListener('empire:slept', onSlept);
    return () => { window.removeEventListener('empire:eat', onEat); window.removeEventListener('empire:slept', onSlept); };
  }, []);

  useEffect(() => () => { mpRef.current?.disconnect(); }, []);

  const q = useMemo(() => {
    const preset = QUALITY[quality];
    // The render-scale setting moves the preset's range; maxDpr caps it
    const { renderScale: scale, drawDistance: far, dynamicRes: dynamic } = settings;
    // A phone's screen is small but fine: at a desktop's ratio it would look smeared, and it has few pixels to fill
    const [lo, hi] = touch.on ? [Math.max(1.15, preset.dpr[0]), Math.max(1.5, preset.dpr[1])] : preset.dpr;
    return { ...preset, dpr: [lo * Math.min(1, scale), hi * scale] as [number, number], scale, dynamic, viewDistance: preset.viewDistance * far, detailDistance: preset.detailDistance * far };
  }, [quality, settings]);
  useEffect(() => { setDpr(maxDpr(q)); }, [q]);
  const pickQuality = (v: QualityLevel) => { setQuality(v); saveQuality(v); };
  useEffect(() => { if (!import.meta.env.VITE_TEST) return; const f = () => setHud((p) => ({ ...p, hp: 0 })); window.addEventListener('empire:test-hurt', f); return () => window.removeEventListener('empire:test-hurt', f); }, []);
  const inArenaMode = hud.gameMode === 'Battle Arena';
  const inClassic = hud.gameMode === 'Classic Battle';
  useSyncExternalStore(watchRoyale, royalePhase);
  const classicOn = royale.phase === 'loading' || royale.phase === 'playing';
  // Kathmandu, Patan and Bhaktapur are one continuous map: choosing one moves you on foot with fresh parked rides
  const valleyMap = VALLEY_CITIES.has(hud.cityId);
  const lastCityJoinRef = useRef({ cityId: hud.cityId, joined });
  const cityReturn = useRef<{ x: number; z: number; yaw: number } | null>(null);
  const cameFromArena = useRef(false);
  /** Where to appear after changing city or mode to be with someone */
  const meetAt = useRef<{ x: number; z: number; yaw: number } | null>(null);
  if (inArenaMode && arenaStarted) cameFromArena.current = true;
  useEffect(() => {
    const prev = lastCityJoinRef.current;
    lastCityJoinRef.current = { cityId: hud.cityId, joined };
    if (!joined || inArenaMode || inClassic) return;
    const meet = meetAt.current;
    if (meet) {
      meetAt.current = cityReturn.current = null;
      cameFromArena.current = false;
      ride.spawn = citySpawnFor(hud.cityId);
      if (prev.cityId !== hud.cityId) setParkedCars(cityVehicleSpawns(hud.cityId).cars, agents);
      Object.assign(ride, { ...meet, mounted: false });
      window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { ...meet, onFoot: true } }));
      return;
    }
    // Back from the arena: return to where the player left the city
    const back = cityReturn.current;
    if (back || cameFromArena.current) {
      cityReturn.current = null;
      cameFromArena.current = false;
      const at = back ?? citySpawnFor(hud.cityId);
      ride.spawn = citySpawnFor(hud.cityId);
      Object.assign(ride, { x: at.x, z: at.z, yaw: at.yaw, mounted: false });
      window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { ...at, onFoot: true } }));
      if (prev.cityId === hud.cityId) return;
    }
    // Skip resetting position when restoring a refreshed session on the exact same city!
    if (prev.joined && prev.cityId === hud.cityId) return;
    const spawn = citySpawnFor(hud.cityId);
    const fleet = cityVehicleSpawns(hud.cityId);
    ride.spawn = spawn;
    setParkedCars(fleet.cars, agents);
    window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { ...spawn, onFoot: true, parkBike: fleet.bike } }));
  }, [hud.cityId, joined, inArenaMode, inClassic]);

  const isStaff = profile.role === 'admin' || profile.role === 'moderator';

  // ---- Rooms, squads and shared matches
  joinedRef.current = joined;
  const inMatch = inArenaMode && arenaStarted;
  const place = inArenaMode ? (arenaStarted ? (arenaNet.on ? 'arena:match' : 'arena:alone') : 'lobby') : inClassic ? 'classic' : hud.gameMode === 'Helicopter' ? 'sky' : valleyMap ? 'valley' : hud.cityId;
  useEffect(() => {
    if (joined && mpOnline) mpRef.current?.say({ type: 'place', place, mode: hud.gameMode, city: hud.cityId });
  }, [joined, mpOnline, seated, place, hud.gameMode, hud.cityId]);
  useEffect(() => {
    if (inMatch || !arenaNet.on) return;
    mpRef.current?.say({ type: 'quit_match' });
    dropMatch();
  }, [inMatch]);
  const myName = profile.username || roomInfo?.players.find((p) => p.id === myId)?.name || 'Operator';
  const enterRoom = (to: { code?: string; roomName?: string; maxPlayers?: number; open?: boolean }) => {
    setBrowserOpen(false);
    setRoomOpen(false);
    if (inMatch) { setArenaStarted(false); setPostMatch(null); }
    handleJoin({
      action: to.code ? 'join' : 'create', follow: !!to.code, name: myName, color: riderColor, team: arenaTeam, maxPlayers: 12, roomName: `${myName}'s Squad`, ...to,
      // A new room keeps what is on the screen; only the match ends
      mode: to.code ? hud.gameMode : undefined, city: to.code ? hud.cityId : undefined
    });
  };
  ownRoomRef.current = (why) => {
    setAnnouncement(why);
    window.setTimeout(() => setAnnouncement((cur) => (cur === why ? '' : cur)), 8000);
    enterRoom({});
  };
  const launchArena = ({ matchMode, teamSize, mapId, team: side, match }: { matchMode: MatchMode; teamSize: TeamSize; mapId: string; team?: 'alpha' | 'bravo'; match?: MatchState }) => {
    const release = ops.releases.find((r) => r.id === releaseIdFor('Battle Arena', matchMode));
    if (closed(release) && !isStaff) {
      showToast(release!.banner_message || `${release!.label} is closed right now.`);
      setAnnouncement(release!.banner_message || `${release!.label} is closed right now. Please pick another mode.`);
      window.setTimeout(() => setAnnouncement(''), 6000);
      if (match) { mpRef.current?.say({ type: 'quit_match' }); dropMatch(); }
      return;
    }
    const safeMapId = (mapId in BATTLE_MAP_THEMES ? mapId : 'bhaktapur') as BattleMapId;
    // 4v4 TDM always uses balanced Alpha vs Bravo teams; Classic/Ranked Solo keeps all bots hostile!
    const nextTeam: TeamId = side ?? (matchMode === 'tdm'
      ? (arenaTeam === 'bravo' ? 'bravo' : 'alpha')
      : teamSize === 'solo'
        ? 'solo'
        : arenaTeam === 'solo'
          ? 'alpha'
          : arenaTeam);
    setArenaTeam(nextTeam);
    arenaState.team = nextTeam;
    arenaState.activeMapId = safeMapId;
    arenaState.spawnProtectUntil = performance.now() / 1000 + 3.5;
    arenaState.damageFlashAt = -10;
    arenaState.flashBlindSec = 0;
    if (match) arenaState.botsEnabled = match.bots;
    setActiveMapId(safeMapId);
    setMatchKey(match?.id ?? '');
    gameModeManager.configure(matchMode, teamSize, safeMapId);
    arenaState.fpv = false;
    arenaState.aimPitch = 0;
    setPostMatch(null);
    setOffer(null);
    for (const close of [setRoomOpen, setBrowserOpen, setMenuOpen, setGarageOpen, setSettingsOpen, setStoreOpen, setMissionBoardOpen]) close(false);
    // The player only exists once the match has started, so the place is set directly rather than announced
    if (!inMatch && Math.hypot(ride.x, ride.z) > 0) cityReturn.current = cityReturn.current ?? { x: ride.x, z: ride.z, yaw: ride.yaw };
    const at = arenaSpawn(safeMapId, nextTeam);
    Object.assign(ride, { ...at, mounted: false, spawn: at });
    if (!inArenaMode) handleSelectMode('Battle Arena');
    setHud((p) => ({ ...p, hp: 100 }));
    setArenaStarted(true);
    window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { ...at, onFoot: true } }));
  };
  const enterMatch = () => { setOffer(null); mpRef.current?.say({ type: 'enter_match' }); };
  const playClassic = (plan: Plan) => {
    setOffer(null);
    if (!inClassic) { if (inMatch) setArenaStarted(false); handleSelectMode('Classic Battle'); }
    playRoyale({ name: myName, size: plan.size, level: plan.level, online: true, party: roomInfo?.code ?? '' });
  };
  /** To where someone of the room is, in whichever city or mode that may be */
  const goTo = (to: { place?: string; mode?: string; city?: string; x: number; z: number; name: string }) => {
    setOffer(null);
    setRoomOpen(false);
    if (to.place === 'lobby') { if (!inArenaMode) handleSelectMode('Battle Arena'); return; }
    const mode = (MODES.includes(to.mode as GameMode) && !['Battle Arena', 'Classic Battle', 'Helicopter'].includes(to.mode!) ? to.mode : ['Battle Arena', 'Classic Battle', 'Helicopter'].includes(hud.gameMode) ? 'Free Ride' : hud.gameMode) as GameMode;
    const city = (to.place === 'valley' ? (to.city && VALLEY_CITIES.has(to.city as CityId) ? to.city : valleyMap ? hud.cityId : 'kathmandu') : to.place) as CityId;
    if (!(city in NEPAL_CITIES)) return;
    // Next to them, not inside them
    const a = Math.random() * 6.28, x = to.x + Math.sin(a) * 2.5, z = to.z + Math.cos(a) * 2.5;
    if (place === to.place) {
      if (mode !== hud.gameMode) handleSelectMode(mode);
      // First to the street nearby, so the houses are there, then right next to them: where they stand there is room
      teleportTo(x, z, to.name, roadsRef.current, valleyMap).then((done) => {
        if (done) window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: to.x + Math.sin(a) * 1.3, z: to.z + Math.cos(a) * 1.3, yaw: a } }));
      });
      return;
    }
    meetAt.current = { x, z, yaw: 0 };
    if (inClassic) leaveRoyale();
    if (city !== hud.cityId) handleSelectCity(city);
    if (mode !== hud.gameMode) handleSelectMode(mode);
  };
  onSquadRef.current = (msg) => {
    if (hearArena(msg)) return;
    if (msg.type === 'match') {
      const m = msg.match as MatchState, same = inMatch && arenaNet.id === m.id && matchKey === m.id, client = mpRef.current!;
      takeMatch(m, client.myId!, client);
      arenaNet.team = msg.team;
      arenaNet.slot = msg.slot;
      if (same) showToast('Back in the match');
      else launchArena({ matchMode: m.mode, teamSize: m.size, mapId: m.map, team: msg.team, match: m });
    } else if (msg.type === 'go') {
      const plan = msg.plan as Plan, classic = plan.mode === 'classic';
      const free = (inArenaMode && (!arenaStarted || !!arenaState.result)) || (inClassic && !classicOn);
      const go = () => (classic ? playClassic(plan) : enterMatch());
      if (free) go();
      else setOffer({ text: classic ? 'Your squad starts Classic' : 'Your squad starts a match', yes: 'Join', go });
    } else if (msg.type === 'gather') {
      setOffer({ text: `${msg.name} calls everyone together`, yes: 'Go there', go: () => goTo({ ...(msg as { x: number; z: number; name: string }), name: `${msg.name}` }) });
    }
  };
  onSeatedRef.current = (room) => {
    // After a lost connection or a reload, back into the match that is still running
    if (inMatch && room.match && !arenaState.result && !['classic', 'ranked'].includes(gameModeManager.matchMode)) mpRef.current?.say({ type: 'enter_match' });
  };
  useEffect(() => {
    if (!offer) return;
    const t = window.setTimeout(() => setOffer((cur) => (cur === offer ? null : cur)), 25000);
    return () => window.clearTimeout(t);
  }, [offer]);
  const isRoomHost = mpOnline && !!roomInfo && roomInfo.hostId === myId;
  const joinableMatch = mpOnline && !!roomInfo?.match && !(inMatch && arenaNet.on);
  const neighbours = useMemo(() => new Map([...remotePlayers].filter(([, p]) => !p.place || p.place === place)), [remotePlayers, place]);

  // Persist current page/mode/position/parked vehicles so refreshing returns straight to the exact same screen!
  const persistSession = useCallback(() => {
    const h = hudRef.current;
    saveSession({
      bootDone,
      joined,
      playerName: profile.username || roomInfo?.players[0]?.name || 'Operator',
      riderColor,
      roomCode: roomInfo?.code,
      roomName: roomInfo?.name,
      gameMode: h.gameMode,
      arenaStarted,
      matchMode: gameModeManager.matchMode,
      teamSize: gameModeManager.teamSize,
      activeMapId,
      arenaTeam,
      cityId: h.cityId,
      areaMode,
      timeMode: h.timeMode,
      weatherMode: h.weatherMode,
      cameraMode: h.cameraMode,
      targetId: h.targetId,
      playerX: Math.round(ride.x * 100) / 100,
      playerZ: Math.round(ride.z * 100) / 100,
      playerYaw: Math.round(ride.yaw * 1000) / 1000,
      mounted: ride.mounted,
      activeCar: drive.car ? { kind: drive.car.kind, color: drive.car.color } : null,
      parkedBike: { x: parkedBikeState.x, z: parkedBikeState.z, yaw: parkedBikeState.yaw },
      parkedCars: drive.left.map((c) => ({ kind: c.kind, color: c.color, x: c.x, z: c.z, yaw: c.yaw })),
      savedAt: Date.now()
    });
  }, [bootDone, joined, profile.username, roomInfo, riderColor, arenaStarted, activeMapId, arenaTeam, areaMode]);

  useEffect(() => {
    persistSession();
  }, [persistSession, hud.gameMode, hud.cityId, hud.timeMode, hud.weatherMode, hud.cameraMode, hud.targetId, hud.mounted]);

  useEffect(() => {
    if (!joined) return;
    let lastSavedX = ride.x;
    let lastSavedZ = ride.z;
    const onUnload = () => persistSession();
    const onVis = () => { if (document.hidden) persistSession(); };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    document.addEventListener('visibilitychange', onVis);
    const id = window.setInterval(() => {
      if (Math.hypot(ride.x - lastSavedX, ride.z - lastSavedZ) > 1.2) {
        lastSavedX = ride.x;
        lastSavedZ = ride.z;
        persistSession();
      }
    }, 2500);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(id);
    };
  }, [joined, persistSession]);
  useHeartbeat(!joined ? 'Sign-in' : inArenaMode && !arenaStarted ? 'Lobby' : hud.gameMode, quality, joined && (!inArenaMode || arenaStarted), currentFps);

  // Coming back from eSewa, Khalti or Stripe
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get('payment');
    if (!result) return;
    url.searchParams.delete('payment');
    window.history.replaceState({}, '', url.toString());
    setAnnouncement(({
      completed: 'Payment received. Your UC has been added.',
      pending: 'Your payment is still being confirmed. The UC arrives automatically, usually within 10 minutes.',
      failed: 'The payment was not completed and you were not charged.'
    } as Record<string, string>)[result] || 'We could not check your payment yet. If you were charged, the UC arrives automatically.');
    const t = window.setTimeout(() => setAnnouncement(''), 12000);
    return () => window.clearTimeout(t);
  }, []);
  const cityLoading = joined && valleyMap && !inArenaMode && !cityReady;
  // A slow connection should not keep anyone waiting: after a while, show what there is
  useEffect(() => {
    if (!cityLoading) return;
    const t = window.setTimeout(() => setCityReady(true), 15000);
    return () => window.clearTimeout(t);
  }, [cityLoading]);
  useEffect(() => { if (inArenaMode || !valleyMap) setCityReady(false); }, [inArenaMode, valleyMap]);
  // The same for the lobby and for a match: what it takes to draw them is prepared before the first picture
  const arenaPlace = joined && inArenaMode ? (arenaStarted ? activeMapId : 'lobby') : '';
  const [warmPlace, setWarmPlace] = useState('');
  const arenaLoading = arenaPlace !== warmPlace && arenaPlace !== '';
  useEffect(() => {
    if (!arenaLoading) { if (!arenaPlace) setWarmPlace(''); return; }
    renderStats.shadersReady = false;
    const from = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      // Nobody can be shot while they cannot see
      if (arenaPlace !== 'lobby') arenaState.spawnProtectUntil = now / 1000 + 3.5;
      if ((renderStats.shadersReady && now - from > 500) || now - from > 10000) setWarmPlace(arenaPlace);
    }, 100);
    return () => window.clearInterval(id);
  }, [arenaLoading, arenaPlace]);
  // Opening the speakers holds everything up for a moment, so it happens behind the loading card. Browsers keep
  // them silent until the first touch, and a resumed game has no sign-in button to give it.
  const settingUp = bootDone && (cityLoading || arenaLoading);
  useEffect(() => { if (settingUp) soundEngine.init(); }, [settingUp]);
  useEffect(() => {
    const open = () => { if (joined) soundEngine.init(); };
    window.addEventListener('pointerup', open, { capture: true, passive: true });
    return () => window.removeEventListener('pointerup', open, { capture: true });
  }, [joined]);
  const activity: RenderActivity = !bootDone || !joined
    ? 'hidden-ui'
    : cityLoading || arenaLoading
    ? 'loading'
    : inArenaMode && !arenaStarted
      ? 'lobby'
      : settingsOpen || storeOpen || missionBoardOpen || (inArenaMode && postMatch)
        ? 'menu'
        : 'play';
  const targetLm = LANDMARKS.find((l) => l.id === hud.targetId) || LANDMARKS[1];

  return (
    <>
      <CanvasErrorBoundary>
      <Canvas
        shadows="soft"
        frameloop="never"
        style={pictureStyle(settings)}
        dpr={dpr}
        camera={{ fov: 56, near: 0.05, far: 1400, position: [0, 3, 14] }}
        gl={glOptions}
      >
        <RenderPipeline activity={activity} fpsCap={settings.fpsCap} quality={q} dpr={dpr} onDpr={setDpr} composed={q.post && !inArenaMode} />
        <Atmosphere
          timeMode={hud.timeMode}
          weatherMode={hud.weatherMode}
          quality={q}
          focus={focusRef}
          shadows={settings.shadows}
          valleyMap={valleyMap}
          arenaTheme={inArenaMode ? BATTLE_MAP_THEMES[arenaStarted ? activeMapId : 'bhaktapur'] : null}
        />

        <Physics gravity={[0, -9.81, 0]} timeStep={touch.on ? 1 / 30 : 1 / 60}>
          {inArenaMode && !arenaStarted && (
            <TaumadhiSquareScene mode="lobby" team={arenaTeam} outfitColor={riderColor} />
          )}
          {hud.gameMode !== 'Battle Arena' && valleyMap && (
            <ValleyWorld
              homeState={homeState}
              shakingHands={hud.shakingHands}
              quality={q}
              night={NIGHT_GLOW[hud.timeMode]}
              wet={hud.weatherMode === 'rain'}
              areaMode={inClassic ? 'silent' : areaMode}
              hills={!inClassic}
              onNearFalcha={setNearFalcha}
              onLoaded={handleOsmLoaded}
              onReady={handleCityReady}
            />
          )}
          {hud.gameMode !== 'Battle Arena' && !valleyMap && (
            <OSMWorld
              cityId={hud.cityId}
              homeState={homeState}
              shakingHands={hud.shakingHands}
              quality={q}
              night={NIGHT_GLOW[hud.timeMode]}
              wet={hud.weatherMode === 'rain'}
              areaMode={areaMode}
              onNearFalcha={setNearFalcha}
              onLoaded={handleOsmLoaded}
              onFailed={handleMapFailed}
            />
          )}
          {inClassic && classicOn && <RoyaleScene key={royale.me + royale.plane.x0} />}
          {hud.gameMode !== 'Helicopter' && !inClassic && !(inArenaMode && !arenaStarted) && (
          <PlayerBike
            active={joined && (hud.gameMode !== 'Battle Arena' || arenaStarted)}
            color={riderColor}
            focus={focusRef}
            cameraMode={hud.cameraMode}
            weatherMode={hud.weatherMode}
            headlightOn={hud.headlightOn}
            dark={NIGHT_GLOW[hud.timeMode]}
            hasHome={valleyMap && hud.gameMode !== 'Battle Arena'}
            valleyMap={valleyMap && hud.gameMode !== 'Battle Arena'}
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
          )}
          {!inClassic && !inArenaMode && <RemotePlayers players={neighbours} localX={hud.playerX} localZ={hud.playerZ} />}
          {hud.gameMode === 'Battle Arena' && arenaStarted && (
            <ArenaShooter
              key={`${activeMapId}:${matchKey}`}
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
                    if (gameModeManager.matchMode !== 'tdm' && gameModeManager.matchMode !== 'arcade') {
                      // Classic / Ranked BR: elimination finishes match & logs RP to MySQL!
                      if (document.pointerLockElement) document.exitPointerLock();
                      arenaState.damageFlashAt = -10;
                      arenaState.flashBlindSec = 0;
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
                    arenaState.respawnLeftSec = 2.5;
                    arenaState.damageFlashAt = -10;
                    arenaState.flashBlindSec = 0;
                    if (arenaNet.on) sayArena({ type: 'died', ...arenaNet.lastHurt });
                    else if (arenaTeam === 'alpha') arenaState.bravoScore += 1;
                    else if (arenaTeam === 'bravo') arenaState.alphaScore += 1;
                    return { ...p, hp: 100, toast: `Eliminated by ${attacker}! Respawning in 2.5s...` };
                  }
                  return { ...p, hp: nextHp };
                });
              }}
            />
          )}
        </Physics>

        {!(inArenaMode && arenaStarted) && <LampPool />}
        <RideEffects light={1 - NIGHT_GLOW[hud.timeMode] * 1.1} wet={hud.weatherMode === 'rain'} />
        <AAASystems wet={hud.weatherMode === 'rain'} inArena={hud.gameMode === 'Battle Arena'} isHeritage={inArenaMode && activeMapId === 'bhaktapur'} />
        <MissionObjects
          gameMode={hud.gameMode}
          coins={coins}
          checkpoints={checkpoints}
          checkpointIdx={hud.checkpointIdx}
        />
        {hud.gameMode === 'Vice City' && (
          <ViceCityWorld
            roads={roads}
            buildings={buildings}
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
              arrested();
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

        {q.post && !inArenaMode && <CityPostEffects quality={QUALITY[quality]} aa={settings.aa} film={settings.filmEffects} sun={hud.timeMode !== 'night' && hud.weatherMode === 'clear'} />}
      </Canvas>
      </CanvasErrorBoundary>

      {!bootDone ? (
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
          room={roomInfo}
          myId={myId}
          mpOnline={mpOnline}
          team={arenaTeam}
          onOpenRooms={() => setBrowserOpen(true)}
          onSquadStart={(plan, now) => mpRef.current?.say({ type: 'start', plan, now })}
          onStopStart={() => mpRef.current?.say({ type: 'stop_start' })}
          onReady={(on) => mpRef.current?.say({ type: 'ready', on })}
          onPlan={(plan) => mpRef.current?.say({ type: 'room_setup', plan })}
          onEnterMatch={enterMatch}
          onPickTeam={(t) => {
            setArenaTeam(t);
            mpRef.current?.say({ type: 'team', team: t });
            setRiderColor(t === 'alpha' ? '#5e2c2a' : t === 'bravo' ? '#2c3e54' : '#46523c');
          }}
          onOpenLoadout={() => setGarageOpen(true)}
          onOpenSeasons={() => setMissionBoardOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRoom={() => setRoomOpen(true)}
          onOpenStore={() => setStoreOpen(true)}
          onOpenAdmin={isStaff ? () => window.open('/admin', '_blank', 'noopener') : undefined}
          onLaunchCityMode={(m) => handleSelectMode(m)}
          onStart={launchArena}
          onExit={() => handleSelectMode('Free Ride')}
        />
      ) : inClassic ? (
        classicOn
          ? <RoyaleHud onLeave={() => {}} />
          : <RoyaleLobby name={profile.username} party={roomInfo?.code || ''} squad={roomInfo?.count} onSquad={isRoomHost && roomInfo!.count > 1 ? (size, level) => mpRef.current?.say({ type: 'start', plan: { mode: 'classic', size, level } }) : undefined} onExit={() => { leaveRoyale(); cameFromArena.current = true; handleSelectMode('Free Ride'); }} />
      ) : (
        <>
          <HUD
            state={hud}
            roads={roads}
            pins={pins}
            mpOnline={mpOnline}
            onlineCount={roomInfo?.count ?? remotePlayers.size + (mpOnline ? 1 : 0)}
            roomCode={roomInfo?.code || ''}
            chatLog={chatLog.slice(-8)}
            quality={quality}
            menuOpen={menuOpen}
            userSettings={settings}
            postMatch={postMatch}
            areaMode={areaMode}
            onSelectAreaMode={handleSelectAreaMode}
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
            onGoHome={() => {
              if (document.pointerLockElement) document.exitPointerLock();
              resetArenaMatch();
              setMenuOpen(false);
              setGarageOpen(false);
              setRoomOpen(false);
              setSettingsOpen(false);
              setStoreOpen(false);
              setMissionBoardOpen(false);
              setBuyMenuOpen(false);
              setPostMatch(null);
              setArenaStarted(false);
              handleSelectMode('Battle Arena');
            }}
            onExit={handleLeaveRoom}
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
                voiceChatEngine.enabled = next;
                if (!next) { radioEngine.stopRadio(); voiceChatEngine.stopAll(); }
                else if (p.gameMode === 'Vice City' && viceState.radioStation !== 'off') radioEngine.setStation(viceState.radioStation);
                hudPosRef.current.soundOn = next;
                return { ...p, soundOn: next };
              })
            }
            onSelectTarget={(targetId) => { travel.marked = targetId; setHud((p) => ({ ...p, targetId })); }}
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

      {joined && !inArenaMode && !inClassic && <ShopTalk npr={hud.npr} onPay={handlePay} />}
      {joined && !inArenaMode && !inClassic && <TalkPanel />}

      {fallen && <div className={`fallen ${fallen === 'cell' ? 'dark' : fallen}`} role="status">{fallen !== 'down' && <p>{fallen === 'cell' ? 'Taking you to the police station…' : 'Taking you to Bir Hospital…'}</p>}</div>}

      <TravelVeil />
      {arenaLoading && arenaStarted && (
        <div className="city-loading" role="status">
          <b>{BATTLE_MAP_THEMES[activeMapId].name}</b>
          <span>Preparing the match…</span>
        </div>
      )}
      {cityLoading && (
        <div className="city-loading" role="status">
          <b>Kathmandu Valley</b>
          <span>Building the streets around you…</span>
          <small>Map data © OpenStreetMap contributors</small>
        </div>
      )}
      {bootDone && <ConnectionNotice inBattle={inClassic} onRetry={() => mpRef.current?.retryNow()} />}
      {bootDone && (
        <LiveOpsLayer
          ops={ops}
          screen={!joined ? 'sign-in' : inArenaMode && !arenaStarted ? 'lobby' : 'playing'}
          // The arena lobby covers two releases, so it stays open and checks when a match starts
          releaseId={joined && !inArenaMode ? releaseIdFor(hud.gameMode) : ''}
          staff={isStaff}
          announcement={announcement}
          onLeaveMode={() => handleSelectMode('Free Ride')}
        />
      )}

      {/* Global Drawers / Modals accessible from BOTH Lobby Dashboard AND In-Game HUD */}
      {bootDone && joined && nearFalcha && !falchaOpen && !inArenaMode && (
        <button
          type="button"
          onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); setFalchaOpen(true); }}
          style={{
            position: 'fixed',
            bottom: 92,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 45,
            padding: '8px 16px',
            borderRadius: 99,
            border: '1px solid rgba(245, 166, 35, 0.7)',
            background: 'rgba(18, 13, 10, 0.9)',
            color: '#fde68a',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)'
          }}
        >
          [E] Talk to elders at {nearFalcha.name} (Ask directions)
        </button>
      )}
      {bootDone && joined && falchaOpen && nearFalcha && (
        <FalchaDialog
          site={nearFalcha}
          roads={roads}
          onSetTarget={(targetId) => setHud((p) => ({ ...p, targetId }))}
          onClose={() => setFalchaOpen(false)}
        />
      )}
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
          settings={{ ...settings, quality }}
          onSave={(next) => {
            pickQuality(next.quality);
            const reload = saveAa(next.aa);
            syncSettings(profile, next).then((p) => {
              setProfile(p);
              showToast(reload ? 'Saved. Edge smoothing changes the next time the game loads.' : 'Settings saved');
            });
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {bootDone && joined && roomOpen && roomInfo && (
        <RoomPanel
          room={roomInfo}
          myId={myId}
          online={mpOnline}
          place={place}
          players={remotePlayers}
          chat={chatLog.filter((m) => m.room)}
          onRooms={() => { setRoomOpen(false); setBrowserOpen(true); }}
          onOpen={(open) => mpRef.current?.say({ type: 'room_setup', open })}
          onReady={(on) => mpRef.current?.say({ type: 'ready', on })}
          onSay={(text) => mpRef.current?.sendChat(text, true)}
          onGoTo={(p) => goTo({ place: p.place, x: p.x, z: p.z, name: p.name })}
          onGather={() => { mpRef.current?.say({ type: 'gather', mode: hud.gameMode, city: hud.cityId }); showToast('Everyone in the room was asked to come'); }}
          onJoinMatch={joinableMatch ? enterMatch : undefined}
          localX={hud.playerX}
          localZ={hud.playerZ}
          onClose={() => setRoomOpen(false)}
          onKick={(id) => mpRef.current?.kickPlayer(id)}
          onPromote={(id) => mpRef.current?.promoteHost(id)}
          onToggleMute={(id) => mpRef.current?.toggleMute(id)}
          onLeave={() => enterRoom({})}
        />
      )}
      {bootDone && joined && browserOpen && (
        <RoomBrowser
          here={mpOnline ? roomInfo?.code ?? '' : ''}
          name={myName}
          onJoin={(code) => enterRoom({ code })}
          onCreate={(r) => enterRoom({ roomName: r.name, maxPlayers: r.maxPlayers, open: r.open })}
          onClose={() => setBrowserOpen(false)}
        />
      )}
      {bootDone && joined && offer && (
        <div className="squad-offer" role="alertdialog" aria-label={offer.text}>
          <b>{offer.text}</b>
          <button type="button" className="yes" onClick={offer.go}>{offer.yes}</button>
          <button type="button" onClick={() => setOffer(null)}>Not now</button>
        </div>
      )}
    </>
  );
}
