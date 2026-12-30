// The emergency department "Majors" cubicle: room shell, lighting, trolley and
// the equipment a nurse expects to find at the bedside. Built from primitives
// plus procedural PBR textures, so it loads fast on a standalone headset.
//
// Layout (metres, Y up). The patient sits on the trolley facing +Z with the head
// end against the back wall (z = -1.6). The patient's right side (x < 0) is the
// nurse's working side.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { materials } from './materials.js';
import * as T from '../core/textures.js';
import { buildRoomShell } from './room.js';
import { t, onLang } from '../i18n/i18n.js';

export const BAY = { x0: -1.7, x1: 1.7, z0: -1.6, z1: 1.6, h: 2.7 };
export const TROLLEY = { seatTop: 0.70, hingeZ: -0.42, footZ: 0.72, headZ: -1.28, width: 0.70, backAngleDeg: 64 };

const deg = THREE.MathUtils.degToRad;

function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}
function box(w, h, d, mat, x, y, z, opts = {}) {
  const geo = opts.r ? new RoundedBoxGeometry(w, h, d, opts.seg || 3, opts.r) : new THREE.BoxGeometry(w, h, d);
  const m = mesh(geo, mat, opts); m.position.set(x, y, z);
  return m;
}
function cyl(rt, rb, h, mat, x, y, z, opts = {}) {
  const m = mesh(new THREE.CylinderGeometry(rt, rb, h, opts.seg || 20, 1, !!opts.open), mat, opts);
  m.position.set(x, y, z);
  return m;
}
function tube(points, radius, mat, seg = 48) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return mesh(new THREE.TubeGeometry(curve, seg, radius, 6, false), mat, { cast: false });
}
function plane(w, h, mat, opts = {}) { return mesh(new THREE.PlaneGeometry(w, h), mat, opts); }
function label(lines, w, h, opts = {}, px = 512) {
  const make = () => T.labelTexture(typeof lines === 'function' ? lines() : lines, { w: px, h: Math.round(px * h / w), ...opts });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: make(), roughness: 0.6 }));
  if (typeof lines === 'function') RELABEL.push(() => { m.material.map.dispose(); m.material.map = make(); m.material.needsUpdate = true; });
  return m;
}
// Signage that changes with the language (UK English / Italian)
const RELABEL = [];
onLang(() => RELABEL.forEach((f) => f()));

