// The patient's behaviour AI ("mind").
//
// Runs all the time on the headset, alongside the physiology. It perceives the bay (where the
// nurse is and what she is looking at, who is talking, people walking in, monitor alarms, what
// has just been done to him) and keeps a small emotional state (fear, trust, relief, physical
// discomfort). From these it chooses, moment by moment, what Roberto does on his own:
//
//   * attention: who or what he looks at, with natural dwell times, glances and joint attention
//     (he follows the nurse's eyes to the monitor, turns to whoever speaks or walks in)
//   * body: self-touch and comfort behaviour (wiping sweat, rubbing his chest, hand to the mouth
//     when nauseated, gripping the rail when frightened, reaching for the nurse, shifting on the
//     mattress, drawing a knee up, changing where his hands rest, closing his eyes)
//   * voice: things a real patient says unprompted (asking about his heart or his wife, the
//     beeping, feeling sweaty, asking for water, thanking you when the pain eases)
//   * gestures while he speaks (nods, a head shake, a hand to the chest on "here", a glance to
//     the door when he mentions his wife, small beat gestures), for scripted lines and for the
//     optional AI voice's own words as they stream in
//
// Behaviours are scored by utility (how much the current state calls for them), picked with
// some randomness, and given cooldowns, so nothing loops and no two runs look the same.
import * as THREE from 'three';
import { getLang } from '../i18n/i18n.js';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const rnd = (a, b) => a + Math.random() * (b - a);
const _h = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();

// Unprompted lines (EN / IT)
const LINES = {
  alarm: { en: "What's that beeping? Is that me?", it: "Cos'è questo bip? Sono io?" },
  needle: { en: 'Ow... is that staying in?', it: 'Ahi... quello resta dentro?' },
  faintAfter: { en: 'What happened? Everything went grey for a moment...', it: "Cos'è successo? Per un attimo è diventato tutto grigio..." },
  relief: { en: "That's... a bit easier now. Thank you.", it: "Va... un po' meglio adesso. Grazie." },
  heart: { en: 'Is it my heart? Am I having a heart attack?', it: 'È il cuore? Sto avendo un infarto?' },
  crushing: { en: "It's crushing... like someone's standing on my chest.", it: 'Mi schiaccia... come se qualcuno mi stesse in piedi sul petto.' },
  ignored: { en: "Excuse me... nurse? Is anybody going to tell me what's happening?", it: 'Scusi... infermiere? Qualcuno mi dice cosa sta succedendo?' },
  wife: { en: "My wife's out in the waiting room... could somebody tell her where I am?", it: "Mia moglie è in sala d'attesa... qualcuno può dirle dove sono?" },
  sweaty: { en: 'Why am I sweating like this? I feel cold and clammy.', it: 'Perché sudo così? Mi sento freddo e bagnato.' },
  cathlab: { en: 'The cath lab... what are they going to do to me?', it: "L'emodinamica... cosa mi faranno?" },
  water: { en: 'Could I have a sip of water? My mouth is so dry.', it: "Posso avere un sorso d'acqua? Ho la bocca secchissima." },
  scared: { en: "I'm scared... please don't leave me on my own.", it: 'Ho paura... per favore non mi lasci da solo.' },
};

export class PatientMind {
  constructor(patient) {
    this.p = patient;
    this.onSay = null;          // (key, text) => void : speak a line through the session
    this.reset();
  }

  reset() {
    this.t = 0;
    this.fear = 0.45; this.trust = 0; this.relief = 0; this.discomfort = 0;
    this.focus = { id: 'nurse', until: 0 }; this.wander = null; this.nextWander = 3;
    this.body = null; this.nextBody = 2.5; this.cool = {};
    this.said = {}; this.lineCool = {}; this.lastSpoken = -20; this.nextSpeech = 22;
    this.lastNurse = 0; this.attn = 0; this.jointT = 0;
    this.alarm = null; this.alarmAt = -99;
    this.events = []; this.speakUntil = 0; this.streamed = '';
    this.ivAt = null; this.hadIv = false; this.painStart = null;
    this.faintSeen = false; this.faintEndAt = null; this.lidsHold = 0;
    this.kneeSide = null;
    this.mood = 'calm';
  }

