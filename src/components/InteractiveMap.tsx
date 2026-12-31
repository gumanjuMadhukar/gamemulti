import { useEffect, useMemo, useRef, useState } from 'react';
import { CITY_LIST, CityId, NEPAL_CITIES } from '../data/cities';
import { LANDMARKS } from '../data/kathmandu';
import { RoadSeg } from '../types';
import { ride } from '../utils/rideState';

interface GpsFix {
  lat: number;
  lon: number;
  acc: number;
  heading: number | null;
}

const KNOWN_SPOTS = [
  { label: 'Bhaktapur Sallaghari', lat: 27.6715, lon: 85.4110, city: 'bhaktapur' as CityId },
  { label: 'Bhaktapur Durbar Square', lat: 27.6722, lon: 85.4283, city: 'bhaktapur' as CityId },
  { label: 'Basantapur, Kathmandu', lat: 27.7042, lon: 85.3068, city: 'kathmandu' as CityId }
];

function latLonToLocal(lat: number, lon: number, city: CityId) {
  const c = NEPAL_CITIES[city];
  const mLon = 111320 * Math.cos((c.lat * Math.PI) / 180);
  return {
    x: (lon - c.lon) * mLon,
    z: (lat - c.lat) * -111132
  };
}

function nearestCity(lat: number, lon: number): CityId {
  let best: CityId = 'kathmandu';
  let minD = Infinity;
  for (const c of CITY_LIST) {
    const d = Math.hypot(lat - c.lat, lon - c.lon);
    if (d < minD) { minD = d; best = c.id; }
  }
  return best;
}

