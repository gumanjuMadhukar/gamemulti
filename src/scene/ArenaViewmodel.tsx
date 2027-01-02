import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { ARENA_WEAPONS, arenaState } from '../utils/arenaState';
import { playerMotion } from '../utils/physicsEvents';

/** Procedural matte-black brushed gunmetal & multicam fabric textures for crisp FPS viewmodel detail */
function makeWeaponTextures() {
  // Brushed anodized dark gunmetal with subtle edge-wear micro-scratches
  const mc = document.createElement('canvas');
  mc.width = mc.height = 256;
  const mx = mc.getContext('2d')!;
  mx.fillStyle = '#24272b';
  mx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = 24 + Math.floor(Math.random() * 28);
    mx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.28)`;
    mx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 6, 1);
  }
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    mx.strokeStyle = 'rgba(135,142,150,0.22)';
    mx.lineWidth = 0.8;
    mx.beginPath();
    mx.moveTo(x, y);
    mx.lineTo(x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 6);
    mx.stroke();
  }
  const gunmetal = new THREE.CanvasTexture(mc);
  gunmetal.colorSpace = THREE.SRGBColorSpace;

  // Multicam / olive-brown tactical sleeve fabric weave
  const cc = document.createElement('canvas');
  cc.width = cc.height = 256;
  const cx = cc.getContext('2d')!;
  cx.fillStyle = '#53543d';
  cx.fillRect(0, 0, 256, 256);
  const camoCols = ['#3c402d', '#6d674a', '#2e3022', '#7e7657', '#4a3d2b'];
  for (let i = 0; i < 140; i++) {
    cx.fillStyle = camoCols[i % camoCols.length];
    cx.beginPath();
    cx.ellipse(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 22, 6 + Math.random() * 14, Math.random() * 3, 0, Math.PI * 2);
    cx.fill();
  }
  // Subtle fabric weave lines
  cx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < 256; y += 3) cx.fillRect(0, y, 256, 1);
  const camo = new THREE.CanvasTexture(cc);
  camo.colorSpace = THREE.SRGBColorSpace;

  // Open holographic red-dot reticle texture
  const rc = document.createElement('canvas');
  rc.width = rc.height = 128;
  const rx = rc.getContext('2d')!;
  rx.clearRect(0, 0, 128, 128);
  rx.strokeStyle = 'rgba(255,55,40,0.92)';
  rx.lineWidth = 4;
  rx.beginPath();
  rx.arc(64, 64, 30, 0, Math.PI * 2);
  rx.stroke();
  rx.fillStyle = '#ff2a1f';
  rx.beginPath();
  rx.arc(64, 64, 5, 0, Math.PI * 2);
  rx.fill();
  rx.fillRect(62, 18, 4, 16);
  rx.fillRect(62, 94, 4, 16);
  rx.fillRect(18, 62, 16, 4);
  rx.fillRect(94, 62, 16, 4);
  const reticle = new THREE.CanvasTexture(rc);
  reticle.colorSpace = THREE.SRGBColorSpace;

  return { gunmetal, camo, reticle };
}

/** Real additive muzzle flash sprite loaded from `/assets/arena/muzzle_flash.jpg` */
function MuzzleFlashSprite({
  flashRef,
  position
}: {
  flashRef: React.RefObject<THREE.Group>;
  position: [number, number, number];
}) {
  const tex = useTexture('/assets/arena/muzzle_flash.jpg');
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
  }, [tex]);
  return (
    <group ref={flashRef} visible={false} position={position}>
      <mesh>
        <planeGeometry args={[0.38, 0.38]} />
        <meshBasicMaterial map={tex} blending={THREE.AdditiveBlending} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.42, 0.24]} />
        <meshBasicMaterial map={tex} blending={THREE.AdditiveBlending} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/**
 * Photorealistic tactical CS2/PUBG first-person weapon viewmodel.
 * Only renders in First-Person View (`arenaState.fpv`), never overlapping a 3rd-person body!
 */
export function ArenaViewmodel() {
  const { camera } = useThree();
  const tex = useMemo(makeWeaponTextures, []);
  useEffect(() => () => {
    tex.gunmetal.dispose();
    tex.camo.dispose();
    tex.reticle.dispose();
  }, [tex]);

  const rootRef = useRef<THREE.Group>(null);
  const gunRef = useRef<THREE.Group>(null);
  const flashRef = useRef<THREE.Group>(null);
  const casingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const casingsRef = useRef<{ pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Vector3; born: number }[]>([]);
  const bobPhase = useRef(0);
  const recoil = useRef(0);
  const reloadDip = useRef(0);
  const holsterDip = useRef(0);
  const lastYaw = useRef(0);
  const swayX = useRef(0);
  const lastShotSeen = useRef(-10);
  const tmpOffset = useRef(new THREE.Vector3());
  const tmpEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const root = rootRef.current;
    const gun = gunRef.current;
    if (!root || !gun) return;

    const visible = arenaState.active && arenaState.fpv && arenaState.respawnLeftSec <= 0;
    root.visible = visible;
    if (!visible) return;

    const now = performance.now() / 1000;
    if (arenaState.shotFlashAt > lastShotSeen.current) {
      lastShotSeen.current = arenaState.shotFlashAt;
      const w = ARENA_WEAPONS[arenaState.weaponIdx];
      recoil.current = Math.min(0.11, recoil.current + (w.id === 'sniper' ? 0.1 : w.id === 'shotgun' ? 0.09 : 0.028));
      // Eject physics-driven spinning brass shell casing!
      if (w.id !== 'knife') {
        casingsRef.current.push({
          pos: new THREE.Vector3(0.032, 0.018, 0.03),
          vel: new THREE.Vector3(1.1 + Math.random() * 0.55, 1.35 + Math.random() * 0.45, -0.15 + Math.random() * 0.35),
          rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          born: now
        });
        if (casingsRef.current.length > 10) casingsRef.current.shift();
      }
    }
    casingsRef.current = casingsRef.current.filter((cs) => now - cs.born < 0.72);
    for (let i = 0; i < 10; i++) {
      const m = casingRefs.current[i];
      if (!m) continue;
      const cs = casingsRef.current[i];
      m.visible = !!cs;
      if (cs) {
        cs.vel.y -= 9.8 * dt;
        cs.pos.addScaledVector(cs.vel, dt);
        cs.rot.x += 18 * dt;
        cs.rot.z += 14 * dt;
        m.position.copy(cs.pos);
        m.rotation.set(cs.rot.x, cs.rot.y, cs.rot.z);
      }
    }
    recoil.current = THREE.MathUtils.damp(recoil.current, 0, 16, dt);
    reloadDip.current = THREE.MathUtils.damp(reloadDip.current, arenaState.reloading ? 1 : 0, 10, dt);
    holsterDip.current = THREE.MathUtils.damp(holsterDip.current, arenaState.holstered ? 1 : 0, 12, dt);

    // Subtle mouse turn inertia/sway (reuses tmpEuler — zero per-frame GC allocations!)
    tmpEuler.current.setFromQuaternion(camera.quaternion, 'YXZ');
    const dyaw = Math.atan2(Math.sin(tmpEuler.current.y - lastYaw.current), Math.cos(tmpEuler.current.y - lastYaw.current));
    lastYaw.current = tmpEuler.current.y;
    swayX.current = THREE.MathUtils.damp(swayX.current, THREE.MathUtils.clamp(-dyaw * 0.45, -0.045, 0.045), 11, dt);

    const speed = Math.min(6, Math.abs(playerMotion.speed));
    bobPhase.current += dt * (speed > 0.35 ? 6.8 + speed * 0.85 : 1.7);
    const bobAmp = speed > 0.35 ? 0.008 : 0.0016;
    const bobX = Math.sin(bobPhase.current) * bobAmp;
    const bobY = Math.abs(Math.cos(bobPhase.current)) * bobAmp * 0.85;

    // Cleanly positioned forward so near-plane (0.05) never slices the stock, grip, or multicam sleeve!
    const tx = (arenaState.ads && !arenaState.holstered ? 0.0 : 0.185 + bobX) + swayX.current;
    const ty = (arenaState.ads && !arenaState.holstered ? -0.072 : -0.155 - bobY) - reloadDip.current * 0.18 - holsterDip.current * 0.34;
    const tz = (arenaState.ads && !arenaState.holstered ? -0.34 : -0.46) + recoil.current * 0.35;

    tmpOffset.current.set(tx, ty, tz).applyQuaternion(camera.quaternion);
    root.position.copy(camera.position).add(tmpOffset.current);
    root.quaternion.copy(camera.quaternion);

    gun.rotation.set(
      recoil.current * 0.95 - reloadDip.current * 0.5 - holsterDip.current * 0.8,
      arenaState.ads ? 0 : 0.045,
      (arenaState.ads ? 0 : -0.02) + reloadDip.current * 0.28 - arenaState.lean * 0.12 - (arenaState.inCover ? 0.14 : 0)
    );

    const w = ARENA_WEAPONS[arenaState.weaponIdx];
    gun.visible = !(w.id === 'sniper' && arenaState.ads) && holsterDip.current < 0.94;

    if (flashRef.current) {
      const elapsed = now - arenaState.shotFlashAt;
      const flashOn = elapsed < 0.068 && w.id !== 'knife';
      flashRef.current.visible = flashOn;
      if (flashOn) {
        flashRef.current.rotation.z = Math.random() * Math.PI * 2;
        const sc = (w.id === 'shotgun' ? 1.35 : w.id === 'sniper' ? 1.6 : 0.95) * (1 - elapsed * 6);
        flashRef.current.scale.setScalar(Math.max(0.32, sc));
      }
    }
  });

  const w = ARENA_WEAPONS[arenaState.weaponIdx];
  const gunMat = { map: tex.gunmetal, bumpMap: tex.gunmetal, bumpScale: 0.008, metalness: 0.72, roughness: 0.34 };

  return (
    <group ref={rootRef} renderOrder={998} scale={0.92}>
      <group ref={gunRef}>
        {w.id === 'knife' ? (
          <group rotation={[-0.18, -0.28, 0.14]}>
            <mesh position={[0.03, -0.06, 0.16]} rotation={[0.14, 0, 0]}>
              <cylinderGeometry args={[0.034, 0.04, 0.22, 10]} />
              <meshStandardMaterial map={tex.camo} roughness={0.9} />
            </mesh>
            <mesh position={[0, -0.02, 0.05]}>
              <boxGeometry args={[0.026, 0.038, 0.12]} />
              <meshStandardMaterial color="#1f2326" roughness={0.62} />
            </mesh>
            <mesh position={[0, 0.012, -0.1]} rotation={[0.16, 0, 0]}>
              <boxGeometry args={[0.01, 0.034, 0.22]} />
              <meshStandardMaterial color="#c4ccd4" metalness={0.94} roughness={0.18} />
            </mesh>
          </group>
        ) : (
          <group>
            {/* Left Support Forearm (Multicam Sleeve) & Tactical Gloved Hand on Foregrip */}
            {w.id !== 'pistol' && (
              <group>
                <mesh position={[-0.085, -0.105, 0.05]} rotation={[1.38, 0.0, -0.44]}>
                  <cylinderGeometry args={[0.034, 0.044, 0.34, 12]} />
                  <meshStandardMaterial map={tex.camo} bumpMap={tex.camo} bumpScale={0.008} roughness={0.92} />
                </mesh>
                {/* Cuff & Tactical Glove */}
                <mesh position={[-0.018, -0.034, -0.105]}>
                  <boxGeometry args={[0.058, 0.052, 0.072]} />
                  <meshStandardMaterial color="#3c372d" roughness={0.86} />
                </mesh>
                <mesh position={[-0.012, -0.052, -0.105]}>
                  <cylinderGeometry args={[0.017, 0.019, 0.085, 8]} />
                  <meshStandardMaterial color="#232528" roughness={0.78} />
                </mesh>
              </group>
            )}

            {/* Right Firing Hand Glove & Multicam Sleeve */}
            <mesh position={[0.032, -0.108, 0.22]} rotation={[1.36, 0, 0.2]}>
              <cylinderGeometry args={[0.034, 0.042, 0.24, 12]} />
              <meshStandardMaterial map={tex.camo} bumpMap={tex.camo} bumpScale={0.008} roughness={0.92} />
            </mesh>
            <mesh position={[0.008, -0.06, 0.1]}>
              <boxGeometry args={[0.048, 0.054, 0.072]} />
              <meshStandardMaterial color="#3c372d" roughness={0.86} />
            </mesh>

            {/* Buffer Tube / Rear Stock */}
            {w.id !== 'pistol' && (
              <mesh position={[0, 0.004, 0.21]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.018, 0.02, 0.16, 12]} />
                <meshStandardMaterial {...gunMat} color="#282c30" />
              </mesh>
            )}

            {/* Upper Receiver — respects equipped MySQL weapon skin! */}
            <mesh position={[0, 0.006, 0.01]}>
              <boxGeometry args={[w.id === 'shotgun' ? 0.052 : 0.044, w.id === 'pistol' ? 0.044 : 0.052, w.id === 'pistol' ? 0.19 : w.id === 'sniper' ? 0.36 : 0.26]} />
              <meshStandardMaterial {...gunMat} color={w.id === 'rifle' ? arenaState.skinColor : w.id === 'sniper' ? '#4a5640' : '#262a2e'} />
            </mesh>

            {/* Lower Receiver & Angled Grip */}
            <mesh position={[0, -0.024, w.id === 'pistol' ? 0.01 : 0.035]}>
              <boxGeometry args={[0.038, 0.024, w.id === 'pistol' ? 0.15 : 0.21]} />
              <meshStandardMaterial {...gunMat} color="#202327" />
            </mesh>
            <mesh position={[0, -0.062, 0.1]} rotation={[0.28, 0, 0]}>
              <boxGeometry args={[0.03, 0.088, 0.042]} />
              <meshStandardMaterial color="#2b2d30" roughness={0.84} />
            </mesh>

            {/* Curved Magazine */}
            {w.id !== 'pistol' && (
              <group position={[0, -0.072, -0.025]}>
                <mesh rotation={[0.14, 0, 0]}>
                  <boxGeometry args={[0.028, w.id === 'shotgun' ? 0.078 : 0.09, 0.052]} />
                  <meshStandardMaterial {...gunMat} color="#2e3236" />
                </mesh>
                <mesh position={[0, -0.048, -0.012]} rotation={[0.32, 0, 0]}>
                  <boxGeometry args={[0.027, 0.055, 0.05]} />
                  <meshStandardMaterial {...gunMat} color="#2a2d31" />
                </mesh>
              </group>
            )}

            {/* Ejection Port & Brass Dust Cover + Charging Handle */}
            <mesh position={[0.023, 0.012, 0.025]}>
              <boxGeometry args={[0.006, 0.016, 0.064]} />
              <meshStandardMaterial color="#7e8790" metalness={0.88} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0.022, 0.125]}>
              <boxGeometry args={[0.048, 0.009, 0.016]} />
              <meshStandardMaterial color="#586069" metalness={0.82} roughness={0.26} />
            </mesh>

            {/* Cylindrical Vented Handguard + Side PEQ Tactical Laser Module */}
            {w.id !== 'pistol' && (
              <group>
                <mesh position={[0, 0.006, w.id === 'sniper' ? -0.22 : -0.175]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.024, 0.026, w.id === 'sniper' ? 0.24 : 0.21, 8]} />
                  <meshStandardMaterial {...gunMat} color={w.id === 'sniper' ? '#495440' : '#2d3136'} />
                </mesh>
                {/* Top Picatinny Rail Notches */}
                {Array.from({ length: 12 }, (_, i) => (
                  <mesh key={`pic-${i}`} position={[0, 0.036, -0.26 + i * 0.032]}>
                    <boxGeometry args={[0.024, 0.008, 0.014]} />
                    <meshStandardMaterial color="#3c4248" metalness={0.78} roughness={0.3} />
                  </mesh>
                ))}
                {/* Side PEQ-15 Laser Box (gives crisp military silhouette!) */}
                {w.id === 'rifle' && (
                  <mesh position={[0.024, 0.026, -0.2]}>
                    <boxGeometry args={[0.024, 0.022, 0.068]} />
                    <meshStandardMaterial color="#5b5241" roughness={0.72} metalness={0.2} />
                  </mesh>
                )}
              </group>
            )}

            {/* TRUE OPEN HOLOGRAPHIC SIGHT (sleek low-profile EOTech style — crisp glass window!) */}
            {w.id === 'rifle' && (
              <group position={[0, 0.045, 0.03]}>
                <mesh position={[0, -0.008, 0]}>
                  <boxGeometry args={[0.032, 0.009, 0.056]} />
                  <meshStandardMaterial color="#1a1d21" metalness={0.82} roughness={0.28} />
                </mesh>
                <mesh position={[-0.0155, 0.015, 0]}>
                  <boxGeometry args={[0.0026, 0.036, 0.046]} />
                  <meshStandardMaterial color="#202429" metalness={0.82} roughness={0.28} />
                </mesh>
                <mesh position={[0.0155, 0.015, 0]}>
                  <boxGeometry args={[0.0026, 0.036, 0.046]} />
                  <meshStandardMaterial color="#202429" metalness={0.82} roughness={0.28} />
                </mesh>
                <mesh position={[0, 0.032, 0]}>
                  <boxGeometry args={[0.034, 0.0032, 0.046]} />
                  <meshStandardMaterial color="#23272c" metalness={0.82} roughness={0.28} />
                </mesh>
                <mesh position={[0, 0.015, -0.018]}>
                  <planeGeometry args={[0.029, 0.029]} />
                  <meshBasicMaterial color="#9cd3ff" transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />
                </mesh>
                <mesh position={[0, 0.015, -0.017]}>
                  <planeGeometry args={[0.015, 0.015]} />
                  <meshBasicMaterial map={tex.reticle} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
                </mesh>
              </group>
            )}
            {/* Angled tactical rail foregrip */}
            {w.id === 'rifle' && (
              <mesh position={[0, -0.028, -0.175]} rotation={[-0.36, 0, 0]}>
                <boxGeometry args={[0.022, 0.048, 0.026]} />
                <meshStandardMaterial color="#2b2d30" roughness={0.86} />
              </mesh>
            )}

            {/* AWM Sniper Scope */}
            {w.id === 'sniper' && (
              <group position={[0, 0.064, -0.01]}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.022, 0.018, 0.24, 14]} />
                  <meshStandardMaterial color="#1d2124" metalness={0.82} roughness={0.22} />
                </mesh>
                <mesh position={[0, 0, -0.121]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.018, 0.018, 0.003, 14]} />
                  <meshStandardMaterial color="#2563eb" metalness={0.95} roughness={0.05} />
                </mesh>
              </group>
            )}

            {/* Fluted Barrel, Gas Block Front Sight & Slotted Muzzle Brake */}
            <mesh position={[0, 0.008, w.id === 'pistol' ? -0.12 : w.id === 'sniper' ? -0.44 : -0.34]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.009, 0.011, w.id === 'pistol' ? 0.09 : w.id === 'sniper' ? 0.34 : 0.2, 12]} />
              <meshStandardMaterial color="#22262a" metalness={0.88} roughness={0.24} />
            </mesh>
            {w.id !== 'pistol' && (
              <mesh position={[0, 0.028, w.id === 'sniper' ? -0.34 : -0.275]}>
                <boxGeometry args={[0.008, 0.024, 0.012]} />
                <meshStandardMaterial color="#2a2e32" metalness={0.8} roughness={0.3} />
              </mesh>
            )}
            <mesh position={[0, 0.008, w.id === 'pistol' ? -0.17 : w.id === 'sniper' ? -0.61 : -0.445]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.013, 0.013, 0.036, 10]} />
              <meshStandardMaterial color="#181b1e" metalness={0.92} roughness={0.28} />
            </mesh>

            {/* Pooled Physics-Ejected Brass Shell Casings */}
            {Array.from({ length: 10 }, (_, i) => (
              <mesh key={`cs-${i}`} ref={(el) => { casingRefs.current[i] = el; }} visible={false}>
                <cylinderGeometry args={[0.0045, 0.0045, 0.024, 6]} />
                <meshStandardMaterial color="#d4a442" metalness={0.95} roughness={0.22} />
              </mesh>
            ))}

            {/* Real Additive Muzzle Flash VFX Sprite (`/assets/arena/muzzle_flash.jpg`) */}
            <Suspense fallback={null}>
              <MuzzleFlashSprite
                flashRef={flashRef}
               
                position={[0, 0.008, w.id === 'pistol' ? -0.23 : w.id === 'sniper' ? -0.67 : -0.5]}
              />
            </Suspense>
          </group>
        )}
      </group>
    </group>
  );
}
