// 360° photo backdrop: lets a real room (an equirectangular photo, 2:1) stand in for the
// modelled one, so a scenario can take place in a learner's own department.
//
// The photo is projected onto a "grounded" sphere: the lower half is flattened into a
// floor at the height the photo was taken from, so the floor lies at the right depth and
// keeps its scale as the learner walks around. Two ways to use it:
//   'outside'  the cubicle stays; the photo replaces the corridor and neighbouring bays
//   'room'     the photo is the room; only the movable equipment (and optionally the
//              wall-mounted kit) stays in 3D
//
// Room settings (config.json → "room", or per scenario → scenarios.<id>.room):
//   { photo, mode: 'off'|'outside'|'room', turn (deg), height (m), size (m), x, z (m),
//     brightness, wallKit (bool), lightFromPhoto (bool) }
import * as THREE from 'three';
import { LAYERS, layerOf } from './optimize.js';
import { SPAWN, FACE } from './layout.js';

export const ROOM_DEFAULTS = { photo: '', mode: 'off', turn: 0, height: 1.6, size: 12, x: 0, z: 0, brightness: 1, wallKit: true, lightFromPhoto: true };
// turn 0 puts the centre of the photo straight ahead of the learner at the start position
const AHEAD = Math.atan2(-(FACE.z - SPAWN.z), FACE.x - SPAWN.x);

export function normaliseRoom(r) {
  const o = { ...ROOM_DEFAULTS, ...(r || {}) };
  const num = (k, lo, hi) => { const v = Number(o[k]); o[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : ROOM_DEFAULTS[k]; };
  num('turn', -360, 360); num('height', 0.5, 3); num('size', 3, 40); num('x', -5, 5); num('z', -5, 5); num('brightness', 0.2, 3);
  if (!['off', 'outside', 'room'].includes(o.mode)) o.mode = 'off';
  if (!o.photo && !o._blob) o.mode = 'off';
  o.wallKit = o.wallKit !== false; o.lightFromPhoto = o.lightFromPhoto !== false;
  return o;
}

// Sphere whose lower part is pressed flat into a floor `height` below its centre.
function groundedSphere(radius, height, res = 96) {
  const g = new THREE.SphereGeometry(radius, 2 * res, res);
  g.scale(1, 1, -1);                                   // seen from inside
  const p = g.attributes.position, v = new THREE.Vector3(), y1 = -height * 1.5;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (v.y < 0) { v.multiplyScalar(v.y < y1 ? -height / v.y : 1 - (v.y * v.y) / (3 * y1 * y1)); p.setXYZ(i, v.x, v.y, v.z); }
  }
  p.needsUpdate = true; g.computeBoundingSphere();
  return g;
}

function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error(`Could not load the 360° photo (${String(src).slice(0, 80)})`)); im.src = src; });
}
function scaled(img, maxW) {
  const w = img.naturalWidth || img.width;
  if (w <= maxW) return img;
  const c = document.createElement('canvas'); c.width = maxW; c.height = Math.round(maxW / 2);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
}

// Splits batched meshes by layer the first time a photo is shown. Meshes are shared
// (same attributes, separate index), so the baked lightmap UVs carry over unchanged.
function splitByLayer(root) {
  const out = Object.fromEntries(LAYERS.map((l) => [l, []]));
  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    const g = m.geometry, a = g.attributes.edLayer;
    if (!a) { out[layerOf(m, root)].push(m); continue; }
    const idx = g.index ? g.index.array : null, n = idx ? idx.length : a.count;
    const buckets = new Map();
    for (let i = 0; i < n; i += 3) {
      const i0 = idx ? idx[i] : i, L = a.array[i0];
      let b = buckets.get(L); if (!b) buckets.set(L, (b = []));
      b.push(i0, idx ? idx[i + 1] : i + 1, idx ? idx[i + 2] : i + 2);
    }
    if (buckets.size <= 1) { out[LAYERS[[...buckets.keys()][0] | 0] || 'kit'].push(m); continue; }
    const Arr = g.attributes.position.count > 65535 ? Uint32Array : Uint16Array;
    for (const [L, list] of buckets) {
      const sg = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(g.attributes)) sg.setAttribute(name, attr);
      sg.setIndex(new THREE.BufferAttribute(Arr.from(list), 1));
      sg.boundingSphere = g.boundingSphere ? g.boundingSphere.clone() : null; if (!sg.boundingSphere) sg.computeBoundingSphere();
      const sm = new THREE.Mesh(sg, m.material);
      sm.name = `${m.name}#${LAYERS[L] || L}`; sm.castShadow = m.castShadow; sm.receiveShadow = m.receiveShadow; sm.renderOrder = m.renderOrder;
      sm.position.copy(m.position); sm.quaternion.copy(m.quaternion); sm.scale.copy(m.scale);
      m.parent.add(sm); out[LAYERS[L] || 'kit'].push(sm);
    }
    m.parent.remove(m);
  }
  return out;
}

