import { useEffect, useMemo } from 'react';
import {
  BlowingPapers,
  HeritageLamp,
  NepalFlag,
  StreetBanner
} from '../models/Decor';
import {
  BrickStack,
  Dustbin,
  ElectricPole,
  GarbageCluster,
  IronRailing,
  StoneBollard,
  TrafficCone
} from '../models/Props';
import { RoadSeg } from '../types';
import { bannerTexture } from '../utils/textures';
import { Foliage, Plant } from './Foliage';
import { StaticBatch } from './StaticBatch';

const PLAZA_BUSHES: Plant[] = [
  [-15.5, 11.5, 1.1], [-20, 4, 1.25], [-1, -7.5, 0.95], [5.2, -2.5, 0.9], [19.2, -3.5, 1.15], [22.4, -6.5, 1.3], [16.5, 10.2, 1.0]
].map(([x, z, scale]) => ({ x, z, scale, bush: true }));

export function StreetClutter({ roads, trees }: { roads: RoadSeg[]; trees: [number, number][] }) {
  const banners = useMemo(() => [bannerTexture('इन्द्रजात्रा महोत्सव', 'Basantapur, Kathmandu', '#5e1a18'), bannerTexture('नेपाल भ्रमण वर्ष', 'Visit Nepal', '#1d3450')], []);
  useEffect(() => () => banners.forEach((b) => b.dispose()), [banners]);
  const roadsideItems = useMemo(() => {
    const out: { x: number; z: number; rotY: number; kind: number }[] = [];
    roads.forEach((seg, i) => {
      if (i % 7 !== 0 || seg.len < 6) return;
      if (out.length >= 72) return;
      const side = i % 14 === 0 ? 1 : -1;
      const off = seg.width * 0.62 * side;
      out.push({
        x: seg.x + Math.cos(seg.rotY) * off,
        z: seg.z - Math.sin(seg.rotY) * off,
        rotY: seg.rotY + Math.PI / 2,
        kind: i % 6
      });
    });
    return out;
  }, [roads]);
  const plants = useMemo<Plant[]>(() => [
    ...PLAZA_BUSHES,
    ...roadsideItems.filter((r) => r.kind === 1).map((r, i) => ({ x: r.x, z: r.z, scale: 0.9 + (i % 3) * 0.2, bush: true })),
    ...trees.map(([x, z], i) => ({ x, z, scale: 0.95 + (i % 5) * 0.13 }))
  ], [roadsideItems, trees]);

  return (
    <group name="street-clutter">
      <Foliage plants={plants} />
      <StaticBatch rebuildKey={roadsideItems}>
      <IronRailing x={-16} z={10} len={8} rotY={0.25} />
      <IronRailing x={-12} z={-1} len={6} rotY={-0.35} />
      <IronRailing x={4} z={9} len={7} rotY={0.05} />
      <IronRailing x={21} z={10} len={6.5} rotY={0.2} />

      <Dustbin x={-5.8} z={-3.5} color="#2d5540" />
      <Dustbin x={9.2} z={-0.2} color="#2b4664" />
      <Dustbin x={-17.5} z={10.6} color="#2d5540" />
      <Dustbin x={22.5} z={3.2} color="#7c5a2c" />

      {[
        [-9.6, 1.2],
        [22.4, -1.8]
      ].map(([gx, gz], i) => (
        <GarbageCluster key={`gb-${i}`} x={gx} z={gz} seed={i + 1} />
      ))}

      {[[-3.5, 4.5], [1.2, 4.5], [5.8, 4.5], [10.4, 2.2], [14.2, 2.2]].map(([px, pz], i) => (
        <StoneBollard key={`bol-${i}`} x={px} z={pz} />
      ))}

      <BrickStack x={24} z={9.5} />
      <BrickStack x={-29} z={6.2} />
      <TrafficCone x={4.8} z={12.5} />
      <TrafficCone x={6.0} z={13.1} />

      <ElectricPole x={-14} z={-8} rotY={0.2} />
      <ElectricPole x={23} z={-4} rotY={-0.3} />

      <HeritageLamp x={-2} z={5} />
      <HeritageLamp x={8} z={5} />
      <HeritageLamp x={-13} z={12} />
      <HeritageLamp x={20} z={1} />
      <StreetBanner x={-4} z={-9} rotY={0.18} map={banners[0]} />
      <StreetBanner x={16} z={11} rotY={-0.25} map={banners[1]} />
      {/* Authentic Waving Nepal Flags, Festival Banners, Heritage Lamps & Blowing Papers */}

      {roadsideItems.map((it, i) => {
        if (it.kind === 0) return <Dustbin key={`rs-${i}`} x={it.x} z={it.z} color={i % 2 === 0 ? '#2d5540' : '#2b4664'} />;
        if (it.kind === 1) return null;
        if (it.kind === 2) return <GarbageCluster key={`rs-${i}`} x={it.x} z={it.z} seed={i} />;
        if (it.kind === 3) return <IronRailing key={`rs-${i}`} x={it.x} z={it.z} len={4.5} rotY={it.rotY} />;
        if (it.kind === 4) return <ElectricPole key={`rs-${i}`} x={it.x} z={it.z} rotY={it.rotY} />;
        return <TrafficCone key={`rs-${i}`} x={it.x} z={it.z} />;
      })}
      </StaticBatch>
      <NepalFlag x={-19} z={14} height={7.2} />
      <NepalFlag x={24} z={-1} height={6.8} />
      <BlowingPapers />
    </group>
  );
}