export function buildEnvironment(scene, opts = {}) {
  RectAreaLightUniformsLib.init();
  const M = materials();
  const root = new THREE.Group(); root.name = 'ED';
  scene.add(root);
  const refs = { root };
  // a room built on a 3D scan (tools/scan-room) replaces the generic cubicle's walls, floor, ceiling,
  // curtains and corridor; the bay equipment stays, against the walls the converter chose
  const room = opts.room || null;
  if (room) BAY.h = room.height;

  // ------------------------------------------------------------------ shell
  // Floor, ceiling and long walls are split into pieces (this bay, the neighbouring bays,
  // the corridor) so the baked lightmap can spend its resolution where the learner looks.
  // UVs follow world position, so textures run continuously across the pieces.
  const piece = (mat, w, h, place, uvOf, opts) => {
    const m = plane(w, h, mat, opts); place(m); m.updateMatrix();
    const g = m.geometry, p = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrix); const [a, b] = uvOf(v); uv.setXY(i, a, b); }
    root.add(m); return m;
  };
  const aoMat = new THREE.MeshBasicMaterial({ map: T.aoStrip(), transparent: true, depthWrite: false, toneMapped: false }); aoMat.userData.fakeAO = true;
  if (!room) {
  const XS = [[-7, BAY.x0], [BAY.x0, BAY.x1], [BAY.x1, 7]];
  const flat = (mat, y, up, uvOf, opts) => {
    const rect = (x0, x1, z0, z1) => piece(mat, x1 - x0, z1 - z0, (m) => { m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); }, uvOf, opts);
    for (const [x0, x1] of XS) rect(x0, x1, BAY.z0, BAY.z1);
    rect(-7, 7, BAY.z1, 4.2);
  };
  flat(M.floor, 0, true, (v) => [(v.x + 7) / 14, (5.2 - v.z) / 8]);
  M.floor.map.repeat.set(7, 4);
  M.ceiling.map.repeat.set(14 / 0.6, 8 / 0.6); M.ceiling.normalMap.repeat.copy(M.ceiling.map.repeat); M.ceiling.map.wrapS = M.ceiling.map.wrapT = THREE.RepeatWrapping;
  flat(M.ceiling, BAY.h, false, (v) => [(v.x + 7) / 14, (v.z + 2.8) / 8], { cast: false });

  const wallMat = M.wall.clone(); wallMat.map = M.wall.map.clone(); wallMat.map.repeat.set(3, 2);
  // back (head) wall
  for (const [x0, x1] of XS) piece(wallMat, x1 - x0, BAY.h, (m) => m.position.set((x0 + x1) / 2, BAY.h / 2, BAY.z0), (v) => [(v.x + 7) / 14, v.y / BAY.h]);
  // left partition (nurse side)
  const left = plane(3.2, BAY.h, M.wallGreen); left.rotation.y = Math.PI / 2; left.position.set(BAY.x0, BAY.h / 2, 0); root.add(left);
  // corridor far wall
  for (const [x0, x1] of [[-7, -3.5], [-3.5, 3.5], [3.5, 7]]) piece(wallMat, x1 - x0, BAY.h, (m) => { m.rotation.y = Math.PI; m.position.set((x0 + x1) / 2, BAY.h / 2, 4.2); }, (v) => [(7 - v.x) / 14, v.y / BAY.h]);
  // corridor ends
  for (const sx of [-1, 1]) { const e = plane(5.8, BAY.h, wallMat); e.rotation.y = -sx * Math.PI / 2; e.position.set(sx * 7, BAY.h / 2, (BAY.z0 + 4.2) / 2); root.add(e); }
  // partition wall end cap facing corridor
  root.add(box(0.12, BAY.h, 0.12, M.wallGreen, BAY.x0 - 0.06, BAY.h / 2, BAY.z1 - 0.06));
  // neighbouring bay partition on the far side of the right curtain
  const leftOuter = plane(3.2, BAY.h, M.wallGreen); leftOuter.rotation.y = -Math.PI / 2; leftOuter.position.set(BAY.x0 - 0.12, BAY.h / 2, 0); root.add(leftOuter);

  // coved vinyl skirting + wall protection (crash) rails
  const skirtMat = M.floor.clone(); skirtMat.map = M.floor.map.clone(); skirtMat.map.repeat.set(4, 0.08);
  const addSkirt = (w, x, z, ry) => { const s = plane(w, 0.1, skirtMat, { cast: false }); s.position.set(x, 0.05, z); s.rotation.y = ry; root.add(s); };
  addSkirt(14, 0, BAY.z0 + 0.002, 0); addSkirt(3.2, BAY.x0 + 0.002, 0, Math.PI / 2); addSkirt(14, 0, 4.198, Math.PI);
  const rail = (w, x, z, ry) => { const r = box(w, 0.14, 0.025, M.wood, x, 0.92, z, { r: 0.01 }); r.rotation.y = ry; root.add(r); };
  rail(3.4, 0, BAY.z0 + 0.013, 0); rail(3.2, BAY.x0 + 0.013, 0, Math.PI / 2); rail(10, 0, 4.187, 0);

  // fake ambient occlusion in the wall/floor corners
  const ao = (w, x, z, ry) => { const a = plane(w, 0.35, aoMat, { cast: false, receive: false }); a.position.set(x, 0.175 + 0.101, z); a.rotation.y = ry; root.add(a); };
  ao(14, 0, BAY.z0 + 0.004, 0); ao(3.2, BAY.x0 + 0.004, 0, Math.PI / 2); ao(14, 0, 4.196, Math.PI);
  }
  const aoFloor = (w, d, x, z, parent = root) => { const am = new THREE.MeshBasicMaterial({ map: T.contactShadow(), transparent: true, depthWrite: false, toneMapped: false }); am.userData.fakeAO = true; const a = plane(w, d, am, { cast: false, receive: false }); a.rotation.x = -Math.PI / 2; a.position.set(x, 0.002, z); parent.add(a); };
  const roomOut = room ? buildRoomShell(root, scene, M, room, { box, cyl, plane, label, mesh, aoFloor, aoMat }, opts.lang || 'it') : null;

  // ------------------------------------------------------------------ lighting
  // Real-time lights (refs.lights) are what the headset uses when no baked lightmap is
  // available. refs.bakeLights describes the same sources physically for the offline
  // lightmap baker (tools/bake): LED panels as area emitters, the examination light as
  // a small disc spot. Radiance values are in three.js units (nits / candela).
  const LOWQ = opts.low ?? /quality=low/.test(location.search);
  const lights = refs.lights = { hemi: null, rects: [], key: null, corr: null };
  const bakeLights = refs.bakeLights = [];
  const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  lights.hemi = new THREE.HemisphereLight(0xf4f6ff, 0x8d8a80, 0.35); scene.add(lights.hemi);

  const panelGeo = new THREE.PlaneGeometry(0.58, 0.58);
  const addPanel = (x, z, intensity, group) => {
    const p = mesh(panelGeo, M.ledPanel, { cast: false, receive: false }); p.rotation.x = Math.PI / 2; p.position.set(x, BAY.h - 0.004, z); root.add(p);
    const frame = box(0.62, 0.012, 0.62, M.plasticWhite, x, BAY.h - 0.006, z, { cast: false }); root.add(frame);
    if (intensity && !(LOWQ && intensity < 9)) {
      const ra = new THREE.RectAreaLight(0xfff6ea, intensity, 0.58, 0.58);
      ra.position.set(x, BAY.h - 0.02, z); ra.lookAt(x, 0, z); scene.add(ra); lights.rects.push(ra);
    }
    bakeLights.push({ type: 'rect', group, pos: [x, BAY.h - 0.0125, z], a: [0.29, 0, 0], b: [0, 0, 0.29], n: [0, -1, 0], color: lin(0xfff6ea) });
  };
  addPanel(0, -0.35, 9, 'bay'); addPanel(0, 0.95, 4.5, 'bay');
  if (room) { for (const [x, z] of roomOut.panels) addPanel(x, z, 5, 'bay'); lights.rects.push(...roomOut.lights); }
  else {
    addPanel(-2.4, 2.9, 0, 'corridor'); addPanel(0, 2.9, 0, 'corridor'); addPanel(2.4, 2.9, 0, 'corridor');
    addPanel(-4.8, 2.9, 0, 'corridor'); addPanel(4.8, 2.9, 0, 'corridor');
  }

  // ceiling-mounted examination light (adjustable LED spot) aimed at the trolley
  const KEY_TGT = new THREE.Vector3(0.05, 0.75, -0.45);
  const fixture = new THREE.Group(); fixture.position.set(-0.35, BAY.h, 0.05);
  fixture.add(cyl(0.11, 0.11, 0.012, M.plasticWhite, 0, -0.006, 0, { seg: 40, cast: false }));
  const headC = new THREE.Vector3(-0.35, BAY.h - 0.028, 0.05);
  const kdir = KEY_TGT.clone().sub(headC).normalize();
  const KEY_POS = headC.clone().addScaledVector(kdir, 0.03);
  const head = new THREE.Group(); head.position.set(0, -0.028, 0); fixture.add(head); head.lookAt(KEY_TGT);
  head.add(cyl(0.075, 0.068, 0.05, M.plasticWhite, 0, 0, 0, { seg: 40, cast: false }).rotateX(Math.PI / 2));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.058, 40), M.downlight); lens.position.z = 0.0255; head.add(lens);
  root.add(fixture);

  const key = new THREE.SpotLight(0xfff3e4, 26, 7, deg(62), 0.9, 2);
  key.position.copy(KEY_POS); key.target.position.copy(KEY_TGT);
  key.castShadow = true; key.shadow.mapSize.setScalar(LOWQ ? 1024 : 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  key.shadow.camera.near = 0.5; key.shadow.camera.far = 5;
  scene.add(key, key.target);
  lights.key = refs.keyLight = key;
  bakeLights.push({ type: 'spot', group: 'spot', pos: KEY_POS.toArray(), dir: kdir.toArray(), radius: 0.05,
    angle: key.angle, penumbra: key.penumbra, intensity: key.intensity, distance: key.distance, decay: key.decay, color: lin(0xfff3e4) });

  // corridor fill
  if (!room) { lights.corr = new THREE.PointLight(0xf2f4ff, 9, 7, 2); lights.corr.position.set(0, 2.4, 2.9); scene.add(lights.corr); }

  // ------------------------------------------------------------------ curtain tracks + curtains
  const trackMat = M.alu;
  const addTrack = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const t = box(len, 0.025, 0.03, trackMat, (x0 + x1) / 2, BAY.h - 0.06, (z0 + z1) / 2, { cast: false });
    t.rotation.y = -Math.atan2(z1 - z0, x1 - x0); root.add(t);
    // drop rods
    for (const f of [0.1, 0.5, 0.9]) root.add(cyl(0.006, 0.006, 0.05, trackMat, x0 + (x1 - x0) * f, BAY.h - 0.025, z0 + (z1 - z0) * f, { cast: false, seg: 8 }));
  };
  if (!room) { addTrack(BAY.x1, BAY.z0, BAY.x1, BAY.z1); addTrack(BAY.x0, BAY.z1, BAY.x1, BAY.z1); }

  const curtainPanel = (width, gather, seed) => {
    // A pleated curtain hanging from the track: fabric with an open mesh band on top.
    const g = new THREE.Group();
    const fabricH = 1.9, meshH = 0.42, bottom = 0.28;
    const segs = Math.max(24, Math.round(width * 60));
    const make = (h, mat, y0) => {
      const geo = new THREE.PlaneGeometry(width, h, segs, 6);
      const pos = geo.attributes.position, r = T.rng(seed);
      const phase = r() * 6.28, wl = 0.16 / gather;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i) + y0 + h / 2;
        const sway = Math.sin(x * 1.3 + phase) * 0.015 * (1 - (y - bottom) / (fabricH + meshH));
        pos.setZ(i, Math.sin((x / wl) * Math.PI * 2) * 0.035 * gather + sway + Math.sin(x * 7.1 + phase) * 0.006);
      }
      geo.computeVertexNormals();
      const m = mesh(geo, mat); m.position.y = y0 + h / 2; return m;
    };
    g.add(make(fabricH, M.curtain, bottom));
    g.add(make(meshH, M.curtainMesh, bottom + fabricH));
    return g;
  };
  if (!room) {
    const right = curtainPanel(3.2, 1.0, 3); right.rotation.y = -Math.PI / 2; right.position.set(BAY.x1, 0, 0); root.add(right);
    // front curtain mostly drawn back, leaving the bay open to the corridor
    const front = curtainPanel(1.1, 2.4, 9); front.position.set(BAY.x1 - 0.6, 0, BAY.z1); root.add(front);
    const front2 = curtainPanel(0.45, 2.8, 17); front2.position.set(BAY.x0 + 0.28, 0, BAY.z1); root.add(front2);
  }

  // ------------------------------------------------------------------ bed-head services (back wall)
  const wallZ = BAY.z0;
  const trunk = box(2.6, 0.22, 0.07, M.plasticWhite, 0, 1.46, wallZ + 0.035, { r: 0.012 }); root.add(trunk);
  const outlet = (x, ringCol, text) => {
    const g = new THREE.Group(); g.position.set(x, 1.40, wallZ + 0.072);
    g.add(cyl(0.032, 0.032, 0.02, new THREE.MeshStandardMaterial({ color: ringCol, roughness: 0.4 }), 0, 0, 0.01).rotateX(Math.PI / 2));
    g.add(cyl(0.012, 0.012, 0.024, M.chrome, 0, 0, 0.014).rotateX(Math.PI / 2));
    const l = label(text, 0.07, 0.028, { font: 'bold 64px Arial', bg: ringCol === '#f5d000' ? '#f5d000' : '#ffffff' }, 256); l.position.set(0, 0.07, 0.001); g.add(l);
    root.add(g); return g;
  };
  const o2 = outlet(-0.58, '#ffffff', 'O₂');
  outlet(-0.42, '#e9e9e9', () => t('env.air'));
  outlet(-0.95, '#f5d000', () => t('env.vac'));
  // twin switched sockets
  for (const x of [0.25, 0.48, 1.0]) {
    const s = box(0.15, 0.09, 0.012, M.plasticWhite, x, 1.46, wallZ + 0.076, { r: 0.004, cast: false }); root.add(s);
    for (const dx of [-0.035, 0.035]) root.add(box(0.022, 0.03, 0.004, M.plasticDark, x + dx, 1.46, wallZ + 0.083, { cast: false }));
  }
  // nurse call handset on its coiled lead
  root.add(box(0.05, 0.11, 0.03, M.plasticWhite, -0.18, 1.33, wallZ + 0.09, { r: 0.012 }));
  root.add(box(0.016, 0.016, 0.006, M.red, -0.18, 1.355, wallZ + 0.107, { r: 0.003, cast: false }));

  // oxygen flowmeter (0-15 L/min) hanging from the O2 outlet
  const fm = new THREE.Group(); fm.position.set(-0.58, 1.30, wallZ + 0.11);
  fm.add(cyl(0.018, 0.018, 0.16, M.glass, 0, 0, 0));
  fm.add(cyl(0.02, 0.02, 0.025, M.chrome, 0, 0.09, 0));
  fm.add(cyl(0.022, 0.022, 0.03, M.chrome, 0, -0.095, 0));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshStandardMaterial({ color: '#d8dbe0', metalness: 1, roughness: 0.2 }));
  ball.position.y = -0.07; fm.add(ball);
  const knob = cyl(0.016, 0.016, 0.02, M.o2Green, 0, 0.11, 0); fm.add(knob);
  const nipple = cyl(0.006, 0.004, 0.03, M.plasticGrey, 0, -0.125, 0); fm.add(nipple);
  root.add(fm);
  refs.flowmeter = { group: fm, ball, outletWorld: new THREE.Vector3(-0.58, 1.165, wallZ + 0.11) };

  // suction regulator + liner canister
  const suc = new THREE.Group(); suc.position.set(-0.95, 1.22, wallZ + 0.11);
  suc.add(cyl(0.035, 0.035, 0.03, M.plasticWhite, 0, 0.14, 0).rotateX(Math.PI / 2));
  suc.add(cyl(0.06, 0.055, 0.2, new THREE.MeshPhysicalMaterial({ color: '#d4e7f2', roughness: 0.1, transparent: true, opacity: 0.5, clearcoat: 1, depthWrite: false }), 0, 0, 0));
  suc.add(cyl(0.064, 0.064, 0.02, new THREE.MeshStandardMaterial({ color: '#2a6fb5', roughness: 0.4 }), 0, 0.105, 0));
  root.add(suc);
  root.add(tube([[-0.95, 1.33, wallZ + 0.11], [-0.98, 1.05, wallZ + 0.16], [-0.9, 0.95, wallZ + 0.2], [-0.82, 1.1, wallZ + 0.16]], 0.005, M.tubeClear));

  // wall-mounted diagnostic set + aneroid sphygmomanometer
  root.add(box(0.36, 0.12, 0.05, M.plasticWhite, -1.32, 1.62, wallZ + 0.025, { r: 0.01 }));
  for (const dx of [-0.07, 0.07]) root.add(cyl(0.016, 0.016, 0.14, M.plasticBlack, -1.32 + dx, 1.70, wallZ + 0.05, { seg: 12 }));
  const gauge = cyl(0.06, 0.06, 0.035, M.plasticGrey, -1.32, 1.36, wallZ + 0.03); gauge.rotation.x = Math.PI / 2; root.add(gauge);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.052, 32), new THREE.MeshStandardMaterial({ map: T.labelTexture(['mmHg', '0 · 300'], { w: 256, h: 256, font: 'bold 34px Arial' }), roughness: 0.4 }));
  face.position.set(-1.32, 1.36, wallZ + 0.049); root.add(face);

  // patient monitor on an articulated wall arm (patient's left)
  const monArm = new THREE.Group(); monArm.position.set(0.72, 1.86, wallZ);
  monArm.add(box(0.1, 0.16, 0.03, M.plasticGrey, 0, 0, 0.015, { r: 0.008 }));
  const armSeg = box(0.05, 0.04, 0.26, M.plasticGrey, 0, 0, 0.15, { r: 0.012 }); monArm.add(armSeg);
  root.add(monArm);
  const monitor = new THREE.Group(); monitor.name = 'monitor';
  monitor.position.set(0.66, 1.80, wallZ + 0.34); monitor.rotation.set(deg(-8), deg(-28), 0);
  monitor.add(box(0.40, 0.30, 0.075, M.plasticWhite, 0, 0, -0.03, { r: 0.018 }));
  monitor.add(box(0.36, 0.24, 0.01, M.plasticBlack, 0, 0.012, 0.009, { r: 0.004, cast: false }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.335, 0.21), M.screenOff); screen.position.set(0, 0.012, 0.0145); monitor.add(screen);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.335, 0.21), new THREE.MeshPhysicalMaterial({ color: '#000', roughness: 0.04, transparent: true, opacity: 0.12, clearcoat: 1, depthWrite: false }));
  glass.position.set(0, 0.012, 0.016); monitor.add(glass);
  const led = box(0.012, 0.006, 0.004, new THREE.MeshBasicMaterial({ color: '#4cff7a' }), 0.15, -0.125, 0.008, { cast: false }); monitor.add(led);
  const knobM = cyl(0.016, 0.016, 0.012, M.plasticGrey, 0.13, -0.125, 0.012); knobM.rotation.x = Math.PI / 2; monitor.add(knobM);
  root.add(monitor);
  refs.monitor = { group: monitor, screen, cableAnchor: new THREE.Vector3(0.55, 1.62, wallZ + 0.32) };

  // sharps bin, gloves, alcohol gel, apron roll (left partition wall, nurse side)
  const wx = BAY.x0;
  const sharps = new THREE.Group(); sharps.position.set(wx + 0.12, 1.12, -0.95);
  sharps.add(box(0.2, 0.24, 0.16, M.sharpsYellow, 0, 0, 0, { r: 0.012 }));
  sharps.add(box(0.21, 0.05, 0.17, M.sharpsLid, 0, 0.14, 0, { r: 0.01 }));
  const sl = label(() => [t('env.sharps1'), t('env.sharps2')], 0.16, 0.08, { bg: '#f2c21b', fg: '#111', font: 'bold 44px Arial' }, 512); sl.rotation.y = Math.PI / 2; sl.position.set(0.101, -0.02, 0); sharps.add(sl);
  root.add(sharps);
  const gloveCols = ['#4f7fd9', '#7f58c4', '#3fa46c'];
  gloveCols.forEach((c, i) => {
    const g = box(0.125, 0.07, 0.24, new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }), wx + 0.07, 1.46 + i * 0.085, 0.15, { r: 0.006 });
    root.add(g);
    const tissue = box(0.03, 0.02, 0.06, M.plasticWhite, wx + 0.135, 1.46 + i * 0.085 + 0.025, 0.15, { cast: false }); root.add(tissue);
  });
  root.add(box(0.14, 0.27, 0.03, M.wire || M.alu, wx + 0.015, 1.545, 0.15, { cast: false }));
  const gel = new THREE.Group(); gel.position.set(wx + 0.05, 1.25, 0.55);
  gel.add(box(0.1, 0.2, 0.09, M.plasticWhite, 0, 0, 0, { r: 0.015 }));
  gel.add(box(0.08, 0.03, 0.04, M.plasticGrey, 0, -0.08, 0.05, { r: 0.008 }));
  const gl = label(() => [t('env.gel1'), t('env.gel2')], 0.07, 0.05, { font: 'bold 60px Arial', fg: '#1a5fa8' }, 256); gl.rotation.y = Math.PI / 2; gl.position.set(0.051, 0.03, 0); gel.add(gl);
  gel.rotation.y = 0; root.add(gel);
  refs.gel = gel;
  root.add(cyl(0.05, 0.05, 0.3, new THREE.MeshStandardMaterial({ color: '#f5f3ea', roughness: 0.7 }), wx + 0.06, 1.62, 0.95).rotateX(Math.PI / 2));

  // clinical waste (orange-lidded) and domestic waste pedal bins
  const bin = (x, z, lid) => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    g.add(cyl(0.16, 0.15, 0.48, M.plasticWhite, 0, 0.24, 0, { seg: 28 }));
    g.add(cyl(0.165, 0.165, 0.04, new THREE.MeshStandardMaterial({ color: lid, roughness: 0.4 }), 0, 0.5, 0, { seg: 28 }));
    g.add(box(0.12, 0.02, 0.06, M.plasticDark, 0, 0.02, 0.17));
    root.add(g); aoFloor(0.5, 0.5, x, z);
  };
  bin(wx + 0.22, -1.32, '#e8761b'); bin(wx + 0.58, -1.36, '#232323');

  // visitor chair
  const chair = new THREE.Group(); chair.position.set(wx + 0.35, 0, 1.1); chair.rotation.y = deg(70);
  if (room && room.spots && room.spots.chair) { const sp = room.spots.chair; chair.position.set(sp.x, 0, sp.z); chair.rotation.y = Math.atan2(sp.face[0], sp.face[1]) + deg(-25); }
  chair.add(box(0.48, 0.07, 0.46, M.vinylSeat, 0, 0.46, 0, { r: 0.03 }));
  const backrest = box(0.48, 0.42, 0.06, M.vinylSeat, 0, 0.78, -0.22, { r: 0.03 }); backrest.rotation.x = deg(-8); chair.add(backrest);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) chair.add(cyl(0.012, 0.012, 0.44, M.steel, sx * 0.21, 0.22, sz * 0.19, { seg: 10 }));
  for (const sx of [-1, 1]) { chair.add(box(0.05, 0.03, 0.4, M.plasticDark, sx * 0.27, 0.66, -0.02, { r: 0.012 })); chair.add(cyl(0.012, 0.012, 0.2, M.steel, sx * 0.27, 0.56, 0.12, { seg: 10 })); }
  root.add(chair); aoFloor(0.9, 0.9, chair.position.x, chair.position.z);

  // wall clock (driven in update) and bay signage
  const clock = new THREE.Group(); clock.position.set(-0.2, 2.25, wallZ + 0.03);
  clock.add(cyl(0.16, 0.16, 0.04, M.plasticWhite, 0, 0, 0, { seg: 48 }).rotateX(Math.PI / 2));
  const dialTex = (() => { const c = T.mkCanvas(512), x = c.getContext('2d'); x.fillStyle = '#fbfbf8'; x.fillRect(0, 0, 512, 512); x.translate(256, 256);
    for (let i = 0; i < 60; i++) { x.save(); x.rotate(i * Math.PI / 30); x.fillStyle = '#111'; x.fillRect(-2 - (i % 5 === 0 ? 3 : 0), -236, 4 + (i % 5 === 0 ? 6 : 0), i % 5 === 0 ? 34 : 14); x.restore(); }
    x.font = 'bold 54px Arial'; x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let h = 1; h <= 12; h++) { const a = h * Math.PI / 6; x.fillText(String(h), Math.sin(a) * 170, -Math.cos(a) * 170); }
    return T.toTexture(c, { wrap: false }); })();
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.145, 48), new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.5 })); dial.position.z = 0.021; clock.add(dial);
  const hand = (len, w, col, z) => { const p = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.003), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })); m.position.y = len / 2 - 0.015; p.add(m); p.position.z = z; clock.add(p); return p; };
  refs.clock = { h: hand(0.085, 0.009, '#111', 0.024), m: hand(0.12, 0.006, '#111', 0.027), s: hand(0.125, 0.002, '#c4161c', 0.03) };
  root.add(clock);
  const sign = label(() => [{ text: t('env.sign1'), font: 'bold 44px Arial', color: '#ffffff' }, { text: t('env.sign2'), font: '44px Arial', color: '#ffffff' }], 0.42, 0.16, { bg: '#005eb8' }, 512);
  sign.position.set(0.6, 2.32, wallZ + 0.005); root.add(sign);

  // ------------------------------------------------------------------ trolley (ED stretcher)
  const trolley = buildTrolley(M);
  root.add(trolley.group);
  refs.trolley = trolley;
  aoFloor(1.2, 2.5, 0, -0.28);

  // ------------------------------------------------------------------ IV stand + volumetric pump
  const iv = buildIVStand(M);
  iv.group.position.set(0.68, 0, -0.95); root.add(iv.group);
  refs.iv = iv;
  aoFloor(0.7, 0.7, 0.68, -0.95);

  // ------------------------------------------------------------------ out-of-case panel anchor
  // (no computer in the bay: the menu and the debrief float here, beside the spawn point)
  const wow = new THREE.Group(); wow.name = 'panelStand';
  const wowScreen = new THREE.Group(); wowScreen.position.set(0, 1.36, -0.06); wowScreen.rotation.x = deg(-8);
  wow.add(wowScreen);
  root.add(wow);
  refs.wow = { group: wow, screenAnchor: wowScreen };

  // ------------------------------------------------------------------ corridor dressing
  // crash trolley
  const crash = new THREE.Group(); crash.position.set(-0.35, 0, 3.78); crash.rotation.y = Math.PI;
  if (room && room.spots && room.spots.crash) { const sp = room.spots.crash; crash.position.set(sp.x, 0, sp.z); crash.rotation.y = Math.atan2(sp.face[0], sp.face[1]); }
  crash.add(box(0.72, 0.9, 0.5, M.red, 0, 0.55, 0, { r: 0.02 }));
  for (let i = 0; i < 4; i++) crash.add(box(0.66, 0.006, 0.01, M.plasticDark, 0, 0.3 + i * 0.18, 0.252, { cast: false }));
  crash.add(box(0.36, 0.22, 0.26, new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 0.4 }), -0.1, 1.12, 0, { r: 0.02 }));
  crash.add(box(0.16, 0.1, 0.01, M.plasticBlack, -0.1, 1.16, 0.131, { cast: false }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) crash.add(cyl(0.04, 0.04, 0.035, M.rubber, sx * 0.3, 0.05, sz * 0.2).rotateZ(Math.PI / 2));
  root.add(crash); aoFloor(1.0, 0.8, crash.position.x, crash.position.z);
  // corridor hand rail and posters
  if (!room) root.add(box(10, 0.04, 0.04, M.wood, 0, 0.9, 4.16, { r: 0.015 }));
  const poster = label(() => [{ text: t('env.p1a'), font: 'bold 44px Arial', color: '#005eb8' }, { text: t('env.p1b'), font: 'bold 40px Arial', color: '#005eb8' }, { text: t('env.p1c'), font: '30px Arial' }, { text: t('env.p1d'), font: '30px Arial' }], 0.42, 0.594, { bg: '#ffffff' }, 512);
  poster.position.set(0.45, 1.45, 4.195); poster.rotation.y = Math.PI; root.add(poster);
  if (room) { poster.position.set(room.bounds.x1 - 0.005, 1.5, 2.35); poster.rotation.y = -Math.PI / 2; }
  const poster2 = label(() => [{ text: t('env.p2a'), font: 'bold 72px Arial', color: '#c4161c' }, { text: t('env.p2b'), font: '40px Arial' }, { text: t('env.p2c'), font: '34px Arial' }, { text: t('env.p2d'), font: 'bold 34px Arial' }], 0.42, 0.594, { bg: '#fff7e6' }, 512);
  poster2.position.set(1.15, 1.45, 4.195); poster2.rotation.y = Math.PI; root.add(poster2);
  if (room) { poster2.position.set(room.bounds.x1 - 0.005, 1.5, 2.85); poster2.rotation.y = -Math.PI / 2; }
  // opposite cubicle with its curtain drawn
  if (!room) { const opp = curtainPanel(2.6, 1.6, 41); opp.rotation.y = Math.PI; opp.position.set(3.4, 0, 4.15); root.add(opp); }

  // ------------------------------------------------------------------ equipment the nurse uses by touch (not baked)
  refs.kit = buildKit(M);
  root.add(refs.kit.group);

  // objects that move or change at runtime are kept out of static batching
  refs.dynamic = [refs.clock.h, refs.clock.m, refs.clock.s, refs.monitor.screen, refs.iv.bagGroup, refs.flowmeter.ball, refs.trolley.dynBack, refs.kit.group];

  refs.update = (t) => {
    const d = new Date();
    const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    refs.clock.s.rotation.z = -s * Math.PI / 30; refs.clock.m.rotation.z = -m * Math.PI / 30; refs.clock.h.rotation.z = -h * Math.PI / 6;
    void t;
  };
  return refs;
}

