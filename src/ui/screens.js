// Screens drawn on the bedside workstation panel (bilingual): scenario library,
// handover briefing, in-scenario action console, modals (NEWS2, 12-lead ECG,
// medicine checks, learner ID keypad) and the debrief.
import { C } from './panel.js';
import { TABS, ACTIONS, ACTION, aLabel, aSub } from '../sim/actions.js';
import { fmt } from '../sim/session.js';
import { news2, NEWS2_KEYS } from '../sim/news2.js';
import { t, tx, getLang, num } from '../i18n/i18n.js';

const LOG_COL = { finding: C.text, patient: '#5cc8ff', staff: '#c9a8ff', nurse: '#9fb0c2', warn: '#ff8a8f', coach: C.coach, event: '#ffd27a', info: C.dim };
const LOG_TAG = { finding: '', patient: '» ', staff: '', nurse: '» ', warn: '⚠ ', coach: '💡 ', event: '● ', info: '' };

export function renderMain(ui, app) {
  const { ctx } = ui;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, ui.w, ui.h);
  ui.rect(2, 2, ui.w - 4, ui.h - 4, { stroke: '#24384c', lw: 4, r: 18 });
  if (app.loading) return loading(ui, app);
  ({ menu, briefing, running, debrief }[app.state] || menu)(ui, app);
  if (app.modal) modal(ui, app);
}

function loading(ui, app) {
  ui.text(t('loading'), ui.w / 2, 360, { size: 40, weight: 'bold', align: 'center' });
  ui.text(app.loading, ui.w / 2, 420, { size: 26, color: C.dim, align: 'center' });
}

// ---------------------------------------------------------------- menu
function menu(ui, app) {
  ui.text(t('menu.title'), 40, 70, { size: 44, weight: 'bold', maxW: 820 });
  ui.text(t('menu.sub'), 40, 108, { size: 23, color: C.dim, maxW: 820 });
  ui.button('learner', ui.w - 400, 30, 360, 80, app.learner ? t('menu.learner', { id: app.learner }) : t('menu.learnerNone'), () => app.act.keypad(), { sub: t('menu.learnerSub'), tone: app.learner ? 'normal' : 'primary', size: 22 });
  const list = app.scenarios.filter((sc) => app.act.enabled(sc.id));
  list.forEach((sc, i) => {
    const x = 40 + (i % 2) * 610, y = 140 + Math.floor(i / 2) * 270, w = 590, h = 255;
    const hov = ui.hovered('sc_' + sc.id);
    ui.rect(x, y, w, h, { fill: hov ? C.card2 : C.card, stroke: hov ? C.accent2 : C.line, lw: hov ? 4 : 2, r: 16 });
    ui.text(tx(sc.title), x + 24, y + 46, { size: tx(sc.title).length > 28 ? 24 : 28, weight: 'bold', maxW: w - 175 });
    ui.rect(x + w - 150, y + 20, 130, 36, { fill: sc.level === 3 ? C.bad : C.warn, r: 18 }); ui.text(tx(sc.difficulty), x + w - 85, y + 45, { size: 19, weight: 'bold', align: 'center' });
    ui.text(`${tx(sc.avatars[0].name)}, ${sc.patient.age} ${tx(sc.patient.sex)[0]}`, x + 24, y + 86, { size: 24, color: C.accent2, weight: '600' });
    ui.text(`${sc.setting ? tx(sc.setting) : tx(sc.patient.complaint)}  ·  ${t('minutes', { m: app.act.minutes(sc) })}`, x + 24, y + 118, { size: 20, color: sc.setting ? C.accent2 : C.dim, maxW: w - 48 });
    tx(sc.objectives).slice(0, 2).forEach((o, k) => ui.wrap('• ' + o, x + 24, y + 156 + k * 54, w - 48, { size: 19, color: '#c9d5e2', maxLines: 2 }));
    ui.hit('sc_' + sc.id, x, y, w, h, () => app.act.selectScenario(sc.id));
  });
  const y = 700, s = app.settings;
  ui.button('lang', 40, y, 196, 70, t('menu.lang'), () => app.act.toggleLang(), { sub: t('menu.langSub'), size: 20 });
  ui.button('coach', 246, y, 206, 70, t('menu.coach', { v: s.coach ? t('on') : t('off') }), () => app.act.toggle('coach'), { sub: t('menu.coachSub'), size: 20 });
  ui.button('speed', 462, y, 160, 70, t('menu.speed', { v: s.speed }), () => app.act.toggle('speed'), { sub: t('menu.speedSub'), size: 20 });
  ui.button('voice', 632, y, 206, 70, t('menu.voice', { v: s.voice ? t('on') : t('off') }), () => app.act.toggle('voice'), { sub: app.config.aiRelay ? 'AI' : app.speechAvailable ? t('menu.voiceSub') : t('menu.voiceSubNone'), size: 20 });
  ui.button('screen', 848, y, 170, 70, t('menu.screen', { v: s.screen || 'L' }), () => app.act.toggle('screen'), { sub: t('menu.screenSub'), size: 20 });
  ui.wrap(app.xr ? t('menu.helpXR') : t('menu.helpDesk'), 1030, y + 18, 232, { size: 15, color: C.dim, maxLines: 4 });
}

