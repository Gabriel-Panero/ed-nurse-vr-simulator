// Hands-on examination: the nurse touches the patient to feel what a monitor cannot
// show. Points follow the animated body (wrists, fingertips, neck, forehead, chest).
//
//   Controllers  – bring the controller to a point (a ring appears) and hold the grip.
//                  Pulses and breaths are felt as vibration at the live rate/strength.
//   Hands        – rest your index fingertip on the point.
//   Desktop      – click and hold the point.
//
//   radial / carotid pulse – rate, rhythm, volume (vibration at the live heart rate)
//   forehead               – temperature, sweat, flushing, rash
//   fingertip              – capillary refill: press for a few seconds, release, watch it refill
//   chest                  – rate, depth and effort of breathing (vibration per breath)
// Findings are written to the session log; pulse + refill + skin count as the C in ABCDE.
import * as THREE from 'three';
import { t, num } from '../i18n/i18n.js';

const RANGE_CTRL = 0.08, RANGE_HAND = 0.035, RANGE_PX = 42;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const NEED = { radial: 7, carotid: 6, skin: 1.6, chest: 8 };   // seconds of contact before the finding

function sprite(w, h, worldW) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
  sp.scale.set(worldW, (worldW * h) / w, 1); sp.renderOrder = 40; sp.visible = false;
  sp.userData = { canvas, ctx: canvas.getContext('2d'), tex };
  return sp;
}
function drawBubble(sp, lines, { accent = '#5cc8ff', title } = {}) {
  const { canvas, ctx, tex } = sp.userData, W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(15,23,32,0.92)'; ctx.strokeStyle = accent; ctx.lineWidth = 4;
  const r = 22; ctx.beginPath(); ctx.moveTo(r, 2); ctx.arcTo(W - 2, 2, W - 2, H - 2, r); ctx.arcTo(W - 2, H - 2, 2, H - 2, r); ctx.arcTo(2, H - 2, 2, 2, r); ctx.arcTo(2, 2, W - 2, 2, r); ctx.closePath(); ctx.fill(); ctx.stroke();
  let y = 18;
  if (title) { ctx.font = 'bold 30px "Segoe UI", Roboto, Arial, sans-serif'; ctx.fillStyle = accent; ctx.textBaseline = 'top'; ctx.fillText(title, 24, y); y += 42; }
  ctx.font = '30px "Segoe UI", Roboto, Arial, sans-serif'; ctx.fillStyle = '#eef3f8'; ctx.textBaseline = 'top';
  for (const raw of lines) {
    const words = String(raw).split(' '); let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > W - 48 && line) { ctx.fillText(line, 24, y); y += 38; line = w; } else line = test;
    }
    if (line) { ctx.fillText(line, 24, y); y += 38; }
  }
  tex.needsUpdate = true;
}

