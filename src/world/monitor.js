// Bedside multiparameter monitor rendered to a canvas texture.
// Sweep-style ECG (lead II), SpO2 plethysmograph and impedance respiration,
// numerics, NIBP cycling and IEC 60601-1-8 style alarm priorities.
import * as THREE from 'three';
import { t } from '../i18n/i18n.js';

const W = 1024, H = 640, WAVE_W = 690, SWEEP = 170; // px per second
const gauss = (x, c, s) => Math.exp(-((x - c) ** 2) / (2 * s * s));

export class PatientMonitor {
  constructor(screenMesh, audio, opts = {}) {
    this.fps = opts.fps || 24;
    // drawn in 1024x640 logical units onto a 768x480 canvas (lighter texture uploads on standalone headsets)
    this.canvas = document.createElement('canvas'); this.canvas.width = 768; this.canvas.height = 480;
    this.ctx = this.canvas.getContext('2d'); this.ctx.setTransform(0.75, 0, 0, 0.75, 0, 0);
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.material = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this.screen = screenMesh; this.screen.material = this.material;
    this.audio = audio;
    this.reset();
  }

  reset() {
    this.attached = false; this.x = 0; this.beatT = 0; this.rr = 0.75; this.last = { ecg: 0, pleth: 0, resp: 0 };
    this.lastY = null; this.nibp = null; this.nibpState = null; this.nibpTimer = 0; this.silencedUntil = -1;
    this.disp = { hr: null, spo2: null, rr: null }; this.dispTimer = 0; this.alarm = null; this.alarmTimer = 0;
    this.ectopic = false; this.nsvt = 0; this.clockTime = 0; this.drawTimer = 0; this.temp = null;
    this._drawStandby();
  }

  attach(now) { this.attached = true; this.x = 0; this.ctx.fillStyle = '#000'; this.ctx.fillRect(0, 0, W, H); this.cycleNibp(now); }
  cycleNibp() { if (!this.attached) return; this.nibpState = { t: 0, dur: 22 }; }
  silence(simT) { this.silencedUntil = simT + 120; }

  _ecg(tau, v) {
    // tau: seconds since beat onset
    if (this.ectopic) return -0.35 * gauss(tau, 0.15, 0.035) + 1.15 * gauss(tau, 0.21, 0.045) - 0.45 * gauss(tau, 0.42, 0.07);
    const st = (v.st || 0) * 0.12;
    const stSeg = st * THREE.MathUtils.smoothstep(tau, 0.215, 0.24) * (1 - THREE.MathUtils.smoothstep(tau, 0.33, 0.42));
    return 0.12 * gauss(tau, 0.08, 0.022) - 0.08 * gauss(tau, 0.17, 0.008) + 1.15 * gauss(tau, 0.19, 0.009)
      - 0.3 * gauss(tau, 0.205, 0.009) + stSeg + (0.28 + st * 0.6) * gauss(tau, 0.37, 0.05);
  }