// ---------------------------------------------------------------- briefing
function briefing(ui, app) {
  const S = app.session, sc = app.scenario, p = sc.patient, h = sc.handover;
  ui.text(t('brief.handover', { from: tx(h.from) }), 40, 66, { size: 32, weight: 'bold', maxW: 860 });
  if (sc.avatars.length > 1) ui.button('variant', 920, 26, 320, 58, `⟳ ${S.pname()}`, () => app.act.nextVariant(), { tone: 'ghost', size: 21, align: 'center' });
  ui.rect(40, 96, 1200, 64, { fill: C.nhs, r: 12 });
  ui.text(t('brief.patient', { name: S.pname().toUpperCase(), age: p.age, sex: tx(p.sex), dob: p.dob, hosp: p.hospNo, kg: p.weight }), 60, 138, { size: 25, weight: 'bold', maxW: 1160 });
  let y = 200;
  for (const k of ['S', 'B', 'A', 'R']) {
    ui.rect(40, y - 30, 46, 46, { fill: C.accent, r: 10 }); ui.text(k, 63, y + 2, { size: 28, weight: 'bold', align: 'center' });
    y += Math.max(58, ui.wrap(S.fill(tx(h[k])), 104, y, 720, { size: 23 }) + 20);
  }
  ui.rect(860, 180, 380, 480, { fill: C.card, r: 14 });
  const col = sc.colleague;
  if (col && !app.showObjectives) {
    // the triage nurse is still at the bedside: ask her before she leaves
    ui.text(t('brief.ask', { name: tx(col.name) }), 880, 214, { size: 23, weight: 'bold', color: C.accent2, maxW: 340 });
    ui.text(t('brief.askSub'), 880, 240, { size: 16, color: C.dim, maxW: 340 });
    col.questions.forEach((q, i) => {
      const asked = S.flags.colleagueAsked[q.id] != null;
      ui.button('cq_' + q.id, 876, 252 + i * 64, 348, 58, tx(q.q), () => app.act.askColleague(q.id), { size: 17, badge: asked ? '✓' : null, tone: asked ? 'ghost' : 'normal' });
    });
    const yb = 252 + col.questions.length * 64 + 2;
    ui.button('crepeat', 876, yb, 170, 52, t('brief.repeat'), () => app.act.repeatHandover(), { tone: 'ghost', size: 17, align: 'center' });
    ui.button('cobj', 1054, yb, 170, 52, t('brief.objectivesBtn'), () => { app.showObjectives = true; app.panel.invalidate(); }, { tone: 'ghost', size: 17, align: 'center' });
  } else {
    ui.text(t('brief.objectives'), 880, 222, { size: 23, weight: 'bold', color: C.accent2 });
    let oy = 262; for (const o of tx(sc.objectives)) oy += ui.wrap('• ' + o, 880, oy, 340, { size: 19, color: '#d4dee9' }) + 10;
    if (col) ui.button('cask', 876, 598, 348, 52, t('brief.askBtn', { name: tx(col.name) }), () => { app.showObjectives = false; app.panel.invalidate(); }, { tone: 'ghost', size: 18, align: 'center' });
  }
  ui.button('back', 40, 690, 220, 80, t('brief.back'), () => app.act.menu(), { tone: 'ghost' });
  const needId = app.config.requireLearnerId && !app.learner;
  ui.button('start', 880, 680, 360, 96, t('brief.start'), () => app.act.start(), { tone: 'primary', size: 30, align: 'center', sub: needId ? t('brief.signin') : t('brief.startSub'), disabled: needId });
  ui.wrap(t('brief.tip'), 290, 716, 560, { size: 18, color: C.dim });
}

