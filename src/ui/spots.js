// The things the nurse can use in the bay, and what each one offers (single-scenario,
// no-screen build). Every choice is an existing session action, so scoring, timing and
// the debrief work exactly as before.
import { ACTION, aLabel, aSub } from '../sim/actions.js';
import { t, tx } from '../i18n/i18n.js';

export function buildSpots({ world, env, patient, colleague, receiver, app, act }) {
  const S = () => app.session;
  const running = () => app.state === 'running' && !!S() && S().running && !S().ended;
  const briefing = () => app.state === 'briefing' && !!S();
  const hint = () => t(app.xr ? 'w.hintXR' : 'w.hintDesk');

  // one choice for a session action: disabled (with the reason) when it cannot be done now
  const choice = (id, label) => {
    const s = S(); const a = ACTION[id];
    const c = s ? s.canDo(id) : { ok: false };
    const done = s && s.first(id) != null;
    return {
      id, label: label || aLabel(a), badge: done ? '✓' : null, disabled: !c.ok,
      sub: !c.ok ? (c.busy ? t('why.busy') : c.why || '') : aSub(a),
      onClick: () => act.doAction(id),
    };
  };
  const spot = (o) => world.add({ hint, ...o });

  // ---------------------------------------------------------------- people
  spot({ id: 'giulia', parent: colleague.root, size: [0.5, 0.9, 0.4], offset: [0, 1.25, 0], tagUp: 0.55,
    label: () => t('w.giulia'), visible: () => briefing() && colleague.visible && colleague.state === 'standing',
    choices: () => {
      const s = S(), c = app.scenario.colleague;
      return [
        ...c.questions.map((q) => ({ id: q.id, label: tx(q.q), badge: s.flags.colleagueAsked[q.id] != null ? '✓' : null, onClick: () => act.askColleague(q.id) })),
        { id: 'repeat', label: t('w.repeat'), onClick: () => act.repeatHandover() },
        { id: 'takeover', label: t('w.takeover'), sub: t('w.takeoverSub'), onClick: () => act.start() },
      ];
    } });
  spot({ id: 'marco', parent: receiver.root, size: [0.5, 0.9, 0.4], offset: [0, 1.25, 0], tagUp: 0.55,
    label: () => t('w.marco'), visible: () => running() && receiver.visible && receiver.state === 'standing',
    choices: () => [choice('handover_cath')] });

  // the patient: talk (head) and examine (body). Pulse, skin, capillary refill and chest by grip as before.
  const bone = (n) => (patient.loaded ? patient.b[n] : null);
  spot({ id: 'talk', size: 0.13, tagUp: 0.2, label: () => t('w.talk', { first: S() ? S().fname() : '' }), visible: () => running() && patient.loaded,
    follow: () => bone('Head'),
    choices: () => ['introduce', 'id_check', 'undress', 'q_feel', 'q_onset', 'q_pain', 'q_history', 'q_meds', 'q_allergy', 'q_reassure'].map((id) => choice(id)) });
  spot({ id: 'examine', size: [0.42, 0.42, 0.3], tagUp: 0.02, label: () => t('w.examine'), visible: () => running() && patient.loaded,
    follow: () => bone('Spine2'),
    choices: () => [...['look', 'airway', 'breathing', 'circulation', 'disability', 'exposure'].map((id) => choice(id)), { id: 'feel', label: t('w.feel'), sub: t('w.feelSub'), disabled: true, onClick: () => {} }] });

  // ---------------------------------------------------------------- equipment
  const K = env.kit;
  spot({ id: 'monitor', parent: env.monitor.group, size: [0.42, 0.3, 0.12], label: () => t('w.monitor'), visible: running,
    choices: () => ['monitor', 'obs_set', 'nibp', 'silence'].map((id) => choice(id)) });
  spot({ id: 'ecg', parent: K.ecg.machine, size: [0.4, 0.26, 0.34], offset: [0, 0.08, 0], label: () => t('w.ecg'), visible: running,
    choices: () => [choice('ecg12'), ...(S() && S().flags.ecg12 != null ? [{ id: 'view', label: t('w.viewEcg'), onClick: () => act.openEcgPaper() }] : [])] });
  spot({ id: 'defib', parent: K.ecg.defib, size: [0.36, 0.24, 0.28], offset: [0, 0.1, 0], label: () => t('w.defib'), visible: running,
    choices: () => [choice('pads')] });
  spot({ id: 'aspirin', parent: K.tray.aspirin, size: 0.05, offset: [0, 0.02, 0], tagUp: 0.07, label: () => aLabel(ACTION.aspirin), visible: running, choices: () => [choice('aspirin', t('w.give', { x: aLabel(ACTION.aspirin) }))] });
  spot({ id: 'gtn', parent: K.tray.gtn, size: 0.05, offset: [0, 0.04, 0], tagUp: 0.08, label: () => aLabel(ACTION.gtn), visible: running, choices: () => [choice('gtn', t('w.give', { x: aLabel(ACTION.gtn) }))] });
  spot({ id: 'morphine', parent: K.tray.morphine, size: 0.055, tagUp: 0.07, label: () => aLabel(ACTION.morphine), visible: running, choices: () => [choice('morphine', t('w.give', { x: aLabel(ACTION.morphine) }))] });
  spot({ id: 'ivtray', parent: K.tray.cannula, size: 0.08, offset: [0.03, 0, 0.04], tagUp: 0.08, label: () => t('w.ivtray'), visible: running,
    choices: () => ['iv', 'bm', 'vbg'].map((id) => choice(id)) });
  spot({ id: 'oxygen', parent: env.flowmeter.group, size: [0.14, 0.26, 0.14], label: () => t('w.oxygen'), visible: running,
    choices: () => ['o2_nc', 'o2_nrb', 'o2_off'].map((id) => choice(id)) });
  spot({ id: 'phone', parent: K.phone, size: [0.16, 0.24, 0.12], label: () => t('w.phone'), visible: running,
    choices: () => ['call_doctor', 'call_nic', 'call_2222'].map((id) => choice(id)) });
  spot({ id: 'gel', parent: env.gel, size: [0.14, 0.24, 0.14], label: () => t('w.gel'), visible: running, direct: true,
    choices: () => [choice('hygiene')] });
  spot({ id: 'bed', parent: K.bedCtl, size: [0.08, 0.2, 0.1], tagUp: 0.12, label: () => t('w.bed', { pos: S() ? t('w.pos_' + S().position) : '' }), visible: running,
    choices: () => ['pos_sit', 'pos_semi', 'pos_flat'].map((id) => choice(id)) });
  spot({ id: 'chart', parent: K.chart, size: [0.26, 0.34, 0.06], tagUp: 0.24, label: () => t('w.chart'), visible: running,
    choices: () => [
      { id: 'status', label: t('w.status'), onClick: () => act.statusCard() },
      { id: 'pause', label: S() && S().running ? t('w.pause') : t('w.resume'), onClick: () => act.pause() },
      { id: 'end', label: t('w.end'), sub: t('w.endSub'), onClick: () => act.endCase() },
    ] });
}
