// Baked global illumination for the ED cubicle.
//
// The room is lit offline by a path tracer (tools/bake): soft shadows from the LED
// panels and the examination light, light bouncing off walls and curtains, darkening
// in corners and under furniture. The result is a lightmap atlas plus a second UV set
// for every static mesh. At runtime static surfaces read their diffuse light from the
// lightmap (no real-time lights), keep glossy reflections from a cube map captured in
// the baked room, and still receive the patient's shadow from the examination light.
// The patient and anything that moves keep real-time lighting from the same sources.
import * as THREE from 'three';
import { materials } from './materials.js';

export const BAKE_VERSION = 1;
export const GROUPS = { bay: 0, corridor: 1, spot: 2 };

// ---------------------------------------------------------------------------- static set
// Deterministic list of the static meshes after batching (optimizeStatic):
//   targets   – opaque, non-metal: get a lightmap
//   occluders – metals: cast baked shadows, but have no diffuse to light
//   decals    – the fake AO strips used by the real-time fallback
export function classifyStatic(root, dynamic = []) {
  const skip = new Set();
  for (const o of dynamic) o && o.traverse((c) => skip.add(c));
  const targets = [], occluders = [], decals = [];
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    if (!o.isMesh || skip.has(o) || o.isSkinnedMesh || o.userData.noBake) return;
    const m = o.material;
    if (!m || Array.isArray(m)) return;
    if (m.userData.fakeAO) { decals.push(o); return; }
    if (m.userData.emitter || m.isMeshBasicMaterial || m.isShaderMaterial) return;
    if (m.transparent || (m.transmission || 0) > 0) return;
    if ((m.metalness || 0) >= 0.8) { occluders.push(o); return; }
    targets.push(o);
  });
  return { targets, occluders, decals };
}

export function geoSignature(g) {
  const p = g.attributes.position;
  let s = 0;
  for (let i = 0; i < p.count; i++) s += (p.getX(i) * 0.7 + p.getY(i) * 1.3 + p.getZ(i) * 2.1) * ((i % 7) + 1);
  return { vc: p.count, ic: g.index ? g.index.count : p.count, sum: s };
}

// ---------------------------------------------------------------------------- export (offline tool)
const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function imageStats(tex, channel = 'rgb') {
  const img = tex && tex.image;
  if (!img || !img.width) return null;
  let ctx;
  if (img.getContext) ctx = img.getContext('2d');
  else { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); }
  const d = ctx.getImageData(0, 0, img.width, img.height).data;
  const step = Math.max(1, Math.floor((img.width * img.height) / 65536)) * 4;
  let r = 0, g = 0, b = 0, n = 0;
  const srgb = tex.colorSpace === THREE.SRGBColorSpace;
  for (let i = 0; i < d.length; i += step) {
    const R = d[i] / 255, G = d[i + 1] / 255, B = d[i + 2] / 255;
    if (channel === 'alpha') { r += G; n++; continue; }
    r += srgb ? srgbToLin(R) : R; g += srgb ? srgbToLin(G) : G; b += srgb ? srgbToLin(B) : B; n++;
  }
  return channel === 'alpha' ? r / n : [r / n, g / n, b / n];
}

function materialRecord(m) {
  const c = m.color ? [m.color.r, m.color.g, m.color.b] : [0.8, 0.8, 0.8];
  const avg = imageStats(m.map) || [1, 1, 1];
  const metal = m.metalness || 0;
  const k = Math.max(1 - metal, 0.25);
  const albedo = c.map((v, i) => Math.min(0.95, v * avg[i] * k));
  let opacity = 1;
  if (m.alphaMap && m.alphaTest > 0) opacity = Math.max(0.05, imageStats(m.alphaMap, 'alpha'));
  return { albedo, opacity, doubleSided: m.side === THREE.DoubleSide };
}

