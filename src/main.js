// ED Nurse VR Simulator: application bootstrap.
// WebXR (immersive-vr) for the Meta Quest Browser (tuned for Quest 2), with a desktop preview mode.
import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildEnvironment } from './world/environment.js';
import { optimizeStatic, hideTaggedParts } from './world/optimize.js';
import { SPAWN, spawnYaw, placeWow } from './world/layout.js';
import { applyBake } from './world/bake.js';
import { PatientMonitor } from './world/monitor.js';
import { drawECG12 } from './world/ecg12.js';
import { Patient } from './patient/patient.js';
import { Colleague } from './patient/colleague.js';
import { AudioEngine } from './core/audio.js';
import { Speech } from './core/speech.js';
import { VoiceBank } from './core/voicebank.js';
import { Panel, Subtitle } from './ui/panel.js';
import { renderMain } from './ui/screens.js';
import { WorldUI } from './ui/world.js';
import { buildSpots } from './ui/spots.js';
import { Input } from './xr/input.js';
import { Palpation } from './patient/palpation.js';
import { PatientMind } from './patient/mind.js';
import { RealtimePatient } from './ai/realtime.js';
import { personaInstructions, detectIntents, voiceFor, SPEED } from './ai/persona.js';
import { SCENARIOS, SCENARIO } from './sim/scenarios.js';
import { Session } from './sim/session.js';
import { ACTION, aLabel } from './sim/actions.js';
import { news2 } from './sim/news2.js';
import { t, tx, setLang, getLang, onLang } from './i18n/i18n.js';

const params = new URLSearchParams(location.search);
const UA = navigator.userAgent;
const IS_QUEST2 = /Quest 2/.test(UA);
// quality: low = Quest 2 (default on that headset), default = Quest 3/3S, ultra = Quest 3/Pro sharper text
const QUALITY = params.get('quality') || (IS_QUEST2 ? 'low' : 'default');
const LOW = QUALITY === 'low';

// ------------------------------------------------------------------ config (optional config.json next to index.html)
const DEFAULT_CONFIG = { institution: '', cohort: '', resultsEndpoint: '', resultsKey: '', aiRelay: '', defaultLang: '', requireLearnerId: false, coach: true, speed: 1, voice: true, scenarios: {} };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be unavailable */ } },
};
async function loadConfig() {
  try { const r = await fetch('config.json', { cache: 'no-cache' }); if (r.ok) return { ...DEFAULT_CONFIG, ...(await r.json()) }; } catch (e) { /* no config: defaults */ }
  return { ...DEFAULT_CONFIG };
}

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = LOW ? 1.08 : 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;            // updated at a reduced rate below
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(LOW ? 1.0 : QUALITY === 'ultra' ? 0.3 : 0.6);
renderer.xr.setFramebufferScaleFactor(QUALITY === 'ultra' ? 1.3 : LOW ? 0.95 : 1.0);
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1c2026');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = LOW ? 0.55 : 0.38;

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.03, 60);
const rig = new THREE.Group(); rig.name = 'rig';
rig.add(camera); scene.add(rig);
camera.position.set(0, 1.62, 0);

