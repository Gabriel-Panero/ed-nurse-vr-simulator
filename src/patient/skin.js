// Clinical skin-appearance shader layer for the patient avatar.
// Injected into the standard three.js PBR materials so the signs a nurse is
// trained to notice can be shown on the real skin texture:
//   pallor, central cyanosis (lips), flushing/erythema, urticaria (hives),
//   diaphoresis (sweat sheen and beads).
// Skin is separated from clothing and hair by a colour heuristic in the shader,
// so no extra mask textures are needed.
import * as THREE from 'three';

export function createSkinUniforms() {
  return {
    uPallor: { value: 0 }, uCyan: { value: 0 }, uFlush: { value: 0 },
    uHives: { value: 0 }, uSweat: { value: 0 }, uMottle: { value: 0 },
    // capillary refill: skin blanched under a fingertip press, refilling over time
    uBlanchPos: { value: new THREE.Vector3(0, -10, 0) }, uBlanchR: { value: 0.018 }, uBlanchAmt: { value: 0 },
  };
}

const GLSL_COMMON = /* glsl */`
varying float vSkinRegion;
varying vec3 vBlWorld;
uniform vec3 uBlanchPos; uniform float uBlanchR; uniform float uBlanchAmt;
uniform float uPallor; uniform float uCyan; uniform float uFlush; uniform float uHives; uniform float uSweat; uniform float uMottle;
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
  // pallor: loss of red, ashen/greyish-yellow
  c = mix(c, vec3(lum) * vec3(1.05, 1.02, 0.93) * 1.10, uPallor * skinMask * 0.45);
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
  sweatBead = smoothstep(0.78, 0.92, skNoise(vMapUv * 300.0)) * uSweat;
  #endif
  // capillary refill: pale, bloodless patch where the nurse pressed
  float bl = uBlanchAmt * (1.0 - smoothstep(uBlanchR * 0.45, uBlanchR, distance(vBlWorld, uBlanchPos)));
  c = mix(c, min(vec3(1.0), vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(1.32, 1.24, 1.18) + 0.05), clamp(bl, 0.0, 1.0) * 0.85);
  diffuseColor.rgb = c;
}
`;

const GLSL_ROUGH = /* glsl */`
roughnessFactor = mix(roughnessFactor, 0.30, clamp(uSweat * skinMask * 0.9 + sweatBead * skinMask, 0.0, 1.0));
`;

const GLSL_CLEARCOAT = /* glsl */`
#ifdef USE_CLEARCOAT
  material.clearcoat *= clamp(uSweat * skinMask * 0.55 + sweatBead * skinMask, 0.0, 1.0);
#endif
`;

export function applySkinShader(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float skinRegion;\nvarying float vSkinRegion;\nvarying vec3 vBlWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinRegion = skinRegion;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvBlWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMMON)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + GLSL_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + GLSL_ROUGH)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + GLSL_CLEARCOAT);
  };
  material.customProgramCacheKey = () => 'clinical-skin-v3';
  material.needsUpdate = true;
  return material;
}

export function makeSkinMaterial({ map, normalMap, roughnessMap, physical = false, uniforms }) {
  const params = { map, normalMap, roughnessMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1, 1) };
  const mat = physical
    ? new THREE.MeshPhysicalMaterial({ ...params, clearcoat: 1, clearcoatRoughness: 0.18, sheen: 0.18, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffd9c8'), specularIntensity: 0.55 })
    : new THREE.MeshStandardMaterial(params);
  return applySkinShader(mat, uniforms);
}