// ---------------------------------------------------------------------------
function buildTrolley(M) {
  const g = new THREE.Group(); g.name = 'trolley';
  const { seatTop, hingeZ, footZ, headZ, width } = TROLLEY;
  const len = footZ - headZ, midZ = (footZ + headZ) / 2;

  // base shroud, castors and hydraulic columns
  g.add(box(0.58, 0.14, 1.75, M.plasticGrey, 0, 0.2, midZ, { r: 0.04 }));
  for (const sx of [-1, 1]) for (const z of [headZ + 0.12, footZ - 0.12]) {
    const c = new THREE.Group(); c.position.set(sx * 0.28, 0, z);
    c.add(box(0.04, 0.08, 0.06, M.plasticDark, 0, 0.11, 0, { r: 0.01 }));
    c.add(cyl(0.065, 0.065, 0.045, M.rubber, 0, 0.065, 0.02, { seg: 24 }).rotateZ(Math.PI / 2));
    g.add(c);
  }
  for (const z of [headZ + 0.45, footZ - 0.45]) g.add(cyl(0.05, 0.06, 0.36, M.chrome, 0, 0.42, z));
  for (const z of [headZ + 0.45, footZ - 0.45]) g.add(box(0.22, 0.07, 0.22, M.plasticDark, 0, 0.3, z, { r: 0.02 }));
  // foot pedals
  for (const z of [footZ - 0.08]) g.add(box(0.5, 0.025, 0.07, M.plasticDark, 0, 0.12, z, { r: 0.008 }));

  // deck frame
  g.add(box(width + 0.04, 0.05, len, M.steel, 0, seatTop - 0.13, midZ, { r: 0.012 }));
  // seat/leg section mattress
  const seatLen = footZ - hingeZ;
  g.add(box(width, 0.1, seatLen, M.mattress, 0, seatTop - 0.05, hingeZ + seatLen / 2, { r: 0.04, seg: 4 }));
  // sheet on the seat section
  const sheet = box(width + 0.01, 0.012, seatLen - 0.02, M.sheet, 0, seatTop + 0.002, hingeZ + seatLen / 2 + 0.005, { r: 0.005, seg: 2 });
  g.add(sheet);

  // backrest (pivot at hinge)
  const pivot = new THREE.Group(); pivot.position.set(0, seatTop - 0.05, hingeZ);
  pivot.rotation.x = THREE.MathUtils.degToRad(TROLLEY.backAngleDeg);
  const backLen = 0.86;
  const backMat = box(width, 0.1, backLen, M.mattress, 0, 0, -backLen / 2 + 0.03, { r: 0.04, seg: 4 }); pivot.add(backMat);
  const backSheet = box(width + 0.01, 0.012, backLen - 0.04, M.sheet, 0, 0.052, -backLen / 2 + 0.03, { r: 0.005, seg: 2 }); pivot.add(backSheet);
  pivot.add(box(width - 0.06, 0.03, backLen - 0.1, M.steel, 0, -0.07, -backLen / 2 + 0.03));
  g.add(pivot);
  // gas strut under the backrest
  g.add(cyl(0.012, 0.012, 0.5, M.chrome, 0, seatTop - 0.22, hingeZ - 0.32).rotateX(THREE.MathUtils.degToRad(48)));

  // pillow against the backrest
  const pgeo = new RoundedBoxGeometry(0.58, 0.16, 0.4, 6, 0.075);
  const pp = pgeo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), z = pp.getZ(i);
    const puff = Math.max(0, 1 - (x / 0.29) ** 2) * Math.max(0, 1 - (z / 0.2) ** 2);
    const dent = Math.exp(-((x / 0.12) ** 2) - (((z + 0.05) / 0.1) ** 2)) * 0.35;  // head-shaped hollow
    pp.setY(i, pp.getY(i) * (0.45 + 0.85 * Math.sqrt(puff)) * (pp.getY(i) > 0 ? 1 - dent : 1));
    pp.setX(i, x * (1 - 0.06 * Math.abs(z) / 0.2));
  }
  pgeo.computeVertexNormals();
  const pillowMat = M.sheet.clone(); pillowMat.color = new THREE.Color('#eef1f4');
  const pillow = mesh(pgeo, pillowMat); pillow.position.set(0, 0.1, -0.66); pillow.rotation.x = -0.12; pivot.add(pillow);
  // The baked backrest (with its pillow) cannot move. At runtime it is hidden (see hideTaggedParts)
  // and this movable copy, lit in real time, follows the patient's position (sitting, semi, flat).
  const dynBack = pivot.clone(true); dynBack.name = 'backrestMovable'; dynBack.visible = false;
  dynBack.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.userData = {}; o.castShadow = true; o.receiveShadow = true; } });
  dynBack.userData.pillow = dynBack.children[pivot.children.indexOf(pillow)];
  pivot.traverse((o) => { if (o.isMesh) o.userData.tag = 'backrest'; });
  g.add(dynBack);

  // side rails: far side up, nurse side lowered
  const railUp = new THREE.Group(); railUp.position.set(width / 2 + 0.035, seatTop + 0.18, hingeZ + 0.33);
  railUp.add(cyl(0.014, 0.014, 0.95, M.chrome, 0, 0, 0, { seg: 12 }).rotateX(Math.PI / 2));
  railUp.add(cyl(0.014, 0.014, 0.95, M.chrome, 0, -0.14, 0, { seg: 12 }).rotateX(Math.PI / 2));
  for (const z of [-0.44, 0, 0.44]) railUp.add(cyl(0.012, 0.012, 0.32, M.chrome, 0, -0.12, z, { seg: 10 }));
  g.add(railUp);
  const railDown = railUp.clone(); railDown.position.set(-(width / 2 + 0.035), seatTop - 0.2, hingeZ + 0.33); g.add(railDown);

  // folded blanket on the leg section, push handles, O2 cylinder holder
  const blk = box(0.5, 0.05, 0.42, M.blanket, 0.02, seatTop + 0.03, footZ - 0.25, { r: 0.02, seg: 3 }); blk.rotation.y = 0.06; g.add(blk);
  for (const sx of [-1, 1]) g.add(cyl(0.016, 0.016, 0.28, M.plasticDark, sx * 0.26, seatTop + 0.02, footZ + 0.05, { seg: 12 }).rotateX(Math.PI / 2 - 0.4));
  const cyl02 = new THREE.Group(); cyl02.position.set(0.22, 0.38, footZ + 0.02);
  cyl02.add(cyl(0.05, 0.05, 0.42, new THREE.MeshStandardMaterial({ color: '#fbfbf9', roughness: 0.35 }), 0, 0, 0));
  cyl02.add(cyl(0.025, 0.04, 0.08, M.plasticDark, 0, 0.25, 0));
  g.add(cyl02);

  return { group: g, pivot, pillow, seatTop, hingeZ, dynBack };
}