  update(dt, S, patientBreath) {
    this.clockTime += dt;
    this.drawTimer += dt;
    if (!this.attached) { if (this.drawTimer > 1) { this.drawTimer = 0; this._drawStandby(); } return; }
    const v = S.v, f = S.flags;
    const ctx = this.ctx;
    // ---- waveform synthesis at 250 Hz, sweep drawing
    const steps = Math.max(1, Math.round(dt * 250));
    const h = dt / steps;
    const rows = { ecg: { y: 175, g: 70, col: '#20ff6a' }, pleth: { y: 330, g: 55, col: '#36d6ff' }, resp: { y: 470, g: 40, col: '#ffe94a' } };
    const perf = THREE.MathUtils.clamp((v.sbp - 45) / 70, 0.15, 1);
    const rigorNoise = (S.sc.signs(S, v).rigor || 0) * 0.08;
    if (f.nsvt && !this._nsvtDone) { this._nsvtDone = true; this.nsvt = 6; }
    for (let i = 0; i < steps; i++) {
      this.beatT += h;
      if (this.beatT >= this.rr) {
        this.beatT -= this.rr;
        const ect = S.sc.signs(S, v).ectopy || 0;
        if (this.nsvt > 0) { this.ectopic = true; this.nsvt--; this.rr = 0.36; }
        else {
          this.ectopic = Math.random() < ect * 0.25;
          const base = 60 / Math.max(30, v.hr);
          this.rr = this.ectopic ? base * 0.7 : base * (1 + (Math.random() - 0.5) * 0.04);
        }
        this._beeped = false;
      }
      if (!this._beeped && this.beatT > 0.19) { this._beeped = true; this.audio && this.audio.qrsBeep(v.spo2); }
      const ecg = this._ecg(this.beatT, v) + Math.sin(this.clockTime * 1.7) * 0.03 + (Math.random() - 0.5) * (0.02 + rigorNoise);
      const tp = (this.beatT - 0.22) / this.rr, ph = ((tp % 1) + 1) % 1;
      const pl = (ph < 0.16 ? Math.sin((ph / 0.16) * Math.PI / 2) : Math.exp(-3.2 * (ph - 0.16)) + 0.12 * gauss(ph, 0.38, 0.04)) * (this.ectopic ? 0.5 : 1) * perf;
      const resp = patientBreath ?? 0.5;
      const xNew = this.x + SWEEP * h;
      for (const [k, r] of Object.entries(rows)) {
        const val = k === 'ecg' ? ecg : k === 'pleth' ? pl : resp;
        const y0 = r.y - this.last[k] * r.g, y1 = r.y - val * r.g;
        if (this.x > 0) { ctx.strokeStyle = r.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(this.x, y0); ctx.lineTo(Math.min(xNew, WAVE_W), y1); ctx.stroke(); }
        this.last[k] = val;
      }
      this.x = xNew;
      // erase bar
      ctx.fillStyle = '#000'; ctx.fillRect(this.x + 1, 56, 18, 480);
      if (this.x >= WAVE_W) { this.x = 0; ctx.fillStyle = '#000'; ctx.fillRect(0, 56, 20, 480); }
    }

    // ---- NIBP
    if (this.nibpState) {
      this.nibpState.t += dt;
      if (this.nibpState.t >= this.nibpState.dur) { this.nibp = { sbp: Math.round(v.sbp), dbp: Math.round(v.dbp), t: S.t, clock: new Date() }; this.nibpState = null; this.nibpTimer = 300; }
    } else if (this.nibp) { this.nibpTimer -= dt * (S.opts.speed || 1); if (this.nibpTimer <= 0) this.cycleNibp(); }

    // ---- numerics (averaged / updated every 2 s like a real monitor)
    this.dispTimer -= dt;
    if (this.dispTimer <= 0) { this.dispTimer = 2; this.disp.hr = Math.round(v.hr); this.disp.spo2 = Math.round(v.spo2); this.disp.rr = Math.round(v.rr); this.disp.perf = perf; }
    this._alarms(S);
    if (this.drawTimer > 1 / this.fps) { this.drawTimer = 0; this._drawChrome(S); this.tex.needsUpdate = true; }
  }

  _alarms(S) {
    if (S.ended || !S.running) { this.alarm = null; this.audio && this.audio.alarm(null); return; }
    const d = this.disp; let a = null;
    if (this.nsvt > 0 || (S.flags.nsvt && S.t - (S._nsvtT ??= S.t) < 8)) a = { level: 'high', text: t('al.vt') };
    else if (d.spo2 != null && d.spo2 < 85) a = { level: 'high', text: t('al.spo2H') };
    else if (d.hr != null && (d.hr > 150 || d.hr < 40)) a = { level: 'high', text: d.hr > 150 ? t('al.hrH') : t('al.hrL') };
    else if (this.nibp && this.nibp.sbp < 80) a = { level: 'high', text: t('al.nbpH') };
    else if (d.spo2 != null && d.spo2 < 90) a = { level: 'medium', text: t('al.spo2M') };
    else if (this.nibp && this.nibp.sbp < 90) a = { level: 'medium', text: t('al.nbpM') };
    else if (d.hr != null && d.hr > 130) a = { level: 'medium', text: t('al.hrM') };
    else if (d.rr != null && (d.rr > 30 || d.rr < 8)) a = { level: 'medium', text: d.rr > 30 ? t('al.rrH') : t('al.rrL') };
    this.alarm = a;
    const silenced = S.t < this.silencedUntil;
    this.alarmTimer -= 1 / 60;
    if (a && !silenced && this.audio) this.audio.alarm(a.level);
    else this.audio && this.audio.alarm(null);
  }

