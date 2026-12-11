// Procedural spatial audio (Web Audio via three.js PositionalAudio).
// Monitor QRS tone whose pitch falls with SpO2 (as on real pulse oximeters),
// alarm tone patterns by priority, patient breath sounds (wheeze, stridor,
// crackles, laboured breathing), cough, oxygen flow hiss and ED ambience.
import * as THREE from 'three';

export class AudioEngine {
  constructor(camera) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;
    this.enabled = false; this.volume = 1;
    this.alarmLevel = null; this.alarmTimer = 0;
    this.prevBreath = 0; this.crackleTimer = 0;
  }

  start() {
    if (this.enabled) return;
    this.ctx.resume();
    this.enabled = true;
    const c = this.ctx;
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brown = c.createBuffer(1, len, c.sampleRate);
    const b = this.brown.getChannelData(0); let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this._buildAmbient();
    if (this.patientObj) this._buildBreath();
    if (this.wallObj) this._buildHiss();
  }

  _positional(obj, ref = 1, roll = 1.2) {
    const pa = new THREE.PositionalAudio(this.listener);
    const g = this.ctx.createGain();
    pa.setNodeSource(g); pa.setRefDistance(ref); pa.setRolloffFactor(roll); pa.setDistanceModel('inverse');
    obj.add(pa);
    return g;
  }
  _loop(buffer, dest, gain = 1) { const s = this.ctx.createBufferSource(); s.buffer = buffer; s.loop = true; const g = this.ctx.createGain(); g.gain.value = gain; s.connect(g).connect(dest); s.start(); return g; }

  attachMonitor(obj) { this.monitorObj = obj; }
  attachPatient(obj) { this.patientObj = obj; if (this.enabled && !this.breath) this._buildBreath(); }
  attachWall(obj) { this.wallObj = obj; if (this.enabled && !this.hiss) this._buildHiss(); }

  _mon() { if (!this.monOut && this.monitorObj) this.monOut = this._positional(this.monitorObj, 0.8); return this.monOut; }

  _tone(freq, t0, dur, gain, type = 'sine', dest = this._mon()) {
    if (!dest) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain * this.volume, t0 + 0.01);
    g.gain.setValueAtTime(gain * this.volume, t0 + dur - 0.02); g.gain.linearRampToValueAtTime(0, t0 + dur);
    o.connect(g).connect(dest); o.start(t0); o.stop(t0 + dur + 0.02);
  }

  qrsBeep(spo2) {
    if (!this.enabled) return;
    const f = 380 + Math.max(0, Math.min(100, spo2) - 70) * 15; // 100% ≈ 830 Hz, 85% ≈ 605 Hz
    this._tone(f, this.ctx.currentTime + 0.005, 0.085, 0.12, 'sine');
  }

  alarm(level) { this.alarmLevel = level; }

  _alarmPattern(level) {
    const t = this.ctx.currentTime + 0.02;
    if (level === 'high') {
      // IEC 60601-1-8 style high priority: 10 pulses (3 + 2, repeated)
      const notes = [523, 659, 784, 1047, 1319];
      const seq = [0, 1, 2, -1, 3, 4, -1, -1, 0, 1, 2, -1, 3, 4];
      seq.forEach((n, i) => { if (n >= 0) this._tone(notes[n], t + i * 0.12, 0.1, 0.16, 'square'); });
      return 5.5;
    }
    [523, 659, 784].forEach((f, i) => this._tone(f, t + i * 0.22, 0.18, 0.12, 'triangle'));
    return 8;
  }

  _buildAmbient() {
    const out = this.ctx.createGain(); out.gain.value = 0.05 * this.volume; out.connect(this.listener.getInput());
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.connect(out);
    this._loop(this.brown, lp, 1);
    this.ambientOut = out;
    this.distantTimer = 4;
  }

  _buildBreath() {
    const c = this.ctx, dest = this._positional(this.patientObj, 0.45, 1.6);
    // airflow noise
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    this.flowGain = c.createGain(); this.flowGain.gain.value = 0;
    this._loop(this.noise, bp, 1); bp.connect(this.flowGain).connect(dest);
    // wheeze: a few musical partials with slow vibrato
    this.wheezeGain = c.createGain(); this.wheezeGain.gain.value = 0; this.wheezeGain.connect(dest);
    for (const [f, a] of [[430, 0.5], [610, 0.35], [820, 0.25]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const lfo = c.createOscillator(); lfo.frequency.value = 3 + Math.random() * 2; const lg = c.createGain(); lg.gain.value = f * 0.02; lfo.connect(lg).connect(o.frequency); lfo.start();
      const g = c.createGain(); g.gain.value = a; o.connect(g).connect(this.wheezeGain); o.start();
    }
    // stridor: harsh high-pitched inspiratory sound
    this.stridorGain = c.createGain(); this.stridorGain.gain.value = 0; this.stridorGain.connect(dest);
    const so = c.createOscillator(); so.type = 'sawtooth'; so.frequency.value = 760;
    const sbp = c.createBiquadFilter(); sbp.type = 'bandpass'; sbp.frequency.value = 1100; sbp.Q.value = 2.5;
    so.connect(sbp).connect(this.stridorGain); so.start();
    this.breathDest = dest;
    this.breath = true;
  }

  _buildHiss() {
    const c = this.ctx, dest = this._positional(this.wallObj, 0.4, 1.8);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
    this.hissGain = c.createGain(); this.hissGain.gain.value = 0;
    this._loop(this.noise, hp, 1); hp.connect(this.hissGain).connect(dest);
    this.hiss = true;
  }

  voiceDest() { return this.breathDest || this.listener.getInput(); }

  setOxygen(device) { if (!this.hissGain) return; const g = device === 'nrb' ? 0.05 : device === 'neb' ? 0.07 : device === 'nc' ? 0.025 : 0; this.hissGain.gain.setTargetAtTime(g * this.volume, this.ctx.currentTime, 0.3); }

  cough() {
    if (!this.enabled || !this.breathDest) return;
    const c = this.ctx, t = c.currentTime + 0.05;
    for (let k = 0; k < 2; k++) {
      const s = c.createBufferSource(); s.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500 + k * 150; f.Q.value = 0.9;
      const g = c.createGain(); const t0 = t + k * 0.28;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.9 * this.volume, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      s.connect(f).connect(g).connect(this.breathDest); s.start(t0, Math.random()); s.stop(t0 + 0.3);
    }
  }

  _crackle() {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const g = c.createGain(), t = c.currentTime;
    g.gain.setValueAtTime(0.25 * this.volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
    s.connect(hp).connect(g).connect(this.breathDest); s.start(t, Math.random() * 1.5); s.stop(t + 0.02);
  }

  update(dt, breath = 0.5, signs = {}) {
    if (!this.enabled) return;
    const now = this.ctx.currentTime;
    // alarms
    this.alarmTimer -= dt;
    if (this.alarmLevel && this.alarmTimer <= 0) this.alarmTimer = this._alarmPattern(this.alarmLevel);
    if (!this.alarmLevel) this.alarmTimer = Math.min(this.alarmTimer, 0.5);
    // distant department sounds
    this.distantTimer -= dt;
    if (this.distantTimer <= 0 && this.ambientOut) {
      this.distantTimer = 5 + Math.random() * 12;
      const f = [880, 988, 1175][Math.floor(Math.random() * 3)];
      for (let i = 0; i < (Math.random() < 0.5 ? 1 : 3); i++) this._tone(f, now + i * 0.3, 0.09, 0.025, 'sine', this.ambientOut);
    }
    if (!this.breath) return;
    const db = (breath - this.prevBreath) / Math.max(dt, 1e-3); this.prevBreath = breath;
    const insp = Math.max(0, db), exp = Math.max(0, -db);
    const distress = signs.distress || 0;
    this.flowGain.gain.setTargetAtTime(Math.min(0.5, (insp + exp) * (0.015 + distress * 0.06)) * this.volume, now, 0.05);
    this.wheezeGain.gain.setTargetAtTime(Math.min(0.12, exp * (signs.wheeze || 0) * 0.05) * this.volume, now, 0.06);
    this.stridorGain.gain.setTargetAtTime(Math.min(0.06, insp * (signs.stridor || 0) * 0.03) * this.volume, now, 0.05);
    if ((signs.crackles || 0) > 0 && insp > 0.5) { this.crackleTimer -= dt; if (this.crackleTimer <= 0) { this.crackleTimer = 0.04 + Math.random() * 0.12; this._crackle(); } }
  }

  mute(m) { this.volume = m ? 0 : 1; if (this.ambientOut) this.ambientOut.gain.value = 0.05 * this.volume; }
}
