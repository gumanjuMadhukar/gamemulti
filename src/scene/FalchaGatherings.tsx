import { memo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { voiceChatEngine } from '../audio/voiceChatEngine';
import { LocalPerson } from '../models/Characters';
import { Agent, agents, ride } from '../utils/rideState';

export interface FalchaSite {
  id: 'taumadhi-falcha' | 'basantapur-falcha';
  name: string;
  city: string;
  x: number;
  z: number;
  yaw: number;
}

export const FALCHA_SITES: FalchaSite[] = [
  { id: 'taumadhi-falcha', name: 'Taumadhi Falcha (Nyatapola)', city: 'Bhaktapur', x: 12058, z: 3655, yaw: 1.35 },
  { id: 'basantapur-falcha', name: 'Basantapur Falcha', city: 'Kathmandu', x: -14.8, z: -2.2, yaw: 1.15 }
];

/** Realistic everyday city, heritage & development conversations overheard at the Falcha. */
const OVERHEARD_CHATS: { speaker: string; ne: string; ro: string; en: string }[] = [
  {
    speaker: 'Haribhakta Baje',
    ne: 'यो तौमढी चोकको इँटा छपाई कति सफा भएको छ अहिले!',
    ro: 'Yo Taumadhi chowk ko itta chhapai kati safa bhayeko chha ahile!',
    en: 'Look how clean the heritage brick paving of Taumadhi Square is now!'
  },
  {
    speaker: 'Gopal Dai',
    ne: 'हो बा, सिद्धपोखरी वरिपरि बत्ती र पार्क पनि राम्रो बनाउँदैछन्।',
    ro: 'Ho baa, Siddhapokhari waripari batti ra park pani ramro banaudaichhan.',
    en: 'Yes father, they are also restoring the lights and park around Siddha Pokhari.'
  },
  {
    speaker: 'Sita Aama',
    ne: 'साँझमा बच्चाहरू खेल्ने ठाउँ सुरक्षित भएपछि मन ढुक्क हुन्छ।',
    ro: 'Sanjhma bachhaharu khelne thau surakshit bhayepachi man dhukka hunchha.',
    en: 'It feels so reassuring when the square stays car-free and safe for children in the evening.'
  },
  {
    speaker: 'Narayan Baje',
    ne: 'हाम्रो पुर्खाको काठकला जोगाउन युवाहरूले साथ दिनुपर्छ है।',
    ro: 'Hamro purkhako kathkala jogauna yuwaharule saath dinuparchha hai.',
    en: 'The young generation must help preserve our ancestors’ woodcarving heritage.'
  },
  {
    speaker: 'Rina',
    ne: 'अहिले बिजुली टेम्पो र सफा गल्लीले पर्यटक पनि बढेका छन्।',
    ro: 'Ahile bijuli tempo ra safa gallile paryatak pani badheka chhan.',
    en: 'With electric tempos and cleaner alleys, more visitors are coming now too.'
  },
  {
    speaker: 'Gopal Dai',
    ne: 'खानेपानीको पाइप लाइन सुधार भएपछि टोलभरि सजिलो भएको छ।',
    ro: 'Khanepani ko pipe line sudhar bhayepachi tolbhari sajilo bhayeko chha.',
    en: 'Upgrading the water lines has made life much easier across the neighborhood.'
  }
];

function FalchaPavilion({ site }: { site: FalchaSite }) {
  useEffect(() => {
    const col: Agent = {
      kind: 'vehicle',
      x: site.x,
      z: site.z,
      fx: Math.sin(site.yaw),
      fz: Math.cos(site.yaw),
      v: 0,
      halfLen: 2.3,
      halfWidth: 1.5
    };
    agents.add(col);
    return () => { agents.delete(col); };
  }, [site]);

  const sitters: { x: number; z: number; yaw: number; variant: number }[] = [
    { x: -1.4, z: 0.15, yaw: 0.35, variant: 1 },  // Haribhakta Baje
    { x: -0.45, z: -0.22, yaw: 0.08, variant: 3 }, // Narayan Baje
    { x: 0.52, z: -0.18, yaw: -0.18, variant: 0 }, // Gopal Dai
    { x: 1.38, z: 0.12, yaw: -0.42, variant: 2 }   // Sita Aama / Rina
  ];

  return (
    <group position={[site.x, 0, site.z]} rotation={[0, site.yaw, 0]} name={site.id}>
      {/* Raised brick & stone Falcha plinth */}
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.6, 0.72, 2.7]} />
        <meshStandardMaterial color="#a64b33" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.74, 0]} receiveShadow>
        <boxGeometry args={[4.76, 0.1, 2.84]} />
        <meshStandardMaterial color="#6e5a47" roughness={0.86} />
      </mesh>
      {/* Back brick shelter wall */}
      <mesh position={[0, 1.95, -1.16]} castShadow receiveShadow>
        <boxGeometry args={[4.45, 2.4, 0.28]} />
        <meshStandardMaterial color="#96422d" roughness={0.92} />
      </mesh>
      {/* Carved teak timber columns */}
      {[-2.05, -0.7, 0.7, 2.05].map((px, i) => (
        <mesh key={i} position={[px, 1.95, 1.12]} castShadow>
          <boxGeometry args={[0.16, 2.45, 0.16]} />
          <meshStandardMaterial color="#3c2214" roughness={0.85} />
        </mesh>
      ))}
      {/* Traditional sloped jhingati-tiled Falcha roof */}
      <mesh position={[0, 3.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[5.4, 0.18, 3.4]} />
        <meshStandardMaterial color="#3a2013" roughness={0.86} />
      </mesh>
      <mesh position={[0, 3.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[5.15, 0.78, 3.05]} />
        <meshStandardMaterial color="#a94d2c" roughness={0.82} />
      </mesh>
      {/* Seated Newari grandpas, father & elder sharing thoughts */}
      {sitters.map((s, i) => (
        <group key={i} position={[s.x, 0.44, s.z]} rotation={[0, s.yaw, 0]} scale={[1, 0.74, 1]}>
          <LocalPerson variant={s.variant} phase={i * 0.65} />
        </group>
      ))}
    </group>
  );
}