  _drawChrome(S) {
    const ctx = this.ctx, d = this.disp, flash = Math.floor(this.clockTime * 2) % 2 === 0;
    // header
    ctx.fillStyle = '#10151c'; ctx.fillRect(0, 0, W, 54);
    ctx.font = 'bold 26px Arial'; ctx.fillStyle = '#c7d0dc'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillText(`${t('mon.bed')}  ${S.pname().toUpperCase()}`, 14, 27);
    ctx.textAlign = 'right'; const now = new Date(); ctx.fillText(`${t('mon.adult')}  ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, W - 14, 27);
    if (this.alarm) {
      const bg = this.alarm.level === 'high' ? '#d0021b' : '#f5c400';
      ctx.fillStyle = flash || this.alarm.level === 'medium' ? bg : '#3a0008';
      ctx.fillRect(380, 4, 300, 46);
      ctx.fillStyle = this.alarm.level === 'high' ? '#fff' : '#111'; ctx.textAlign = 'center'; ctx.font = 'bold 28px Arial';
      ctx.fillText(this.alarm.text + (S.t < this.silencedUntil ? '  🔕' : ''), 530, 27);
    }
    // wave labels
    ctx.textAlign = 'left'; ctx.font = 'bold 22px Arial';
    ctx.fillStyle = '#20ff6a'; ctx.fillRect(0, 56, 120, 26); ctx.fillStyle = '#000'; ctx.fillText('II  x1', 8, 69);
    ctx.fillStyle = '#36d6ff'; ctx.fillRect(0, 252, 70, 26); ctx.fillStyle = '#000'; ctx.fillText('Pleth', 6, 265);
    ctx.fillStyle = '#ffe94a'; ctx.fillRect(0, 400, 70, 26); ctx.fillStyle = '#000'; ctx.fillText('Resp', 6, 413);
    // numerics panel
    ctx.fillStyle = '#000'; ctx.fillRect(WAVE_W + 4, 56, W - WAVE_W - 4, H - 56);
    ctx.strokeStyle = '#26303b'; ctx.lineWidth = 2;
    for (const y of [200, 340, 470]) { ctx.beginPath(); ctx.moveTo(WAVE_W + 10, y); ctx.lineTo(W - 10, y); ctx.stroke(); }
    const num = (label, val, unit, x, y, col, size = 110) => {
      ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.font = 'bold 22px Arial'; ctx.fillText(label, x, y - 50);
      ctx.font = `bold ${size}px Arial`; ctx.textAlign = 'right'; ctx.fillText(val, W - 22, y + 20);
      ctx.font = '20px Arial'; ctx.textAlign = 'left'; ctx.fillText(unit, x, y + 50);
    };
    num(t('mon.hr'), d.hr ?? '-?-', 'bpm', WAVE_W + 18, 128, '#20ff6a');
    num('SpO₂', d.spo2 ?? '-?-', '%', WAVE_W + 18, 270, '#36d6ff');
    // perfusion index bar
    ctx.fillStyle = '#36d6ff'; for (let i = 0; i < 8; i++) if (i < (d.perf || 0) * 8) ctx.fillRect(WAVE_W + 18 + i * 10, 318, 7, 10);
    num(t('mon.rr'), d.rr ?? '-?-', t('mon.rr') === 'FR' ? 'atti/min' : 'rpm', WAVE_W + 18, 405, '#ffe94a', 80);
    // NIBP
    ctx.fillStyle = '#f2f2f2'; ctx.textAlign = 'left'; ctx.font = 'bold 22px Arial'; ctx.fillText(t('mon.nbp'), WAVE_W + 18, 500);
    if (this.nibpState) { ctx.font = 'bold 36px Arial'; ctx.fillText(t('mon.inflating', { v: Math.round(160 + Math.sin(this.nibpState.t) * 20) }), WAVE_W + 18, 560); }
    else if (this.nibp) {
      ctx.font = 'bold 64px Arial'; ctx.fillStyle = this.nibp.sbp < 90 ? '#ffd400' : '#f2f2f2';
      ctx.fillText(`${this.nibp.sbp}/${this.nibp.dbp}`, WAVE_W + 18, 560);
      ctx.font = '22px Arial'; ctx.fillStyle = '#9aa7b5';
      const map = Math.round((this.nibp.sbp + 2 * this.nibp.dbp) / 3);
      const c = this.nibp.clock; ctx.fillText(`(${map})   ${String(c.getHours()).padStart(2, '0')}:${String(c.getMinutes()).padStart(2, '0')}  ${t('mon.auto')}`, WAVE_W + 18, 605);
    } else { ctx.font = 'bold 54px Arial'; ctx.fillText('-?-/-?-', WAVE_W + 18, 560); }
    // bottom strip under waves
    ctx.fillStyle = '#0b0f14'; ctx.fillRect(0, 540, WAVE_W, H - 540);
    ctx.fillStyle = '#9aa7b5'; ctx.font = '20px Arial'; ctx.textAlign = 'left';
    ctx.fillText(`ST-II ${((S.v.st || 0) * -0.4).toFixed(1)} mm     PVC ${Math.round((S.sc.signs(S, S.v).ectopy || 0) * 20)}/min     ${S.flags.o2 ? 'O₂ ' + (S.flags.o2 === 'nrb' ? '15 L/min' : '3 L/min') : t('mon.roomAir')}`, 14, 572);
    ctx.fillText(S.t < this.silencedUntil ? t('mon.paused', { s: Math.ceil(this.silencedUntil - S.t) }) : t('mon.alarmsOn'), 14, 610);
  }

  _drawStandby() {
    const ctx = this.ctx;
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#10151c'; ctx.fillRect(0, 0, W, 54);
    ctx.fillStyle = '#7f8b99'; ctx.font = 'bold 26px Arial'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(`${t('mon.bed')}   ---`, 14, 27);
    ctx.textAlign = 'center'; ctx.font = 'bold 54px Arial'; ctx.fillStyle = '#5f6b78'; ctx.fillText(t('mon.standby'), W / 2, H / 2 - 20);
    ctx.font = '26px Arial'; ctx.fillText(t('mon.noPatient'), W / 2, H / 2 + 36);
    const now = new Date(); ctx.textAlign = 'right'; ctx.fillStyle = '#7f8b99'; ctx.fillText(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, W - 14, 27);
    this.tex.needsUpdate = true;
  }
}
