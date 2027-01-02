import { useState } from 'react';
import { voiceChatEngine } from '../audio/voiceChatEngine';
import { LANDMARKS, setMapPin } from '../data/kathmandu';
import { FalchaSite } from '../scene/FalchaGatherings';
import { RoadSeg } from '../types';
import { cardinalLabel, computeGpsRoute, routeDistance } from '../utils/gpsRouter';
import { ride } from '../utils/rideState';
import { valley } from '../world/valleyStore';

interface ChatTurn {
  speaker: string;
  role: string;
  text: string;
  sub?: string;
  mine?: boolean;
}

const NEPALI_DIR: Record<string, { ne: string; ro: string }> = {
  N: { ne: 'उत्तर तिर', ro: 'uttar tira' },
  NE: { ne: 'उत्तर-पूर्व तिर', ro: 'uttar-purba tira' },
  E: { ne: 'पूर्व तिर', ro: 'purba tira' },
  SE: { ne: 'दक्षिण-पूर्व तिर', ro: 'dakshin-purba tira' },
  S: { ne: 'दक्षिण तिर', ro: 'dakshin tira' },
  SW: { ne: 'दक्षिण-पश्चिम तिर', ro: 'dakshin-paschim tira' },
  W: { ne: 'पश्चिम तिर', ro: 'paschim tira' },
  NW: { ne: 'उत्तर-पश्चिम तिर', ro: 'uttar-paschim tira' }
};

function findDestination(query: string): { name: string; x: number; z: number } | null {
  const q = query.toLowerCase();
  // 1. Check curated LANDMARKS (includes Siddha Pokhari, Nyatapola, Patan, Asan, Boudha, etc.)
  for (const lm of LANDMARKS) {
    const tokens = lm.name.toLowerCase().split(/\s+/);
    const compact = lm.name.toLowerCase().replace(/\s+/g, '');
    if (q.includes(lm.id) || q.includes(compact) || (tokens[0].length > 3 && q.includes(tokens[0])) || (lm.ne && query.includes(lm.ne))) {
      return { name: lm.name, x: lm.x, z: lm.z };
    }
  }
  // Common Nepali romanization aliases
  const aliases: Record<string, string> = {
    siddhapokhari: 'siddhapokhari',
    'siddha pokhari': 'siddhapokhari',
    dattatreya: 'dattatreya',
    durbar: 'bhaktapur',
    pashupati: 'pashupati',
    boudha: 'boudha',
    swayambhu: 'swayambhu',
    airport: 'airport',
    thimi: 'thimi',
    changu: 'changu'
  };
  for (const [k, id] of Object.entries(aliases)) {
    if (q.includes(k)) {
      const hit = LANDMARKS.find((l) => l.id === id);
      if (hit) return { name: hit.name, x: hit.x, z: hit.z };
    }
  }
  // 2. Search real loaded OpenStreetMap valley places!
  for (const p of valley.places) {
    const pn = p.name.toLowerCase();
    if (pn.length > 3 && q.includes(pn)) return { name: p.name, x: p.x, z: p.z };
  }
  return null;
}

/**
 * Interactive Falcha Elder Conversation Panel:
 * Ask elders in Nepali or English ("k xa baa, malai yeta bata siddhapokhari jane bato bataidinus na"),
 * hear natural voice responses from Haribhakta Baje / Gopal Dai / Sita Aama, and get real OSM road
 * directions + live GPS route pin on your minimap!
 */