  // ------------------------------------------------------------------ events from the case
  onAction(id) {
    this.lastNurse = this.t;
    const bump = { introduce: 0.25, q_reassure: 0.3, id_check: 0.05, q_feel: 0.06, q_pain: 0.06, q_onset: 0.05, q_history: 0.04, q_meds: 0.04, q_allergy: 0.04, aspirin: 0.06, gtn: 0.06, morphine: 0.1, monitor: 0.03, ecg12: 0.04, handover_cath: 0.05 }[id] || 0.02;
    this.trust = clamp01(this.trust + bump);
    if (id === 'morphine' || id === 'gtn') this.reliefFrom = this.t;
  }
  onTouch(dt) { this.lastNurse = this.t; this.trust = clamp01(this.trust + 0.02 * dt); }
  onNurseSpeech() { this.lastNurse = this.t; this.trust = clamp01(this.trust + 0.02); }

  // A line the patient says (scripted, unprompted, or the AI voice): plan gestures across it.
  onSpeech(text, dur) {
    if (!text) return;
    dur = dur || Math.max(1, text.split(/\s+/).length / 2.6);
    this.speakUntil = Math.max(this.speakUntil, this.t + dur);
    this._plan(text, 0, dur);
  }
  // AI voice: the transcript grows as the audio plays; gestures follow the new words.
  onSpeechDelta(full) {
    if (!full) return;
    if (!full.startsWith(this.streamed)) this.streamed = '';
    const add = full.slice(this.streamed.length); this.streamed = full;
    if (!add.trim()) return;
    this.speakUntil = Math.max(this.speakUntil, this.t + 2.5);
    this._plan(add, 0, Math.max(0.6, add.split(/\s+/).length / 2.8));
  }
  onSpeechEnd() { this.streamed = ''; }

  _plan(text, t0, dur) {
    const P = this.p, low = text.toLowerCase(), L = Math.max(1, low.length);
    const at = (i) => this.t + t0 + (i / L) * dur;
    const taken = [];
    const ev = (i, fn, hands = false) => { const time = at(i); if (hands) taken.push(time); this.events.push({ time, fn }); };
    const each = (re, fn, hands) => { re.lastIndex = 0; let m; while ((m = re.exec(low))) ev(m.index, fn, hands); };
    each(/\b(petto|torace|cuore|qui|chest|heart|here)\b/g, () => this._gest('R', 'chestPalm', 1.8), true);
    each(/\b(nausea|vomit\w*|sick)\b/g, () => this._gest('R', 'mouth', 1.6), true);
    each(/\b(sudo|sudato|sweat\w*|clammy|bagnato)\b/g, () => this._gest('R', 'forehead', 1.8), true);
    each(/\b(moglie|figli\w*|famiglia|wife|kids|family)\b/g, () => this._glance('door', 1.6));
    each(/(?:^|[.!?]\s*)(sì|si|yes|yeah|yep)(?![a-zàèéìòù])/g, () => P.nod(1.1));
    each(/(?:^|[.!?]\s*)(no|nope)(?![a-zàèéìòù])/g, () => P.shake(1.1));
    each(/\b(grazie|thank\w*)\b/g, () => { P.nod(1); P.expression('AK_44_MouthSmileLeft', 0.3, 1.6); P.expression('AK_45_MouthSmileRight', 0.3, 1.6); });
    each(/\b(paura|morire|morendo|scared|afraid|frightened|dying)\b/g, () => { this.fear = clamp01(this.fear + 0.08); P.expression('AK_03_BrowInnerUp', 0.7, 1.6); });
    each(/\b(male|dolore|fa male|hurts?|pain|schiaccia|crushing)\b/g, () => { P.expression('AU_04_BrowLowerer', 0.6, 1.2); P.expression('AU_07_LidTightener', 0.5, 1.2); });
    each(/\?/g, () => P.expression('AK_03_BrowInnerUp', 0.45, 1.0));
    // beats: small lifts of a resting hand at phrase starts, when no other gesture is near
    // (fewer when he is in a lot of pain or faint)
    if ((P.signs.posture !== 'faint') && (P.signs.pain || 0) < 0.85) {
      let side = Math.random() < 0.6 ? 'R' : 'L';
      for (let i = 0, next = 0; i < low.length; i++) {
        const boundary = i === 0 || /[,;:.!?…]/.test(low[i - 1]);
        if (!boundary || i < next) continue;
        const time = at(i);
        if (taken.some((x) => Math.abs(x - time) < 1.1)) continue;
        if (Math.random() < 0.65) { const s = side; this.events.push({ time, fn: () => this._gest(s, 'beat', 0.85) }); side = side === 'R' ? 'L' : 'R'; }
        next = i + 14;
      }
    }
    // a long line starts with a short look away, as people do when gathering their words
    if (L > 60 && Math.random() < 0.6) this._glance(Math.random() < 0.5 ? 'down' : 'away', 0.9);
  }