// ---------------------------------------------------------------- running
function running(ui, app) {
  const S = app.session, sc = S.sc, p = sc.patient;
  ui.rect(16, 14, ui.w - 32, 70, { fill: C.card, r: 14 });
  ui.text(`${S.pname()}, ${p.age} ${tx(p.sex)[0]}`, 36, 58, { size: 27, weight: 'bold', maxW: 300 });
  const ai = !!app.config.aiRelay;
  ui.text(tx(sc.title), 340, 58, { size: 20, color: C.dim, maxW: ai ? 170 : 330 });
  if (ai) {
    const st = app.aiState || 'off';
    const label = st === 'listening' ? `● ${t('ai.send')}` : st === 'connecting' ? '…' : st === 'thinking' ? '…' : st === 'speaking' ? `🔊 ${t('ai.talk')}` : `🎤 ${t('ai.talk')}`;
    ui.button('talk', 520, 22, 168, 54, label, () => app.act.talk(), { tone: st === 'listening' ? 'danger' : 'primary', align: 'center', size: 21 });
  }
  ui.text(`⏱ ${fmt(S.t)}`, ai ? 772 : 760, 60, { size: 34, weight: 'bold', align: 'center', color: S.running ? C.text : C.warn });
  ui.button('pause', 860, 22, 170, 54, S.running ? t('run.pause') : t('run.resume'), () => app.act.pause(), { tone: 'ghost', align: 'center', size: 21 });
  ui.button('end', 1042, 22, 206, 54, t('run.end'), () => app.act.confirmEnd(), { tone: 'danger', align: 'center', size: 19 });

  TABS.forEach((id, i) => {
    const done = ACTIONS.filter((a) => a.tab === id && S.count(a.id) > 0).length;
    ui.button('tab_' + id, 16, 100 + i * 92, 250, 82, t('tab.' + id), () => { app.tab = id; app.panel.invalidate(); }, { selected: app.tab === id, sub: done ? t('run.done', { n: done }) : ' ', size: 22 });
  });

  ACTIONS.filter((a) => a.tab === app.tab && (!a.only || a.only.includes(sc.id))).forEach((a, i) => {
    const x = 282 + (i % 2) * 304, y = 100 + Math.floor(i / 2) * 96;
    const chk = S.canDo(a.id); const n = S.count(a.id); const busy = S.busy && S.busy.id === a.id;
    ui.button('a_' + a.id, x, y, 294, 86, aLabel(a), () => app.act.perform(a.id), {
      sub: busy ? t('run.inProgress') : (!chk.ok && chk.why && !chk.busy) ? chk.why : aSub(a), disabled: !chk.ok, badge: n > 1 ? `×${n}` : n ? '✓' : null, size: 21,
    });
  });

  ui.rect(900, 100, 364, 596, { fill: C.card, r: 14 });
  ui.text(t('run.log'), 918, 136, { size: 21, weight: 'bold', color: C.accent2, maxW: 220 });
  ui.button('logup', 1150, 108, 50, 40, '▲', () => { app.logScroll = Math.max(0, app.logScroll - 3); }, { tone: 'ghost', align: 'center', size: 18 });
  ui.button('logdn', 1206, 108, 50, 40, '▼', () => { app.logScroll = app.logScroll + 3; }, { tone: 'ghost', align: 'center', size: 18 });
  let ly = 172;
  for (const e of S.log.slice().reverse().slice(app.logScroll)) {
    const txt = LOG_TAG[e.type] + e.text;
    const hgt = ui.measureWrap(txt, 290, { size: 18 });
    if (ly + hgt > 690) break;
    ui.text(fmt(e.t), 916, ly, { size: 15, color: '#6f8396' });
    ui.wrap(txt, 964, ly, 290, { size: 18, color: LOG_COL[e.type] || C.text });
    ly += hgt + 8;
  }

  ui.rect(16, 706, 868, 80, { fill: C.card, r: 14 });
  if (S.busy) {
    const k = Math.min(1, (S.t - S.busy.t0) / S.busy.dur);
    ui.text(`${S.busy.label}…`, 36, 740, { size: 22, weight: '600' });
    ui.rect(36, 754, 820, 16, { fill: '#0b1118', r: 8 }); ui.rect(36, 754, Math.max(16, 820 * k), 16, { fill: C.accent, r: 8 });
  } else {
    const last = S.log[S.log.length - 1];
    ui.wrap(last ? (LOG_TAG[last.type] + last.text) : t('run.start'), 36, 738, 830, { size: 20, color: last ? (LOG_COL[last.type] || C.text) : C.dim, maxLines: 2 });
  }
  ui.button('summon', 900, 706, 364, 80, app.xr ? t('run.summonXR') : t('run.summonDesk'), () => app.act.summon(), { tone: 'ghost', align: 'center', size: 21, sub: app.xr ? t('run.summonXRSub') : t('run.summonDeskSub') });
}

