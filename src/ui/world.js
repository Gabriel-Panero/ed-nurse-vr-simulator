// In-world interaction (no floating screen): the nurse points at real things in the bay
// (the patient, the monitor, the ECG cart, the phone, the medicine tray, the bed control,
// a colleague) and pulls the trigger, or clicks on desktop.
//   - a soft dot marks every object that can be used,
//   - a name tag appears over the object being pointed at,
//   - choosing it opens a short list of choices right beside the object,
//   - results appear as a card next to the object and fade away,
//   - the 12-lead ECG comes out as a sheet of paper the nurse can read.
// Built on the existing canvas Panel class, so the controller rays, hand pinch and mouse
// all work the same way as before.
import * as THREE from 'three';
import { Panel, C } from './panel.js';

const INVISIBLE = new THREE.MeshBasicMaterial({ visible: false });
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const TONE = { finding: C.accent2, event: '#ffd166', warn: C.warn, coach: C.coach, ok: C.ok, staff: '#c9a7ff', info: C.dim };

export class WorldUI {
  constructor({ scene, camera, input, t = (k) => k }) {
    this.scene = scene; this.camera = camera; this.input = input; this.t = t;
    this.spots = []; this.hovered = null; this.menu = null; this.cardP = null; this.paper = null; this.enabled = false;
    this.group = new THREE.Group(); this.group.name = 'worldUI'; scene.add(this.group);
    this.time = 0;

    // name tag over the object being pointed at (always drawn on top)
    this.tag = new Panel({ w: 700, h: 120, worldWidth: 0.24, transparent: true });
    this.tag.mesh.material.depthTest = false; this.tag.mesh.renderOrder = 40; this.tag.mesh.visible = false;
    this.tag.render = (ui) => this._drawTag(ui);
    this.group.add(this.tag.mesh);

    // busy indicator (an action that takes time: recording the ECG, cannulating...)
    this.busyP = new Panel({ w: 640, h: 96, worldWidth: 0.22, transparent: true });
    this.busyP.mesh.material.depthTest = false; this.busyP.mesh.renderOrder = 39; this.busyP.mesh.visible = false;
    this.group.add(this.busyP.mesh);
    this.busy = null;

    // dots marking usable objects
    this.dotGeo = new THREE.RingGeometry(0.007, 0.012, 24);
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0x7fd3ff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    this.dotHot = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
  }

  // ---------------------------------------------------------------- spots
  // spot: { id, label(), hint?(), visible(), choices() -> [{ id, label, sub, disabled, badge, onClick }],
  //         parent, size: [w,h,d] | radius, offset: [x,y,z], anchor?() -> Vector3 }
  add(spot) {
    const geo = Array.isArray(spot.size) ? new THREE.BoxGeometry(...spot.size) : new THREE.SphereGeometry(spot.size || 0.1, 12, 8);
    const proxy = new THREE.Mesh(geo, INVISIBLE);
    proxy.name = 'spot:' + spot.id;
    if (spot.offset) proxy.position.set(...spot.offset);
    if (spot.rotation) proxy.rotation.set(...spot.rotation);
    (spot.parent || this.group).add(proxy);
    const ui = this;
    proxy.userData.panel = {
      mesh: proxy, noDot: true,
      click: () => { ui.select(spot); return true; },
      pointerMove: () => { if (ui.hovered !== spot) { ui.hovered = spot; ui.tag.invalidate(); } },
      pointerLeave: () => { if (ui.hovered === spot) { ui.hovered = null; } },
    };
    this.input.targets.push(proxy);
    const dot = new THREE.Mesh(this.dotGeo, this.dotMat); dot.renderOrder = 5; this.group.add(dot);
    spot.proxy = proxy; spot.dot = dot;
    this.spots.push(spot);
    return spot;
  }

  anchorOf(spot, v = new THREE.Vector3()) {
    if (spot.anchor) return v.copy(spot.anchor());
    return spot.proxy.getWorldPosition(v);
  }

  select(spot) {
    const list = spot.choices ? spot.choices() : [];
    if (!list.length) return;
    if (spot.direct && list.length === 1 && !list[0].disabled) { this.closeMenu(); list[0].onClick(); return; }
    this.openMenu(spot, list);
  }