  _gest(side, mode, dur) { if (!this.p.handBusy(side)) this.p.gesture(side, mode, dur, 'mind'); }
  _glance(id, dur) { this.wander = { id, until: this.t + dur, score: 0.9 }; }

  // ------------------------------------------------------------------ per frame
  update(dt, ctx) {
    const P = this.p; if (!P.loaded) return;
    this.t += dt;
    const now = this.t, s = P.signs, S = ctx.session;
    for (let i = this.events.length - 1; i >= 0; i--) if (this.events[i].time <= now) { const e = this.events[i]; this.events.splice(i, 1); e.fn(); }

    // ---- perception
    const head = P.headWorldPosition(_h);
    const toPat = _v.copy(head).sub(ctx.cam); const dist = toPat.length(); toPat.normalize();
    const looking = ctx.camDir.dot(toPat) > 0.93, near = dist < 1.5;
    this.attn = looking && near ? this.attn + dt : 0;
    if (this.attn > 2) this.lastNurse = now;
    const alarm = ctx.alarm || null;
    if (alarm && !this.alarm) this.alarmAt = now;
    this.alarm = alarm;
    const faint = s.posture === 'faint';
    if (faint) { this.faintSeen = true; this.faintEndAt = null; } else if (this.faintSeen && this.faintEndAt == null) this.faintEndAt = now;
    const iv = !!(P.devices && P.devices.iv);
    if (iv && !this.hadIv) this.ivAt = now;
    this.hadIv = iv;
    const painV = S && S.v ? S.v.pain : (s.pain || 0) * 9;
    if (this.painStart == null && S && S.running) this.painStart = painV;
    const speakingSelf = P.speakingNow || now < this.speakUntil;

    // ---- emotions
    const ignored = clamp01((now - this.lastNurse - 40) / 60);
    const recentFaint = this.faintEndAt != null && now - this.faintEndAt < 60 ? 1 : 0;
    if (this.reliefFrom != null && this.painStart != null && painV < this.painStart - 2) this.relief = clamp01(this.relief + 0.15 * dt);
    const fearT = clamp01(0.28 + 0.32 * (s.pain || 0) + 0.15 * (alarm ? 1 : 0) + 0.2 * ignored + 0.25 * recentFaint + 0.1 * (s.nausea || 0) - 0.35 * this.trust - 0.25 * this.relief);
    this.fear = smooth(this.fear, fearT, 0.15, dt);
    this.trust = Math.max(0, this.trust - 0.002 * dt);
    this.relief = Math.max(0, this.relief - 0.003 * dt);
    const flatUneasy = P.bedAngle < 20 && !faint;
    this.discomfort = clamp01(this.discomfort + (flatUneasy ? 0.025 : (s.nausea || 0) > 0.5 ? 0.012 : -0.008) * dt + 0.004 * dt);
    const worry = clamp01(0.25 + 0.5 * this.fear - 0.3 * this.trust);
    P.setMood({ fear: this.fear * (faint ? 0.3 : 1), worry, relief: this.relief });
    this.mood = faint ? 'faint' : this.fear > 0.62 ? 'frightened' : this.relief > 0.35 ? 'relieved' : this.fear > 0.42 ? 'worried' : 'calmer';

    // ---- attention
    const cands = [];
    const add = (id, score, spec) => cands.push({ id, score, spec });
    for (const sp of ctx.speakers) {
      if (sp.visible && sp.speaking) add('spk_' + sp.id, 0.95, { what: 'point', p: sp.head.clone() });
      else if (sp.visible && sp.walking) add('walk_' + sp.id, 0.86, { what: 'point', p: sp.head.clone() });
    }
    if (alarm && now - this.alarmAt < 3.5) add('monitor', 1.0, { what: 'point', p: ctx.monitorPos.clone() });
    if (ctx.aiListening) add('nurse', 0.97, null);
    if (speakingSelf) add('nurse', 0.8, null);
    const toMon = ctx.monitorPos ? _w.copy(ctx.monitorPos).sub(ctx.cam).normalize() : null;
    this.jointT = toMon && ctx.camDir.dot(toMon) > 0.97 && !looking ? this.jointT + dt : 0;
    if (this.jointT > 0.8) add('monitor', 0.64, { what: 'point', p: ctx.monitorPos.clone() });
    add('nurse', 0.5 + 0.25 * (looking ? 1 : 0) + 0.12 * (near ? 1 : 0) + 0.15 * this.fear - (dist > 2.6 ? 0.3 : 0), null);
    // wandering glances
    if (this.wander && this.wander.until < now) this.wander = null;
    if (!this.wander && now > this.nextWander && !speakingSelf) {
      const opts = [
        ['down', 0.25 + 0.4 * worry - (looking ? 0.2 : 0)],
        ['away', 0.25],
        ['up', P.bedAngle < 40 ? 0.35 : 0.05],
        ['door', 0.15 + (S && S.t > 60 ? 0.1 : 0)],
        ['monitor', (alarm ? 0.45 : 0) + (this.fear > 0.55 ? 0.2 : 0) + (P.devices && P.devices.monitor ? 0.08 : 0)],
        ['ownHand', this.ivAt != null && now - this.ivAt < 25 ? 0.9 : 0],
      ];
      const pick = weighted(opts);
      if (pick) {
        this.wander = { id: pick, until: now + (pick === 'ownHand' ? 2.2 : rnd(0.8, looking ? 1.6 : 2.6)), score: 0.9 };
        if (pick === 'ownHand') this.ivAt = -999;
      }
      this.nextWander = now + rnd(3.5, 9) * (looking && near ? 1.5 : 1) * (1.2 - 0.4 * this.fear);
    }
    if (this.wander) {
      const W = this.wander;
      const spec = W.id === 'down' ? { what: 'down' } : W.id === 'away' ? { what: 'away', side: this.awaySide || (this.awaySide = Math.random() < 0.5 ? -0.8 : 0.8) } : W.id === 'up' ? { what: 'up' }
        : W.id === 'door' ? { what: 'point', p: ctx.doorPos.clone() } : W.id === 'monitor' ? { what: 'point', p: ctx.monitorPos.clone() }
          : W.id === 'ownHand' ? { what: 'point', p: P.b.L_Hand.getWorldPosition(new THREE.Vector3()) } : null;
      add('w_' + W.id, W.score, spec);
    } else this.awaySide = 0;
    // choose, with a little stickiness so the eyes do not flick between equal options
    let best = null;
    for (const c of cands) { const sc = c.score + (c.id === this.focus.id && now < this.focus.until + 0.6 ? 0.08 : 0); if (!best || sc > best.sc) best = { ...c, sc }; }
    if (best) {
      if (best.id !== this.focus.id) this.focus = { id: best.id, until: now + 1.2 };
      P.setGaze(best.spec, 0.35);
    }

    // ---- eyelids: half-closed in a faint, resting them now and then when lying back
    this.lidsHold = Math.max(0, this.lidsHold - dt);
    P.setLids(faint ? 0.55 : this.lidsHold > 0 ? 0.85 : 0);

    // ---- body behaviour
    if (ctx.running || ctx.briefing) this._body(dt, ctx, { now, s, near, looking, dist, faint, worry, speakingSelf });

    // ---- unprompted speech
    if (ctx.running && S) this._voice(ctx, { now, s, near, dist, painV, alarm, faint });
  }