export function FalchaDialog({
  site,
  roads,
  onSetTarget,
  onClose
}: {
  site: FalchaSite;
  roads: RoadSeg[];
  onSetTarget: (id: string) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      speaker: 'Haribhakta Baje',
      role: `${site.city} Elder`,
      text: 'ज्वजलपा बाबु! सन्चै छ? बस न एकछिन, चोकमा विकास र बाटोघाटोको कुरा हुँदैथियो। कता जाने हो?',
      sub: 'Jwojalapa babu! We were chatting about the town and heritage streets. Where are you headed?'
    }
  ]);

  const replyWithRoute = async (userText: string) => {
    const text = userText.trim();
    if (!text) return;
    setInput('');
    setTurns((p) => [...p, { speaker: 'You', role: 'Rider', text, mine: true }]);

    const low = text.toLowerCase();
    const isGreetingOnly = /\b(k xa|kasto|namaste|jwojalapa|hello|hi|sanchai)\b/.test(low) && !/(bato|jane|where|route|way|pokhari|square|temple|stupa|airport|durbar|asan|patan|boudha|pashupati|thimi|changu|kirtipur|dharahara)/.test(low);
    const isDevChat = /(bikas|bikash|development|progress|city|saher|sahar|town|jatra|heritage|clean)/.test(low) && !/(bato|jane|route|way)/.test(low);

    if (isGreetingOnly) {
      const replyRo = 'Sanchai chha babu! Timro khabar k chha? Kata jane bato sodhna man chha?';
      const replyNe = 'सन्चै छ बाबु! तिम्रो खबर के छ? कता जाने बाटो सोध्न मन छ?';
      voiceChatEngine.speak(replyRo, 'Haribhakta Baje', 1.5, 45, 'high');
      setTurns((p) => [...p, { speaker: 'Haribhakta Baje', role: 'Bhaktapur Elder', text: replyNe, sub: replyRo }]);
      return;
    }

    if (isDevChat) {
      const devNe = 'पहिले भन्दा अहिले धेरै सुधार भएको छ बाबु—चोकमा इँटा छपाई, सिद्धपोखरी सफाइ, बिजुली टेम्पो र रातको बत्तीले टोल एकदम उज्यालो र सुरक्षित भएको छ।';
      const devRo = 'Pahile bhanda ahile dherai sudhar bhayeko chha babu — brick paving, Siddhapokhari restoration, electric tempos, and street lamps have made the square bright and safe.';
      voiceChatEngine.speak(devRo, 'Gopal Dai', 1.5, 45, 'high');
      setTurns((p) => [...p, { speaker: 'Gopal Dai', role: 'Local Father', text: devNe, sub: devRo }]);
      return;
    }

    setBusy(true);
    let dest = findDestination(text);

    // Optional live OpenStreetMap Nominatim lookup for any place not in local valley index
    if (!dest && text.length > 3) {
      try {
        const cleaned = low
          .replace(/k xa|baa|malai|malie|yeta|bata|jane|bato|bataidinus|bataidinu|na|please|route|to|where|is/g, ' ')
          .trim()
          .split(/\s+/)
          .slice(-2)
          .join(' ');
        if (cleaned.length >= 3) {
          const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(`${cleaned} Kathmandu Valley Nepal`)}`);
          if (res.ok) {
            const arr = await res.json();
            if (Array.isArray(arr) && arr[0]) {
              const lat = Number(arr[0].lat);
              const lon = Number(arr[0].lon);
              // Approximate local meter transform centered on Basantapur (27.7042, 85.3068)
              const x = (lon - 85.3068) * 98400;
              const z = -(lat - 27.7042) * 111000;
              dest = { name: String(arr[0].display_name || cleaned).split(',')[0], x, z };
            }
          }
        }
      } catch {
        // Offline fallback handled cleanly below
      }
    }
    setBusy(false);

    if (!dest) {
      const noNe = 'ए बाबु, त्यो ठाउँको नाम अलि प्रस्ट भन न—सिद्धपोखरी, दरबार स्क्वायर, दत्तात्रय, ठिमी, पाटन वा पशुपतिमध्ये कहाँ जाने हो?';
      const noRo = 'Ae babu, tyo thau ko naam ali prasta bhana na — Siddhapokhari, Durbar Square, Dattatreya, Thimi, Patan, or Pashupati?';
      voiceChatEngine.speak(noRo, 'Sita Aama', 1.5, 45, 'high');
      setTurns((p) => [...p, { speaker: 'Sita Aama', role: 'Elder', text: noNe, sub: noRo }]);
      return;
    }

    // Compute REAL street-network route + exact compass bearing + turn instruction!
    const path = computeGpsRoute(roads, ride.x, ride.z, dest.x, dest.z);
    const meters = Math.max(Math.round(Math.hypot(dest.x - ride.x, dest.z - ride.z)), routeDistance(path));
    const card = cardinalLabel(dest.x - ride.x, dest.z - ride.z);
    const nd = NEPALI_DIR[card] || NEPALI_DIR.W;
    const distLabel = meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;
    const walkMin = Math.max(1, Math.round(meters / 80));
    const bikeMin = Math.max(1, Math.round(meters / 420));

    // Set real GPS destination pin on Minimap & Interactive Map!
    setMapPin(dest.name, dest.x, dest.z);
    onSetTarget('pin');

    const firstTurn = path.length >= 3
      ? (() => {
          const a = Math.atan2(path[1].x - path[0].x, -(path[1].z - path[0].z));
          const b = Math.atan2(path[2].x - path[1].x, -(path[2].z - path[1].z));
          const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
          return delta > 0.35 ? 'त्यसपछि दायाँ मोडिनु' : delta < -0.35 ? 'त्यसपछि बायाँ मोडिनु' : 'अनि सिधा अगाडि जानु';
        })()
      : 'सिधा बाटो पछ्याउनु';

    const replyNe = `यहाँबाट ${nd.ne} जाऊ, ${firstTurn}। करिब ${distLabel} (हिँडेर ${walkMin} मिनेट, बाइकमा ${bikeMin} मिनेट) मा ${dest.name} पुग्छौ। मैले म्यापमा GPS बाटो पनि देखाइदिएँ!`;
    const replyRo = `Yeta bata ${nd.ro} jau babu — lagbhag ${distLabel} (walk ${walkMin} min, bike ${bikeMin} min) ma ${dest.name} pugchhau! Maile map ma GPS route pani rakhidiye.`;

    voiceChatEngine.speak(replyRo, 'Haribhakta Baje', 1.5, 45, 'high');
    setTurns((p) => [
      ...p,
      {
        speaker: 'Haribhakta Baje',
        role: `Real Map Route · ${distLabel} ${card}`,
        text: replyNe,
        sub: `${replyRo}  ✓ GPS route set to ${dest.name}!`
      }
    ]);
  };

  return (
    <div className="buy-backdrop" onClick={onClose} style={{ zIndex: 290 }}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(560px, 94vw)',
          maxHeight: '84vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          padding: 18,
          borderRadius: 14,
          background: 'rgba(18, 13, 10, 0.96)',
          border: '1px solid rgba(245, 166, 35, 0.45)',
          boxShadow: '0 28px 80px rgba(0,0,0,0.75)',
          color: '#fff7e6'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <small style={{ color: '#f5a623', fontWeight: 800, letterSpacing: '0.12em', fontSize: 10 }}>
              {site.city.toUpperCase()} · FALCHA CONVERSATION
            </small>
            <h3 style={{ margin: '2px 0 0', fontSize: 19 }}>{site.name}</h3>
          </div>
          <button type="button" className="x" onClick={onClose}>✕</button>
        </div>

        <div style={{ display: 'grid', gap: 8, maxHeight: 280, overflowY: 'auto', paddingRight: 4 }}>
          {turns.map((t, i) => (
            <div
              key={i}
              style={{
                alignSelf: t.mine ? 'end' : 'start',
                padding: '9px 12px',
                borderRadius: 10,
                background: t.mine ? 'rgba(245, 158, 11, 0.22)' : 'rgba(255,255,255,0.06)',
                border: t.mine ? '1px solid rgba(245,158,11,0.5)' : '1px solid rgba(255,255,255,0.1)',
                fontSize: 13
              }}
            >
              <div style={{ fontSize: 10, color: '#fbbf24', fontWeight: 700, marginBottom: 2 }}>
                {t.speaker} <span style={{ color: '#9ca3af', fontWeight: 500 }}>· {t.role}</span>
              </div>
              <div>{t.text}</div>
              {t.sub && <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3 }}>{t.sub}</div>}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[
            'K xa baa, malai yeta bata Siddhapokhari jane bato bataidinus na',
            'Bhaktapur Durbar jane bato?',
            'Dattatreya jane bato?',
            'Sahar ko bikas kasto bhairacha?'
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => replyWithRoute(preset)}
              style={{
                fontSize: 11,
                padding: '5px 9px',
                borderRadius: 99,
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#fde68a',
                cursor: 'pointer'
              }}
            >
              {preset}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            replyWithRoute(input);
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask in Nepali or English (e.g. Siddhapokhari jane bato?)..."
            style={{
              flex: 1,
              padding: '9px 12px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(245,166,35,0.35)',
              color: '#fff',
              fontSize: 13
            }}
          />
          <button
            type="submit"
            disabled={busy}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              border: 0,
              background: 'linear-gradient(90deg, #f59e0b, #ea580c)',
              color: '#111',
              fontWeight: 800,
              cursor: 'pointer'
            }}
          >
            {busy ? '...' : 'Ask'}
          </button>
        </form>
      </div>
    </div>
  );
}
