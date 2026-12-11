// ED Nurse VR Simulator: application bootstrap.
// WebXR (immersive-vr) for the Meta Quest Browser (tuned for Quest 2), with a desktop preview mode.
import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildEnvironment } from './world/environment.js';
import { optimizeStatic } from './world/optimize.js';
import { SPAWN, spawnYaw, placeWow } from './world/layout.js';
import { applyBake } from './world/bake.js';
import { PatientMonitor } from './world/monitor.js';
import { drawECG12 } from './world/ecg12.js';
import { Patient } from './patient/patient.js';
import { AudioEngine } from './core/audio.js';
import { Speech } from './core/speech.js';
import { VoiceBank } from './core/voicebank.js';
import { Panel, Subtitle } from './ui/panel.js';
import { renderMain } from './ui/screens.js';
import { Input } from './xr/input.js';
import { SCENARIOS, SCENARIO } from './sim/scenarios.js';
import { Session } from './sim/session.js';
import { ACTION } from './sim/actions.js';
import { news2 } from './sim/news2.js';
import { t, tx, setLang, getLang, onLang } from './i18n/i18n.js';

const params = new URLSearchParams(location.search);
const UA = navigator.userAgent;
const IS_QUEST2 = /Quest 2/.test(UA);
// quality: low = Quest 2 (default on that headset), default = Quest 3/3S, ultra = Quest 3/Pro sharper text
const QUALITY = params.get('quality') || (IS_QUEST2 ? 'low' : 'default');
const LOW = QUALITY === 'low';

// ------------------------------------------------------------------ config (optional config.json next to index.html)
const DEFAULT_CONFIG = { institution: '', cohort: '', resultsEndpoint: '', resultsKey: '', defaultLang: '', requireLearnerId: false, coach: true, speed: 1, voice: true, scenarios: {} };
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
const env = buildEnvironment(scene, { low: LOW });
placeWow(env);
const perf = optimizeStatic(env.root, env.dynamic);
const audio = new AudioEngine(camera);
audio.attachMonitor(env.monitor.group);
audio.attachWall(env.flowmeter.group);
const monitor = new PatientMonitor(env.monitor.screen, audio, { fps: LOW ? 15 : 24 });
const patient = new Patient(scene, { low: LOW });
const mouthAnchor = new THREE.Object3D(); scene.add(mouthAnchor); audio.attachPatient(mouthAnchor);
patient.onCough = () => audio.cough();
const speech = new Speech();
const voices = new VoiceBank(audio); voices.load();

function respawn() { rig.position.copy(SPAWN); rig.rotation.set(0, spawnYaw + (renderer.xr.isPresenting ? 0 : 0.28), 0); if (input) { input.yaw = rig.rotation.y; input.pitch = -0.14; } }

// ------------------------------------------------------------------ UI panel docked on the workstation-on-wheels
const panel = new Panel({ w: 1280, h: 800, worldWidth: 0.64 });
const subtitle = new Subtitle(); scene.add(subtitle.mesh);
function dockPanel() { env.wow.screenAnchor.add(panel.mesh); panel.mesh.position.set(0, 0, 0.004); panel.mesh.rotation.set(0, 0, 0); }
dockPanel();
function summonPanel() {
  const head = camera.getWorldPosition(new THREE.Vector3());
  const yaw = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
  const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  scene.attach(panel.mesh);
  panel.mesh.position.copy(head).addScaledVector(fwd, 0.72).add(new THREE.Vector3(0, -0.18, 0));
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
  patient.setDevices({ monitor: false, o2: null, iv: false, fluids: false }, env);
}

