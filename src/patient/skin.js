// Clinical skin-appearance shader layer for the avatars (patient and staff).
// Injected into the standard three.js PBR materials so the signs a nurse is
// trained to notice can be shown on the real skin texture:
//   pallor (ashen grey), central cyanosis (lips), flushing/erythema, urticaria (hives),
//   mottling, diaphoresis (sweat sheen and beads, strongest on the forehead and upper lip).
// v4 adds a cheap subsurface-scattering approximation (light wraps round the
// face and bleeds red at the shadow edge, as it does through real skin instead of
// stopping hard like on plastic) and optional re-dyeing of clothing (staff scrubs).
// Skin is separated from clothing and hair by a colour heuristic in the shader,
// so no extra mask textures are needed.
import * as THREE from 'three';

export function createSkinUniforms() {
  return {
    uPallor: { value: 0 }, uCyan: { value: 0 }, uFlush: { value: 0 },
    uHives: { value: 0 }, uSweat: { value: 0 }, uMottle: { value: 0 },
    // capillary refill: skin blanched under a fingertip press, refilling over time
    uBlanchPos: { value: new THREE.Vector3(0, -10, 0) }, uBlanchR: { value: 0.018 }, uBlanchAmt: { value: 0 },
    // subsurface scattering strength (0 = plain PBR)
    uSSS: { value: 1 },
    // clothing re-dye (used for staff scrubs): colour and amount
    uCloth: { value: new THREE.Color('#3f74ad') }, uClothAmt: { value: 0 },
  };
}

const GLSL_COMMON = /* glsl */`
varying float vSkinRegion;
varying float vSweatRegion;
varying vec3 vBlWorld;
uniform vec3 uBlanchPos; uniform float uBlanchR; uniform float uBlanchAmt;
uniform float uPallor; uniform float uCyan; uniform float uFlush; uniform float uHives; uniform float uSweat; uniform float uMottle;
uniform float uSSS; uniform vec3 uCloth; uniform float uClothAmt;
float gSkin = 0.0;
float skHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float skNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skHash(i), skHash(i + vec2(1,0)), f.x), mix(skHash(i + vec2(0,1)), skHash(i + vec2(1,1)), f.x), f.y); }
`;

const GLSL_COLOR = /* glsl */`
float skinMask = 0.0; float lipMask = 0.0; float sweatBead = 0.0;
{
  vec3 c = diffuseColor.rgb;
  vec3 sc = sqrt(max(c, vec3(0.0)));
  float mx = max(sc.r, max(sc.g, sc.b)); float mn = min(sc.r, min(sc.g, sc.b));
  float sat = (mx - mn) / max(mx, 1e-3);
  skinMask = vSkinRegion * smoothstep(0.10, 0.22, sat) * (1.0 - smoothstep(0.66, 0.82, sat)) * smoothstep(0.16, 0.30, mx)
           * step(sc.b, sc.g + 0.03) * step(sc.g, sc.r + 0.01);
  lipMask = skinMask * smoothstep(0.06, 0.16, (sc.r - sc.g) - (sc.g - sc.b) * 0.6);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  #ifdef CLOTH_TINT
  // staff clothing: re-dye everything that is not skin, keeping folds and seams
  float cloth = (1.0 - smoothstep(0.02, 0.35, skinMask)) * uClothAmt;
  vec3 dyed = uCloth * (0.30 + 1.55 * pow(lum, 0.8));
  c = mix(c, dyed, cloth);
  #endif
  // the source textures are over-saturated for real skin under clinical lighting
  c = mix(c, vec3(lum), 0.16 * skinMask);
  // pallor: loss of red, ashen grey (lips lose their colour too)
  c = mix(c, vec3(lum) * vec3(0.98, 1.0, 0.94) * 1.1, uPallor * skinMask * (0.8 + lipMask * 0.15));
  // cyanosis: dusky blue-grey, strongest at the lips
  vec3 blue = vec3(lum) * vec3(0.68, 0.78, 1.20);
  c = mix(c, blue, uCyan * (skinMask * 0.2 + lipMask * 0.85));
  // flushing / erythema
  c = mix(c, c * vec3(1.34, 0.80, 0.78), uFlush * skinMask * (1.0 - lipMask * 0.5));
  #ifdef USE_MAP
  // urticaria: irregular raised wheals
  float n = skNoise(vMapUv * 34.0) * 0.55 + skNoise(vMapUv * 85.0) * 0.45;
  float wheal = smoothstep(0.56, 0.70, n);
  c = mix(c, c * vec3(1.38, 0.74, 0.72), uHives * skinMask * wheal);
  c = mix(c, c * vec3(1.08, 1.0, 1.0), uHives * skinMask * smoothstep(0.70, 0.78, n));
  // mottling (livedo pattern)
  float m = skNoise(vMapUv * 22.0);
  c = mix(c, c * vec3(0.86, 0.78, 0.92), uMottle * skinMask * smoothstep(0.45, 0.6, m));
  // sweat beads: denser and larger on the forehead and upper lip
  float beadN = skNoise(vMapUv * 260.0) * 0.6 + skNoise(vMapUv * 520.0 + 7.0) * 0.4;
  sweatBead = smoothstep(0.70 - vSweatRegion * 0.08, 0.86, beadN) * uSweat * (0.25 + vSweatRegion * 0.75);
  // wet skin looks slightly darker and more saturated
  c *= 1.0 - uSweat * skinMask * vSweatRegion * 0.06;
  #endif
  // capillary refill: pale, bloodless patch where the nurse pressed
  float bl = uBlanchAmt * (1.0 - smoothstep(uBlanchR * 0.45, uBlanchR, distance(vBlWorld, uBlanchPos)));
  c = mix(c, min(vec3(1.0), vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(1.32, 1.24, 1.18) + 0.05), clamp(bl, 0.0, 1.0) * 0.85);
  diffuseColor.rgb = c;
  gSkin = skinMask * uSSS;
}
`;

