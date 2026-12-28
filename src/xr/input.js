// Unified input: Quest Touch controllers, hand tracking (pinch), and desktop
// mouse/keyboard for preview. Rays hit UI panels; the left thumbstick moves,
// the right thumbstick snap-turns; B / Y (or grip away from the patient) brings the
// panel to the user; grip on the patient examines by touch; hold A / X to talk.
import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';

const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Input {
  constructor(renderer, camera, rig, scene, dom) {
    this.renderer = renderer; this.camera = camera; this.rig = rig; this.scene = scene; this.dom = dom;
    this.targets = []; this.ray = new THREE.Raycaster(); this.onSummon = null; this.onRecenter = null;
    this.onSqueeze = null;      // (pointer, down) => true if the grip was used on the patient
    this.onTalk = null;         // (down) push-to-talk
    this.onDesktopDown = null;  // (event) => true if the click was used on the patient
    this.onDesktopUp = null;
    this.mouse = new THREE.Vector2(-10, -10); this.yaw = rig.rotation.y; this.pitch = -0.12; this.keys = {};
    this.pointers = [];
    this._desktop();
    this._xr();
  }

  // -------------------------------------------------------------- desktop
  _desktop() {
    const el = this.dom; let drag = null;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      if (drag) { this.yaw -= (e.clientX - drag.x) * 0.004; this.pitch = THREE.MathUtils.clamp(this.pitch - (e.clientY - drag.y) * 0.004, -1.2, 1.0); drag = { x: e.clientX, y: e.clientY }; }
    });
    el.addEventListener('pointerdown', (e) => {
      const hit = this._castDesktop();
      if (hit) { hit.panel.click(hit.uv); return; }
      if (this.onDesktopDown && this.onDesktopDown(e)) { this.palpating = true; el.setPointerCapture(e.pointerId); return; }
      drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointerup', () => { drag = null; if (this.palpating) { this.palpating = false; this.onDesktopUp && this.onDesktopUp(); } });
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'KeyT' && !this.keys.KeyT && !e.repeat) this.onTalk && this.onTalk(true);
      this.keys[e.code] = true;
      if (e.code === 'Space') { e.preventDefault(); this.onSummon && this.onSummon(); }
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'KeyT' && this.keys.KeyT) this.onTalk && this.onTalk(false); this.keys[e.code] = false; });
  }
  _castDesktop() {
    this.ray.setFromCamera(this.mouse, this.camera);
    return this._intersect();
  }
  _intersect() {
    const hits = this.ray.intersectObjects(this.targets.filter((t) => t.visible), false);
    if (!hits.length) return null;
    const h = hits[0]; return { panel: h.object.userData.panel, uv: h.uv, point: h.point, distance: h.distance };
  }

  // -------------------------------------------------------------- XR
  _xr() {
    const xr = this.renderer.xr;
    const cmf = new XRControllerModelFactory(), hmf = new XRHandModelFactory();
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    for (let i = 0; i < 2; i++) {
      const ctrl = xr.getController(i);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.75 }));
      line.scale.z = 1.5; ctrl.add(line);
      const dot = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.011, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
      dot.renderOrder = 20; dot.visible = false; this.scene.add(dot);
      const p = { ctrl, line, dot, source: null, hit: null, i, snapReady: true };
      ctrl.addEventListener('connected', (e) => { p.source = e.data; line.visible = e.data.targetRayMode !== 'gaze'; });
      ctrl.addEventListener('disconnected', () => { p.source = null; });
      ctrl.addEventListener('selectstart', () => { if (p.hit) p.hit.panel.click(p.hit.uv); this.active = p; });
      ctrl.addEventListener('squeezestart', () => { if (this.onSqueeze && this.onSqueeze(p, true)) { p.squeezeUsed = true; return; } this.onSummon && this.onSummon(); });
      ctrl.addEventListener('squeezeend', () => { if (p.squeezeUsed) { p.squeezeUsed = false; this.onSqueeze && this.onSqueeze(p, false); } });
      this.rig.add(ctrl);
      const grip = xr.getControllerGrip(i); grip.add(cmf.createControllerModel(grip)); this.rig.add(grip);
      const hand = xr.getHand(i); hand.add(hmf.createHandModel(hand, 'mesh')); this.rig.add(hand);
      p.grip = grip; p.hand = hand;
      this.pointers.push(p);
    }
  }

  update(dt) {
    const xrOn = this.renderer.xr.isPresenting;
    for (const t of this.targets) t.userData.panel && (t.userData._hovered = false);
    if (!xrOn) {
      // desktop look + move
      this.rig.rotation.y = this.yaw; this.camera.rotation.set(this.pitch, 0, 0);
      const f = (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0) - (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0);
      const s = (this.keys.KeyD || this.keys.ArrowRight ? 1 : 0) - (this.keys.KeyA || this.keys.ArrowLeft ? 1 : 0);
      if (f || s) { _v.set(s, 0, -f).normalize().multiplyScalar(1.2 * dt).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw); this.rig.position.add(_v); this._clamp(); }
      if (this.keys.KeyQ) this.yaw += 1.5 * dt; if (this.keys.KeyE) this.yaw -= 1.5 * dt;
      const hit = this._castDesktop();
      this._hover(hit ? hit.panel : null, hit);
      this.dom.style.cursor = hit ? 'pointer' : 'grab';
      return;
    }
    let anyHit = null;
    for (const p of this.pointers) {
      if (!p.source) { p.dot.visible = false; continue; }
      _m.identity().extractRotation(p.ctrl.matrixWorld);
      this.ray.ray.origin.setFromMatrixPosition(p.ctrl.matrixWorld);
      this.ray.ray.direction.set(0, 0, -1).applyMatrix4(_m);
      p.hit = this._intersect();
      p.line.scale.z = p.hit ? p.hit.distance : 1.5;
      p.dot.visible = !!p.hit && !p.hit.panel.noDot;
      if (p.hit) { p.dot.position.copy(p.hit.point); p.dot.quaternion.copy(p.hit.panel.mesh.getWorldQuaternion(_q)); p.dot.position.addScaledVector(_v.set(0, 0, 1).applyQuaternion(_q), 0.002); anyHit = anyHit || p.hit; }
      // thumbsticks (xr-standard: axes[2], axes[3])
      const gp = p.source.gamepad; if (!gp) continue;
      const ax = gp.axes[2] || 0, ay = gp.axes[3] || 0;
      if (p.source.handedness === 'left' && (Math.abs(ax) > 0.15 || Math.abs(ay) > 0.15)) {
        const yaw = new THREE.Euler().setFromQuaternion(this.camera.getWorldQuaternion(_q), 'YXZ').y;
        _v.set(ax, 0, ay).multiplyScalar(1.1 * dt).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
        this.rig.position.add(_v); this._clamp();
      }
      if (p.source.handedness === 'right') {
        if (Math.abs(ax) > 0.7 && p.snapReady) { p.snapReady = false; this._snap(ax > 0 ? -Math.PI / 6 : Math.PI / 6); }
        if (Math.abs(ax) < 0.3) p.snapReady = true;
      }
      // B / Y buttons (index 5) summon the panel
      const b = gp.buttons[5] && gp.buttons[5].pressed;
      if (b && !p.bWas) this.onSummon && this.onSummon(); p.bWas = b;
      // A / X buttons (index 4): hold to talk to the patient
      const a = gp.buttons[4] && gp.buttons[4].pressed;
      if (a !== !!p.aWas) this.onTalk && this.onTalk(a); p.aWas = a;
    }
    this._hover(anyHit ? anyHit.panel : null, anyHit);
  }

  // Vibrate a controller (Quest Touch). intensity 0..1, ms duration.
  pulse(p, intensity, ms) {
    const gp = p && p.source && p.source.gamepad; if (!gp) return false;
    const h = gp.hapticActuators && gp.hapticActuators[0];
    if (h && h.pulse) { h.pulse(Math.min(1, intensity), ms); return true; }
    const v = gp.vibrationActuator;
    if (v && v.playEffect) { v.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, intensity), weakMagnitude: Math.min(1, intensity) * 0.6 }).catch(() => {}); return true; }
    return false;
  }

  _hover(panel, hit) {
    for (const t of this.targets) { const pn = t.userData.panel; if (pn !== panel) pn.pointerLeave(); }
    if (panel && hit) panel.pointerMove(hit.uv);
  }
  _snap(angle) {
    const cp = this.camera.getWorldPosition(new THREE.Vector3());
    this.rig.position.sub(cp).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle).add(cp);
    this.rig.rotation.y += angle;
  }
  _clamp() { this.rig.position.x = THREE.MathUtils.clamp(this.rig.position.x, -1.5, 1.5); this.rig.position.z = THREE.MathUtils.clamp(this.rig.position.z, -1.4, 3.9); }
}