// Equipment used by touch in the single-scenario build: ECG cart with a defibrillator,
// procedure trolley with the medicine and cannulation trays, wall phone and the bed
// control handset. Kept out of the lightmap so it can be added without rebaking.
function buildKit(M) {
  const g = new THREE.Group(); g.name = 'kit';
  const white = M.plasticWhite, grey = M.plasticGrey, dark = M.plasticDark;
  const castors = (grp, hw, hd) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) grp.add(cyl(0.03, 0.03, 0.025, M.rubber, sx * hw, 0.03, sz * hd).rotateZ(Math.PI / 2)); };

  // ECG cart (12-lead machine on top, defibrillator on the lower shelf), nurse side near the chest
  const ecg = new THREE.Group(); ecg.position.set(-1.02, 0, -0.42); ecg.rotation.y = deg(90);
  ecg.add(box(0.46, 0.04, 0.4, grey, 0, 0.09, 0, { r: 0.012 })); castors(ecg, 0.19, 0.16);
  for (const sx of [-1, 1]) ecg.add(cyl(0.014, 0.014, 0.86, M.alu, sx * 0.19, 0.52, -0.16));
  ecg.add(box(0.48, 0.03, 0.42, white, 0, 0.5, 0, { r: 0.01 }));                       // lower shelf
  ecg.add(box(0.5, 0.03, 0.42, white, 0, 0.94, 0, { r: 0.01 }));                       // top shelf
  const machine = new THREE.Group(); machine.position.set(0, 0.955, 0.02);
  machine.add(box(0.36, 0.07, 0.28, M.plasticWhite, 0, 0.035, 0, { r: 0.015 }));
  const scr = new THREE.Group(); scr.position.set(0, 0.08, -0.08); scr.rotation.x = deg(-55);
  scr.add(box(0.26, 0.17, 0.02, M.plasticBlack, 0, 0, 0, { r: 0.008 }));
  const ecgScreenMat = new THREE.MeshBasicMaterial({ color: '#0b1a12', toneMapped: false });
  const ecgScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.14), ecgScreenMat); ecgScreen.position.z = 0.011; scr.add(ecgScreen);
  machine.add(scr);
  machine.add(box(0.2, 0.012, 0.06, dark, 0.04, 0.071, 0.09, { r: 0.004, cast: false }));     // keypad
  machine.add(box(0.3, 0.01, 0.05, new THREE.MeshStandardMaterial({ color: '#f7f7f2', roughness: 0.8 }), 0, 0.04, 0.15, { cast: false })); // paper out
  // lead bundle coiled on the side
  const lead = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 8, 24), new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.5 }));
  lead.rotation.x = Math.PI / 2; lead.position.set(0.15, 0.08, 0.02); machine.add(lead);
  ecg.add(machine);
  const defib = new THREE.Group(); defib.position.set(0, 0.515, 0.02);
  defib.add(box(0.32, 0.2, 0.24, new THREE.MeshStandardMaterial({ color: '#f1b41c', roughness: 0.45 }), 0, 0.1, 0, { r: 0.02 }));
  defib.add(box(0.2, 0.12, 0.01, M.plasticBlack, -0.03, 0.12, 0.121, { r: 0.004, cast: false }));
  defib.add(box(0.05, 0.05, 0.012, new THREE.MeshStandardMaterial({ color: '#d32f2f', roughness: 0.4 }), 0.11, 0.08, 0.121, { r: 0.008, cast: false }));
  const padsPack = box(0.14, 0.02, 0.1, new THREE.MeshStandardMaterial({ color: '#e8eef2', roughness: 0.6 }), 0, 0.21, 0.02, { r: 0.004 }); defib.add(padsPack);
  ecg.add(defib);
  g.add(ecg);

  // procedure trolley next to the nurse: medicine tray and cannulation tray
  const tro = new THREE.Group(); tro.position.set(-1.12, 0, 0.12); tro.rotation.y = deg(90);
  tro.add(box(0.52, 0.025, 0.38, M.steel, 0, 0.88, 0, { r: 0.008 })); tro.add(box(0.52, 0.025, 0.38, M.steel, 0, 0.32, 0, { r: 0.008 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tro.add(cyl(0.012, 0.012, 0.84, M.steel, sx * 0.24, 0.47, sz * 0.17, { seg: 10 }));
  castors(tro, 0.22, 0.15);
  const tray = (x, col) => { const t0 = new THREE.Group(); t0.position.set(x, 0.9, 0); t0.add(box(0.2, 0.025, 0.26, new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }), 0, 0.012, 0, { r: 0.008 })); tro.add(t0); return t0; };
  const medTray = tray(-0.12, '#cfe3f2'), ivTray = tray(0.13, '#e6e9ec');
  // medicines: aspirin in a pot, GTN spray, morphine syringe
  const aspirin = new THREE.Group(); aspirin.position.set(-0.05, 0.025, -0.06);
  aspirin.add(cyl(0.022, 0.018, 0.04, new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.2, transmission: 0, transparent: true, opacity: 0.85 }), 0, 0.02, 0));
  for (let i = 0; i < 3; i++) aspirin.add(cyl(0.006, 0.006, 0.003, new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.6 }), (i - 1) * 0.008, 0.006, 0.002));
  medTray.add(aspirin);
  const gtn = new THREE.Group(); gtn.position.set(0.05, 0.025, -0.05);
  gtn.add(cyl(0.012, 0.012, 0.07, new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.4 }), 0, 0.035, 0));
  gtn.add(cyl(0.007, 0.007, 0.018, white, 0, 0.078, 0));
  medTray.add(gtn);
  const morphine = new THREE.Group(); morphine.position.set(0, 0.03, 0.07);
  morphine.add(cyl(0.007, 0.007, 0.09, new THREE.MeshPhysicalMaterial({ color: '#f3f6f8', roughness: 0.1, transparent: true, opacity: 0.8 }), 0, 0, 0).rotateZ(Math.PI / 2));
  morphine.add(cyl(0.0015, 0.0015, 0.03, M.chrome, 0.06, 0, 0).rotateZ(Math.PI / 2));
  morphine.add(box(0.025, 0.012, 0.004, new THREE.MeshStandardMaterial({ color: '#7b1fa2', roughness: 0.5 }), -0.01, 0.009, 0, { cast: false }));
  medTray.add(morphine);
  // cannulation: cannula, tourniquet, blood tubes, glucometer
  const cannula = new THREE.Group(); cannula.position.set(-0.04, 0.03, -0.06);
  cannula.add(cyl(0.005, 0.005, 0.05, new THREE.MeshStandardMaterial({ color: '#ec407a', roughness: 0.4 }), 0, 0, 0).rotateZ(Math.PI / 2));
  cannula.add(cyl(0.0012, 0.0012, 0.035, M.chrome, 0.04, 0, 0).rotateZ(Math.PI / 2));
  ivTray.add(cannula);
  ivTray.add(box(0.14, 0.004, 0.025, new THREE.MeshStandardMaterial({ color: '#1e88e5', roughness: 0.6 }), 0, 0.03, 0.0, { cast: false }));   // tourniquet
  for (let i = 0; i < 3; i++) ivTray.add(cyl(0.006, 0.006, 0.07, new THREE.MeshStandardMaterial({ color: ['#c62828', '#7cb342', '#8e24aa'][i] }), 0.03 + i * 0.016, 0.03, 0.08).rotateX(Math.PI / 2));
  const gluco = box(0.045, 0.02, 0.08, dark, -0.06, 0.035, 0.08, { r: 0.006 }); ivTray.add(gluco);
  g.add(tro);

  // wall phone (left wall, beside the sharps bin)
  const phone = new THREE.Group(); phone.position.set(BAY.x0 + 0.03, 1.42, -0.45); phone.rotation.y = deg(90);
  phone.add(box(0.12, 0.2, 0.04, M.plasticGrey, 0, 0, 0, { r: 0.01 }));
  const handset = box(0.05, 0.19, 0.045, M.plasticBlack, -0.045, 0, 0.03, { r: 0.02 }); phone.add(handset);
  phone.add(box(0.06, 0.08, 0.004, dark, 0.02, -0.02, 0.022, { cast: false }));
  const plabel = label(() => [{ text: t('env.phone'), font: 'bold 40px Arial', color: '#ffffff' }], 0.1, 0.025, { bg: '#005eb8' }, 256); plabel.position.set(0, 0.125, 0.021); phone.add(plabel);
  g.add(phone);

  // bed control handset hanging on the near side rail
  const bedCtl = new THREE.Group(); bedCtl.position.set(-0.405, 0.6, 0.0);
  bedCtl.add(box(0.025, 0.14, 0.05, M.plasticWhite, 0, 0, 0, { r: 0.01 }));
  ['#1e88e5', '#43a047', '#f9a825'].forEach((c, i) => bedCtl.add(box(0.004, 0.022, 0.03, new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }), -0.013, 0.04 - i * 0.032, 0, { cast: false })));
  bedCtl.add(cyl(0.003, 0.003, 0.25, dark, 0.0, 0.18, 0.0, { seg: 6 }));
  g.add(bedCtl);

  // patient chart on a clipboard hooked over the foot of the trolley, facing the nurse
  const chart = new THREE.Group(); chart.position.set(0.16, TROLLEY.seatTop - 0.14, TROLLEY.footZ + 0.03); chart.rotation.x = deg(-10);
  chart.add(box(0.235, 0.32, 0.008, new THREE.MeshStandardMaterial({ color: '#6b4a2e', roughness: 0.55 }), 0, 0, 0, { r: 0.004 }));
  const chartTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 340; const x = c.getContext('2d');
    x.fillStyle = '#f7f6f1'; x.fillRect(0, 0, 256, 340); x.fillStyle = '#005eb8'; x.fillRect(0, 0, 256, 34);
    x.fillStyle = '#ffffff'; x.font = 'bold 18px Arial'; x.fillText('PRONTO SOCCORSO', 14, 23);
    x.strokeStyle = '#c9ccd2'; x.lineWidth = 1; for (let i = 0; i < 12; i++) { x.beginPath(); x.moveTo(14, 70 + i * 22); x.lineTo(242, 70 + i * 22); x.stroke(); }
    x.fillStyle = '#3a4350'; for (let i = 0; i < 7; i++) x.fillRect(16, 60 + i * 22 * 1.4, 60 + ((i * 47) % 120), 4);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.215, 0.285), new THREE.MeshStandardMaterial({ map: chartTex, roughness: 0.8 }));
  sheet.position.set(0, -0.012, 0.0045); chart.add(sheet);
  chart.add(box(0.09, 0.03, 0.016, M.chrome, 0, 0.15, 0.006, { r: 0.004 }));            // clip
  chart.add(box(0.05, 0.05, 0.006, M.chrome, 0, 0.18, -0.01));                          // hook over the foot rail
  g.add(chart);

  return { group: g, ecg: { group: ecg, machine, screen: ecgScreen, defib, padsPack }, tray: { group: tro, aspirin, gtn, morphine, cannula, gluco }, phone, bedCtl, chart };
}