// ---------------------------------------------------------------- modals
function modal(ui, app) {
  const m = app.modal, { ctx } = ui;
  ctx.fillStyle = 'rgba(4,8,12,0.78)'; ctx.fillRect(0, 0, ui.w, ui.h);
  ui.hit('modal_bg', 0, 0, ui.w, ui.h, () => {});
  const x = 90, y = 60, w = 1100, h = 680;
  ui.rect(x, y, w, h, { fill: '#121c27', stroke: C.accent, lw: 3, r: 20 });
  if (m.type === 'news') return newsModal(ui, app, m, x, y, w, h);
  if (m.type === 'ecg') return ecgModal(ui, app, m, x, y, w, h);
  if (m.type === 'med') return medModal(ui, app, m, x, y, w, h);
  if (m.type === 'keypad') return keypadModal(ui, app, m, x, y, w, h);
  if (m.type === 'confirm') {
    ui.text(m.title, x + 40, y + 80, { size: 34, weight: 'bold' });
    ui.wrap(m.text, x + 40, y + 140, w - 80, { size: 24, color: '#d0dbe6' });
    ui.button('m_no', x + 40, y + h - 120, 300, 84, m.no || t('cancel'), () => app.act.closeModal(), { tone: 'ghost', align: 'center' });
    ui.button('m_yes', x + w - 360, y + h - 120, 320, 84, m.yes || t('confirm'), () => { app.act.closeModal(); m.onYes(); }, { tone: m.danger ? 'danger' : 'primary', align: 'center' });
  }
}

function newsModal(ui, app, m, x, y, w, h) {
  const o = m.obs; const res = news2(o);
  ui.text(t('news.title'), x + 40, y + 70, { size: 32, weight: 'bold' });
  ui.text(t('news.recorded', { t: fmt(o.t) }), x + 40, y + 108, { size: 20, color: C.dim });
  const vals = { rr: `${o.rr} /min`, spo2: `${o.spo2} %`, o2: o.onO2 ? t('news.oxygen') : t('news.air'), sbp: `${o.sbp} mmHg`, hr: `${o.hr} /min`, acvpu: o.acvpu === 'A' ? t('news.alert') : o.acvpu === 'C' ? t('news.conf') : o.acvpu, temp: `${num(o.temp)} °C` };
  NEWS2_KEYS.forEach((k, i) => {
    const ry = y + 140 + i * 58;
    ui.rect(x + 40, ry, 560, 50, { fill: i % 2 ? C.card : C.card2, r: 8 });
    ui.text(t('news.' + k), x + 60, ry + 33, { size: 21, maxW: 320 });
    ui.text(vals[k], x + 390, ry + 33, { size: 21, weight: 'bold', maxW: 140 });
    if (m.answered != null) { const pt = res.parts[k]; ui.rect(x + 530, ry + 6, 56, 38, { fill: pt === 3 ? C.bad : pt === 2 ? C.warn : pt === 1 ? '#c7b23a' : C.ok, r: 8 }); ui.text(String(pt), x + 558, ry + 33, { size: 22, weight: 'bold', align: 'center' }); }
  });
  if (m.answered == null) {
    ui.text(t('news.ask'), x + 640, y + 160, { size: 25, weight: 'bold', maxW: 420 });
    m.options.forEach((v, i) => ui.button('nv_' + v, x + 640 + (i % 3) * 140, y + 190 + Math.floor(i / 3) * 104, 126, 90, String(v), () => { m.answered = v; app.act.answerNews(v, res.total); }, { size: 40, align: 'center' }));
    ui.wrap(t('news.hint'), x + 640, y + 430, 420, { size: 19, color: C.dim });
  } else {
    const ok = m.answered === res.total;
    ui.text(ok ? t('news.correct', { v: res.total }) : t('news.wrong', { a: m.answered, v: res.total }), x + 640, y + 170, { size: 28, weight: 'bold', color: ok ? C.ok : C.bad, maxW: 430 });
    ui.rect(x + 640, y + 200, 420, 60, { fill: res.band.colour, r: 10 }); ui.text(t(res.band.label), x + 850, y + 240, { size: 24, weight: 'bold', align: 'center', maxW: 400 });
    ui.wrap(t(res.band.response), x + 640, y + 300, 420, { size: 20, color: '#d0dbe6' });
  }
  ui.button('m_close', x + w - 260, y + h - 104, 220, 80, m.answered != null ? t('done') : t('cancel'), () => app.act.closeModal(), { tone: m.answered != null ? 'primary' : 'ghost', align: 'center' });
}

