import { useEffect, useMemo, useRef, useState } from 'react';
import { CITY_LIST, CityId, NEPAL_CITIES } from '../data/cities';
import { LANDMARKS, setMapPin } from '../data/kathmandu';
import { BUS_STOP_SPOT, HOSPITAL_SPOT } from '../scene/CityServices';
import { SHOPS } from '../data/shops';
import { JUDDHA_SALIK_SPOT, NEW_ROAD_GATE_SPOT } from '../scene/NewRoadGate';
import { RoadSeg } from '../types';
import { computeGpsRoute, routeDistance } from '../utils/gpsRouter';
import { ride } from '../utils/rideState';
import { facePoint, onTravel, teleportTo, travel } from '../utils/travel';
import { viceState } from '../utils/viceState';
import { loadRoutes, streetPaths, valley, VALLEY_BOUNDS, VALLEY_CITIES } from '../world/valleyStore';

interface GpsFix {
  lat: number;
  lon: number;
  acc: number;
  heading: number | null;
}

/** The three valley cities share one map, measured from Basantapur */
const origin = (city: CityId) => NEPAL_CITIES[VALLEY_CITIES.has(city) ? 'kathmandu' : city];

function latLonToLocal(lat: number, lon: number, city: CityId) {
  const c = origin(city);
  const mLon = 111320 * Math.cos((c.lat * Math.PI) / 180);
  return {
    x: (lon - c.lon) * mLon,
    z: (lat - c.lat) * -111132
  };
}

function localToLatLon(x: number, z: number, city: CityId) {
  const c = origin(city);
  const mLon = 111320 * Math.cos((c.lat * Math.PI) / 180);
  return {
    lat: c.lat - z / 111132,
    lon: c.lon + x / mLon
  };
}

