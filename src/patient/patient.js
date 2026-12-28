// The virtual patient: a Microsoft Rocketbox avatar (MIT) with a full facial
// blendshape set, posed procedurally to sit on the ED trolley and driven by
// the physiology engine. It has breathing at the live respiratory rate,
// accessory-muscle use, a gaze that follows the nurse, blinks, facial
// expressions (pain, distress, anxiety, drowsiness), viseme lip-sync, cough,
// rigors, skin signs and the clinical devices the nurse attaches.
// v4 ("human-like" pass): wet corneas that catch the room lights, subsurface skin
// shading, sweat concentrated on the forehead and upper lip, waves of pain (breath
// held, grimace, head down, fist pressed to the sternum), sighs, swallowing when
// nauseated, breath-to-breath variation and small living head movements.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildVolumes, bodyHit, pushOut, prepareVolumes } from './body.js';
import { createSkinUniforms, makeSkinMaterial, setSkinAttributes } from './skin.js';
import { materials } from '../world/materials.js';
import { TROLLEY } from '../world/environment.js';
import { Cable } from './cable.js';

export const AVATARS = {
  Female_Adult_02: { prefix: 'f002' },
  Female_Adult_17: { prefix: 'f006' },
  Male_Adult_03: { prefix: 'm004', scalp: true, bare: true },   // scalp: balding head, the skin signs reach the top of the head; bare: has an undressed body
  Male_Adult_13: { prefix: 'm010', noOpacity: true, scalp: true },
  Female_Adult_05: { prefix: 'f005' },
  Female_Adult_13: { prefix: 'f019' },
  Male_Adult_12: { prefix: 'm007', noOpacity: true },
  Male_Adult_14: { prefix: 'm012', noOpacity: true, scalp: true },
};

const D2R = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
// elbow positions tried around the shoulder-wrist line (steps of 15°) and the arm points tested
const IK_TRIES = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 8, -8];
const IK_SAMPLES = [[0, 1, 0.75, 0.035], [0, 1, 1, 0.032], [1, 2, 0.35, 0.03], [1, 2, 0.7, 0.028]];
const IDQ = new THREE.Quaternion();
const smooth = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const ease = (x) => x * x * (3 - 2 * x);

// Grapheme -> Oculus viseme blendshape
export const VIS = { a: 'AA_VI_10_aa', e: 'AA_VI_11_E', i: 'AA_VI_12_I', y: 'AA_VI_12_I', o: 'AA_VI_13_O', u: 'AA_VI_14_U', w: 'AA_VI_14_U',
  p: 'AA_VI_01_PP', b: 'AA_VI_01_PP', m: 'AA_VI_01_PP', f: 'AA_VI_02_FF', v: 'AA_VI_02_FF', t: 'AA_VI_04_DD', d: 'AA_VI_04_DD',
  k: 'AA_VI_05_KK', g: 'AA_VI_05_KK', c: 'AA_VI_05_KK', q: 'AA_VI_05_KK', j: 'AA_VI_06_CH', s: 'AA_VI_07_SS', z: 'AA_VI_07_SS',
  x: 'AA_VI_07_SS', n: 'AA_VI_08_nn', l: 'AA_VI_08_nn', r: 'AA_VI_09_RR', h: 'AA_VI_10_aa' };
export const VISEMES = [...new Set(Object.values(VIS)), 'AA_VI_00_Sil', 'AA_VI_03_TH'];

export const POSTURES = {
  // recline: torso angle back from vertical (deg). Hands: lap | knee | chest | neck | thigh
  upright:  { recline: 24, slump: 0, shoulderUp: 0, handL: 'lap', handR: 'lap' },
  tripod:   { recline: -8, slump: 6, shoulderUp: 0.8, handL: 'knee', handR: 'knee' },
  chest:    { recline: 20, slump: 4, shoulderUp: 0.1, handL: 'lap', handR: 'chest' },
  slumped:  { recline: 30, slump: 10, shoulderUp: 0, handL: 'lap', handR: 'thigh' },
  anxious:  { recline: 10, slump: 0, shoulderUp: 0.4, handL: 'lap', handR: 'neck' },
  // heart attack journey: relaxed once the pain eases, sick (leaning forward, hand to mouth), faint (sagging back)
  relaxed:  { recline: 27, slump: 3, shoulderUp: 0, handL: 'lap', handR: 'lap' },
  nauseous: { recline: 4, slump: 10, shoulderUp: 0.25, handL: 'lap', handR: 'mouth' },
  faint:    { recline: 34, slump: 12, shoulderUp: 0, handL: 'lap', handR: 'lap' },
};

export class Patient {
  constructor(scene, opts = {}) {
    this.scene = scene; this.low = !!opts.low;
    this.frame = new THREE.Group(); this.frame.name = 'patientFrame';
    scene.add(this.frame);
    this.skinU = createSkinUniforms();
    this.loader = new GLTFLoader();
    this.texLoader = new THREE.TextureLoader();
    this.palmSign = 1;
    this.cables = [];
    this.devices = { monitor: false, o2: null, iv: false, fluids: false, pads: false };
    this.reset();
  }

  reset() {
    this.t = 0; this.breathPhase = 0; this.blinkTimer = 1.5; this.blinkT = -1;
    this.lookDir = new THREE.Vector3(0, 0, 1); this.lookTarget = new THREE.Vector3();
    this.saccade = new THREE.Vector3(); this.saccadeTimer = 0; this.glanceAway = 0;
    this.speech = null; this.cough = 0; this.coughQueue = 0;
    this.morph = {}; this.vis = {};
    this.signs = { rr: 16, hr: 80, distress: 0, pain: 0, anxiety: 0.2, drowsy: 0, cyanosis: 0, pallor: 0, flush: 0, hives: 0, sweat: 0, mottle: 0, rigor: 0, obstructive: 0, posture: 'upright', painWaves: 0, nausea: 0 };
    // "alive" layer: pain waves, sighs, swallows, breath-to-breath variation
    this.life = { wave: 0, waveT: -1, waveDur: 5, waveNext: 6, sighT: -1, sighNext: 14, swallowT: -1, swallowNext: 9, breathAmp: 1, breathAmpT: 1, cycle: 0 };
    this.pose = { ...POSTURES.upright };
    // backrest angle from horizontal (deg): the torso lies back against it (sitting up, semi, flat)
    this.bedAngle = TROLLEY.backAngleDeg;
    this.handTargets = { L: null, R: null };
    // reactions, idle behaviour and tools in use
    this.over = { hand: { L: null, R: null }, expr: [], tools: {}, look: null, deep: 0, nod: 0 };
    this.idle = { shiftT: 4, lean: 0, leanT: 0, roll: 0, rollT: 0, fast: 0 };
    this.audioLevel = 0; this.analyser = null;
    // set by the behaviour AI (mind.js): where to look, resting hands, knees, eyelids, mood
    this.mindLook = null; this.restMode = { L: 'side', R: 'belly' };
    this.knee = { L: 0, R: 0 }; this.kneeUpT = { L: 0, R: 0 };
    this.lids = 0; this.lidsT = 0;
    this.mood = { fear: 0, worry: 0, relief: 0 };
    this.over.shake = 0;
  }

