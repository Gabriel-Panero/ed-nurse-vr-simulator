// Runs one simulated patient encounter: the clock, physiology, nursing actions,
// findings, escalation, coaching hints and the objective debrief (bilingual).
import { Physiology } from './physiology.js';
import { news2 } from './news2.js';
import { ACTION, aLabel, aSub } from './actions.js';
import { t, tx, getLang, glucose, num } from '../i18n/i18n.js';

export const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Session {
  constructor(sc, hooks = {}, opts = {}) {
    this.sc = sc; this.hooks = hooks; this.opts = { coach: true, speed: 1, variant: 0, ...opts };
    this.variant = sc.avatars[this.opts.variant % sc.avatars.length];
    this.minutes = this.opts.minutes ?? sc.minutes;
    const dl = this.opts.deadlines || {};
    this.expected = sc.expected.map((e) => ({ ...e, by: dl[e.id] ?? e.by }));
    this.phys = new Physiology(sc);
    this.t = 0; this.running = true; this.ended = false; this.startedAt = new Date();
    this.lang = getLang();
    this.flags = { abcde: {}, asked: {}, acvpu: null, o2: null, monitor: false, iv: false, colleagueAsked: {}, colleagueQs: 0 };
    // trolley position ('sit' | 'semi' | 'flat'): set by the instructor at the start, changed by the nurse
    this.position = ['sit', 'semi', 'flat'].includes(this.opts.startPosition) ? this.opts.startPosition : (sc.startPosition || 'sit');
    this.positions = [{ t: 0, pos: this.position, by: 'start' }];
    this.log = []; this.actions = []; this.obsRecords = []; this.newsAttempts = []; this.trend = []; this.safety = [];
    this.escalations = []; this.hinted = {}; this.busy = null;
    this.v = this.phys.snapshot();
    this._trendTimer = 0;
    this.initialNews = this.newsNow().total;
    this._sample();
  }

  // ------------------------------------------------------------- helpers used by scenarios
  pname() { return tx(this.variant.name); }
  fname() { return this.pname().split(' ')[0]; }
  fill(s) { return String(s).replace(/\{name\}/g, this.pname()); }
  r(p) { return Math.round(this.v[p]); }
  acvpu() { return this.flags.acvpu || this.sc.acvpu || 'A'; }
  times(id) { return this.actions.filter((a) => a.id === id).map((a) => a.t); }
  first(id) { const a = this.actions.find((x) => x.id === id); return a ? a.t : null; }
  count(id) { return this.actions.filter((a) => a.id === id).length; }
  medTimes(id) { return this.times(id); }
  medCount(id) { return this.count(id); }
  firstMedTime() { const m = this.actions.find((a) => ACTION[a.id]?.tab === 'meds'); return m ? m.t : null; }
  allergyTime() { const ts = [this.first('id_check'), this.first('q_allergy')].filter((x) => x != null); return ts.length ? Math.min(...ts) : null; }
  adrenalineGiven() { return this.count('adrenaline') > 0; }
  obsKnown() { return this.obsRecords.length > 0 || (this.flags.monitor && this.flags.abcde.breathing != null); }
  abcdeComplete() { const a = this.flags.abcde; const ks = ['airway', 'breathing', 'circulation', 'disability', 'exposure']; return ks.every((k) => a[k] != null) ? Math.max(...ks.map((k) => a[k])) : null; }
  newsCorrect() { const c = this.newsAttempts.find((n) => n.correct); return c ? c.t : null; }
  newsNow() { return news2({ ...this.v, onO2: !!this.flags.o2, acvpu: this.acvpu() }); }

  // ------------------------------------------------------------- output channels
  _push(type, text) { const e = { t: this.t, type, text }; this.log.push(e); this.hooks.onLog && this.hooks.onLog(e); return e; }
  finding(text) { return this._push('finding', text); }
  event(text, kind = 'event') { return this._push(kind, text); }
  warn(text) { this.safety.push({ t: this.t, text }); return this._push('warn', text); }
  say(text, who = 'patient', key = null) { if (this.disposed) return; this._push(who === 'patient' ? 'patient' : 'staff', text); this.hooks.onSay && this.hooks.onSay(text, who, key); }
  cough(n) { this.hooks.onCough && this.hooks.onCough(n); }
  // a staging cue for the app (people arriving or leaving)
  cue(name) { if (!this.disposed) this.hooks.onCue && this.hooks.onCue(name); }
  devices() { this.hooks.onDevices && this.hooks.onDevices({ monitor: this.flags.monitor, o2: this.flags.nebUntil > this.t ? 'neb' : this.flags.o2, iv: this.flags.iv, fluids: !!this.flags.fluidsRunning, pads: !!this.flags.pads, undressed: this.flags.undressed != null }); }

  // ------------------------------------------------------------- actions
  canDo(id) {
    const a = ACTION[id]; if (!a) return { ok: false };
    if (a.only && !a.only.includes(this.sc.id)) return { ok: false };
    if (this.busy) return { ok: false, why: t('why.busy'), busy: true };
    if (id === 'handover_cath' && this.flags.cathTeam == null) return { ok: false, why: t('why.cathTeam') };
    if (id.startsWith('pos_') && this.position === id.slice(4)) return { ok: false, why: t('why.already') };
    // electrodes and pads go on bare skin: in a case with undressing, ask him to undress first
    if (this.sc.undress && ['monitor', 'ecg12', 'pads'].includes(id) && this.flags.undressed == null) return { ok: false, why: t('why.dressed') };
    if (id === 'undress' && this.flags.undressed != null) return { ok: false, why: t('why.undressed') };
    if (id === 'handover_cath' && this.flags.departed != null) return { ok: false, why: t('why.departed') };
    if (a.needs === 'iv' && !this.flags.iv) return { ok: false, why: t('why.iv') };
    if (a.needs === 'monitor' && !this.flags.monitor) return { ok: false, why: t('why.monitor') };
    if (id === 'news2' && !this.obsRecords.length) return { ok: false, why: t('why.obs') };
    return { ok: true };
  }

  perform(id, opts = {}) {
    if (opts.voice) return this._voiceAct(id);
    const chk = this.canDo(id);
    if (!chk.ok) { if (chk.why && !chk.busy) this.event(t('blocked', { label: aLabel(ACTION[id]), why: chk.why.toLowerCase() }), 'info'); return false; }
    const a = ACTION[id];
    this.actions.push({ id, t: this.t });
    this.busy = { id, label: aLabel(a), t0: this.t, dur: a.dur };
    if (a.tab === 'ask') this._ask(id);
    if (a.tab === 'meds' || id === 'fluids') this._medChecks(id);
    this.hooks.onAction && this.hooks.onAction(id, 'start', a.dur / (this.opts.speed || 1));
    return true;
  }

  // Something the nurse said to the AI patient that counts as this action (introducing
  // themselves, asking about allergies...). Recorded and credited without the scripted
  // question/answer and without making the nurse wait.
  _voiceAct(id) {
    const a = ACTION[id]; if (!a || this.ended) return false;
    if (this.actions.some((x) => x.id === id && x.voice)) return false;
    this.actions.push({ id, t: this.t, voice: true });
    if (a.tab === 'ask') { this.flags.asked[id] = this.t; if (id === 'q_allergy') this.flags.allergyKnown = true; }
    if (id === 'introduce') this.flags.introduced = this.t;
    this.hooks.onAction && this.hooks.onAction(id, 'voice', 0);
    return true;
  }

  // Findings from examining the patient by hand (pulse, skin, capillary refill, chest).
  // Pulse + capillary refill + skin together count as the C of ABCDE.
  palpation(kind, text) {
    if (this.ended) return;
    const P = (this.flags.palp ||= {});
    const first = P[kind] == null;
    P[kind] = this.t;
    this._push('finding', text);
    if (first) this.actions.push({ id: 'palp_' + kind, t: this.t, hands: true });
    const pulse = P.radial != null || P.carotid != null;
    if (pulse && P.crt != null && P.skin != null && this.flags.abcde.circulation == null && !this.busy) {
      this.flags.abcde.circulation = this.t;
      this.actions.push({ id: 'circulation', t: this.t, hands: true });
      this.event(t('s.palpC'), 'info');
    }
  }

  _answer(key) { let ans = this.sc.answers[key]; ans = tx(ans, this); return this.fill(ans); }

  _ask(id) {
    this._push('nurse', t('q.' + id));
    const key = id === 'q_reassure' ? 'reassure' : id;
    let ans = this._answer(key);
    if (['V', 'P', 'U'].includes(this.acvpu())) ans = t('s.mumble');
    this.flags.asked[id] = this.t;
    if (id === 'q_allergy') this.flags.allergyKnown = true;
    setTimeout(() => this.say(ans, 'patient', key), 900);
  }

  _medChecks(id) {
    const a = ACTION[id], f = this.flags, label = aLabel(a);
    if (!f.allergyKnown && a.rx !== 'emergency') this.warn(t('s.warnAllergy', { label }));
    if (a.rx === 'rx' && !f.prescribed) this.warn(t('s.warnRx', { label }));
    const m = this.sc.meds && this.sc.meds[id];
    if (m && m.harmful) this.warn(`${label}: ${tx(m.harmful)}`);
  }

  _complete(id) {
    const sc = this.sc, f = this.flags, a = ACTION[id];
    switch (id) {
      case 'hygiene': f.hygiene = this.t; this.finding(t('s.hygiene')); break;
      case 'introduce':
        this._push('nurse', t('s.intro', { first: this.fname() }));
        setTimeout(() => this.say(this._answer('id'), 'patient', 'id'), 900); f.introduced = this.t; break;
      case 'id_check': f.allergyKnown = true; this.finding(t('s.idband', { name: this.pname(), dob: sc.patient.dob, hosp: sc.patient.hospNo, band: t('band.' + sc.id) })); break;
      case 'look': case 'airway': case 'breathing': case 'circulation': case 'disability': case 'exposure':
        f.abcde[id] = this.t; this.finding(`${aLabel(a)}: ${tx(sc.findings[id], this)}`); break;
      case 'monitor': f.monitor = true; this.devices(); this.hooks.onMonitor && this.hooks.onMonitor('attach'); this.finding(t('s.monitor')); break;
      case 'nibp': this.hooks.onMonitor && this.hooks.onMonitor('nibp'); this.finding(t('s.nibp')); break;
      case 'silence': this.hooks.onMonitor && this.hooks.onMonitor('silence'); this.finding(t('s.silence')); break;
      case 'obs_set': {
        const o = { t: this.t, rr: this.r('rr'), spo2: this.r('spo2'), onO2: !!f.o2, sbp: this.r('sbp'), dbp: this.r('dbp'), hr: this.r('hr'), acvpu: this.acvpu(), temp: Math.round(this.v.temp * 10) / 10 };
        this.obsRecords.push(o);
        this.finding(t('s.obs', { rr: o.rr, spo2: o.spo2, o2: o.onO2 ? t('s.onO2') : t('s.onAir'), sbp: o.sbp, dbp: o.dbp, hr: o.hr, acvpu: o.acvpu, temp: num(o.temp) }));
        break;
      }
      case 'news2': this.hooks.onNewsQuiz && this.hooks.onNewsQuiz(this.obsRecords[this.obsRecords.length - 1]); break;
      case 'ecg12': f.ecg12 = this.t; this.finding(t('s.ecg')); this.hooks.onEcg && this.hooks.onEcg(); break;
      case 'bm': this.finding(t('s.bm', { v: glucose(this.v.glucose) })); break;
      case 'pef': this.finding(tx(sc.findings.pef, this)); break;
      case 'vbg': this.finding(tx(sc.findings.vbg, this)); break;
      case 'fluid_balance': this.finding(sc.id === 'sepsis' ? t('s.fbSepsis') : t('s.fb')); break;
      case 'q_feel': case 'q_onset': case 'q_pain': case 'q_history': case 'q_meds': case 'q_allergy': case 'q_reassure': break;
      case 'position': this.finding(sc.id === 'anaphylaxis' ? t('s.posAnaph') : t('s.pos')); break;
      case 'pos_sit': case 'pos_semi': case 'pos_flat': this.setPosition(id.slice(4), 'nurse'); break;
      case 'o2_nc': case 'o2_nrb': {
        const dev = id === 'o2_nc' ? 'nc' : 'nrb';
        if (this.v.spo2 >= 96 && !f.o2) { f.o2Unneeded = true; if (sc.id === 'stemi') this.warn(t('s.o2Unneeded')); }
        this.phys.stopTag('o2');
        this.phys.addEffect({ param: 'spo2', delta: sc.o2[dev], tau: 35, tag: 'o2' });
        f.o2 = dev; this.devices();
        this.finding(dev === 'nc' ? t('s.o2nc') : t('s.o2nrb'));
        break;
      }
      case 'o2_off':
        if (!f.o2) { this.finding(t('s.noO2')); break; }
        this.phys.stopTag('o2'); f.o2 = null; this.devices();
        if (this.v.spo2 < 94) this.warn(t('s.o2low', { v: this.r('spo2') })); else this.finding(t('s.o2off'));
        break;
      case 'iv': f.iv = true; this.devices(); this.finding(t('s.iv')); break;
      case 'cultures': f.cultures = this.t; this.finding(t('s.cultures')); break;
      case 'fluids': {
        f.fluidsRunning = this.t; this.hooks.onFluids && this.hooks.onFluids(true); this.devices();
        const msg = sc.fluids ? sc.fluids(this) : (this.phys.addEffect({ param: 'sbp', delta: 4, tau: 300 }), t('s.fluids'));
        this.finding(msg); break;
      }
      case 'pads': f.pads = this.t; this.devices(); this.finding(t('s.pads')); break;
      case 'undress': f.undressed = this.t; this.devices(); this.finding(t('s.undress')); if (this.sc.onUndress) this.sc.onUndress(this); break;
      case 'tryptase': this.finding(t('s.tryptase')); break;
      case 'call_doctor': this._escalate('doctor'); break;
      case 'call_nic': this._escalate('nic'); break;
      case 'call_2222': this._escalate('emergency'); break;
      case 'handover_cath': this._cathHandover(); break;
      default: if (a.tab === 'meds') this._giveMed(id);
    }
    this.hooks.onAction && this.hooks.onAction(id, 'complete', 0);
  }

  _giveMed(id) {
    const m = this.sc.meds && this.sc.meds[id];
    const a = ACTION[id];
    if (id === 'salbutamol' || id === 'ipratropium') { this.flags.nebUntil = this.t + 600; this.devices(); }
    if (!m) { this.finding(t('s.notIndicated', { label: aLabel(a), sub: aSub(a) })); this.flags.notIndicated = (this.flags.notIndicated || 0) + 1; return; }
    const msg = m.apply(this);
    this.finding(msg || t('s.given', { label: aLabel(a) }));
  }

  _escalate(kind) {
    const sbar = this.sbar();
    if (kind !== 'emergency') this._push('nurse', t('s.sbar', { x: `${sbar.S} ${sbar.B} ${sbar.A} ${sbar.R}` }));
    else this._push('nurse', t('s.call2222'));
    if (kind === 'emergency') this.flags.prescribed = true; // the arriving team can prescribe
    const res = this.sc.escalation[kind](this);
    this.escalations.push({ t: this.t, kind, quality: res.quality || 'ok', sbar });
    setTimeout(() => { this.say(res.text, 'staff'); }, 1200);
  }

  // Move the trolley backrest. The scenario decides what the new position does to him.
  setPosition(pos, by = 'nurse') {
    if (this.position === pos) return;
    this.position = pos; this.positions.push({ t: this.t, pos, by });
    this.hooks.onPosition && this.hooks.onPosition(pos);
    const r = this.sc.onPosition ? this.sc.onPosition(this, pos, by) : null;
    if (by === 'nurse') this.finding(r || t('s.pos_' + pos, { first: this.fname() }));
  }

  // The nurse hands the patient over to the receiving (cath lab) team, who may ask for what is missing.
  _cathHandover() {
    const h = this.sc.cathHandover(this);
    this._push('nurse', t('s.sbar', { x: h.text }));
    this.flags.cathHandoverQuality = h.quality;
    this.escalations.push({ t: this.t, kind: 'handover', quality: h.quality });
    setTimeout(() => {
      if (this.disposed) return;
      this.say(h.reply, 'staff');
      this.flags.departed = this.t;
      this.event(t('s.departed', { first: this.fname() }), 'event');
    }, 1200);
  }

  // A question to the colleague who handed over (before she leaves). Returns her answer.
  askColleague(id) {
    const c = this.sc.colleague; if (!c) return null;
    const q = c.questions.find((x) => x.id === id); if (!q) return null;
    this.flags.colleagueQs++;
    if (this.flags.colleagueAsked[id] == null) this.flags.colleagueAsked[id] = this.t;
    this._push('nurse', tx(q.q));
    const ans = this.fill(tx(q.a));
    this._push('staff', `${tx(c.name)}: "${ans}"`);
    return ans;
  }

  sbar() {
    const sc = this.sc, f = this.flags, p = sc.patient;
    const lastObs = this.obsRecords[this.obsRecords.length - 1];
    const lastNews = this.newsAttempts.filter((n) => n.correct).pop();
    const S = t('s.sbarS', { name: this.pname(), age: p.age, complaint: tx(p.complaint).toLowerCase() });
    const B = f.asked.q_history != null ? t('s.sbarB', { x: tx(sc.answers.q_history, this).replace(/\.\.\./g, ',') }) : t('s.sbarBNone');
    const A = lastObs ? t('s.sbarA', { rr: lastObs.rr, spo2: lastObs.spo2, o2: lastObs.onO2 ? t('s.onO2') : t('s.onAir'), sbp: lastObs.sbp, dbp: lastObs.dbp, hr: lastObs.hr, acvpu: lastObs.acvpu, temp: num(lastObs.temp), news: lastNews ? `. NEWS2 ${lastNews.value}` : '' })
      : (f.monitor ? t('s.sbarAMon', { hr: this.r('hr'), spo2: this.r('spo2') }) : t('s.sbarANone'));
    return { S, B, A, R: t('s.sbarR') };
  }

  answerNews(value, correctValue) {
    const correct = value === correctValue;
    this.newsAttempts.push({ t: this.t, value, correct, correctValue });
    this.finding(correct ? t('s.newsOk', { v: correctValue }) : t('s.newsNo', { a: value, v: correctValue }));
  }

  // ------------------------------------------------------------- loop
  update(dtReal) {
    if (!this.running || this.ended) return;
    const dt = dtReal * (this.opts.speed || 1);
    this.t += dt;
    this.phys.update(dt);
    this.v = this.phys.snapshot();
    this.sc.script && this.sc.script(this, dt);
    if (this.flags.fluidsRunning && this.t - this.flags.fluidsRunning > 900) { this.flags.fluidsRunning = null; this.hooks.onFluids && this.hooks.onFluids(false); this.devices(); }
    const nebNow = this.flags.nebUntil > this.t; if (nebNow !== !!this._nebShown) { this._nebShown = nebNow; this.devices(); }
    if (this.busy && this.t >= this.busy.t0 + this.busy.dur) { const id = this.busy.id; this.busy = null; this._complete(id); }
    this._trendTimer -= dt; if (this._trendTimer <= 0) { this._trendTimer = 10; this._sample(); }
    if (this.opts.coach) this._coach();
    if (this.v.spo2 < 78 || this.v.sbp < 62) this.end('periarrest');
    else if (this.t >= this.minutes * 60 + 120) this.end('time');
  }

  _sample() { const n = this.newsNow(); this.trend.push({ t: this.t, hr: this.v.hr, sbp: this.v.sbp, spo2: this.v.spo2, rr: this.v.rr, news: n.total }); }

  _coach() {
    for (const e of this.expected) {
      if (!e.critical || this.hinted[e.id] || e.by > 3000) continue;
      if (this.t > e.by + 30 && e.check(this) == null) { this.hinted[e.id] = true; this._push('coach', t('s.coach', { label: tx(e.label), why: tx(e.why) })); }
    }
  }

  end(reason = 'user') {
    if (this.ended) return;
    this.ended = true; this.running = false; this.endReason = reason;
    if (reason === 'periarrest') this.event(t('s.peri'), 'warn');
    this._sample();
    this.hooks.onEnd && this.hooks.onEnd(this.debrief());
  }

  debrief() {
    const items = this.expected.map((e) => {
      const tt = e.check(this);
      const onTime = tt != null && tt <= e.by;
      return { ...e, t: tt, onTime, score: tt == null ? 0 : onTime ? e.weight : e.weight * 0.5 };
    });
    const avoid = (this.sc.avoid || []).map((a) => ({ ...a, hit: a.check ? !!a.check(this) : this.first(a.id) != null }));
    const max = items.reduce((s, i) => s + i.weight, 0);
    const penalties = avoid.filter((a) => a.hit).reduce((s, a) => s + a.weight, 0) + Math.min(10, this.safety.length * 2);
    const got = items.reduce((s, i) => s + i.score, 0);
    const pct = Math.max(0, Math.min(100, Math.round(((got - penalties) / max) * 100)));
    const domains = {};
    for (const i of items) { const d = (domains[i.domain] ||= { got: 0, max: 0 }); d.got += i.score; d.max += i.weight; }
    const finalNews = this.newsNow().total;
    const outcome = this.endReason === 'periarrest' ? 'peri' : this.endReason === 'transfer' ? 'transfer' : finalNews < this.initialNews - 2 ? 'improving' : finalNews > this.initialNews + 1 ? 'deteriorating' : 'unchanged';
    const journey = this.sc.journey ? this.sc.journey.map((j) => ({ id: j.id, label: j.label, target: j.target, t: j.at(this) ?? null })) : null;
    return { pct, items, avoid, domains, journey, safety: this.safety, trend: this.trend, outcome, finalNews, initialNews: this.initialNews, t: this.t, reason: this.endReason, criticalMissed: items.filter((i) => i.critical && i.t == null) };
  }

  // Compact, language-independent record for the instructor dashboard.
  record(D, extra = {}) {
    const dom = {}; for (const [k, d] of Object.entries(D.domains)) dom[k] = Math.round((d.got / d.max) * 100);
    return {
      v: 1, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      startedAt: this.startedAt.toISOString(), scenario: this.sc.id, variant: this.opts.variant || 0, lang: this.lang,
      durationSec: Math.round(D.t), score: D.pct, domains: dom, outcome: D.outcome, endReason: D.reason,
      newsStart: D.initialNews, newsEnd: D.finalNews, coach: !!this.opts.coach, speed: this.opts.speed || 1,
      items: D.items.map((i) => ({ id: i.id, t: i.t == null ? null : Math.round(i.t), onTime: i.onTime, critical: !!i.critical, by: i.by })),
      avoid: D.avoid.filter((a) => a.hit).map((a) => a.id),
      ...(D.journey ? { journey: D.journey.map((j) => [j.id, j.t == null ? null : Math.round(j.t)]) } : {}),
      safety: D.safety.map((s) => ({ t: Math.round(s.t), text: s.text })),
      actions: this.actions.map((a) => (a.voice ? [a.id, Math.round(a.t), 'voice'] : a.hands ? [a.id, Math.round(a.t), 'hands'] : [a.id, Math.round(a.t)])),
      dialogue: this.log.filter((e) => e.type === 'nurse' || e.type === 'patient').slice(-120).map((e) => [Math.round(e.t), e.type === 'nurse' ? 'N' : 'P', String(e.text).slice(0, 400)]),
      ...extra,
    };
  }
}