  _body(dt, ctx, st) {
    const P = this.p, { now, s, near, faint } = st;
    if (this.body && now > this.body.until) { if (this.body.end) this.body.end(); this.body = null; this.nextBody = now + rnd(1.5, 5); }
    if (this.body || now < this.nextBody) return;
    const freeR = !P.handBusy('R'), freeL = !P.handBusy('L');
    const sideFree = (pref) => (pref === 'R' ? (freeR ? 'R' : freeL ? 'L' : null) : (freeL ? 'L' : freeR ? 'R' : null));
    const lying = P.bedAngle < 52;
    const B = [
      { id: 'wipe', u: s.sweat > 0.4 ? 0.45 * s.sweat : 0, cool: 28, dur: 2.4, go: (d) => this._gestOn(sideFree('R'), 'forehead', d) },
      { id: 'rubChest', u: (s.pain || 0) > 0.3 ? 0.45 * s.pain : 0, cool: 14, dur: rnd(3, 5), go: (d) => this._gestOn(sideFree('R'), 'rubChest', d) },
      { id: 'collar', u: s.sweat > 0.5 && !P.undressed ? 0.16 : 0, cool: 50, dur: 2.2, go: (d) => this._gestOn(sideFree('R'), 'collar', d) },
      { id: 'mouth', u: (s.nausea || 0) > 0.4 ? 0.4 * s.nausea : 0, cool: 16, dur: 2.8, go: (d) => this._gestOn(sideFree('R'), 'mouth', d) },
      { id: 'rail', u: this.fear > 0.5 && freeL ? 0.3 * this.fear : 0, cool: 30, dur: rnd(5, 9), go: (d) => this._gestOn('L', 'rail', d) },
      { id: 'sheet', u: (s.pain || 0) > 0.4 ? 0.18 * s.pain : 0, cool: 30, dur: rnd(4, 6), go: (d) => this._gestOn(sideFree('L'), 'sheet', d) },
      { id: 'reach', u: this.fear > 0.6 && near && !faint ? 0.22 : 0, cool: 90, dur: 2.6, go: (d) => this._gestOn(sideFree('R'), 'reach', d) },
      { id: 'adjust', u: P.devices && P.devices.o2 ? 0.15 : 0, cool: 50, dur: 2.4, go: (d) => this._gestOn(sideFree('R'), 'adjust', d) },
      { id: 'eyes', u: !faint && (s.drowsy > 0.2 || now > 240) ? 0.08 : 0, cool: 70, dur: 2, go: (d) => this._gestOn(sideFree('R'), 'eyes', d) },
      { id: 'scratch', u: !faint ? 0.06 : 0, cool: 70, dur: 2.2, go: (d) => this._gestOn(sideFree('L'), 'scratch', d) },
      { id: 'shift', u: this.discomfort > 0.3 ? 0.5 * this.discomfort : 0.04, cool: 22, dur: 1.6, go: () => { P.shift(); this.discomfort = Math.max(0, this.discomfort - 0.35); } },
      { id: 'rest', u: 0.14, cool: 18, dur: 0.4, go: () => this._newRest() },
      { id: 'knee', u: lying ? 0.1 + 0.3 * this.discomfort : 0, cool: 30, dur: 0.4, go: () => this._knee() },
      { id: 'closeEyes', u: lying && !near && this.fear < 0.5 && !faint ? 0.14 : 0, cool: 40, dur: rnd(3, 6), go: (d) => { this.lidsHold = d; } },
    ].filter((b) => (this.cool[b.id] || 0) < now && b.u > 0.03);
    const pick = weighted(B.map((b) => [b, b.u * b.u]));
    if (!pick) { this.nextBody = now + 2; return; }
    const d = pick.dur;
    pick.go(d);
    this.body = { id: pick.id, until: now + d };
    this.cool[pick.id] = now + d + pick.cool * rnd(0.7, 1.3);
  }
  _gestOn(side, mode, d) { if (side) this.p.gesture(side, mode, d, 'mind'); }
  _newRest() {
    const P = this.p, side = Math.random() < 0.5 ? 'L' : 'R';
    const sit = P.bedAngle >= 50, flat = P.bedAngle < 35;
    const opts = sit ? [['lap', 0.35], ['belly', 0.4], ['side', 0.25]] : flat ? [['side', 0.5], ['belly', 0.5]] : [['belly', 0.45], ['side', 0.35], ['lap', 0.2]];
    const m = weighted(opts); if (m) P.setRest(side, m);
  }
  _knee() {
    const P = this.p;
    if (this.kneeSide) { P.setKnee(this.kneeSide, 0); this.kneeSide = null; return; }
    this.kneeSide = Math.random() < 0.5 ? 'L' : 'R'; P.setKnee(this.kneeSide, 1);
  }