  // ---------------------------------------------------------------- choices beside the object
  openMenu(spot, list) {
    this.closeMenu();
    const n = list.length, h = 104 + n * 92;
    const p = new Panel({ w: 760, h, worldWidth: 0.34, transparent: true });
    p.mesh.renderOrder = 35;
    const title = spot.label();
    p.render = (ui) => {
      ui.rect(0, 0, 760, h, { fill: 'rgba(12,20,28,0.92)', r: 22, stroke: 'rgba(120,200,255,0.5)', lw: 3 });
      ui.text(title, 28, 58, { size: 32, weight: 'bold', color: C.accent2, maxW: 600 });
      ui.button('close', 680, 16, 64, 60, '✕', () => this.closeMenu(), { tone: 'ghost', align: 'center', size: 28 });
      const cur = spot.choices();      // re-read: availability can change while the list is open
      cur.forEach((c, i) => ui.button('c' + i, 20, 92 + i * 92, 720, 82, c.label, () => { this.closeMenu(); c.onClick(); }, { sub: c.sub, disabled: c.disabled, badge: c.badge, size: 25 }));
    };
    this.menu = { panel: p, spot, until: this.time + 25 };
    this.group.add(p.mesh); this.input.targets.push(p.mesh);
    this._place(p.mesh, this.anchorOf(spot), { toward: 0.22, up: 0.06 + (h / 760) * 0.17 * 0.5, maxDist: 1.25 });
    const dist = p.mesh.position.distanceTo(this.camera.getWorldPosition(_w));
    p.mesh.scale.setScalar(Math.max(1, dist / 0.75));
    p.invalidate(); p.draw();
  }
  closeMenu() {
    if (!this.menu) return;
    const m = this.menu.panel.mesh;
    this.group.remove(m); this._untarget(m); m.geometry.dispose(); this.menu.panel.tex.dispose();
    this.menu = null;
  }

  // ---------------------------------------------------------------- result card
  // Shows text beside an object (or in front of the nurse) for a few seconds. Click to dismiss.
  card(text, { title = '', tone = 'finding', anchor = null, seconds = null } = {}) {
    this.closeCard();
    const words = String(text).split(/\s+/).length;
    const p = new Panel({ w: 900, h: 300, worldWidth: 0.4, transparent: true });
    p.mesh.renderOrder = 34;
    const col = TONE[tone] || C.accent2;
    p.render = (ui) => {
      ui.rect(0, 0, 900, 300, { fill: 'rgba(12,20,28,0.9)', r: 22 });
      ui.rect(0, 0, 12, 300, { fill: col, r: 6 });
      let y = 56;
      if (title) { ui.text(title, 36, y, { size: 30, weight: 'bold', color: col, maxW: 820 }); y += 44; }
      ui.wrap(text, 36, y, 830, { size: 27, color: '#eef3f8', maxLines: title ? 6 : 7 });
      ui.hit('dismiss', 0, 0, 900, 300, () => this.closeCard());
    };
    this.cardP = { panel: p, until: this.time + (seconds ?? Math.min(16, Math.max(5, 2.5 + words * 0.33))) };
    this.group.add(p.mesh); this.input.targets.push(p.mesh);
    // unanchored cards sit low and to the left so they never cover the patient's face
    this._place(p.mesh, anchor || this._ahead(0.7, -0.3, -0.24), { toward: anchor ? 0.3 : 0, up: anchor ? 0.2 : 0, maxDist: 1.1 });
    p.invalidate(); p.draw();
  }
  closeCard() {
    if (!this.cardP) return;
    const m = this.cardP.panel.mesh; this.group.remove(m); this._untarget(m); m.geometry.dispose(); this.cardP.panel.tex.dispose();
    this.cardP = null;
  }

  // ---------------------------------------------------------------- the ECG sheet
  // drawECG(canvas, reveal) draws the 12-lead; actions: [{ label, onClick, tone }]
  showPaper({ canvas, title, actions = [] }) {
    this.closePaper();
    const W = 1280, H = 1000;
    const p = new Panel({ w: W, h: H, worldWidth: 0.58, transparent: true });
    p.mesh.renderOrder = 36;
    p.render = (ui) => {
      ui.rect(0, 0, W, H, { fill: '#fbfaf6', r: 10 });
      ui.text(title, 40, 58, { size: 32, weight: 'bold', color: '#1b2733' });
      const iw = W - 80, ih = Math.min(H - 230, iw * (canvas.height / canvas.width));
      ui.ctx.drawImage(canvas, 40, 84, iw, ih);
      const bw = (W - 80 - (actions.length - 1) * 20) / Math.max(1, actions.length);
      actions.forEach((a, i) => ui.button('p' + i, 40 + i * (bw + 20), H - 120, bw, 92, a.label(), () => a.onClick(), { tone: a.tone || 'normal', align: 'center', size: 25, disabled: a.disabled && a.disabled() }));
    };
    this.paper = { panel: p, canvas };
    this.group.add(p.mesh); this.input.targets.push(p.mesh);
    this._place(p.mesh, this._ahead(0.62, -0.06), { toward: 0, up: 0 });
    p.mesh.rotateX(-0.12);
    p.invalidate(); p.draw();
  }
  refreshPaper() { if (this.paper) { this.paper.panel.invalidate(); this.paper.panel.draw(); } }
  closePaper() {
    if (!this.paper) return;
    const m = this.paper.panel.mesh; this.group.remove(m); this._untarget(m); m.geometry.dispose(); this.paper.panel.tex.dispose();
    this.paper = null;
  }

  // ---------------------------------------------------------------- per frame
  setEnabled(on) {
    this.enabled = on;
    if (!on) { this.closeMenu(); this.closeCard(); this.closePaper(); this.hovered = null; this.busy = null; }
  }
  setBusy(b) { this.busy = b; }   // { label, t0, dur, now, anchor } or null