  // ------------------------------------------------------------------ loading
  async load(id, base = 'assets/patients/') {
    this.unload();
    const cfg = AVATARS[id];
    const url = (n) => `${base}${id}/${cfg.prefix}_${n}.jpg`;
    const tex = async (n, srgb = true) => {
      const t = await this.texLoader.loadAsync(url(n));
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8;
      return t;
    };
    const [gltf, bodyC, bodyN, bodyR, headC, headN, headR, opC, opA] = await Promise.all([
      this.loader.loadAsync(`${base}${id}/${id}.glb`),
      tex('body_color'), tex('body_normal', false), tex('body_rough', false),
      tex('head_color'), tex('head_normal', false), tex('head_rough', false),
      cfg.noOpacity ? null : tex('opacity_color'), cfg.noOpacity ? null : tex('opacity_alpha', false),
    ]);
    const avatar = gltf.scene; avatar.name = 'avatar';
    avatar.scale.setScalar(0.01);
    this.avatar = avatar;
    this.meshes = [];
    avatar.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const n = o.material.name || o.name;
      o.userData.role = /_head$/.test(n) ? 'head' : /_body$/.test(n) ? 'body' : 'opacity';
      if (/_head$/.test(n)) o.material = makeSkinMaterial({ map: headC, normalMap: headN, roughnessMap: headR, physical: true, uniforms: this.skinU });
      else if (/_body$/.test(n)) o.material = makeSkinMaterial({ map: bodyC, normalMap: bodyN, roughnessMap: bodyR, physical: false, uniforms: this.skinU });
      else if (/_opacity$/.test(n)) {
        o.material = new THREE.MeshStandardMaterial({ map: opC, alphaMap: opA, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.55 });
        o.castShadow = false;
      }
      this.meshes.push(o);
    });
    this.frame.add(avatar);
    avatar.updateMatrixWorld(true);

    // bones and rest pose
    this.b = {};
    avatar.traverse((o) => { if (o.isBone) this.b[o.name.replace(/^Bip01_?/, '') || 'Root'] = o; });
    this.rest = new Map();
    for (const bone of Object.values(this.b)) this.rest.set(bone, bone.quaternion.clone());

    // bind-pose basis vectors (avatar faces +Z, up +Y) expressed in each bone's local space
    this.fwdLocal = {}; this.upLocal = {};
    for (const [k, bone] of Object.entries(this.b)) {
      const inv = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.fwdLocal[k] = Z.clone().applyQuaternion(inv);
      this.upLocal[k] = Y.clone().applyQuaternion(inv);
    }
    this._findLandmarks(cfg);
    this.headLocal = { mouth: this.b.Head.worldToLocal(this.lm.mouth.clone()), nose: this.b.Head.worldToLocal(this.lm.nose.clone()), ear: this.b.Head.worldToLocal(this.lm.headCentre.clone().add(new THREE.Vector3(-0.08, -0.02, 0.0))) };
    this._buildDevices();
    this._buildEyes();
    // touch points for hands-on examination, stored in bone space (bind pose)
    {
      const { nose, chin, collar } = this.lm;
      const lat = Math.sign(this.b.L_UpperArm.getWorldPosition(new THREE.Vector3()).x - this.b.R_UpperArm.getWorldPosition(new THREE.Vector3()).x) || 1;
      const neckMid = collar.clone().lerp(chin, 0.55).add(new THREE.Vector3(0, 0, -0.015));
      this.palpLocal = {
        carotidL: this.b.Neck.worldToLocal(neckMid.clone().add(new THREE.Vector3(lat * 0.038, 0, -0.005))),
        carotidR: this.b.Neck.worldToLocal(neckMid.clone().add(new THREE.Vector3(-lat * 0.038, 0, -0.005))),
        forehead: this.b.Head.worldToLocal(nose.clone().add(new THREE.Vector3(0, 0.068, -0.006))),
        chest: this.b.Spine2.worldToLocal(collar.clone().add(new THREE.Vector3(0, -0.1, 0.012))),
      };
    }

    // seat the pelvis on the trolley, back against the raised backrest
    const pelvisBind = this.b.Pelvis.getWorldPosition(new THREE.Vector3());
    this.seat = new THREE.Vector3(0, TROLLEY.seatTop + 0.085, TROLLEY.hingeZ + 0.115);
    avatar.position.copy(this.seat).sub(pelvisBind);
    avatar.updateMatrixWorld(true);
    // torso and thigh volumes, so the arms can be kept outside the body (bind pose)
    this.collarLocal = this.b.Spine2.worldToLocal(this.lm.collar.clone());
    this.vol = this.volDressed = buildVolumes(this);
    // the undressed body (MakeHuman base mesh, CC0, fitted to this skeleton): shown when the nurse
    // asks him to undress; a sheet covers him from the waist down
    this.undressed = false;
    if (cfg.bare) { try { await this._loadBare(`${base}${id}/bare/`); } catch (e) { console.warn('[patient] undressed body not loaded', e); this.bare = null; } }

    // morph dictionaries
    this.morphMeshes = this.meshes.filter((m) => m.morphTargetDictionary && m.morphTargetInfluences && m.morphTargetInfluences.length);
    this.loaded = true;
    this.update(0.016, null);
    return this;
  }

  unload() {
    if (!this.avatar) return;
    if (this.sheet) { this.scene.remove(this.sheet); this.sheet.geometry.dispose(); this.sheet = null; }
    this.bare = null;
    this.frame.remove(this.avatar);
    this.avatar.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } });
    this.cables.forEach((c) => c.dispose()); this.cables = [];
    if (this.mist) { this.scene.remove(this.mist.points); this.mist = null; }
    if (this.tools) { for (const m of Object.values(this.tools)) this.scene.remove(m); this.scene.remove(this.stethTube); this.tools = null; }
    this.avatar = null; this.loaded = false;
    this.reset();
  }

  _findLandmarks(cfg = {}) {
    const head = this.meshes.find((m) => m.userData.role === 'head');
    const body = this.meshes.find((m) => m.userData.role === 'body');
    const eye = this.b.LEye.getWorldPosition(new THREE.Vector3());
    const pos = head.geometry.attributes.position, v = new THREE.Vector3();
    let nose = null, mouth = null, chin = null;
    for (let i = 0; i < pos.count; i++) {
      head.getVertexPosition(i, v).applyMatrix4(head.matrixWorld);
      if (Math.abs(v.x) > 0.02) continue;
      if (v.y < eye.y - 0.01 && v.y > eye.y - 0.07 && (!nose || v.z > nose.z)) nose = v.clone();
    }
    for (let i = 0; i < pos.count; i++) {
      head.getVertexPosition(i, v).applyMatrix4(head.matrixWorld);
      if (Math.abs(v.x) > 0.015) continue;
      if (v.y < nose.y - 0.02 && v.y > nose.y - 0.06 && (!mouth || v.z > mouth.z)) mouth = v.clone();
      if (v.y < nose.y - 0.06 && v.y > nose.y - 0.12 && (!chin || v.z > chin.z)) chin = v.clone();
    }
    // shirt neckline: frontmost body vertex a few cm below the neck bone
    const neck = this.b.Neck.getWorldPosition(new THREE.Vector3());
    const bp = body.geometry.attributes.position; let collar = null;
    for (let i = 0; i < bp.count; i++) {
      body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld);
      if (Math.abs(v.x) < 0.05 && Math.abs(v.y - (neck.y - 0.09)) < 0.02 && (!collar || v.z > collar.z)) collar = v.clone();
    }
    const headCentre = new THREE.Vector3(0, eye.y + 0.01, eye.z - 0.085);
    // per-vertex skin region (face, front of neck, ears) so hair and scalp never take on skin signs
    const ss = THREE.MathUtils.smoothstep;
    const ch = chin || nose.clone().add(new THREE.Vector3(0, -0.09, -0.02));
    const reg = new Float32Array(pos.count), sweat = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      head.getVertexPosition(i, v).applyMatrix4(head.matrixWorld);
      const face = ss(v.z, headCentre.z - 0.005, headCentre.z + 0.03) * (cfg.scalp ? 1 : 1 - ss(v.y, eye.y + 0.032, eye.y + 0.058));
      // balding men: the whole crown is skin (the colour classifier still leaves grey or dark hair alone)
      const crown = cfg.scalp ? ss(v.y, eye.y + 0.02, eye.y + 0.05) : 0;
      const neckR = (1 - ss(v.y, ch.y - 0.012, ch.y + 0.01)) * ss(v.z, headCentre.z - 0.07, headCentre.z - 0.02);
      const ear = ss(Math.abs(v.x), 0.058, 0.066) * (1 - ss(Math.abs(v.y - (eye.y - 0.02)), 0.025, 0.035)) * ss(v.z, headCentre.z - 0.04, headCentre.z - 0.02);
      reg[i] = Math.min(1, Math.max(face, neckR, ear, crown));
      // where sweat shows first: forehead, temples, upper lip and nose
      const ax = Math.abs(v.x), front = ss(v.z, headCentre.z + 0.035, headCentre.z + 0.065);
      const forehead = ss(v.y, eye.y + 0.012, eye.y + 0.026) * (1 - ss(v.y, eye.y + 0.06, eye.y + 0.08)) * (1 - ss(ax, 0.045, 0.062)) * front;
      const temple = ss(v.y, eye.y - 0.004, eye.y + 0.01) * (1 - ss(v.y, eye.y + 0.045, eye.y + 0.06)) * ss(ax, 0.04, 0.05) * (1 - ss(ax, 0.066, 0.074));
      const lip = ss(v.y, nose.y - 0.032, nose.y - 0.024) * (1 - ss(v.y, nose.y - 0.012, nose.y - 0.005)) * (1 - ss(ax, 0.02, 0.03)) * front;
      const noseR = (1 - ss(ax, 0.01, 0.02)) * ss(v.y, nose.y - 0.012, nose.y) * (1 - ss(v.y, eye.y - 0.006, eye.y + 0.004)) * front;
      sweat[i] = reg[i] * Math.min(1, Math.max(forehead, temple * 0.75, lip * 0.55, noseR * 0.4, 0.15));
    }
    setSkinAttributes(head, reg, sweat);
    for (const m of this.meshes) if (m !== head) setSkinAttributes(m, m.userData.role === 'body' ? 1 : 0, m.userData.role === 'body' ? 0.1 : 0);
    this.lm = { nose, mouth: mouth || nose.clone().add(new THREE.Vector3(0, -0.035, -0.005)), chin: chin || nose.clone().add(new THREE.Vector3(0, -0.09, -0.02)), collar: collar || neck.clone().add(new THREE.Vector3(0, -0.09, 0.12)), headCentre, eye };
  }

  // Build every device at bind pose in world space, then parent to the bone it rides on.
  _buildDevices() {
    const M = materials();
    const dev = this.dev = {};
    const { nose, mouth, chin, collar, headCentre } = this.lm;
    const headBone = this.b.Head;
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = true; return m; };

    // --- oxygen mask (non-rebreather) / nebuliser mask shell
    const shell = (scaleY = 1.2) => {
      const g = new THREE.Group();
      const s = mk(new THREE.SphereGeometry(0.06, 28, 18, Math.PI / 2 - 1.35, 2.7, 0.35, Math.PI - 0.62), M.maskClear);
      s.scale.set(0.95, scaleY, 0.78); g.add(s);
      const rim = mk(new THREE.TorusGeometry(0.056, 0.003, 6, 40), new THREE.MeshStandardMaterial({ color: '#cfe8dc', transparent: true, opacity: 0.6, roughness: 0.3 }));
      rim.scale.set(0.95, scaleY * 1.02, 1); rim.position.z = -0.004; g.add(rim);
      const strap = mk(new THREE.TorusGeometry(0.098, 0.0025, 6, 48, Math.PI * 1.25), new THREE.MeshStandardMaterial({ color: '#2d9a52', roughness: 0.6 }));
      strap.rotation.set(Math.PI / 2, 0, Math.PI * 0.875); strap.position.set(0, 0.03, -(nose.z - headCentre.z) + 0.03); g.add(strap);
      return g;
    };
    const centre = new THREE.Vector3(0, (nose.y + chin.y) / 2 + 0.014, (nose.z + mouth.z) / 2 - 0.03);
    const nrb = shell(1.25); nrb.position.copy(centre);
    const bag = mk(new THREE.SphereGeometry(0.06, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#cfeedd', roughness: 0.25, transparent: true, opacity: 0.55, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
    bag.scale.set(0.9, 1.15, 0.6); bag.position.set(0, -0.13, 0.045); nrb.add(bag);
    const port = mk(new THREE.CylinderGeometry(0.011, 0.011, 0.04, 14), M.maskClear); port.position.set(0, -0.07, 0.035); nrb.add(port);
    dev.nrb = nrb; dev.nrbOut = new THREE.Object3D(); dev.nrbOut.position.set(0, -0.2, 0.05); nrb.add(dev.nrbOut);

    const neb = shell(1.15); neb.position.copy(centre);
    const pot = mk(new THREE.CylinderGeometry(0.022, 0.018, 0.06, 18), new THREE.MeshPhysicalMaterial({ color: '#e8f2f8', roughness: 0.15, transparent: true, opacity: 0.65, clearcoat: 1, depthWrite: false }));
    pot.position.set(0, -0.095, 0.05); neb.add(pot);
    const potFluid = mk(new THREE.CylinderGeometry(0.019, 0.016, 0.018, 16), new THREE.MeshStandardMaterial({ color: '#f5fbff', transparent: true, opacity: 0.6 }));
    potFluid.position.set(0, -0.112, 0.05); neb.add(potFluid);
    dev.neb = neb; dev.nebOut = new THREE.Object3D(); dev.nebOut.position.set(0, -0.13, 0.05); neb.add(dev.nebOut);
    dev.nebVents = [new THREE.Object3D(), new THREE.Object3D()];
    dev.nebVents[0].position.set(0.045, 0.0, 0.015); dev.nebVents[1].position.set(-0.045, 0.0, 0.015);
    dev.nebVents.forEach((o) => neb.add(o));

    // --- nasal cannula
    const nc = new THREE.Group();
    const side = (s) => [
      [s * 0.006, nose.y - 0.017, nose.z - 0.016], [s * 0.022, nose.y - 0.022, nose.z - 0.022], [s * 0.05, nose.y - 0.03, nose.z - 0.05],
      [s * 0.072, nose.y - 0.005, headCentre.z + 0.03], [s * 0.078, nose.y + 0.015, headCentre.z - 0.005], [s * 0.07, nose.y - 0.05, headCentre.z - 0.02],
      [s * 0.03, chin.y - 0.06, chin.z - 0.06], [0, chin.y - 0.085, chin.z - 0.055],
    ].map((p) => new THREE.Vector3(...p));
    for (const s of [-1, 1]) nc.add(mk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(side(s)), 40, 0.0022, 6), M.tubeGreen));
    nc.add(mk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.007, nose.y - 0.018, nose.z - 0.015), new THREE.Vector3(0.007, nose.y - 0.018, nose.z - 0.015)]), 4, 0.0028, 6), M.tubeGreen));
    dev.nc = nc; dev.ncOut = new THREE.Object3D(); dev.ncOut.position.set(0, chin.y - 0.09, chin.z - 0.055); nc.add(dev.ncOut);

    for (const k of ['nrb', 'neb', 'nc']) { dev[k].visible = false; this.frame.add(dev[k]); this.avatar.updateMatrixWorld(true); headBone.attach(dev[k]); }

    // --- SpO2 finger probe (left index finger)
    const f1 = this.b.L_Finger11.getWorldPosition(new THREE.Vector3()), f2 = this.b.L_Finger12.getWorldPosition(new THREE.Vector3());
    const fdir = f2.clone().sub(f1).normalize();
    const probe = new THREE.Group();
    const pbody = mk(new THREE.BoxGeometry(0.026, 0.024, 0.042), new THREE.MeshStandardMaterial({ color: '#3b4b5c', roughness: 0.45 }));
    probe.add(pbody);
    const pled = mk(new THREE.BoxGeometry(0.008, 0.004, 0.012), new THREE.MeshBasicMaterial({ color: '#ff2a2a' })); pled.position.set(0, 0.013, 0); probe.add(pled);
    probe.position.copy(f2).addScaledVector(fdir, 0.008);
    probe.quaternion.setFromUnitVectors(Z, fdir);
    dev.probe = probe; dev.probeOut = new THREE.Object3D(); dev.probeOut.position.set(0, 0, -0.026); probe.add(dev.probeOut);
    probe.visible = false; this.frame.add(probe); this.b.L_Finger12.attach(probe);

    // --- NIBP cuff (right upper arm)
    const ua = this.b.R_UpperArm.getWorldPosition(new THREE.Vector3()), fa = this.b.R_Forearm.getWorldPosition(new THREE.Vector3());
    const adir = fa.clone().sub(ua);
    const cuff = new THREE.Group();
    const cuffMat = new THREE.MeshStandardMaterial({ color: '#1f3556', roughness: 0.85, side: THREE.DoubleSide });
    const cuffMesh = mk(new THREE.CylinderGeometry(0.056, 0.05, 0.13, 28, 1, true), cuffMat); cuff.add(cuffMesh);
    const velcro = mk(new THREE.CylinderGeometry(0.057, 0.051, 0.13, 8, 1, true, 0, 0.8), new THREE.MeshStandardMaterial({ color: '#7d8da3', roughness: 0.95, side: THREE.DoubleSide })); cuff.add(velcro);
    cuff.position.copy(ua).addScaledVector(adir, 0.48);
    cuff.quaternion.setFromUnitVectors(Y, adir.clone().normalize());
    dev.cuff = cuff; dev.cuffOut = new THREE.Object3D(); dev.cuffOut.position.set(0, 0.06, 0.05); cuff.add(dev.cuffOut);
    cuff.visible = false; this.frame.add(cuff); this.b.R_UpperArm.attach(cuff);

    // --- ECG leads emerge from the neckline
    const ecg = new THREE.Object3D(); ecg.position.copy(collar).add(new THREE.Vector3(0.02, -0.01, 0.004));
    this.frame.add(ecg); this.b.Spine2.attach(ecg); dev.ecgOut = ecg;

    // --- IV cannula on the dorsum of the left hand
    const hand = this.b.L_Hand.getWorldPosition(new THREE.Vector3()), mid = this.b.L_Finger2.getWorldPosition(new THREE.Vector3());
    const hdir = mid.clone().sub(hand).normalize();
    const cann = new THREE.Group();
    cann.add(mk(new THREE.BoxGeometry(0.04, 0.003, 0.05), new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.7, transparent: true, opacity: 0.92 })));
    const hub = mk(new THREE.CylinderGeometry(0.0045, 0.006, 0.028, 12), new THREE.MeshStandardMaterial({ color: '#e5649b', roughness: 0.4 })); hub.rotation.x = Math.PI / 2; hub.position.set(0, 0.005, -0.012); cann.add(hub);
    const bung = mk(new THREE.CylinderGeometry(0.004, 0.004, 0.012, 10), M.plasticWhite); bung.rotation.x = Math.PI / 2; bung.position.set(0, 0.005, -0.03); cann.add(bung);
    const handUp = this.b.L_Hand.localToWorld(this.upLocal.L_Hand.clone().multiplyScalar(100)).sub(hand).normalize();
    cann.position.copy(hand).addScaledVector(hdir, -0.01).addScaledVector(handUp, 0.022);
    cann.quaternion.setFromUnitVectors(Z, hdir.clone().negate());
    dev.cannula = cann; dev.ivOut = new THREE.Object3D(); dev.ivOut.position.set(0, 0.005, -0.04); cann.add(dev.ivOut);
    cann.visible = false; this.frame.add(cann); this.b.L_Hand.attach(cann);

    this._buildTools();

    // nebuliser mist particles
    const N = 70, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const sprite = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.035, map: sprite, transparent: true, opacity: 0.22, depthWrite: false, color: '#ffffff' }));
    pts.frustumCulled = false; pts.visible = false; this.scene.add(pts);
    this.mist = { points: pts, life: new Float32Array(N), vel: new Float32Array(N * 3), N };
  }

  // Wet corneas: a thin glossy shell over each eyeball that only adds reflections
  // (additive, black diffuse), so the eyes catch the ceiling panels and the examination
  // light like real eyes do. Built at bind pose and parented to the eye bones.
  _buildEyes() {
    const head = this.meshes.find((m) => m.userData.role === 'head');
    if (!head || !head.skeleton) return;
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.035, metalness: 0, specularIntensity: 1, specularColor: 0xffffff, ior: 1.6,
      envMapIntensity: 2.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const si = head.geometry.attributes.skinIndex, sw = head.geometry.attributes.skinWeight, v = new THREE.Vector3();
    for (const e of ['LEye', 'REye']) {
      const bone = this.b[e]; if (!bone) continue;
      const bi = head.skeleton.bones.indexOf(bone);
      const bp = bone.getWorldPosition(new THREE.Vector3());
      const ds = [];
      for (let i = 0; i < si.count; i++) {
        let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bi) w += sw.getComponent(i, k);
        if (w > 0.9) ds.push(head.getVertexPosition(i, v).applyMatrix4(head.matrixWorld).distanceTo(bp));
      }
      ds.sort((a, b) => a - b);
      const r = ds.length > 8 ? ds[ds.length >> 1] : 0.012;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.012, 36, 14, 0, Math.PI * 2, 0, 1.15), mat);
      cap.name = 'cornea' + e; cap.renderOrder = 3; cap.castShadow = false; cap.receiveShadow = false; cap.userData.noBake = true;
      const fwd = this.fwdLocal[e].clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()));
      cap.position.copy(bp); cap.quaternion.setFromUnitVectors(Y, fwd);
      this.frame.add(cap); this.avatar.updateMatrixWorld(true); bone.attach(cap);
    }
  }

  // Hand-held / clinical tools shown while an action is being performed
  _buildTools() {
    const M = materials();
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; };
    const T = this.tools = {};
    // peak flow meter (held by the patient)
    const pef = new THREE.Group();
    const body = mk(new THREE.CylinderGeometry(0.021, 0.021, 0.15, 18), new THREE.MeshStandardMaterial({ color: '#f2f4f6', roughness: 0.35 })); body.rotation.x = Math.PI / 2; body.position.z = 0.075; pef.add(body);
    const scale = mk(new THREE.BoxGeometry(0.008, 0.012, 0.11), new THREE.MeshStandardMaterial({ color: '#d93a3a', roughness: 0.4 })); scale.position.set(0, 0.021, 0.08); pef.add(scale);
    const mouthpiece = mk(new THREE.CylinderGeometry(0.014, 0.016, 0.03, 16), new THREE.MeshStandardMaterial({ color: '#cfe3f2', roughness: 0.2, transparent: true, opacity: 0.8 })); mouthpiece.rotation.x = Math.PI / 2; mouthpiece.position.z = -0.008; pef.add(mouthpiece);
    T.pef = pef;
    // medicine pot (oral tablets)
    const cup = new THREE.Group();
    cup.add(mk(new THREE.CylinderGeometry(0.02, 0.016, 0.035, 18, 1, true), new THREE.MeshStandardMaterial({ color: '#f7f7f2', roughness: 0.4, side: THREE.DoubleSide })));
    T.cup = cup;
    // GTN spray
    const spray = new THREE.Group();
    spray.add(mk(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 14), new THREE.MeshStandardMaterial({ color: '#b3202a', roughness: 0.35 })));
    const cap = mk(new THREE.CylinderGeometry(0.008, 0.01, 0.018, 12), M.plasticWhite); cap.position.y = 0.044; spray.add(cap);
    T.spray = spray;
    // stethoscope chest piece (tubing runs to the learner's ears)
    const steth = new THREE.Group();
    const disc = mk(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 24), M.chrome); disc.rotation.x = Math.PI / 2; steth.add(disc);
    const stem = mk(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), M.chrome); stem.position.set(0, 0.02, 0.006); steth.add(stem);
    T.steth = steth;
    // tympanic thermometer
    const thermo = new THREE.Group();
    const tb = mk(new THREE.BoxGeometry(0.028, 0.11, 0.03), new THREE.MeshStandardMaterial({ color: '#eef1f4', roughness: 0.35 })); tb.position.y = -0.05; thermo.add(tb);
    const probe = mk(new THREE.ConeGeometry(0.008, 0.03, 12), M.plasticWhite); probe.rotation.x = Math.PI / 2; probe.position.set(0, 0.008, -0.02); thermo.add(probe);
    T.thermo = thermo;
    // glucometer
    const glu = new THREE.Group();
    glu.add(mk(new THREE.BoxGeometry(0.05, 0.08, 0.018), new THREE.MeshStandardMaterial({ color: '#2a3138', roughness: 0.4 })));
    const gs = mk(new THREE.PlaneGeometry(0.036, 0.028), new THREE.MeshBasicMaterial({ color: '#9fd8a8' })); gs.position.set(0, 0.016, 0.0095); glu.add(gs);
    const strip = mk(new THREE.BoxGeometry(0.006, 0.03, 0.001), M.plasticWhite); strip.position.set(0, 0.052, 0); glu.add(strip);
    T.gluco = glu;
    for (const m of Object.values(T)) { m.visible = false; this.scene.add(m); }
    this.stethTube = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#30353b', roughness: 0.5 }));
    this.stethTube.visible = false; this.stethTube.frustumCulled = false; this.scene.add(this.stethTube);
  }

  // ------------------------------------------------------------------ undressed body, sheet, electrodes, pads
  async _loadBare(dir) {
    const body = this.meshes.find((m) => m.userData.role === 'body');
    const [meta, bin, map, nrm, rough] = await Promise.all([
      fetch(dir + 'bare.json').then((r) => r.json()), fetch(dir + 'bare.bin').then((r) => r.arrayBuffer()),
      this.texLoader.loadAsync(dir + 'bare_color.jpg'), this.texLoader.loadAsync(dir + 'bare_normal.jpg'), this.texLoader.loadAsync(dir + 'bare_rough.jpg'),
    ]);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; nrm.colorSpace = THREE.NoColorSpace; rough.colorSpace = THREE.NoColorSpace;
    const TYPES = { float32: Float32Array, uint16: Uint16Array, uint32: Uint32Array };
    const arr = (k) => { const a = meta.attributes[k]; return new TYPES[a.type](bin, a.offset, a.count); };
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4], ['skinRegion', 1], ['sweatRegion', 1]]) g.setAttribute(k, new THREE.BufferAttribute(arr(k), n));
    g.setIndex(new THREE.BufferAttribute(arr('index'), 1));
    const m = new THREE.SkinnedMesh(g, makeSkinMaterial({ map, normalMap: nrm, roughnessMap: rough, physical: false, uniforms: this.skinU }));
    m.name = 'bare'; m.userData.role = 'bare'; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    body.parent.add(m); m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale);
    m.updateMatrixWorld(true);
    m.bind(body.skeleton, body.bindMatrix);
    m.updateMatrixWorld(true);
    m.visible = false;
    this.bare = m;
    this.volBare = buildVolumes(this, m);
    this._buildChestKit(m);
    this._buildSheet();
    // sample points on the legs and feet (bone space), so the sheet drapes over the real knees and toes
    {
      const P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, sk = m.skeleton, v = new THREE.Vector3();
      this.footPts = [];
      for (let i = 0; i < P.count; i += 2) {
        let bi = SI.getComponent(i, 0), bw = SW.getComponent(i, 0);
        for (let k = 1; k < 4; k++) if (SW.getComponent(i, k) > bw) { bw = SW.getComponent(i, k); bi = SI.getComponent(i, k); }
        const bone = sk.bones[bi]; if (!/_(Thigh|Calf|Foot|Toe0)$/.test(bone.name)) continue;
        m.getVertexPosition(i, v); m.localToWorld(v);
        this.footPts.push({ bone, local: bone.worldToLocal(v.clone()) });
      }
      const step = Math.max(1, Math.ceil(this.footPts.length / 220));
      this.footPts = this.footPts.filter((_, i) => i % step === 0);
    }
  }

  // Dressed (his own clothes) or undressed to his underwear, with a sheet from the waist down.
  setUndressed(on) {
    if (!this.bare) { this.undressed = false; return; }
    this.undressed = !!on;
    const body = this.meshes.find((m) => m.userData.role === 'body');
    body.visible = !on; this.bare.visible = !!on; this.sheet.visible = !!on;
    this.vol = on ? this.volBare : this.volDressed;
    if (this.dev && this.dev.cuff) this.dev.cuff.scale.setScalar(on ? 0.86 : 1);
    if (on) this._sheetUpdate();
    this._chestKit();
  }

  // Electrodes (3-lead monitoring) and defibrillator pads, placed on the bare chest at bind pose.
  _buildChestKit(mesh) {
    const P = mesh.geometry.attributes.position, Nn = mesh.geometry.attributes.normal, n = P.count;
    const v = new THREE.Vector3(), nm = new THREE.Vector3();
    const nearest = (x, z) => {     // front-facing vertex closest to (x, z) in the avatar's mesh space (cm, Z up, -Y forward)
      let best = -1, bd = 1e9;
      for (let i = 0; i < n; i++) { if (Nn.getY(i) > -0.45) continue; const d = (P.getX(i) - x) ** 2 + (P.getZ(i) - z) ** 2; if (d < bd) { bd = d; best = i; } }
      return best;
    };
    const SI = mesh.geometry.attributes.skinIndex, SW = mesh.geometry.attributes.skinWeight, sk = mesh.skeleton;
    const skinNormal = (i) => {           // the vertex normal carried by its bones (the mesh itself is in bone space)
      const out = new THREE.Vector3(), m = new THREE.Matrix4(), n3 = new THREE.Vector3();
      for (let k = 0; k < 4; k++) {
        const w = SW.getComponent(i, k); if (w <= 0) continue;
        const bi = SI.getComponent(i, k);
        m.multiplyMatrices(sk.bones[bi].matrixWorld, sk.boneInverses[bi]);
        n3.set(Nn.getX(i), Nn.getY(i), Nn.getZ(i)).transformDirection(m); out.addScaledVector(n3, w);
      }
      return out.normalize();
    };
    const place = (i, obj, bone, lift = 0.002) => {
      mesh.getVertexPosition(i, v); mesh.localToWorld(v);
      nm.copy(skinNormal(i));
      obj.position.copy(v).addScaledVector(nm, lift); obj.quaternion.setFromUnitVectors(Y, nm);
      this.frame.add(obj); this.avatar.updateMatrixWorld(true); this.b[bone].attach(obj); obj.visible = false;
      return obj;
    };
    const foam = new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.85 }), stud = new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.3, metalness: 0.8 });
    const electrode = (col) => {
      const e = new THREE.Group();
      e.add(new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.0015, 20), foam));
      const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.005, 10), stud); s2.position.y = 0.002; e.add(s2);
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.018), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })); clip.position.set(0, 0.006, 0.004); e.add(clip);
      e.userData.out = new THREE.Object3D(); e.userData.out.position.set(0, 0.006, 0.014); e.add(e.userData.out);
      return e;
    };
    // IEC colours: RA red, LA yellow, LL green, RL black, V white
    this.electrodes = [
      place(nearest(-13, 141), electrode('#d0312d'), 'Spine2'), place(nearest(13, 141), electrode('#e8c21a'), 'Spine2'),
      place(nearest(13, 106), electrode('#2f9e44'), 'Spine1'), place(nearest(-13, 106), electrode('#222222'), 'Spine1'),
      place(nearest(5, 124), electrode('#f5f5f5'), 'Spine2'),
    ];
    this.ecgJunction = place(nearest(11, 112), new THREE.Object3D(), 'Spine1', 0.01);
    const padGeo = new THREE.BoxGeometry(0.1, 0.002, 0.13), padMat = new THREE.MeshStandardMaterial({ color: '#f7f7f4', roughness: 0.8 }), edge = new THREE.MeshStandardMaterial({ color: '#9aa3ad', roughness: 0.7 });
    const pad = () => { const g2 = new THREE.Group(); const back = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.0015, 0.138), edge); g2.add(back); const top = new THREE.Mesh(padGeo, padMat); top.position.y = 0.001; g2.add(top); g2.userData.out = new THREE.Object3D(); g2.userData.out.position.set(0, 0.004, 0.06); g2.add(g2.userData.out); return g2; };
    this.pads = [place(nearest(-8, 133), pad(), 'Spine2', 0.003), place(nearest(13, 119), pad(), 'Spine1', 0.002)];
    this.pads[1].rotateY(0.5); this.pads[1].scale.set(0.85, 1, 0.85);
  }
  _chestKit() {
    const on = this.undressed;
    (this.electrodes || []).forEach((e) => { e.visible = on && !!this.devices.monitor; });
    (this.pads || []).forEach((p) => { p.visible = on && !!this.devices.pads; });
  }

  // A hospital sheet over him from the waist down, draped over his legs (follows a raised knee).
  _buildSheet() {
    const NX = 30, NZ = 38, g = new THREE.BufferGeometry();
    const pos = new Float32Array(NX * NZ * 3), uv = new Float32Array(NX * NZ * 2), idx = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i; uv[k * 2] = i / (NX - 1) * 2; uv[k * 2 + 1] = j / (NZ - 1) * 3;
      if (i < NX - 1 && j < NZ - 1) idx.push(k, k + NX, k + 1, k + 1, k + NX, k + NX + 1);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    x.fillStyle = '#eef2f5'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${150 + Math.random() * 60},${165 + Math.random() * 50},${180 + Math.random() * 40},${0.05 + Math.random() * 0.06})`; x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1); }
    x.fillStyle = 'rgba(70,120,170,0.35)'; x.fillRect(0, 6, 256, 3);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
    this.sheet = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide }));
    this.sheet.castShadow = true; this.sheet.receiveShadow = true; this.sheet.frustumCulled = false; this.sheet.visible = false;
    this.sheet.userData.grid = [NX, NZ];
    this.scene.add(this.sheet);
  }
  _sheetUpdate() {
    const S = this.sheet, [NX, NZ] = S.userData.grid, pos = S.geometry.attributes.position, b = this.b;
    const W = (n) => b[n].getWorldPosition(new THREE.Vector3());
    const pel = W('Pelvis');
    const segs = [[pel.clone().add(_a.set(-0.12, 0, 0)), pel.clone().add(_b.set(0.12, 0, 0)), 0.125, 0.125]];
    for (const sd of ['L', 'R']) {
      const foot = W(`${sd}_Foot`), toe = W(`${sd}_Toe0`), tip = toe.clone().addScaledVector(toe.clone().sub(foot).normalize(), 0.07);
      segs.push([W(`${sd}_Thigh`), W(`${sd}_Calf`), 0.092, 0.07], [W(`${sd}_Calf`), foot, 0.068, 0.056], [foot, tip, 0.062, 0.045]);
    }
    const feet = (this.footPts || []).map((f) => f.bone.localToWorld(f.local.clone()));
    const MAT = TROLLEY.seatTop + 0.06, half = TROLLEY.width / 2;
    const z0 = pel.z + 0.06, z1 = TROLLEY.footZ + 0.1;
    const q = new THREE.Vector3(), ab = new THREE.Vector3(), ap = new THREE.Vector3();
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = -0.44 + 0.88 * i / (NX - 1), z = z0 + (z1 - z0) * j / (NZ - 1);
      let h = MAT + 0.006;
      for (const [A, B2, r0, r1] of segs) {
        ab.set(B2.x - A.x, 0, B2.z - A.z); ap.set(x - A.x, 0, z - A.z);
        const L2 = ab.lengthSq(), t = L2 > 1e-8 ? THREE.MathUtils.clamp(ap.dot(ab) / L2, 0, 1) : 0;
        q.copy(A).lerp(B2, t); const r = r0 + (r1 - r0) * t;
        const dd = Math.hypot(x - q.x, z - q.z);
        const top = dd < r ? q.y + Math.sqrt(r * r - dd * dd) : q.y + r - (dd - r) * 1.15;   // cloth slopes off a leg
        h = Math.max(h, top + 0.012);
      }
      for (const f of feet) {            // toes and heels push the sheet up like small domes
        const dd = Math.hypot(x - f.x, z - f.z);
        if (dd < 0.09) h = Math.max(h, f.y + 0.03 - dd * dd * 4);
      }
      const ax = Math.abs(x);
      if (ax > half) h = Math.max(MAT - 0.3, Math.min(h, MAT + 0.02) - (ax - half) * 2.6);   // hangs over the trolley edges
      if (j === 0) h += 0.008;                                                               // turned-down hem
      pos.setXYZ(j * NX + i, x, h, z);
    }
    pos.needsUpdate = true; S.geometry.computeVertexNormals();
  }

  // ------------------------------------------------------------------ reactions to care
  react(id, dur = 4) {
    const now = this.t, O = this.over;
    const expr = (k, w, d) => O.expr.push({ k, w, until: now + d, from: now });
    const hand = (side, mode, d) => { O.hand[side] = { mode, until: now + d, from: now }; };
    const tool = (name, d) => { O.tools[name] = now + d; };
    switch (id) {
      case 'iv': case 'cultures': case 'tryptase': case 'vbg':
        expr('AU_07_LidTightener', 0.7, 1.2); expr('AU_04_BrowLowerer', 0.6, 1.2); expr('AK_47_MouthStretchRight', 0.4, 0.8); hand('L', 'flinch', 0.5); O.look = { what: 'handL', until: now + 2.5 }; break;
      case 'bm': hand('R', 'forward', Math.max(4, dur)); tool('gluco', Math.max(4, dur)); O.look = { what: 'handR', until: now + 3 }; expr('AU_07_LidTightener', 0.5, 1); break;
      case 'adrenaline': expr('AU_07_LidTightener', 0.8, 1.3); expr('AU_04_BrowLowerer', 0.7, 1.3); expr('AK_46_MouthStretchLeft', 0.5, 0.9); this.idle.lean -= 2; break;
      case 'o2_nrb': case 'o2_nc': case 'salbutamol': case 'ipratropium': hand('R', 'face', 2.2); break;
      case 'pef': hand('R', 'mouth', Math.max(6, dur)); tool('pef', Math.max(6, dur)); this.blowUntil = now + Math.max(6, dur); O.look = { what: 'ahead', until: now + Math.max(6, dur) }; break;
      case 'aspirin': case 'prednisolone': case 'cetirizine': case 'paracetamol': hand('R', 'mouth', 3.5); tool('cup', 3.5); O.look = { what: 'ahead', until: now + 3.5 }; break;
      case 'gtn': tool('spray', 2.5); expr('AK_25_JawOpen', 0.5, 2); O.look = { what: 'up', until: now + 2 }; break;
      case 'breathing': tool('steth', Math.max(8, dur)); O.deep = now + Math.max(8, dur); break;
      case 'exposure': case 'obs_set': tool('thermo', 3.5); O.look = { what: 'ahead', until: now + 3.5 }; break;
      case 'nibp': O.look = { what: 'cuff', until: now + 3 }; break;
      case 'introduce': case 'q_reassure': O.nod = now + 1.6; expr('AK_44_MouthSmileLeft', 0.25, 2); expr('AK_45_MouthSmileRight', 0.25, 2); break;
      case 'position': this.idle.lean = -3; break;
      case 'undress': hand('R', 'unbutton', dur); hand('L', 'unbutton', dur); O.look = { what: 'ahead', until: now + Math.min(dur, 6) }; break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ devices / cables
  setDevices(d, env) {
    Object.assign(this.devices, d);
    const dev = this.dev; if (!dev) return;
    dev.probe.visible = dev.cuff.visible = this.devices.monitor;
    dev.nrb.visible = this.devices.o2 === 'nrb';
    dev.nc.visible = this.devices.o2 === 'nc';
    dev.neb.visible = this.devices.o2 === 'neb';
    dev.cannula.visible = this.devices.iv;
    this.mist.points.visible = this.devices.o2 === 'neb';
    this.cables.forEach((c) => c.dispose()); this.cables = [];
    const M = materials();
    const mon = env.monitor.cableAnchor, o2 = env.flowmeter.outletWorld;
    const bareChest = this.undressed && this.ecgJunction;
    if (this.devices.monitor) {
      this.cables.push(new Cable(this.scene, dev.probeOut, mon, { radius: 0.0025, mat: M.cableGrey, sag: 0.35, via: [[0.42, 0.78, -0.1]] }));
      this.cables.push(new Cable(this.scene, dev.cuffOut, mon, { radius: 0.004, mat: M.cableGrey, sag: 0.2, via: [[-0.2, 1.2, -0.75], [0.3, 1.25, -1.1]] }));
      this.cables.push(new Cable(this.scene, bareChest ? this.ecgJunction : dev.ecgOut, mon, { radius: 0.003, mat: M.cable, sag: 0.25, via: [[0.25, 1.05, -0.45]] }));
      // bare chest: each electrode's lead runs to the junction on his left side
      if (bareChest) for (const e of this.electrodes) this.cables.push(new Cable(this.scene, e.userData.out, this.ecgJunction, { radius: 0.0012, mat: M.cable, sag: 0.03 }));
    }
    if (bareChest && this.devices.pads && env.kit && env.kit.ecg) {
      const defib = env.kit.ecg.defib.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0));
      for (const p of this.pads) this.cables.push(new Cable(this.scene, p.userData.out, defib, { radius: 0.0028, mat: M.cableGrey, sag: 0.3 }));
    }
    this._chestKit();
    const o2src = { nrb: dev.nrbOut, nc: dev.ncOut, neb: dev.nebOut }[this.devices.o2];
    if (o2src) this.cables.push(new Cable(this.scene, o2src, o2, { radius: 0.0035, mat: M.tubeGreen, sag: 0.3, via: [[-0.32, 0.92, -0.35], [-0.5, 0.95, -1.1]] }));
    if (this.devices.iv && this.devices.fluids) {
      const drip = env.iv.bagGroup; drip.updateMatrixWorld(true);
      const end = drip.localToWorld(new THREE.Vector3(0, -0.19, 0));
      this.cables.push(new Cable(this.scene, dev.ivOut, end, { radius: 0.0022, mat: M.tubeClear, sag: 0.25, via: [[0.42, 0.95, -0.5]] }));
    }
  }

  // ------------------------------------------------------------------ behaviour API
  setSigns(s) { Object.assign(this.signs, s); }
  setBed(angleDeg) { this.bedAngle = angleDeg; }
  // Jump the skin straight to the current signs (a patient who arrives grey and sweaty
  // should not fade in over the first seconds).
  snapSkin() {
    const U = this.skinU, s = this.signs;
    U.uPallor.value = s.pallor || 0; U.uCyan.value = s.cyanosis || 0; U.uFlush.value = s.flush || 0;
    U.uHives.value = s.hives || 0; U.uSweat.value = s.sweat || 0; U.uMottle.value = s.mottle || 0;
  }
  speak(text, duration) { this.speech = { text: text.toLowerCase(), dur: Math.max(0.6, duration), t: 0 }; this.analyser = null; }
  speakAudio(analyser, duration) { this.analyser = analyser; this.speech = null; this.audioUntil = this.t + duration; }
  // live voice (AI patient): lip-sync follows the stream until endStream()
  speakStream(analyser) { this.analyser = analyser; this.speech = null; this.audioUntil = Infinity; }
  endStream() { this.audioUntil = 0; }
  // look at a point in the room for a while (e.g. the nurse's hand on the wrist)
  lookAt(point, seconds = 2) { this.over.look = { what: 'point', p: point.clone(), until: this.t + seconds }; }
  // skin blanching for capillary refill (amount 0..1)
  blanch(point, amount, radius = 0.018) { const U = this.skinU; if (!U) return; if (point) U.uBlanchPos.value.copy(point); U.uBlanchAmt.value = amount; U.uBlanchR.value = radius; }

  // World positions of the places a nurse examines by touch.
  palpationPoints() {
    if (!this.b || !this.palpLocal) return [];
    const b = this.b, L = this.palpLocal, out = [];
    const v = (bone, local) => bone.localToWorld(local.clone());
    for (const side of ['L', 'R']) {
      const hand = b[`${side}_Hand`].getWorldPosition(new THREE.Vector3()), fore = b[`${side}_Forearm`].getWorldPosition(new THREE.Vector3());
      out.push({ id: 'radial' + side, kind: 'radial', side, pos: hand.clone().addScaledVector(fore.sub(hand).normalize(), 0.035) });
      const f1 = b[`${side}_Finger11`], f2 = b[`${side}_Finger12`];
      if (f1 && f2) { const a = f1.getWorldPosition(new THREE.Vector3()), c = f2.getWorldPosition(new THREE.Vector3()); out.push({ id: 'crt' + side, kind: 'crt', side, pos: c.clone().addScaledVector(c.clone().sub(a).normalize(), 0.012) }); }
    }
    out.push({ id: 'carotidL', kind: 'carotid', side: 'L', pos: v(b.Neck, L.carotidL) });
    out.push({ id: 'carotidR', kind: 'carotid', side: 'R', pos: v(b.Neck, L.carotidR) });
    out.push({ id: 'forehead', kind: 'skin', pos: v(b.Head, L.forehead) });
    out.push({ id: 'chest', kind: 'chest', pos: v(b.Spine2, L.chest) });
    return out;
  }
  stopSpeaking() { this.speech = null; }
  doCough(n = 2) { this.coughQueue = n; }
  // ---- controls used by the behaviour AI (mind.js)
  gesture(side, mode, seconds, src = 'proc') { this.over.hand[side] = { mode, until: this.t + seconds, from: this.t, src }; }
  // busy = held by a procedure (cannula, glucose...); the behaviour AI may replace its own gestures
  handBusy(side) { const o = this.over.hand[side]; return !!(o && o.until > this.t && o.src !== 'mind'); }
  setRest(side, mode) { this.restMode[side] = mode; }
  setKnee(side, k) { this.kneeUpT[side] = k; }
  setGaze(spec, seconds = 0.5) { this.mindLook = spec ? { ...spec, until: this.t + seconds } : null; }
  get lookBusy() { return !!(this.over.look && this.over.look.until > this.t); }
  setLids(k) { this.lidsT = k; }
  setMood(m) { Object.assign(this.mood, m); }
  nod(seconds = 1.4) { this.over.nod = this.t + seconds; }
  shake(seconds = 1.2) { this.over.shake = this.t + seconds; }
  expression(key, weight, seconds) { this.over.expr.push({ k: key, w: weight, until: this.t + seconds, from: this.t }); }
  shift() { const I = this.idle; I.fast = 1.4; I.leanT = (Math.random() - 0.5) * 9; I.rollT = (Math.random() - 0.5) * 8; I.shiftT = 8 + Math.random() * 10; }
  get speakingNow() { return !!this.speech || this.audioUntil > this.t; }
  get isSpeaking() { return !!this.speech; }
  headWorldPosition(v = new THREE.Vector3()) { return this.b ? this.b.Head.getWorldPosition(v).add(_a.set(0, 0.12, 0)) : v.set(0, 1.5, -0.4); }

  // ------------------------------------------------------------------ bone helpers
  _rotWorld(bone, qWorld) {
    const pw = bone.parent.getWorldQuaternion(_q3);
    const bw = bone.getWorldQuaternion(_q4);
    bone.quaternion.copy(pw.invert().multiply(_q2.copy(qWorld).multiply(bw)));
    bone.updateMatrixWorld(true);
  }
  _rotAxis(bone, axisWorld, angle) { this._rotWorld(bone, _q1.setFromAxisAngle(axisWorld, angle)); }
  _aim(bone, child, dir) {
    const bp = bone.getWorldPosition(_a), cp = child.getWorldPosition(_b);
    _c.subVectors(cp, bp).normalize();
    this._rotWorld(bone, _q1.setFromUnitVectors(_c, _d.copy(dir).normalize()));
  }
  // Analytic two-bone IK (shoulder-elbow-wrist) with a pole hint for the elbow.
  _ik(upper, lower, end, target, pole) {
    const a = upper.getWorldPosition(new THREE.Vector3());
    const b = lower.getWorldPosition(new THREE.Vector3());
    const c = end.getWorldPosition(new THREE.Vector3());
    const la = a.distanceTo(b), lb = b.distanceTo(c);
    const toT = target.clone().sub(a); const d = THREE.MathUtils.clamp(toT.length(), Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
    const dir = toT.normalize();
    const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
    const pv = pole.clone().sub(a); pv.addScaledVector(dir, -pv.dot(dir)).normalize();
    const elbow = a.clone().addScaledVector(dir, x).addScaledVector(pv, h);
    this._aim(upper, lower, elbow.clone().sub(a));
    const e2 = lower.getWorldPosition(new THREE.Vector3());
    this._aim(lower, end, a.copy(dir).multiplyScalar(d).add(upper.getWorldPosition(new THREE.Vector3())).sub(e2));
  }
  _palmNormal(side) {
    const b = this.b;
    const h = b[`${side}_Hand`].getWorldPosition(new THREE.Vector3());
    const a = b[`${side}_Finger1`].getWorldPosition(new THREE.Vector3()).sub(b[`${side}_Finger4`].getWorldPosition(new THREE.Vector3()));
    const f = b[`${side}_Finger2`].getWorldPosition(new THREE.Vector3()).sub(h);
    return { n: a.cross(f).normalize().multiplyScalar(side === 'L' ? -this.palmSign : this.palmSign), f: f.normalize() };
  }
  // Pronate/supinate (forearm roll + wrist) so the palm faces the wanted direction.
  _palm(side, want) {
    const b = this.b, fore = b[`${side}_Forearm`], hand = b[`${side}_Hand`];
    const axis = hand.getWorldPosition(new THREE.Vector3()).sub(fore.getWorldPosition(new THREE.Vector3())).normalize();
    const signed = (cur) => {
      const c = cur.clone().addScaledVector(axis, -cur.dot(axis)).normalize();
      const w = want.clone().addScaledVector(axis, -want.dot(axis)).normalize();
      return Math.atan2(c.clone().cross(w).dot(axis), c.dot(w));
    };
    const ang = THREE.MathUtils.clamp(signed(this._palmNormal(side).n), -2.2, 2.2);
    this._rotAxis(fore, axis, ang * 0.75);
    const { n, f } = this._palmNormal(side);
    const c = n.clone().addScaledVector(f, -n.dot(f)).normalize(), w = want.clone().addScaledVector(f, -want.dot(f)).normalize();
    this._rotAxis(hand, f, THREE.MathUtils.clamp(Math.atan2(c.clone().cross(w).dot(f), c.dot(w)), -0.8, 0.8));
  }
  _curlFingers(side, amount) {
    const b = this.b, hand = b[`${side}_Hand`];
    const idx = b[`${side}_Finger1`].getWorldPosition(new THREE.Vector3()), pinky = b[`${side}_Finger4`].getWorldPosition(new THREE.Vector3());
    const axis = idx.sub(pinky).normalize();
    if (side === 'R') axis.negate();
    for (const f of [1, 2, 3, 4]) {
      const k = 1 + (f - 1) * 0.12;
      for (const [j, base] of [['', 0.35], ['1', 0.55], ['2', 0.35]]) this._rotAxis(b[`${side}_Finger${f}${j}`], axis, -amount * base * k);
    }
    this._rotAxis(b[`${side}_Finger0`], axis, -amount * 0.15);
    void hand;
  }

  // ------------------------------------------------------------------ per-frame
  update(dt, camera) {
    if (!this.loaded) return;
    this.t += dt;
    const s = this.signs, b = this.b, P = this.pose, target = POSTURES[s.posture] || POSTURES.upright;
    for (const k of ['recline', 'slump', 'shoulderUp']) P[k] = smooth(P[k], target[k], 1.5, dt);
    P.handL = target.handL; P.handR = target.handR;

    // reset to bind pose
    for (const [bone, q] of this.rest) bone.quaternion.copy(q);
    this.avatar.updateMatrixWorld(true);

    // "alive" layer: waves of pain, sighs, swallows (see _life)
    const lf = this.lf = this._life(dt);

    // breathing cycle (obstructive disease: shorter inspiration, prolonged expiration);
    // every breath is a little different, and breathing goes shallow and quick in a pain wave
    const deep = this.over.deep > this.t;
    const rr = (deep ? Math.min(12, Math.max(4, s.rr || 14)) : Math.max(4, s.rr || 14)) * (1 + 0.35 * lf.wave);
    this.breathPhase += dt * rr / 60;
    const cyc = Math.floor(this.breathPhase);
    if (cyc !== this.life.cycle) { this.life.cycle = cyc; this.life.breathAmpT = 0.82 + Math.random() * 0.36; }
    this.life.breathAmp = smooth(this.life.breathAmp, this.life.breathAmpT, 2, dt);
    const ph = this.breathPhase % 1, fi = 0.42 - 0.14 * s.obstructive;
    const breath = ph < fi ? ease(ph / fi) : 1 - ease((ph - fi) / (1 - fi));
    const depth = (0.45 + s.distress * 0.9) * (deep ? 1.6 : 1) * this.life.breathAmp * (1 - 0.45 * lf.wave) * (1 + 1.3 * lf.sigh);
    this.breath = breath;

    // cough impulse
    if (this.coughQueue > 0 && this.cough <= 0) { this.cough = 0.55; this.coughQueue--; this.onCough && this.onCough(); }
    const coughV = this.cough > 0 ? Math.sin((1 - this.cough / 0.55) * Math.PI) : 0;
    this.cough -= dt;

    // ---- torso: pelvis tilt + spine curve
    // the torso rests on the backrest; leaning forward off it (pain, nausea) is only possible when sitting up
    // (lying flat, the head and shoulders are propped on the pillow, so the torso stays a little raised)
    const sitK = THREE.MathUtils.clamp((this.bedAngle - 12) / 52, 0, 1);
    const onBack = 90 - this.bedAngle - 2 - (1 - sitK) * 9;   // torso angle when resting on the backrest
    const lean = Math.min(1, (P.recline - 24)) * (0.3 + 0.7 * sitK);
    const recl = THREE.MathUtils.clamp(onBack + lean - (coughV * 14 + lf.wave * 8) * (0.35 + 0.65 * sitK), -12, onBack + 1) * D2R;
    const torsoDir = _e.set(0, Math.cos(recl), -Math.sin(recl));
    this._aim(b.Pelvis, b.Spine, torsoDir);
    const sl = P.slump * D2R;
    this._aim(b.Spine1, b.Spine2, _e.set(0, Math.cos(recl - sl * 0.6), -Math.sin(recl - sl * 0.6)));
    this._aim(b.Spine2, b.Neck, _e.set(0, Math.cos(recl - sl - 0.08), -Math.sin(recl - sl - 0.08)));
    // inhalation: thoracic extension, shoulder elevation (accessory muscles)
    this._rotAxis(b.Spine2, X, -breath * depth * 2.2 * D2R);
    const shrug = (P.shoulderUp * 7 + breath * depth * (1.5 + 5 * s.distress)) * D2R;
    this._rotAxis(b.L_Clavicle, Z, shrug); this._rotAxis(b.R_Clavicle, Z, -shrug);
    this._aim(b.Neck, b.Head, _e.set(0, Math.cos(recl - 0.35), -Math.sin(recl - 0.35)));

    // rigors / tremor
    if (s.rigor > 0.01) {
      const n = (f, o) => Math.sin(this.t * f + o) * 0.6 + Math.sin(this.t * f * 1.7 + o * 2.1) * 0.4;
      this._rotAxis(b.Spine2, X, n(41, 0) * s.rigor * 0.9 * D2R);
      this._rotAxis(b.Spine1, Z, n(37, 1) * s.rigor * 0.7 * D2R);
      this._rotAxis(b.L_Clavicle, Z, n(47, 2) * s.rigor * 1.2 * D2R); this._rotAxis(b.R_Clavicle, Z, n(43, 3) * s.rigor * 1.2 * D2R);
    }

    // ---- legs: extended on the trolley, knees softly flexed, feet relaxed
    // (the behaviour AI can draw one knee up, foot flat on the mattress, when lying back)
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const k = this.knee[side] = smooth(this.knee[side], this.bedAngle < 52 ? this.kneeUpT[side] : 0, 1.1, dt);
      const L3 = (x0, y0, z0, x1, y1, z1) => _e.set(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, z0 + (z1 - z0) * k);
      this._aim(b[`${side}_Thigh`], b[`${side}_Calf`], L3(sx * 0.07, -0.02, 1, sx * 0.07, 0.64, 0.77));
      this._aim(b[`${side}_Calf`], b[`${side}_Foot`], L3(sx * 0.03, -0.1, 1, sx * 0.02, -0.55, 0.83));
      this._aim(b[`${side}_Foot`], b[`${side}_Toe0`], L3(sx * 0.25, 0.85, 0.45, sx * 0.12, 0.05, 1));
    }

    // ---- head and eyes follow the nurse (before the arms, so hand-to-mouth targets use the final head pose)
    if (camera) this._look(dt, camera);

    // ---- idle weight shifts (small torso lean/roll changes every few seconds)
    const I = this.idle; I.shiftT -= dt;
    if (I.shiftT <= 0) { I.shiftT = 6 + Math.random() * 12; I.leanT = (Math.random() - 0.5) * 5; I.rollT = (Math.random() - 0.5) * 4; }
    I.fast = Math.max(0, I.fast - dt);
    I.lean = smooth(I.lean, I.leanT, I.fast > 0 ? 2.5 : 0.8, dt); I.roll = smooth(I.roll, I.rollT, I.fast > 0 ? 2.5 : 0.8, dt);
    this._rotAxis(b.Spine1, X, I.lean * 0.5 * D2R); this._rotAxis(b.Spine1, Z, I.roll * 0.5 * D2R);
    // nod (acknowledging the nurse) and deep breaths for auscultation
    if (this.over.nod > this.t) this._rotAxis(b.Neck, X, Math.sin((this.over.nod - this.t) * 7) * 5 * D2R);
    if (this.over.shake > this.t) { const nq = b.Neck.getWorldQuaternion(_q1.clone()); this._rotAxis(b.Neck, this.upLocal.Neck.clone().applyQuaternion(nq), Math.sin((this.over.shake - this.t) * 10) * 7 * D2R); }

    // ---- arms: hand placements come from the posture, the bed, procedures and the behaviour AI.
    //      The elbow and forearm are kept outside the torso, thighs and mattress (body.js).
    prepareVolumes(this.vol);
    this._frame = this._bases();
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const ov = this.over.hand[side];
      if (ov && ov.until < this.t) this.over.hand[side] = null;
      const mode = this._handMode(side, side === 'L' ? P.handL : P.handR);
      const H = this._handSpec(side, sx, mode);
      const tgt = H.target;
      if (this.over.hand[side] && this.over.hand[side].mode === 'flinch') tgt.y += Math.sin(Math.min(1, (this.t - this.over.hand[side].from) / 0.5) * Math.PI) * 0.06;
      if (H.rest) { const fid = this.t * 0.35 + (side === 'L' ? 0 : 7); tgt.x += Math.sin(fid) * 0.006; tgt.z += Math.sin(fid * 1.3 + 1) * 0.008; }
      // if the arm still cannot clear the body (nearly straight, hanging against the side),
      // the resting hand drifts a little outwards until it can
      const ao = this.armOut || (this.armOut = { L: 0, R: 0 });
      const lastCost = this.ikCost ? this.ikCost[side] || 0 : 0;
      ao[side] = THREE.MathUtils.clamp(ao[side] + (H.rest && lastCost > 0.25 ? 0.12 : -0.04) * dt, 0, 0.09);
      if (H.rest && ao[side] > 0) tgt.addScaledVector(this._frame.latC, sx * ao[side]);
      const tremor = this.signs.tremor || 0;
      if (tremor > 0) { tgt.x += Math.sin(this.t * 53 + sx) * 0.002 * tremor; tgt.y += Math.sin(this.t * 61) * 0.002 * tremor; }
      const prev = this.handTargets[side];
      this.handTargets[side] = prev ? prev.lerp(tgt, 1 - Math.exp(-(H.rest ? 3 : 4.5) * dt)) : tgt.clone();
      this._armIK(side, sx, this.handTargets[side], H.pole);
      this._aim(b[`${side}_Hand`], b[`${side}_Finger2`], H.fingers);
      this._palm(side, H.palm);
      this._curlFingers(side, H.curl);
    }


    // ---- face
    this._face(dt, breath, coughV);
    this._updateTools(camera);

    // ---- skin signs
    const U = this.skinU;
    U.uPallor.value = smooth(U.uPallor.value, s.pallor, 0.5, dt);
    U.uCyan.value = smooth(U.uCyan.value, s.cyanosis, 0.5, dt);
    U.uFlush.value = smooth(U.uFlush.value, s.flush, 0.5, dt);
    U.uHives.value = smooth(U.uHives.value, s.hives, 0.4, dt);
    U.uSweat.value = smooth(U.uSweat.value, s.sweat, 0.4, dt);
    U.uMottle.value = smooth(U.uMottle.value, s.mottle, 0.4, dt);

    // ---- devices
    if (this.sheet && this.sheet.visible) { this._sheetT = (this._sheetT || 0) - dt; if (this._sheetT <= 0) { this._sheetT = this.low ? 0.25 : 0.12; this._sheetUpdate(); } }
    this._updateMist(dt);
    this._cableTimer = (this._cableTimer || 0) - dt;
    if (this._cableTimer <= 0) { this.cables.forEach((c) => c.update()); this._cableTimer = this.low ? 0.5 : 0.2; }
  }

  // Body and head axes for this frame (chest: forward, up, towards the patient's left; head likewise).
  _bases() {
    const b = this.b;
    const cq = b.Spine2.getWorldQuaternion(new THREE.Quaternion()), hq = b.Head.getWorldQuaternion(new THREE.Quaternion());
    const fwdC = this.fwdLocal.Spine2.clone().applyQuaternion(cq), upC = this.upLocal.Spine2.clone().applyQuaternion(cq);
    const latC = new THREE.Vector3().crossVectors(upC, fwdC).normalize();
    const headFwd = this.fwdLocal.Head.clone().applyQuaternion(hq), headUp = this.upLocal.Head.clone().applyQuaternion(hq);
    const headRight = new THREE.Vector3().crossVectors(headUp, headFwd).normalize();
    return { fwdC, upC, latC, headFwd, headUp, headRight };
  }

  // Which placement a hand uses now: a procedure or gesture first, then the posture's choice,
  // with "lap" turned into the resting place that suits the bed (lap, belly, beside the hip).
  _handMode(side, mode0) {
    const ov = this.over.hand[side];
    if (ov && ov.mode !== 'flinch') return ov.mode;
    if (mode0 === 'chest') return (this.lf && this.lf.wave > 0.12) || this.signs.pain > 0.8 ? 'chest' : 'chestPalm';
    if (mode0 === 'lap' || mode0 === 'thigh') return this._restFor(side);
    return mode0;
  }

  // Where the wrist goes, where the fingers point, which way the palm faces, finger curl and
  // an elbow hint, for each hand placement.
  _handSpec(side, sx, mode) {
    const b = this.b, F = this._frame, { fwdC, upC, latC, headFwd, headUp, headRight } = F;
    const V = () => new THREE.Vector3();
    const thigh = b[`${side}_Thigh`].getWorldPosition(V()), knee = b[`${side}_Calf`].getWorldPosition(V());
    const pelvis = b.Pelvis.getWorldPosition(V()), chest = b.Spine2.getWorldPosition(V()), spine = b.Spine.getWorldPosition(V());
    const MAT = TROLLEY.seatTop + 0.055, w = this.lf ? this.lf.wave : 0, t = this.t;
    const thighSeg = side === 'L' ? 'thighL' : 'thighR';
    const torso = (lat, up, fwd) => V().addScaledVector(latC, lat).addScaledVector(upC, up).addScaledVector(fwdC, fwd);
    const head = (right, up, fwd) => V().addScaledVector(headRight, right).addScaledVector(headUp, up).addScaledVector(headFwd, fwd);
    // elbow hint: out to the side and down towards the mattress / the feet
    const pole = b[`${side}_UpperArm`].getWorldPosition(V()).add(torso(sx * 0.5, -0.25, -0.15)).add(V().set(0, -0.3, 0));
    const poleFace = b[`${side}_UpperArm`].getWorldPosition(V()).add(torso(sx * 0.35, -0.55, 0.15));
    const R = (target, fingers, palm, curl, extra = {}) => ({ target, fingers, palm, curl, pole, rest: false, ...extra });
    switch (mode) {
      case 'lap': {
        // the reclined torso is long: the hand reaches the top of the thigh, a little to the outside
        const p = pushOut(this.vol, thigh.clone().lerp(knee, 0.16).addScaledVector(latC, sx * 0.09).add(V().set(0, 0.05, 0)), 0.045, [thighSeg, 'pelvis']);
        return R(p, knee.clone().sub(thigh).normalize().add(V().set(-sx * 0.15, -0.32, 0)), V().set(sx * 0.2, -1, 0), 0.45, { rest: true });
      }
      case 'belly': {
        const navel = b.Spine1.getWorldPosition(V()).lerp(spine, 0.35);
        const p = pushOut(this.vol, navel.addScaledVector(fwdC, 0.05).addScaledVector(latC, sx * 0.07), 0.035, ['abdomen', 'pelvis', 'chest']);
        return R(p, torso(-sx * 0.85, -0.3, -0.1), fwdC.clone().negate(), 0.3, { rest: true });
      }
      case 'side': {
        const p = pushOut(this.vol, V().set(pelvis.x + sx * 0.25, MAT + 0.035, pelvis.z + 0.03), 0.04, [thighSeg, 'pelvis']);
        return R(p, V().set(sx * 0.08, -0.3, 1), V().set(sx * 0.15, -1, 0), 0.4, { rest: true });
      }
      case 'sheet': {
        const p = pushOut(this.vol, V().set(pelvis.x + sx * 0.23, MAT + 0.045, pelvis.z + 0.2), 0.04, [thighSeg, 'pelvis']);
        return R(p, V().set(sx * 0.1, -0.55, 1), V().set(0, -1, 0), 1.2, { rest: true });
      }
      case 'rail': {
        if (sx < 0) return this._handSpec(side, sx, 'sheet');
        const p = V().set(TROLLEY.width / 2 + 0.035 - 0.03, TROLLEY.seatTop + 0.18 + 0.04, THREE.MathUtils.clamp(pelvis.z + 0.22, -0.5, 0.3));
        return R(p, V().set(0.55, -0.7, 0.2), V().set(0.4, -1, 0), 1.15);
      }
      case 'chest': {
        const p = pushOut(this.vol, chest.clone().addScaledVector(fwdC, 0.1 - 0.012 * w).addScaledVector(upC, this.bedAngle > 40 ? 0.05 : -0.02).add(V().set(sx * 0.02 + Math.sin(t * 31) * 0.002 * w, 0, 0)), 0.05, ['chest', 'abdomen']);
        return R(p, torso(-sx * 0.9, 0.3, -0.1), fwdC.clone().negate(), 1.25 + 0.2 * w);
      }
      case 'chestPalm': case 'rubChest': {
        const rub = mode === 'rubChest' ? 0.018 : 0.003;
        const base = chest.clone().addScaledVector(fwdC, 0.06).addScaledVector(upC, 0.03).addScaledVector(latC, -sx * 0.01);
        base.addScaledVector(latC, Math.sin(t * 2.4) * rub).addScaledVector(upC, Math.cos(t * 2.4) * rub);
        return R(pushOut(this.vol, base, 0.034, ['chest', 'abdomen']), torso(-sx * 0.75, 0.55, 0), fwdC.clone().negate(), 0.25);
      }
      case 'neck': {
        const n = b.Neck.getWorldPosition(V());
        return R(n.addScaledVector(fwdC, 0.09).addScaledVector(upC, -0.06 + Math.sin(t * 2.2) * 0.012).add(V().set(sx * 0.02, 0, 0)), torso(-sx * 0.75, 0.55, -0.1), fwdC.clone().negate(), 0.6);
      }
      case 'collar': {
        const c = b.Spine2.localToWorld(this.collarLocal.clone()).addScaledVector(fwdC, 0.06).addScaledVector(latC, sx * 0.05).addScaledVector(fwdC, Math.max(0, Math.sin(t * 3)) * 0.015);
        return R(c, torso(-sx * 0.3, 0.8, 0), fwdC.clone().negate(), 0.95, { pole: poleFace });
      }
      case 'mouth': {
        const mouth = b.Head.localToWorld(this.headLocal.mouth.clone());
        const m = mouth.clone().addScaledVector(fwdC, 0.08).addScaledVector(upC, -0.09).add(V().set(sx * 0.025, 0, 0));
        const to = mouth.sub(m).normalize().add(V().set(0, 0.6, 0)).normalize();
        return R(m, to, V().set(-sx, 0.1, 0.2).normalize(), 1.15, { pole: poleFace });
      }
      case 'face': {
        const mouth = b.Head.localToWorld(this.headLocal.mouth.clone());
        return R(mouth.addScaledVector(fwdC, 0.08).add(V().set(sx * 0.04, 0, 0)), torso(-sx * 0.6, 0.6, 0.45), fwdC.clone().negate(), 0.55, { pole: poleFace });
      }
      case 'forehead': {
        const f = b.Head.localToWorld(this.palpLocal.forehead.clone()).addScaledVector(headFwd, 0.07).addScaledVector(headRight, sx * 0.02 + Math.sin(t * 4.5) * 0.035);
        return R(f, head(-sx, 0.15, 0), headFwd.clone().negate(), 0.2, { pole: b[`${side}_UpperArm`].getWorldPosition(V()).add(torso(sx * 0.6, -0.25, 0.55)) });
      }
      case 'eyes': {
        const e = b.Head.localToWorld(this.headLocal.nose.clone()).addScaledVector(headUp, 0.035).addScaledVector(headFwd, 0.06).addScaledVector(headRight, Math.sin(t * 5) * 0.008);
        return R(e, head(0, 1, 0), headFwd.clone().negate(), 0.5, { pole: poleFace });
      }
      case 'adjust': {
        const n = b.Head.localToWorld(this.headLocal.nose.clone()).addScaledVector(headFwd, 0.05).addScaledVector(headRight, sx * 0.035).addScaledVector(headUp, -0.01);
        return R(n, head(-sx * 0.5, 0.6, 0), head(-sx * 0.4, 0, -0.6), 0.7, { pole: poleFace });
      }
      case 'reach': {
        const sh = b[`${side}_UpperArm`].getWorldPosition(V());
        const cam = this._camPos ? this._camPos.clone() : sh.clone().add(V().set(0, 0, 1));
        const dir = cam.sub(sh).normalize();
        return R(sh.clone().addScaledVector(dir, 0.46).add(V().set(0, -0.1, 0)), dir, V().set(0, 0.7, 0).addScaledVector(latC, -sx * 0.3), 0.2);
      }
      case 'scratch': {
        const o = side === 'L' ? 'R' : 'L';
        const p = b[`${o}_Forearm`].getWorldPosition(V()).lerp(b[`${o}_Hand`].getWorldPosition(V()), 0.45).add(V().set(0, 0.035, 0));
        p.addScaledVector(b[`${o}_Hand`].getWorldPosition(V()).sub(b[`${o}_Forearm`].getWorldPosition(V())).normalize(), Math.sin(t * 13) * 0.012);
        return R(p, V().set(-sx, -0.3, 0.2), V().set(0, -1, 0), 0.85);
      }
      case 'beat': {
        const r = this._handSpec(side, sx, this._restFor(side));
        r.target.addScaledVector(fwdC, 0.07).addScaledVector(upC, 0.05).add(V().set(0, 0.03, 0));
        r.palm = V().set(0, 0.5, 0).addScaledVector(latC, -sx * 0.5).addScaledVector(fwdC, -0.3); r.curl = 0.3; r.rest = false;
        return r;
      }
      case 'unbutton': {
        // working down the shirt buttons, both hands at the placket, the left a little lower
        const prog = this.over.hand[side] ? THREE.MathUtils.clamp((t - this.over.hand[side].from) / Math.max(1, this.over.hand[side].until - this.over.hand[side].from), 0, 1) : 0.5;
        const c = chest.clone().addScaledVector(fwdC, 0.13).addScaledVector(upC, 0.1 - prog * 0.24 + (side === 'L' ? -0.03 : 0)).addScaledVector(latC, sx * 0.025 + Math.sin(t * 7 + sx) * 0.006);
        return R(pushOut(this.vol, c, 0.04, ['chest', 'abdomen']), torso(-sx * 0.6, 0.5, 0.2), fwdC.clone().negate(), 0.85 + 0.15 * Math.sin(t * 9 + sx), { pole: b[`${side}_UpperArm`].getWorldPosition(V()).add(torso(sx * 0.5, -0.4, 0.2)) });
      }
      case 'forward': return R(chest.clone().addScaledVector(fwdC, 0.38).addScaledVector(upC, -0.18).add(V().set(sx * 0.12, 0, 0)), V().set(-sx * 0.1, -0.15, 1), V().set(sx * 0.25, -1, 0).normalize(), 0.3);
      case 'knee': return R(knee.clone().add(V().set(-sx * 0.01, 0.085, -0.02)), V().set(-sx * 0.15, -0.85, 0.5), V().set(sx * 0.25, -1, 0).normalize(), 0.55);
      default: return this._handSpec(side, sx, this._restFor(side));
    }
  }
  _restFor(side) {
    const want = this.restMode[side] || 'lap';
    if (this.bedAngle < 35 && want === 'lap') return 'side';
    return want;
  }

  // Mattress (or raised backrest) height under a point; -Infinity off the trolley.
  _bedY(p) {
    const T = TROLLEY;
    if (Math.abs(p.x) > T.width / 2 + 0.02 || p.z > T.footZ || p.z < T.headZ) return -Infinity;
    if (p.z >= T.hingeZ) return T.seatTop + 0.055;
    const th = this.bedAngle * D2R, h = 0.06;
    const s = (h * Math.sin(th) - (p.z - T.hingeZ)) / Math.cos(th);
    return T.seatTop - 0.05 + h * Math.cos(th) + s * Math.sin(th);
  }

  // Two-bone arm IK that picks the elbow position (turning it round the shoulder-wrist line)
  // which keeps the upper arm and forearm out of the torso, thighs and mattress.
  _armIK(side, sx, target, pole) {
    const up = this.b[`${side}_UpperArm`], lo = this.b[`${side}_Forearm`], end = this.b[`${side}_Hand`];
    const a = up.getWorldPosition(new THREE.Vector3()), bb = lo.getWorldPosition(new THREE.Vector3()), c = end.getWorldPosition(new THREE.Vector3());
    const la = a.distanceTo(bb), lb = bb.distanceTo(c);
    const toT = target.clone().sub(a); const d = THREE.MathUtils.clamp(toT.length(), Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
    const dir = toT.normalize();
    const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
    const base = pole.clone().sub(a); base.addScaledVector(dir, -base.dot(dir)).normalize();
    const wrist = a.clone().addScaledVector(dir, d), sp = new THREE.Vector3();
    let best = null;
    for (const k of IK_TRIES) {
      const pv = k === 0 ? base : base.clone().applyAxisAngle(dir, k * 0.26);
      const elbow = a.clone().addScaledVector(dir, x).addScaledVector(pv, h);
      let cost = Math.abs(k) * 0.012;
      for (const [p0, p1, tt, rad] of IK_SAMPLES) {
        sp.lerpVectors(p0 === 0 ? a : elbow, p1 === 1 ? elbow : wrist, tt);
        const hit = bodyHit(this.vol, sp, rad);
        if (hit) cost += hit.depth * 40;
        const by = this._bedY(sp); if (sp.y < by + rad) cost += (by + rad - sp.y) * 40;
      }
      if (!best || cost < best.cost) best = { cost, elbow };
      if (k === 0 && cost < 0.004) break;
    }
    (this.ikCost || (this.ikCost = {}))[side] = best.cost;
    this._aim(up, lo, best.elbow.clone().sub(a));
    const e2 = lo.getWorldPosition(new THREE.Vector3());
    this._aim(lo, end, wrist.sub(e2));
  }

  // Waves of ischaemic pain (signs.painWaves), sighs (anxiety) and swallowing (nausea).
  // Returns smooth 0..1 envelopes used by the breathing, posture, head and face code.
  _life(dt) {
    const L = this.life, s = this.signs;
    const env = (t, dur) => (t < 0 ? 0 : Math.sin(Math.min(1, t / dur) * Math.PI));
    // pain wave: 4–7 s, every 12–35 s, more often when the pain is worse
    if (s.painWaves > 0.05 && !this.speech) {
      L.waveNext -= dt;
      if (L.waveNext <= 0 && L.waveT < 0) { L.waveT = 0; L.waveDur = 4 + Math.random() * 3; L.waveNext = 12 + Math.random() * 23 * (1.3 - s.painWaves); }
    }
    if (L.waveT >= 0) { L.waveT += dt; if (L.waveT > L.waveDur) L.waveT = -1; }
    const w = env(L.waveT, L.waveDur);
    L.wave = Math.pow(w, 0.7) * Math.min(1, s.painWaves);
    // sigh: one slow deep breath every 15–40 s when anxious
    if (s.anxiety > 0.25 && L.waveT < 0 && !this.speech) {
      L.sighNext -= dt;
      if (L.sighNext <= 0 && L.sighT < 0) { L.sighT = 0; L.sighNext = 15 + Math.random() * 25; }
    }
    if (L.sighT >= 0) { L.sighT += dt; if (L.sighT > 4.2) L.sighT = -1; }
    const sigh = env(L.sighT, 4.2);
    // swallow: every 8–20 s when nauseated
    if (s.nausea > 0.05 && L.waveT < 0 && !this.speech) {
      L.swallowNext -= dt;
      if (L.swallowNext <= 0 && L.swallowT < 0) { L.swallowT = 0; L.swallowNext = 8 + Math.random() * 12 * (1.4 - s.nausea); }
    }
    if (L.swallowT >= 0) { L.swallowT += dt; if (L.swallowT > 0.7) L.swallowT = -1; }
    const swallow = env(L.swallowT, 0.7) * Math.min(1, s.nausea + 0.3);
    return { wave: L.wave, sigh, swallow };
  }

  _look(dt, camera) {
    const b = this.b, s = this.signs;
    const camPos = camera.getWorldPosition(new THREE.Vector3());
    // saccades + occasional glance away
    this.saccadeTimer -= dt;
    if (this.saccadeTimer <= 0) {
      this.saccadeTimer = 0.6 + Math.random() * 2.2;
      this.saccade.set((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.05, 0);
      if (Math.random() < 0.12 + s.drowsy * 0.3 && !this.speech) this.glanceAway = 0.8 + Math.random() * 1.4;
    }
    this.glanceAway -= dt;
    this._camPos = camPos;
    const target = camPos.clone().add(this.saccade);
    // the behaviour AI chooses what he attends to (a speaker, the monitor, the door, his hands...)
    const ml = this.mindLook && this.mindLook.until > this.t ? this.mindLook : null;
    if (ml) {
      const hp0 = b.Head.getWorldPosition(_b);
      if (ml.what === 'point' && ml.p) target.copy(ml.p).add(this.saccade);
      else if (ml.what === 'down') target.copy(hp0).add(_a.set(0, -0.75, 0.75));
      else if (ml.what === 'up') target.copy(hp0).add(_a.set(0.1, 1.2, 0.5));
      else if (ml.what === 'away') target.copy(hp0).add(_a.set(ml.side || 0.7, -0.15, 0.9));
    } else if (this.glanceAway > 0) target.add(_a.set(0.6, -0.5, 0.8));
    const lfw = this.lf ? this.lf.wave : 0;
    if (lfw > 0.05) target.add(_a.set(0, -0.9 * lfw, 0));
    const lo = this.over.look;
    if (lo && lo.until > this.t) {
      if (lo.what === 'handL') b.L_Hand.getWorldPosition(target);
      else if (lo.what === 'handR') b.R_Hand.getWorldPosition(target);
      else if (lo.what === 'cuff') b.R_UpperArm.getWorldPosition(target).lerp(b.R_Forearm.getWorldPosition(_a), 0.5);
      else if (lo.what === 'point') target.copy(lo.p);
      else if (lo.what === 'up') target.copy(b.Head.getWorldPosition(_a)).add(_b.set(0, 1, 0.4));
      else if (lo.what === 'ahead') { const cq0 = b.Spine2.getWorldQuaternion(new THREE.Quaternion()); target.copy(b.Head.getWorldPosition(_a)).add(this.fwdLocal.Spine2.clone().applyQuaternion(cq0)).add(_b.set(0, -0.15, 0)); }
    }

    const gaze = target.clone();
    const head = b.Head, hp = head.getWorldPosition(new THREE.Vector3());
    const cq = b.Spine2.getWorldQuaternion(new THREE.Quaternion());
    const fwd = this.fwdLocal.Spine2.clone().applyQuaternion(cq), up = this.upLocal.Spine2.clone().applyQuaternion(cq);
    const right = fwd.clone().cross(up).normalize();
    const want = target.sub(hp).normalize();
    let yaw = Math.atan2(want.dot(right), want.dot(fwd)), pitch = Math.atan2(want.dot(up), Math.hypot(want.dot(right), want.dot(fwd)));
    const gain = 1 - s.drowsy * 0.55;
    yaw = THREE.MathUtils.clamp(yaw * gain, -1.15, 1.15);
    pitch = THREE.MathUtils.clamp(pitch * gain - s.drowsy * 0.35 - s.distress * 0.05, -0.65, 0.45);
    const desired = fwd.clone().multiplyScalar(Math.cos(pitch) * Math.cos(yaw)).addScaledVector(right, Math.cos(pitch) * Math.sin(yaw)).addScaledVector(up, Math.sin(pitch)).normalize();
    this.lookDir.lerp(desired, 1 - Math.exp(-dt * (3.2 - s.drowsy * 2))).normalize();

    const headFwd = () => this.fwdLocal.Head.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    const q = new THREE.Quaternion().setFromUnitVectors(headFwd(), this.lookDir);
    this._rotWorld(b.Neck, IDQ.clone().slerp(q, 0.45));
    this._rotWorld(head, new THREE.Quaternion().setFromUnitVectors(headFwd(), this.lookDir));
    // living head: small, slow, never-repeating movements; head drops in a pain wave; chin dips on a swallow
    {
      const lf = this.lf || { wave: 0, swallow: 0 }, t = this.t, n3 = (f, o) => Math.sin(t * f + o) * 0.5 + Math.sin(t * f * 2.31 + o * 1.7) * 0.3 + Math.sin(t * f * 5.13 + o * 0.3) * 0.2;
      const hq = b.Head.getWorldQuaternion(_q1.clone());
      const hf = this.fwdLocal.Head.clone().applyQuaternion(hq), hu = this.upLocal.Head.clone().applyQuaternion(hq);
      const pitchAxis = hu.clone().cross(hf).normalize();
      this._rotAxis(b.Head, pitchAxis, (n3(0.5, 1) * 0.9 + lf.wave * 9 + lf.swallow * 3) * D2R);
      this._rotAxis(b.Head, hu, n3(0.37, 2) * 1.2 * D2R);
      this._rotAxis(b.Head, hf, (n3(0.29, 3) * 0.8 + lf.wave * 3) * D2R);
    }
    // eyes: on whatever he is looking at, within ±25° of the head direction (they lead the head)
    const hf = headFwd();
    for (const e of ['LEye', 'REye']) {
      const eb = b[e]; if (!eb) continue;
      const ep = eb.getWorldPosition(new THREE.Vector3());
      const d = gaze.clone().add(_a.set(0, -0.2 * lfw, 0)).sub(ep).normalize();
      const ang = d.angleTo(hf);
      if (ang > 0.44) d.copy(hf).lerp(d, 0.44 / ang).normalize();
      const cur = this.fwdLocal[e].clone().applyQuaternion(eb.getWorldQuaternion(new THREE.Quaternion()));
      this._rotWorld(eb, new THREE.Quaternion().setFromUnitVectors(cur, d));
    }
  }

  _face(dt, breath, coughV) {
    const s = this.signs, t = this.t;
    const painPulse = 0.65 + 0.35 * Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1));
    const W = {
      AK_03_BrowInnerUp: 0.55 * s.anxiety + 0.4 * s.distress,
      AU_04_BrowLowerer: 0.7 * s.pain * painPulse + 0.15 * s.distress,
      AU_07_LidTightener: 0.55 * s.pain * painPulse,
      AU_09_NoseWrinkler: 0.35 * s.pain * Math.max(0, painPulse - 0.7) * 3,
      AU_10_UpperLipRaiser: 0.3 * s.pain * Math.max(0, painPulse - 0.6) * 2.5,
      AK_21_EyeWideLeft: 0.35 * s.anxiety * (1 - s.drowsy), AK_22_EyeWideRight: 0.35 * s.anxiety * (1 - s.drowsy),
      AU_41_LidDroop: 0.65 * s.drowsy,
      AK_30_MouthFrownLeft: 0.25 * Math.max(s.pain, s.anxiety) + 0.2 * s.drowsy, AK_31_MouthFrownRight: 0.25 * Math.max(s.pain, s.anxiety) + 0.2 * s.drowsy,
      AU_25_LipsPart: 0.2 * s.distress + breath * 0.45 * s.distress + coughV * 0.6,
      AK_25_JawOpen: breath * 0.28 * s.distress + 0.05 * s.distress + coughV * 0.45,
      HB_14_NosetrilInflated: breath * 0.9 * Math.min(1, s.distress * 1.3),
      AK_46_MouthStretchLeft: 0.25 * s.distress * breath, AK_47_MouthStretchRight: 0.25 * s.distress * breath,
      AK_19_EyeSquintLeft: coughV * 0.8, AK_20_EyeSquintRight: coughV * 0.8,
    };
    // pain wave: brows down, eyes screwed up, teeth clenched; sigh: lips part on the way out; swallow: lips press
    const lf = this.lf || { wave: 0, sigh: 0, swallow: 0 }, wv = lf.wave;
    if (wv > 0.001) {
      W.AU_04_BrowLowerer = Math.max(W.AU_04_BrowLowerer, 0.95 * wv); W.AU_07_LidTightener = Math.max(W.AU_07_LidTightener, 0.9 * wv);
      W.AU_09_NoseWrinkler = Math.max(W.AU_09_NoseWrinkler, 0.55 * wv); W.AU_10_UpperLipRaiser = Math.max(W.AU_10_UpperLipRaiser, 0.45 * wv);
      W.AK_46_MouthStretchLeft = Math.max(W.AK_46_MouthStretchLeft, 0.5 * wv); W.AK_47_MouthStretchRight = Math.max(W.AK_47_MouthStretchRight, 0.5 * wv);
      W.AK_19_EyeSquintLeft = Math.max(W.AK_19_EyeSquintLeft, 0.6 * wv); W.AK_20_EyeSquintRight = Math.max(W.AK_20_EyeSquintRight, 0.6 * wv);
      W.AK_03_BrowInnerUp = Math.max(W.AK_03_BrowInnerUp, 0.35 * wv);
    }
    if (lf.sigh > 0.001 && breath < 0.6) { W.AU_25_LipsPart = Math.max(W.AU_25_LipsPart, 0.35 * lf.sigh); W.AK_25_JawOpen = Math.max(W.AK_25_JawOpen, 0.08 * lf.sigh); }
    if (lf.swallow > 0.001) { W.AA_VI_01_PP = 0.6 * lf.swallow; W.AU_25_LipsPart = W.AU_25_LipsPart * (1 - lf.swallow); }
    // mood from the behaviour AI: fear lifts the inner brows and widens the eyes, worry pulls the
    // mouth down, relief softens the face into a faint smile
    const Md = this.mood;
    if (Md) {
      W.AK_03_BrowInnerUp = Math.min(1, W.AK_03_BrowInnerUp + 0.4 * Md.fear + 0.2 * Md.worry);
      W.AK_21_EyeWideLeft = Math.min(1, W.AK_21_EyeWideLeft + 0.25 * Md.fear * (1 - s.drowsy)); W.AK_22_EyeWideRight = Math.min(1, W.AK_22_EyeWideRight + 0.25 * Md.fear * (1 - s.drowsy));
      W.AK_30_MouthFrownLeft = Math.min(1, W.AK_30_MouthFrownLeft + 0.15 * Md.worry); W.AK_31_MouthFrownRight = Math.min(1, W.AK_31_MouthFrownRight + 0.15 * Md.worry);
      W.AK_44_MouthSmileLeft = Math.max(W.AK_44_MouthSmileLeft || 0, 0.22 * Md.relief); W.AK_45_MouthSmileRight = Math.max(W.AK_45_MouthSmileRight || 0, 0.22 * Md.relief);
    }
    // transient reaction expressions (wince, smile, open mouth)
    this.over.expr = this.over.expr.filter((e) => e.until > this.t);
    for (const e of this.over.expr) { const k = Math.sin(Math.min(1, (this.t - e.from) / (e.until - e.from)) * Math.PI); W[e.k] = Math.max(W[e.k] || 0, e.w * k); }
    if (this.blowUntil > this.t) { const ph = ((this.blowUntil - this.t) % 2) / 2; W.AA_VI_14_U = ph < 0.4 ? 0.8 : 0.3; W.AU_25_LipsPart = 0.3; }
    // smooth slow expression channels
    for (const [k, v] of Object.entries(W)) {
      const fast = /LipsPart|JawOpen|Nosetril|Stretch|Squint|AA_VI|LidTightener|BrowLowerer/.test(k);
      this.morph[k] = fast ? v : smooth(this.morph[k] || 0, v, 2, dt);
    }
    // blinks (more frequent when anxious, slow and heavy when drowsy)
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkT < 0) { this.blinkT = 0; this.blinkTimer = (2 + Math.random() * 4) * (1 - s.anxiety * 0.4) * (1 + s.drowsy); }
    let blink = 0;
    if (this.blinkT >= 0) { const dur = 0.16 + s.drowsy * 0.25; this.blinkT += dt; blink = Math.sin(Math.min(1, this.blinkT / dur) * Math.PI); if (this.blinkT > dur) this.blinkT = -1; }
    const lidDroop = this.morph.AU_41_LidDroop || 0;
    this.lids = smooth(this.lids, this.lidsT, 3, dt);
    this.morph.AK_09_EyeBlinkLeft = Math.min(1, blink + lidDroop * 0.25 + wv * 0.45 + this.lids);
    this.morph.AK_10_EyeBlinkRight = Math.min(1, blink + lidDroop * 0.25 + wv * 0.45 + this.lids);

    // visemes from the current utterance
    for (const v of VISEMES) this.vis[v] = smooth(this.vis[v] || 0, 0, 18, dt);
    if (this.speech) {
      const sp = this.speech; sp.t += dt;
      const i = Math.floor((sp.t / sp.dur) * sp.text.length);
      if (i >= sp.text.length) this.speech = null;
      else {
        const ch = sp.text[i], two = sp.text.substr(i, 2);
        const v = two === 'th' ? 'AA_VI_03_TH' : two === 'sh' || two === 'ch' ? 'AA_VI_06_CH' : VIS[ch] || 'AA_VI_00_Sil';
        const amp = /[.,!?…]/.test(ch) ? 0 : 0.8 + 0.2 * Math.sin(sp.t * 23);
        this.vis[v] = smooth(this.vis[v], amp, 30, dt);
      }
    }
    if (this.analyser && this.audioUntil > this.t) {
      const buf = this._abuf || (this._abuf = new Uint8Array(this.analyser.fftSize));
      this.analyser.getByteTimeDomainData(buf);
      let e = 0; for (let i = 0; i < buf.length; i++) { const d = (buf[i] - 128) / 128; e += d * d; }
      const amp = Math.min(1, Math.sqrt(e / buf.length) * 6);
      this.audioLevel = smooth(this.audioLevel, amp, 25, dt);
      const alt = Math.sin(this.t * 17) > 0;
      this.vis.AA_VI_10_aa = this.audioLevel * (alt ? 0.9 : 0.5); this.vis.AA_VI_13_O = this.audioLevel * (alt ? 0.2 : 0.5); this.vis.AA_VI_11_E = this.audioLevel * 0.25;
    }
    for (const m of this.morphMeshes) {
      const dict = m.morphTargetDictionary, inf = m.morphTargetInfluences;
      for (const name in dict) inf[dict[name]] = Math.min(1, (this.morph[name] || 0) + (this.vis[name] || 0) * (name === 'AA_VI_00_Sil' ? 0 : 0.9));
    }
  }

  _updateTools(camera) {
    const T = this.tools; if (!T) return;
    const b = this.b, now = this.t, on = (n) => (this.over.tools[n] || 0) > now;
    const hq = b.Head.getWorldQuaternion(new THREE.Quaternion());
    const headFwd = this.fwdLocal.Head.clone().applyQuaternion(hq), headUp = this.upLocal.Head.clone().applyQuaternion(hq);
    const mouth = b.Head.localToWorld(this.headLocal.mouth.clone());
    T.pef.visible = on('pef');
    if (T.pef.visible) { T.pef.position.copy(mouth).addScaledVector(headFwd, 0.012); T.pef.quaternion.setFromUnitVectors(Z, headFwd); }
    T.cup.visible = on('cup');
    if (T.cup.visible) { const w = b.R_Hand.getWorldPosition(new THREE.Vector3()); T.cup.position.copy(w).lerp(b.R_Finger2.getWorldPosition(_a), 0.55); T.cup.quaternion.identity(); }
    T.spray.visible = on('spray');
    if (T.spray.visible) { T.spray.position.copy(mouth).addScaledVector(headFwd, 0.06).addScaledVector(headUp, -0.01); T.spray.quaternion.setFromUnitVectors(Y, headFwd.clone().multiplyScalar(-1).add(headUp).normalize()); }
    T.thermo.visible = on('thermo');
    if (T.thermo.visible) { const ear = b.Head.localToWorld(this.headLocal.ear.clone()); const right = headFwd.clone().cross(headUp).normalize(); T.thermo.position.copy(ear).addScaledVector(right, 0.03); T.thermo.quaternion.setFromUnitVectors(Z, right.clone().negate()); }
    T.gluco.visible = on('gluco');
    if (T.gluco.visible) { const f1 = b.R_Finger31.getWorldPosition(new THREE.Vector3()), f2 = b.R_Finger32.getWorldPosition(new THREE.Vector3()); const tip = f2.clone().addScaledVector(f2.clone().sub(f1).normalize(), 0.02); T.gluco.position.copy(tip).add(_a.set(0, -0.055, 0.015)); T.gluco.quaternion.identity(); }
    T.steth.visible = this.stethTube.visible = on('steth');
    if (T.steth.visible && camera) {
      const cq = b.Spine2.getWorldQuaternion(new THREE.Quaternion());
      const cf = this.fwdLocal.Spine2.clone().applyQuaternion(cq), cu = this.upLocal.Spine2.clone().applyQuaternion(cq);
      const p = this.dev.ecgOut.getWorldPosition(new THREE.Vector3()).addScaledVector(cu, -0.08 + Math.sin(now * 0.4) * 0.02).addScaledVector(cf, 0.035).add(_a.set(-0.03 + Math.sin(now * 0.5) * 0.04, 0, 0));
      T.steth.position.copy(p); T.steth.quaternion.setFromUnitVectors(Z, cf);
      if (!this._stethT || now - this._stethT > 0.15) {
        this._stethT = now;
        const ear = camera.getWorldPosition(new THREE.Vector3()).add(_a.set(0, -0.12, 0));
        const mid = p.clone().lerp(ear, 0.5); mid.y = Math.min(p.y, ear.y) - 0.18;
        const old = this.stethTube.geometry;
        this.stethTube.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p.clone().addScaledVector(cf, 0.01), p.clone().addScaledVector(cf, 0.06), mid, ear]), 32, 0.004, 6, false);
        old.dispose();
      }
    }
  }

  _updateMist(dt) {
    const m = this.mist; if (!m || !m.points.visible) return;
    const pos = m.points.geometry.attributes.position;
    const vents = this.dev.nebVents.map((o) => o.getWorldPosition(new THREE.Vector3()));
    for (let i = 0; i < m.N; i++) {
      m.life[i] -= dt;
      if (m.life[i] <= 0) {
        const v = vents[i % 2];
        m.life[i] = 0.8 + Math.random() * 1.2;
        pos.setXYZ(i, v.x + (Math.random() - 0.5) * 0.01, v.y, v.z + (Math.random() - 0.5) * 0.01);
        const sx = i % 2 ? -1 : 1;
        m.vel[i * 3] = sx * (0.03 + Math.random() * 0.04); m.vel[i * 3 + 1] = 0.05 + Math.random() * 0.05; m.vel[i * 3 + 2] = (Math.random() - 0.2) * 0.04;
        // exhalation pushes more mist out
      }
      const push = 0.6 + (1 - this.breath) * 0.9;
      pos.setXYZ(i, pos.getX(i) + m.vel[i * 3] * dt * push, pos.getY(i) + m.vel[i * 3 + 1] * dt, pos.getZ(i) + m.vel[i * 3 + 2] * dt * push);
    }
    pos.needsUpdate = true;
  }
}
