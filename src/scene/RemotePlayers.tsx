import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { NepaliRider } from '../models/Characters';
import { BulletMotorcycle } from '../models/Vehicles';
import { RemotePlayer, VOICE_RANGE } from '../net/multiplayer';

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
  speedRef.current = player.speed;
  mountedRef.current = player.mounted;

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (!grp.current) return;
    grp.current.position.lerp(new THREE.Vector3(player.x, player.y, player.z), 1 - Math.exp(-10 * dt));
    grp.current.rotation.y = THREE.MathUtils.lerp(grp.current.rotation.y, player.yaw, 1 - Math.exp(-10 * dt));
  });

  const dist = Math.round(Math.hypot(player.x - localX, player.z - localZ));
  const showMsg = player.lastMsg && player.lastMsgTs && Date.now() - player.lastMsgTs < 5500 && dist <= VOICE_RANGE;

  return (
    <group ref={grp} position={[player.x, player.y, player.z]}>
      {player.mounted && <BulletMotorcycle />}
      <NepaliRider color={player.color} speedRef={speedRef} mountedRef={mountedRef} waveRef={waveRef} />
      <Html position={[0, 1.85, 0]} center distanceFactor={14}>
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