  _voice(ctx, st) {
    const { now, s, near, dist, painV, alarm, faint } = st, S = ctx.session, P = this.p;
    if (!ctx.canSpeak || !this.onSay || faint) return;
    const gap = now - this.lastSpoken;
    const once = (k) => !this.said[k];
    const cooled = (k, c) => (this.lineCool[k] || -1e9) + c < now;
    const tries = [
      ['alarm', alarm && now - this.alarmAt < 6 && cooled('alarm', 150), 4],
      ['needle', this.ivAt != null && this.ivAt > 0 && now - this.ivAt < 5 && once('needle'), 0],
      ['faintAfter', this.faintEndAt != null && now - this.faintEndAt > 2 && now - this.faintEndAt < 25 && once('faintAfter'), 0],
      ['relief', this.reliefFrom != null && this.painStart != null && painV < this.painStart - 2.5 && once('relief'), 8],
      ['heart', S.t > 50 && once('heart') && S.first('q_reassure') == null && this.fear > 0.4, 25],
      ['crushing', (s.pain || 0) > 0.6 && P.lf && P.lf.wave > 0.4 && S.first('morphine') == null && cooled('crushing', 150), 25],
      ['ignored', S.t > 45 && now - this.lastNurse > 50 && dist > 1.4 && cooled('ignored', 100), 20],
      ['wife', S.t > 110 && once('wife'), 25],
      ['sweaty', S.t > 170 && s.sweat > 0.6 && once('sweaty'), 25],
      ['cathlab', S.flags && S.flags.ppciAt != null && S.t > S.flags.ppciAt + 20 && once('cathlab'), 20],
      ['water', S.t > 240 && once('water'), 30],
      ['scared', this.fear > 0.65 && near && cooled('scared', 160), 30],
    ];
    if (now < this.nextSpeech && !tries.slice(0, 3).some((x) => x[1])) return;
    for (const [k, ok, minGap] of tries) {
      if (!ok || gap < minGap) continue;
      const line = LINES[k][getLang() === 'it' ? 'it' : 'en'];
      this.said[k] = true; this.lineCool[k] = now; this.lastSpoken = now;
      this.nextSpeech = now + rnd(28, 50) * (1.25 - 0.5 * this.fear);
      if (k === 'scared') this._gestOn(!P.handBusy('R') ? 'R' : null, 'reach', 2.6);
      this.onSay(k, line);
      return;
    }
  }

  // One line for the AI voice's instructions, so its tone matches what his body is showing.
  describe(lang) {
    const it = lang === 'it';
    const m = { faint: it ? 'stordito, quasi svenuto' : 'dazed, nearly fainting', frightened: it ? 'molto spaventato' : 'very frightened', worried: it ? 'preoccupato' : 'worried', relieved: it ? 'un po\' sollevato, il dolore è calato' : 'a little relieved, the pain has eased', calmer: it ? 'più tranquillo, ti fidi dell\'infermiere' : 'calmer, you trust the nurse' }[this.mood];
    return it ? `Come ti senti adesso: ${m}.` : `How you feel right now: ${m}.`;
  }
}

function weighted(list) {
  const tot = list.reduce((a, [, w]) => a + Math.max(0, w), 0);
  if (tot <= 0) return null;
  let r = Math.random() * tot;
  for (const [v, w] of list) { r -= Math.max(0, w); if (r <= 0) return v; }
  return list[list.length - 1][0];
}