function ecgModal(ui, app, m, x, y, w, h) {
  ui.text(t('ecg.title'), x + 40, y + 56, { size: 30, weight: 'bold' });
  const iw = w - 60, ih = iw * (m.canvas.height / m.canvas.width);
  ui.ctx.drawImage(m.canvas, x + 30, y + 76, iw, Math.min(ih, h - 180));
  ui.button('ecg_reveal', x + 40, y + h - 96, 330, 76, m.reveal ? t('ecg.shown') : t('ecg.reveal'), () => app.act.revealEcg(), { tone: m.reveal ? 'ghost' : 'normal', align: 'center', size: 21 });
  ui.button('ecg_show', x + 390, y + h - 96, 340, 76, t('ecg.show'), () => { app.act.closeModal(); app.act.perform('call_doctor'); }, { tone: 'primary', align: 'center', size: 21 });
  ui.button('m_close', x + w - 260, y + h - 96, 220, 76, t('close'), () => app.act.closeModal(), { tone: 'ghost', align: 'center' });
}

function medModal(ui, app, m, x, y, w, h) {
  const a = ACTION[m.id], S = app.session;
  ui.text(t('med.title', { label: aLabel(a) }), x + 40, y + 76, { size: 32, weight: 'bold', maxW: w - 80 });
  ui.text(aSub(a), x + 40, y + 116, { size: 21, color: C.dim });
  const rx = a.rx === 'pgd' ? t('auth.pgd') : a.rx === 'emergency' ? t('auth.emergency') : (S.flags.prescribed ? t('auth.rx') : t('auth.none'));
  const idOk = S.first('id_check') != null || S.first('introduce') != null;
  const checks = [
    [t('med.patient'), idOk ? t('med.idOk') : t('med.idNo'), idOk],
    [t('med.allergy'), S.flags.allergyKnown ? t('med.allergyOk') : t('med.allergyNo'), !!S.flags.allergyKnown],
    [t('med.auth'), rx, a.rx !== 'rx' || !!S.flags.prescribed],
    [t('med.dose'), aSub(a) || aLabel(a), true],
  ];
  checks.forEach(([k, v, ok], i) => {
    const ry = y + 160 + i * 86;
    ui.rect(x + 40, ry, w - 80, 74, { fill: C.card, r: 10 });
    ui.text(ok ? '✓' : '!', x + 76, ry + 50, { size: 34, weight: 'bold', color: ok ? C.ok : C.warn, align: 'center' });
    ui.text(k, x + 120, ry + 32, { size: 21, weight: 'bold' });
    ui.text(v, x + 120, ry + 60, { size: 19, color: ok ? '#c9d5e2' : C.warn, maxW: w - 200 });
  });
  ui.button('m_no', x + 40, y + h - 110, 300, 84, t('cancel'), () => app.act.closeModal(), { tone: 'ghost', align: 'center' });
  ui.button('m_yes', x + w - 360, y + h - 110, 320, 84, t('med.give'), () => { app.act.closeModal(); app.act.perform(m.id, true); }, { tone: 'primary', align: 'center', size: 28 });
}