export class Backdrop {
  constructor({ scene, renderer, env, low = false }) {
    this.scene = scene; this.renderer = renderer; this.env = env; this.low = low;
    this.baseEnv = scene.environment; this.baseEnvIntensity = scene.environmentIntensity;
    this.layers = null; this.mesh = null; this.tex = null; this.envTex = null; this.src = null; this.room = normaliseRoom(null);
  }
  get active() { return !!(this.mesh && this.mesh.visible); }

  async _texture(room) {
    const src = room._blob || room.photo;
    if (src === this.src && this.tex) return this.tex;
    const url = room._blob ? URL.createObjectURL(room._blob) : room.photo;
    let img;
    try { img = await loadImage(url); } finally { if (room._blob) URL.revokeObjectURL(url); }
    const maxW = Math.min(this.renderer.capabilities.maxTextureSize, this.low ? 4096 : 8192);
    const tex = new THREE.Texture(scaled(img, maxW));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
    // a small copy for image-based light (a full-size photo would make a huge PMREM)
    const small = scaled(img, 1024);
    const envSrc = new THREE.Texture(small); envSrc.colorSpace = THREE.SRGBColorSpace; envSrc.mapping = THREE.EquirectangularReflectionMapping; envSrc.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envTex = pm.fromEquirectangular(envSrc).texture; pm.dispose(); envSrc.dispose();
    if (this.tex) this.tex.dispose(); if (this.envTex) this.envTex.dispose();
    this.tex = tex; this.envTex = envTex; this.src = src;
    return tex;
  }

  // Apply room settings. Returns the normalised settings. Throws if the photo cannot load.
  async apply(roomIn) {
    const room = normaliseRoom(roomIn);
    const token = (this._token = (this._token || 0) + 1);
    this.room = room;
    if (room.mode === 'off') { this._show(null); return room; }
    const tex = await this._texture(room);
    if (token !== this._token) return room;          // a newer photo was asked for meanwhile
    if (!this.mesh) {
      this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false, fog: false }));
      this.mesh.name = 'backdrop360'; this.mesh.renderOrder = -10; this.mesh.frustumCulled = false; this.mesh.userData.noBake = true;
      this.scene.add(this.mesh);
    }
    this.mesh.material.map = tex; this.mesh.material.needsUpdate = true;
    this.update({});                                 // with the latest settings (sliders may have moved while loading)
    return this.room;
  }

  // Cheap update for sliders: geometry only when height or size change.
  update(roomIn) {
    const room = normaliseRoom({ ...this.room, ...roomIn, _blob: this.room._blob });
    this.room = room;
    if (!this.mesh || room.mode === 'off') { this._show(null); return; }
    const key = `${room.size}|${room.height}`;
    if (this.mesh.userData.key !== key) { this.mesh.geometry.dispose(); this.mesh.geometry = groundedSphere(room.size, room.height, this.low ? 64 : 96); this.mesh.userData.key = key; }
    this.mesh.position.set(SPAWN.x + room.x, room.height - 0.006, SPAWN.z + room.z);
    this.mesh.rotation.set(0, AHEAD + THREE.MathUtils.degToRad(room.turn), 0);
    this.mesh.material.color.setScalar(room.brightness);
    this._show(room);
  }

  _show(room) {
    const on = !!room && room.mode !== 'off' && !!this.mesh;
    if (this.mesh) this.mesh.visible = on;
    if (on && !this.layers) this.layers = splitByLayer(this.env.root);
    if (this.layers) {
      const hide = new Set(on ? (room.mode === 'room' ? ['bay', 'outside', ...(room.wallKit ? [] : ['wall'])] : ['outside']) : []);
      // movable kit is never hidden here (and may be hidden for other reasons, e.g. the preview's panel)
      for (const [layer, list] of Object.entries(this.layers)) if (layer !== 'kit') for (const m of list) m.visible = !hide.has(layer);
    }
    const photoLight = on && room.mode === 'room' && room.lightFromPhoto && this.envTex;
    this.scene.environment = photoLight ? this.envTex : this.baseEnv;
    this.scene.environmentIntensity = photoLight ? 0.9 * room.brightness : this.baseEnvIntensity;
    if (this.scene.environmentRotation) this.scene.environmentRotation.set(0, photoLight ? this.mesh.rotation.y : 0, 0);
    this.renderer.shadowMap.needsUpdate = true;
  }
}
