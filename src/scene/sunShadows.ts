import * as THREE from 'three';

/** Shadow window around the player, shared so moving casters can ask for a redraw only when it would show. */
export const shadowWindow = { x: 0, z: 0, range: 40, moverNear: false };

/** Call each frame for anything that moves and casts a shadow. */
export function noteShadowMover(x: number, z: number) {
  if (Math.abs(x - shadowWindow.x) < shadowWindow.range && Math.abs(z - shadowWindow.z) < shadowWindow.range) shadowWindow.moverNear = true;
}

/** The sun as an object, which the light shafts need; the sky draws the visible disc in the same place */
export const sunDisc = new THREE.Mesh(
  new THREE.SphereGeometry(1, 20, 14),
  new THREE.MeshBasicMaterial({ color: '#fff1d6', transparent: true, depthWrite: false, fog: false })
);
sunDisc.scale.setScalar(26);
sunDisc.frustumCulled = false;

/** Marks the second shadow map of the sun. Soft PCF shadows do not use the radius, so it is free to carry this. */
export const FAR_CASCADE = -1;

/**
 * Two shadow maps for one sun: a sharp one around the player and a wide one for streets and buildings further
 * away. Changing the shared lighting code makes it work for every material, including the city's own.
 */
function joinCascades() {
  const from = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(from)) return false;
  const sample = (n: number) => `getShadow( directionalShadowMap[ ${n} ], directionalLightShadows[ ${n} ].shadowMapSize, directionalLightShadows[ ${n} ].shadowIntensity, directionalLightShadows[ ${n} ].shadowBias, 1.0, vDirectionalShadowCoord[ ${n} ] )`;
  THREE.ShaderChunk.lights_fragment_begin = chunk.replace(from, `
		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX < 2
		if ( directionalLightShadows[ 1 ].shadowRadius < 0.0 ) {
			#if UNROLLED_LOOP_INDEX == 0
			if ( directLight.visible && receiveShadow ) {
				vec2 sunEdge = abs( vDirectionalShadowCoord[ 0 ].xy * 2.0 - 1.0 );
				float sunFar = smoothstep( 0.8, 0.95, max( sunEdge.x, sunEdge.y ) );
				float sunLit = sunFar < 1.0 ? ${sample(0)} : 1.0;
				if ( sunFar > 0.0 ) sunLit = mix( sunLit, ${sample(1)}, sunFar );
				directLight.color *= sunLit;
			}
			#else
			directLight.color = vec3( 0.0 );
			#endif
		} else
		#endif
		${from}`);
  return true;
}
export const cascadesReady = joinCascades();
