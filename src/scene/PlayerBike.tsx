import { memo, Suspense, useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CuboidCollider, RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { voiceChatEngine } from '../audio/voiceChatEngine';
import { areaModeState, NADHAKALNA_LINES } from '../utils/areaMode';
import { arenaCoverHits, arenaState, pochinkiState } from '../utils/arenaState';
import { arenaScope, gyroLook, prefs, scopeFactor } from '../utils/controls';
import { gyroSteer } from '../utils/gyro';
import { gameModeManager } from '../utils/gameModeManager';
import { addWantedHeat, viceState } from '../utils/viceState';
import { emitActionImpulse, playerMotion } from '../utils/physicsEvents';
import { FUEL_PRICE, getFloorHeight, HOME_BOUNDS, LANDMARKS, SOCIAL_SPOTS } from '../data/kathmandu';
import { playStreet } from '../audio/streetSounds';
import { gradeAt, liftAt } from '../world/terrain';
import { stepBike, TANK_LITRES } from '../utils/bikeSim';
import { hitsBuilding, hitsMonument } from '../utils/collision';
import { Agent, agents, playerAgent, ride } from '../utils/rideState';
import { surfaceAt } from '../utils/streets';
import { placeAt, streetPointNear, VALLEY_BOUNDS } from '../world/valleyStore';
import { sampleMonumentFloor, stepOutOfMonument } from '../world/monuments';
import { sampleTaumadhiFloor } from './TaumadhiSquareScene';
import { NepaliRider } from '../models/Characters';
import { SoldierFigure, wrapAngle } from '../models/Soldier';
import { BulletMotorcycle } from '../models/Vehicles';
import { BikeLights } from './RideEffects';
import { LampSpot } from './LampPool';
import { getCityServicePrompt } from './CityServices';
import { act, playerAct } from '../utils/playerAct';
import { menuIsOpen, mouseLook, takeMouse } from '../utils/mouseLook';
import { drive, leaveCar, parkedBikeState, pickUpCar, stepCar, throwOut, traffic } from '../utils/driveState';
import { CarBody } from './DrivenCars';
import { nearPerson, startTalk } from '../utils/talkState';
import { travel } from '../utils/travel';
import { touch } from '../touch/input';
import { eatFromBag, enterShop, hitsShop, nearShop } from '../utils/shopState';
import { BuildingFootprint, CameraMode, HomeState, LandmarkPin, WeatherMode } from '../types';

interface Telemetry {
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
  indicator: -1 | 0 | 1 | 2;
}

/** What [F] would get into from here: the player's own bike, a car they left, or one in traffic */
function nearestVehicle(x: number, z: number) {
  const own = Math.hypot(parked.x - x, parked.z - z);
  const left = drive.left.map((c) => ({ c, d: Math.hypot(c.x - x, c.z - z) })).sort((a, b) => a.d - b.d)[0];
  const t = traffic.nearest(x, z, 3.8);
  const dt = t ? Math.hypot(t.x - x, t.z - z) : Infinity;
  if (own < MOUNT_REACH && own <= (left?.d ?? Infinity)) return { what: 'bike' as const };
  if (left && left.d < 3.2 && left.d <= dt) return { what: 'left' as const, c: left.c };
  return t ? { what: 'traffic' as const, t } : null;
}

function getNearestInteract(px: number, py: number, pz: number, homeState: HomeState) {
  const { doorX, doorZ, winLeft, winRight, winUp } = HOME_BOUNDS;
  const dist = (x: number, y: number, z: number) => Math.hypot(x - px, (y - py) * 1.2, z - pz);
  const { bike, pump, mounted } = ride;

  if (pump && dist(pump.x, 0, pump.z) < 4.6) {
    if (!mounted) return { id: '', prompt: '' };
    if (bike.fuel > TANK_LITRES - 0.2) return { id: 'full', prompt: '' };
    if (Math.abs(bike.v) < 1) return { id: 'refuel', prompt: `[E] Fill up petrol (NPR ${FUEL_PRICE} per litre)` };
  }
  if (mounted && !drive.car && !bike.engineOn && bike.fuel > 0) return { id: 'engine', prompt: '[E] Start the engine' };

  if (!mounted && py < 0.3) {
    const ride = nearestVehicle(px, pz);
    const shop = nearShop(px, pz);
    const person = shop ? null : nearPerson(px, pz);
    const first = shop ? `[E] ${shop.eatery ? 'Eat' : 'Shop'} at ${shop.name}` : person ? `[E] Talk to ${person.name}` : '';
    const kindLabel = (k: 'car' | 'taxi' | 'tempo') => k === 'taxi' ? 'Kathmandu Taxi' : k === 'tempo' ? 'Safa Tempo' : 'Hatchback Car';
    const second = !ride ? '' : ride.what === 'bike'
      ? '[F] Ride Bullet 350'
      : ride.what === 'left'
        ? `[F] Drive ${kindLabel(ride.c.kind)}`
        : `[F] Take ${kindLabel(ride.t.look.kind)}`;
    if (first || second) return { id: shop ? 'shop' : person ? 'person' : 'vehicle', prompt: [first, second].filter(Boolean).join(' · ') };
  }
  const shop = !mounted && py < 0.5 ? nearShop(px, pz) : null;
  if (shop) return { id: 'shop', prompt: `[E] Shop at ${shop.name}` };

  if (dist(doorX, 0, doorZ) < 2.8) {
    return { id: 'door', prompt: `[E] ${homeState.doorOpen ? 'Close' : 'Open'} Front Door` };
  }
  if (dist(winLeft.x, winLeft.y - 1, winLeft.z) < 2.4) {
    return { id: 'winLeft', prompt: `[E] ${homeState.winLeftOpen ? 'Close' : 'Open'} Left Window` };
  }
  if (dist(winRight.x, winRight.y - 1, winRight.z) < 2.4) {
    return { id: 'winRight', prompt: `[E] ${homeState.winRightOpen ? 'Close' : 'Open'} Right Window` };
  }
  if (py > 2.2 && dist(winUp.x, winUp.y - 1, winUp.z) < 2.8) {
    return { id: 'winUp', prompt: `[E] ${homeState.winUpOpen ? 'Close' : 'Open'} Balcony Window` };
  }
  if (dist(SOCIAL_SPOTS.shopkeeper.x, 0, SOCIAL_SPOTS.shopkeeper.z + 1.2) < 3.0) {
    return { id: 'buyChiya', prompt: '[E] Buy Hot Chiya (NPR 40) · [G] Buy Momo (NPR 120)' };
  }
  if (dist(SOCIAL_SPOTS.localFriend.x, 0, SOCIAL_SPOTS.localFriend.z) < 2.8) {
    return { id: 'greetFriend', prompt: '[E] Shake Hands / Greet Suman' };
  }
  if (dist(SOCIAL_SPOTS.localGuest.x, 0, SOCIAL_SPOTS.localGuest.z) < 2.8) {
    return { id: 'greetGuest', prompt: '[E] Shake Hands / Greet Rina' };
  }
  if (py < 1.5 && dist(SOCIAL_SPOTS.hostInside.x, 0, SOCIAL_SPOTS.hostInside.z) < 3.0) {
    return { id: 'greetHost', prompt: '[E] Sit with Aama & Have Coffee · [G] Talk' };
  }
  const cityPrompt = getCityServicePrompt(px, pz);
  if (cityPrompt) return { id: 'cityService', prompt: cityPrompt };
  return { id: '', prompt: '' };
}

/** The bike when nobody is on it. Other road users treat it as an obstacle. */
const parked: Agent & { yaw: number } = { kind: 'vehicle', x: parkedBikeState.x, z: parkedBikeState.z, fx: -Math.sin(parkedBikeState.yaw), fz: -Math.cos(parkedBikeState.yaw), v: 0, halfLen: 0.95, halfWidth: 0.3, yaw: parkedBikeState.yaw };
function syncParkedBike(x: number, z: number, yaw: number) {
  parked.x = parkedBikeState.x = x;
  parked.z = parkedBikeState.z = z;
  parked.yaw = parkedBikeState.yaw = yaw;
  parked.fx = -Math.sin(yaw);
  parked.fz = -Math.cos(yaw);
}
const MOUNT_REACH = 2.3;
const calmMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Keys typed into a form field must not drive the bike */
export function isTyping(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  return !!el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
}

export const PlayerBike = memo(function PlayerBike({
  active,
  color,
  focus,
  cameraMode,
  weatherMode,
  headlightOn,
  dark,
  hasHome,
  valleyMap = false,
  inArena = false,
  respawnKey,
  targetId,
  buildings,
  homeState,
  engineLevel = 1,
  gripLevel = 1,
  bikeColor = '#16241c',
  onToggleHome,
  onBuy,
  onShakeHands,
  onAttack,
  onCrash,
  onRefuel,
  onTelemetry,
  onPins,
  onToast
}: {
  /** False while the lobby is open: input is ignored and the camera circles the bike */
  active: boolean;
  color: string;
  focus: React.MutableRefObject<{ x: number; z: number }>;
  cameraMode: CameraMode;
  weatherMode: WeatherMode;
  headlightOn: boolean;
  /** 0 by day, up to 1 at night */
  dark: number;
  /** The walk-in Newari home only exists in Kathmandu */
  hasHome: boolean;
  /** Riding in the streamed Kathmandu Valley */
  valleyMap?: boolean;
  /** True inside standalone Battle Arena battlefield */
  inArena?: boolean;
  /** Changing this puts rider and bike back at the start */
  respawnKey: number;
  targetId: string;
  buildings: BuildingFootprint[];
  homeState: HomeState;
  engineLevel?: number;
  gripLevel?: number;
  bikeColor?: string;
  onToggleHome: (key: keyof HomeState) => void;
  onBuy: (item: 'chiya' | 'momo') => void;
  onShakeHands: (name: string) => void;
  onAttack: (kind: 'punch' | 'kick') => void;
  onCrash: (damage: number, message: string, fine?: number) => void;
  onRefuel: () => void;
  onTelemetry: (t: Telemetry) => void;
  onPins: (pins: LandmarkPin[]) => void;
  onToast: (msg: string) => void;
}) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const visualRef = useRef<THREE.Group>(null);
  const tiltRef = useRef<THREE.Group>(null);
  const bikeRef = useRef<THREE.Group>(null);
  const bikeTiltRef = useRef<THREE.Group>(null);
  const frontWheelRef = useRef<THREE.Group>(null);
  const rearWheelRef = useRef<THREE.Group>(null);
  const spotRef = useRef<THREE.SpotLight>(null);
  const beamRef = useRef<THREE.Group>(null);
  const camLookAt = useRef(new THREE.Vector3(0, 1.4, 8));
  /** Arena camera arm: only its length and height are eased, never its place in the world */
  const arm = useRef({ dist: 3.55, height: 1.18, reach: 3.55 });

  const tmpEye = useRef(new THREE.Vector3());
  const tmpLook = useRef(new THREE.Vector3());
  const tmpDesired = useRef(new THREE.Vector3());
  const tmpQuat = useRef(new THREE.Quaternion());
  const tmpEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  const { camera, size } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const mounted = useRef(ride.mounted);
  const pos = useRef(new THREE.Vector3(ride.x, 0.72, ride.z));
  const floorY = useRef(0);
  const speed = useRef(0);
  const yaw = useRef(ride.yaw);
  const charHeading = useRef(ride.yaw); // Smooth 360° on-foot character facing direction!
  const fall = useRef({ side: 1, tilt: 0, slide: 0, hitAt: -9, turned: 0 });
  const waveRef = useRef(0);
  const attackRef = useRef<'' | 'punch' | 'kick'>('');
  const attackTimer = useRef(0);
  const sitting = useRef(false);
  const camOrbitYaw = useRef(0);
  const camZoom = useRef(1.0); // Mouse wheel zoom multiplier (0.55x..1.9x)
  const lastLookAt = useRef(0); // Idle grace timestamp before auto-recentering behind bike
  const dragging = useRef(false);
  const dragButton = useRef(0);
  const lastMouseX = useRef(0);
  const parachuteStarted = useRef(false);
  const parachuteDone = useRef(false);
  const jumpY = useRef(0);
  const jumpVel = useRef(0);
  const jumpQueued = useRef(false);
  const velXZ = useRef({ vx: 0, vz: 0 });
  const leanSmooth = useRef(0);
  const homeRef = useRef(homeState);
  homeRef.current = homeState;

  const buildingsRef = useRef(buildings);
  buildingsRef.current = buildings;
  const activeRef = useRef(active);
  activeRef.current = active;
  const calm = useRef(calmMotion());
  const lastReport = useRef(0);

  const goDown = (side: number, damage: number, what: string, fine = 0) => {
    ride.down = 2.8;
    fall.current.side = side >= 0 ? 1 : -1;
    ride.indicator = 0;
    onCrash(damage, what, fine);
  };
  const projVec = useRef(new THREE.Vector3());

  useEffect(() => {
    agents.add(playerAgent);
    syncParkedBike(parkedBikeState.x, parkedBikeState.z, parkedBikeState.yaw);
    if (!mounted.current || drive.car) agents.add(parked);
    else agents.delete(parked);
    if (visualRef.current) {
      visualRef.current.position.copy(pos.current);
      visualRef.current.rotation.y = charHeading.current;
    }
    if (bikeRef.current) {
      if (mounted.current && !drive.car) {
        bikeRef.current.position.copy(pos.current);
        bikeRef.current.rotation.y = yaw.current;
      } else {
        bikeRef.current.position.set(parked.x, 0.72, parked.z);
        bikeRef.current.rotation.y = parked.yaw;
      }
    }
    return () => { agents.delete(parked); };
  }, []);

  const wheel = useRef({ wheel: 0 });
  const lastCam = useRef({ x: 0, z: 0 });
  const carRef = useRef<THREE.Group>(null);
  const [carLook, setCarLook] = useState(drive.car);
  const sitIn = (look: NonNullable<typeof drive.car>, x: number, z: number, heading: number) => {
    drive.car = look;
    setCarLook(look);
    Object.assign(ride.bike, { v: 0, yawRate: 0, lean: 0, pitch: 0, skid: 0, gear: 0 });
    pos.current.x = x;
    pos.current.z = z;
    yaw.current = heading;
    camOrbitYaw.current = 0;
    mounted.current = ride.mounted = true;
    agents.add(parked);
  };
  /** Walk to the driver's door, open it, and, if somebody is inside, pull them out */
  const takeCar = useRef((_near: NonNullable<ReturnType<typeof nearestVehicle>>) => {});
  takeCar.current = async (near) => {
    if (near.what === 'bike' || playerAct.frozen) return;
    const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    const at = near.what === 'left' ? { x: near.c.x, z: near.c.z, fx: -Math.sin(near.c.yaw), fz: -Math.cos(near.c.yaw), look: { kind: near.c.kind, color: near.c.color } } : near.t;
    if (near.what === 'traffic') traffic.hold(near.t.slot, true);
    // Traffic keeps left, so the driver sits on the right
    const door = { x: at.x - at.fz * 1.3, z: at.z + at.fx * 1.3, yaw: Math.atan2(-at.fz, at.fx) };
    Object.assign(playerAct, { frozen: true, walkTo: door });
    await wait(Math.min(1500, 250 + Math.hypot(door.x - pos.current.x, door.z - pos.current.z) * 480));
    act('door', 1.25);
    playStreet('cardoor', 0.9);
    await wait(650);
    if (near.what === 'traffic') {
      throwOut(at.x - at.fz * 2.1 - at.fx * 0.6, at.z + at.fx * 2.1 - at.fz * 0.6, door.yaw, near.t.slot * 3 + 1);
      voiceChatEngine.converse('Driver', 'ए! मेरो गाडी!', 'Hey! My car!');
      onToast('Driver: "ए! मेरो गाडी!" (Hey! My car!)');
      if (viceState.active) addWantedHeat(1, 1);
    }
    await wait(600);
    act(null);
    Object.assign(playerAct, { frozen: false, walkTo: null, driving: true });
    if (near.what === 'traffic') traffic.take(near.t.slot); else pickUpCar(near.c, agents);
    sitIn(at.look, at.x, at.z, Math.atan2(-at.fx, -at.fz));
    playStreet('cardoor', 1);
  };
  const respawn = useRef(() => {});
  respawn.current = () => {
    drive.car = null;
    setCarLook(null);
    playerAct.driving = false;
    pos.current.set(ride.spawn.x, 0.72, ride.spawn.z);
    Object.assign(ride.bike, { v: 0, yawRate: 0, lean: 0, pitch: 0, skid: 0, gear: 0, engineOn: ride.bike.fuel > 0 });
    Object.assign(ride, { x: ride.spawn.x, z: ride.spawn.z, yaw: ride.spawn.yaw, mounted: false, down: 0, shake: 0, indicator: 0 });
    fall.current.tilt = 0;
    mounted.current = false;
    speed.current = floorY.current = 0;
    yaw.current = charHeading.current = ride.spawn.yaw;
    syncParkedBike(ride.spawn.x + 7.2, ride.spawn.z + 3.4, 0.45);
    agents.add(parked);
  };
  useEffect(() => { if (respawnKey) respawn.current(); }, [respawnKey]);
  // Nudge any parked bike or cars out if a newly loaded city tile places a wall on top of them
  useEffect(() => {
    const inside = (x: number, z: number) => hitsBuilding(x, z, buildings, 0.65) || hitsMonument(x, z) || (valleyMap && hitsShop(x, z, 1.2));
    const nudgeOut = (x: number, z: number) => {
      for (let r = 2; r <= 18; r += 2) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const tx = x + Math.cos(a) * r;
          const tz = z + Math.sin(a) * r;
          if (!inside(tx, tz)) return { x: tx, z: tz };
        }
      }
      return null;
    };
    if ((!mounted.current || drive.car) && inside(parked.x, parked.z)) {
      const clear = nudgeOut(parked.x, parked.z);
      if (clear) syncParkedBike(clear.x, clear.z, parked.yaw);
    }
    let movedCar = false;
    for (const c of drive.left) {
      if (inside(c.x, c.z)) {
        const clear = nudgeOut(c.x, c.z);
        if (clear) {
          c.x = c.agent.x = clear.x;
          c.z = c.agent.z = clear.z;
          movedCar = true;
        }
      }
    }
    if (movedCar) drive.version++;
    // A customer stands right at the counter, so the wide berth for parked vehicles does not apply to people
    const { x: px, z: pz } = pos.current;
    const blocked = (x: number, z: number) => hitsBuilding(x, z, buildings, 0.45) || hitsMonument(x, z) || (valleyMap && hitsShop(x, z, 0));
    travel.blocked = blocked;
    if (playerAct.frozen || !blocked(px, pz)) return;
    // In the valley, step out to the nearest street rather than all the way back to the square
    if (valleyMap) streetPointNear(px, pz, blocked).then((p) => window.dispatchEvent(new CustomEvent('empire:teleport', { detail: p })));
    else respawn.current();
  }, [buildings]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!activeRef.current || isTyping(e) || playerAct.frozen) return;
      soundEngine.init();
      const k = (e.key ?? '').toLowerCase();
      // Always map physical key codes too so Shift/Alt/Ctrl combos never leave WASD stuck!
      const codeMap: Record<string, string> = {
        KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
        ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright',
        Space: ' ', ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'control', ControlRight: 'control'
      };
      const mapped = codeMap[e.code] ?? k;
      if (!mapped) return;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(mapped)) {
        e.preventDefault();
      }
      keys.current[mapped] = true;
      if (mapped === ' ' && !e.repeat) jumpQueued.current = true;
      // Cleanly unlock mouse cursor whenever opening any UI menu/modal key so buttons stay immediately clickable
      if (!arenaState.active && ['m', 'i', 'o', 'l'].includes(k) && document.pointerLockElement) {
        try { document.exitPointerLock(); } catch {}
      }

      // Classic F3 Stealth Dash (works on foot in ALL modes — crisp forward burst!)
      if (e.key === 'F3' && !e.repeat && (!mounted.current || arenaState.active)) {
        e.preventDefault();
        const now = performance.now() / 1000;
        if (now >= arenaState.dashCooldownUntil) {
          arenaState.dashCooldownUntil = now + 4.0;
          velXZ.current.vx = -Math.sin(yaw.current) * 14.5;
          velXZ.current.vz = -Math.cos(yaw.current) * 14.5;
          soundEngine.chime(760);
          onToast('Stealth Dash!');
        }
        return;
      }

      // Interact [E]: doors, windows, loot, tea, host, friends, city services, or bike mount/dismount!
      const performCityInteract = () => {
        const hit = getNearestInteract(pos.current.x, floorY.current, pos.current.z, homeRef.current);
        if (hit.id === 'shop') {
          const shop = nearShop(pos.current.x, pos.current.z);
          if (shop) enterShop(shop);
          return true;
        } else if (hit.id === 'person') {
          const p = nearPerson(pos.current.x, pos.current.z);
          if (p) startTalk(p);
          return true;
        } else if (hit.id === 'refuel') {
          onRefuel(); return true;
        } else if (hit.id === 'engine') {
          ride.bike.engineOn = true;
          soundEngine.chime(560);
          onToast('Engine started!');
          return true;
        } else if (hit.id === 'door') {
          onToggleHome('doorOpen');
          soundEngine.chime(440);
          onToast(homeRef.current.doorOpen ? 'Closed front door' : 'Opened front door — walk inside!');
          return true;
        } else if (hit.id === 'winLeft') {
          onToggleHome('winLeftOpen');
          soundEngine.chime(520);
          onToast(homeRef.current.winLeftOpen ? 'Closed left window' : 'Opened left window');
          return true;
        } else if (hit.id === 'winRight') {
          onToggleHome('winRightOpen');
          soundEngine.chime(520);
          onToast(homeRef.current.winRightOpen ? 'Closed right window' : 'Opened right window');
          return true;
        } else if (hit.id === 'winUp') {
          onToggleHome('winUpOpen');
          soundEngine.chime(560);
          onToast(homeRef.current.winUpOpen ? 'Closed balcony window' : 'Opened balcony window — great view!');
          return true;
        } else if (hit.id === 'buyChiya') {
          voiceChatEngine.speakCategory('market', { speaker: 'Didi (Chiya)', dist: 2 });
          onBuy('chiya'); return true;
        } else if (hit.id === 'greetFriend') {
          waveRef.current = 1.6;
          voiceChatEngine.speakCategory('greeting', { speaker: 'Suman', dist: 2 });
          onShakeHands(SOCIAL_SPOTS.localFriend.name); return true;
        } else if (hit.id === 'greetGuest') {
          waveRef.current = 1.6;
          voiceChatEngine.speakCategory('greeting', { speaker: 'Rina', dist: 2 });
          onShakeHands(SOCIAL_SPOTS.localGuest.name); return true;
        } else if (hit.id === 'greetHost') {
          sitting.current = !sitting.current;
          waveRef.current = 1.6;
          soundEngine.chime(660);
          voiceChatEngine.speakCategory('greeting', { speaker: 'Aama', dist: 2 });
          onShakeHands(SOCIAL_SPOTS.hostInside.name);
          onToast(
            sitting.current
              ? 'Sitting with Aama — "बसिहाल बाबु, तातो कफी खाउ!" (+Coffee! Press W to stand)'
              : 'Stood up from the cushion'
          );
          return true;
        } else if (hit.id === 'cityService') {
          window.dispatchEvent(new CustomEvent('empire:city-interact', { detail: { key: 'f', x: pos.current.x, z: pos.current.z } }));
          return true;
        }
        return false;
      };

      if (!arenaState.active && k === 'e' && !e.repeat) {
        performCityInteract();
      }
      if (!arenaState.active && k === 'f' && !e.repeat) {
        if (floorY.current > 0.3) {
          onToast('Come back down to the street first');
          return;
        }
        if (mounted.current) {
          if (ride.down) return;
          if (Math.abs(ride.bike.v) > 1.5) {
            onToast('Stop before you get off');
            return;
          }
          const car = drive.car;
          mounted.current = false;
          Object.assign(ride.bike, { v: 0, yawRate: 0, skid: 0, throttle: 0, gear: 0, lean: 0, pitch: 0 });
          const at = { x: pos.current.x, z: pos.current.z, fx: -Math.sin(yaw.current), fz: -Math.cos(yaw.current) };
          if (car) {
            drive.car = null;
            setCarLook(null);
            playerAct.driving = false;
            leaveCar(car, at.x, at.z, yaw.current, agents);
          } else {
            syncParkedBike(at.x, at.z, yaw.current);
            agents.add(parked);
          }
          // Out on the driver's side, or the other one if there is a wall
          const room = car ? 1.35 : 0.85;
          for (const side of car ? [room, -room] : [-room, room]) {
            const x = at.x - at.fz * side;
            const z = at.z + at.fx * side;
            if (hitsBuilding(x, z, buildingsRef.current, 0.55) || hitsMonument(x, z)) continue;
            pos.current.x = x;
            pos.current.z = z;
            break;
          }
          onToast(car ? 'You left the car. Press F to get back in.' : 'Bike parked on its stand');
        } else {
          const near = nearestVehicle(pos.current.x, pos.current.z);
          if (!near) {
            onToast(`Find a bike, taxi, car, or tempo nearby! Your Bullet is ${Math.round(Math.hypot(parked.x - pos.current.x, parked.z - pos.current.z))} m away.`);
            return;
          }
          if (near.what === 'bike') {
            pos.current.x = parked.x;
            pos.current.z = parked.z;
            yaw.current = parked.yaw;
            mounted.current = true;
            agents.delete(parked);
          } else takeCar.current(near);
        }
        ride.mounted = mounted.current;
        speed.current = 0;
      }
      if (!arenaState.active && k === 'h' && !e.repeat && mounted.current) {
        ride.hornAt = performance.now() / 1000;
        soundEngine.horn();
      }
      if (!arenaState.active && !e.repeat) {
        if (mounted.current) {
          const signal = k === 'z' ? -1 : k === 'x' ? 1 : k === 'b' ? 2 : 0;
          if (signal) {
            ride.indicator = ride.indicator === signal ? 0 : signal;
            fall.current.turned = 0;
          }
        } else {
          // On foot: Classic Z = Quick Health, X = Quick Energy dash boost
          if (k === 'z') {
            const food = eatFromBag(ride.hp);
            if (food) window.dispatchEvent(new CustomEvent('empire:eat', { detail: { hp: food.hp, label: food.en } }));
            else onToast('Your bag is empty. Buy food at a kirana pasal.');
          } else if (k === 'x') {
            const now = performance.now() / 1000;
            if (now >= arenaState.dashCooldownUntil) {
              arenaState.dashCooldownUntil = now + 3.0;
              velXZ.current.vx = -Math.sin(yaw.current) * 11.5;
              velXZ.current.vz = -Math.cos(yaw.current) * 11.5;
              soundEngine.chime(690);
              onToast('Energy Surge!');
            }
          }
        }
      }
      if (!arenaState.active && (k === 'c' || k === 'control') && !e.repeat && !mounted.current) playerAct.crouch = k === 'c' ? !playerAct.crouch : true;
      if (!arenaState.active && k === 'n' && !mounted.current) {
        waveRef.current = 1.4;
        soundEngine.chime(620);
        onToast('Namaste! नमस्ते!');
      }
      if (k === 'w' || k === 's' || k === 'e' || k === 'arrowup' || k === 'arrowdown') {
        if (sitting.current) sitting.current = false;
      }
      if (k === 'tab') {
        if (arenaState.active) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock();
        else takeMouse();
        return;
      }
      if (!arenaState.active && k === 'g') {
        const hit = getNearestInteract(pos.current.x, floorY.current, pos.current.z, homeRef.current);
        if (hit.id === 'buyChiya') {
          onBuy('momo');
        } else if (hit.id === 'greetHost') {
          waveRef.current = 1.6;
          soundEngine.chime(620);
          onToast('Aama: "काठमाडौँ कस्तो लाग्यो? घरमै आराम गर!" (How do you like Kathmandu? Make yourself at home!)');
        } else if (hit.id === 'cityService') {
          window.dispatchEvent(new CustomEvent('empire:city-interact', { detail: { key: 'g', x: pos.current.x, z: pos.current.z } }));
        }
      }
      if (!arenaState.active && k === 'k') {
        attackRef.current = 'kick';
        attackTimer.current = 0.42;
        soundEngine.chime(220);
        emitActionImpulse({
          kind: 'kick',
          x: pos.current.x,
          y: floorY.current + 0.6,
          z: pos.current.z,
          dirX: -Math.sin(yaw.current),
          dirZ: -Math.cos(yaw.current),
          strength: 26,
          range: 3.4
        });
        onAttack('kick');
      }
      if (!arenaState.active && (k === 'j' || k === 'q')) {
        attackRef.current = 'punch';
        attackTimer.current = 0.35;
        soundEngine.chime(300);
        emitActionImpulse({
          kind: 'punch',
          x: pos.current.x,
          y: floorY.current + 1.0,
          z: pos.current.z,
          dirX: -Math.sin(yaw.current),
          dirZ: -Math.cos(yaw.current),
          strength: 14,
          range: 2.8
        });
        onAttack('punch');
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Control') playerAct.crouch = false;
      const codeMap: Record<string, string> = {
        KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
        ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright',
        Space: ' ', ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'control', ControlRight: 'control'
      };
      const mapped = codeMap[e.code] ?? (e.key ?? '').toLowerCase();
      if (mapped) keys.current[mapped] = false;
      if (mapped === ' ') jumpQueued.current = false;
    };
    // Key-up events never arrive once the window has lost focus
    const releaseAll = () => {
      mouseLook.forward = false;
      keys.current = {};
      jumpQueued.current = false;
      dragging.current = false;
      arenaState.freeLookActive = false;
      arenaState.ads = false;
      arenaState.inCover = false;
    };
    const lastMouseY = { current: 0 };
    let hasHoverPos = false;
    let skipLockFrames = 0;
    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return;
      if (e.button === 0) {
        // Universal PC mouse control: click canvas ONCE in ANY active mode (Free Ride, Vice City, Battle Arena, On Foot, Driving)
        // to lock pointer for smooth 360° mouse look without holding down the button! Press Esc or Tab to unlock cursor for UI.
        if (
          activeRef.current &&
          !document.pointerLockElement &&
          !arenaState.buyMenuOpen &&
          !arenaState.lootOpen &&
          !viceState.missionBoardOpen &&
          !playerAct.frozen
        ) {
          takeMouse();
        }
        dragging.current = true;
        dragButton.current = 0;
        lastMouseX.current = e.clientX;
        lastMouseY.current = e.clientY;
        lastLookAt.current = performance.now() / 1000;
      } else if (e.button === 2) {
        if (arenaState.active) return; // Right-click is ADS/Cover in Battle Arena
        if (activeRef.current && !playerAct.frozen) { takeMouse(); mouseLook.forward = true; }
        dragging.current = true;
        dragButton.current = 2;
        lastMouseX.current = e.clientX;
        lastMouseY.current = e.clientY;
        lastLookAt.current = performance.now() / 1000;
      } else if (e.button === 1) {
        if (arenaState.active) return; // Middle-click throws grenade in Battle Arena
        e.preventDefault();
        // Middle-click resets camera smoothly straight ahead behind rider/bike
        camOrbitYaw.current = 0;
        arenaState.aimPitch = 0;
        camZoom.current = 1.0;
      }
    };
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || !activeRef.current || arenaState.active) return;
      e.preventDefault();
      camZoom.current = THREE.MathUtils.clamp(camZoom.current + e.deltaY * 0.0009, 0.52, 1.9);
    };
    const lookFactor = () => (mounted.current && !arenaState.active ? prefs.vehicleSens : scopeFactor(arenaScope()));
    const onMouseMove = (e: MouseEvent) => {
      if (!activeRef.current || arenaState.buyMenuOpen || arenaState.lootOpen || viceState.missionBoardOpen) return;
      const nowSec = performance.now() / 1000;
      const ySign = arenaState.invertY ? 1 : -1;
      const sens = 0.0026 * arenaState.sensitivity * (arenaState.ads ? 0.48 : 1) * lookFactor();

      if (document.pointerLockElement) {
        arenaState.pointerLocked = true;
        // Ignore the first 2 synthetic jump frames browsers emit immediately when engaging Pointer Lock!
        if (skipLockFrames > 0) { skipLockFrames--; return; }
        const mx = Math.max(-60, Math.min(60, e.movementX));
        const my = Math.max(-60, Math.min(60, e.movementY));
        if (Math.abs(mx) > 0 || Math.abs(my) > 0) lastLookAt.current = nowSec;

        if (arenaState.freeLookActive) {
          arenaState.freeLookYaw = THREE.MathUtils.clamp(arenaState.freeLookYaw - mx * sens, -2.8, 2.8);
          camOrbitYaw.current = THREE.MathUtils.clamp(camOrbitYaw.current - mx * sens * 1.05, -Math.PI, Math.PI);
        } else if (mounted.current && !arenaState.active) {
          camOrbitYaw.current -= mx * sens * 1.1;
          if (camOrbitYaw.current > Math.PI) camOrbitYaw.current -= Math.PI * 2;
          if (camOrbitYaw.current < -Math.PI) camOrbitYaw.current += Math.PI * 2;
        } else {
          yaw.current -= mx * sens;
          camOrbitYaw.current = 0;
        }
        arenaState.aimPitch = THREE.MathUtils.clamp(arenaState.aimPitch + my * sens * ySign, -0.62, 0.65);
        return;
      }

      arenaState.pointerLocked = false;
      if (e.buttons === 0 && dragging.current) {
        dragging.current = false;
      }
      if (!hasHoverPos) {
        hasHoverPos = true;
        lastMouseX.current = e.clientX;
        lastMouseY.current = e.clientY;
        return;
      }
      const dx = Math.max(-55, Math.min(55, e.clientX - lastMouseX.current));
      const dy = Math.max(-45, Math.min(45, e.clientY - lastMouseY.current));
      lastMouseX.current = e.clientX;
      lastMouseY.current = e.clientY;

      // While the mouse is still a pointer, only dragging turns the view. If the browser will not hand it over, moving is enough.
      const hover = mouseLook.refused && (e.target as HTMLElement)?.tagName === 'CANVAS' && !menuIsOpen();
      if (!dragging.current && !hover) return;
      lastLookAt.current = nowSec;

      if (mounted.current && !arenaState.active) {
        camOrbitYaw.current -= dx * sens * 1.45;
        if (camOrbitYaw.current > Math.PI) camOrbitYaw.current -= Math.PI * 2;
        if (camOrbitYaw.current < -Math.PI) camOrbitYaw.current += Math.PI * 2;
      } else {
        yaw.current -= dx * sens * 1.35;
        camOrbitYaw.current = 0;
      }
      arenaState.aimPitch = THREE.MathUtils.clamp(arenaState.aimPitch + dy * sens * 1.2 * ySign, -0.6, 0.62);
    };
    const onPointerLockChange = () => {
      arenaState.pointerLocked = !!document.pointerLockElement;
      hasHoverPos = false;
      if (document.pointerLockElement) skipLockFrames = 2;
    };
    document.addEventListener('pointerlockchange', onPointerLockChange);
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) mouseLook.forward = false;
      dragging.current = false;
    };
    const onContext = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'CANVAS') e.preventDefault();
    };
    const onKeyExtra = (e: KeyboardEvent) => {
      if (!activeRef.current || isTyping(e)) return;
      const lk = (e.key ?? '').toLowerCase();
      if (!lk) return;
      if (!e.repeat && /^(w|a|s|d|arrowup|arrowdown|arrowleft|arrowright)$/.test(lk) && !playerAct.frozen && !arenaState.buyMenuOpen && !arenaState.lootOpen && !viceState.missionBoardOpen) takeMouse();
      if (lk === 'u' && !arenaState.active) {
        prefs.mouseSteer = !prefs.mouseSteer;
        onToast(`Mouse Steering: ${prefs.mouseSteer ? 'on: the vehicle goes where you look' : 'off: the mouse only looks around'}`);
      }
      if (lk === 'alt') {
        e.preventDefault();
        arenaState.freeLookActive = true;
      }
    };
    const onKeyUpExtra = (e: KeyboardEvent) => {
      if ((e.key ?? '').toLowerCase() !== 'alt') return;
      arenaState.freeLookActive = false;
      // Back to looking ahead, or the vehicle would turn towards wherever the glance ended
      if (mounted.current) camOrbitYaw.current = 0;
    };
    const onTeleport = (e: Event) => {
      const { x, z, yaw: nextYaw, onFoot, parkBike } = (e as CustomEvent<{
        x: number;
        z: number;
        yaw?: number;
        onFoot?: boolean;
        parkBike?: { x: number; z: number; yaw: number };
      }>).detail;
      pos.current.set(x, 0.72, z);
      if (parkBike) {
        syncParkedBike(parkBike.x, parkBike.z, parkBike.yaw);
        if (!mounted.current || drive.car || onFoot) agents.add(parked);
      }
      if (onFoot) {
        drive.car = null;
        setCarLook(null);
        playerAct.driving = false;
        mounted.current = false;
        ride.mounted = false;
        agents.add(parked);
      }
      speed.current = 0;
      ride.bike.v = 0;
      floorY.current = 0;
      jumpY.current = 0;
      jumpVel.current = 0;
      parachuteStarted.current = false;
      parachuteDone.current = false;
      pochinkiState.playerCtrl.snapToGround(pochinkiState.activeHouses, x, z);
      camOrbitYaw.current = 0;
      if (typeof nextYaw === 'number') {
        yaw.current = nextYaw;
        charHeading.current = nextYaw;
      }
      arenaState.aimPitch = 0;
      hasHoverPos = false;
    };
    const onTouchLook = (e: Event) => {
      if (!activeRef.current) return;
      const { dx, dy } = (e as CustomEvent<{ dx: number; dy: number }>).detail;
      const ySign = arenaState.invertY ? 1 : -1;
      const sens = 0.0042 * arenaState.sensitivity * (arenaState.ads ? 0.55 : 1) * prefs.touchSens * lookFactor();
      lastLookAt.current = performance.now() / 1000;
      if (arenaState.freeLookActive) {
        arenaState.freeLookYaw = THREE.MathUtils.clamp(arenaState.freeLookYaw - dx * sens, -2.8, 2.8);
        camOrbitYaw.current = THREE.MathUtils.clamp(camOrbitYaw.current - dx * sens, -Math.PI, Math.PI);
      } else if (mounted.current && !arenaState.active) {
        camOrbitYaw.current -= dx * sens * 1.15;
        if (camOrbitYaw.current > Math.PI) camOrbitYaw.current -= Math.PI * 2;
        if (camOrbitYaw.current < -Math.PI) camOrbitYaw.current += Math.PI * 2;
      } else {
        yaw.current -= dx * sens;
      }
      arenaState.aimPitch = THREE.MathUtils.clamp(arenaState.aimPitch + dy * sens * ySign, -0.55, 0.58);
    };
    window.addEventListener('empire:teleport', onTeleport);
    window.addEventListener('empire:touch-look', onTouchLook);
    window.addEventListener('keydown', down, { passive: false });
    window.addEventListener('keydown', onKeyExtra, { passive: false });
    window.addEventListener('keyup', up);
    window.addEventListener('keyup', onKeyUpExtra);
    window.addEventListener('blur', releaseAll);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('contextmenu', onContext);
    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('empire:teleport', onTeleport);
      window.removeEventListener('empire:touch-look', onTouchLook);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keydown', onKeyExtra);
      window.removeEventListener('keyup', up);
      window.removeEventListener('keyup', onKeyUpExtra);
      window.removeEventListener('blur', releaseAll);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('contextmenu', onContext);
    };
  }, [onAttack, onBuy, onRefuel, onShakeHands, onToast, onToggleHome]);

  useFrame((state, rawDt) => {
    const body = bodyRef.current;
    const dt = Math.min(rawDt, 0.05);
    const k = keys.current;
    if (waveRef.current > 0) waveRef.current = Math.max(0, waveRef.current - dt);
    if (attackTimer.current > 0) {
      attackTimer.current = Math.max(0, attackTimer.current - dt);
      if (attackTimer.current === 0) attackRef.current = '';
    }
    const frozen = viceState.bustedActive || viceState.wastedActive || playerAct.frozen;
    const go = frozen ? 0 : (k['w'] || k['arrowup'] || (mouseLook.forward && !arenaState.active) ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0) + (mounted.current ? 0 : touch.y);
    const tilt = gyroLook(arenaScope(), camera instanceof THREE.PerspectiveCamera ? camera.fov / 56 : 1);
    if (tilt && activeRef.current && !frozen && !arenaState.buyMenuOpen && !arenaState.lootOpen) {
      if (!mounted.current || arenaState.active) yaw.current += tilt.yaw;
      // While the phone is the steering wheel it must not swing the view as well
      else if (!prefs.gyroSteer) { camOrbitYaw.current = Math.atan2(Math.sin(camOrbitYaw.current + tilt.yaw), Math.cos(camOrbitYaw.current + tilt.yaw)); lastLookAt.current = performance.now() / 1000; }
      if (!mounted.current || arenaState.active || !prefs.gyroSteer) arenaState.aimPitch = THREE.MathUtils.clamp(arenaState.aimPitch + tilt.pitch, -0.62, 0.65);
    }
    const wheelTilt = prefs.gyroSteer && mounted.current && !frozen && !arenaState.active ? gyroSteer() : 0;
    const keySteer = frozen ? 0 : THREE.MathUtils.clamp((k['a'] || k['arrowleft'] ? 1 : 0) - (k['d'] || k['arrowright'] ? 1 : 0) + touch.steer, -1, 1);
    // The vehicle turns towards where the mouse looks. [U] switches that off, Alt looks around without turning.
    const steer = keySteer !== 0
      ? keySteer
      : wheelTilt !== 0
      ? wheelTilt
      : (prefs.mouseSteer && !touch.on && mounted.current && !frozen && !arenaState.active && !arenaState.freeLookActive && ride.bike.v > 0.2 && Math.abs(camOrbitYaw.current) > 0.015)
        ? THREE.MathUtils.clamp(camOrbitYaw.current * 1.8, -1, 1)
        : 0;
    const { bike } = ride;
    const f = fall.current;
    // A place marked on the map: turn to face it, unless the player is already going somewhere
    if (travel.face !== null) {
      if (!activeRef.current || arenaState.active || (!frozen && (go !== 0 || steer !== 0))) travel.face = null;
      else if (!mounted.current || Math.abs(bike.v) < 1) {
        const left = wrapAngle(travel.face - yaw.current), part = 1 - Math.exp(-9 * dt);
        yaw.current += left * part;
        charHeading.current += wrapAngle(travel.face - charHeading.current) * part;
        camOrbitYaw.current *= 1 - part;
        if (Math.abs(left) < 0.01) travel.face = null;
      }
    }

    ride.wet = weatherMode === 'rain';
    ride.surface = surfaceAt(pos.current.x, pos.current.z);
    const env = { surface: ride.surface, wet: ride.wet, engineLevel, gripLevel };

    if (ride.down > 0) {
      // Fallen over: bike and rider slide to a stop, then get up again
      ride.down = Math.max(0, ride.down - dt);
      bike.v = Math.sign(bike.v) * Math.max(0, Math.abs(bike.v) - 5.2 * dt);
      bike.throttle = bike.skid = bike.yawRate = 0;
      bike.lean = bike.pitch = 0;
      bike.gear = 0;
      bike.rpm = THREE.MathUtils.lerp(bike.rpm, bike.engineOn ? 1000 : 0, dt * 4);
      ride.braking = false;
      if (ride.down === 0) onToast('Back on the bike. Take it steady.');
    } else if (mounted.current) {
      // W is a relaxed riding pace of about 55 km/h, Shift opens the throttle fully
      const throttle = go > 0 ? (k['shift'] ? 1 : THREE.MathUtils.clamp((15.6 - bike.v) * 0.5, 0.1, 0.75)) : 0;
      if (drive.car) stepCar(bike, { gas: throttle, brake: go < 0, hand: !!k[' '], steer }, ride.wet, dt, wheel.current);
      else stepBike(bike, { throttle, brake: go < 0, rearBrake: !!k[' '], steer }, env, dt);
      // Downhill pulls and uphill costs speed. Standing still, the rider keeps a foot on the brake.
      if (Math.abs(bike.v) > 0.3 && !ride.braking) {
        const pull = -9.81 * gradeAt(pos.current.x, pos.current.z, -Math.sin(yaw.current), -Math.cos(yaw.current)) * dt;
        bike.v = throttle || Math.sign(bike.v + pull) === Math.sign(bike.v) ? bike.v + pull : 0;
      }
      yaw.current += bike.yawRate * dt;
      ride.braking = go < 0 || !!k[' '];

      // Holding a locked rear wheel through a corner on a loose or wet road ends on the floor
      const loose = ride.wet || ride.surface === 'earth';
      f.slide = !drive.car && bike.skid > 0.6 && k[' '] && loose && Math.abs(bike.lean) > 0.12 && bike.v > 6 ? f.slide + dt : 0;
      if (f.slide > 0.7) {
        f.slide = 0;
        goDown(bike.lean, 8, 'The back wheel slid away on the loose surface');
      }

      // Signals cancel themselves once the turn is finished
      if (Math.abs(ride.indicator) === 1) {
        f.turned += bike.yawRate * dt;
        if (Math.abs(f.turned) > 0.8 && !steer) ride.indicator = 0;
      } else f.turned = 0;
    } else {
      stepBike(bike, { throttle: 0, brake: false, rearBrake: false, steer: 0 }, env, dt);
      ride.braking = false;
    }

    let nx = pos.current.x;
    let nz = pos.current.z;
    if (arenaState.active && mounted.current) {
      mounted.current = false;
      ride.mounted = false;
    }
    if (mounted.current && !arenaState.active) {
      speed.current = bike.v;
      nx = pos.current.x - Math.sin(yaw.current) * speed.current * dt;
      nz = pos.current.z - Math.cos(yaw.current) * speed.current * dt;
    } else {
      // TRUE PUBG/Classic Movement: acceleration/deceleration inertia, stance speed, holster sprint bonus, Jump/Vault!
      const holsterBoost = arenaState.active && arenaState.holstered ? 1.14 : 1.0;
      const stanceSpd = arenaState.stance === 'prone' ? 1.8 : arenaState.stance === 'crouch' ? 3.1 : arenaState.ads ? 3.2 : 5.0;
      if (k['shift'] || touch.run || mounted.current) playerAct.crouch = false;
      playerAct.air = jumpY.current > 0.06;
      const climbing = inArena ? 1 : THREE.MathUtils.clamp(1 - gradeAt(pos.current.x, pos.current.z, velXZ.current.vx / (Math.abs(speed.current) + 0.01), velXZ.current.vz / (Math.abs(speed.current) + 0.01)) * 1.4, 0.55, 1.12);
      const moveSpeed = climbing * (!inArena && playerAct.crouch ? 1.5 : ((k['shift'] || touch.run) && arenaState.stance === 'stand' && !arenaState.ads ? 7.6 : stanceSpd) * holsterBoost);
      const strafe = (k['d'] || k['arrowright'] ? 1 : 0) - (k['a'] || k['arrowleft'] ? 1 : 0) + (frozen ? 0 : touch.x);
      const fwdLen = Math.hypot(go, strafe);
      // Keys are all or nothing; a stick pushed half way walks slowly
      const fIn = go / Math.max(1, fwdLen);
      const sIn = strafe / Math.max(1, fwdLen);
      const fx = -Math.sin(yaw.current);
      const fz = -Math.cos(yaw.current);
      const rx = Math.cos(yaw.current);
      const rz = -Math.sin(yaw.current);
      const targetVx = (fx * fIn + rx * sIn) * moveSpeed;
      const targetVz = (fz * fIn + rz * sIn) * moveSpeed;
      const accelRate = fwdLen > 0 ? 11.5 : 14.5; // crisp counter-strafe stopping!
      velXZ.current.vx = THREE.MathUtils.lerp(velXZ.current.vx, targetVx, 1 - Math.exp(-accelRate * dt));
      velXZ.current.vz = THREE.MathUtils.lerp(velXZ.current.vz, targetVz, 1 - Math.exp(-accelRate * dt));
      speed.current = Math.hypot(velXZ.current.vx, velXZ.current.vz) * (fIn < 0 ? -1 : 1);
      nx = pos.current.x + velXZ.current.vx * dt;
      nz = pos.current.z + velXZ.current.vz * dt;
      const goal = playerAct.frozen ? playerAct.walkTo : null;
      if (goal) {
        // Walk up to the counter, then turn to face it
        const dx = goal.x - pos.current.x, dz = goal.z - pos.current.z, d = Math.hypot(dx, dz);
        const v = d > 0.04 ? Math.min(1.5, d / dt) : 0;
        velXZ.current.vx = d ? (dx / d) * v : 0;
        velXZ.current.vz = d ? (dz / d) * v : 0;
        speed.current = d > 0.06 ? 1.5 : 0;
        nx = pos.current.x + velXZ.current.vx * dt;
        nz = pos.current.z + velXZ.current.vz * dt;
        if (d <= 0.06) {
          const turn = (from: number) => from + Math.atan2(Math.sin(goal.yaw - from), Math.cos(goal.yaw - from)) * (1 - Math.exp(-9 * dt));
          yaw.current = turn(yaw.current);
          charHeading.current = turn(charHeading.current);
        }
      }

      // Window/Wall Dual-Raycast Vaulting + Single-Shot Grounded Jump (never flies while holding Space!)
      if (inArena) {
        const ctrl = pochinkiState.playerCtrl;
        const houses = pochinkiState.activeHouses;
        ctrl.requestStance(arenaState.stance, houses, pos.current.x, pos.current.z);
        arenaState.stance = ctrl.stance;
        arenaState.crouching = ctrl.stance !== 'stand';

        if (jumpQueued.current) {
          jumpQueued.current = false;
          if (ctrl.tryVault(houses, pos.current.x, pos.current.z, fx, fz)) {
            arenaState.stance = 'stand';
            arenaState.crouching = false;
          } else {
            ctrl.triggerJump();
          }
        }
        // Single-shot clean ground landing if phase is ever parachute (never re-bounces into the sky!)
        if (gameModeManager.phase === 'parachute' && !parachuteDone.current) {
          if (!parachuteStarted.current) {
            parachuteStarted.current = true;
            jumpY.current = 0;
          }
          parachuteDone.current = true;
          gameModeManager.phase = 'combat';
          ctrl.snapToGround(houses, pos.current.x, pos.current.z);
        }
        jumpY.current = 0;
        jumpVel.current = 0;
      } else {
        // Real on-foot single-shot Jumping in City / Vice City (never flies when holding Space!)
        if (!mounted.current && jumpQueued.current) {
          jumpQueued.current = false;
          if (jumpY.current <= 0.02 && jumpVel.current <= 0) {
            jumpVel.current = 5.6;
          }
        }
        if (!mounted.current && (jumpY.current > 0 || jumpVel.current > 0)) {
          jumpVel.current -= 16.5 * dt;
          jumpY.current = Math.max(0, jumpY.current + jumpVel.current * dt);
          if (jumpY.current === 0) jumpVel.current = 0;
        } else if (mounted.current) {
          jumpY.current = 0;
          jumpVel.current = 0;
        }
      }
    }
    const absMs = Math.abs(speed.current);

    f.tilt = THREE.MathUtils.damp(f.tilt, ride.down > 0.9 ? 1.32 * f.side : 0, ride.down > 0.9 ? 9 : 5, dt);
    // Road texture through the suspension: smooth on tarmac, rough on earth
    const rough = ride.surface === 'asphalt' ? 0.0012 : ride.surface === 'paving' ? 0.003 : 0.006;
    const bump = mounted.current && !ride.down
      ? (Math.sin(state.clock.elapsedTime * 41) + Math.sin(state.clock.elapsedTime * 67.3)) * Math.min(rough * 3, absMs * rough * 0.4) + (bike.engineOn ? Math.sin(state.clock.elapsedTime * 90) * 0.0008 : 0)
      : 0;
    const roll = mounted.current ? bike.lean + f.tilt : 0;
    const nod = mounted.current && !ride.down ? bike.pitch : 0;
    if (tiltRef.current) tiltRef.current.rotation.set(nod, 0, roll);
    if (tiltRef.current) tiltRef.current.position.y = -0.72 + bump;
    if (bikeTiltRef.current) {
      bikeTiltRef.current.rotation.set(nod, 0, mounted.current ? roll : 0.15);
      bikeTiltRef.current.position.y = -0.72 + bump;
    }

    const { minX, maxX, minZ, maxZ, doorX, doorHalfW } = HOME_BOUNDS;
    const wasInside = hasHome &&
      pos.current.x > minX && pos.current.x < maxX &&
      pos.current.z > minZ && pos.current.z < maxZ;

    /** Walls of the walk-in home: full-width doorway corridor, never traps player */
    const homeBlocks = (x: number, z: number) => {
      if (!hasHome) return false;
      const inDoorX = Math.abs(x - doorX) < doorHalfW + 0.05;
      const inDoorCorridor = inDoorX && z >= maxZ - 1.8 && z <= maxZ + 1.4;
      const wantInside = x > minX - 0.25 && x < maxX + 0.25 && z > minZ - 0.25 && z < maxZ + 0.25;
      if (mounted.current) {
        if (wantInside && inDoorCorridor && Math.abs(speed.current) > 0.3 && state.clock.elapsedTime - f.hitAt > 2.0) {
          f.hitAt = state.clock.elapsedTime;
          onToast('Press [F] to park outside before going in');
        }
        return wantInside;
      }
      // Full-width smooth passage through the open doorway (entering OR leaving)
      if (homeRef.current.doorOpen && inDoorCorridor) return false;
      // Always allow stepping outward if standing inside the doorway threshold
      if (inDoorX && pos.current.z >= maxZ - 1.2 && z >= pos.current.z) return false;
      if (!wasInside) return wantInside;
      if (floorY.current < 1.2) {
        return z < minZ + 0.45 || x < minX + 0.45 || x > maxX - 0.45 || z > maxZ - 0.35;
      }
      return floorY.current >= 2.2 && (x < minX + 0.4 || x > maxX - 0.4 || z < minZ + 0.4 || z > maxZ + 1.35);
    };
    // A step that leads out of a wall is always allowed, so nobody gets stuck.
    // On climbable valley monuments (e.g. Nyatapola stairs/terraces), use exact stair/plinth collision instead of the coarse box.
    const curMon = valleyMap && !inArena ? sampleMonumentFloor(pos.current.x, pos.current.z, floorY.current, mounted.current) : null;
    if (curMon?.blocked) {
      const out = stepOutOfMonument(pos.current.x, pos.current.z, true);
      if (out) { pos.current.x = nx = out.x; pos.current.z = nz = out.z; floorY.current = out.y; }
    }
    const stuck = inArena || curMon?.onClimbable
      ? false
      : (hitsBuilding(pos.current.x, pos.current.z, buildings, drive.car && mounted.current ? 0.85 : 0.55) || (valleyMap && hitsShop(pos.current.x, pos.current.z, 0.3)) || hitsMonument(pos.current.x, pos.current.z));
    const arenaWall = (x: number, z: number) =>
      inArena && (
        (arenaState.activeMapId === 'bhaktapur' && sampleTaumadhiFloor(x, z, floorY.current).blocked) ||
        (!pochinkiState.playerCtrl.vaulting && pochinkiState.playerCtrl.hitsSolid(pochinkiState.activeHouses, x, z)) ||
        (Math.hypot(x, z + 30) > 78 && arenaCoverHits(x, z, 0.48))
      );
    const buried = stuck && hitsBuilding(pos.current.x, pos.current.z, buildings, 0.05);
    const monumentOrBuildingBlocks = (x: number, z: number) => {
      if (inArena) return false;
      if (valleyMap) {
        const mon = sampleMonumentFloor(x, z, floorY.current, mounted.current, jumpY.current);
        if (mon.blocked) return true;
        if (mon.onClimbable || mon.inFootprint) return false;
      }
      // Too close to a wall: free to move off along it or away, but not through it
      if (stuck) return !buried && hitsBuilding(x, z, buildings, 0.05);
      if (valleyMap && hitsShop(x, z, 0.3)) return true;
      return hitsBuilding(x, z, buildings, drive.car && mounted.current ? 0.85 : 0.55) || (jumpY.current < 0.45 && hitsMonument(x, z));
    };
    const solid = (x: number, z: number) =>
      arenaWall(x, z) ||
      monumentOrBuildingBlocks(x, z) ||
      (!inArena && homeBlocks(x, z)) ||
      (valleyMap && (x < VALLEY_BOUNDS.minX || x > VALLEY_BOUNDS.maxX || z < VALLEY_BOUNDS.minZ || z > VALLEY_BOUNDS.maxZ));

    /** Injury and spectacle in proportion to how hard the hit was, in m/s */
    const impact = (force: number, what: string, fine = 0) => {
      const now = state.clock.elapsedTime;
      if (force < 2.2 || now - f.hitAt < 0.5) return;
      f.hitAt = now;
      soundEngine.crash(Math.min(1, force / 14));
      ride.shake = Math.min(1, force / 11);
      if (mounted.current && !ride.wet) ride.sparksAt = Math.round(Math.min(26, force * 2));
      const damage = Math.round(Math.pow(force - 2, 1.5) * 1.6);
      if (mounted.current && !drive.car && force > 6.5 && !ride.down) goDown(bike.lean || Math.random() - 0.5, damage, what, fine);
      else if (damage > 0 || fine) onCrash(damage, what, fine);
    };

    let mx = nx;
    let mz = nz;
    if (solid(nx, nz)) {
      // Find which way the wall faces from the open space around the point of contact
      let wx = 0;
      let wz = 0;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        if (!solid(nx + Math.cos(a) * 0.7, nz + Math.sin(a) * 0.7)) { wx += Math.cos(a); wz += Math.sin(a); }
      }
      const wl = Math.hypot(wx, wz);
      const vx = (nx - pos.current.x) / dt;
      const vz = (nz - pos.current.z) / dt;
      mx = pos.current.x;
      mz = pos.current.z;
      if (wl > 0.01) {
        wx /= wl;
        wz /= wl;
        const into = Math.max(0, -(vx * wx + vz * wz));
        const sx = vx + wx * into;
        const sz = vz + wz * into;
        const along = Math.hypot(sx, sz);
        // Scrape along the wall with what is left of the speed
        if (!solid(pos.current.x + sx * dt, pos.current.z + sz * dt)) {
          mx = pos.current.x + sx * dt;
          mz = pos.current.z + sz * dt;
        }
        if (mounted.current) {
          const keep = along * (1 - Math.min(0.9, into * 0.06));
          bike.v = into > along * 2.5 ? -Math.min(1.2, into * 0.12) : Math.sign(bike.v || 1) * keep;
          if (along > 1 && bike.v > 0) {
            const want = Math.atan2(-sx, -sz);
            yaw.current += Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) * Math.min(1, dt * 7);
          }
        }
        impact(mounted.current ? into : 0, 'You hit a wall');
      } else if (mounted.current) bike.v = 0;
    }

    // Other road users, people, cows and the parked bike
    // Test at the end of the bike that is leading, so the wheel does not sink into things
    const inCar = mounted.current && !!drive.car;
    const nose = mounted.current ? Math.sign(speed.current) * (inCar ? 1.05 : 0.55) : 0;
    const reach = inCar ? 0.72 : mounted.current ? 0.5 : 0.28;
    for (const a of agents) {
      if (a === playerAgent) continue;
      const dx = mx + nose * -Math.sin(yaw.current) - a.x;
      const dz = mz + nose * -Math.cos(yaw.current) - a.z;
      if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const along = dx * a.fx + dz * a.fz;
      const across = dx * a.fz - dz * a.fx;
      const px2 = a.halfLen + reach - Math.abs(along);
      const pz2 = a.halfWidth + reach - Math.abs(across);
      if (px2 <= 0 || pz2 <= 0) continue;
      // Push out through the nearest side
      const s1 = Math.sign(along) || 1;
      const s2 = Math.sign(across) || 1;
      const ox = px2 < pz2 ? a.fx * s1 : a.fz * s2;
      const oz = px2 < pz2 ? a.fz * s1 : -a.fx * s2;
      const depth = Math.min(px2, pz2);
      const pvx = -Math.sin(yaw.current) * speed.current;
      const pvz = -Math.cos(yaw.current) * speed.current;
      const force = Math.max(0, -((pvx - a.fx * a.v) * ox + (pvz - a.fz * a.v) * oz));
      const push = Math.min(depth, a.kind === 'person' ? Math.max(depth * 0.85, 4.2 * dt) : 3 * dt);
      if (!solid(mx + ox * push, mz + oz * push)) { mx += ox * push; mz += oz * push; }
      const person = a.kind === 'person';
      // Real crowd pushing physics: pushing into people resists movement, shoves them aside, bumps & speaks "Nadhakalna!"
      if (person && (force > 0.2 || depth > 0.04)) {
        const shoveForce = Math.max(1.15, force);
        a.onHit?.(-ox, -oz, mounted.current ? Math.max(2.2, force) : shoveForce);
        if (!mounted.current) {
          velXZ.current.vx *= 0.62;
          velXZ.current.vz *= 0.62;
        }
        const nowSec = performance.now() / 1000;
        if (nowSec - areaModeState.lastPushAt > 2.2) {
          areaModeState.lastPushAt = nowSec;
          soundEngine.bump(Math.min(1, shoveForce / 4));
          const cap = voiceChatEngine.speakCategory('bump', {
            dist: 1.5,
            maxRange: 45,
            priority: 'high',
            onSubtitle: onToast
          });
          if (!cap) {
            const line = NADHAKALNA_LINES[areaModeState.pushIdx++ % NADHAKALNA_LINES.length];
            onToast(`Local: "${line}"`);
          }
        }
      }
      if (force > 0.8) {
        if (mounted.current || force > 5) a.onHit?.(-ox, -oz, force);
        if (!mounted.current) {
          // On foot only what the other one brings can hurt you
          impact(Math.max(0, force - absMs), 'You were hit by traffic');
          continue;
        }
        bike.v *= person ? 0.55 : Math.max(0, 1 - force / (Math.abs(bike.v) + 0.5));
        impact(person ? force * 0.55 : force, person ? 'You knocked someone over' : a.v > 0.5 ? 'You collided with traffic' : 'You rode into something solid', person ? 100 : 0);
      }
    }
    pos.current.x = mx;
    pos.current.z = mz;

    Object.assign(ride, { x: mx, z: mz, yaw: yaw.current, mounted: mounted.current, headlight: headlightOn });
    Object.assign(playerAgent, {
      x: mx, z: mz, v: absMs, halfLen: mounted.current ? 1 : 0.3, halfWidth: mounted.current ? 0.4 : 0.3,
      fx: -Math.sin(yaw.current) * (speed.current < 0 ? -1 : 1), fz: -Math.cos(yaw.current) * (speed.current < 0 ? -1 : 1)
    });

    playerMotion.x = pos.current.x;
    playerMotion.y = floorY.current + 0.72;
    playerMotion.z = pos.current.z;
    playerMotion.vx = -Math.sin(yaw.current) * speed.current;
    playerMotion.vz = -Math.cos(yaw.current) * speed.current;
    playerMotion.speed = speed.current;
    playerMotion.mounted = mounted.current;

    // Smooth elevation tracking: Pochinki multi-story houses/stairs/rooftops/vaults in Arena, Newari Home in City!
    if (inArena) {
      const ctrl = pochinkiState.playerCtrl;
      const tauFloor = arenaState.activeMapId === 'bhaktapur' ? sampleTaumadhiFloor(pos.current.x, pos.current.z, ctrl.footY) : null;
      const minFloor = tauFloor?.onClimbable ? tauFloor.floorY : 0;
      const pOut = ctrl.step(
        dt,
        pochinkiState.activeHouses,
        pos.current,
        Math.abs(speed.current),
        !!k['shift'] && arenaState.stance === 'stand',
        arenaState.lean,
        arenaState.freeLookActive,
        false,
        minFloor
      );
      pos.current.x = pOut.x;
      pos.current.z = pOut.z;
      floorY.current = pOut.footY;
      // Keep camera eye height exact (Stand 1.75m, Crouch 1.05m, Prone 0.45m above current floor/stair/roof!)
      pos.current.y = floorY.current + pOut.eyeHeight - 0.96;
    } else {
      const monFloor = valleyMap && !mounted.current ? sampleMonumentFloor(pos.current.x, pos.current.z, floorY.current, false) : null;
      const targetFloor = mounted.current ? 0 : Math.max(getFloorHeight(pos.current.x, pos.current.z, floorY.current), monFloor?.onClimbable ? monFloor.floorY : 0);
      const cityCrouchDrop = 0;
      const sitDrop = (sitting.current && !mounted.current ? -0.44 : 0) + cityCrouchDrop;
      const snapRate = targetFloor > floorY.current ? 28 : 16;
      floorY.current = THREE.MathUtils.lerp(floorY.current, targetFloor, 1 - Math.exp(-snapRate * dt));
      pos.current.y = THREE.MathUtils.lerp(pos.current.y, floorY.current + 0.72 + sitDrop + (mounted.current ? 0 : jumpY.current), 1 - Math.exp(-22 * dt));
    }

    // Endless open-world riding (no hard circular invisible wall!)
    if (visualRef.current) {
      visualRef.current.position.copy(pos.current);
      // In Battle Arena 3P keep soldier boots locked to floorY (never sink underground when crouching!)
      if (inArena) visualRef.current.position.y = floorY.current + 0.72;
      if (mounted.current || inArena) {
        // In battle the soldier always faces the aim; the legs turn to the direction of travel on their own
        charHeading.current = yaw.current;
      } else {
        const mvLen = Math.hypot(velXZ.current.vx, velXZ.current.vz);
        if (mvLen > 0.35) {
          const targetH = Math.atan2(-velXZ.current.vx, -velXZ.current.vz);
          const diff = Math.atan2(Math.sin(targetH - charHeading.current), Math.cos(targetH - charHeading.current));
          charHeading.current += diff * (1 - Math.exp(-13 * dt));
        }
      }
      visualRef.current.rotation.y = charHeading.current;
    }
    if (visualRef.current) visualRef.current.visible = !inCar && !(inArena && arenaState.fpv);
    if (bikeRef.current) {
      const onBike = mounted.current && !inCar;
      if (onBike) bikeRef.current.position.copy(pos.current);
      else bikeRef.current.position.set(parked.x, 0.72, parked.z);
      bikeRef.current.rotation.y = onBike ? yaw.current : parked.yaw;
    }
    if (carRef.current) {
      carRef.current.visible = inCar;
      carRef.current.position.set(pos.current.x, 0, pos.current.z);
      carRef.current.rotation.set(0, yaw.current + Math.PI, 0);
      carRef.current.rotateX(-bike.pitch * 1.4);
      carRef.current.rotateZ(-bike.lean);
    }
    if (beamRef.current) {
      const from = inCar ? pos.current : bikeRef.current!.position;
      const by = inCar ? yaw.current : bikeRef.current!.rotation.y;
      beamRef.current.position.set(from.x, 0.72, from.z);
      beamRef.current.rotation.y = by;
      beamRef.current.updateMatrixWorld();
    }
    focus.current.x = pos.current.x;
    focus.current.z = pos.current.z;
    if (body) {
      tmpEuler.current.set(0, yaw.current, 0);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      body.setNextKinematicTranslation(pos.current);
      body.setNextKinematicRotation(tmpQuat.current);
    }

    const kmh = Math.round(absMs * 3.6);
    soundEngine.update({ bike, mounted: mounted.current, rain: ride.wet, braking: ride.braking, kind: mounted.current ? drive.car?.kind ?? 'bullet' : 'bullet' });

    // Roll wheels forward cleanly around local X axis
    if (mounted.current) {
      const spin = (speed.current * dt) / 0.333;
      if (frontWheelRef.current) frontWheelRef.current.rotation.x -= spin;
      // A locked rear wheel stops turning, which is what leaves the mark
      if (rearWheelRef.current && !(k[' '] && bike.skid > 0.2)) rearWheelRef.current.rotation.x -= spin;
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = arenaState.active && arenaState.ads
        ? 34
        : mounted.current
          ? prefs.fov + Math.min(10, absMs * 0.42)
          : prefs.fov - 2;
      const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * (arenaState.ads ? 12 : 4));
      // The further away drawing starts, the less distant walls flicker through each other
      const near = cameraMode === 'fpv' || inArena ? 0.05 : 0.2;
      if (Math.abs(nextFov - camera.fov) > 0.04 || camera.near !== near) {
        camera.fov = nextFov;
        camera.near = near;
        camera.updateProjectionMatrix();
      }
    }

    const px = pos.current.x;
    const py = pos.current.y;
    const pz = pos.current.z;

    if (playerAct.shot) {
      const c = playerAct.shot, k = 1 - Math.exp(-4.5 * dt);
      camera.position.lerp(new THREE.Vector3(c.x, c.y, c.z), k);
      camLookAt.current.lerp(new THREE.Vector3(c.lx, c.ly, c.lz), k);
      camera.lookAt(camLookAt.current);
    } else if (!activeRef.current) {
      const a = 0.35 + Math.sin(state.clock.elapsedTime * 0.25) * 0.1;
      camera.position.set(px + Math.sin(a) * 3.4, 1.05, pz - Math.cos(a) * 3.4);
      // Look past the bike so it sits to the right of the lobby panel
      camLookAt.current.set(px + Math.cos(a) * 1.25, 1.0, pz + Math.sin(a) * 1.25);
      camera.lookAt(camLookAt.current);
    } else if (cameraMode === 'fpv' || (inArena && arenaState.fpv)) {
      leanSmooth.current = THREE.MathUtils.lerp(leanSmooth.current, arenaState.lean, 1 - Math.exp(-14 * dt));
      if (!arenaState.freeLookActive) arenaState.freeLookYaw = THREE.MathUtils.lerp(arenaState.freeLookYaw, 0, 1 - Math.exp(-12 * dt));
      const lookYaw = yaw.current + arenaState.freeLookYaw;
      const leanOff = leanSmooth.current * 0.42;
      tmpEye.current.set(
        px + Math.cos(yaw.current) * leanOff,
        py + 0.96,
        pz - Math.sin(yaw.current) * leanOff
      );
      tmpLook.current.set(
        tmpEye.current.x - Math.sin(lookYaw) * 20,
        tmpEye.current.y + Math.sin(arenaState.aimPitch) * 20,
        tmpEye.current.z - Math.cos(lookYaw) * 20
      );
      camera.position.copy(tmpEye.current);
      camera.lookAt(tmpLook.current);
      camera.rotation.z -= leanSmooth.current * 0.12;
    } else {
      // Gently auto-recenter mouse orbit camera behind bike ONLY after 2.2s idle while driving forward;
      // on foot keep camera aligned directly with player yaw so W always walks forward where you look!
      const lookIdleSec = performance.now() / 1000 - lastLookAt.current;
      if (!arenaState.freeLookActive && (!mounted.current || arenaState.active)) {
        camOrbitYaw.current = THREE.MathUtils.lerp(camOrbitYaw.current, 0, 1 - Math.exp(-10 * dt));
      } else if (prefs.mouseSteer && !touch.on && mounted.current && !arenaState.freeLookActive) {
        // The view stays put while the vehicle comes round to it; steering with the keys brings the view along
        if (keySteer) camOrbitYaw.current *= Math.exp(-3.5 * dt);
        else if (bike.v > 0.2) camOrbitYaw.current -= THREE.MathUtils.clamp(bike.yawRate * dt, -Math.abs(camOrbitYaw.current), Math.abs(camOrbitYaw.current));
      } else if (!dragging.current && !arenaState.freeLookActive && mounted.current && go > 0 && Math.abs(speed.current) > 3.0 && lookIdleSec > 2.2) {
        camOrbitYaw.current = THREE.MathUtils.lerp(camOrbitYaw.current, 0, 1 - Math.exp(-2.4 * dt));
      }
      const baseDist = wasInside ? 2.0 : inCar ? (cameraMode === 'close' ? 5 : 6.9) : arenaState.active ? (arenaState.ads ? 2.05 : 3.55) : cameraMode === 'close' ? 3.3 : 5.4;
      // An upright phone sees only a narrow strip: stand further back and closer behind the soldier, or he leaves the picture
      const aspect = camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1.6;
      const narrow = THREE.MathUtils.clamp((1.2 - aspect) / 0.7, 0, 1);
      const wantDist = wasInside ? 2.0 : baseDist * (arenaState.active ? 1 + narrow * 0.35 : camZoom.current);
      const wantHeight = wasInside ? 0.68 : arenaState.active ? (arenaState.stance === 'prone' ? 0.55 : arenaState.crouching ? 0.88 : 1.18) : inCar ? 1.75 : cameraMode === 'close' ? 1.05 : 1.55;
      const ease = arm.current;
      ease.dist = inArena ? THREE.MathUtils.damp(ease.dist, wantDist, 14, dt) : wantDist;
      ease.height = inArena ? THREE.MathUtils.damp(ease.height, wantHeight, 14, dt) : wantHeight;
      const { dist, height } = ease;
      const viewYaw = yaw.current + camOrbitYaw.current;
      // True spherical orbit pitch so moving mouse UP/DOWN arcs cleanly over or under the rider!
      const pitchRad = THREE.MathUtils.clamp(arenaState.aimPitch, -0.52, 0.56);
      const horizDist = Math.max(1.1, Math.cos(pitchRad * 0.85) * dist);
      const orbitY = py + height - Math.sin(pitchRad * 0.9) * dist * 0.72;
      let camDist = horizDist;
      // Camera wall-collision pullback so nearby buildings NEVER clip black across the viewport (City AND 3P Arena!)
      if (!wasInside && (inArena || buildings.length > 0)) {
        const dirX = Math.sin(viewYaw);
        const dirZ = Math.cos(viewYaw);
        for (let step = 1; step <= 8; step++) {
          const dTest = (step / 8) * horizDist;
          const tx = px + dirX * dTest;
          const tz = pz + dirZ * dTest;
          const blocked = inArena
            ? ((arenaState.activeMapId === 'bhaktapur' && sampleTaumadhiFloor(tx, tz, floorY.current).blocked) || pochinkiState.playerCtrl.hitsSolid(pochinkiState.activeHouses, tx, tz) || (Math.hypot(tx, tz + 30) > 78 && arenaCoverHits(tx, tz, 0.28)))
            : (hitsBuilding(tx, tz, buildings, 0.45) || (valleyMap && hitsShop(tx, tz, 0.35)));
          if (blocked) {
            camDist = Math.max(inCar ? 4.6 : 0.85, ((step - 1) / 8) * horizDist);
            break;
          }
        }
      }
      // Comes in fast when a wall is behind, goes back out gently
      ease.reach = inArena ? THREE.MathUtils.damp(ease.reach, camDist, camDist < ease.reach ? 28 : 7, dt) : camDist;
      camDist = ease.reach;
      const shoulder = arenaState.active ? 0.68 - narrow * 0.3 : 0;
      tmpDesired.current.set(
        px + Math.sin(viewYaw) * camDist + Math.cos(viewYaw) * shoulder,
        Math.max(floorY.current + 0.55, orbitY),
        pz + Math.cos(viewYaw) * camDist - Math.sin(viewYaw) * shoulder
      );
      // Uphill behind the player the ground is higher than where they stand
      if (!inArena) tmpDesired.current.y = Math.max(tmpDesired.current.y, liftAt(tmpDesired.current.x, tmpDesired.current.z) + 0.55);
      if (wasInside) {
        // Keep indoor camera strictly inside the Newari Home walls & below the ceiling
        tmpDesired.current.x = THREE.MathUtils.clamp(tmpDesired.current.x, HOME_BOUNDS.minX + 0.55, HOME_BOUNDS.maxX - 0.55);
        tmpDesired.current.z = THREE.MathUtils.clamp(tmpDesired.current.z, HOME_BOUNDS.minZ + 0.55, HOME_BOUNDS.maxZ - 0.55);
        const ceilY = floorY.current > 2.0 ? HOME_BOUNDS.floorH + 2.6 : HOME_BOUNDS.floorH - 0.45;
        tmpDesired.current.y = Math.min(tmpDesired.current.y, ceilY);
      }
      // Chasing the soldier with a lag that depends on frame time makes them shake on screen, so in battle the camera is fixed to them
      if (inArena) camera.position.copy(tmpDesired.current);
      else {
        // First exactly as far as the player moved, then ease towards its place: no trembling at speed
        const mvx = px - lastCam.current.x, mvz = pz - lastCam.current.z;
        if (Math.hypot(mvx, mvz) < 2) { camera.position.x += mvx; camera.position.z += mvz; camLookAt.current.x += mvx; camLookAt.current.z += mvz; }
        camera.position.lerp(tmpDesired.current, 1 - Math.exp(-15 * dt));
      }
      const lookAheadY = Math.sin(pitchRad) * (arenaState.active ? 16 : 3.2);
      if (arenaState.active) {
        tmpLook.current.set(
          px - Math.sin(viewYaw) * 18 + Math.cos(viewYaw) * shoulder,
          py + 0.94 + lookAheadY,
          pz - Math.cos(viewYaw) * 18 - Math.sin(viewYaw) * shoulder
        );
      } else {
        tmpLook.current.set(px - Math.sin(viewYaw) * (mounted.current ? 1.8 : 0.9), py + (wasInside ? 0.52 : 0.72) + lookAheadY * 0.35, pz - Math.cos(viewYaw) * (mounted.current ? 1.8 : 0.9));
      }
      if (inArena) camLookAt.current.copy(tmpLook.current);
      else camLookAt.current.lerp(tmpLook.current, 1 - Math.exp(-16 * dt));
      camera.lookAt(camLookAt.current);
    }

    lastCam.current.x = px;
    lastCam.current.z = pz;
    if (activeRef.current && (ride.shake > 0.01 || absMs > 14)) {
      ride.shake *= Math.exp(-4.5 * dt);
      const amp = calm.current ? 0 : ride.shake * 0.16 + (mounted.current ? Math.max(0, absMs - 14) * 0.0006 : 0);
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp;
    }

    if (spotRef.current) {
      const from = beamRef.current!;
      const by = from.rotation.y;
      spotRef.current.target.position.set(from.position.x - Math.sin(by) * 16, 0.2, from.position.z - Math.cos(by) * 16);
      spotRef.current.target.updateMatrixWorld();
    }

    if (activeRef.current && state.clock.elapsedTime - lastReport.current > 0.08) {
      lastReport.current = state.clock.elapsedTime;
      let nearest = LANDMARKS[0];
      let minD = Infinity;
      const visiblePins: LandmarkPin[] = [];

      if (hasHome) {
        for (const lm of LANDMARKS) {
          const d = Math.hypot(px - lm.x, pz - lm.z);
          // The player's own pin is not the name of a neighbourhood
          if (d < minD && lm.id !== 'pin') { minD = d; nearest = lm; }
          if (d > 7 && d < 180) {
            projVec.current.set(lm.x, lm.kind === 'home' ? 8.5 : 10.5, lm.z).project(camera);
            if (projVec.current.z < 1) {
              const sx = (projVec.current.x * 0.5 + 0.5) * size.width;
              const sy = (-projVec.current.y * 0.5 + 0.5) * size.height;
              if (sx > 20 && sx < size.width - 20 && sy > 20 && sy < size.height - 20) {
                visiblePins.push({ id: lm.id, name: lm.name, sx, sy, dist: Math.round(d) });
              }
            }
          }
        }
      }

      const targetLm = LANDMARKS.find((l) => l.id === targetId) || LANDMARKS[1];
      const targetDist = Math.round(Math.hypot(targetLm.x - px, targetLm.z - pz));
      const worldAngle = Math.atan2(-(targetLm.x - px), -(targetLm.z - pz));
      const relAngle = THREE.MathUtils.radToDeg(yaw.current - worldAngle);
      const hit = getNearestInteract(px, floorY.current, pz, homeRef.current);

      // Declutter overlapping pins so labels never stack on top of each other
      visiblePins.sort((a, b) => (a.id === targetId ? -1 : b.id === targetId ? 1 : a.dist - b.dist));
      const decluttered: LandmarkPin[] = [];
      for (const pin of visiblePins) {
        if (decluttered.length >= 4) break;
        const overlaps = decluttered.some(
          (kept) => Math.abs(kept.sx - pin.sx) < 145 && Math.abs(kept.sy - pin.sy) < 46
        );
        if (!overlaps) decluttered.push(pin);
      }

      onPins(decluttered);
      onTelemetry({
        speedKmh: kmh,
        rpm: mounted.current ? Math.round(bike.rpm) : 0,
        gear: mounted.current ? bike.gear : 0,
        fuel: Math.round(bike.fuel * 10) / 10,
        engineOn: bike.engineOn,
        indicator: mounted.current ? ride.indicator : 0,
        mounted: mounted.current,
        floorY: floorY.current,
        playerX: px,
        playerZ: pz,
        playerYaw: yaw.current,
        areaName: wasInside ? (floorY.current > 2 ? 'Newari Home · 2nd Floor' : 'Newari Home · Living Room') : valleyMap && minD > 90 ? placeAt(px, pz) : nearest.name,
        nearTempleFast: minD < 28 && kmh > 32 && nearest.kind === 'temple',
        targetDist,
        targetBearingDeg: relAngle,
        prompt: hit.prompt
      });
    }
  });

  return (
    <>
      <RigidBody ref={bodyRef} type="kinematicPosition" position={[0, 0.72, 8]} colliders={false}>
        {/* Soft night/Vice City rim bounce so rider & bike stay legible instead of pure black silhouettes */}
        {dark > 0.25 && !inArena && <LampSpot position={[0, 1.8, -1.8]} color="#ffeedd" intensity={6.5} distance={8} />}
        <CuboidCollider args={[0.45, 0.72, 1.05]} />
      </RigidBody>
      {/* One headlamp, which goes with whatever is being driven */}
      <group ref={beamRef}>
        <spotLight ref={spotRef} position={[0, 0.45, -1.0]} intensity={headlightOn ? 90 : 0} distance={45} angle={Math.PI / 5} penumbra={0.5} color="#fff1c4" />
      </group>
      <group ref={carRef} visible={false}>{carLook && <CarBody look={carLook} />}</group>
      {/* Both groups lean about the point where the tyres touch the road */}
      <group ref={bikeRef} position={[parked.x, 0.72, parked.z]} visible={!inArena}>
        <group ref={bikeTiltRef} position={[0, -0.72, 0]}>
          <group position={[0, 0.72, 0]}>

          {/* Detailed Bullet 350 Motorcycle (modular src/models/Vehicles.tsx) */}
            <BulletMotorcycle frontWheelRef={frontWheelRef} rearWheelRef={rearWheelRef} paint={bikeColor} />
            <BikeLights on={headlightOn} haze={weatherMode === 'clear' ? dark * 0.12 : 0.06 + dark * 0.2} />
          </group>
        </group>
      </group>
      <group ref={visualRef} position={[ride.x, 0.72, ride.z]} visible={!(inArena && arenaState.fpv)}>
        <group ref={tiltRef} position={[0, -0.72, 0]}>
          <group position={[0, 0.72, 0]}>

          {/* Rigged tactical Soldier in Battle Arena 3P view; Everyday Nepali Rider in City modes */}
          <Suspense fallback={null}>
            {inArena ? (
              <group position={[0, -0.72, 0]} rotation={[0, Math.PI, 0]}>
                <SoldierFigure
                  team={arenaState.team === 'bravo' ? 'bravo' : 'alpha'}
                  live={() => ({
                    speed: Math.abs(speed.current),
                    drift: wrapAngle(Math.atan2(velXZ.current.vx, velXZ.current.vz) - yaw.current - Math.PI),
                    pitch: arenaState.aimPitch * 0.85,
                    // Only a sprint lowers the rifle, and firing brings it straight back up
                    aiming: arenaState.ads || Math.abs(speed.current) < 6.2 || performance.now() / 1000 - arenaState.shotFlashAt < 0.35,
                    crouching: arenaState.crouching,
                    lean: arenaState.lean,
                    reloading: arenaState.reloading,
                    stunned: arenaState.flashBlindSec > 0
                  })}
                />
              </group>
            ) : (
              <NepaliRider isPlayer color={color} speedRef={speed} mountedRef={mounted} waveRef={waveRef} attackRef={attackRef} />
            )}
          </Suspense>
          </group>
        </group>
      </group>
    </>
  );
});
