// A member of staff at the bedside: the triage nurse who brings the patient in and
// hands him over face to face, or the receiving nurse who comes to take him (cath lab). Same Rocketbox avatars and clinical skin shader as the
// patient (her clothes re-dyed as scrubs), posed procedurally every frame:
//   - standing with slow weight shifts and breathing,
//   - holding the triage sheet on a clipboard, with the right hand gesturing as she talks,
//   - looking at the learner, glancing at the patient or at her notes while she speaks,
//     blinking, small saccades, lip-sync to her speech and a smile when greeting,
//   - walking into the bay (arrive) or turning and walking out of it (leave).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSkinUniforms, makeSkinMaterial, setSkinAttributes } from './skin.js';
import { AVATARS, VIS, VISEMES, Patient } from './patient.js';

const D2R = Math.PI / 180;
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const smooth = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class Colleague {
  constructor(scene, opts = {}) {
    this.scene = scene; this.low = !!opts.low;
    this.root = new THREE.Group(); this.root.name = 'colleague'; this.root.visible = false;
    scene.add(this.root);
    this.skinU = createSkinUniforms(); this.skinU.uClothAmt.value = 1;
    this.loader = new GLTFLoader(); this.texLoader = new THREE.TextureLoader();
    this.palmSign = 1; this.loaded = false; this.id = null;
    this._reset();
  }

  _reset() {
    this.t = 0; this.state = 'hidden'; this.speech = null; this.morph = {}; this.vis = {};
    this.blinkTimer = 1.2; this.blinkT = -1; this.lookDir = null;
    this.saccade = new THREE.Vector3(); this.saccadeTimer = 0;
    this.focus = null; this.gesture = 0; this.gestureTarget = 0; this.gestureNext = 1.5;
    this.walk = null; this.handT = { L: null, R: null };
    this.shift = { t: 2.5, w: 0, wt: 0 }; this.smileUntil = 0; this.browUntil = 0;
  }

  // ------------------------------------------------------------------ loading
  async load(id, base = 'assets/patients/', { scrubs = '#3f74ad', badge = null, sheet = null, board = true } = {}) {
    this.boardOn = board;
    if (this.loaded && this.id === id) { this.setBadge(badge); this.setSheet(sheet); this.skinU.uCloth.value.set(scrubs); this.board.visible = board; return this; }
    this.unload();
    const cfg = AVATARS[id];
    const url = (n) => `${base}${id}/${cfg.prefix}_${n}.jpg`;
    const tex = async (n, srgb = true) => { const t = await this.texLoader.loadAsync(url(n)); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
    const [gltf, bodyC, bodyN, bodyR, headC, headN, headR, opC, opA] = await Promise.all([
      this.loader.loadAsync(`${base}${id}/${id}.glb`),
      tex('body_color'), tex('body_normal', false), tex('body_rough', false),
      tex('head_color'), tex('head_normal', false), tex('head_rough', false),
      cfg.noOpacity ? null : tex('opacity_color'), cfg.noOpacity ? null : tex('opacity_alpha', false),
    ]);
    this.skinU.uCloth.value.set(scrubs);
    const avatar = this.avatar = gltf.scene; avatar.name = 'colleagueAvatar';
    avatar.scale.setScalar(0.01);
    this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.updateMatrixWorld(true);
    this.meshes = [];
    avatar.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const n = o.material.name || o.name;
      o.userData.role = /_head$/.test(n) ? 'head' : /_body$/.test(n) ? 'body' : 'opacity';
      if (o.userData.role === 'head') o.material = makeSkinMaterial({ map: headC, normalMap: headN, roughnessMap: headR, physical: true, uniforms: this.skinU });
      else if (o.userData.role === 'body') o.material = makeSkinMaterial({ map: bodyC, normalMap: bodyN, roughnessMap: bodyR, physical: false, uniforms: this.skinU, cloth: true });
      else { o.material = new THREE.MeshStandardMaterial({ map: opC, alphaMap: opA, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.55 }); o.castShadow = false; }
      this.meshes.push(o);
    });
    this.root.add(avatar); avatar.updateMatrixWorld(true);

    this.b = {};
    avatar.traverse((o) => { if (o.isBone) this.b[o.name.replace(/^Bip01_?/, '') || 'Root'] = o; });
    this.rest = new Map(); for (const bone of Object.values(this.b)) this.rest.set(bone, bone.quaternion.clone());
    // bind-pose basis (avatar faces +Z, up +Y; root is at identity here) in each bone's local space
    this.fwdLocal = {}; this.upLocal = {};
    for (const [k, bone] of Object.entries(this.b)) {
      const inv = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.fwdLocal[k] = Z.clone().applyQuaternion(inv); this.upLocal[k] = Y.clone().applyQuaternion(inv);
    }
    this._regions();
    this._buildProps();
    this.setBadge(badge); this.setSheet(sheet); this.board.visible = board;
    this.morphMeshes = this.meshes.filter((m) => m.morphTargetDictionary && m.morphTargetInfluences && m.morphTargetInfluences.length);
    this.baseY = avatar.position.y;
    this.loaded = true; this.id = id;
    return this;
  }

  unload() {
    if (!this.avatar) return;
    this.root.remove(this.avatar);
    this.avatar.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    if (this.board) { this.root.remove(this.board); this.board = null; }
    this.avatar = null; this.loaded = false; this.id = null;
    this._reset();
  }

  // Skin only on the face, neck and arms (not the painted scalp); nothing sweats.
  _regions() {
    const head = this.meshes.find((m) => m.userData.role === 'head');
    const eye = this.b.LEye.getWorldPosition(new THREE.Vector3());
    const hc = eye.z - 0.085, ss = THREE.MathUtils.smoothstep, v = new THREE.Vector3();
    const pos = head.geometry.attributes.position, reg = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      head.getVertexPosition(i, v).applyMatrix4(head.matrixWorld);
      const face = ss(v.z, hc - 0.005, hc + 0.03) * (1 - ss(v.y, eye.y + 0.032, eye.y + 0.058));
      const neck = (1 - ss(v.y, eye.y - 0.1, eye.y - 0.08)) * ss(v.z, hc - 0.07, hc - 0.02);
      reg[i] = Math.min(1, Math.max(face, neck));
    }
    setSkinAttributes(head, reg, 0);
    for (const m of this.meshes) if (m !== head) setSkinAttributes(m, m.userData.role === 'body' ? 1 : 0, 0);
    // the front of the chest, for the name badge
    const body = this.meshes.find((m) => m.userData.role === 'body');
    const sp = this.b.Spine2.getWorldPosition(new THREE.Vector3());
    const bp = body.geometry.attributes.position; let chest = null;
    for (let i = 0; i < bp.count; i++) {
      body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld);
      if (Math.abs(v.x - 0.085) < 0.03 && Math.abs(v.y - (sp.y + 0.02)) < 0.03 && (!chest || v.z > chest.z)) chest = v.clone();
    }
    this.chestPoint = chest || sp.clone().add(new THREE.Vector3(0.085, 0.02, 0.12));
  }

  // Clipboard with the triage sheet, and a name badge on the left of the chest.
  _buildProps() {
    const board = this.board = new THREE.Group(); board.name = 'triageClipboard';
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; m.userData.noBake = true; return m; };
    board.add(mk(new THREE.BoxGeometry(0.23, 0.31, 0.008), new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.5 })));
    const clip = mk(new THREE.BoxGeometry(0.09, 0.03, 0.016), new THREE.MeshStandardMaterial({ color: '#b9c0c7', roughness: 0.3, metalness: 0.8 }));
    clip.position.set(0, 0.14, 0.006); board.add(clip);
    this.sheetCanvas = document.createElement('canvas'); this.sheetCanvas.width = 256; this.sheetCanvas.height = 340;
    this.sheetTex = new THREE.CanvasTexture(this.sheetCanvas); this.sheetTex.colorSpace = THREE.SRGBColorSpace; this.sheetTex.anisotropy = 4;
    const sheet = mk(new THREE.PlaneGeometry(0.21, 0.28), new THREE.MeshStandardMaterial({ map: this.sheetTex, roughness: 0.85 }));
    sheet.position.set(0, -0.01, 0.0045); board.add(sheet);
    this.root.add(board);
    // badge
    this.badgeCanvas = document.createElement('canvas'); this.badgeCanvas.width = 256; this.badgeCanvas.height = 96;
    this.badgeTex = new THREE.CanvasTexture(this.badgeCanvas); this.badgeTex.colorSpace = THREE.SRGBColorSpace;
    const badge = this.badgeMesh = mk(new THREE.PlaneGeometry(0.075, 0.028), new THREE.MeshStandardMaterial({ map: this.badgeTex, roughness: 0.4 }));
    badge.castShadow = false;
    badge.position.copy(this.chestPoint).add(new THREE.Vector3(0, 0, 0.006));
    this.root.add(badge); this.avatar.updateMatrixWorld(true); this.b.Spine2.attach(badge);
  }

  setBadge(lines) {
    if (!this.badgeCanvas || !lines) return;
    const c = this.badgeCanvas.getContext('2d');
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 256, 96);
    c.fillStyle = '#005eb8'; c.fillRect(0, 0, 18, 96);
    c.fillStyle = '#10202f'; c.font = 'bold 40px Arial, sans-serif'; c.fillText(lines[0] || '', 30, 44);
    c.fillStyle = '#4a5866'; c.font = '26px Arial, sans-serif'; c.fillText(lines[1] || '', 30, 82);
    this.badgeTex.needsUpdate = true;
  }

  setSheet(lines) {
    if (!this.sheetCanvas || !lines) return;
    const c = this.sheetCanvas.getContext('2d');
    c.fillStyle = '#f7f6f2'; c.fillRect(0, 0, 256, 340);
    c.fillStyle = '#1b2733'; c.font = 'bold 20px Arial, sans-serif'; c.fillText(lines[0] || '', 14, 30);
    c.fillStyle = '#e8731a'; c.fillRect(14, 44, 228, 34);
    c.fillStyle = '#ffffff'; c.font = 'bold 20px Arial, sans-serif'; c.fillText(lines[1] || '', 22, 68);
    c.fillStyle = '#26323e'; c.font = '16px Arial, sans-serif';
    (lines.slice(2)).forEach((l, i) => c.fillText(l, 14, 108 + i * 26));
    c.strokeStyle = '#c9ced3'; c.lineWidth = 1;
    for (let y = 108 + (lines.length - 2) * 26; y < 330; y += 22) { c.beginPath(); c.moveTo(14, y); c.lineTo(242, y); c.stroke(); }
    this.sheetTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ placement and behaviour API
  placeAt(pos, faceTowards) {
    this.root.position.set(pos.x, 0, pos.z);
    this.root.rotation.set(0, Math.atan2(faceTowards.x - pos.x, faceTowards.z - pos.z), 0);
    this.root.updateMatrixWorld(true);
    this.root.visible = this.loaded; this.state = 'standing'; this.walk = null; this.faceYaw = null;
    this.avatar.position.y = this.baseY; this.handT = { L: null, R: null }; this.lookDir = null;
  }
  hide() { this.root.visible = false; this.state = 'hidden'; this.speech = null; }
  get visible() { return this.loaded && this.root.visible; }
  get isSpeaking() { return !!this.speech; }
  speak(text, duration) { this.speech = { text: text.toLowerCase(), dur: Math.max(0.6, duration), t: 0 }; this.gestureNext = 0.4; }
  stopSpeaking() { this.speech = null; }
  // who/what she looks at for a while: 'patient' | 'notes' | null (the learner)
  lookAtFor(what, seconds) { this.focus = { what, until: this.t + seconds }; }
  smile(seconds = 2) { this.smileUntil = this.t + seconds; }
  headWorldPosition(v = new THREE.Vector3()) { return this.b ? this.b.Head.getWorldPosition(v).add(_a.set(0, 0.12, 0)) : v.set(0, 1.7, 0); }
  forward() { return new THREE.Vector3(0, 0, 1).applyQuaternion(this.root.quaternion); }
  // Walk out along a list of floor points, then disappear.
  leave(points) { if (!this.visible) return; this.walk = { pts: points.map((p) => new THREE.Vector3(p.x, 0, p.z)), i: 0, phase: 0, speed: 0, then: 'hide' }; this.state = 'walking'; this.focus = null; }
  // Appear at the first point, walk along the rest, then stand facing faceTowards.
  arrive(points, faceTowards) {
    if (!this.loaded) return;
    const p0 = points[0];
    this.root.position.set(p0.x, 0, p0.z); this.root.rotation.set(0, Math.atan2(points[1].x - p0.x, points[1].z - p0.z), 0);
    this.root.visible = true; this.avatar.position.y = this.baseY; this.handT = { L: null, R: null }; this.lookDir = null;
    this.walk = { pts: points.slice(1).map((p) => new THREE.Vector3(p.x, 0, p.z)), i: 0, phase: 0, speed: 0.6, then: 'stand', face: faceTowards.clone() };
    this.state = 'walking'; this.focus = null;
  }
  get arrived() { return this.visible && this.state === 'standing'; }

  // ------------------------------------------------------------------ per frame
  update(dt, camera, patientHead) {
    if (!this.visible) return;
    this.t += dt;
    const b = this.b, R = this.root;
    if (this.state === 'walking') this._walkStep(dt);
    if (this.state === 'standing' && this.faceYaw != null) {   // finish turning to face the learner after walking in
      let dy = this.faceYaw - R.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      R.rotation.y += THREE.MathUtils.clamp(dy, -2.5 * dt, 2.5 * dt); R.updateMatrixWorld(true);
      if (Math.abs(dy) < 0.01) this.faceYaw = null;
    }
    for (const [bone, q] of this.rest) bone.quaternion.copy(q);
    this.avatar.updateMatrixWorld(true);
    const Lw = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(R.quaternion);   // avatar-local direction -> world
    const W = this.walk, walking = this.state === 'walking' && W && W.speed > 0.05;
    const gp = W ? W.phase : 0, gk = W ? Math.min(1, W.speed / 1.1) : 0;

    // weight shift every few seconds (hips sway towards the standing leg)
    const S = this.shift; S.t -= dt;
    if (S.t <= 0) { S.t = 4 + Math.random() * 6; S.wt = Math.random() < 0.5 ? -1 : 1; }
    S.w = smooth(S.w, walking ? 0 : S.wt, 1.2, dt);
    this.avatar.position.x = S.w * 0.018 * (1 - gk);
    this.avatar.position.y = this.baseY - (walking ? 0.012 + Math.cos(gp * 2) * 0.012 * gk : 0);

    // torso: upright, a little forward when walking, chest rises with breath, counter-rotation to the hips
    const breath = 0.5 + 0.5 * Math.sin(this.t * 2 * Math.PI * 14 / 60);
    this._aim(b.Pelvis, b.Spine, Lw(S.w * 0.03, 1, 0.02 + 0.06 * gk));
    this._rotAxis(b.Pelvis, Lw(0, 1, 0), Math.sin(gp) * 6 * D2R * gk);
    this._aim(b.Spine1, b.Spine2, Lw(-S.w * 0.02, 1, 0.03 + 0.05 * gk));
    this._aim(b.Spine2, b.Neck, Lw(0, 1, 0.06));
    this._rotAxis(b.Spine2, Lw(1, 0, 0), -breath * 1.4 * D2R);
    this._rotAxis(b.Spine2, Lw(0, 1, 0), -Math.sin(gp) * 9 * D2R * gk);
    const sh = (0.3 + breath * 0.8) * D2R;
    this._rotAxis(b.L_Clavicle, Lw(0, 0, 1), sh); this._rotAxis(b.R_Clavicle, Lw(0, 0, 1), -sh);

    // legs: standing (the unloaded knee softly bent) or walking gait
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      let swing = 0.02, knee = (S.w * sx < -0.3 ? 0.14 : 0.03), foot = 0;
      if (walking) {
        const p = gp + (side === 'L' ? 0 : Math.PI);
        swing = Math.sin(p) * 0.36 * gk;
        knee = 0.06 + Math.max(0, Math.sin(p + 1.2)) * 0.7 * gk;
        foot = Math.cos(p) * 0.25 * gk;
      }
      this._aim(b[`${side}_Thigh`], b[`${side}_Calf`], Lw(sx * 0.05, -Math.cos(swing), Math.sin(swing)));
      this._aim(b[`${side}_Calf`], b[`${side}_Foot`], Lw(sx * 0.03, -Math.cos(swing - knee), Math.sin(swing - knee)));
      this._aim(b[`${side}_Foot`], b[`${side}_Toe0`], Lw(sx * 0.2, -0.7 - foot, 1));
    }

    // head and eyes (before the arms so the gesture can follow the gaze)
    this._look(dt, camera, patientHead, Lw);

    // arms: the clipboard is held in front of the waist, tilted up to read; the right hand
    // rests on its corner or gestures while she talks (towards the patient when she looks at him)
    this._arms(dt, patientHead, Lw, walking, gp, gk);
    this._face(dt);
  }

  _walkStep(dt) {
    const W = this.walk, R = this.root;
    const tgt = W.pts[W.i];
    if (!tgt) { this._walkEnd(); return; }
    const to = tgt.clone().sub(R.position).setY(0), d = to.length();
    const wantYaw = Math.atan2(to.x, to.z);
    let dy = wantYaw - R.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    R.rotation.y += THREE.MathUtils.clamp(dy, -3 * dt, 3 * dt);
    const facing = Math.abs(dy) < 0.6;
    W.speed = smooth(W.speed, facing ? 1.1 : 0.25, 3, dt);
    const step = Math.min(d, W.speed * dt);
    if (d > 1e-4) R.position.addScaledVector(to.normalize(), step);
    W.phase += dt * (2 * Math.PI * Math.max(0.35, W.speed)) / 1.25;
    if (d < 0.08) { W.i++; if (W.i >= W.pts.length) this._walkEnd(); }
    R.updateMatrixWorld(true);
  }

  _walkEnd() {
    const W = this.walk;
    if (W && W.then === 'stand') { this.faceYaw = Math.atan2(W.face.x - this.root.position.x, W.face.z - this.root.position.z); this.walk = null; this.state = 'standing'; this.smile(1.5); }
    else this.hide();
  }

  _look(dt, camera, patientHead, Lw) {
    const b = this.b, head = b.Head;
    const camPos = camera.getWorldPosition(new THREE.Vector3());
    this.saccadeTimer -= dt;
    if (this.saccadeTimer <= 0) { this.saccadeTimer = 0.5 + Math.random() * 2; this.saccade.set((Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.04, 0); }
    let target = camPos.clone().add(this.saccade);
    const f = this.focus && this.focus.until > this.t ? this.focus.what : null;
    if (this.state === 'walking') target = head.getWorldPosition(new THREE.Vector3()).add(Lw(0, -0.25, 2));
    else if (f === 'patient' && patientHead) target = patientHead.clone();
    else if (f === 'notes' && this.board) target = this.board.getWorldPosition(new THREE.Vector3());
    const hp = head.getWorldPosition(new THREE.Vector3());
    const fwd = Lw(0, 0, 1), up = Y, right = fwd.clone().cross(up).normalize();
    const want = target.clone().sub(hp).normalize();
    const yaw = THREE.MathUtils.clamp(Math.atan2(want.dot(right), want.dot(fwd)), -1.2, 1.2);
    const pitch = THREE.MathUtils.clamp(Math.atan2(want.dot(up), Math.hypot(want.dot(right), want.dot(fwd))), -0.75, 0.4);
    const desired = fwd.clone().multiplyScalar(Math.cos(pitch) * Math.cos(yaw)).addScaledVector(right, Math.cos(pitch) * Math.sin(yaw)).addScaledVector(up, Math.sin(pitch)).normalize();
    if (!this.lookDir) this.lookDir = desired.clone();
    this.lookDir.lerp(desired, 1 - Math.exp(-dt * 4)).normalize();
    const headFwd = () => this.fwdLocal.Head.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    const q = new THREE.Quaternion().setFromUnitVectors(headFwd(), this.lookDir);
    this._rotWorld(b.Neck, new THREE.Quaternion().slerp(q, 0.45));
    this._rotWorld(head, new THREE.Quaternion().setFromUnitVectors(headFwd(), this.lookDir));
    // small living head movement and a nod now and then while talking
    const t = this.t, n = (fq, o) => Math.sin(t * fq + o) * 0.6 + Math.sin(t * fq * 2.3 + o * 1.3) * 0.4;
    const nod = this.speech ? Math.max(0, Math.sin(t * 2.1)) * 2.2 : 0;
    this._rotAxis(head, right, (n(0.6, 1) * 0.8 + nod) * D2R);
    this._rotAxis(head, up, n(0.43, 2) * 1.2 * D2R);
    // eyes on the target (within ±25° of the head)
    const hf = headFwd();
    for (const e of ['LEye', 'REye']) {
      const eb = b[e]; if (!eb) continue;
      const ep = eb.getWorldPosition(new THREE.Vector3());
      const d = target.clone().sub(ep).normalize();
      const ang = d.angleTo(hf); if (ang > 0.44) d.copy(hf).lerp(d, 0.44 / ang).normalize();
      const cur = this.fwdLocal[e].clone().applyQuaternion(eb.getWorldQuaternion(new THREE.Quaternion()));
      this._rotWorld(eb, new THREE.Quaternion().setFromUnitVectors(cur, d));
    }
  }

  _arms(dt, patientHead, Lw, walking, gp, gk) {
    const b = this.b;
    const chest = b.Spine2.getWorldPosition(new THREE.Vector3());
    const fwd = Lw(0, 0, 1), left = Lw(1, 0, 0);
    // clipboard frame
    const top = fwd.clone().multiplyScalar(0.8).addScaledVector(Y, 0.6).normalize();
    const normal = fwd.clone().multiplyScalar(-0.6).addScaledVector(Y, 0.8).normalize();
    const bx = top.clone().cross(normal).normalize();   // towards her right
    const centre = chest.clone().addScaledVector(fwd, 0.27).addScaledVector(Y, walking ? -0.36 : -0.3).addScaledVector(left, walking ? 0.12 : 0.05);
    const basis = new THREE.Matrix4().makeBasis(bx, top, normal);
    // the board is a child of the root: convert the world frame to root space
    const rq = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.board.quaternion.setFromRotationMatrix(basis).premultiply(rq);
    this.board.position.copy(this.root.worldToLocal(centre.clone()));
    // gestures while speaking (right hand leaves the board, then comes back)
    this.gestureNext -= dt;
    if (this.speech && !walking && this.gestureNext <= 0) { this.gestureTarget = this.gestureTarget > 0.5 ? 0 : 1; this.gestureNext = this.gestureTarget ? 1.2 + Math.random() * 1.5 : 0.8 + Math.random() * 1.8; }
    if (!this.speech || walking) this.gestureTarget = 0;
    this.gesture = smooth(this.gesture, this.gestureTarget, 3.5, dt);
    const f = this.focus && this.focus.until > this.t ? this.focus.what : null;
    const tgt = this.boardOn ? {
      L: centre.clone().addScaledVector(bx, -0.11).addScaledVector(top, -0.02),
      R: centre.clone().addScaledVector(bx, 0.1).addScaledVector(top, -0.1),
    } : { // no clipboard: hands loosely together in front of the hips
      L: chest.clone().addScaledVector(fwd, 0.2).addScaledVector(Y, -0.42).addScaledVector(left, 0.035),
      R: chest.clone().addScaledVector(fwd, 0.21).addScaledVector(Y, -0.44).addScaledVector(left, -0.035),
    };
    if (this.gesture > 0.01) {
      let g;
      if (f === 'patient' && patientHead) { const dir = patientHead.clone().sub(chest).setY(0).normalize(); g = chest.clone().addScaledVector(dir, 0.42).addScaledVector(Y, -0.12); }
      else g = chest.clone().addScaledVector(fwd, 0.34).addScaledVector(left, -0.2).addScaledVector(Y, -0.1 + Math.sin(this.t * 3) * 0.03);
      tgt.R.lerp(g, this.gesture);
    }
    if (walking) { // free arms swing at the sides, opposite to the legs
      for (const [side, sx, ph] of [['R', -1, Math.PI], ['L', 1, 0]]) {
        if (side === 'L' && this.boardOn) continue;
        const sw = Math.sin(gp + ph) * 0.2 * gk;
        tgt[side] = b[`${side}_UpperArm`].getWorldPosition(new THREE.Vector3()).addScaledVector(Y, -0.52).addScaledVector(fwd, sw).addScaledVector(left, sx * 0.08);
      }
    }
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const prev = this.handT[side];
      this.handT[side] = prev ? prev.lerp(tgt[side], 1 - Math.exp(-8 * dt)) : tgt[side].clone();
      const sh = b[`${side}_UpperArm`].getWorldPosition(new THREE.Vector3());
      const pole = sh.clone().add(Lw(sx * 0.45, -0.6, -0.25));
      this._ik(b[`${side}_UpperArm`], b[`${side}_Forearm`], b[`${side}_Hand`], this.handT[side], pole);
      const holding = this.boardOn && (side === 'L' || (side === 'R' && this.gesture < 0.4 && !walking));
      const resting = !this.boardOn && !walking && !(side === 'R' && this.gesture > 0.4);
      // hand direction: along the board edge when holding, open and forward when gesturing
      const hd = holding ? (side === 'L' ? top.clone().addScaledVector(bx, 0.6) : top.clone().multiplyScalar(-0.2).addScaledVector(bx, -0.4).addScaledVector(normal, -0.6))
        : resting ? Lw(-sx * 0.5, -0.8, 0.3) : walking ? Lw(0, -1, 0.1) : fwd.clone().addScaledVector(left, -0.3).addScaledVector(Y, -0.1);
      this._aim(b[`${side}_Hand`], b[`${side}_Finger2`], hd.normalize());
      const palm = holding ? (side === 'L' ? bx.clone() : normal.clone().negate()) : resting ? Lw(-sx * 0.6, 0.2, 0.4).normalize() : walking ? left.clone().multiplyScalar(-sx) : Y.clone().multiplyScalar(0.6).addScaledVector(left, sx * 0.4).add(fwd.clone().multiplyScalar(0.2)).normalize();
      this._palm(side, palm);
      this._curlFingers(side, holding ? 0.85 : resting ? 0.45 : walking ? 0.35 : 0.15);
    }
  }

  _face(dt) {
    const t = this.t;
    const smile = this.smileUntil > t ? 0.45 : 0.08;
    const brow = this.browUntil > t ? 0.4 : 0;
    const Wt = { AK_44_MouthSmileLeft: smile, AK_45_MouthSmileRight: smile, AK_03_BrowInnerUp: brow + (this.speech ? 0.12 * Math.max(0, Math.sin(t * 1.7)) : 0) };
    for (const [k, v] of Object.entries(Wt)) this.morph[k] = smooth(this.morph[k] || 0, v, 3, dt);
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkT < 0) { this.blinkT = 0; this.blinkTimer = 2.5 + Math.random() * 3.5; }
    let blink = 0;
    if (this.blinkT >= 0) { this.blinkT += dt; blink = Math.sin(Math.min(1, this.blinkT / 0.15) * Math.PI); if (this.blinkT > 0.15) this.blinkT = -1; }
    this.morph.AK_09_EyeBlinkLeft = blink; this.morph.AK_10_EyeBlinkRight = blink;
    for (const v of VISEMES) this.vis[v] = smooth(this.vis[v] || 0, 0, 18, dt);
    if (this.speech) {
      const sp = this.speech; sp.t += dt;
      const i = Math.floor((sp.t / sp.dur) * sp.text.length);
      if (i >= sp.text.length) this.speech = null;
      else {
        const ch = sp.text[i], two = sp.text.substr(i, 2);
        const v = two === 'th' ? 'AA_VI_03_TH' : two === 'sh' || two === 'ch' || two === 'gl' ? 'AA_VI_06_CH' : VIS[ch] || 'AA_VI_00_Sil';
        const amp = /[.,!?…:;]/.test(ch) ? 0 : 0.75 + 0.25 * Math.sin(sp.t * 23);
        this.vis[v] = smooth(this.vis[v], amp, 30, dt);
      }
    }
    for (const m of this.morphMeshes) {
      const dict = m.morphTargetDictionary, inf = m.morphTargetInfluences;
      for (const name in dict) inf[dict[name]] = Math.min(1, (this.morph[name] || 0) + (this.vis[name] || 0) * (name === 'AA_VI_00_Sil' ? 0 : 0.85));
    }
  }
}

// The bone helpers (aim, two-bone IK, palm orientation, finger curl) are the patient's.
for (const k of ['_rotWorld', '_rotAxis', '_aim', '_ik', '_palmNormal', '_palm', '_curlFingers']) Colleague.prototype[k] = Patient.prototype[k];
