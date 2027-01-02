import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type * as THREE from 'three';
import { liftAt } from '../world/terrain';
import { NepaliRider } from '../models/Characters';
import { BulletMotorcycle } from '../models/Vehicles';
import { RemotePlayer, VOICE_RANGE } from '../net/multiplayer';
import { BEHIND_MS, Spot, spotAt } from '../net/track';

function RemotePlayerMesh({
  player,
  localX,
  localZ
}: {
  player: RemotePlayer;
  localX: number;
  localZ: number;
}) {
  const grp = useRef<THREE.Group>(null);
  const speedRef = useRef(player.speed);
  const mountedRef = useRef(player.mounted);
  const waveRef = useRef(0);
  // Only where they first appear: the frame loop moves them, and a redraw of the page must not snap them ahead
  const start = useRef<[number, number, number]>([player.x, player.y, player.z]).current;

  const spot = useRef<Spot>({ t: 0, x: player.x, y: player.y, z: player.z, yaw: player.yaw }).current;

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (!grp.current) return;
    // The reports arrive unevenly; played back a moment later they become an even movement, and the quick chase hides what is left
    const g = grp.current, k = 1 - Math.exp(-25 * dt);
    const to = player.track?.length ? spotAt(player.track, performance.now() - BEHIND_MS, spot) : player;
    speedRef.current = player.speed;
    mountedRef.current = player.mounted;
    const dx = to.x - g.position.x, dz = to.z - g.position.z;
    // Someone who teleported should appear there, not fly across the city
    if (dx * dx + dz * dz > 900) g.position.set(to.x, to.y, to.z);
    else { g.position.x += dx * k; g.position.y += (to.y - g.position.y) * k; g.position.z += dz * k; }
    // The short way round, or they would spin when passing south
    const turn = to.yaw - g.rotation.y;
    g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
  });

  const dist = Math.round(Math.hypot(player.x - localX, player.z - localZ));
  const showMsg = player.lastMsg && player.lastMsgTs && Date.now() - player.lastMsgTs < 5500 && dist <= VOICE_RANGE;

  return (
    <group ref={grp} position={start}>
      {player.mounted && <BulletMotorcycle />}
      <NepaliRider color={player.color} speedRef={speedRef} mountedRef={mountedRef} waveRef={waveRef} />
      <Html position={[0, 1.85 + liftAt(player.x, player.z), 0]} center distanceFactor={14}>
        <div className="remote-tag">
          <b>{player.name}</b>
          <small>{dist} m</small>
        </div>
        {showMsg && (
          <div className="remote-bubble" style={{ opacity: dist <= 10 ? 1 : Math.max(0.35, 1 - (dist - 10) / 35) }}>
            {player.lastMsg}
          </div>
        )}
      </Html>
    </group>
  );
}

export function RemotePlayers({
  players,
  localX,
  localZ
}: {
  players: Map<string, RemotePlayer>;
  localX: number;
  localZ: number;
}) {
  return (
    <group name="remote-players">
      {Array.from(players.values()).map((p) => (
        <RemotePlayerMesh key={p.id} player={p} localX={localX} localZ={localZ} />
      ))}
    </group>
  );
}