// Binary scene for tools/bake/lmbake (little endian):
// 'LMB1' | nMat {albedo3 f32, opacity f32, flags u32} | nLight {type u32, group u32, f32[20]} |
// nMesh {vc, ic, mat, flags u32; pos f32[3vc]; nrm f32[3vc]; idx u32[ic]; object id per triangle u32[ic/3]}
export function exportBakeScene(env) {
  const { targets, occluders } = classifyStatic(env.root, env.dynamic);
  const mats = [], matIndex = new Map();
  const meshes = [];
  const add = (o, atlas) => {
    const m = o.material;
    if (!matIndex.has(m)) { matIndex.set(m, mats.length); mats.push(materialRecord(m)); }
    const g = o.geometry, p = g.attributes.position, n = g.attributes.normal;
    const mw = o.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(mw);
    const pos = new Float32Array(p.count * 3), nrm = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mw); pos.set([v.x, v.y, v.z], i * 3);
      if (n) v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0);
      nrm.set([v.x, v.y, v.z], i * 3);
    }
    let idx;
    if (g.index) idx = Uint32Array.from(g.index.array);
    else { idx = new Uint32Array(p.count); for (let i = 0; i < p.count; i++) idx[i] = i; }
    const tobj = new Uint32Array(idx.length / 3);
    if (o.userData.parts) { let t = 0; o.userData.parts.forEach((n, k) => { for (let j = 0; j < n; j++) tobj[t++] = k; }); }
    meshes.push({ o, atlas, pos, nrm, idx, tobj, mat: matIndex.get(m), sig: geoSignature(g), name: o.name || m.name || '' });
  };
  targets.forEach((o) => add(o, true));
  occluders.forEach((o) => add(o, false));

  const lights = env.bakeLights.map((L) => {
    const f = new Float32Array(20);
    if (L.type === 'rect') {
      f.set(L.pos, 0); f.set(L.a, 3); f.set(L.b, 6); f.set(L.n, 9); f.set(L.color, 12);
      return { type: 0, group: GROUPS[L.group], f };
    }
    const cosO = Math.cos(L.angle), cosI = Math.cos(L.angle * (1 - L.penumbra));
    f.set(L.pos, 0); f.set(L.dir, 3); f.set(L.color.map((c) => c * L.intensity), 6);
    f[9] = L.radius; f[10] = cosO; f[11] = cosI; f[12] = L.distance; f[13] = L.decay; f[14] = L.intensity;
    return { type: 1, group: GROUPS[L.group], f };
  });

  let size = 4 + 4 + mats.length * 20 + 4 + lights.length * 88 + 4;
  for (const m of meshes) size += 16 + m.pos.byteLength * 2 + m.idx.byteLength + m.tobj.byteLength;
  const buf = new ArrayBuffer(size), dv = new DataView(buf);
  let o = 0;
  const u32 = (x) => { dv.setUint32(o, x, true); o += 4; };
  const f32 = (x) => { dv.setFloat32(o, x, true); o += 4; };
  [76, 77, 66, 49].forEach((c) => dv.setUint8(o++, c));
  u32(mats.length);
  for (const m of mats) { m.albedo.forEach(f32); f32(m.opacity); u32(m.doubleSided ? 1 : 0); }
  u32(lights.length);
  for (const L of lights) { u32(L.type); u32(L.group); L.f.forEach(f32); }
  u32(meshes.length);
  for (const m of meshes) {
    u32(m.pos.length / 3); u32(m.idx.length); u32(m.mat); u32(m.atlas ? 1 : 0);
    new Float32Array(buf, o, m.pos.length).set(m.pos); o += m.pos.byteLength;
    new Float32Array(buf, o, m.nrm.length).set(m.nrm); o += m.nrm.byteLength;
    new Uint32Array(buf, o, m.idx.length).set(m.idx); o += m.idx.byteLength;
    new Uint32Array(buf, o, m.tobj.length).set(m.tobj); o += m.tobj.byteLength;
  }
  const info = {
    version: BAKE_VERSION,
    meshes: meshes.filter((m) => m.atlas).map((m) => ({ name: m.name, ...m.sig })),
    occluders: meshes.filter((m) => !m.atlas).length,
    materials: mats, lights: env.bakeLights,
    triangles: meshes.reduce((a, m) => a + m.idx.length / 3, 0),
  };
  return { buffer: buf, info };
}

// ---------------------------------------------------------------------------- runtime
const b64 = (s, T) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };

