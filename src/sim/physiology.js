// Lightweight physiology model.
// value = baseline + integrated drift (deterioration) + sum of treatment effects
//         + physiological noise.
// Each effect ramps in exponentially (tau), can be held, then wears off (decay).
// Drift can be scaled down by treatments (e.g. bronchodilators, adrenaline,
// antibiotics) so the patient stops deteriorating when managed correctly.

const LIMITS = {
  hr: [25, 200], sbp: [40, 230], dbp: [20, 140], rr: [4, 50], spo2: [60, 100], temp: [34, 42],
  glucose: [1.5, 30], pef: [50, 700], pain: [0, 10], lactate: [0.5, 15], st: [-3, 5],
};

export class Physiology {
  constructor(def) {
    this.base = { ...def.baseline };
    this.drift = { ...(def.drift || {}) };
    this.driftAcc = {};
    this.driftScale = {};
    this.effects = [];
    this.t = 0;
    this.noise = {};
    this.maxSpo2 = def.maxSpo2 ?? 99;
    for (const k of Object.keys(this.base)) { this.driftAcc[k] = 0; this.driftScale[k] = 1; this.noise[k] = 0; }
  }

  addEffect({ param, delta, tau = 60, delay = 0, hold = Infinity, decay = 300, tag = null }) {
    const e = { param, delta, tau, delay, hold, decay, tag, start: this.t, stop: Infinity };
    this.effects.push(e);
    return e;
  }

  // Stop effects with this tag; they fade out with a short decay (e.g. oxygen removed).
  stopTag(tag, decay = 25) {
    for (const e of this.effects) if (e.tag === tag && e.stop === Infinity) { e.stop = this.t; e.decay = decay; }
  }

  scaleDrift(params, scale) {
    for (const p of params) this.driftScale[p] = Math.min(this.driftScale[p] ?? 1, scale);
  }
  setDrift(param, perMin) { this.drift[param] = perMin; }

  _effectValue(e) {
    const t0 = e.start + e.delay;
    if (this.t < t0) return 0;
    let v = e.delta * (1 - Math.exp(-(this.t - t0) / e.tau));
    const off = Math.min(e.stop, t0 + e.hold);
    if (this.t > off) v *= Math.exp(-(this.t - off) / e.decay);
    return v;
  }

  update(dt) {
    this.t += dt;
    for (const [k, rate] of Object.entries(this.drift)) {
      if (this.driftAcc[k] === undefined) { this.driftAcc[k] = 0; this.driftScale[k] = 1; }
      this.driftAcc[k] += (rate / 60) * dt * (this.driftScale[k] ?? 1);
    }
    // slow random walk noise
    const amp = { hr: 1.5, sbp: 2, rr: 0.7, spo2: 0.5, temp: 0.03 };
    for (const [k, a] of Object.entries(amp)) {
      this.noise[k] = (this.noise[k] || 0) * Math.exp(-dt / 6) + (Math.random() - 0.5) * a * Math.sqrt(dt) * 0.9;
    }
    // prune fully decayed effects
    this.effects = this.effects.filter((e) => !(this.t > Math.min(e.stop, e.start + e.delay + e.hold) + e.decay * 6));
  }

  raw(param) {
    let v = (this.base[param] ?? 0) + (this.driftAcc[param] || 0);
    for (const e of this.effects) if (e.param === param) v += this._effectValue(e);
    return v;
  }

  get(param) {
    let v = this.raw(param) + (this.noise[param] || 0);
    const lim = LIMITS[param];
    if (param === 'spo2') v = Math.min(v, this.maxSpo2 + (this.noise.spo2 || 0) * 0.5);
    if (param === 'dbp') v = Math.min(v, this.get('sbp') - 18);
    if (lim) v = Math.max(lim[0], Math.min(lim[1], v));
    return v;
  }

  snapshot() {
    const o = {};
    for (const k of Object.keys(this.base)) o[k] = this.get(k);
    return o;
  }
}