function buildIVStand(M) {
  const g = new THREE.Group(); g.name = 'ivStand';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = box(0.3, 0.025, 0.035, M.chrome, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15, { r: 0.008 }); leg.rotation.y = -a; g.add(leg);
    g.add(cyl(0.025, 0.025, 0.025, M.rubber, Math.cos(a) * 0.29, 0.025, Math.sin(a) * 0.29).rotateX(Math.PI / 2));
  }
  g.add(cyl(0.013, 0.013, 1.95, M.chrome, 0, 1.0, 0, { seg: 14 }));
  const hooks = new THREE.Group(); hooks.position.y = 1.98;
  for (const a of [0, Math.PI]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 16, Math.PI * 1.3), M.chrome); h.position.set(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05); h.rotation.y = a; hooks.add(h); }
  g.add(hooks);

  // volumetric infusion pump
  const pump = new THREE.Group(); pump.position.set(0, 1.18, 0.07);
  pump.add(box(0.15, 0.2, 0.12, M.plasticWhite, 0, 0, 0, { r: 0.015 }));
  const pscreen = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.055), M.screenOff); pscreen.position.set(0, 0.05, 0.061); pump.add(pscreen);
  pump.add(box(0.11, 0.05, 0.004, M.plasticGrey, 0, -0.04, 0.061, { cast: false }));
  g.add(pump);

  // fluid bag (hidden until fluids are prescribed)
  const bagGroup = new THREE.Group(); bagGroup.position.set(0.05, 1.82, 0); bagGroup.visible = false;
  const bagGeo = new RoundedBoxGeometry(0.13, 0.22, 0.035, 4, 0.016);
  const bag = mesh(bagGeo, M.bagFluid, { cast: false }); bagGroup.add(bag);
  const fluid = mesh(new RoundedBoxGeometry(0.12, 0.2, 0.028, 3, 0.012), new THREE.MeshPhysicalMaterial({ color: '#eaf6ff', roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false }), { cast: false });
  fluid.position.y = -0.005; bagGroup.add(fluid);
  const bagLabel = label(() => [{ text: t('env.bag1'), font: 'bold 34px Arial', color: '#0a4f9c' }, { text: t('env.bag2'), font: 'bold 40px Arial' }], 0.08, 0.05, {}, 256);
  bagLabel.position.set(0, 0.02, 0.019); bagGroup.add(bagLabel);
  const chamber = cyl(0.009, 0.009, 0.06, M.glass, 0, -0.16, 0); bagGroup.add(chamber);
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 8, 6), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0, transparent: true, opacity: 0.8 }));
  drop.position.set(0, -0.14, 0); bagGroup.add(drop);
  g.add(bagGroup);

  return { group: g, pump, pumpScreen: pscreen, bagGroup, fluid, drop };
}
