import { memo, Suspense, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CuboidCollider, RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { emitActionImpulse, playerMotion } from '../utils/physicsEvents';
import { getFloorHeight, HOME_BOUNDS, LANDMARKS, SOCIAL_SPOTS, WEATHER_PRESETS } from '../data/kathmandu';
import { hitsBuilding, hitsMonument } from '../utils/collision';
import { NepaliRider } from '../models/Characters';
import { BulletMotorcycle } from '../models/Vehicles';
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
}

function getNearestInteract(px: number, py: number, pz: number, homeState: HomeState) {
  const { doorX, doorZ, winLeft, winRight, winUp } = HOME_BOUNDS;
  const dist = (x: number, y: number, z: number) => Math.hypot(x - px, (y - py) * 1.2, z - pz);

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
    return { id: 'greetHost', prompt: '[F] Namaste / Greet Aama' };
  }
  return { id: '', prompt: '' };
}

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
  onTelemetry: (t: Telemetry) => void;
  onPins: (pins: LandmarkPin[]) => void;
  onToast: (msg: string) => void;
}) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const visualRef = useRef<THREE.Group>(null);
  const tiltRef = useRef<THREE.Group>(null);
  const frontWheelRef = useRef<THREE.Group>(null);
  const rearWheelRef = useRef<THREE.Group>(null);
  const bikeMeshRef = useRef<THREE.Group>(null);
  const spotRef = useRef<THREE.SpotLight>(null);
  const camLookAt = useRef(new THREE.Vector3(0, 1.4, 8));

  const { camera, size } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const mounted = useRef(true);
  const pos = useRef(new THREE.Vector3(0, 0.72, 8));
  const floorY = useRef(0);
  const speed = useRef(0);
  const yaw = useRef(0);
  const lean = useRef(0);
  const wheelie = useRef(0);
  const waveRef = useRef(0);
  const attackRef = useRef<'' | 'punch' | 'kick'>('');
  const attackTimer = useRef(0);
  const camOrbitYaw = useRef(0);
  const dragging = useRef(false);
  const lastMouseX = useRef(0);
  const homeRef = useRef(homeState);
  homeRef.current = homeState;

  const activeRef = useRef(active);
  activeRef.current = active;
  const lastReport = useRef(0);
  const projVec = useRef(new THREE.Vector3());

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
        mounted.current = !mounted.current;
        speed.current = 0;
        if (bikeMeshRef.current) bikeMeshRef.current.visible = mounted.current;
        onToast(mounted.current ? 'Mounted Bullet 350' : 'Dismounted — walk into the Newari Home or Tea Stall!');
      }
      if (k === 'h') soundEngine.horn();
      if (k === 'n') {
        waveRef.current = 1.4;
        soundEngine.chime(620);
        onToast('Namaste! नमस्ते!');
      }
      if (k === 'f') {
        const hit = getNearestInteract(pos.current.x, floorY.current, pos.current.z, homeRef.current);
        if (hit.id === 'door') {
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
          waveRef.current = 1.6;
          onShakeHands(SOCIAL_SPOTS.hostInside.name);
        }
      }
      if (k === 'g') {
        const hit = getNearestInteract(pos.current.x, floorY.current, pos.current.z, homeRef.current);
        if (hit.id === 'buyChiya') {
          onBuy('momo');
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
    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return;
      if (e.button === 0) {
        dragging.current = true;
        lastMouseX.current = e.clientX;
      } else if (e.button === 2) {
        attackRef.current = 'kick';
        attackTimer.current = 0.42;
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
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const dx = e.clientX - lastMouseX.current;
      lastMouseX.current = e.clientX;
      camOrbitYaw.current -= dx * 0.006;
    };
    const onMouseUp = () => {
      dragging.current = false;
    };
    const onContext = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'CANVAS') e.preventDefault();
    };
    window.addEventListener('keydown', down, { passive: false });
    window.addEventListener('keyup', up);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContext);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContext);
    };
  }, [onAttack, onBuy, onShakeHands, onToast, onToggleHome]);

  useFrame((state, rawDt) => {
    const body = bodyRef.current;
    const dt = Math.min(rawDt, 0.05);
    const k = keys.current;
    const grip = WEATHER_PRESETS[weatherMode].grip;
    if (waveRef.current > 0) waveRef.current = Math.max(0, waveRef.current - dt);
    if (attackTimer.current > 0) {
      attackTimer.current = Math.max(0, attackTimer.current - dt);
      if (attackTimer.current === 0) attackRef.current = '';
    }
    if (!dragging.current) {
      camOrbitYaw.current = THREE.MathUtils.lerp(camOrbitYaw.current, 0, dt * 1.5);
    }

    const throttle = (k['w'] || k['arrowup'] ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0);
    const steer = (k['a'] || k['arrowleft'] ? 1 : 0) - (k['d'] || k['arrowright'] ? 1 : 0);
    const brake = !!k[' '];

    if (mounted.current) {
      const bonusSpd = (engineLevel - 1) * 4.2;
      const bonusGrip = 1 + (gripLevel - 1) * 0.22;
      const maxSpd = (k['shift'] ? 24 : 17) + bonusSpd;
      const accel = 16 * grip * bonusGrip;
      if (brake) speed.current *= Math.pow(0.04, dt);
      else if (throttle !== 0) speed.current += throttle * accel * dt;
      else speed.current *= Math.pow(0.16, dt);
      speed.current = THREE.MathUtils.clamp(speed.current, -6, maxSpd);
    } else {
      const targetWalk = throttle * (k['shift'] ? 6.2 : 3.4);
      speed.current = THREE.MathUtils.lerp(speed.current, targetWalk, 1 - Math.exp(-12 * dt));
    }

    const absMs = Math.abs(speed.current);
    if (!mounted.current || absMs > 0.25) {
      const dirSign = speed.current >= 0 ? 1 : -1;
      yaw.current += steer * (mounted.current ? 2.0 * dirSign : 2.6) * grip * dt;
    }

    lean.current = THREE.MathUtils.lerp(lean.current, mounted.current && absMs > 0.5 ? steer * 0.24 : 0, dt * 8);
    // Natural wheelie on acceleration + nose-dive on hard braking (Space)
    const targetPitch = mounted.current
      ? brake && absMs > 2
        ? -0.14
        : k['shift'] && speed.current > 6
          ? 0.26
          : throttle > 0 && absMs < 14
            ? 0.05
            : 0
      : 0;
    wheelie.current = THREE.MathUtils.lerp(wheelie.current, targetPitch, dt * 7);

    // Subtle cobblestone / pothole road suspension vibration
    const bump = mounted.current && absMs > 0.5 ? Math.sin(state.clock.elapsedTime * 28) * Math.min(0.025, absMs * 0.002) : 0;

    if (tiltRef.current) {
      tiltRef.current.rotation.z = lean.current;
      tiltRef.current.rotation.x = wheelie.current;
      tiltRef.current.position.y = bump;
    }

    const nx = pos.current.x - Math.sin(yaw.current) * speed.current * dt;
    const nz = pos.current.z - Math.cos(yaw.current) * speed.current * dt;

    // Collide with OSM buildings
    // A step that leads out of a wall is always allowed, so nobody gets stuck
    const stuck = hitsBuilding(pos.current.x, pos.current.z, buildings, 0.55) || hitsMonument(pos.current.x, pos.current.z);
    let blocked = !stuck && (hitsBuilding(nx, nz, buildings, 0.55) || hitsMonument(nx, nz));

    // Collide with Interactive Newari Home walls (only open doorway lets you enter!)
    const { minX, maxX, minZ, maxZ, doorX, doorHalfW } = HOME_BOUNDS;
    const wasInside =
      pos.current.x > minX + 0.2 && pos.current.x < maxX - 0.2 &&
      pos.current.z > minZ + 0.2 && pos.current.z < maxZ - 0.2;
    const wantInside = nx > minX - 0.35 && nx < maxX + 0.35 && nz > minZ - 0.35 && nz < maxZ + 0.35;
    const inDoorway = Math.abs(nx - doorX) < doorHalfW - 0.2;

    if (!blocked) {
      if (mounted.current && wantInside) {
        // Park motorcycle outside the home!
        blocked = true;
      } else if (!wasInside && wantInside) {
        // Trying to enter from outside: only allow through OPEN front door
        const enteringFront = pos.current.z >= maxZ - 0.1;
        if (!(enteringFront && inDoorway && homeRef.current.doorOpen)) {
          blocked = true;
        }
      } else if (wasInside && floorY.current < 1.2) {
        // Inside ground floor: keep inside back/side walls, allow exiting only via open door
        const hitBack = nz < minZ + 0.45;
        const hitSide = nx < minX + 0.45 || nx > maxX - 0.45;
        const hitFront = nz > maxZ - 0.45 && !(inDoorway && homeRef.current.doorOpen);
        if (hitBack || hitSide || hitFront) blocked = true;
      } else if (wasInside && floorY.current >= 2.2) {
        // Upstairs: allow stepping out onto balcony, block outside edges
        if (nx < minX + 0.4 || nx > maxX - 0.4 || nz < minZ + 0.4 || nz > maxZ + 1.35) {
          blocked = true;
        }
      }
    }

    if (!blocked) {
      pos.current.x = nx;
      pos.current.z = nz;
    } else {
      speed.current *= -0.15;
    }

    playerMotion.x = pos.current.x;
    playerMotion.y = floorY.current + 0.72;
    playerMotion.z = pos.current.z;
    playerMotion.vx = -Math.sin(yaw.current) * speed.current;
    playerMotion.vz = -Math.cos(yaw.current) * speed.current;
    playerMotion.speed = speed.current;
    playerMotion.mounted = mounted.current;

    // Smooth elevation tracking for staircase & 2nd floor
    const targetFloor = mounted.current ? 0 : getFloorHeight(pos.current.x, pos.current.z, floorY.current);
    floorY.current = THREE.MathUtils.lerp(floorY.current, targetFloor, 1 - Math.exp(-14 * dt));
    pos.current.y = floorY.current + 0.72;

    // Endless open-world riding (no hard circular invisible wall!)
    if (visualRef.current) {
      visualRef.current.position.copy(pos.current);
      visualRef.current.rotation.y = yaw.current;
    }
    focus.current.x = pos.current.x;
    focus.current.z = pos.current.z;
    if (body) {
      body.setNextKinematicTranslation(pos.current);
      body.setNextKinematicRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw.current, 0)));
    }

    const kmh = Math.round(absMs * 3.6);
    const gear = !mounted.current ? 0 : kmh < 2 ? 0 : Math.min(5, Math.floor(kmh / 18) + 1);
    const rpm = !mounted.current ? 0 : gear === 0 ? 900 : Math.min(6500, 1800 + ((kmh % 18) / 18) * 4400);
    soundEngine.updateEngine(rpm, mounted.current, throttle > 0);

    // Roll wheels forward cleanly around local X axis
    if (mounted.current) {
      const spin = (speed.current * dt) / 0.333;
      if (frontWheelRef.current) frontWheelRef.current.rotation.x -= spin;
      if (rearWheelRef.current) rearWheelRef.current.rotation.x -= spin;
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = mounted.current ? 56 + Math.min(10, absMs * 0.42) : 54;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 4);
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
    } else if (cameraMode === 'fpv') {
      const head = new THREE.Vector3(px, py + 0.92, pz);
      const look = head.clone().add(new THREE.Vector3(-Math.sin(yaw.current) * 14, -0.25, -Math.cos(yaw.current) * 14));
      camera.position.lerp(head, 1 - Math.exp(-16 * dt));
      camLookAt.current.lerp(look, 1 - Math.exp(-16 * dt));
      camera.lookAt(camLookAt.current);
    } else {
      const dist = cameraMode === 'close' ? 3.3 : 5.2;
      const height = cameraMode === 'close' ? 1.0 : 1.45;
      const viewYaw = yaw.current + camOrbitYaw.current;
      const desired = new THREE.Vector3(
        px + Math.sin(viewYaw) * dist,
        py + height,
        pz + Math.cos(viewYaw) * dist
      );
      camera.position.lerp(desired, 1 - Math.exp(-10 * dt));
      camLookAt.current.lerp(new THREE.Vector3(px, py + 0.62, pz), 1 - Math.exp(-12 * dt));
      camera.lookAt(camLookAt.current);
    }

    if (spotRef.current) {
      spotRef.current.target.position.set(px - Math.sin(yaw.current) * 16, py, pz - Math.cos(yaw.current) * 16);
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
        rpm,
        gear,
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
        <CuboidCollider args={[0.45, 0.72, 1.05]} />
      </RigidBody>
      <group ref={visualRef} position={[0, 0.72, 8]}>
        <group ref={tiltRef}>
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
          <group ref={bikeMeshRef}>
            <BulletMotorcycle frontWheelRef={frontWheelRef} rearWheelRef={rearWheelRef} paint={bikeColor} />
          </group>

          {/* Custom Everyday Nepali Motorcycle Rider (proper seated, walking, kick & punch joints) */}
          <Suspense fallback={null}>
            <NepaliRider color={color} speedRef={speed} mountedRef={mounted} waveRef={waveRef} attackRef={attackRef} />
          </Suspense>
        </group>
      </group>
    </>
  );
});