const GLSL_ROUGH = /* glsl */`
roughnessFactor = mix(roughnessFactor, 0.28, clamp(uSweat * skinMask * (0.25 + 0.75 * vSweatRegion) + sweatBead * skinMask, 0.0, 1.0));
`;

const GLSL_CLEARCOAT = /* glsl */`
#ifdef USE_CLEARCOAT
  material.clearcoat *= clamp(uSweat * skinMask * (0.12 + 0.7 * vSweatRegion) + sweatBead * skinMask * 1.4, 0.0, 1.0);
  material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.06, clamp(sweatBead * 2.0, 0.0, 1.0));
#endif
`;

// Subsurface scattering, cheap version: wrapped diffuse per colour channel (red light
// travels furthest through skin), so the shadow edge on the face is soft and warm.
const DIRECT_FROM = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
const DIRECT_TO = /* glsl */`
	{
		float nlS = dot( geometryNormal, directLight.direction );
		vec3 wrapS = vec3( 0.45, 0.22, 0.15 ) * gSkin;
		vec3 irrS = clamp( ( vec3( nlS ) + wrapS ) / ( 1.0 + wrapS ), 0.0, 1.0 ) / ( 1.0 + wrapS * 0.35 );
		// a faint red glow just past the terminator (light that came through the skin)
		irrS += vec3( 0.05, 0.014, 0.008 ) * gSkin * smoothstep( -0.35, 0.0, nlS ) * ( 1.0 - smoothstep( 0.0, 0.35, nlS ) );
		irradiance = mix( irradiance, irrS * directLight.color, gSkin );
		reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
	}`;
const INDIRECT_FROM = 'reflectedLight.indirectDiffuse += diffuse;';
const INDIRECT_TO = 'reflectedLight.indirectDiffuse += diffuse * mix( vec3( 1.0 ), vec3( 1.03, 0.99, 0.985 ), gSkin );';

const PHYS = THREE.ShaderChunk.lights_physical_pars_fragment;
const PHYS_SKIN = PHYS.includes(DIRECT_FROM) && PHYS.includes(INDIRECT_FROM)
  ? PHYS.replace(DIRECT_FROM, DIRECT_TO).replace(INDIRECT_FROM, INDIRECT_TO)
  : PHYS; // a different three.js build: keep plain PBR rather than fail

export function applySkinShader(material, uniforms, { cloth = false } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float skinRegion;\nattribute float sweatRegion;\nvarying float vSkinRegion;\nvarying float vSweatRegion;\nvarying vec3 vBlWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinRegion = skinRegion;\nvSweatRegion = sweatRegion;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvBlWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = (cloth ? '#define CLOTH_TINT\n' : '') + shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMMON)
      .replace('#include <lights_physical_pars_fragment>', PHYS_SKIN)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + GLSL_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + GLSL_ROUGH)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + GLSL_CLEARCOAT);
  };
  material.customProgramCacheKey = () => 'clinical-skin-v4' + (cloth ? '-cloth' : '');
  material.needsUpdate = true;
  return material;
}

export function makeSkinMaterial({ map, normalMap, roughnessMap, physical = false, uniforms, cloth = false }) {
  const params = { map, normalMap, roughnessMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.85, 0.85) };
  const mat = physical
    ? new THREE.MeshPhysicalMaterial({ ...params, clearcoat: 1, clearcoatRoughness: 0.16, sheen: 0.22, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffd5c4'), specularIntensity: 0.5 })
    : new THREE.MeshStandardMaterial(params);
  return applySkinShader(mat, uniforms, { cloth });
}

// Per-vertex attributes the shader reads. Meshes that are not the face get flat values.
export function setSkinAttributes(mesh, skin, sweat) {
  const n = mesh.geometry.attributes.position.count;
  const s1 = skin instanceof Float32Array ? skin : new Float32Array(n).fill(skin);
  const s2 = sweat instanceof Float32Array ? sweat : new Float32Array(n).fill(sweat);
  mesh.geometry.setAttribute('skinRegion', new THREE.BufferAttribute(s1, 1));
  mesh.geometry.setAttribute('sweatRegion', new THREE.BufferAttribute(s2, 1));
}
