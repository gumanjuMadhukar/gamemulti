import { memo } from 'react';
import { EffectComposer, Bloom, BrightnessContrast, ChromaticAberration, GodRays, HueSaturation, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { UserSettings } from '../types';
import { QualityPreset } from '../utils/quality';
import { sunDisc } from './sunShadows';

const CA_OFFSET = new THREE.Vector2(0.00055, 0.00035);

/**
 * Film look for the city modes on the top preset only; too costly for Battle Arena.
 * Memoised because the composer rebuilds every pass whenever its children change, and App re-renders
 * many times a second with live telemetry.
 */
export const CityPostEffects = memo(function CityPostEffects({ quality: q, aa, film, sun }: { quality: QualityPreset; aa: UserSettings['aa']; film: boolean; /** A clear sky with the sun up */ sun: boolean }) {
  return (
    // Anything drawn through the composer skips the canvas's own edge smoothing, so it needs its own
    <EffectComposer multisampling={aa === 'msaa' || aa === 'max' ? 4 : 0}>
      {q.ao ? <N8AO halfRes aoRadius={1.8} distanceFalloff={1.1} intensity={2.7} /> : <></>}
      {q.bloom ? <Bloom mipmapBlur luminanceThreshold={0.95} luminanceSmoothing={0.35} intensity={0.42} radius={0.72} /> : <></>}
      {film && sun ? <GodRays sun={sunDisc} samples={40} density={0.94} decay={0.92} weight={0.22} exposure={0.34} clampMax={0.8} resolutionScale={0.5} blur /> : <></>}
      {film ? <ChromaticAberration blendFunction={BlendFunction.NORMAL} offset={CA_OFFSET} radialModulation modulationOffset={0.35} /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <HueSaturation saturation={-0.12} />
      <BrightnessContrast brightness={-0.01} contrast={0.11} />
      {/* Before the grain: smoothing edges must not mistake it for detail */}
      {aa === 'smaa' || aa === 'max' ? <SMAA /> : <></>}
      {film ? <Noise opacity={0.028} premultiply /> : <></>}
      {film ? <Vignette offset={0.28} darkness={0.52} /> : <></>}
    </EffectComposer>
  );
});