function remapGeometry(src, xref, uv1, index) {
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes)) {
    const n = attr.itemSize, a = attr.array, out = new a.constructor(xref.length * n);
    for (let i = 0; i < xref.length; i++) { const s = xref[i] * n; for (let k = 0; k < n; k++) out[i * n + k] = a[s + k]; }
    g.setAttribute(name, new THREE.BufferAttribute(out, n, attr.normalized));
  }
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  g.setIndex(new THREE.BufferAttribute(xref.length > 65535 ? index : Uint16Array.from(index), 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

// Static materials: direct lights removed (they are in the lightmap), image-based diffuse
// removed (also in the lightmap), reflections kept, and the examination light's direct
// contribution (lightmap alpha) is taken away where the real-time shadow map says the
// patient blocks it.
function patchBaked(mat, edSpot) {
  const begin = THREE.ShaderChunk.lights_fragment_begin.replace(/NUM_(DIR|POINT|SPOT|RECT_AREA|HEMI|SUN)_LIGHTS\b/g, '0');
  const maps = THREE.ShaderChunk.lights_fragment_maps.replace(/(ibl)?[iI]rradiance \+= getIBLIrradiance\( geometryNormal \);/, '');
  const shadow = `
#if defined( RE_IndirectDiffuse ) && defined( USE_LIGHTMAP ) && defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
  {
    SpotLightShadow edS = spotLightShadows[ 0 ];
    float edSh = receiveShadow ? getShadow( spotShadowMap[ 0 ], edS.shadowMapSize, edS.shadowIntensity, edS.shadowBias, edS.shadowRadius, vSpotLightCoord[ 0 ] ) : 1.0;
    irradiance = max( irradiance - ( 1.0 - edSh ) * lightMapTexel.a * edSpot, vec3( 0.0 ) );
  }
#endif
`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.edSpot = edSpot;
    sh.fragmentShader = 'uniform vec3 edSpot;\n' + sh.fragmentShader
      .replace('#include <lights_fragment_begin>', begin)
      .replace('#include <lights_fragment_maps>', maps + shadow);
  };
  mat.customProgramCacheKey = () => 'edBaked1';
  mat.userData.baked = true;
  mat.needsUpdate = true;
}

function loadTexture(url) {
  return new Promise((res, rej) => new THREE.TextureLoader().load(url, res, undefined, rej));
}

// Returns null (and leaves real-time lighting untouched) if there is no bake or it does
// not match this build of the room.
export async function applyBake({ renderer, scene, env, base = 'assets/bake/', hide = [] }) {
  let meta;
  try {
    const r = await fetch(base + 'bake.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    meta = await r.json();
  } catch (e) { return null; }
  if (meta.version !== BAKE_VERSION) return null;
  const { targets, occluders, decals } = classifyStatic(env.root, env.dynamic);
  if (targets.length !== meta.meshes.length) { console.warn('[bake] mesh count differs', targets.length, meta.meshes.length); return null; }
  for (let i = 0; i < targets.length; i++) {
    const a = geoSignature(targets[i].geometry), b = meta.meshes[i];
    if (a.vc !== b.vc || a.ic !== b.ic || Math.abs(a.sum - b.sum) > 1e-3 * (1 + Math.abs(b.sum))) {
      console.warn('[bake] geometry differs for', i, targets[i].name, a, b); return null;
    }
  }
  const tex = await loadTexture(base + meta.lightmap);
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.channel = 1;
  tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  const key = env.lights.key;
  const edSpot = { value: new THREE.Vector3(key.color.r, key.color.g, key.color.b).multiplyScalar(meta.spotScale) };
  const lib = new Set(Object.values(materials()));
  const swapped = new Map();
  const bakedMat = (m) => {
    if (swapped.has(m)) return swapped.get(m);
    const nm = lib.has(m) ? m.clone() : m;          // shared library materials are also used by the patient's kit
    nm.lightMap = tex; nm.lightMapIntensity = meta.scale;
    patchBaked(nm, edSpot);
    swapped.set(m, nm); return nm;
  };
  targets.forEach((o, i) => {
    const d = meta.meshes[i];
    const xref = b64(d.xref, Uint32Array), uv = b64(d.uv, Float32Array), idx = b64(d.index, Uint32Array);
    const old = o.geometry;
    o.geometry = remapGeometry(old, xref, uv, idx);
    old.dispose();
    o.material = bakedMat(o.material);
    o.castShadow = false; o.receiveShadow = true;
  });
  for (const o of occluders) o.castShadow = false;
  for (const o of decals) o.parent && o.parent.remove(o);

  // Emitters at the radiance they were baked with (seen directly and in reflections).
  const M = materials();
  M.ledPanel.emissiveIntensity = meta.panelRadiance;

  // Real-time lights: only the examination light remains, for the patient and its shadow.
  const L = env.lights;
  for (const l of [L.hemi, L.corr, ...L.rects]) l && l.parent && l.parent.remove(l);

  // Reflections and the patient's ambient light come from the baked room itself.
  const envTex = captureRoom(renderer, scene, hide, meta);
  scene.environment = envTex;
  scene.environmentIntensity = 1;
  return { meta, texture: tex, targets: targets.length, envTex };
}

function captureRoom(renderer, scene, hide, meta) {
  const M = materials();
  const prevEnv = scene.environment, lens = M.downlight.emissiveIntensity;
  const vis = hide.filter(Boolean).map((o) => [o, o.visible]);
  vis.forEach(([o]) => { o.visible = false; });
  scene.environment = null;
  M.downlight.emissiveIntensity = meta.spotLensCapture ?? 1;   // the real-time spot already lights the patient
  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(0.05, 40, rt);
  cam.position.fromArray(meta.capture || [0, 1.35, 0.1]);
  scene.add(cam);
  cam.update(renderer, scene);
  scene.remove(cam);
  const pm = new THREE.PMREMGenerator(renderer);
  const out = pm.fromCubemap(rt.texture).texture;
  pm.dispose(); rt.dispose();
  vis.forEach(([o, v]) => { o.visible = v; });
  M.downlight.emissiveIntensity = lens;
  void prevEnv;
  return out;
}