export class Palpation {
  constructor({ scene, camera, input, audio, getApp }) {
    this.scene = scene; this.camera = camera; this.input = input; this.audio = audio; this.getApp = getApp;
    this.points = []; this.hover = null; this.active = null; this.dwell = {};
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.011, 0.016, 32), new THREE.MeshBasicMaterial({ color: 0x5cc8ff, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    this.marker.renderOrder = 39; this.marker.visible = false; scene.add(this.marker);
    this.label = sprite(512, 72, 0.13); scene.add(this.label);
    this.bubble = sprite(768, 230, 0.26); scene.add(this.bubble);
    this.bubbleUntil = 0; this.mouse = null; this.time = 0;
    input.onSqueeze = (p, down) => (down ? this._startFor(p) : this._release('ctrl', p));
    input.onDesktopDown = () => this._startMouse();
    input.onDesktopUp = () => this._release('mouse');
  }

  get enabled() { const a = this.getApp(); return !!(a.patient && a.patient.b && a.session && a.state === 'running' && !a.session.ended && !a.modal); }

  // ------------------------------------------------------------------ probes
  _probe(p) {
    if (!p.source) return null;
    if (p.source.hand && p.hand && p.hand.joints && p.hand.joints['index-finger-tip']) {
      const j = p.hand.joints['index-finger-tip']; if (!j.visible && j.visible !== undefined) return null;
      return { pos: j.getWorldPosition(new THREE.Vector3()), hand: true };
    }
    if (!p.grip) return null;
    const q = p.grip.getWorldQuaternion(new THREE.Quaternion());
    return { pos: p.grip.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.01, -0.035).applyQuaternion(q)), hand: false };
  }
  _nearest(pos, range) {
    let best = null, bd = range;
    for (const pt of this.points) { const d = pt.pos.distanceTo(pos); if (d < bd) { bd = d; best = pt; } }
    return best;
  }
  _nearestScreen() {
    const m = this.input.mouse, el = this.input.dom; if (!m || m.x < -2) return null;
    const W = el.clientWidth, H = el.clientHeight, cam = this.camera.getWorldPosition(new THREE.Vector3());
    let best = null, bd = RANGE_PX;
    for (const pt of this.points) {
      if (pt.pos.distanceTo(cam) > 2.2) continue;
      const v = pt.pos.clone().project(this.camera); if (v.z > 1) continue;
      const d = Math.hypot((v.x - m.x) * W / 2, (v.y - m.y) * H / 2);
      if (d < bd) { bd = d; best = pt; }
    }
    return best;
  }

  _startFor(p) {
    if (!this.enabled) return false;
    const pr = this._probe(p); if (!pr) return false;
    const pt = this._nearest(pr.pos, RANGE_CTRL); if (!pt) return false;
    this._begin(pt, 'ctrl', p); return true;
  }
  _startMouse() {
    if (!this.enabled || this.input.renderer.xr.isPresenting) return false;
    const pt = this._nearestScreen(); if (!pt) return false;
    this._begin(pt, 'mouse', null); return true;
  }
  _begin(pt, by, p) {
    const app = this.getApp();
    this.active = { id: pt.id, kind: pt.kind, by, p, t0: this.time, nextBeat: this.time + 0.35, nextBreath: this.time + 0.2, done: false, pressed: true, blanch: 0 };
    app.patient.lookAt(pt.pos, 2.5);
    if (pt.kind === 'skin' || pt.kind === 'crt') this._tick(p, 0.25, 30);
    this._showLabel(pt, true);
  }
  _release(by, p) {
    const A = this.active; if (!A || A.by !== by || (p && A.p !== p)) return false;
    if (A.kind === 'crt' && !A.refilling) {
      const held = this.time - A.t0;
      if (held >= 1.5) { A.refilling = true; A.releasedAt = this.time; A.pressed = false; return true; }
      this._say([t('palp.crtHint')], t('palp.crt'));
    }
    this.active = null; return true;
  }

  // ------------------------------------------------------------------ feedback
  _tick(p, intensity, ms) {
    if (p && this.input.pulse(p, intensity, ms)) return;
    const ctx = this.audio && this.audio.ctx; if (!ctx || ctx.state !== 'running') return;
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 62;
    const t0 = ctx.currentTime; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.09 * intensity + 0.02, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t0 + ms / 1000 + 0.05);
    o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + ms / 1000 + 0.08);
  }
  _showLabel(pt, active) {
    const name = t('palp.' + pt.kind) + (pt.side ? ` (${t(pt.side === 'L' ? 'palp.left' : 'palp.right')})` : '');
    const key = `${pt.id}|${active}|${name}`;
    if (this.label.userData.key !== key) {
      const { ctx, canvas, tex } = this.label.userData;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = 'bold 34px "Segoe UI", Roboto, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = Math.min(canvas.width - 8, ctx.measureText(name).width + 44);
      ctx.fillStyle = active ? 'rgba(47,155,232,0.95)' : 'rgba(15,23,32,0.85)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect((canvas.width - w) / 2, 6, w, 60, 30) : ctx.rect((canvas.width - w) / 2, 6, w, 60); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillText(name, canvas.width / 2, 37);
      tex.needsUpdate = true; this.label.userData.key = key;
    }
    this.label.visible = true;
  }
  _say(lines, title) {
    drawBubble(this.bubble, lines, { title });
    this.bubble.visible = true; this.bubbleUntil = this.time + 7;
    this.bubbleAt = (this.active && this.points.find((p) => p.id === this.active.id)?.pos.clone()) || this.marker.position.clone();
  }

  // ------------------------------------------------------------------ clinical content
  _finding(kind) {
    const app = this.getApp(), S = app.session, v = S.v, sg = app.patient.signs || {}, L = (k, o) => t('palp.' + k, o);
    const hr = Math.round(v.hr / 2) * 2, sbp = v.sbp;
    if (kind === 'radial' || kind === 'carotid') {
      const str = kind === 'radial' ? clamp01((sbp - 65) / 55) : clamp01((sbp - 40) / 50);
      const vol = str < 0.15 ? L('volFaint') : str < 0.45 ? L('volWeak') : sbp > 155 ? L('volBounding') : L('volGood');
      const pace = v.hr > 100 ? L('fast') : v.hr < 50 ? L('slow') : L('normalRate');
      const rhythm = (sg.ectopy || 0) > 0.3 ? L('irregular') : L('regular');
      const lines = [L('pulseLine', { hr, pace, rhythm, vol })];
      if (kind === 'radial') lines.push((sbp < 95 || (sg.mottle || 0) > 0.3 || (sg.sweat || 0) > 0.6) ? L('handsCool') : L('handsWarm'));
      return lines;
    }
    if (kind === 'skin') {
      const tp = v.temp >= 38 ? L('hot') : v.temp >= 37.5 ? L('warmish') : v.temp < 36 ? L('cold') : L('warm');
      const bits = [tp];
      if ((sg.sweat || 0) > 0.5) bits.push(L('sweaty'));
      if ((sg.flush || 0) > 0.35) bits.push(L('flushed'));
      if ((sg.pallor || 0) > 0.4) bits.push(L('pale'));
      if ((sg.hives || 0) > 0.3) bits.push(L('hives'));
      return [L('skinLine', { what: bits.join(', ') })];
    }
    if (kind === 'chest') {
      const rr = Math.round(v.rr), bits = [];
      if (v.rr > 24) bits.push(L('rapidShallow')); else if (v.rr < 10) bits.push(L('slowShallow')); else bits.push(L('normalDepth'));
      if ((sg.obstructive || sg.wheeze || 0) > 0.35) bits.push(L('prolongedExp'));
      if ((sg.distress || 0) > 0.45 || v.rr > 28) bits.push(L('accessory'));
      bits.push(S.sc.id === 'sepsis' ? L('reducedRight') : L('equal'));
      return [L('chestLine', { rr, what: bits.join(', ') })];
    }
    return [];
  }
  crtSeconds() {
    const app = this.getApp(), v = app.session.v, sg = app.patient.signs || {};
    let c = 1.5 + Math.max(0, 100 - v.sbp) / 14 + (sg.mottle || 0) * 2 + Math.max(0, (v.lactate || 1) - 2) * 0.35;
    if ((sg.flush || 0) > 0.5 && v.sbp > 90) c -= 0.3;
    return Math.max(1, Math.min(6.5, c));
  }

  // ------------------------------------------------------------------ frame
  update(dt) {
    this.time += dt;
    const app = this.getApp();
    if (this.bubble.visible) {
      if (this.time > this.bubbleUntil) this.bubble.visible = false;
      else if (this.bubbleAt) { const cam = this.camera.getWorldPosition(new THREE.Vector3()); this.bubble.position.copy(this.bubbleAt).lerp(cam, 0.28).add(new THREE.Vector3(0, 0.09, 0)); }
    }
    if (!this.enabled) { this.marker.visible = false; this.label.visible = false; if (this.active) { app.patient && app.patient.blanch(null, 0); this.active = null; } return; }
    this.points = app.patient.palpationPoints();
    const xr = this.input.renderer.xr.isPresenting;
    const A = this.active;

    // hover + hand-tracking dwell
    let hov = null;
    if (xr) {
      for (const p of this.input.pointers) {
        const pr = this._probe(p); if (!pr) continue;
        const pt = this._nearest(pr.pos, pr.hand ? RANGE_HAND : RANGE_CTRL);
        if (pt && (!hov || pt.pos.distanceTo(pr.pos) < hov.d)) hov = { pt, d: pt.pos.distanceTo(pr.pos) };
        if (pr.hand) {
          const k = p.i;
          if (pt && (!A || A.by !== 'hand')) { this.dwell[k] = (this.dwell[k] || 0) + dt; if (this.dwell[k] > 0.35) { this._begin(pt, 'hand', p); this.dwell[k] = 0; } }
          else if (!pt) this.dwell[k] = 0;
          if (A && A.by === 'hand' && A.p === p) { const cur = this.points.find((x) => x.id === A.id); if (!cur || cur.pos.distanceTo(pr.pos) > 0.06) this._release('hand', p); }
        } else if (A && A.by === 'ctrl' && A.p === p && !A.refilling) {
          const cur = this.points.find((x) => x.id === A.id); if (!cur || cur.pos.distanceTo(pr.pos) > 0.14) this._release('ctrl', p);
        }
      }
    } else if (!this.input.palpating) {
      const pt = this._nearestScreen(); if (pt) hov = { pt };
    }
    const cur = this.active ? this.points.find((x) => x.id === this.active.id) : hov && hov.pt;
    if (cur) {
      this.marker.visible = true; this.marker.position.copy(cur.pos);
      this.marker.quaternion.copy(this.camera.getWorldQuaternion(new THREE.Quaternion()));
      const base = this.active ? 1.15 : 1;
      this.marker.scale.setScalar(base + (this.markerPop || 0)); this.markerPop = Math.max(0, (this.markerPop || 0) - dt * 3);
      this.marker.material.color.set(this.active ? 0x33b36b : 0x5cc8ff);
      this.label.position.copy(cur.pos).add(new THREE.Vector3(0, 0.045, 0)); this._showLabel(cur, !!this.active);
    } else { this.marker.visible = false; this.label.visible = false; }

    if (!this.active) return;
    this._run(dt, cur);
  }

  _run(dt, pt) {
    const app = this.getApp(), S = app.session, v = S.v, A = this.active, held = this.time - A.t0;
    if (!pt) { this.active = null; app.patient.blanch(null, 0); return; }
    if (A.kind === 'radial' || A.kind === 'carotid') {
      if (this.time >= A.nextBeat) {
        const str = A.kind === 'radial' ? clamp01((v.sbp - 65) / 55) : clamp01((v.sbp - 40) / 50);
        if (str > 0.04) { this._tick(A.p, 0.15 + str * 0.75, 45); this.markerPop = 0.35 * (0.3 + str); }
        A.nextBeat = this.time + (60 / Math.max(30, v.hr)) * (1 + (Math.random() - 0.5) * 0.04);
      }
    } else if (A.kind === 'chest') {
      if (this.time >= A.nextBreath) {
        const per = 60 / Math.max(6, v.rr);
        this._tick(A.p, v.rr > 26 ? 0.35 : 0.22, Math.min(700, per * 380)); this.markerPop = 0.4;
        A.nextBreath = this.time + per;
      }
    } else if (A.kind === 'crt') {
      if (!A.refilling) { A.blanch = Math.min(1, A.blanch + dt * 2.2); app.patient.blanch(pt.pos, A.blanch); }
      else {
        const crt = A.crt || (A.crt = this.crtSeconds());
        const k = (this.time - A.releasedAt) / crt;
        app.patient.blanch(pt.pos, Math.max(0, 1 - Math.pow(Math.min(1, k), 1.4)));
        if (k >= 1 && !A.done) {
          A.done = true; this._tick(A.p, 0.3, 30);
          const s = Math.round(crt * 2) / 2;
          const text = t('palp.crtLine', { s: num(s, 1), how: s > 2 ? t('palp.prolonged') : t('palp.normal') });
          this._say([text], t('palp.crt')); S.palpation('crt', `${t('palp.crt')}: ${text}`);
          app.patient.blanch(null, 0); this.active = null;
        }
        return;
      }
    }
    const need = NEED[A.kind];
    if (need && held >= need && !A.done) {
      A.done = true;
      const lines = this._finding(A.kind);
      const title = t('palp.' + A.kind);
      this._say(lines, title);
      const kind = A.kind === 'skin' ? 'skin' : A.kind;
      S.palpation(kind, `${title}: ${lines.join(' ')}`);
      if (A.kind === 'skin') this.active = null;
    }
  }
}