function keypadModal(ui, app, m, x, y, w, h) {
  ui.text(m.purpose === 'ai' ? t('ai.code') : t('key.title'), x + 40, y + 70, { size: 32, weight: 'bold' });
  ui.text(m.purpose === 'ai' ? (app.aiInfo === 'code' ? t('ai.badCode') : ' ') : t('key.sub'), x + 40, y + 106, { size: 19, color: m.purpose === 'ai' ? C.warn : C.dim, maxW: w - 80 });
  ui.rect(x + 40, y + 126, w - 80, 70, { fill: '#0b1118', stroke: C.accent, r: 12 });
  ui.text(m.value + (Math.floor(Date.now() / 500) % 2 ? '▏' : ' '), x + 64, y + 174, { size: 40, weight: 'bold' });
  const keys = '1234567890QWERTYUIOPASDFGHJKLZXCVBNM-'.split('');
  keys.forEach((k, i) => {
    const row = i < 10 ? 0 : i < 20 ? 1 : i < 29 ? 2 : 3, col = i < 10 ? i : i < 20 ? i - 10 : i < 29 ? i - 20 : i - 29;
    const kx = x + 40 + col * 102 + (row === 2 ? 50 : row === 3 ? 100 : 0), ky = y + 214 + row * 92;
    ui.button('k_' + k, kx, ky, 94, 84, k, () => { if (m.value.length < 16) m.value += k; }, { size: 30, align: 'center' });
  });
  ui.button('k_back', x + w - 250, y + 214 + 3 * 92, 210, 84, '⌫', () => { m.value = m.value.slice(0, -1); }, { size: 30, align: 'center', tone: 'ghost' });
  ui.button('k_clear', x + 40, y + h - 104, 220, 80, t('key.clear'), () => { m.value = ''; }, { tone: 'ghost', align: 'center' });
  ui.button('k_cancel', x + w - 520, y + h - 104, 220, 80, t('cancel'), () => app.act.closeModal(), { tone: 'ghost', align: 'center' });
  ui.button('k_ok', x + w - 280, y + h - 104, 240, 80, t('key.ok'), () => { app.act.setLearner(m.value); }, { tone: 'primary', align: 'center', disabled: !m.value });
}

// ---------------------------------------------------------------- debrief
function debrief(ui, app) {
  const D = app.debrief, sc = app.scenario, S = app.session;
  ui.text(t('deb.title', { title: tx(sc.title) }), 40, 64, { size: 32, weight: 'bold', maxW: 1200 });
  ui.text(t('deb.meta', { name: S.pname(), t: fmt(D.t), o: t('out.' + D.outcome), a: D.initialNews, b: D.finalNews }), 40, 100, { size: 20, color: C.dim, maxW: 1200 });
  const { ctx } = ui, cx = 190, cy = 250, r = 100;
  ctx.lineWidth = 22; ctx.strokeStyle = '#223142'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  const col = D.pct >= 80 ? C.ok : D.pct >= 60 ? C.warn : C.bad;
  ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * D.pct) / 100); ctx.stroke();
  ui.text(`${D.pct}%`, cx, cy + 16, { size: 54, weight: 'bold', align: 'center' });
  ui.text(D.pct >= 80 ? t('deb.good') : D.pct >= 60 ? t('deb.mid') : t('deb.low'), cx, cy + 140, { size: 21, weight: 'bold', align: 'center', color: col, maxW: 340 });
  let dy = 430;
  for (const [k, d] of Object.entries(D.domains)) {
    const pc = Math.round((d.got / d.max) * 100);
    ui.text(t('dom.' + k), 40, dy, { size: 19 }); ui.text(`${pc}%`, 340, dy, { size: 19, align: 'right', weight: 'bold' });
    ui.rect(40, dy + 10, 300, 12, { fill: '#223142', r: 6 }); ui.rect(40, dy + 10, Math.max(12, 3 * pc), 12, { fill: pc >= 80 ? C.ok : pc >= 60 ? C.warn : C.bad, r: 6 });
    dy += 50;
  }
  if (D.criticalMissed.length) ui.wrap(t('deb.missed', { x: D.criticalMissed.map((i) => tx(i.label)).join('; ') }), 40, dy + 4, 320, { size: 17, color: '#ff8a8f', maxLines: 3 });
  if (app.saveStatus) ui.text(app.saveStatus, 40, 690, { size: 15, color: C.dim, maxW: 330 });

  const tabs = [...(D.journey ? [['journey', t('deb.journey')]] : []), ['actions', t('deb.actions')], ['trends', t('deb.trends')], ['timeline', t('deb.timeline')], ['reflect', t('deb.reflect')]];
  const five = tabs.length > 4, tw = five ? 141 : 168, tg = five ? 5 : 10;
  tabs.forEach(([id, l], i) => ui.button('dt_' + id, 390 + i * (tw + tg), 126, tw, 58, l, () => { app.debriefTab = id; app.scroll = 0; }, { selected: app.debriefTab === id, align: 'center', size: five ? 17 : 21 }));
  ui.button('sup', five ? 1126 : 1110, 126, five ? 60 : 66, 58, '▲', () => { app.scroll = Math.max(0, app.scroll - 2); }, { tone: 'ghost', align: 'center' });
  ui.button('sdn', five ? 1192 : 1186, 126, five ? 60 : 66, 58, '▼', () => { app.scroll += 2; }, { tone: 'ghost', align: 'center' });
  ui.rect(390, 196, 862, 490, { fill: C.card, r: 14 });
  ({ journey: dJourney, actions: dActions, trends: dTrends, timeline: dTimeline, reflect: dReflect })[app.debriefTab](ui, app, D);
  ui.button('retry', 390, 700, 420, 84, t('deb.retry'), () => app.act.retry(), { tone: 'primary', align: 'center', size: 25 });
  ui.button('menu', 832, 700, 420, 84, t('deb.menu'), () => app.act.menu(), { tone: 'ghost', align: 'center', size: 25 });
}