  update(dt) {
    this.time += dt;
    const cam = this.camera.getWorldPosition(_w);
    const hot = this.enabled && this.hovered && this.hovered.visible() ? this.hovered : null;
    for (const s of this.spots) {
      const vis = this.enabled && s.visible();
      if (vis && s.follow) { const o = s.follow(); if (o) { o.getWorldPosition(s.proxy.position); o.getWorldQuaternion(s.proxy.quaternion); } }
      s.proxy.visible = vis;
      s.dot.visible = vis && !s.noDot;
      if (!vis) continue;
      const a = this.anchorOf(s, _v);
      s.dot.position.copy(a); s.dot.lookAt(cam);
      const pulse = 1 + Math.sin(this.time * 2.4 + s.id.length) * 0.12;
      s.dot.scale.setScalar(s === hot ? 1.6 : pulse);
      s.dot.material = s === hot ? this.dotHot : this.dotMat;
    }
    // name tag
    if (hot) {
      if (this.tag.spot !== hot) { this.tag.spot = hot; this.tag.invalidate(); }
      const a = this.anchorOf(hot, _v);
      this.tag.mesh.position.copy(a).add(_v.set(0, 0, 0)).addScaledVector(cam.clone().sub(a).normalize(), 0.05);
      this.tag.mesh.position.y += hot.tagUp ?? 0.09;
      this.tag.mesh.lookAt(cam);
      this.tag.mesh.visible = !this.menu;
      this.tag.draw();
    } else this.tag.mesh.visible = false;
    // menus, cards, paper
    if (this.menu) {
      if (this.time > this.menu.until || !this.menu.spot.visible()) this.closeMenu();
      else if ((this._redraw = (this._redraw || 0) - dt) <= 0) { this._redraw = 0.5; this.menu.panel.invalidate(); }
      if (this.menu) this.menu.panel.draw();
    }
    if (this.cardP) { if (this.time > this.cardP.until) this.closeCard(); else this.cardP.panel.draw(); }
    if (this.paper) this.paper.panel.draw();
    // busy bar
    const B = this.enabled && this.busy;
    this.busyP.mesh.visible = !!B;
    if (B) {
      const k = Math.min(1, (B.now - B.t0) / B.dur);
      this.busyP.render = (ui) => {
        ui.rect(0, 0, 640, 96, { fill: 'rgba(12,20,28,0.88)', r: 18 });
        ui.text(B.label, 24, 42, { size: 26, weight: '600', maxW: 590 });
        ui.rect(24, 60, 592, 14, { fill: '#2b3b4c', r: 7 });
        ui.rect(24, 60, Math.max(14, 592 * k), 14, { fill: C.accent, r: 7 });
      };
      this.busyP.invalidate(); this.busyP.draw();
      const a = B.anchor ? B.anchor.clone() : this._ahead(0.75, 0.12);
      this.busyP.mesh.position.copy(a); if (B.anchor) this.busyP.mesh.position.y += 0.16;
      this.busyP.mesh.lookAt(cam);
    }
  }

  _drawTag(ui) {
    const s = this.tag.spot; if (!s) return;
    const label = s.label(), hint = s.hint ? s.hint() : '';
    ui.ctx.font = '600 40px "Segoe UI", Roboto, Arial, sans-serif';
    const w = Math.min(680, Math.max(260, ui.ctx.measureText(label).width + 60));
    const x = (700 - w) / 2;
    ui.rect(x, 4, w, hint ? 112 : 70, { fill: 'rgba(10,18,26,0.9)', r: 18, stroke: 'rgba(127,211,255,0.8)', lw: 3 });
    ui.text(label, 350, 52, { size: 40, weight: '600', align: 'center', maxW: w - 30 });
    if (hint) ui.text(hint, 350, 96, { size: 26, color: C.dim, align: 'center', maxW: w - 30 });
  }

  // a point in front of the nurse (metres ahead, metres up from eye level)
  _ahead(dist, up, side = 0) {
    const cam = this.camera.getWorldPosition(new THREE.Vector3());
    const q = this.camera.getWorldQuaternion(new THREE.Quaternion());
    const yaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
    return cam.add(new THREE.Vector3(-Math.sin(yaw) * dist + Math.cos(yaw) * side, up, -Math.cos(yaw) * dist - Math.sin(yaw) * side));
  }
  // Put a panel near a world point, pulled towards the nurse and never too far away to read.
  _place(mesh, point, { toward = 0.2, up = 0.05, maxDist = 1.3 } = {}) {
    const cam = this.camera.getWorldPosition(new THREE.Vector3());
    const p = point.clone();
    const toCam = cam.clone().sub(p); const d = toCam.length(); toCam.normalize();
    p.addScaledVector(toCam, Math.min(d - 0.35, toward + Math.max(0, d - maxDist)));
    p.y += up;
    mesh.position.copy(p); mesh.lookAt(cam);
  }
  _untarget(m) { const i = this.input.targets.indexOf(m); if (i >= 0) this.input.targets.splice(i, 1); }
}