function cardinalOf(dx: number, dz: number) {
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function InteractiveMap({
  roads,
  cityId,
  playerX,
  playerZ,
  playerYaw,
  targetId,
  onSelectTarget,
  onSelectCity,
  onClose
}: {
  roads: RoadSeg[];
  cityId: CityId;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  targetId: string;
  onSelectTarget: (id: string) => void;
  onSelectCity: (city: CityId) => void;
  onClose: () => void;
}) {
  const cvsRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1.25);
  const [gpsOn, setGpsOn] = useState(false);
  const [followGps, setFollowGps] = useState(true);
  const [gpsStatus, setGpsStatus] = useState('');
  const [gps, setGps] = useState<GpsFix | null>(null);
  const watchRef = useRef<number | null>(null);

  const roadPath = useMemo(() => {
    const p = new Path2D();
    for (const r of roads) {
      const dx = (Math.sin(r.rotY) * r.len) / 2;
      const dz = (Math.cos(r.rotY) * r.len) / 2;
      p.moveTo(r.x - dx, r.z - dz);
      p.lineTo(r.x + dx, r.z + dz);
    }
    return p;
  }, [roads]);

  // Real-world browser GPS watchPosition
  useEffect(() => {
    if (!gpsOn) {
      if (watchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation not supported in this browser.');
      return;
    }
    setGpsStatus('Requesting live GPS location...');
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const fix: GpsFix = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          acc: Math.round(pos.coords.accuracy),
          heading: pos.coords.heading
        };
        setGps(fix);
        const autoCity = nearestCity(fix.lat, fix.lon);
        setGpsStatus(`Live GPS ±${fix.acc}m · Nearest: ${NEPAL_CITIES[autoCity].name}`);
        if (followGps) {
          const local = latLonToLocal(fix.lat, fix.lon, cityId);
          // Only sync rider inside reasonable map radius so they don't teleport 1000km away
          if (Math.hypot(local.x, local.z) < 2200) {
            window.dispatchEvent(new CustomEvent('yatra:teleport', { detail: { x: local.x, z: local.z } }));
          }
        }
      },
      (err) => {
        setGpsStatus(`GPS error: ${err.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 12000 }
    );
    return () => {
      if (watchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
    };
  }, [gpsOn, followGps, cityId]);

  const gpsLocal = gps ? latLonToLocal(gps.lat, gps.lon, cityId) : null;

  // Render full interactive canvas map
  useEffect(() => {
    const cvs = cvsRef.current;
    if (!cvs) return;
    const c = cvs.getContext('2d');
    if (!c) return;
    const W = cvs.width;
    const H = cvs.height;

    c.clearRect(0, 0, W, H);
    c.fillStyle = '#121619';
    c.fillRect(0, 0, W, H);

    // Subtle grid lines
    c.strokeStyle = 'rgba(255,255,255,0.04)';
    c.lineWidth = 1;
    for (let i = 0; i < W; i += 48) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, H); c.stroke(); }
    for (let j = 0; j < H; j += 48) { c.beginPath(); c.moveTo(0, j); c.lineTo(W, j); c.stroke(); }

    c.save();
    c.translate(W / 2, H / 2);
    c.scale(zoom, zoom);
    c.translate(-playerX, -playerZ);

    // Roads
    c.lineCap = 'round';
    c.lineWidth = 6 / Math.max(0.6, zoom * 0.7);
    c.strokeStyle = '#090b0d';
    c.stroke(roadPath);
    c.lineWidth = 4 / Math.max(0.6, zoom * 0.7);
    c.strokeStyle = '#536068';
    c.stroke(roadPath);

    // Active navigation route line
    const target = LANDMARKS.find((l) => l.id === targetId);
    if (target) {
      c.lineWidth = 2.6 / Math.max(0.7, zoom * 0.6);
      c.strokeStyle = '#ff7a3c';
      c.setLineDash([6, 6]);
      c.beginPath();
      c.moveTo(playerX, playerZ);
      c.lineTo(target.x, target.z);
      c.stroke();
      c.setLineDash([]);
    }

    // Petrol pump marker
    if (ride.pump) {
      c.fillStyle = '#e8b23a';
      c.fillRect(ride.pump.x - 7, ride.pump.z - 7, 14, 14);
      c.fillStyle = '#14181b';
      c.font = 'bold 10px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('P', ride.pump.x, ride.pump.z + 0.5);
    }

    // Landmarks
    for (const lm of LANDMARKS) {
      const active = lm.id === targetId;
      c.beginPath();
      c.arc(lm.x, lm.z, active ? 7 : 5, 0, Math.PI * 2);
      c.fillStyle = active ? '#ff7a3c' : '#d9dcdd';
      c.fill();
      c.font = `${active ? '700' : '600'} 11px sans-serif`;
      c.fillStyle = active ? '#ffcf99' : '#f1f5f9';
      c.textAlign = 'left';
      c.fillText(lm.name, lm.x + 10, lm.z + 4);
    }

    // Live GPS blue pulse dot
    if (gpsLocal) {
      c.beginPath();
      c.arc(gpsLocal.x, gpsLocal.z, 12, 0, Math.PI * 2);
      c.fillStyle = 'rgba(59, 130, 246, 0.28)';
      c.fill();
      c.beginPath();
      c.arc(gpsLocal.x, gpsLocal.z, 5.5, 0, Math.PI * 2);
      c.fillStyle = '#3b82f6';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.fill();
      c.stroke();
    }

    // Player heading arrow
    c.save();
    c.translate(playerX, playerZ);
    c.rotate(-playerYaw);
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(7, 8);
    c.lineTo(0, 4);
    c.lineTo(-7, 8);
    c.closePath();
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#0b0d0f';
    c.lineWidth = 2.5;
    c.fill();
    c.stroke();
    c.restore();

    c.restore();
  }, [roadPath, zoom, playerX, playerZ, playerYaw, targetId, gpsLocal]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cvs = cvsRef.current;
    if (!cvs) return;
    const rect = cvs.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * cvs.width;
    const cy = ((e.clientY - rect.top) / rect.height) * cvs.height;
    const wx = (cx - cvs.width / 2) / zoom + playerX;
    const wz = (cy - cvs.height / 2) / zoom + playerZ;

    // Pick closest landmark within 26 m
    let best = null as (typeof LANDMARKS)[number] | null;
    let minD = 26;
    for (const lm of LANDMARKS) {
      const d = Math.hypot(lm.x - wx, lm.z - wz);
      if (d < minD) { minD = d; best = lm; }
    }
    if (best) {
      onSelectTarget(best.id);
    }
  };

  const target = LANDMARKS.find((l) => l.id === targetId) || LANDMARKS[0];
  const dist = Math.round(Math.hypot(target.x - playerX, target.z - playerZ));
  const dir = cardinalOf(target.x - playerX, target.z - playerZ);

  return (
    <div className="imap-backdrop" onClick={onClose}>
      <div className="imap-card" onClick={(e) => e.stopPropagation()}>
        <div className="imap-head">
          <div>
            <h3>{NEPAL_CITIES[cityId].name} Interactive Map</h3>
            <small>
              Heading to <b>{target.name}</b> · {dist} m ({dir}) · Click any landmark to navigate
            </small>
          </div>
          <div className="imap-actions">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.45, z - 0.25))}>−</button>
            <button type="button" onClick={() => setZoom((z) => Math.min(3.5, z + 0.25))}>+</button>
            <button
              type="button"
              className={gpsOn ? 'gps-btn on' : 'gps-btn'}
              onClick={() => setGpsOn((v) => !v)}
            >
              {gpsOn ? '● Live GPS ON' : 'Use Live GPS'}
            </button>
            <button type="button" className="rd-close" onClick={onClose}>✕</button>
          </div>
        </div>

        <canvas
          ref={cvsRef}
          className="imap-canvas"
          width={680}
          height={410}
          onClick={handleCanvasClick}
        />

        <div className="imap-foot">
          <div className="imap-chips">
            <button
              type="button"
              className={followGps ? 'chip on' : 'chip'}
              onClick={() => setFollowGps((v) => !v)}
            >
              Follow Live GPS: {followGps ? 'ON' : 'OFF'}
            </button>
            {KNOWN_SPOTS.map((s) => (
              <button
                key={s.label}
                type="button"
                className="chip"
                onClick={() => {
                  onSelectCity(s.city);
                  setGps({ lat: s.lat, lon: s.lon, acc: 5, heading: null });
                  setGpsStatus(`Home pin set: ${s.label} (${s.lat.toFixed(4)}, ${s.lon.toFixed(4)})`);
                  const local = latLonToLocal(s.lat, s.lon, s.city);
                  window.dispatchEvent(new CustomEvent('yatra:teleport', { detail: { x: Math.max(-180, Math.min(180, local.x * 0.1)), z: Math.max(-180, Math.min(180, local.z * 0.1)) } }));
                }}
              >
                📍 {s.label}
              </button>
            ))}
          </div>
          {gpsStatus && <small className="gps-status">{gpsStatus}</small>}
        </div>
      </div>
    </div>
  );
}