function latLonToTile(lat: number, lon: number, z: number) {
  const n = Math.pow(2, z);
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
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
  free,
  onSelectTarget,
  onClose
}: {
  roads: RoadSeg[];
  cityId: CityId;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  targetId: string;
  /** Free Ride, where the player may jump to any marked place */
  free: boolean;
  onSelectTarget: (id: string) => void;
  onClose: () => void;
}) {
  const cvsRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1.2);
  // Where the middle of the map is, relative to the rider
  const [pan, setPan] = useState({ x: 0, z: 0 });
  const drag = useRef<{ x: number; y: number; px: number; pz: number; moved: boolean } | null>(null);
  const inValley = VALLEY_CITIES.has(cityId);
  const [streets, setStreets] = useState<Path2D[] | null>(null);
  const [query, setQuery] = useState('');
  const close = useRef(onClose);
  close.current = onClose;
  // Leaving closes the map, also when it was the T key
  useEffect(() => onTravel(() => { if (travel.to) close.current(); }), []);
  useEffect(() => {
    if (!inValley) return;
    let alive = true;
    loadRoutes().then(() => { if (alive) setStreets(streetPaths()); });
    return () => { alive = false; };
  }, [inValley]);
  const midX = playerX + pan.x;
  const midZ = playerZ + pan.z;
  const zoomBy = (k: number) => setZoom((z) => Math.max(inValley ? 0.016 : 0.45, Math.min(3.5, z * k)));
  const [tileMode, setTileMode] = useState(true);
  const [gpsOn, setGpsOn] = useState(false);
  const [followGps, setFollowGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('');
  const [gps, setGps] = useState<GpsFix | null>(null);
  const watchRef = useRef<number | null>(null);
  const tileCache = useRef(new Map<string, HTMLImageElement>());
  const [tileTick, setTileTick] = useState(0);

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
        setGpsStatus(`Live GPS ±${fix.acc}m · ${fix.lat.toFixed(4)}, ${fix.lon.toFixed(4)} (${NEPAL_CITIES[autoCity].name})`);
        if (followGps) {
          const local = latLonToLocal(fix.lat, fix.lon, cityId);
          // Clamp inside the rendered OSM city radius so the rider never lands on empty outer ground
          const b = VALLEY_BOUNDS;
          if (inValley ? local.x > b.minX && local.x < b.maxX && local.z > b.minZ && local.z < b.maxZ : Math.hypot(local.x, local.z) < 200) {
            window.dispatchEvent(new CustomEvent('empire:teleport', { detail: { x: local.x, z: local.z } }));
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

  // Render full interactive canvas map with real OpenStreetMap raster tiles underneath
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

    // Real OpenStreetMap background tiles (z=17 fits the city nicely at zoom ~1.2)
    if (tileMode) {
      const zTile = Math.max(11, Math.min(18, Math.round(17 + Math.log2(zoom))));
      const centerLL = localToLatLon(midX, midZ, cityId);
      const cTile = latLonToTile(centerLL.lat, centerLL.lon, zTile);
      const mPerPx = (156543.03392 * Math.cos((centerLL.lat * Math.PI) / 180)) / Math.pow(2, zTile);
      const tileScale = mPerPx * zoom;
      const drawSize = 256 * tileScale;

      const spanX = Math.ceil(W / drawSize / 2) + 1;
      const spanY = Math.ceil(H / drawSize / 2) + 1;
      const baseX = Math.floor(cTile.x);
      const baseY = Math.floor(cTile.y);

      c.save();
      c.globalAlpha = 0.72;
      for (let dx = -spanX; dx <= spanX; dx++) {
        for (let dy = -spanY; dy <= spanY; dy++) {
          const tx = baseX + dx;
          const ty = baseY + dy;
          const key = `${zTile}/${tx}/${ty}`;
          let img = tileCache.current.get(key);
          if (!img) {
            img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = `https://tile.openstreetmap.org/${zTile}/${tx}/${ty}.png`;
            img.onload = () => setTileTick((v) => v + 1);
            tileCache.current.set(key, img);
          }
          if (img.complete && img.naturalWidth > 0) {
            const sx = W / 2 + (tx - cTile.x) * drawSize;
            const sy = H / 2 + (ty - cTile.y) * drawSize;
            c.drawImage(img, sx, sy, drawSize + 0.5, drawSize + 0.5);
          }
        }
      }
      c.restore();
    } else {
      c.strokeStyle = 'rgba(255,255,255,0.05)';
      c.lineWidth = 1;
      for (let i = 0; i < W; i += 48) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, H); c.stroke(); }
      for (let j = 0; j < H; j += 48) { c.beginPath(); c.moveTo(0, j); c.lineTo(W, j); c.stroke(); }
    }

    c.save();
    c.translate(W / 2, H / 2);
    c.scale(zoom, zoom);
    c.translate(-midX, -midZ);

    // Local OSM road vectors (subtle highlight over real tiles)
    c.lineCap = 'round';
    if (streets && !tileMode) {
      // Side streets appear as the map gets closer
      const shown = zoom < 0.05 ? 2 : zoom < 0.12 ? 3 : zoom < 0.3 ? 4 : 6;
      for (let k = shown - 1; k >= 0; k--) {
        c.lineWidth = [3.4, 3, 2.4, 1.9, 1.3, 1][k] / zoom * Math.max(1, Math.min(2.6, zoom * 2));
        c.strokeStyle = ['#e0a04a', '#cfa868', '#a9a08e', '#838b90', '#5d676d', '#4b5459'][k];
        c.stroke(streets[k]);
      }
    } else {
      c.lineWidth = (tileMode ? 2.5 : 5.5) / Math.max(0.6, zoom * 0.7);
      c.strokeStyle = tileMode ? 'rgba(255, 224, 150, 0.35)' : '#536068';
      c.stroke(roadPath);
    }

    // Names of towns and neighbourhoods, as many as fit
    if (inValley && !tileMode) {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const taken: [number, number, number, number][] = [];
      const wanted = zoom < 0.05 ? ['city', 'town'] : zoom < 0.16 ? ['city', 'town', 'suburb'] : ['city', 'town', 'suburb', 'quarter', 'village', 'neighbourhood'];
      for (const pl of valley.places) {
        if (!wanted.includes(pl.kind)) continue;
        const sx = (pl.x - midX) * zoom, sy = (pl.z - midZ) * zoom;
        if (Math.abs(sx) > W / 2 || Math.abs(sy) > H / 2) continue;
        const big = pl.kind === 'city' ? 16 : pl.kind === 'town' ? 13 : 11;
        const half = pl.name.length * big * 0.3;
        if (taken.some(([a, b, h, t]) => Math.abs(a - sx) < h + half && Math.abs(b - sy) < (t + big) * 0.7)) continue;
        taken.push([sx, sy, half, big]);
        c.font = `600 ${big / zoom}px "Barlow", sans-serif`;
        c.lineWidth = 3 / zoom;
        c.strokeStyle = '#121619';
        c.strokeText(pl.name, pl.x, pl.z);
        c.fillStyle = pl.kind === 'city' ? '#ffffff' : '#c8d0d4';
        c.fillText(pl.name, pl.x, pl.z);
      }
      for (const [fx, fz] of valley.fuel) if (zoom > 0.1) { c.fillStyle = '#eab308'; c.fillRect(fx - 3 / zoom, fz - 3 / zoom, 6 / zoom, 6 / zoom); }
    }

    // Active navigation route line — real road-following GPS path!
    const hasMission = viceState.active && !!viceState.activeMissionId;
    const target = LANDMARKS.find((l) => l.id === targetId);
    const destX = hasMission ? viceState.objectiveX : target?.x;
    const destZ = hasMission ? viceState.objectiveZ : target?.z;
    const destColor = hasMission ? (viceState.objectiveColor || '#00f5d4') : '#ff6b2b';
    if (destX !== undefined && destZ !== undefined) {
      const gpsPts = computeGpsRoute(roads, playerX, playerZ, destX, destZ);
      if (gpsPts.length >= 2) {
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(gpsPts[0].x, gpsPts[0].z);
        for (let i = 1; i < gpsPts.length; i++) c.lineTo(gpsPts[i].x, gpsPts[i].z);
        c.lineWidth = 7.5 / Math.max(0.7, zoom * 0.65);
        c.strokeStyle = hasMission ? 'rgba(0, 245, 212, 0.35)' : 'rgba(255, 107, 43, 0.35)';
        c.stroke();
        c.lineWidth = 3.2 / Math.max(0.7, zoom * 0.65);
        c.strokeStyle = hasMission ? '#00f5d4' : '#ff7a3c';
        c.stroke();
      }
      // Pulsing destination pin
      c.beginPath();
      c.arc(destX, destZ, 11 / Math.max(0.7, zoom * 0.7), 0, Math.PI * 2);
      c.strokeStyle = destColor;
      c.lineWidth = 2.4 / Math.max(0.7, zoom * 0.7);
      c.stroke();
      c.beginPath();
      c.arc(destX, destZ, 5 / Math.max(0.7, zoom * 0.7), 0, Math.PI * 2);
      c.fillStyle = destColor;
      c.fill();
    }

    // Vice City police, mission start, business & syndicate blips
    if (viceState.active) {
      for (const b of viceState.blips) {
        if (b.kind === 'business') {
          c.fillStyle = '#00f5d4';
          c.fillRect(b.x - 6, b.z - 6, 12, 12);
          c.fillStyle = '#0b0f14';
          c.font = 'bold 9px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('$', b.x, b.z + 0.5);
        } else if (b.kind === 'mission') {
          c.beginPath();
          c.arc(b.x, b.z, 7.5, 0, Math.PI * 2);
          c.fillStyle = '#ff2e97';
          c.fill();
          c.fillStyle = '#fff';
          c.font = 'bold 8px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('M', b.x, b.z + 0.5);
        } else if (b.kind === 'police') {
          c.beginPath();
          c.arc(b.x, b.z, 7, 0, Math.PI * 2);
          c.fillStyle = '#ef4444';
          c.strokeStyle = '#3b82f6';
          c.lineWidth = 2.5;
          c.fill();
          c.stroke();
        } else if (b.kind === 'enemy') {
          c.beginPath();
          c.arc(b.x, b.z, 5.5, 0, Math.PI * 2);
          c.fillStyle = '#dc2626';
          c.fill();
        }
      }
    }

    // Service Pins: Petrol Pump, Hospital, Kirana Shop, Bus Stop
    const drawBadge = (x: number, z: number, label: string, bg: string, fg = '#fff') => {
      c.fillStyle = bg;
      c.fillRect(x - 8, z - 8, 16, 16);
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1.5;
      c.strokeRect(x - 8, z - 8, 16, 16);
      c.fillStyle = fg;
      c.font = 'bold 10px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, x, z + 0.5);
    };
    if (ride.pump) drawBadge(ride.pump.x, ride.pump.z, 'P', '#eab308', '#111');
    drawBadge(HOSPITAL_SPOT.x, HOSPITAL_SPOT.z, 'H', '#dc2626', '#fff');
    for (const s of SHOPS) drawBadge(s.x, s.z, 'S', '#16a34a', '#fff');
    drawBadge(BUS_STOP_SPOT.x, BUS_STOP_SPOT.z, 'B', '#0ea5e9', '#fff');
    if (cityId === 'kathmandu') {
      drawBadge(JUDDHA_SALIK_SPOT.x, JUDDHA_SALIK_SPOT.z, 'J', '#a16207', '#fff');
      drawBadge(NEW_ROAD_GATE_SPOT.x, NEW_ROAD_GATE_SPOT.z, 'G', '#14532d', '#fff');
    }

    // Landmarks with simple screen-space decluttering so labels stay crisp
    const placed: { x: number; y: number }[] = [];
    const px = 1 / Math.max(zoom, 0.016);
    for (const lm of [...LANDMARKS].sort((a, b) => Number(b.id === targetId) - Number(a.id === targetId))) {
      const active = lm.id === targetId;
      if (Math.abs(lm.x - midX) * zoom > W / 2 || Math.abs(lm.z - midZ) * zoom > H / 2) continue;
      if (!active && placed.some((q) => Math.abs(q.x - lm.x) < 14 * px && Math.abs(q.y - lm.z) < 14 * px)) continue;
      c.beginPath();
      c.arc(lm.x, lm.z, (active ? 7 : 4.5) * px, 0, Math.PI * 2);
      c.fillStyle = active ? '#ff7a3c' : '#f8fafc';
      c.strokeStyle = '#0f172a';
      c.lineWidth = 2 * px;
      c.fill();
      c.stroke();
      const crowded = !active && placed.some((q) => Math.abs(q.x - lm.x) < 120 * px && Math.abs(q.y - lm.z) < 15 * px);
      placed.push({ x: lm.x, y: lm.z });
      if (crowded || (!active && zoom < 0.06)) continue; // far out, the town names are enough
      c.font = `${active ? '700' : '600'} ${11 * px}px sans-serif`;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.lineWidth = 3 * px;
      c.strokeStyle = '#0b0f14';
      c.strokeText(lm.name, lm.x + 10 * px, lm.z);
      c.fillStyle = active ? '#ffd0a1' : '#ffffff';
      c.fillText(lm.name, lm.x + 10 * px, lm.z);
    }

    // Live GPS blue pulse dot
    if (gpsLocal) {
      c.beginPath();
      c.arc(gpsLocal.x, gpsLocal.z, 13, 0, Math.PI * 2);
      c.fillStyle = 'rgba(59, 130, 246, 0.30)';
      c.fill();
      c.beginPath();
      c.arc(gpsLocal.x, gpsLocal.z, 5.5, 0, Math.PI * 2);
      c.fillStyle = '#3b82f6';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.fill();
      c.stroke();
    }

    // Player heading arrow + soft FOV vision cone
    c.save();
    c.translate(playerX, playerZ);
    c.rotate(-playerYaw);
    if (zoom < 0.8) c.scale(0.8 / zoom, 0.8 / zoom);
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 26 / Math.max(0.6, zoom * 0.8), -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    c.closePath();
    c.fillStyle = viceState.active ? 'rgba(0, 245, 212, 0.2)' : 'rgba(255, 255, 255, 0.16)';
    c.fill();
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(7.5, 8);
    c.lineTo(0, 4);
    c.lineTo(-7.5, 8);
    c.closePath();
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#0b0d0f';
    c.lineWidth = 2.5;
    c.fill();
    c.stroke();
    c.restore();

    c.restore();
  }, [roadPath, roads, zoom, midX, midZ, streets, inValley, tileMode, tileTick, cityId, playerX, playerZ, playerYaw, targetId, gpsLocal]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cvs = cvsRef.current;
    if (!cvs) return;
    const rect = cvs.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * cvs.width;
    const cy = ((e.clientY - rect.top) / rect.height) * cvs.height;
    const wx = (cx - cvs.width / 2) / zoom + midX;
    const wz = (cy - cvs.height / 2) / zoom + midZ;

    let best = null as (typeof LANDMARKS)[number] | null;
    let minD = 16 / Math.min(zoom, 0.6);
    for (const lm of LANDMARKS) {
      if (lm.id === 'pin') continue; // a click beside the old pin moves it
      const d = Math.hypot(lm.x - wx, lm.z - wz);
      if (d < minD) { minD = d; best = lm; }
    }
    if (best) choose(best.id, best.x, best.z);
    else pick('Pinned place', wx, wz);
  };

  const pick = (name: string, x: number, z: number) => {
    setMapPin(name, x, z);
    choose('pin', x, z);
  };
  const choose = (id: string, x: number, z: number) => {
    onSelectTarget(id);
    facePoint(x, z);
  };
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const all = [...LANDMARKS.filter((l) => l.id !== 'pin').map((l) => ({ name: l.name, ne: l.ne, x: l.x, z: l.z, id: l.id })), ...valley.places.map((p) => ({ name: p.name, ne: p.ne, x: p.x, z: p.z, id: '' }))];
    // A landmark and the town around it can share a name: keep the landmark
    return all.filter((p, i) => all.findIndex((o) => o.name === p.name && Math.hypot(o.x - p.x, o.z - p.z) < 1500) === i).filter((p) => p.name.toLowerCase().includes(q) || p.ne.includes(query.trim())).sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q))).slice(0, 7);
  }, [query]);
  const go = () => {
    const to = LANDMARKS.find((l) => l.id === targetId);
    if (to && !hasMission) teleportTo(to.x, to.z, to.name, roads, inValley);
  };

  const hasMission = viceState.active && !!viceState.activeMissionId;
  const target = LANDMARKS.find((l) => l.id === targetId) || LANDMARKS[0];
  const destX = hasMission ? viceState.objectiveX : target.x;
  const destZ = hasMission ? viceState.objectiveZ : target.z;
  const gpsLen = useMemo(() => routeDistance(computeGpsRoute(roads, playerX, playerZ, destX, destZ)), [roads, playerX, playerZ, destX, destZ]);
  const dist = Math.round(Math.hypot(destX - playerX, destZ - playerZ));
  const dir = cardinalOf(destX - playerX, destZ - playerZ);

  const far = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

  return (
    <div className="imap-backdrop" onClick={onClose}>
      <div className="imap-card" onClick={(e) => e.stopPropagation()}>
        <div className="imap-head">
          <div>
            <h3>{inValley ? 'Kathmandu Valley' : NEPAL_CITIES[cityId].name}</h3>
            <small>
              To <b>{hasMission ? viceState.objectiveLabel : target.name}</b> · {far(dist)} {dir} · {far(gpsLen)} by road
            </small>
          </div>
          <div className="imap-actions">
            <button type="button" onClick={() => setTileMode((v) => !v)}>
              {tileMode ? 'OSM Map' : 'Vector'}
            </button>
            <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)}>−</button>
            <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.5)}>+</button>
            {inValley && <button type="button" onClick={() => { setTileMode(false); setZoom(0.0245); setPan({ x: 2500 - playerX, z: 1300 - playerZ }); }}>Whole valley</button>}
            {(pan.x !== 0 || pan.z !== 0) && <button type="button" onClick={() => { setPan({ x: 0, z: 0 }); setZoom(1.2); }}>Back to me</button>}
            <button
              type="button"
              className={gpsOn ? 'gps-btn on' : 'gps-btn'}
              onClick={() => setGpsOn((v) => !v)}
            >
              {gpsOn ? '● Live GPS' : 'Use Live GPS'}
            </button>
            <button type="button" className="rd-close" onClick={onClose}>✕</button>
          </div>
        </div>

        <canvas
          ref={cvsRef}
          className="imap-canvas"
          width={680}
          height={410}
          onClick={(e) => { if (!drag.current?.moved) handleCanvasClick(e); drag.current = null; }}
          onDoubleClick={() => { if (free) go(); }}
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, px: pan.x, pz: pan.z, moved: false }; }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !e.buttons) return;
            const k = e.currentTarget.width / e.currentTarget.getBoundingClientRect().width / zoom;
            if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
            d.moved = true;
            setPan({ x: d.px - (e.clientX - d.x) * k, z: d.pz - (e.clientY - d.y) * k });
          }}
          onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.25 : 0.8)}
        />

        {inValley && (
          <div className="imap-search">
            <input type="search" aria-label="Search the valley" placeholder="Search a temple, neighbourhood or town" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
            {found.length > 0 && (
              <ul>{found.map((p, i) => (
                <li key={`${p.name}${i}`}><button type="button" onClick={() => { if (p.id) choose(p.id, p.x, p.z); else pick(p.name, p.x, p.z); setPan({ x: p.x - playerX, z: p.z - playerZ }); setZoom((z) => Math.max(z, 0.5)); setQuery(''); }}><b>{p.name}</b> <span lang="ne">{p.ne}</span><small>{far(Math.round(Math.hypot(p.x - playerX, p.z - playerZ)))}</small></button></li>
              ))}</ul>
            )}
          </div>
        )}
        <div className="imap-foot">
          <div className="imap-chips">
            <button
              type="button"
              className={followGps ? 'chip on' : 'chip'}
              onClick={() => setFollowGps((v) => !v)}
            >
              Follow GPS: {followGps ? 'ON' : 'OFF'}
            </button>
            {(free || (inValley && !hasMission && dist > 60)) && <button type="button" className={free ? 'chip teleport' : 'chip on'} onClick={go}>{free ? <>Teleport to {target.name} <kbd>T</kbd></> : `Travel to ${target.name}`}</button>}
          </div>
          {free && <small>Click the map to mark a place and face it. Double-click to go there at once.</small>}
          {gpsStatus && <small className="gps-status">{gpsStatus}</small>}
        </div>
      </div>
    </div>
  );
}