// The patient's journey through the department, from arrival to leaving for the cath lab.
function dJourney(ui, app, D) {
  const J0 = D.journey || [], x0 = 450, x1 = 1200, y = 330;
  const J = [...J0.filter((j) => j.t != null).sort((a, b) => a.t - b.t), ...J0.filter((j) => j.t == null)];
  const tmax = Math.max(60, D.t, ...J.map((j) => j.t || 0));
  const X = (tt) => x0 + (tt / tmax) * (x1 - x0);
  ui.text(t('deb.journeyTitle'), 420, 240, { size: 24, weight: 'bold', color: C.accent2 });
  ui.rect(x0, y - 4, x1 - x0, 8, { fill: '#2b3b4c', r: 4 });
  const done = J.filter((j) => j.t != null);
  if (done.length) ui.rect(x0, y - 4, Math.max(8, X(Math.max(...done.map((j) => j.t))) - x0), 8, { fill: C.accent, r: 4 });
  J.forEach((j, i) => {
    const has = j.t != null, late = has && j.target != null && j.t > j.target;
    const cx = has ? X(j.t) : x1 - 10 - (J.length - 1 - i) * 4;
    ui.rect(cx - 11, y - 11, 22, 22, { fill: !has ? '#3a4a5a' : late ? C.warn : C.ok, r: 11 });
    if (has) ui.text(String(i + 1), cx, y + 7, { size: 15, weight: 'bold', align: 'center', color: '#0b1118' });
  });
  // list with times and targets
  let ly = 380;
  J.forEach((j, i) => {
    const has = j.t != null, late = has && j.target != null && j.t > j.target;
    const mark = !has ? ['○', C.dim] : late ? ['◐', C.warn] : ['●', C.ok];
    ui.text(mark[0], 432, ly, { size: 22, color: mark[1], align: 'center' });
    ui.text(`${i + 1}. ${tx(j.label)}`, 456, ly, { size: 20, weight: '600', maxW: 520 });
    ui.text(has ? fmt(j.t) : t('deb.notReached'), 1060, ly, { size: 20, color: mark[1], align: 'right', weight: 'bold' });
    if (j.target != null) ui.text(t('deb.target', { t: fmt(j.target) }), 1236, ly, { size: 16, color: C.dim, align: 'right' });
    ly += 40;
  });
}