/**
 * Traditional Newari Falcha resting pavilions with multi-age elders chatting about city life
 * & development. Press [E] nearby to ask for real OSM map directions in Nepali or English!
 */
export const FalchaGatherings = memo(function FalchaGatherings({
  valleyMap = true,
  onNearChange
}: {
  valleyMap?: boolean;
  onNearChange?: (site: FalchaSite | null) => void;
}) {
  const sites = valleyMap ? FALCHA_SITES : [FALCHA_SITES[1]];
  const stateRef = useRef({ nextChatAt: 6, chatIdx: 0, lastNearId: '' });

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    let near: FalchaSite | null = null;
    let bestD = Infinity;
    for (const s of sites) {
      const d = Math.hypot(ride.x - s.x, ride.z - s.z);
      if (d < bestD) { bestD = d; near = d < 6.0 ? s : null; }
    }
    const nearId = near?.id || '';
    if (nearId !== stateRef.current.lastNearId) {
      stateRef.current.lastNearId = nearId;
      onNearChange?.(near);
    }

    // Naturally overhear elders discussing heritage in Newari / Nepali strictly within 10 metres!
    if (bestD <= 10 && t >= stateRef.current.nextChatAt) {
      stateRef.current.nextChatAt = t + 11 + Math.random() * 5;
      if (Math.random() < 0.55) {
        voiceChatEngine.speakCategory('greeting', { group: 'elder', newari: true, dist: bestD, maxRange: 10 });
      } else {
        const line = OVERHEARD_CHATS[stateRef.current.chatIdx++ % OVERHEARD_CHATS.length];
        voiceChatEngine.speak(line.ro, line.speaker, bestD, 10, 'normal');
      }
    }
  });

  return (
    <group name="newari-falcha-gatherings">
      {sites.map((s) => <FalchaPavilion key={s.id} site={s} />)}
    </group>
  );
});