async function say(text, who, key) {
  const sc = app.scenario, S = app.session, lang = getLang();
  if (!S || !sc) return;                               // a delayed line from a session that has been closed
  const label = who === 'patient' ? S.fname() : t('team');
  const spoken = who === 'patient' ? text : text.replace(/^[^"“]*["“]/, '').replace(/["”]\s*$/, '');
  if (who === 'patient' && app.settings.voice) {
    const clip = voices.find(lang, sc.id, key, S.opts.variant);
    if (clip) {
      try { const r = await voices.play(clip, audio.voiceDest()); if (r) { patient.speakAudio(r.analyser, r.duration); subtitle.show(label, text, who, r.duration); return; } } catch (e) { /* fall back to TTS */ }
    }
  }
  const voice = who === 'patient' ? { ...sc.voice, lang } : { gender: /dott\.ssa|Patel|Okoye|Ferrari/.test(text) ? 'female' : 'male', rate: 1.05, pitch: 1, lang };
  const dur = app.settings.voice ? speech.speak(spoken, voice) : spoken.split(/\s+/).length / 2.6;
  if (who === 'patient') patient.speak(spoken, dur);
  subtitle.show(label, text, who, dur);
}

function hooks() {
  return {
    onLog: () => panel.invalidate(),
    onSay: (text, who, key) => { say(text, who, key); },
    onDevices: (d) => { patient.setDevices(d, env); audio.setOxygen(d.o2); renderer.shadowMap.needsUpdate = true; },
    onMonitor: (cmd) => { if (cmd === 'attach') monitor.attach(); if (cmd === 'nibp') { monitor.cycleNibp(); } if (cmd === 'silence') monitor.silence(app.session.t); },
    onAction: (id, phase, dur) => { if (phase === 'start') patient.react(id, dur); },
    onNewsQuiz: (obs) => {
      const correct = news2(obs).total;
      const opts = new Set([correct]); while (opts.size < 6) { const v = correct + Math.round((Math.random() - 0.5) * 8); if (v >= 0 && v <= 20) opts.add(v); }
      app.modal = { type: 'news', obs, options: [...opts].sort((a, b) => a - b) }; panel.invalidate();
    },
    onEcg: () => openEcg(),
    onFluids: (on) => { if (on) env.iv.bagGroup.visible = true; },
    onCough: (n) => patient.doCough(n),
    onEnd: (d) => { app.debrief = d; app.state = 'debrief'; app.debriefTab = 'actions'; app.scroll = 0; app.modal = null; speech.cancel(); audio.alarm(null); saveResult(d); panel.invalidate(); },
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
  app.modal = { type: 'ecg', canvas, reveal: false, draw }; panel.invalidate();
}

const scCfg = (id) => app.config.scenarios?.[id] || {};
function newSession(sc) {
  if (app.session) app.session.disposed = true;
  const c = scCfg(sc.id);
  app.session = new Session(sc, hooks(), { coach: app.settings.coach, speed: app.settings.speed, variant: app.variant[sc.id] || 0, minutes: c.minutes, deadlines: c.deadlines });
  app.session.running = false;
}
function speakHandover(sc) {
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
    newSession(sc);
    app.state = 'briefing'; panel.invalidate();
    speakHandover(sc);
  },
  nextVariant: async () => { const sc = app.scenario; app.variant[sc.id] = ((app.variant[sc.id] || 0) + 1) % sc.avatars.length; speech.cancel(); await app.act.selectScenario(sc.id); },
  start: () => { speech.cancel(); app.session.running = true; app.state = 'running'; app.tab = 'assess'; app.logScroll = 0; audio.start(); panel.invalidate(); },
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
  menu: () => { speech.cancel(); app.state = 'menu'; if (app.session) app.session.disposed = true; app.session = null; app.modal = null; resetBedside(); panel.invalidate(); },
  toggle: (k) => { const s = app.settings; if (k === 'speed') s.speed = s.speed === 1 ? 2 : 1; else s[k] = !s[k]; speech.enabled = s.voice; store.set('edvr.settings', s); panel.invalidate(); },
  toggleLang: () => setLang(getLang() === 'en' ? 'it' : 'en'),
  keypad: () => { app.modal = { type: 'keypad', value: app.learner || '' }; panel.invalidate(); },
  setLearner: (v) => { app.learner = v.trim(); store.set('edvr.learner', app.learner); app.modal = null; panel.invalidate(); },
  summon: () => { if (renderer.xr.isPresenting) summonPanel(); else respawn(); },
};

// ------------------------------------------------------------------ language
function applyLanding() {
  for (const el of document.querySelectorAll('[data-i18n]')) el.innerHTML = t(el.dataset.i18n);
  document.documentElement.lang = getLang() === 'it' ? 'it' : 'en-GB';
  for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === getLang());
}
onLang(() => { applyLanding(); panel.invalidate(); if (app.state === 'briefing') { speech.cancel(); speakHandover(app.scenario); } });
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));

