import { memo, Suspense, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CuboidCollider, RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { arenaCoverHits, arenaState } from '../utils/arenaState';
import { gameModeManager } from '../utils/gameModeManager';
import { viceState } from '../utils/viceState';
import { emitActionImpulse, playerMotion } from '../utils/physicsEvents';
import { FUEL_PRICE, getFloorHeight, HOME_BOUNDS, LANDMARKS, SOCIAL_SPOTS } from '../data/kathmandu';
import { stepBike, TANK_LITRES } from '../utils/bikeSim';
import { hitsBuilding, hitsMonument } from '../utils/collision';
import { Agent, agents, playerAgent, ride } from '../utils/rideState';
import { surfaceAt } from '../utils/streets';
import { NepaliRider } from '../models/Characters';
import { BulletMotorcycle } from '../models/Vehicles';
import { BikeLights } from './RideEffects';
import { getCityServicePrompt } from './CityServices';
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

function getNearestInteract(px: number, py: number, pz: number, homeState: HomeState) {
  const { doorX, doorZ, winLeft, winRight, winUp } = HOME_BOUNDS;
  const dist = (x: number, y: number, z: number) => Math.hypot(x - px, (y - py) * 1.2, z - pz);
  const { bike, pump, mounted } = ride;

  if (pump && dist(pump.x, 0, pump.z) < 4.6) {
    if (!mounted) return { id: '', prompt: '' };
    if (bike.fuel > TANK_LITRES - 0.2) return { id: 'full', prompt: '' };
    if (Math.abs(bike.v) < 1) return { id: 'refuel', prompt: `[F] Fill up petrol (NPR ${FUEL_PRICE} per litre)` };
  }
  if (mounted && !bike.engineOn && bike.fuel > 0) return { id: 'engine', prompt: '[I] Start the engine' };
  if (!mounted && py < 0.3 && dist(parked.x, 0, parked.z) < MOUNT_REACH) return { id: 'bike', prompt: '[E] Get on your Bullet' };

  if (dist(doorX, 0, doorZ) < 2.8) {
    return { id: 'door', prompt: `[F] ${homeState.doorOpen ? 'Close' : 'Open'} Front Door` };
  }
  if (dist(winLeft.x, winLeft.y - 1, winLeft.z) < 2.4) {
    return { id: 'winLeft', prompt: `[F] ${homeState.winLeftOpen ? 'Close' : 'Open'} Left Window` };
  }
  if (dist(winRight.x, winRight.y - 1, winRight.z) < 2.4) {
    return { id: 'winRight', prompt: `[F] ${homeState.winRightOpen ? 'Close' : 'Open'} Right Window` };
  }
  if (py > 2.2 && dist(winUp.x, winUp.y - 1, winUp.z) < 2.8) {
    return { id: 'winUp', prompt: `[F] ${homeState.winUpOpen ? 'Close' : 'Open'} Balcony Window` };
  }
  if (dist(SOCIAL_SPOTS.shopkeeper.x, 0, SOCIAL_SPOTS.shopkeeper.z + 1.2) < 3.0) {
    return { id: 'buyChiya', prompt: '[F] Buy Hot Chiya (NPR 40) · [G] Buy Momo (NPR 120)' };
  }
  if (dist(SOCIAL_SPOTS.localFriend.x, 0, SOCIAL_SPOTS.localFriend.z) < 2.8) {
    return { id: 'greetFriend', prompt: '[F] Shake Hands / Greet Suman' };
  }
  if (dist(SOCIAL_SPOTS.localGuest.x, 0, SOCIAL_SPOTS.localGuest.z) < 2.8) {
    return { id: 'greetGuest', prompt: '[F] Shake Hands / Greet Rina' };
  }
  if (py < 1.5 && dist(SOCIAL_SPOTS.hostInside.x, 0, SOCIAL_SPOTS.hostInside.z) < 3.0) {
    return { id: 'greetHost', prompt: '[F] Sit with Aama & Have Coffee · [G] Talk' };
  }
  const cityPrompt = getCityServicePrompt(px, pz);
  if (cityPrompt) return { id: 'cityService', prompt: cityPrompt };
  return { id: '', prompt: '' };
}

/** The bike when nobody is on it. Other road users treat it as an obstacle. */
const parked: Agent & { yaw: number } = { kind: 'vehicle', x: 0, z: 8, fx: 0, fz: -1, v: 0, halfLen: 0.95, halfWidth: 0.3, yaw: 0 };
const MOUNT_REACH = 2.3;
const SPAWN = { x: 0, z: 8 };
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
  const camLookAt = useRef(new THREE.Vector3(0, 1.4, 8));

  const { camera, size } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const mounted = useRef(true);
  const pos = useRef(new THREE.Vector3(0, 0.72, 8));
  const floorY = useRef(0);
  const speed = useRef(0);
  const yaw = useRef(0);
  const fall = useRef({ side: 1, tilt: 0, slide: 0, hitAt: -9, turned: 0 });
  const waveRef = useRef(0);
  const attackRef = useRef<'' | 'punch' | 'kick'>('');
  const attackTimer = useRef(0);
  const sitting = useRef(false);
  const camOrbitYaw = useRef(0);
  const camZoom = useRef(1.0); // Mouse wheel zoom multiplier (0.55x..1.9x)
  const lastLookAt = useRef(0); // Idle grace timestamp before auto-recentering behind bike
  const mouseSteer = useRef(false); // [U] toggles steering bike toward mouse heading
  const dragging = useRef(false);
  const dragButton = useRef(0);
  const lastMouseX = useRef(0);
  const jumpY = useRef(0);
  const jumpVel = useRef(0);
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
    return () => { agents.delete(parked); };
  }, []);

  const respawn = useRef(() => {});
  respawn.current = () => {
    pos.current.set(SPAWN.x, 0.72, SPAWN.z);
    Object.assign(ride.bike, { v: 0, yawRate: 0, lean: 0, pitch: 0, skid: 0, gear: 0, engineOn: ride.bike.fuel > 0 });
    Object.assign(ride, { mounted: true, down: 0, shake: 0, indicator: 0 });
    fall.current.tilt = 0;
    mounted.current = true;
    speed.current = yaw.current = floorY.current = 0;
    agents.delete(parked);
  };
  useEffect(() => { if (respawnKey) respawn.current(); }, [respawnKey]);
  // A new city may have a house where the rider or the parked bike was standing
  useEffect(() => {
    const inside = (x: number, z: number) => hitsBuilding(x, z, buildings, 0.6);
    if (inside(pos.current.x, pos.current.z) || (!mounted.current && inside(parked.x, parked.z))) respawn.current();
  }, [buildings]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!activeRef.current || isTyping(e)) return;
      soundEngine.init();
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      keys.current[k] = true;

      if (k === 'e') {
        if (floorY.current > 0.3) {
          onToast('Walk back downstairs to mount your motorcycle');
          return;
        }
        if (mounted.current) {
          if (ride.down) return;
          if (Math.abs(ride.bike.v) > 1.5) {
            onToast('Stop before you get off');
            return;
          }
          mounted.current = false;
          Object.assign(ride.bike, { v: 0, yawRate: 0, skid: 0, throttle: 0, gear: 0 });
          Object.assign(parked, { x: pos.current.x, z: pos.current.z, yaw: yaw.current, fx: -Math.sin(yaw.current), fz: -Math.cos(yaw.current) });
          agents.add(parked);
          // Step off to the left, or to the right when a wall is in the way
          for (const side of [-0.85, 0.85]) {
            const x = parked.x - parked.fz * side;
            const z = parked.z + parked.fx * side;
            if (hitsBuilding(x, z, buildingsRef.current, 0.55) || hitsMonument(x, z)) continue;
            pos.current.x = x;
            pos.current.z = z;
            break;
          }
          onToast('Bike parked on its stand');
        } else {
          const away = Math.hypot(parked.x - pos.current.x, parked.z - pos.current.z);
          if (away > MOUNT_REACH) {
            onToast(`Your bike is parked ${Math.round(away)} m away`);
            return;
          }
          pos.current.x = parked.x;
          pos.current.z = parked.z;
          yaw.current = parked.yaw;
          mounted.current = true;
          agents.delete(parked);
        }
        ride.mounted = mounted.current;
        speed.current = 0;
      }
      if (k === 'h' && !e.repeat && mounted.current) {
        ride.hornAt = performance.now() / 1000;
        soundEngine.horn();
      }
      if (mounted.current && !e.repeat) {
        const signal = k === 'z' ? -1 : k === 'x' ? 1 : k === 'v' ? 2 : 0;
        if (signal) {
          ride.indicator = ride.indicator === signal ? 0 : signal;
          fall.current.turned = 0;
        }
        if (k === 'i') {
          if (ride.bike.fuel <= 0) onToast('The tank is empty. Push the bike to a petrol pump.');
          else ride.bike.engineOn = !ride.bike.engineOn;
        }
      }
      if (k === 'n') {
        waveRef.current = 1.4;
        soundEngine.chime(620);
        onToast('Namaste! नमस्ते!');
      }
      if (k === 'w' || k === 's' || k === 'e') {
        if (sitting.current) sitting.current = false;
      }
      if (k === 'tab') {
        if (arenaState.active) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        const canvas = document.querySelector('canvas');
        if (document.pointerLockElement) document.exitPointerLock();
        else canvas?.requestPointerLock?.();
        return;
      }
      if (k === 'f') {
        const hit = getNearestInteract(pos.current.x, floorY.current, pos.current.z, homeRef.current);
        if (hit.id === 'refuel') {
          onRefuel();
        } else if (hit.id === 'door') {
          onToggleHome('doorOpen');
          soundEngine.chime(440);
          onToast(homeRef.current.doorOpen ? 'Closed front door' : 'Opened front door — walk inside!');
        } else if (hit.id === 'winLeft') {
          onToggleHome('winLeftOpen');
          soundEngine.chime(520);
          onToast(homeRef.current.winLeftOpen ? 'Closed left window' : 'Opened left window');
        } else if (hit.id === 'winRight') {
          onToggleHome('winRightOpen');
          soundEngine.chime(520);
          onToast(homeRef.current.winRightOpen ? 'Closed right window' : 'Opened right window');
        } else if (hit.id === 'winUp') {
          onToggleHome('winUpOpen');
          soundEngine.chime(560);
          onToast(homeRef.current.winUpOpen ? 'Closed balcony window' : 'Opened balcony window — great view!');
        } else if (hit.id === 'buyChiya') {
          onBuy('chiya');
        } else if (hit.id === 'greetFriend') {
          waveRef.current = 1.6;
          onShakeHands(SOCIAL_SPOTS.localFriend.name);
        } else if (hit.id === 'greetGuest') {
          waveRef.current = 1.6;
          onShakeHands(SOCIAL_SPOTS.localGuest.name);
        } else if (hit.id === 'greetHost') {
          sitting.current = !sitting.current;
          waveRef.current = 1.6;
          soundEngine.chime(660);
          onShakeHands(SOCIAL_SPOTS.hostInside.name);
          onToast(
            sitting.current
              ? 'Sitting with Aama — "बसिहाल बाबु, तातो कफी खाउ!" (+Coffee! Press W to stand)'
              : 'Stood up from the cushion'
          );
        } else if (hit.id === 'cityService') {
          window.dispatchEvent(new CustomEvent('empire:city-interact', { detail: { key: 'f', x: pos.current.x, z: pos.current.z } }));
        }
      }
      if (k === 'g') {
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
      if (k === 'k') {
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
      if (k === 'j') {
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
      keys.current[e.key.toLowerCase()] = false;
    };
    // Key-up events never arrive once the window has lost focus
    const releaseAll = () => { keys.current = {}; dragging.current = false; };
    const lastMouseY = { current: 0 };
    let hasHoverPos = false;
    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return;
      if (e.button === 0) {
        if (!document.pointerLockElement && !arenaState.buyMenuOpen && !arenaState.lootOpen && !viceState.missionBoardOpen) {
          // Request Pointer Lock on canvas click in ALL modes for silky 360° mouse look!
          try { (e.target as HTMLCanvasElement).requestPointerLock?.(); } catch {}
        }
        dragging.current = true;
        dragButton.current = 0;
        lastMouseX.current = e.clientX;
        lastMouseY.current = e.clientY;
        lastLookAt.current = performance.now() / 1000;
      } else if (e.button === 2) {
        if (arenaState.active) return; // Right-click is ADS zoom in Battle Arena
        dragging.current = true;
        dragButton.current = 2;
        lastMouseX.current = e.clientX;
        lastMouseY.current = e.clientY;
        lastLookAt.current = performance.now() / 1000;
      } else if (e.button === 1) {
        e.preventDefault();
        // Middle-click resets camera smoothly straight ahead behind rider/bike
        camOrbitYaw.current = 0;
        arenaState.aimPitch = 0;
        camZoom.current = 1.0;
      }
    };
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS' || !activeRef.current) return;
      e.preventDefault();
      camZoom.current = THREE.MathUtils.clamp(camZoom.current + e.deltaY * 0.0009, 0.52, 1.9);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!activeRef.current || arenaState.buyMenuOpen || arenaState.lootOpen || viceState.missionBoardOpen) return;
      const nowSec = performance.now() / 1000;
      const ySign = arenaState.invertY ? 1 : -1;
      const sens = 0.0026 * arenaState.sensitivity * (arenaState.ads ? 0.52 : 1);

      if (document.pointerLockElement) {
        arenaState.pointerLocked = true;
        const mx = Math.max(-80, Math.min(80, e.movementX));
        const my = Math.max(-80, Math.min(80, e.movementY));
        if (Math.abs(mx) > 0 || Math.abs(my) > 0) lastLookAt.current = nowSec;

        if (arenaState.freeLookActive) {
          arenaState.freeLookYaw = THREE.MathUtils.clamp(arenaState.freeLookYaw - mx * sens, -2.8, 2.8);
          camOrbitYaw.current = THREE.MathUtils.clamp(camOrbitYaw.current - mx * sens * 1.1, -Math.PI, Math.PI);
        } else if (mounted.current && !arenaState.active) {
          // Riding bike: mouse orbits freely 360° around the bike (and steers if [U] Mouse-Steer is ON)
          camOrbitYaw.current -= mx * sens * 1.15;
          if (camOrbitYaw.current > Math.PI) camOrbitYaw.current -= Math.PI * 2;
          if (camOrbitYaw.current < -Math.PI) camOrbitYaw.current += Math.PI * 2;
        } else {
          // On foot (City / Vice City / Battle Arena): mouse directly turns character heading!
          yaw.current -= mx * sens;
        }
        arenaState.aimPitch = THREE.MathUtils.clamp(arenaState.aimPitch + my * sens * ySign, -0.58, 0.62);
        return;
      }

      arenaState.pointerLocked = false;
      if (!hasHoverPos) {
        hasHoverPos = true;
        lastMouseX.current = e.clientX;
        lastMouseY.current = e.clientY;
        return;
      }
      const dx = Math.max(-60, Math.min(60, e.clientX - lastMouseX.current));
      const dy = Math.max(-45, Math.min(45, e.clientY - lastMouseY.current));
      lastMouseX.current = e.clientX;
      lastMouseY.current = e.clientY;

      // In Battle Arena allow smooth unlocked aiming; in City/Vice allow drag (left or right button!)
      const shouldLook = dragging.current || (arenaState.active && !arenaState.buyMenuOpen && !arenaState.lootOpen);
      if (!shouldLook) return;
      lastLookAt.current = nowSec;

      if (mounted.current && !arenaState.active) {
        camOrbitYaw.current -= dx * sens * 1.55;
        if (camOrbitYaw.current > Math.PI) camOrbitYaw.current -= Math.PI * 2;
        if (camOrbitYaw.current < -Math.PI) camOrbitYaw.current += Math.PI * 2;
      } else {
        yaw.current -= dx * sens * (dragging.current ? 1.45 : 0.95);
      }
      arenaState.aimPitch = THREE.MathUtils.clamp(arenaState.aimPitch + dy * sens * (dragging.current ? 1.25 : 0.85) * ySign, -0.55, 0.58);
    };
    const onPointerLockChange = () => {
      arenaState.pointerLocked = !!document.pointerLockElement;
      hasHoverPos = false;
    };
    document.addEventListener('pointerlockchange', onPointerLockChange);
    const onMouseUp = () => {
      dragging.current = false;
    };
    const onContext = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'CANVAS') e.preventDefault();
    };
    const onKeyExtra = (e: KeyboardEvent) => {
      if (!activeRef.current || isTyping(e)) return;
      const lk = e.key.toLowerCase();
      if (lk === 'u' && !arenaState.active) {
        mouseSteer.current = !mouseSteer.current;
        onToast(`Mouse Steering: ${mouseSteer.current ? 'ON (bike follows camera!)' : 'OFF (free look)'}`);
      }
      if (lk === 'alt') {
        e.preventDefault();
        arenaState.freeLookActive = true;
      }
    };
    const onKeyUpExtra = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'alt') arenaState.freeLookActive = false;
    };
    const onTeleport = (e: Event) => {
      const { x, z, yaw: nextYaw } = (e as CustomEvent<{ x: number; z: number; yaw?: number }>).detail;
      pos.current.set(x, 0.72, z);
      parked.x = x;
      parked.z = z;
      speed.current = 0;
      ride.bike.v = 0;
      floorY.current = 0;
      camOrbitYaw.current = 0;
      if (typeof nextYaw === 'number') yaw.current = nextYaw;
      arenaState.aimPitch = 0;
      hasHoverPos = false;
    };
    window.addEventListener('empire:teleport', onTeleport);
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
    const frozen = viceState.bustedActive || viceState.wastedActive;
    const go = frozen ? 0 : (k['w'] || k['arrowup'] ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0);
    const keySteer = frozen ? 0 : (k['a'] || k['arrowleft'] ? 1 : 0) - (k['d'] || k['arrowright'] ? 1 : 0);
    // Optional [U] Mouse Steering blends camera offset into bike steering naturally!
    const steer = keySteer !== 0
      ? keySteer
      : (mouseSteer.current && mounted.current && !arenaState.active && Math.abs(camOrbitYaw.current) > 0.05)
        ? THREE.MathUtils.clamp(camOrbitYaw.current * 1.4, -1, 1)
        : 0;
    const { bike } = ride;
    const f = fall.current;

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
      stepBike(bike, { throttle, brake: go < 0, rearBrake: !!k[' '], steer }, env, dt);
      yaw.current += bike.yawRate * dt;
      ride.braking = go < 0 || !!k[' '];

      // Holding a locked rear wheel through a corner on a loose or wet road ends on the floor
      const loose = ride.wet || ride.surface === 'earth';
      f.slide = bike.skid > 0.6 && k[' '] && loose && Math.abs(bike.lean) > 0.12 && bike.v > 6 ? f.slide + dt : 0;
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
      // TRUE PUBG/CS2 Movement: acceleration/deceleration inertia, stance speed, sprint, Jump/Vault!
      const stanceSpd = arenaState.stance === 'prone' ? 1.8 : arenaState.stance === 'crouch' ? 3.1 : arenaState.ads ? 3.2 : 5.0;
      const moveSpeed = k['shift'] && arenaState.stance === 'stand' && !arenaState.ads ? 7.6 : stanceSpd;
      const strafe = (k['d'] || k['arrowright'] ? 1 : 0) - (k['a'] || k['arrowleft'] ? 1 : 0);
      const fwdLen = Math.hypot(go, strafe);
      const fIn = fwdLen > 0 ? go / fwdLen : 0;
      const sIn = fwdLen > 0 ? strafe / fwdLen : 0;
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

      // Jump & Forward-Raycast Obstacle Vaulting in Battle Arena
      if (inArena && k[' '] && jumpY.current <= 0.02 && arenaState.stance !== 'prone') {
        const aheadBlocked = arenaCoverHits(pos.current.x + fx * 1.1, pos.current.z + fz * 1.1, 0.35);
        jumpVel.current = aheadBlocked ? 6.2 : 4.8; // Higher vault hop over low cover!
        arenaState.stance = 'stand';
        arenaState.crouching = false;
      }
      if (inArena) {
        if (gameModeManager.phase === 'parachute') {
          if (jumpY.current <= 0.1) jumpY.current = 18;
          jumpY.current = Math.max(0, jumpY.current - 5.2 * dt);
          if (jumpY.current <= 0.05) {
            jumpY.current = 0;
            gameModeManager.phase = 'combat';
          }
        } else if (jumpY.current > 0 || jumpVel.current > 0) {
          jumpVel.current -= 14.5 * dt;
          jumpY.current = Math.max(0, jumpY.current + jumpVel.current * dt);
          if (jumpY.current === 0) jumpVel.current = 0;
        }
      } else {
        jumpY.current = 0;
        jumpVel.current = 0;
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
          onToast('Press [E] to park outside before entering home');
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
    // A step that leads out of a wall is always allowed, so nobody gets stuck
    const stuck = inArena ? false : (hitsBuilding(pos.current.x, pos.current.z, buildings, 0.55) || hitsMonument(pos.current.x, pos.current.z));
    const arenaWall = (x: number, z: number) => inArena && arenaCoverHits(x, z, 0.48);
    const solid = (x: number, z: number) => arenaWall(x, z) || (!inArena && !stuck && (hitsBuilding(x, z, buildings, 0.55) || hitsMonument(x, z))) || (!inArena && homeBlocks(x, z));

    /** Injury and spectacle in proportion to how hard the hit was, in m/s */
    const impact = (force: number, what: string, fine = 0) => {
      const now = state.clock.elapsedTime;
      if (force < 2.2 || now - f.hitAt < 0.5) return;
      f.hitAt = now;
      soundEngine.crash(Math.min(1, force / 14));
      ride.shake = Math.min(1, force / 11);
      if (mounted.current && !ride.wet) ride.sparksAt = Math.round(Math.min(26, force * 2));
      const damage = Math.round(Math.pow(force - 2, 1.5) * 1.6);
      if (mounted.current && force > 6.5 && !ride.down) goDown(bike.lean || Math.random() - 0.5, damage, what, fine);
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
    const nose = mounted.current ? Math.sign(speed.current) * 0.55 : 0;
    const reach = mounted.current ? 0.5 : 0.28;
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
      const push = Math.min(depth, 3 * dt);
      if (!solid(mx + ox * push, mz + oz * push)) { mx += ox * push; mz += oz * push; }
      if (force > 0.8) {
        const person = a.kind === 'person';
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

    // Smooth elevation tracking for staircase, 2nd floor, stance (Stand/Crouch/Prone) & jump/parachute!
    const targetFloor = mounted.current ? 0 : getFloorHeight(pos.current.x, pos.current.z, floorY.current);
    const sitDrop = sitting.current && !mounted.current
      ? -0.44
      : arenaState.active
        ? (arenaState.stance === 'prone' ? -0.92 : arenaState.stance === 'crouch' ? -0.44 : 0)
        : 0;
    floorY.current = THREE.MathUtils.lerp(floorY.current, targetFloor, 1 - Math.exp(-14 * dt));
    pos.current.y = THREE.MathUtils.lerp(pos.current.y, floorY.current + 0.72 + sitDrop + (inArena ? jumpY.current : 0), 1 - Math.exp(-12 * dt));

    // Endless open-world riding (no hard circular invisible wall!)
    if (visualRef.current) {
      visualRef.current.position.copy(pos.current);
      visualRef.current.rotation.y = yaw.current;
    }
    if (bikeRef.current) {
      if (mounted.current) bikeRef.current.position.copy(pos.current);
      else bikeRef.current.position.set(parked.x, 0.72, parked.z);
      bikeRef.current.rotation.y = mounted.current ? yaw.current : parked.yaw;
    }
    focus.current.x = pos.current.x;
    focus.current.z = pos.current.z;
    if (body) {
      body.setNextKinematicTranslation(pos.current);
      body.setNextKinematicRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw.current, 0)));
    }

    const kmh = Math.round(absMs * 3.6);
    soundEngine.update({ bike, mounted: mounted.current, rain: ride.wet, braking: ride.braking });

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
          ? 56 + Math.min(10, absMs * 0.42)
          : 54;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * (arenaState.ads ? 12 : 4));
      camera.updateProjectionMatrix();
    }

    const px = pos.current.x;
    const py = pos.current.y;
    const pz = pos.current.z;

    if (!activeRef.current) {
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
      const eye = new THREE.Vector3(
        px + Math.cos(yaw.current) * leanOff,
        py + 0.96,
        pz - Math.sin(yaw.current) * leanOff
      );
      const look = eye.clone().add(new THREE.Vector3(
        -Math.sin(lookYaw) * 20,
        Math.sin(arenaState.aimPitch) * 20,
        -Math.cos(lookYaw) * 20
      ));
      camera.position.copy(eye);
      camera.lookAt(look);
      camera.rotation.z -= leanSmooth.current * 0.12;
    } else {
      // Gently auto-recenter mouse orbit camera behind bike ONLY after 2.2s idle while driving forward!
      const lookIdleSec = performance.now() / 1000 - lastLookAt.current;
      if (!dragging.current && !arenaState.freeLookActive && mounted.current && go > 0 && Math.abs(speed.current) > 3.0 && lookIdleSec > (mouseSteer.current ? 0.15 : 2.2)) {
        camOrbitYaw.current = THREE.MathUtils.lerp(camOrbitYaw.current, 0, 1 - Math.exp(-2.4 * dt));
      }
      const baseDist = wasInside ? 2.0 : arenaState.active && arenaState.ads ? 1.85 : cameraMode === 'close' ? 3.3 : 5.4;
      const dist = wasInside ? 2.0 : baseDist * camZoom.current;
      const height = wasInside ? 0.68 : arenaState.active ? (arenaState.crouching ? 0.85 : 1.15) : cameraMode === 'close' ? 1.05 : 1.55;
      const viewYaw = yaw.current + camOrbitYaw.current;
      // True spherical orbit pitch so moving mouse UP/DOWN arcs cleanly over or under the rider!
      const pitchRad = THREE.MathUtils.clamp(arenaState.aimPitch, -0.52, 0.56);
      const horizDist = Math.max(1.1, Math.cos(pitchRad * 0.85) * dist);
      const orbitY = py + height - Math.sin(pitchRad * 0.9) * dist * 0.72;
      let camDist = horizDist;
      // Camera wall-collision pullback so nearby buildings NEVER clip black across the viewport!
      if (!wasInside && !inArena && buildings.length > 0) {
        const dirX = Math.sin(viewYaw);
        const dirZ = Math.cos(viewYaw);
        for (let step = 1; step <= 8; step++) {
          const dTest = (step / 8) * horizDist;
          if (hitsBuilding(px + dirX * dTest, pz + dirZ * dTest, buildings, 0.45)) {
            camDist = Math.max(1.25, ((step - 1) / 8) * horizDist);
            break;
          }
        }
      }
      const desired = new THREE.Vector3(
        px + Math.sin(viewYaw) * camDist + (arenaState.active ? Math.cos(viewYaw) * 0.65 : 0),
        Math.max(floorY.current + 0.55, orbitY),
        pz + Math.cos(viewYaw) * camDist - (arenaState.active ? Math.sin(viewYaw) * 0.65 : 0)
      );
      if (wasInside) {
        // Keep indoor camera strictly inside the Newari Home walls & below the ceiling
        desired.x = THREE.MathUtils.clamp(desired.x, HOME_BOUNDS.minX + 0.55, HOME_BOUNDS.maxX - 0.55);
        desired.z = THREE.MathUtils.clamp(desired.z, HOME_BOUNDS.minZ + 0.55, HOME_BOUNDS.maxZ - 0.55);
        const ceilY = floorY.current > 2.0 ? HOME_BOUNDS.floorH + 2.6 : HOME_BOUNDS.floorH - 0.45;
        desired.y = Math.min(desired.y, ceilY);
      }
      camera.position.lerp(desired, 1 - Math.exp(-12 * dt));
      const lookAheadY = Math.sin(pitchRad) * (arenaState.active ? 9.5 : 3.2);
      const targetLook = arenaState.active
        ? new THREE.Vector3(px - Math.sin(viewYaw) * 12, py + 0.92 + lookAheadY, pz - Math.cos(viewYaw) * 12)
        : new THREE.Vector3(px - Math.sin(viewYaw) * (mounted.current ? 1.8 : 0.9), py + (wasInside ? 0.52 : 0.72) + lookAheadY * 0.35, pz - Math.cos(viewYaw) * (mounted.current ? 1.8 : 0.9));
      camLookAt.current.lerp(targetLook, 1 - Math.exp(-14 * dt));
      camera.lookAt(camLookAt.current);
    }

    if (activeRef.current && (ride.shake > 0.01 || absMs > 14)) {
      ride.shake *= Math.exp(-4.5 * dt);
      const amp = calm.current ? 0 : ride.shake * 0.16 + (mounted.current ? Math.max(0, absMs - 14) * 0.0006 : 0);
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp;
    }

    if (spotRef.current) {
      const from = bikeRef.current!;
      const by = from.rotation.y;
      spotRef.current.target.position.set(from.position.x - Math.sin(by) * 16, 0.2, from.position.z - Math.cos(by) * 16);
      spotRef.current.target.updateMatrixWorld();
    }

    if (activeRef.current && state.clock.elapsedTime - lastReport.current > 0.08) {
      lastReport.current = state.clock.elapsedTime;
      let nearest = LANDMARKS[0];
      let minD = Infinity;
      const visiblePins: LandmarkPin[] = [];

      for (const lm of LANDMARKS) {
        const d = Math.hypot(px - lm.x, pz - lm.z);
        if (d < minD) { minD = d; nearest = lm; }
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
        areaName: wasInside ? (floorY.current > 2 ? 'Newari Home · 2nd Floor' : 'Newari Home · Living Room') : nearest.name,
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
        {dark > 0.25 && <pointLight position={[0, 1.8, -1.8]} color="#ffeedd" intensity={6.5} distance={8} decay={2} />}
        <CuboidCollider args={[0.45, 0.72, 1.05]} />
      </RigidBody>
      {/* Both groups lean about the point where the tyres touch the road */}
      <group ref={bikeRef} position={[0, 0.72, 8]} visible={!inArena}>
        <group ref={bikeTiltRef} position={[0, -0.72, 0]}>
          <group position={[0, 0.72, 0]}>
          <spotLight
            ref={spotRef}
            position={[0, 0.45, -1.0]}
            intensity={headlightOn ? 90 : 0}
            distance={45}
            angle={Math.PI / 5}
            penumbra={0.5}
            color="#fff1c4"
          />

          {/* Detailed Bullet 350 Motorcycle (modular src/models/Vehicles.tsx) */}
            <BulletMotorcycle frontWheelRef={frontWheelRef} rearWheelRef={rearWheelRef} paint={bikeColor} />
            <BikeLights on={headlightOn} haze={weatherMode === 'clear' ? dark * 0.12 : 0.06 + dark * 0.2} />
          </group>
        </group>
      </group>
      <group ref={visualRef} position={[0, 0.72, 8]} visible={!(inArena && arenaState.fpv)}>
        <group ref={tiltRef} position={[0, -0.72, 0]}>
          <group position={[0, 0.72, 0]}>

          {/* Custom Everyday Nepali Motorcycle Rider (hidden in Arena FPV for clean CS2 camera) */}
          <Suspense fallback={null}>
            <NepaliRider color={color} speedRef={speed} mountedRef={mounted} waveRef={waveRef} attackRef={attackRef} />
          </Suspense>

          {/* Attached 3rd-person rifle when viewing Arena in TPS mode (prevents double-gun!) */}
          {inArena && !arenaState.fpv && (
            <group position={[0.22, 0.48, -0.26]}>
              <mesh>
                <boxGeometry args={[0.052, 0.068, 0.52]} />
                <meshStandardMaterial color="#2a2f35" metalness={0.65} roughness={0.36} />
              </mesh>
              <mesh position={[0, 0.012, -0.34]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.013, 0.016, 0.28, 8]} />
                <meshStandardMaterial color="#181b1e" metalness={0.86} roughness={0.26} />
              </mesh>
            </group>
          )}
          </group>
        </group>
      </group>
    </>
  );
});
