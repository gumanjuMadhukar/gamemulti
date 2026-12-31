import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { soundEngine } from './audio/soundEngine';
import { LANDMARKS } from './data/kathmandu';
import { ChatMessage, JoinOptions, MultiplayerClient, playProximityChime, RemotePlayer, RoomInfo, VOICE_RANGE } from './net/multiplayer';
import { Atmosphere } from './scene/Atmosphere';
import { OSMWorld } from './scene/OSMWorld';
import { PlayerBike } from './scene/PlayerBike';
import { RemotePlayers } from './scene/RemotePlayers';
import { HUD } from './components/HUD';
import { LoginOverlay } from './components/LoginOverlay';
import { RoomPanel } from './components/RoomPanel';
import { BuildingFootprint, CameraMode, HomeState, HudState, LandmarkPin, RoadSeg, TimeMode, WeatherMode } from './types';

const TIME_ORDER: TimeMode[] = ['morning', 'golden', 'dusk', 'night'];
const WEATHER_ORDER: WeatherMode[] = ['clear', 'rain', 'mist'];
const CAM_ORDER: CameraMode[] = ['chase', 'close', 'fpv'];

export default function App() {
  const [roads, setRoads] = useState<RoadSeg[]>([]);
  const [buildings, setBuildings] = useState<BuildingFootprint[]>([]);
  const [pins, setPins] = useState<LandmarkPin[]>([]);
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
    areaName: 'Basantapur Durbar Square',
    osmRoads: 0,
    osmBuildings: 0,
    timeMode: 'golden',
    weatherMode: 'clear',
    cameraMode: 'chase',
    headlightOn: false,
    soundOn: true,
    nearTempleFast: false,
    toast: '',
    targetId: 'home',
    targetDist: 15,
    targetBearingDeg: 0,
    prompt: '',
    npr: 500,
    chiyaCount: 0,
    momoCount: 0,
    shakingHands: false
  });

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
    }) => {
      hudPosRef.current.x = t.playerX;
      hudPosRef.current.z = t.playerZ;
      hudPosRef.current.yaw = t.playerYaw;
      mpRef.current?.sendMove(t.playerX, t.floorY + 0.72, t.playerZ, t.playerYaw, t.speedKmh / 3.6, t.mounted);
      setHud((prev) => ({ ...prev, ...t }));
    },
    []
  );

  const handleJoin = useCallback((opts: JoinOptions) => {
    setLobbyError('');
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
            name: opts.roomName || 'Kathmandu Solo',
            mode: opts.mode || 'Free Ride',
            maxPlayers: 1,
            hostId: 'local',
            count: 1,
            players: [{ id: 'local', name: opts.name, color: opts.color, x: 0, y: 0.72, z: 8, yaw: 0, speed: 0, mounted: true }]
          });
          setMyId('local');
          showToast('Solo Mode active (no Node WebSocket server on host)');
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
    mpRef.current = client;
    client.connectAndEnter(opts);
  }, []);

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

  useEffect(() => {
    return () => {
      mpRef.current?.disconnect();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setHud((prev) => ({ ...prev, toast: msg }));
    setTimeout(() => {
      setHud((prev) => (prev.toast === msg ? { ...prev, toast: '' } : prev));
    }, 2600);
  }, []);

  const handleToggleHome = useCallback((key: keyof HomeState) => {
    setHomeState((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleBuy = useCallback(
    (item: 'chiya' | 'momo') => {
      const cost = item === 'chiya' ? 40 : 120;
      setHud((prev) => {
        if (prev.npr < cost) {
          return { ...prev, toast: `Not enough NPR! Need NPR ${cost}` };
        }
        soundEngine.chime(item === 'chiya' ? 680 : 760);
        return {
          ...prev,
          npr: prev.npr - cost,
          chiyaCount: item === 'chiya' ? prev.chiyaCount + 1 : prev.chiyaCount,
          momoCount: item === 'momo' ? prev.momoCount + 1 : prev.momoCount,
          toast: item === 'chiya' ? 'Bought Hot Masala Chiya! (-NPR 40)' : 'Bought Steamed Buff/Veg Momo! (-NPR 120)'
        };
      });
      setTimeout(() => {
        setHud((prev) => ({ ...prev, toast: '' }));
      }, 2600);
    },
    []
  );

  const handleShakeHands = useCallback(
    (name: string) => {
      soundEngine.chime(620);
      setHud((prev) => ({
        ...prev,
        shakingHands: true,
        toast: `Shook hands with ${name} — "Namaste! सन्चै हुनुहुन्छ?"`
      }));
      setTimeout(() => {
        setHud((prev) => ({ ...prev, shakingHands: false }));
      }, 1600);
      setTimeout(() => {
        setHud((prev) => ({ ...prev, toast: '' }));
      }, 2800);
    },
    []
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'c') setHud((p) => ({ ...p, cameraMode: CAM_ORDER[(CAM_ORDER.indexOf(p.cameraMode) + 1) % CAM_ORDER.length] }));
      if (k === 't') setHud((p) => ({ ...p, timeMode: TIME_ORDER[(TIME_ORDER.indexOf(p.timeMode) + 1) % TIME_ORDER.length] }));
      if (k === 'r') setHud((p) => ({ ...p, weatherMode: WEATHER_ORDER[(WEATHER_ORDER.indexOf(p.weatherMode) + 1) % WEATHER_ORDER.length] }));
      if (k === 'l') setHud((p) => ({ ...p, headlightOn: !p.headlightOn }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const targetLm = LANDMARKS.find((l) => l.id === hud.targetId) || LANDMARKS[1];

  return (
    <>
      <Canvas
        shadows
        camera={{ fov: 56, near: 0.2, far: 900, position: [0, 6, 18] }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.02 }}
      >
        <Atmosphere timeMode={hud.timeMode} weatherMode={hud.weatherMode} />

        <Physics gravity={[0, -9.81, 0]}>
          <OSMWorld
            homeState={homeState}
            shakingHands={hud.shakingHands}
            onLoaded={handleOsmLoaded}
          />
          <PlayerBike
            cameraMode={hud.cameraMode}
            weatherMode={hud.weatherMode}
            headlightOn={hud.headlightOn}
            targetId={hud.targetId}
            buildings={buildings}
            homeState={homeState}
            onToggleHome={handleToggleHome}
            onBuy={handleBuy}
            onShakeHands={handleShakeHands}
            onTelemetry={handleTelemetry}
            onPins={setPins}
            onToast={showToast}
          />
          <RemotePlayers players={remotePlayers} localX={hud.playerX} localZ={hud.playerZ} />
        </Physics>

        {/* Glowing 3D Navigation Beacon at Target Landmark */}
        <mesh position={[targetLm.x, 0.14, targetLm.z]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.6, 0.14, 10, 32]} />
          <meshBasicMaterial color="#ffcf6e" />
        </mesh>

        <ContactShadows position={[0, 0.02, 0]} opacity={0.28} scale={70} blur={2.4} far={12} />

        <EffectComposer>
          <Bloom mipmapBlur luminanceThreshold={1.12} intensity={0.28} />
          <Vignette eskil={false} offset={0.24} darkness={0.38} />
        </EffectComposer>
      </Canvas>

      {!joined ? (
        <LoginOverlay initialError={lobbyError} onJoin={handleJoin} />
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
            onSendChat={handleSendChat}
            onOpenRoom={() => setRoomOpen((v) => !v)}
            onTimeChange={(timeMode) => setHud((p) => ({ ...p, timeMode }))}
            onWeatherChange={(weatherMode) => setHud((p) => ({ ...p, weatherMode }))}
            onCameraChange={(cameraMode) => setHud((p) => ({ ...p, cameraMode }))}
            onToggleLight={() => setHud((p) => ({ ...p, headlightOn: !p.headlightOn }))}
            onToggleSound={() =>
              setHud((p) => {
                const next = !p.soundOn;
                soundEngine.enabled = next;
                hudPosRef.current.soundOn = next;
                return { ...p, soundOn: next };
              })
            }
            onSelectTarget={(targetId) => setHud((p) => ({ ...p, targetId }))}
          />
          {roomOpen && roomInfo && (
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
      )}
    </>
  );
}