// ------------------------------------------------------------------ input + XR
let input = null;
input = new Input(renderer, camera, rig, scene, renderer.domElement);
input.targets = [panel.mesh];
input.onSummon = () => (renderer.xr.isPresenting ? summonPanel() : respawn());
respawn();

const vrButton = VRButton.createButton(renderer, { optionalFeatures: ['hand-tracking'] });
vrButton.id = 'vr-button';
document.getElementById('enter').appendChild(vrButton);
renderer.xr.addEventListener('sessionstart', () => { app.xr = true; audio.start(); camera.position.set(0, 0, 0); respawn(); dockPanel(); panel.invalidate(); document.body.classList.add('in-xr'); });
renderer.xr.addEventListener('sessionend', () => { app.xr = false; camera.position.set(0, 1.62, 0); respawn(); dockPanel(); panel.invalidate(); document.body.classList.remove('in-xr'); });
document.getElementById('desktop').addEventListener('click', () => { audio.start(); document.getElementById('overlay').classList.add('hidden'); });
setTimeout(() => { app.speechAvailable = speech.available; panel.invalidate(); }, 1500);
window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });

// ------------------------------------------------------------------ loop
const timer = new THREE.Timer();
let uiTimer = 0, frameNo = 0;
const tmpV = new THREE.Vector3();
const CALM = { posture: 'upright', distress: 0, anxiety: 0.15, pain: 0, drowsy: 0, cyanosis: 0, pallor: 0, flush: 0, hives: 0, sweat: 0, rigor: 0, obstructive: 0, rr: 14, hr: 78 };
function frame(time) {
  timer.update(time);
  const dt = Math.min(0.1, timer.getDelta());
  const S = app.session;
  if (S) {
    if (S.running && !app.modal) S.update(dt);
    const signs = S.sc.signs(S, S.v);
    patient.setSigns({ ...signs, rr: S.v.rr, hr: S.v.hr });
    monitor.update(dt, S, patient.breath);
    audio.update(dt, patient.breath, signs);
  } else {
    patient.setSigns(CALM);
    monitor.update(dt, null, 0);
    audio.update(dt, patient.breath, {});
  }
  patient.update(dt, camera);
  if (patient.loaded) { patient.headWorldPosition(tmpV); mouthAnchor.position.copy(tmpV).add(new THREE.Vector3(0, -0.14, 0.08)); }
  env.update(dt);
  uiTimer -= dt; if (uiTimer <= 0 && (app.state === 'running' || app.modal?.type === 'keypad')) { uiTimer = LOW ? 1 : 0.5; panel.invalidate(); }
  panel.draw();
  if (patient.loaded) {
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
  app.settings = { coach: app.config.coach, speed: app.config.speed, voice: app.config.voice, ...(saved || {}) };
  speech.enabled = app.settings.voice;
  let lang = 'en'; try { lang = localStorage.getItem('edvr.lang') || app.config.defaultLang || (navigator.language || '').slice(0, 2); } catch (e) { /* default */ }
  if (params.get('lang')) lang = params.get('lang');
  setLang(lang === 'it' ? 'it' : 'en'); applyLanding();
  flushOutbox();
  // baked global illumination (assets/bake); falls back to real-time lights if absent
  if (params.get('bake') !== '0') {
    try {
      app.bake = await applyBake({ renderer, scene, env, hide: scene.children.filter((c) => c !== env.root && !c.isLight) });
      if (app.bake) renderer.toneMappingExposure = (LOW ? 1.04 : 1.0) * (app.bake.meta.exposure || 1);
    } catch (e) { console.warn('[bake] not applied', e); }
  }
  const firstEnabled = SCENARIOS.find((s) => app.act.enabled(s.id)) || SCENARIOS[0];
  await ensureAvatar(firstEnabled.avatars[0].id);
  window.__ready = true;
})();

// test hooks for automated checks
window.__app = app; window.__three = { renderer, scene, camera, rig, patient, env, monitor, input, THREE };