function dActions(ui, app, D) {
  let y = 236;
  for (const it of D.items.slice(app.scroll)) {
    const why = tx(it.why);
    const hgt = 34 + ui.measureWrap(why, 760, { size: 17 });
    if (y + hgt > 680) break;
    const mark = it.t == null ? ['✗', C.bad] : it.onTime ? ['✓', C.ok] : ['◐', C.warn];
    ui.text(mark[0], 420, y, { size: 26, weight: 'bold', color: mark[1], align: 'center' });
    ui.text(tx(it.label) + (it.critical ? t('deb.critical') : ''), 446, y, { size: 20, weight: '600', maxW: 640 });
    ui.text(it.t == null ? t('deb.notDone') : `${fmt(it.t)}${it.onTime ? '' : t('deb.late')}`, 1236, y, { size: 18, color: mark[1], align: 'right' });
    ui.wrap(why, 446, y + 26, 760, { size: 17, color: C.dim });
    y += hgt + 10;
  }
  for (const a of D.avoid.filter((x) => x.hit)) { if (y > 660) break; ui.text('✗', 420, y, { size: 24, color: C.bad, align: 'center' }); ui.text(t('deb.avoid', { x: tx(a.label) }), 446, y, { size: 19, color: '#ff8a8f', maxW: 780 }); y += 34; }
}

function dTrends(ui, app, D) {
  const { ctx } = ui, x0 = 440, y0 = 230, w = 780, h = 400;
  const T = D.trend, tmax = Math.max(60, T[T.length - 1].t);
  ctx.strokeStyle = '#2b3b4c'; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(x0, y0 + (h * i) / 4); ctx.lineTo(x0 + w, y0 + (h * i) / 4); ctx.stroke(); }
  const it = getLang() === 'it';
  const series = [['hr', it ? 'FC' : 'HR', '#20ff6a', 30, 180], ['sbp', it ? 'PAS' : 'SBP', '#f2f2f2', 40, 200], ['spo2', 'SpO₂', '#36d6ff', 70, 100], ['rr', it ? 'FR' : 'RR', '#ffe94a', 0, 45], ['news', 'NEWS2', '#ff6b6b', 0, 20]];
  series.forEach(([k, label, col, lo, hi], si) => {
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath();
    T.forEach((p, i) => { const x = x0 + (p.t / tmax) * w, yy = y0 + h - ((p[k] - lo) / (hi - lo)) * h; i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); });
    ctx.stroke();
    ui.rect(x0 + si * 150, y0 + h + 22, 20, 20, { fill: col, r: 4 }); ui.text(label, x0 + si * 150 + 28, y0 + h + 39, { size: 18 });
  });
  D.items.filter((i) => i.critical && i.t != null).forEach((itm, i) => { const x = x0 + (itm.t / tmax) * w; ctx.strokeStyle = 'rgba(180,140,255,0.6)'; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + h); ctx.stroke(); ctx.setLineDash([]); ui.text(tx(itm.label).split(' ')[0], x + 4, y0 + 16 + (i % 4) * 20, { size: 15, color: C.coach }); });
  ui.text('0', x0, y0 + h + 16, { size: 14, color: C.dim }); ui.text(fmt(tmax), x0 + w, y0 + h + 16, { size: 14, color: C.dim, align: 'right' });
}

function dTimeline(ui, app) {
  const S = app.session; let y = 236;
  for (const e of S.log.slice(app.scroll)) {
    const txt = LOG_TAG[e.type] + e.text; const hh = ui.measureWrap(txt, 740, { size: 18 });
    if (y + hh > 680) break;
    ui.text(fmt(e.t), 410, y, { size: 16, color: '#6f8396' });
    ui.wrap(txt, 476, y, 740, { size: 18, color: LOG_COL[e.type] || C.text });
    y += hh + 6;
  }
}

function dReflect(ui, app, D) {
  let y = 240;
  ui.text(t('deb.reflect'), 420, y, { size: 24, weight: 'bold', color: C.accent2 }); y += 40;
  for (const q of tx(app.scenario.reflection)) y += ui.wrap('• ' + q, 420, y, 800, { size: 20 }) + 12;
  if (D.safety.length) {
    y += 10; ui.text(t('deb.safety'), 420, y, { size: 24, weight: 'bold', color: '#ff8a8f' }); y += 36;
    for (const s of D.safety.slice(app.scroll, app.scroll + 6)) { if (y > 660) break; y += ui.wrap(`${fmt(s.t)}  ${s.text}`, 420, y, 800, { size: 17, color: '#ffc2c5' }) + 6; }
  }
}