// ------------------------------------------------------------------ world
// ?room=<id>: build on a 3D scan of a real room (assets/rooms/<id>/room.json, made by tools/scan-room)
const ROOM_ID = new URLSearchParams(location.search).get('room');
const ROOM = ROOM_ID ? await fetch(`assets/rooms/${encodeURIComponent(ROOM_ID)}/room.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
if (ROOM_ID && !ROOM) console.warn('[room] not found:', ROOM_ID);
const env = buildEnvironment(scene, { low: LOW, room: ROOM, lang: /lang=en/.test(location.search) ? 'en' : 'it' });
placeWow(env);
const perf = optimizeStatic(env.root, env.dynamic);
const audio = new AudioEngine(camera);
audio.attachMonitor(env.monitor.group);
audio.attachWall(env.flowmeter.group);
const monitor = new PatientMonitor(env.monitor.screen, audio, { fps: LOW ? 15 : 24 });
const patient = new Patient(scene, { low: LOW });
// the patient's behaviour AI: attention, self-touch, comfort moves, unprompted speech, gestures
const mind = new PatientMind(patient);
mind.onSay = (key, text) => { const S = app.session; if (S && S.running && !S.ended) S.say(text, 'patient', 'mind_' + key); };
const DOOR = new THREE.Vector3(0.15, 1.5, 2.8);
const mindCtx = (() => {
  const cam = new THREE.Vector3(), dir = new THREE.Vector3(), mon = new THREE.Vector3(), h1 = new THREE.Vector3(), h2 = new THREE.Vector3();
  return (S) => {
    camera.getWorldPosition(cam); camera.getWorldDirection(dir); env.monitor.screen.getWorldPosition(mon);
    const aiBusy = !!(app.ai && ['thinking', 'speaking', 'listening'].includes(app.ai.state));
    return {
      session: S, running: app.state === 'running' && S.running, briefing: app.state === 'briefing',
      cam, camDir: dir, monitorPos: mon, doorPos: DOOR,
      speakers: [
        { id: 'giulia', visible: colleague.visible, speaking: colleague.isSpeaking, walking: colleague.state === 'walking', head: colleague.headWorldPosition(h1) },
        { id: 'marco', visible: receiver.visible, speaking: receiver.isSpeaking, walking: receiver.state === 'walking', head: receiver.headWorldPosition(h2) },
      ],
      alarm: monitor.alarm && !(S.t < (monitor.silencedUntil || 0)) ? monitor.alarm.level : null,
      aiListening: !!(app.ai && app.ai.state === 'listening'),
      canSpeak: !app.modal && !aiBusy && !colleague.isSpeaking && !receiver.isSpeaking && !patient.speakingNow && !(speech.synth && speech.synth.speaking),
    };
  };
})();
const mouthAnchor = new THREE.Object3D(); scene.add(mouthAnchor); audio.attachPatient(mouthAnchor);
patient.onCough = () => audio.cough();
// the triage nurse who brings the patient in and hands over at the bedside (scenarios with sc.colleague)
const colleague = new Colleague(scene, { low: LOW });
const COLLEAGUE_POS = new THREE.Vector3(0.74, 0, -0.1);                   // across the trolley, in the nurse's view
let COLLEAGUE_EXIT = [{ x: 0.72, z: 0.6 }, { x: 0.5, z: 1.25 }, { x: 0.25, z: 2.3 }, { x: 0.1, z: 3.4 }];   // out through the bay opening
// the receiving nurse (cath lab) who walks in from the corridor to take the patient (sc.receiver)
const receiver = new Colleague(scene, { low: LOW });
let RECEIVER_PATH = [{ x: 0.1, z: 3.6 }, { x: 0.25, z: 2.3 }, { x: 0.55, z: 1.3 }, { x: 0.74, z: 0.65 }, { x: 0.74, z: 0.22 }];
// in a scanned room, staff come and go through its door
if (ROOM && ROOM.entry) { RECEIVER_PATH = ROOM.entry; COLLEAGUE_EXIT = [{ x: 0.9, z: 0.5 }, ...ROOM.entry.slice(0, -1).reverse()]; }
const speech = new Speech();
// Cancelling speech also stops a handover that is being spoken (lines chained by callbacks).
let talkToken = 0, subtitleOn = 'patient';
{ const cancel = speech.cancel.bind(speech); speech.cancel = () => { talkToken++; colleague.stopSpeaking(); cancel(); }; }
const voices = new VoiceBank(audio); voices.load();

// During the case the nurse starts at the foot of the trolley, facing the patient, with the
// colleague on his right and the equipment on the left.
const CASE_SPAWN = new THREE.Vector3(-0.3, 0, 1.22);
const CASE_YAW = Math.atan2(-(0.05 - CASE_SPAWN.x), -(-0.6 - CASE_SPAWN.z));
function respawn() {
  const inCase = typeof app !== 'undefined' && (app.state === 'briefing' || app.state === 'running');
  rig.position.copy(inCase ? CASE_SPAWN : SPAWN);
  rig.rotation.set(0, inCase ? CASE_YAW : spawnYaw + (renderer.xr.isPresenting ? 0 : 0.28), 0); if (input) { input.yaw = rig.rotation.y; input.pitch = -0.14; } }

// ------------------------------------------------------------------ UI panel (menu and debrief), floating beside the spawn point
const panel = new Panel({ w: 1280, h: 800, worldWidth: 0.64 });
const subtitle = new Subtitle(); scene.add(subtitle.mesh);
// Panel size (menu setting): M = original, L = default (about a third larger), XL.
const PANEL_SIZES = { M: 0.64, L: 0.86, XL: 1.04 };
let panelScale = 1;
function setPanelSize(k) { panelScale = (PANEL_SIZES[k] || PANEL_SIZES.L) / 0.64; panel.mesh.scale.setScalar(panelScale); if (panel.mesh.parent === env.wow.screenAnchor) dockPanel(); }
function dockPanel() {
  env.wow.screenAnchor.add(panel.mesh);
  // keep the bottom edge clear of the work surface when the panel is larger
  panel.mesh.position.set(0, Math.max(0, 0.2 * panelScale - 0.2) + 0.01 * (panelScale - 1), 0.004); panel.mesh.rotation.set(0, 0, 0);
}
dockPanel();
function summonPanel() {
  const head = camera.getWorldPosition(new THREE.Vector3());
  const yaw = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
  const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  scene.attach(panel.mesh);
  panel.mesh.position.copy(head).addScaledVector(fwd, 0.5 + 0.26 * panelScale).add(new THREE.Vector3(0, -0.16 - 0.04 * (panelScale - 1), 0));
  panel.mesh.rotation.set(-0.2, yaw, 0, 'YXZ');
}

// ------------------------------------------------------------------ app state
const app = {
  state: 'menu', scenarios: SCENARIOS, scenario: null, session: null, tab: 'assess', modal: null, debrief: null,
  debriefTab: 'actions', scroll: 0, logScroll: 0, loading: null, panel, saveStatus: '',
  settings: { coach: true, speed: 1, voice: true }, xr: false, speechAvailable: false,
  config: { ...DEFAULT_CONFIG }, learner: store.get('edvr.learner', ''), variant: {}, quality: QUALITY, perf,
};
panel.render = (ui) => renderMain(ui, app);
let avatarId = null;

async function ensureColleague(sc) {
  const c = sc.colleague;
  if (!c) { colleague.hide(); return; }
  app.loading = t('loadingPatient'); panel.invalidate();
  await colleague.load(c.avatar, 'assets/patients/', { scrubs: c.scrubs, badge: tx(c.badge), sheet: tx(c.sheet) });
  colleague.placeAt(COLLEAGUE_POS, CASE_SPAWN);
  app.loading = null; renderer.shadowMap.needsUpdate = true; panel.invalidate();
}

// A member of staff says one line: lip-sync, subtitle above their head, then onDone (also if TTS never ends).
function staffSay(person, cfg, text, onDone) {
  if (!cfg || !person.visible) { if (onDone) onDone(); return 0; }
  const tok = talkToken; let fired = false;
  const done = () => { if (fired) return; fired = true; if (tok === talkToken && onDone) onDone(); };
  const dur = speech.speak(text, { ...cfg.voice, lang: getLang() }, done);
  setTimeout(done, (dur * 1.6 + 1.5) * 1000);
  person.speak(text, dur);
  subtitleOn = person === receiver ? 'receiver' : 'colleague';
  subtitle.show(`${tx(cfg.name)} · ${tx(cfg.role)}`, text, 'staff', dur);
  return dur;
}
const colleagueSay = (text, onDone) => staffSay(colleague, app.scenario && app.scenario.colleague, text, onDone);
async function receiverArrives() {
  const sc = app.scenario, r = sc && sc.receiver, S = app.session; if (!r || !S) return;
  await receiver.load(r.avatar, 'assets/patients/', { scrubs: r.scrubs, badge: tx(r.badge), board: false });
  if (app.session !== S || S.ended) return;
  receiver.arrive(RECEIVER_PATH, CASE_SPAWN);
  const wait = () => { if (app.session !== S) return; if (receiver.arrived) { patient.lookAt(receiver.headWorldPosition(), 1.5); staffSay(receiver, r, tx(r.greet)); } else setTimeout(wait, 200); };
  wait();
}

async function ensureAvatar(id) {
  if (avatarId === id && patient.loaded) return;
  app.loading = t('loadingPatient'); panel.invalidate();
  await patient.load(id, 'assets/patients/');
  avatarId = id; app.loading = null; renderer.shadowMap.needsUpdate = true; panel.invalidate();
}

function resetBedside() {
  subtitle.mesh.visible = false; speech.cancel();
  monitor.reset(); audio.alarm(null); audio.setOxygen(null);
  env.iv.bagGroup.visible = false;
  receiver.hide();
  patient.setUndressed(false);
  patient.setDevices({ monitor: false, o2: null, iv: false, fluids: false, pads: false }, env);
}
// A short fade to black (the moment he undresses behind the nurse's help), then back.
const fade = (() => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
  m.position.z = -0.12; m.renderOrder = 999; m.frustumCulled = false; m.visible = false; camera.add(m);
  const F = { k: 0, target: 0, onDark: null, hold: 0 };
  F.run = (onDark) => { F.target = 1; F.onDark = onDark; };
  F.update = (dt) => {
    if (F.k >= 0.99 && F.onDark) { const f = F.onDark; F.onDark = null; f(); F.hold = 0.7; }
    if (F.hold > 0) { F.hold -= dt; if (F.hold <= 0) F.target = 0; }
    F.k += THREE.MathUtils.clamp(F.target - F.k, -dt / 0.6, dt / 0.35);
    m.material.opacity = F.k; m.visible = F.k > 0.002;
  };
  return F;
})();

async function say(text, who, key) {
  const sc = app.scenario, S = app.session, lang = getLang();
  if (!S || !sc) return;                               // a delayed line from a session that has been closed
  subtitleOn = 'patient';
  // the receiving nurse answers in person when he is at the bedside
  if (who === 'staff' && sc.receiver && receiver.visible && text.includes(tx(sc.receiver.name))) {
    staffSay(receiver, sc.receiver, text.replace(/^[^"“]*["“]/, '').replace(/["”]\s*$/, ''));
    return;
  }
  const label = who === 'patient' ? S.fname() : t('team');
  const spoken = who === 'patient' ? text : text.replace(/^[^"“]*["“]/, '').replace(/["”]\s*$/, '');
  if (who === 'patient' && app.settings.voice && app.ai && app.ai.connected) { app.ai.sayLine(spoken, aiPersona()); return; }
  if (who === 'patient' && app.settings.voice) {
    const clip = voices.find(lang, sc.id, key, S.opts.variant);
    if (clip) {
      try { const r = await voices.play(clip, audio.voiceDest()); if (r) { patient.speakAudio(r.analyser, r.duration); mind.onSpeech(spoken, r.duration); subtitle.show(label, text, who, r.duration); return; } } catch (e) { /* fall back to TTS */ }
    }
  }
  const voice = who === 'patient' ? { ...sc.voice, lang } : { gender: /dott\.ssa|Patel|Okoye|Ferrari/.test(text) ? 'female' : 'male', rate: 1.05, pitch: 1, lang };
  const dur = app.settings.voice ? speech.speak(spoken, voice) : spoken.split(/\s+/).length / 2.6;
  if (who === 'patient') { patient.speak(spoken, dur); mind.onSpeech(spoken, dur); }
  subtitle.show(label, text, who, dur);
}

function hooks() {
  return {
    onLog: (e) => {
      panel.invalidate();
      if (!worldOn() || !['finding', 'event', 'warn', 'coach'].includes(e.type)) return;
      const S = app.session, lastA = S && S.actions.length ? ACTION[S.actions[S.actions.length - 1].id] : null;
      const title = e.type === 'finding' ? (lastA ? aLabel(lastA) : '') : e.type === 'warn' ? t('w.warning') : e.type === 'coach' ? 'Coach' : t('w.event');
      world.card(e.text, { title, tone: e.type, anchor: e.type === 'finding' ? world.lastAnchor : null });
    },
    onPosition: (pos) => setBedTarget(pos),
    onSay: (text, who, key) => { say(text, who, key); },
    onDevices: (d) => {
      if (d.undressed && !patient.undressed && patient.bare) {
        // he undresses with the nurse's help: fade out, swap to the undressed body under a sheet, fade in
        fade.run(() => { patient.setUndressed(true); patient.setDevices(d, env); audio.setOxygen(d.o2); renderer.shadowMap.needsUpdate = true; });
        return;
      }
      patient.setDevices(d, env); audio.setOxygen(d.o2); renderer.shadowMap.needsUpdate = true;
    },
    onMonitor: (cmd) => { if (cmd === 'attach') monitor.attach(); if (cmd === 'nibp') { monitor.cycleNibp(); } if (cmd === 'silence') monitor.silence(app.session.t); },
    onAction: (id, phase, dur) => {
      if (phase === 'start') { patient.react(id, dur); mind.onAction(id); }
      if (phase === 'start' && app.ai && app.ai.connected && ACTION[id] && ACTION[id].tab !== 'ask') app.ai.inform(`[${getLang() === 'it' ? "Azione dell'infermiere" : 'What the nurse is doing now'}: ${aLabel(ACTION[id])}]`);
    },
    onNewsQuiz: (obs) => {
      const correct = news2(obs).total;
      const opts = new Set([correct]); while (opts.size < 6) { const v = correct + Math.round((Math.random() - 0.5) * 8); if (v >= 0 && v <= 20) opts.add(v); }
      app.modal = { type: 'news', obs, options: [...opts].sort((a, b) => a - b) }; panel.invalidate();
    },
    onEcg: () => openEcg(),
    onFluids: (on) => { if (on) env.iv.bagGroup.visible = true; },
    onCough: (n) => patient.doCough(n),
    onCue: (name) => { if (name === 'receiverArrives') receiverArrives(); },
    onEnd: (d) => { aiClose(); app.debrief = d; app.state = 'debrief'; app.debriefTab = d.journey ? 'journey' : 'actions'; app.scroll = 0; app.modal = null; speech.cancel(); audio.alarm(null); saveResult(d); world.setEnabled(false); dockPanel(); if (renderer.xr.isPresenting) summonPanel(); else respawn(); panel.invalidate(); },
  };
}

// ------------------------------------------------------------------ results (local + optional upload for the instructor dashboard)
async function upload(rec) {
  const url = app.config.resultsEndpoint; if (!url) return false;
  await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(app.config.resultsKey ? { ...rec, key: app.config.resultsKey } : rec) });
  return true;
}
async function flushOutbox() {
  const box = store.get('edvr.outbox', []); if (!box.length || !app.config.resultsEndpoint) return;
  const left = [];
  for (const r of box) { try { await upload(r); } catch (e) { left.push(r); } }
  store.set('edvr.outbox', left);
}
async function saveResult(D) {
  const rec = app.session.record(D, { learner: app.learner || '', cohort: app.config.cohort || '', institution: app.config.institution || '', device: IS_QUEST2 ? 'Quest 2' : /Quest/.test(UA) ? 'Quest' : 'Desktop', quality: QUALITY });
  const all = store.get('edvr.results', []); all.push(rec); store.set('edvr.results', all.slice(-500));
  app.saveStatus = t('deb.saved');
  if (app.config.resultsEndpoint) {
    try { await upload(rec); app.saveStatus = t('deb.uploaded'); } catch (e) { const box = store.get('edvr.outbox', []); box.push(rec); store.set('edvr.outbox', box); app.saveStatus = t('deb.uploadFail'); }
  }
  panel.invalidate();
}

function openEcg() {
  const S = app.session, e = S.sc.ecg;
  const canvas = document.createElement('canvas');
  const draw = (reveal) => drawECG12(canvas, { hr: S.v.hr, stemi: e.stemi === 'anterior', name: S.pname(), dob: S.sc.patient.dob, interp: tx(e.interp), rhythm: tx(e.rhythm), showInterp: reveal, ectopy: (S.sc.signs(S, S.v).ectopy || 0) });
  draw(false);
  if (worldOn()) {
    let reveal = false;
    world.showPaper({ canvas, title: `${t('ecg.title')} · ${S.pname()} · ${fmtClock(S.flags.ecg12 ?? S.t)}`, actions: [
      { label: () => (reveal ? t('ecg.shown') : t('ecg.reveal')), onClick: () => { reveal = true; draw(true); world.refreshPaper(); } },
      { label: () => t('ecg.show'), tone: 'primary', onClick: () => { world.closePaper(); worldAct.doAction('call_doctor'); } },
      { label: () => t('w.putDown'), onClick: () => world.closePaper() },
    ] });
    return;
  }
  app.modal = { type: 'ecg', canvas, reveal: false, draw }; panel.invalidate();
}

const scCfg = (id) => app.config.scenarios?.[id] || {};
function newSession(sc) {
  if (app.session) app.session.disposed = true;
  aiClose();
  const c = scCfg(sc.id);
  app.session = new Session(sc, hooks(), { coach: app.settings.coach, speed: app.settings.speed, variant: app.variant[sc.id] || 0, minutes: c.minutes, deadlines: c.deadlines, startPosition: params.get('pos') || c.startPosition });
  app.session.running = false;
  setBedTarget(app.session.position, true);
  mind.reset();
}
function speakHandover(sc) {
  if (sc.colleague && colleague.visible) {
    // the triage nurse gives the SBAR handover herself, glancing at the patient and at her notes
    speech.cancel();
    const S = app.session, h = sc.handover, tok = talkToken;
    const lines = ['S', 'B', 'A', 'R'].map((k) => S.fill(tx(h[k])));
    const cues = [
      () => { colleague.smile(1.8); colleague.lookAtFor('patient', 2.4); patient.lookAt(colleague.headWorldPosition(), 2.2); },
      null,
      () => colleague.lookAtFor('notes', 2.2),
      () => colleague.lookAtFor('patient', 1.2),
    ];
    let i = 0;
    const next = () => { if (tok !== talkToken || i >= lines.length || app.state !== 'briefing') return; const k = i++; if (cues[k]) cues[k](); colleagueSay(lines[k], () => setTimeout(next, 380)); };
    setTimeout(next, 700);
    return;
  }
  if (!app.settings.voice) return;
  const S = app.session, h = sc.handover;
  speech.speak(`${S.fill(tx(h.S))} ${tx(h.B)} ${tx(h.A)}`, { gender: getLang() === 'it' && sc.id === 'sepsis' ? 'male' : 'female', rate: 1.05, lang: getLang() });
}

app.act = {
  enabled: (id) => scCfg(id).enabled !== false,
  minutes: (sc) => scCfg(sc.id).minutes || sc.minutes,
  selectScenario: async (id) => {
    const sc = SCENARIO[id]; app.scenario = sc;
    resetBedside();
    const v = app.variant[id] || 0;
    await ensureAvatar(sc.avatars[v % sc.avatars.length].id);
    await ensureColleague(sc);
    newSession(sc);
    // the patient arrives already looking as ill as he is (no fade-in of pallor and sweat)
    patient.setSigns({ ...CALM, ...sc.signs(app.session, app.session.v) }); patient.snapSkin();
    app.showObjectives = false;
    app.state = 'briefing'; panel.invalidate();
    if (app.scenario.colleague) respawn();   // the nurse steps up to the trolley
    speakHandover(sc);
  },
  nextVariant: async () => { const sc = app.scenario; app.variant[sc.id] = ((app.variant[sc.id] || 0) + 1) % sc.avatars.length; speech.cancel(); await app.act.selectScenario(sc.id); },
  start: () => {
    speech.cancel(); app.session.running = true; app.state = 'running'; app.tab = 'assess'; app.logScroll = 0; audio.start(); panel.invalidate(); aiEnsure();
    // the triage nurse says goodbye and walks back to triage
    const c = app.scenario.colleague;
    if (c && colleague.visible) colleagueSay(tx(c.leave), () => colleague.leave(COLLEAGUE_EXIT));
  },
  askColleague: (id) => {
    if (!app.session || app.state !== 'briefing') return;
    const ans = app.session.askColleague(id); if (!ans) return;
    speech.cancel();
    if (id === 'c_onset' || id === 'c_family') colleague.lookAtFor('patient', 1.5);
    if (id === 'c_given') colleague.lookAtFor('notes', 1.5);
    colleagueSay(ans);
    panel.invalidate();
  },
  repeatHandover: () => { if (app.state === 'briefing') speakHandover(app.scenario); },
  pause: () => { app.session.running = !app.session.running; panel.invalidate(); },
  confirmEnd: () => { app.modal = { type: 'confirm', title: t('end.title'), text: t('end.text'), yes: t('end.yes'), danger: true, onYes: () => app.session.end('user') }; },
  perform: (id, confirmed = false) => {
    const a = ACTION[id];
    if ((a.tab === 'meds' || id === 'fluids') && !confirmed) { if (!app.session.canDo(id).ok) return; app.modal = { type: 'med', id }; panel.invalidate(); return; }
    app.session.perform(id); panel.invalidate();
  },
  closeModal: () => { app.modal = null; panel.invalidate(); },
  answerNews: (v, correct) => { app.session.answerNews(v, correct); panel.invalidate(); },
  revealEcg: () => { const m = app.modal; if (m && m.type === 'ecg') { m.reveal = true; m.draw(true); panel.invalidate(); } },
  retry: () => app.act.selectScenario(app.scenario.id),
  menu: () => { speech.cancel(); aiClose(); colleague.hide(); receiver.hide(); setBedTarget('sit'); world.setEnabled(false); dockPanel(); app.state = 'menu'; if (app.session) app.session.disposed = true; app.session = null; app.modal = null; resetBedside(); panel.invalidate(); },
  toggle: (k) => {
    const s = app.settings;
    if (k === 'speed') s.speed = s.speed === 1 ? 2 : 1;
    else if (k === 'screen') { const order = ['M', 'L', 'XL']; s.screen = order[(order.indexOf(s.screen || 'L') + 1) % order.length]; setPanelSize(s.screen); }
    else s[k] = !s[k];
    speech.enabled = s.voice; store.set('edvr.settings', s); panel.invalidate();
  },
  talk: () => { if (!app.ai || !app.ai.connected) { aiEnsure(); return; } app.aiTalkMode = 'tap'; if (app.ai.state === 'listening') app.ai.releaseTalk(aiPersona()); else app.ai.pressTalk(); panel.invalidate(); },
  toggleLang: () => setLang(getLang() === 'en' ? 'it' : 'en'),
  keypad: () => { app.modal = { type: 'keypad', value: app.learner || '' }; panel.invalidate(); },
  setLearner: (v) => {
    if (app.modal && app.modal.purpose === 'ai') { store.set('edvr.aiCode', v.trim()); app.modal = null; panel.invalidate(); aiEnsure(); return; }
    app.learner = v.trim(); store.set('edvr.learner', app.learner); app.modal = null; panel.invalidate();
  },
  summon: () => { if (renderer.xr.isPresenting) summonPanel(); else respawn(); },
};

// ------------------------------------------------------------------ language
function applyLanding() {
  for (const el of document.querySelectorAll('[data-i18n]')) el.innerHTML = t(el.dataset.i18n);
  document.documentElement.lang = getLang() === 'it' ? 'it' : 'en-GB';
  for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === getLang());
}
onLang(() => {
  applyLanding(); panel.invalidate();
  const c = app.scenario && app.scenario.colleague;
  if (c && colleague.loaded) { colleague.setBadge(tx(c.badge)); colleague.setSheet(tx(c.sheet)); }
  if (app.state === 'briefing') { speech.cancel(); speakHandover(app.scenario); }
});
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));

// ------------------------------------------------------------------ input + XR
let input = null;
input = new Input(renderer, camera, rig, scene, renderer.domElement);
input.targets = [panel.mesh];
// ------------------------------------------------------------------ in-world interaction (no screen during the case)
const world = new WorldUI({ scene, camera, input, t });
const worldOn = () => app.state === 'briefing' || app.state === 'running';
input.onSummon = () => {
  if (worldOn() && !app.modal) { if (!renderer.xr.isPresenting) respawn(); showStatus(); return; }
  return renderer.xr.isPresenting ? summonPanel() : respawn();
};
// trolley backrest angle for each position, animated like an electric bed
const BED_ANGLE = { sit: 64, semi: 45, flat: 10 };
const bed = { angle: 64, target: 64 };
function setBedTarget(pos, snap = false) { bed.target = BED_ANGLE[pos] ?? 64; if (snap) bed.angle = bed.target; }
function fmtClock(s) { s = Math.max(0, Math.floor(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
function showStatus() {
  const S = app.session; if (!S) return;
  const last = [...S.log].reverse().find((e) => e.type === 'finding' || e.type === 'event');
  world.card(t('w.statusText', { t: fmtClock(S.t), pos: t('w.pos_' + S.position), last: last ? last.text : '—' }), { title: `${S.pname()} · ${tx(S.sc.setting || S.sc.title)}`, tone: 'info' });
}
const worldAct = {
  doAction: (id) => {
    const S = app.session; if (!S) return;
    world.lastAnchor = world.menuAnchor || null;
    S.perform(id);          // medicines go straight through: allergy and ID checks are scored, not asked on a form
  },
  askColleague: (id) => app.act.askColleague(id),
  start: () => app.act.start(),
  repeatHandover: () => app.act.repeatHandover(),
  openEcgPaper: () => openEcg(),
  statusCard: () => showStatus(),
  pause: () => app.act.pause(),
  endCase: () => { if (app.session) app.session.end('user'); },
};
buildSpots({ world, env, patient, colleague, receiver, app, act: worldAct });
input.onTalk = (down) => {
  if (!app.config.aiRelay || !app.session || app.state !== 'running' || app.modal) return;
  if (down) { if (!app.ai || !app.ai.connected) { aiEnsure(); return; } app.aiTalkMode = 'hold'; app.ai.pressTalk(); }
  else if (app.ai) app.ai.releaseTalk(aiPersona());
  panel.invalidate();
};
{ const open = world.openMenu.bind(world); world.openMenu = (spot, list) => { world.menuAnchor = world.anchorOf(spot); open(spot, list); }; }
const palp = new Palpation({ scene, camera, input, audio, getApp: () => ({ patient, session: app.session, state: app.state, modal: app.modal }) });
app.palp = palp; app.patient = patient;
// Ask for the microphone while the learner is still on the landing page (a click), so
// the permission prompt never appears inside the headset.
function primeMic() {
  if (!app.config.aiRelay || app.micPrimed || !navigator.mediaDevices) return;
  app.micPrimed = true;
  navigator.mediaDevices.getUserMedia({ audio: true }).then((st) => st.getTracks().forEach((tr) => tr.stop())).catch(() => { app.micPrimed = false; });
}
document.getElementById('enter').addEventListener('click', primeMic, true);
document.getElementById('desktop').addEventListener('click', primeMic, true);
respawn();

const vrButton = VRButton.createButton(renderer, { optionalFeatures: ['hand-tracking'] });
vrButton.id = 'vr-button';
document.getElementById('enter').appendChild(vrButton);
renderer.xr.addEventListener('sessionstart', () => { app.xr = true; audio.start(); camera.position.set(0, 0, 0); respawn(); dockPanel(); panel.invalidate(); document.body.classList.add('in-xr'); autoStart(); });
renderer.xr.addEventListener('sessionend', () => { app.xr = false; camera.position.set(0, 1.62, 0); respawn(); dockPanel(); panel.invalidate(); document.body.classList.remove('in-xr'); });
document.getElementById('desktop').addEventListener('click', () => { audio.start(); document.getElementById('overlay').classList.add('hidden'); autoStart(); });
// Single-scenario build: with one scenario enabled, entering goes straight into the case (no menu).
let readyResolve; const ready = new Promise((r) => { readyResolve = r; });
function onlyScenario() { const en = SCENARIOS.filter((s) => app.act.enabled(s.id)); return en.length === 1 ? en[0] : null; }
function autoStart() {
  ready.then(() => {
    const sc = onlyScenario();
    if (sc && app.state === 'menu' && !app.loading && !(app.config.requireLearnerId && !app.learner)) app.act.selectScenario(sc.id);
  });
}
setTimeout(() => { app.speechAvailable = speech.available; panel.invalidate(); }, 1500);
window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });

// ------------------------------------------------------------------ talking patient (optional, needs config.aiRelay)
function aiPersona() { return app.session ? personaInstructions(app.session, patient, getLang(), mind.describe(getLang())) : ''; }
function aiClose() { if (app.ai) { app.ai.close(); patient.endStream(); } }
function aiEnsure() {
  if (!app.config.aiRelay || !app.session || app.state !== 'running') return;
  if (!app.ai) {
    app.ai = new RealtimePatient({
      relay: app.config.aiRelay,
      getCode: () => store.get('edvr.aiCode', ''),
      onState: (st, info) => {
        app.aiState = st; app.aiInfo = info;
        if (st === 'error' && info === 'code') { store.set('edvr.aiCode', ''); app.modal = { type: 'keypad', value: '', purpose: 'ai' }; }
        panel.invalidate(); talkHud.dirty = true;
      },
      onHeard: (text) => {
        const S = app.session; if (!S || S.ended) return;
        S._push('nurse', text); mind.onNurseSpeech();
        subtitle.show(t('ai.you'), text, 'nurse', 1.5);
        for (const id of detectIntents(text, getLang())) S.perform(id, { voice: true });
        panel.invalidate();
      },
      onReplyDelta: (text) => { const S = app.session; if (S) subtitle.show(S.fname(), text, 'patient', 2.5); mind.onSpeechDelta(text); },
      onReplyDone: (text, kind) => { mind.onSpeechEnd(); const S = app.session; if (S && kind === 'free' && text) { S._push('patient', text); panel.invalidate(); } },
      onError: (m) => console.warn('[ai]', m),
      onAnalyser: (an) => patient.speakStream(an),
    });
  }
  if (app.ai.connected || app.ai.state === 'connecting') return;
  const S = app.session, sc = S.sc;
  app.ai.connect({ lang: getLang(), voice: voiceFor(sc, S.opts.variant || 0), speed: SPEED[sc.id] || 1, instructions: aiPersona() }).catch((e) => console.warn('[ai] connect', e.message || e));
}
// small status line under the view: how to talk, listening, thinking...
const talkHud = (() => {
  const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 76;
  const ctx = canvas.getContext('2d'), tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
  sp.scale.set(0.24, 0.0285, 1); sp.position.set(0, -0.2, -0.62); sp.renderOrder = 45; sp.visible = false; camera.add(sp);
  const hud = { dirty: true, key: '' };
  hud.update = () => {
    const show = !!app.config.aiRelay && app.state === 'running' && !app.modal;
    sp.visible = show; if (!show) return;
    const st = app.aiState || 'off', info = app.aiInfo;
    const map = {
      off: ['#9fb0c2', app.xr ? t('ai.hold') : t('ai.holdDesk')], ready: ['#5cc8ff', `🎤 ${app.xr ? t('ai.hold') : t('ai.holdDesk')}`],
      connecting: ['#f2a33a', t('ai.connecting')], listening: ['#e5484d', `● ${app.aiTalkMode === 'tap' ? t('ai.listeningTap') : t('ai.listening')}`], thinking: ['#b48cff', t('ai.thinking')],
      speaking: ['#33b36b', `🔊 ${t('ai.speaking')}`],
      error: ['#e5484d', info === 'mic' ? t('ai.mic') : info === 'code' ? t('ai.badCode') : t('ai.error', { e: String(info || '').slice(0, 40) })],
    };
    const [col, txt] = map[st] || map.off, key = col + txt;
    if (key === hud.key) return; hud.key = key;
    ctx.clearRect(0, 0, 640, 76); ctx.fillStyle = 'rgba(10,16,24,0.82)'; ctx.beginPath(); (ctx.roundRect ? ctx.roundRect(4, 4, 632, 68, 34) : ctx.rect(4, 4, 632, 68)); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
    ctx.font = 'bold 28px "Segoe UI", Roboto, Arial, sans-serif'; ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let s = txt; while (ctx.measureText(s).width > 600 && s.length > 4) s = s.slice(0, -2); if (s !== txt) s += '…';
    ctx.fillText(s, 320, 40); tex.needsUpdate = true;
  };
  return hud;
})();

// ------------------------------------------------------------------ loop
const timer = new THREE.Timer();
let uiTimer = 0, frameNo = 0;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
const CALM = { posture: 'upright', distress: 0, anxiety: 0.15, pain: 0, drowsy: 0, cyanosis: 0, pallor: 0, flush: 0, hives: 0, sweat: 0, mottle: 0, rigor: 0, obstructive: 0, tremor: 0, painWaves: 0, nausea: 0, rr: 14, hr: 78 };
function frame(time) {
  timer.update(time);
  const dt = Math.min(0.1, timer.getDelta());
  const S = app.session;
  if (S) {
    if (S.running && !app.modal) S.update(dt);
    const signs = S.sc.signs(S, S.v);
    patient.setSigns({ ...CALM, ...signs, rr: S.v.rr, hr: S.v.hr });   // signs a scenario does not set fall back to calm
    monitor.update(dt, S, patient.breath);
    audio.update(dt, patient.breath, signs);
  } else {
    patient.setSigns(CALM);
    monitor.update(dt, null, 0);
    audio.update(dt, patient.breath, {});
  }
  // trolley backrest follows the position (about 15° a second, like an electric bed)
  if (Math.abs(bed.angle - bed.target) > 0.01) { bed.angle += THREE.MathUtils.clamp(bed.target - bed.angle, -15 * dt, 15 * dt); renderer.shadowMap.needsUpdate = true; }
  env.trolley.dynBack.rotation.x = THREE.MathUtils.degToRad(bed.angle);
  { const pl = env.trolley.dynBack.userData.pillow, k = THREE.MathUtils.clamp((bed.angle - 12) / 52, 0, 1); if (pl) { pl.scale.y = 0.62 + 0.38 * k; pl.position.y = 0.075 + 0.025 * k; } }
  patient.setBed(bed.angle);
  fade.update(dt);
  if (S && patient.loaded && (app.state === 'briefing' || app.state === 'running')) { if (palp.active) mind.onTouch(dt); mind.update(dt, mindCtx(S)); }
  patient.update(dt, camera);
  if (colleague.visible) colleague.update(dt, camera, patient.loaded ? patient.b.Head.getWorldPosition(tmpV2) : null);
  if (receiver.visible) receiver.update(dt, camera, patient.loaded ? patient.b.Head.getWorldPosition(tmpV2) : null);
  palp.update(dt);
  // no screen during the case: the panel only shows for the menu, the debrief or a question that needs it
  const wOn = worldOn();
  if (world.enabled !== wOn) world.setEnabled(wOn);
  panel.mesh.visible = !wOn || !!app.modal;
  if (wOn && app.modal && !app.modalSummoned) { app.modalSummoned = true; summonPanel(); } else if (!app.modal && app.modalSummoned) { app.modalSummoned = false; dockPanel(); }
  world.setBusy(S && S.busy && wOn ? { label: `${S.busy.label}…`, t0: S.busy.t0, dur: S.busy.dur, now: S.t, anchor: world.lastAnchor } : null);
  world.update(dt);
  talkHud.update();
  if (patient.loaded) { patient.headWorldPosition(tmpV); mouthAnchor.position.copy(tmpV).add(new THREE.Vector3(0, -0.14, 0.08)); }
  env.update(dt);
  uiTimer -= dt; if (uiTimer <= 0 && (app.state === 'running' || app.modal?.type === 'keypad')) { uiTimer = LOW ? 1 : 0.5; panel.invalidate(); }
  panel.draw();
  const speaker = subtitleOn === 'colleague' ? colleague : subtitleOn === 'receiver' ? receiver : null;
  if (speaker && speaker.visible) {
    const hp = speaker.headWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.12, 0));
    const toCam = camera.getWorldPosition(new THREE.Vector3()).sub(hp).setY(0).normalize();
    subtitle.update(dt, camera, hp.addScaledVector(toCam, 0.25));
  } else if (patient.loaded) {
    const hp = patient.headWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.2, 0));
    const toCam = camera.getWorldPosition(new THREE.Vector3()).sub(hp).setY(0).normalize();
    subtitle.update(dt, camera, hp.addScaledVector(toCam, 0.3));
  }
  input.update(dt);
  // shadows: patient and devices move slowly, so update the shadow map at a reduced rate
  frameNo++; if (frameNo % (LOW ? 3 : 2) === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);

// ------------------------------------------------------------------ boot
(async () => {
  app.config = await loadConfig();
  const saved = store.get('edvr.settings', null);
  app.settings = { coach: app.config.coach, speed: app.config.speed, voice: app.config.voice, screen: 'L', ...(saved || {}) };
  setPanelSize(app.settings.screen);
  speech.enabled = app.settings.voice;
  let lang = 'en'; try { lang = localStorage.getItem('edvr.lang') || app.config.defaultLang || (navigator.language || '').slice(0, 2); } catch (e) { /* default */ }
  if (params.get('lang')) lang = params.get('lang');
  setLang(lang === 'it' ? 'it' : 'en'); applyLanding();
  flushOutbox();
  // baked global illumination (assets/bake); falls back to real-time lights if absent
  if (params.get('bake') !== '0' && !ROOM) {
    try {
      app.bake = await applyBake({ renderer, scene, env, hide: scene.children.filter((c) => c !== env.root && !c.isLight) });
      if (app.bake) renderer.toneMappingExposure = (LOW ? 1.04 : 1.0) * (app.bake.meta.exposure || 1);
    } catch (e) { console.warn('[bake] not applied', e); }
  }
  // the baked backrest is swapped for the movable one (patient positions)
  hideTaggedParts(env.root, 'backrest'); env.trolley.dynBack.visible = true;
  const firstEnabled = SCENARIOS.find((s) => app.act.enabled(s.id)) || SCENARIOS[0];
  await ensureAvatar(firstEnabled.avatars[0].id);
  window.__ready = true; readyResolve();
})();

// test hooks for automated checks
window.__app = app; window.__world = world; window.__bed = bed; window.__mind = mind;
window.__three = { renderer, scene, camera, rig, patient, colleague, receiver, env, monitor, input, THREE };
