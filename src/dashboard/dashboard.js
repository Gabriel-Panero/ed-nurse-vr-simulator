// Instructor dashboard: cohort results, item analysis, learners, attempt detail,
// scenario settings (config.json generator) and data sources (Google Sheet, this
// device, file import, demo data). Plain DOM + SVG, no dependencies.
import { SCENARIOS, SCENARIO } from '../sim/scenarios.js';
import { aLabel, ACTION } from '../sim/actions.js';
import { setLang, getLang, t as T, tx } from '../i18n/i18n.js';

// ---------------------------------------------------------------- strings
const STR = {
  en: {
    title: 'Instructor dashboard', openSim: 'Open simulator',
    tabs: { overview: 'Overview', items: 'Item analysis', learners: 'Learners', attempts: 'Attempts', settings: 'Scenario settings', data: 'Data' },
    attemptsN: (n) => `${n} attempt${n === 1 ? '' : 's'}`,
    f: { range: 'Period', all: 'All time', d7: 'Last 7 days', d30: 'Last 30 days', d90: 'Last 90 days', cohort: 'Cohort', allCohorts: 'All cohorts', scenario: 'Scenario', allScen: 'All scenarios', learner: 'Learner', learnerPh: 'ID contains…', lang: 'Language', allLang: 'All', clear: 'Clear filters' },
    k: { mean: 'Mean score', attempts: 'Attempts', learners: 'Learners', pass: 'At or above pass mark', crit: 'Critical actions on time', passNote: (p) => `pass mark ${p}%`, critNote: 'of critical actions across attempts', meanNote: (m) => `median ${m}%` },
    c: {
      byScen: 'Mean score by scenario', byScenD: 'Dashed line: pass mark. n = attempts.',
      byDom: 'Mean score by domain', byDomD: 'Share of the available points in each domain.',
      trend: 'Mean score by week', trendD: 'Weekly mean of all attempts in the current filter.', trendFew: 'Not enough weeks yet: the trend appears once attempts span two or more weeks.',
      outcome: 'Patient status at the end', outcomeD: 'How the simulated patient was doing when each attempt ended.',
      missed: 'Most-missed critical actions', missedD: 'Critical actions never completed, as a share of the attempts that included them.',
      table: 'Table', chart: 'Chart',
    },
    it: { action: 'Expected action', domain: 'Domain', target: 'Target', ontime: 'On time', late: 'Late', missed: 'Missed', median: 'Median time', n: 'n', unsafe: 'Unsafe actions', unsafeD: 'Share of attempts in which each harmful action was given.', none: 'None recorded.', critical: 'critical', legend: 'Each bar splits the attempts that included the action.' },
    l: { learner: 'Learner', cohort: 'Cohort', attempts: 'Attempts', last: 'Last activity', mean: 'Mean', crit: 'Critical missed', best: 'Best' },
    a: { date: 'Date', learner: 'Learner', scenario: 'Scenario', score: 'Score', outcome: 'Patient status', duration: 'Time', critMiss: 'Critical missed', lang: 'Lang', device: 'Device', anon: '(no ID)' },
    d: { close: 'Close', domains: 'Domains', timeline: 'Expected actions', done: 'Done at', notDone: 'Not done', unsafe: 'Unsafe actions given', safety: 'Safety events', log: 'Action log', meta: (r) => `${r.learner || '—'} · ${r.cohort || '—'} · ${r.device || ''}`, news: 'NEWS2', end: 'Ended', convo: 'Conversation with the patient', nurse: 'Nurse', patient: 'Patient', byVoice: 'said aloud', byHands: 'by hand' },
    palp: { palp_radial: 'Felt the radial pulse', palp_carotid: 'Felt the carotid pulse', palp_skin: 'Felt the skin (temperature, sweat)', palp_crt: 'Checked capillary refill', palp_chest: 'Felt chest movement' },
    s: {
      intro: 'These settings are read by every headset from config.json next to index.html. Edit here, then download the file and replace config.json on your web server.',
      general: 'General', institution: 'Institution', cohort: 'Cohort label', cohortH: 'Saved with each result, e.g. "Band 5 preceptorship · Mar 2027".',
      endpoint: 'Results endpoint', endpointH: 'Google Apps Script web app URL (see tools/google-apps-script.gs). Leave empty to keep results on the headset only.',
      relay: 'Talking patient relay', relayH: 'Cloudflare Worker URL from tools/ai-relay (holds your OpenAI key). Leave empty to turn the talking patient off.',
      key: 'Results key', keyH: 'Shared key checked by the script. Not strong authentication.',
      defLang: 'Default language', auto: 'Headset language', reqId: 'Require learner ID before starting', coach: 'Coach hints on by default', speed: 'Simulation speed', voice: 'Patient voice on by default',
      scen: 'Scenarios', enabled: 'Enabled', minutes: 'Time limit (min)', deadline: 'Target time (m:ss)', reset: 'Default',
      pass: 'Pass mark for the dashboard (%)', passH: 'Only used by this dashboard; not sent to headsets.',
      load: 'Load current config.json', download: 'Download config.json', copy: 'Copy JSON', copied: 'Copied.', loaded: 'Loaded config.json from the server.', loadFail: 'No config.json found on the server; showing defaults.', preview: 'config.json preview',
    },
    data: {
      intro: 'Results are combined from any of these sources and de-duplicated by attempt ID. Nothing leaves this browser unless you export it.',
      sheet: 'Google Sheet (shared results)', sheetD: 'Headsets post each finished attempt to a Google Sheet through a small Apps Script web app (tools/google-apps-script.gs). Paste the web app URL and key to load the cohort.',
      url: 'Web app URL', key: 'Key', loadSheet: 'Load from sheet', remember: 'Remember on this computer',
      device: 'This device', deviceD: 'Attempts saved in this browser by the simulator (useful when the dashboard is opened in the headset browser, or for desktop practice).', loadDevice: 'Load from this device',
      file: 'Import files', fileD: 'JSON exported from this dashboard or the Apps Script, or the attempts CSV.', choose: 'Choose files…',
      demo: 'Demo data', demoD: 'A simulated cohort of 18 learners to explore the dashboard before real results arrive.', loadDemo: 'Load demo cohort', demoBanner: 'Showing demo data, not real learners.', removeDemo: 'Remove demo data',
      export: 'Export', exportD: 'For your records or a learning management system. Learner IDs are exported as entered.', expAttempts: 'Attempts (CSV)', expItems: 'Item results (CSV)', expJson: 'Full backup (JSON)',
      clear: 'Clear all loaded data', loadedN: (n, src) => `Loaded ${n} attempt${n === 1 ? '' : 's'} from ${src}.`, fail: (e) => `Could not load: ${e}`, noneDevice: 'No attempts saved on this device yet.',
      emptyT: 'No results yet', emptyD: 'Load attempts from the Data tab: connect the Google Sheet, import a file, or try the demo cohort.', goData: 'Go to Data',
      noMatch: 'No attempts match these filters.',
    },
    outKeys: { transfer: 'Handed over to the cath lab', improving: 'Improving', unchanged: 'Unchanged', deteriorating: 'Deteriorating', peri: 'Peri-arrest' },
  },
  it: {
    title: 'Pannello istruttore', openSim: 'Apri il simulatore',
    tabs: { overview: 'Panoramica', items: 'Analisi degli item', learners: 'Discenti', attempts: 'Tentativi', settings: 'Impostazioni scenari', data: 'Dati' },
    attemptsN: (n) => `${n} tentativ${n === 1 ? 'o' : 'i'}`,
    f: { range: 'Periodo', all: 'Sempre', d7: 'Ultimi 7 giorni', d30: 'Ultimi 30 giorni', d90: 'Ultimi 90 giorni', cohort: 'Gruppo', allCohorts: 'Tutti i gruppi', scenario: 'Scenario', allScen: 'Tutti gli scenari', learner: 'Discente', learnerPh: 'ID contiene…', lang: 'Lingua', allLang: 'Tutte', clear: 'Azzera filtri' },
    k: { mean: 'Punteggio medio', attempts: 'Tentativi', learners: 'Discenti', pass: 'Pari o sopra la soglia', crit: 'Azioni critiche in tempo', passNote: (p) => `soglia ${p}%`, critNote: 'delle azioni critiche nei tentativi', meanNote: (m) => `mediana ${m}%` },
    c: {
      byScen: 'Punteggio medio per scenario', byScenD: 'Linea tratteggiata: soglia di superamento. n = tentativi.',
      byDom: 'Punteggio medio per area', byDomD: 'Quota dei punti disponibili in ciascuna area.',
      trend: 'Punteggio medio per settimana', trendD: 'Media settimanale dei tentativi nel filtro corrente.', trendFew: 'Settimane insufficienti: il grafico compare quando i tentativi coprono almeno due settimane.',
      outcome: 'Condizioni del paziente al termine', outcomeD: 'Come stava il paziente simulato alla fine di ciascun tentativo.',
      missed: 'Azioni critiche più mancate', missedD: 'Azioni critiche mai eseguite, in percentuale dei tentativi che le prevedevano.',
      table: 'Tabella', chart: 'Grafico',
    },
    it: { action: 'Azione attesa', domain: 'Area', target: 'Obiettivo', ontime: 'In tempo', late: 'In ritardo', missed: 'Mancata', median: 'Tempo mediano', n: 'n', unsafe: 'Azioni non sicure', unsafeD: 'Quota di tentativi in cui è stata eseguita ciascuna azione dannosa.', none: 'Nessuna registrata.', critical: 'critica', legend: 'Ogni barra suddivide i tentativi che includevano l\'azione.' },
    l: { learner: 'Discente', cohort: 'Gruppo', attempts: 'Tentativi', last: 'Ultima attività', mean: 'Media', crit: 'Critiche mancate', best: 'Migliore' },
    a: { date: 'Data', learner: 'Discente', scenario: 'Scenario', score: 'Punteggio', outcome: 'Stato paziente', duration: 'Durata', critMiss: 'Critiche mancate', lang: 'Lingua', device: 'Dispositivo', anon: '(senza ID)' },
    d: { close: 'Chiudi', domains: 'Aree', timeline: 'Azioni attese', done: 'Eseguita a', notDone: 'Non eseguita', unsafe: 'Azioni non sicure', safety: 'Eventi di sicurezza', log: 'Registro azioni', meta: (r) => `${r.learner || '—'} · ${r.cohort || '—'} · ${r.device || ''}`, news: 'NEWS2', end: 'Termine', convo: 'Conversazione con il paziente', nurse: 'Infermiere', patient: 'Paziente', byVoice: 'a voce', byHands: 'con le mani' },
    palp: { palp_radial: 'Polso radiale palpato', palp_carotid: 'Polso carotideo palpato', palp_skin: 'Cute palpata (temperatura, sudore)', palp_crt: 'Refill capillare verificato', palp_chest: 'Espansione toracica palpata' },
    s: {
      intro: 'Ogni visore legge queste impostazioni dal file config.json accanto a index.html. Modificale qui, scarica il file e sostituisci config.json sul server web.',
      general: 'Generali', institution: 'Struttura', cohort: 'Etichetta del gruppo', cohortH: 'Salvata con ogni risultato, es. "Neoassunti PS · mar 2027".',
      endpoint: 'Indirizzo per i risultati', endpointH: 'URL della web app Google Apps Script (vedi tools/google-apps-script.gs). Lascia vuoto per tenere i risultati solo sul visore.',
      relay: 'Relay del paziente parlante', relayH: 'URL del Cloudflare Worker di tools/ai-relay (contiene la chiave OpenAI). Lascia vuoto per disattivare il paziente parlante.',
      key: 'Chiave risultati', keyH: 'Chiave condivisa verificata dallo script. Non è un\'autenticazione forte.',
      defLang: 'Lingua predefinita', auto: 'Lingua del visore', reqId: 'Richiedi l\'ID del discente prima di iniziare', coach: 'Suggerimenti attivi di default', speed: 'Velocità della simulazione', voice: 'Voce del paziente attiva di default',
      scen: 'Scenari', enabled: 'Attivo', minutes: 'Tempo massimo (min)', deadline: 'Tempo obiettivo (m:ss)', reset: 'Predefinito',
      pass: 'Soglia di superamento nel pannello (%)', passH: 'Usata solo da questo pannello; non inviata ai visori.',
      load: 'Carica config.json attuale', download: 'Scarica config.json', copy: 'Copia JSON', copied: 'Copiato.', loaded: 'config.json caricato dal server.', loadFail: 'Nessun config.json sul server: mostro i valori predefiniti.', preview: 'Anteprima di config.json',
    },
    data: {
      intro: 'I risultati di queste fonti vengono uniti ed eliminati i duplicati per ID del tentativo. Nulla lascia questo browser se non lo esporti.',
      sheet: 'Foglio Google (risultati condivisi)', sheetD: 'I visori inviano ogni tentativo concluso a un Foglio Google tramite una piccola web app Apps Script (tools/google-apps-script.gs). Incolla URL e chiave per caricare il gruppo.',
      url: 'URL della web app', key: 'Chiave', loadSheet: 'Carica dal foglio', remember: 'Ricorda su questo computer',
      device: 'Questo dispositivo', deviceD: 'Tentativi salvati in questo browser dal simulatore (utile se apri il pannello nel browser del visore o per esercitazioni da desktop).', loadDevice: 'Carica da questo dispositivo',
      file: 'Importa file', fileD: 'JSON esportato da questo pannello o dallo script, oppure il CSV dei tentativi.', choose: 'Scegli file…',
      demo: 'Dati dimostrativi', demoD: 'Un gruppo simulato di 18 discenti per provare il pannello prima dei risultati reali.', loadDemo: 'Carica gruppo dimostrativo', demoBanner: 'Stai vedendo dati dimostrativi, non discenti reali.', removeDemo: 'Rimuovi dati dimostrativi',
      export: 'Esporta', exportD: 'Per l\'archivio o una piattaforma di formazione. Gli ID dei discenti vengono esportati come inseriti.', expAttempts: 'Tentativi (CSV)', expItems: 'Risultati per item (CSV)', expJson: 'Backup completo (JSON)',
      clear: 'Cancella tutti i dati caricati', loadedN: (n, src) => `Caricat${n === 1 ? 'o' : 'i'} ${n} tentativ${n === 1 ? 'o' : 'i'} da ${src}.`, fail: (e) => `Caricamento non riuscito: ${e}`, noneDevice: 'Nessun tentativo salvato su questo dispositivo.',
      emptyT: 'Ancora nessun risultato', emptyD: 'Carica i tentativi dalla scheda Dati: collega il Foglio Google, importa un file o prova il gruppo dimostrativo.', goData: 'Vai a Dati',
      noMatch: 'Nessun tentativo corrisponde ai filtri.',
    },
    outKeys: { transfer: "Consegnato all'emodinamica", improving: 'In miglioramento', unchanged: 'Invariato', deteriorating: 'In peggioramento', peri: 'Peri-arresto' },
  },
};
const L = () => STR[getLang()] || STR.en;

// ---------------------------------------------------------------- storage
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } },
};
const prefs = store.get('edvr.dash', { lang: null, passMark: 70, url: '', key: '', remember: false });
const S = {
  tab: location.hash.slice(1) || 'overview',
  records: store.get('edvr.dash.records', []),
  filters: { range: 'all', cohort: '', scenario: '', learner: '', lang: '' },
  sort: { attempts: ['startedAt', -1], learners: ['last', -1] },
  chartTable: {},
  config: null,
};
const savePrefs = () => store.set('edvr.dash', prefs);
const saveRecords = () => store.set('edvr.dash.records', S.records);

// ---------------------------------------------------------------- DOM helpers
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
const svgNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
const fmtSec = (x) => (x == null || isNaN(x) ? '—' : `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`);
const fmtTarget = (x) => (x == null || x >= 3600 ? '—' : fmtSec(x));   // very large targets mean "before another action", not a time
const pct = (x) => (x == null || isNaN(x) ? '—' : `${Math.round(x)}%`);
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const dateFmt = (iso, withTime = true) => { const d = new Date(iso); if (isNaN(d)) return '—'; return d.toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-GB', withTime ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', year: 'numeric' }); };
const scTitle = (id) => (SCENARIO[id] ? tx(SCENARIO[id].title) : id);
const outLabel = (o) => L().outKeys[o] || o || '—';
const OUT_ORDER = ['transfer', 'improving', 'unchanged', 'deteriorating', 'peri'];
const OUT_COLOR = { transfer: 'var(--good)', improving: 'var(--good)', unchanged: 'var(--warning)', deteriorating: 'var(--serious)', peri: 'var(--critical)' };
const OUT_ICON = { transfer: '➜', improving: '↑', unchanged: '→', deteriorating: '↓', peri: '!' };

// ---------------------------------------------------------------- tooltip
const tip = document.getElementById('tip');
function showTip(ev, rows) {
  tip.replaceChildren(...rows.map(([cls, text]) => h('div', { class: cls, text })));
  tip.style.display = 'block';
  const x = ev.clientX ?? (ev.target.getBoundingClientRect().right), y = ev.clientY ?? ev.target.getBoundingClientRect().top;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - r.width - 8, x + 14)}px`;
  tip.style.top = `${Math.max(8, y - r.height - 10)}px`;
}
const hideTip = () => { tip.style.display = 'none'; };

// ---------------------------------------------------------------- data
function normalise(r) {
  if (!r || typeof r !== 'object' || !r.scenario || !r.startedAt) return null;
  return { ...r, id: r.id || `${r.startedAt}-${r.learner || ''}-${r.scenario}`, score: Number(r.score) || 0, items: Array.isArray(r.items) ? r.items : [], domains: r.domains || {}, avoid: r.avoid || [] };
}
function addRecords(list, tag) {
  const byId = new Map(S.records.map((r) => [r.id, r]));
  let n = 0;
  for (const raw of list) { const r = normalise(raw); if (!r) continue; if (tag) r._src = tag; if (!byId.has(r.id)) n++; byId.set(r.id, r); }
  S.records = [...byId.values()].sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  saveRecords();
  return n;
}
function filtered() {
  const f = S.filters, now = Date.now();
  const days = { d7: 7, d30: 30, d90: 90 }[f.range];
  return S.records.filter((r) => {
    if (days && now - new Date(r.startedAt).getTime() > days * 864e5) return false;
    if (f.cohort && (r.cohort || '') !== f.cohort) return false;
    if (f.scenario && r.scenario !== f.scenario) return false;
    if (f.lang && r.lang !== f.lang) return false;
    if (f.learner && !(r.learner || '').toLowerCase().includes(f.learner.toLowerCase())) return false;
    return true;
  });
}
const critMissed = (r) => r.items.filter((i) => i.critical && i.t == null).length;

// ---------------------------------------------------------------- shell
const TABS = ['overview', 'items', 'learners', 'attempts', 'settings', 'data'];
function renderShell() {
  document.documentElement.lang = getLang() === 'it' ? 'it' : 'en-GB';
  document.title = `ED Nurse VR · ${L().title}`;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = L()[el.dataset.t];
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
  const nav = document.querySelector('nav.tabs');
  nav.replaceChildren(...TABS.map((id) => h('button', { role: 'tab', 'aria-selected': String(S.tab === id), onclick: () => go(id) }, L().tabs[id])));
  const cohorts = [...new Set(S.records.map((r) => r.cohort).filter(Boolean))];
  document.getElementById('subtitle').textContent = [prefs.institution || S.config?.institution, cohorts.length === 1 ? cohorts[0] : null].filter(Boolean).join(' · ') || 'ED Nurse VR Simulator';
  document.getElementById('count').textContent = L().attemptsN(S.records.length);
}
function go(tab) { S.tab = tab; history.replaceState(null, '', `#${tab}`); render(); }

function renderFilters() {
  const el = document.getElementById('filters');
  if (['settings', 'data'].includes(S.tab)) { el.hidden = true; return; }
  el.hidden = false;
  const F = L().f, f = S.filters;
  const sel = (key, opts) => h('select', { onchange: (e) => { f[key] = e.target.value; render(); } }, opts.map(([v, txt]) => h('option', { value: v, selected: f[key] === v }, txt)));
  const cohorts = [...new Set(S.records.map((r) => r.cohort).filter(Boolean))].sort();
  const search = h('input', { type: 'search', placeholder: F.learnerPh, value: f.learner, oninput: (e) => { f.learner = e.target.value; clearTimeout(renderFilters.t); renderFilters.t = setTimeout(() => renderView(), 250); } });
  el.replaceChildren(
    h('label', {}, F.range, sel('range', [['all', F.all], ['d7', F.d7], ['d30', F.d30], ['d90', F.d90]])),
    h('label', {}, F.cohort, sel('cohort', [['', F.allCohorts], ...cohorts.map((c) => [c, c])])),
    h('label', {}, F.scenario, sel('scenario', [['', F.allScen], ...SCENARIOS.map((sc) => [sc.id, tx(sc.title)])])),
    h('label', {}, F.learner, search),
    h('label', {}, F.lang, sel('lang', [['', F.allLang], ['en', 'English'], ['it', 'Italiano']])),
    (f.range !== 'all' || f.cohort || f.scenario || f.learner || f.lang) ? h('button', { class: 'linkbtn', onclick: () => { S.filters = { range: 'all', cohort: '', scenario: '', learner: '', lang: '' }; render(); } }, F.clear) : '',
  );
}

function render() { renderShell(); renderFilters(); renderView(); }
function renderView() {
  const v = document.getElementById('view');
  const views = { overview: viewOverview, items: viewItems, learners: viewLearners, attempts: viewAttempts, settings: viewSettings, data: viewData };
  const demo = S.records.some((r) => r.demo);
  const nodes = [];
  if (demo && !['data'].includes(S.tab)) nodes.push(h('div', { class: 'card', style: { marginBottom: '14px', padding: '10px 14px', display: 'flex', gap: '12px', alignItems: 'center' } }, h('span', { class: 'pill' }, h('span', { class: 'dot', style: { background: 'var(--warning)' } }), 'Demo'), L().data.demoBanner, h('button', { class: 'linkbtn', onclick: () => { S.records = S.records.filter((r) => !r.demo); saveRecords(); render(); } }, L().data.removeDemo)));
  if (!S.records.length && !['settings', 'data'].includes(S.tab)) {
    nodes.push(h('div', { class: 'card empty' }, h('h3', {}, L().data.emptyT), h('p', {}, L().data.emptyD), h('button', { class: 'btn primary', onclick: () => go('data') }, L().data.goData)));
  } else nodes.push(...[].concat((views[S.tab] || viewOverview)()));
  v.replaceChildren(...nodes);
}

// ---------------------------------------------------------------- chart pieces
function card(title, desc, body, { id, table } = {}) {
  const showTable = id && S.chartTable[id];
  const toggle = id && table ? h('button', { class: 'linkbtn', onclick: () => { S.chartTable[id] = !S.chartTable[id]; renderView(); } }, showTable ? L().c.chart : L().c.table) : null;
  return h('div', { class: 'card' }, h('h2', {}, h('span', { class: 'grow' }, title), toggle), desc ? h('p', { class: 'desc' }, desc) : null, showTable && table ? table() : body());
}
function simpleTable(cols, rows) {
  return h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c.num ? 'num' : '' }, c.label)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, cols.map((c, i) => h('td', { class: c.num ? 'num' : '' }, r[i])))))));
}
// Horizontal bars, one series, value at the tip; optional dashed reference line.
function hbars(rows, { max = 100, ref, refLabel, fmt = pct } = {}) {
  const wrap = h('div', { class: 'hbars' });
  for (const r of rows) {
    const w = Math.max(0, Math.min(1, (r.value ?? 0) / max)) * 100;
    const plot = h('div', { class: 'plot' }, h('div', { class: 'bar', style: { width: `${w}%` } }), h('span', { class: 'val', style: { left: `${w}%` } }, fmt(r.value)));
    if (ref != null) plot.append(h('div', { class: 'ref', style: { left: `${(ref / max) * 100}%` } }));
    const track = h('div', { class: 'track', tabindex: '0', 'aria-label': `${r.label}: ${fmt(r.value)}` }, plot);
    const tipRows = [['v', fmt(r.value)], ['s', r.label], ...(r.tip || []).map((x) => ['s', x])];
    track.addEventListener('pointermove', (e) => showTip(e, tipRows)); track.addEventListener('pointerleave', hideTip);
    track.addEventListener('focus', (e) => showTip(e, tipRows)); track.addEventListener('blur', hideTip);
    wrap.append(h('div', { class: 'lbl', title: r.label }, r.label, r.note ? h('small', {}, r.note) : ''), track);
  }
  const out = h('div', {}, wrap);
  if (ref != null) out.append(h('div', { class: 'axisnote' }, h('span', { class: 'key' }, h('i', { class: 'dash' }), refLabel)));
  return out;
}
function tile(label, value, note, hero) {
  return h('div', { class: `card tile${hero ? ' hero' : ''}` }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), note ? h('div', { class: 'note' }, note) : null);
}
function lineChart(points, { yMax = 100, fmt = pct } = {}) {
  const box = h('div', { style: { position: 'relative' } });
  const draw = () => {
    const W = Math.max(280, box.clientWidth || 560), H = 220, m = { l: 36, r: 16, t: 12, b: 28 };
    const x = (i) => m.l + (points.length === 1 ? (W - m.l - m.r) / 2 : (i / (points.length - 1)) * (W - m.l - m.r));
    const y = (v) => m.t + (1 - v / yMax) * (H - m.t - m.b);
    const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'trend' });
    for (const v of [0, 25, 50, 75, 100]) {
      svg.append(s('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: v === 0 ? 'var(--axis)' : 'var(--grid)', 'stroke-width': 1 }));
      svg.append(s('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, `${v}%`));
    }
    const step = Math.ceil(points.length / Math.max(2, Math.floor((W - m.l - m.r) / 70)));
    points.forEach((p, i) => { if ((i % step === 0 && points.length - 1 - i >= step / 2) || i === points.length - 1) svg.append(s('text', { x: x(i), y: H - 8, 'text-anchor': i === points.length - 1 ? 'end' : i === 0 ? 'start' : 'middle' }, p.label)); });
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
    svg.append(s('path', { d: `${d}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`, fill: 'var(--accent)', opacity: 0.1 }));
    svg.append(s('path', { d, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const last = points[points.length - 1];
    svg.append(s('circle', { cx: x(points.length - 1), cy: y(last.value), r: 4.5, fill: 'var(--accent)', stroke: 'var(--surface-1)', 'stroke-width': 2 }));
    svg.append(s('text', { x: Math.min(W - m.r, x(points.length - 1)), y: y(last.value) - 10, 'text-anchor': 'end', style: 'fill: var(--text-primary); font-weight: 600' }, fmt(last.value)));
    const cross = s('line', { y1: m.t, y2: H - m.b, stroke: 'var(--axis)', 'stroke-width': 1, visibility: 'hidden' });
    const dot = s('circle', { r: 4.5, fill: 'var(--accent)', stroke: 'var(--surface-1)', 'stroke-width': 2, visibility: 'hidden' });
    svg.append(cross, dot);
    const hit = s('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' });
    hit.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect(), px = e.clientX - r.left;
      let i = points.length === 1 ? 0 : Math.round(((px - m.l) / (W - m.l - m.r)) * (points.length - 1)); i = Math.max(0, Math.min(points.length - 1, i));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(points[i].value)); dot.setAttribute('visibility', 'visible');
      showTip(e, [['v', fmt(points[i].value)], ['s', `${points[i].long} · ${L().attemptsN(points[i].n)}`]]);
    });
    hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip(); });
    svg.append(hit);
    box.replaceChildren(svg);
  };
  requestAnimationFrame(draw);
  box._draw = draw; RESIZE.add(box);
  return box;
}
const RESIZE = new Set();
window.addEventListener('resize', () => { for (const b of RESIZE) { if (!b.isConnected) RESIZE.delete(b); else b._draw(); } });

function statusLegend() {
  const I = L().it;
  return h('div', { class: 'axisnote' }, h('span', { class: 'key' }, h('i', { style: { background: 'var(--good)' } }), h('b', {}, '✓'), I.ontime),
    h('span', { class: 'key' }, h('i', { style: { background: 'var(--warning)' } }), h('b', {}, '◷'), I.late),
    h('span', { class: 'key' }, h('i', { style: { background: 'var(--critical)' } }), h('b', {}, '✕'), I.missed), h('span', {}, I.legend));
}

// ---------------------------------------------------------------- overview
function weekKey(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function viewOverview() {
  const R = filtered(), K = L().k, C = L().c;
  if (!R.length) return [h('div', { class: 'card empty' }, L().data.noMatch)];
  const scores = R.map((r) => r.score);
  const learners = new Set(R.map((r) => r.learner || '∅'));
  const passN = R.filter((r) => r.score >= prefs.passMark).length;
  let cOn = 0, cAll = 0; for (const r of R) for (const i of r.items) if (i.critical) { cAll++; if (i.t != null && i.onTime) cOn++; }
  const tiles = h('div', { class: 'grid g-tiles', style: { marginBottom: '16px' } },
    tile(K.mean, pct(mean(scores)), K.meanNote(Math.round(median(scores))), true),
    tile(K.attempts, String(R.length)),
    tile(K.learners, String(learners.size)),
    tile(K.pass, pct((passN / R.length) * 100), K.passNote(prefs.passMark)),
    tile(K.crit, pct(cAll ? (cOn / cAll) * 100 : null), K.critNote));

  // by scenario
  const byScen = SCENARIOS.map((sc) => { const a = R.filter((r) => r.scenario === sc.id); return a.length ? { label: tx(sc.title), value: mean(a.map((r) => r.score)), note: `n=${a.length}`, tip: [`n = ${a.length}`, `${L().k.meanNote(Math.round(median(a.map((r) => r.score))))}`] } : null; }).filter(Boolean);
  const c1 = card(C.byScen, C.byScenD, () => hbars(byScen, { ref: prefs.passMark, refLabel: K.passNote(prefs.passMark) }), { id: 'byScen', table: () => simpleTable([{ label: L().a.scenario }, { label: 'n', num: true }, { label: K.mean, num: true }], byScen.map((r) => [r.label, r.note.slice(2), pct(r.value)])) });
  // by domain
  const doms = ['Assessment', 'Treatment', 'Escalation', 'Communication', 'Safety'];
  const byDom = doms.map((d) => { const v = R.map((r) => r.domains[d]).filter((x) => x != null); return v.length ? { label: T(`dom.${d}`), value: mean(v), tip: [`n = ${v.length}`] } : null; }).filter(Boolean);
  const c2 = card(C.byDom, C.byDomD, () => hbars(byDom), { id: 'byDom', table: () => simpleTable([{ label: L().it.domain }, { label: K.mean, num: true }], byDom.map((r) => [r.label, pct(r.value)])) });
  // trend
  const weeks = new Map();
  for (const r of R) { const k = weekKey(r.startedAt).getTime(); if (!weeks.has(k)) weeks.set(k, []); weeks.get(k).push(r.score); }
  const pts = [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ label: dateFmt(k, false).replace(/ \d{4}$/, ''), long: dateFmt(k, false), value: mean(v), n: v.length }));
  const c3 = card(C.trend, C.trendD, () => (pts.length >= 2 ? lineChart(pts) : h('p', { class: 'muted' }, C.trendFew)), { id: 'trend', table: () => simpleTable([{ label: 'Week' }, { label: 'n', num: true }, { label: K.mean, num: true }], pts.map((p) => [p.long, p.n, pct(p.value)])) });
  // outcome
  const oc = OUT_ORDER.map((o) => ({ o, n: R.filter((r) => r.outcome === o).length })).filter((x) => x.n);
  const c4 = card(C.outcome, C.outcomeD, () => {
    const tot = oc.reduce((a, b) => a + b.n, 0);
    const bar = h('div', { class: 'tall', role: 'img', 'aria-label': oc.map((x) => `${outLabel(x.o)} ${Math.round((x.n / tot) * 100)}%`).join(', ') },
      oc.map((x) => { const share = (x.n / tot) * 100; const sp = h('span', { class: x.o === 'unchanged' ? 'dark' : '', style: { width: `${share}%`, background: OUT_COLOR[x.o] }, tabindex: '0' }, share >= 9 ? `${Math.round(share)}%` : '');
        const rows = [['v', `${Math.round(share)}%`], ['s', `${outLabel(x.o)} · ${L().attemptsN(x.n)}`]];
        sp.addEventListener('pointermove', (e) => showTip(e, rows)); sp.addEventListener('pointerleave', hideTip); sp.addEventListener('focus', (e) => showTip(e, rows)); sp.addEventListener('blur', hideTip); return sp; }));
    return h('div', {}, bar, h('div', { class: 'axisnote' }, oc.map((x) => h('span', { class: 'key' }, h('i', { style: { background: OUT_COLOR[x.o] } }), h('b', {}, OUT_ICON[x.o]), `${outLabel(x.o)} (${x.n})`))));
  }, { id: 'outcome', table: () => simpleTable([{ label: L().a.outcome }, { label: 'n', num: true }, { label: '%', num: true }], oc.map((x) => [outLabel(x.o), x.n, pct((x.n / R.length) * 100)])) });
  // most missed critical
  const miss = [];
  for (const sc of SCENARIOS) {
    const a = R.filter((r) => r.scenario === sc.id); if (!a.length) continue;
    for (const it of sc.expected.filter((e) => e.critical)) {
      const inc = a.filter((r) => r.items.some((i) => i.id === it.id)); if (!inc.length) continue;
      const m = inc.filter((r) => r.items.find((i) => i.id === it.id).t == null).length;
      miss.push({ label: tx(it.label), note: tx(sc.title), value: (m / inc.length) * 100, tip: [tx(sc.title), `${m} / ${inc.length}`] });
    }
  }
  miss.sort((a, b) => b.value - a.value);
  const top = miss.slice(0, 6);
  const c5 = card(C.missed, C.missedD, () => (top.length ? hbars(top) : h('p', { class: 'muted' }, L().it.none)), { id: 'missed', table: () => simpleTable([{ label: L().it.action }, { label: L().a.scenario }, { label: L().it.missed, num: true }], top.map((r) => [r.label, r.note, pct(r.value)])) });

  return [tiles, h('div', { class: 'grid g-2' }, c1, c2, c3, c4), h('div', { style: { height: '16px' } }), c5];
}

// ---------------------------------------------------------------- items
function viewItems() {
  const R = filtered(), I = L().it;
  const scs = SCENARIOS.filter((sc) => !S.filters.scenario || sc.id === S.filters.scenario);
  const out = [];
  for (const sc of scs) {
    const a = R.filter((r) => r.scenario === sc.id);
    if (!a.length) continue;
    const rows = sc.expected.map((it) => {
      const recs = a.map((r) => r.items.find((i) => i.id === it.id)).filter(Boolean);
      const n = recs.length, on = recs.filter((i) => i.t != null && i.onTime).length, late = recs.filter((i) => i.t != null && !i.onTime).length, miss = recs.filter((i) => i.t == null).length;
      const target = median(recs.map((i) => i.by).filter((x) => x != null)) ?? it.by;
      return { it, n, on, late, miss, target, med: median(recs.filter((i) => i.t != null).map((i) => i.t)) };
    });
    const seg = (r) => {
      const parts = [['on', r.on, 'var(--good)', I.ontime], ['late', r.late, 'var(--warning)', I.late], ['miss', r.miss, 'var(--critical)', I.missed]].filter((p) => p[1] > 0);
      const bar = h('div', { class: 'segbar', role: 'img', 'aria-label': parts.map((p) => `${p[3]} ${Math.round((p[1] / r.n) * 100)}%`).join(', ') },
        parts.map((p) => h('span', { style: { width: `${(p[1] / r.n) * 100}%`, background: p[2] } })));
      const tipRows = [['v', tx(r.it.label)], ...parts.map((p) => ['s', `${p[3]}: ${p[1]} (${Math.round((p[1] / r.n) * 100)}%)`])];
      bar.addEventListener('pointermove', (e) => showTip(e, tipRows)); bar.addEventListener('pointerleave', hideTip);
      return bar;
    };
    const table = h('div', { class: 'tablewrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, I.action), h('th', {}, I.domain), h('th', { class: 'num' }, I.target), h('th', { style: { minWidth: '150px' } }, ''), h('th', { class: 'num' }, `✓ ${I.ontime}`), h('th', { class: 'num' }, `◷ ${I.late}`), h('th', { class: 'num' }, `✕ ${I.missed}`), h('th', { class: 'num' }, I.median))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('td', {}, tx(r.it.label), r.it.critical ? h('span', { class: 'crit' }, I.critical) : null),
        h('td', { class: 'muted' }, T(`dom.${r.it.domain}`)),
        h('td', { class: 'num' }, fmtTarget(r.target)),
        h('td', {}, r.n ? seg(r) : '—'),
        h('td', { class: 'num' }, r.n ? pct((r.on / r.n) * 100) : '—'),
        h('td', { class: 'num' }, r.n ? pct((r.late / r.n) * 100) : '—'),
        h('td', { class: 'num' }, r.n ? pct((r.miss / r.n) * 100) : '—'),
        h('td', { class: 'num' }, fmtSec(r.med)))))));
    const unsafe = (sc.avoid || []).map((av) => ({ label: tx(av.label), n: a.filter((r) => r.avoid.includes(av.id)).length })).filter((x) => x.n);
    const body = h('div', {}, statusLegend(), h('div', { style: { height: '10px' } }), table,
      h('h2', { style: { marginTop: '18px' } }, I.unsafe), h('p', { class: 'desc' }, I.unsafeD),
      unsafe.length ? simpleTable([{ label: I.action }, { label: 'n', num: true }, { label: '%', num: true }], unsafe.map((u) => [u.label, u.n, pct((u.n / a.length) * 100)])) : h('p', { class: 'muted' }, I.none));
    out.push(h('div', { class: 'card', style: { marginBottom: '16px' } }, h('h2', {}, `${tx(sc.title)}`), h('p', { class: 'desc' }, L().attemptsN(a.length)), body));
  }
  return out.length ? out : [h('div', { class: 'card empty' }, L().data.noMatch)];
}

// ---------------------------------------------------------------- learners
function sortable(kind, cols, rows, onRow) {
  const [key, dir] = S.sort[kind];
  const sorted = [...rows].sort((a, b) => { const x = a[key], y = b[key]; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * dir; });
  return h('div', { class: 'tablewrap' }, h('table', {},
    h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: `sort${c.num ? ' num' : ''}`, 'aria-sort': key === c.key ? (dir > 0 ? 'ascending' : 'descending') : 'none', onclick: () => { S.sort[kind] = [c.key, key === c.key ? -dir : (c.num ? -1 : 1)]; renderView(); } }, c.label, key === c.key ? (dir > 0 ? ' ▲' : ' ▼') : '')))),
    h('tbody', {}, sorted.map((r) => h('tr', { class: onRow ? 'click' : '', onclick: onRow ? () => onRow(r) : null }, cols.map((c) => h('td', { class: c.num ? 'num' : '' }, c.fmt ? c.fmt(r[c.key], r) : (r[c.key] ?? '—'))))))));
}
function viewLearners() {
  const R = filtered(), Lb = L().l;
  const by = new Map();
  for (const r of R) { const k = r.learner || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const rows = [...by.entries()].map(([id, a]) => {
    const row = { id, learner: id || L().a.anon, cohort: [...new Set(a.map((r) => r.cohort).filter(Boolean))].join(', '), attempts: a.length, last: a.map((r) => r.startedAt).sort().pop(), mean: mean(a.map((r) => r.score)), crit: a.reduce((x, r) => x + critMissed(r), 0) };
    for (const sc of SCENARIOS) { const v = a.filter((r) => r.scenario === sc.id).map((r) => r.score); row[`best_${sc.id}`] = v.length ? Math.max(...v) : null; }
    return row;
  });
  const cols = [{ key: 'learner', label: Lb.learner }, { key: 'cohort', label: Lb.cohort }, { key: 'attempts', label: Lb.attempts, num: true }, { key: 'last', label: Lb.last, fmt: (v) => dateFmt(v) },
    { key: 'mean', label: Lb.mean, num: true, fmt: pct },
    ...SCENARIOS.map((sc) => ({ key: `best_${sc.id}`, label: `${Lb.best}: ${tx(sc.title).split(/[:(]/)[0].trim()}`, num: true, fmt: (v) => (v == null ? '—' : `${v}%`) })),
    { key: 'crit', label: Lb.crit, num: true }];
  return [h('div', { class: 'card' }, sortable('learners', cols, rows, (r) => { S.filters.learner = r.id; go('attempts'); }))];
}

// ---------------------------------------------------------------- attempts
function viewAttempts() {
  const R = filtered(), A = L().a;
  const rows = R.map((r) => ({ r, startedAt: r.startedAt, learner: r.learner || A.anon, scenario: scTitle(r.scenario), score: r.score, outcome: r.outcome, durationSec: r.durationSec, crit: critMissed(r), lang: (r.lang || '').toUpperCase(), device: r.device || '' }));
  const cols = [{ key: 'startedAt', label: A.date, fmt: (v) => dateFmt(v) }, { key: 'learner', label: A.learner }, { key: 'scenario', label: A.scenario },
    { key: 'score', label: A.score, num: true, fmt: (v) => `${v}%` },
    { key: 'outcome', label: A.outcome, fmt: (v) => h('span', { class: 'pill' }, h('span', { class: 'dot', style: { background: OUT_COLOR[v] || 'var(--axis)' } }), `${OUT_ICON[v] || ''} ${outLabel(v)}`) },
    { key: 'durationSec', label: A.duration, num: true, fmt: fmtSec }, { key: 'crit', label: A.critMiss, num: true }, { key: 'lang', label: A.lang }, { key: 'device', label: A.device }];
  return [h('div', { class: 'card' }, R.length ? sortable('attempts', cols, rows, (row) => openAttempt(row.r)) : h('div', { class: 'empty' }, L().data.noMatch))];
}
function openAttempt(r) {
  const D = L().d, I = L().it, sc = SCENARIO[r.scenario];
  const dr = document.getElementById('drawer'), scrim = document.getElementById('scrim');
  const close = () => { dr.classList.remove('open'); scrim.classList.remove('open'); dr.setAttribute('aria-hidden', 'true'); };
  scrim.onclick = close;
  const items = (sc ? sc.expected : []).map((e) => ({ e, rec: r.items.find((i) => i.id === e.id) })).filter((x) => x.rec);
  const status = (rec) => (rec.t == null ? ['var(--critical)', '✕', D.notDone] : rec.onTime ? ['var(--good)', '✓', I.ontime] : ['var(--warning)', '◷', I.late]);
  const doms = Object.entries(r.domains).map(([k, v]) => ({ label: T(`dom.${k}`), value: v }));
  const avoidL = (r.avoid || []).map((id) => tx(sc?.avoid?.find((a) => a.id === id)?.label) || id);
  dr.replaceChildren(...[
    h('div', { style: { display: 'flex', alignItems: 'start', gap: '12px' } }, h('div', { style: { flex: 1 } }, h('h3', {}, scTitle(r.scenario)), h('div', { class: 'muted' }, `${dateFmt(r.startedAt)} · ${D.meta(r)}`)), h('button', { class: 'btn', onclick: close }, D.close)),
    h('div', { style: { display: 'flex', gap: '24px', margin: '16px 0 4px', flexWrap: 'wrap' } },
      h('div', {}, h('div', { class: 'muted' }, L().a.score), h('div', { style: { fontSize: '34px', fontWeight: 600 } }, `${r.score}%`)),
      h('div', {}, h('div', { class: 'muted' }, L().a.outcome), h('div', { style: { marginTop: '10px' } }, h('span', { class: 'pill' }, h('span', { class: 'dot', style: { background: OUT_COLOR[r.outcome] } }), `${OUT_ICON[r.outcome] || ''} ${outLabel(r.outcome)}`))),
      h('div', {}, h('div', { class: 'muted' }, L().a.duration), h('div', { style: { marginTop: '8px', fontSize: '18px' } }, fmtSec(r.durationSec))),
      r.newsStart != null ? h('div', {}, h('div', { class: 'muted' }, D.news), h('div', { style: { marginTop: '8px', fontSize: '18px' } }, `${r.newsStart} → ${r.newsEnd ?? '—'}`)) : null),
    h('h4', {}, D.domains), hbars(doms),
    h('h4', {}, D.timeline),
    simpleTable([{ label: I.action }, { label: I.target, num: true }, { label: D.done, num: true }, { label: '' }],
      items.map(({ e, rec }) => { const [c, ic, txt] = status(rec); return [h('span', {}, tx(e.label), e.critical ? h('span', { class: 'crit' }, I.critical) : null), fmtTarget(rec.by ?? e.by), rec.t == null ? '—' : fmtSec(rec.t), h('span', { class: 'pill' }, h('span', { class: 'dot', style: { background: c } }), `${ic} ${txt}`)]; })),
    h('h4', {}, D.unsafe), avoidL.length ? h('ul', {}, avoidL.map((x) => h('li', {}, x))) : h('p', { class: 'muted' }, I.none),
    h('h4', {}, D.safety), (r.safety || []).length ? h('ul', {}, r.safety.map((x) => h('li', {}, `${fmtSec(x.t)} · ${x.text}`))) : h('p', { class: 'muted' }, I.none),
    (r.dialogue || []).length ? h('div', {}, h('h4', {}, `${D.convo} (${r.dialogue.length})`),
      h('div', { style: { display: 'grid', gap: '6px' } }, r.dialogue.map(([tt, who, text]) => h('div', { style: { display: 'flex', gap: '10px', alignItems: 'baseline' } },
        h('span', { class: 'muted', style: { fontVariantNumeric: 'tabular-nums', minWidth: '42px' } }, fmtSec(tt)),
        h('span', { class: 'pill', style: { minWidth: '74px', justifyContent: 'center' } }, who === 'N' ? D.nurse : D.patient),
        h('span', { style: who === 'N' ? {} : { color: 'var(--accent-ink)' } }, text))))) : null,
    (r.actions || []).length ? h('details', {}, h('summary', { style: { cursor: 'pointer', marginTop: '18px', fontWeight: 600 } }, `${D.log} (${r.actions.length})`),
      simpleTable([{ label: 't', num: true }, { label: '' }], r.actions.map(([id, tt, via]) => [fmtSec(tt), `${safeLabel(id)}${via === 'voice' ? ` (${D.byVoice})` : via === 'hands' ? ` (${D.byHands})` : ''}`]))) : null,
  ].filter(Boolean));
  dr.classList.add('open'); scrim.classList.add('open'); dr.setAttribute('aria-hidden', 'false'); dr.scrollTop = 0;
}
const safeLabel = (id) => { if (L().palp[id]) return L().palp[id]; try { return (ACTION[id] && aLabel(ACTION[id])) || id; } catch (e) { return id; } };

// ---------------------------------------------------------------- settings / config.json
const DEFAULT_CONFIG = { institution: '', cohort: '', resultsEndpoint: '', resultsKey: '', aiRelay: '', defaultLang: '', requireLearnerId: false, coach: true, speed: 1, voice: true, scenarios: {} };
async function loadServerConfig(report) {
  try { const r = await fetch('config.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); S.config = { ...DEFAULT_CONFIG, ...(await r.json()) }; report && report(L().s.loaded, 'ok'); }
  catch (e) { S.config = S.config || JSON.parse(JSON.stringify(DEFAULT_CONFIG)); report && report(L().s.loadFail, 'err'); }
}
// "m:ss", or a plain number of minutes
const parseMS = (v) => { const m = String(v).trim().match(/^(\d+)(?::(\d{1,2}))?$/); return m ? Number(m[1]) * 60 + (m[2] != null ? Number(m[2]) : 0) : null; };
function cleanConfig(c) {
  const out = JSON.parse(JSON.stringify(c));
  for (const [id, sc] of Object.entries(out.scenarios || {})) {
    if (sc.deadlines && !Object.keys(sc.deadlines).length) delete sc.deadlines;
    if (sc.enabled !== false) delete sc.enabled;
    if (!sc.minutes) delete sc.minutes;
    if (!Object.keys(sc).length) delete out.scenarios[id];
  }
  return out;
}
function viewSettings() {
  const Sx = L().s;
  if (!S.config) { loadServerConfig().then(renderView); return [h('div', { class: 'card' }, '…')]; }
  const c = S.config;
  const status = h('div', { class: 'status' });
  const report = (msg, cls) => { status.textContent = msg; status.className = `status ${cls || ''}`; };
  const pre = h('pre', { class: 'code' });
  const refresh = () => { pre.textContent = JSON.stringify(cleanConfig(c), null, 2); };
  const text = (key, type = 'text', ph = '') => h('input', { type, value: c[key] ?? '', placeholder: ph, oninput: (e) => { c[key] = e.target.value.trim(); refresh(); } });
  const check = (key) => h('input', { type: 'checkbox', checked: !!c[key], onchange: (e) => { c[key] = e.target.checked; refresh(); } });
  const general = h('div', { class: 'form' },
    h('label', {}, Sx.institution), text('institution'),
    h('label', {}, Sx.cohort), text('cohort'), h('div', { class: 'hint' }, Sx.cohortH),
    h('label', {}, Sx.endpoint), text('resultsEndpoint', 'url', 'https://script.google.com/macros/s/…/exec'), h('div', { class: 'hint' }, Sx.endpointH),
    h('label', {}, Sx.key), text('resultsKey', 'text'), h('div', { class: 'hint' }, Sx.keyH),
    h('label', {}, Sx.relay), text('aiRelay', 'url', 'https://ed-sim-relay.<you>.workers.dev'), h('div', { class: 'hint' }, Sx.relayH),
    h('label', {}, Sx.defLang), h('select', { onchange: (e) => { c.defaultLang = e.target.value; refresh(); } }, [['', Sx.auto], ['en', 'English (UK)'], ['it', 'Italiano']].map(([v, l]) => h('option', { value: v, selected: (c.defaultLang || '') === v }, l))),
    h('label', {}, Sx.reqId), check('requireLearnerId'),
    h('label', {}, Sx.coach), check('coach'),
    h('label', {}, Sx.voice), check('voice'),
    h('label', {}, Sx.speed), h('select', { onchange: (e) => { c.speed = Number(e.target.value); refresh(); } }, [1, 2].map((v) => h('option', { value: v, selected: Number(c.speed) === v }, `×${v}`))),
    h('label', {}, Sx.pass), h('input', { type: 'number', min: 0, max: 100, value: prefs.passMark, onchange: (e) => { prefs.passMark = Math.max(0, Math.min(100, Number(e.target.value) || 70)); savePrefs(); } }), h('div', { class: 'hint' }, Sx.passH),
  );
  const scBlocks = SCENARIOS.map((sc) => {
    const cfg = (c.scenarios[sc.id] ||= {});
    const dl = (cfg.deadlines ||= {});
    return h('details', { class: 'sc-block' },
      h('summary', {}, h('input', { type: 'checkbox', checked: cfg.enabled !== false, onclick: (e) => e.stopPropagation(), onchange: (e) => { cfg.enabled = e.target.checked; refresh(); }, 'aria-label': Sx.enabled }), tx(sc.title),
        h('span', { class: 'muted', style: { fontWeight: 400 } }, `· ${Sx.minutes}:`), h('input', { type: 'number', min: 3, max: 60, value: cfg.minutes || sc.minutes, onclick: (e) => e.stopPropagation(), onchange: (e) => { const v = Number(e.target.value); cfg.minutes = v && v !== sc.minutes ? v : undefined; refresh(); } })),
      simpleTable([{ label: L().it.action }, { label: L().it.domain }, { label: Sx.deadline }, { label: '' }],
        sc.expected.map((it) => {
          if (it.by >= 3600) return [h('span', {}, tx(it.label), it.critical ? h('span', { class: 'crit' }, L().it.critical) : null), T(`dom.${it.domain}`), '—', ''];
          const inp = h('input', { type: 'text', value: fmtSec(dl[it.id] ?? it.by), style: { width: '80px' }, onchange: (e) => { const v = parseMS(e.target.value); if (v == null || v === it.by) delete dl[it.id]; else dl[it.id] = v; e.target.value = fmtSec(dl[it.id] ?? it.by); refresh(); } });
          return [h('span', {}, tx(it.label), it.critical ? h('span', { class: 'crit' }, L().it.critical) : null), T(`dom.${it.domain}`), inp, h('button', { class: 'linkbtn', onclick: () => { delete dl[it.id]; inp.value = fmtSec(it.by); refresh(); } }, Sx.reset)];
        })));
  });
  refresh();
  const download = () => { const blob = new Blob([JSON.stringify(cleanConfig(c), null, 2) + '\n'], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(blob), download: 'config.json' }); document.body.append(a); a.click(); a.remove(); };
  return [h('div', { class: 'card settings' },
    h('p', { class: 'desc', style: { fontSize: '13.5px' } }, Sx.intro),
    h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: async () => { await loadServerConfig(report); renderView(); } }, Sx.load), h('button', { class: 'btn primary', onclick: download }, Sx.download), h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(pre.textContent); report(Sx.copied, 'ok'); } catch (e) { report(String(e), 'err'); } } }, Sx.copy)), status,
    h('h3', {}, Sx.general), general,
    h('h3', {}, Sx.scen), ...scBlocks,
    h('h3', {}, Sx.preview), pre)];
}

// ---------------------------------------------------------------- data sources
function viewData() {
  const Dx = L().data;
  const status = () => h('div', { class: 'status' });
  const say = (el, msg, cls) => { el.textContent = msg; el.className = `status ${cls || ''}`; };

  const sSheet = status();
  const url = h('input', { type: 'url', value: prefs.url || '', placeholder: 'https://script.google.com/macros/s/…/exec', style: { width: '100%' } });
  const key = h('input', { type: 'password', value: prefs.key || '', style: { width: '100%' } });
  const remember = h('input', { type: 'checkbox', checked: !!prefs.remember });
  const loadSheet = async () => {
    say(sSheet, '…');
    try {
      const u = new URL(url.value.trim()); if (key.value) u.searchParams.set('key', key.value);
      const r = await fetch(u.toString()); const j = await r.json();
      if (j.ok === false) throw new Error(j.error || 'error');
      const n = addRecords(j.records || j, 'sheet');
      prefs.remember = remember.checked; prefs.url = remember.checked ? url.value.trim() : ''; prefs.key = remember.checked ? key.value : ''; savePrefs();
      say(sSheet, Dx.loadedN(n, 'Google Sheet'), 'ok'); renderShell();
    } catch (e) { say(sSheet, Dx.fail(e.message || e), 'err'); }
  };
  const sDev = status();
  const loadDevice = () => { const list = store.get('edvr.results', []); if (!list.length) return say(sDev, Dx.noneDevice); const n = addRecords(list, 'device'); say(sDev, Dx.loadedN(n, Dx.device), 'ok'); renderShell(); };
  const sFile = status();
  const fileIn = h('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', multiple: true, hidden: true, onchange: async (e) => {
    let total = 0;
    try {
      for (const f of e.target.files) {
        const txt = await f.text();
        let list = [];
        if (/\.csv$/i.test(f.name) || /^[^{[]/.test(txt.trim())) list = parseCSVRecords(txt);
        else { const j = JSON.parse(txt); list = Array.isArray(j) ? j : j.records || []; }
        total += addRecords(list, 'file');
      }
      say(sFile, Dx.loadedN(total, Dx.file), 'ok'); renderShell();
    } catch (err) { say(sFile, Dx.fail(err.message || err), 'err'); }
    e.target.value = '';
  } });
  const sDemo = status();
  const loadDemo = () => { const n = addRecords(demoCohort(), 'demo'); say(sDemo, Dx.loadedN(n, Dx.demo), 'ok'); renderShell(); };

  const src = (title, desc, ...body) => h('div', { class: 'card' }, h('h2', {}, title), h('p', { class: 'desc' }, desc), ...body);
  return [
    h('p', { class: 'muted', style: { marginTop: 0 } }, Dx.intro),
    h('div', { class: 'src' },
      src(Dx.sheet, Dx.sheetD, h('div', { class: 'form', style: { gridTemplateColumns: 'max-content 1fr' } }, h('label', {}, Dx.url), url, h('label', {}, Dx.key), key, h('span', {}), h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, remember, Dx.remember)),
        h('div', { class: 'toolbar' }, h('button', { class: 'btn primary', onclick: loadSheet }, Dx.loadSheet)), sSheet),
      src(Dx.device, Dx.deviceD, h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: loadDevice }, Dx.loadDevice)), sDev),
      src(Dx.file, Dx.fileD, h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: () => fileIn.click() }, Dx.choose), fileIn), sFile),
      src(Dx.demo, Dx.demoD, h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: loadDemo }, Dx.loadDemo), S.records.some((r) => r.demo) ? h('button', { class: 'linkbtn', onclick: () => { S.records = S.records.filter((r) => !r.demo); saveRecords(); render(); } }, Dx.removeDemo) : null), sDemo)),
    h('div', { style: { height: '16px' } }),
    src(Dx.export, Dx.exportD, h('div', { class: 'toolbar' },
      h('button', { class: 'btn', onclick: () => downloadText('ed-vr-attempts.csv', attemptsCSV(filtered())) }, Dx.expAttempts),
      h('button', { class: 'btn', onclick: () => downloadText('ed-vr-items.csv', itemsCSV(filtered())) }, Dx.expItems),
      h('button', { class: 'btn', onclick: () => downloadText('ed-vr-results.json', JSON.stringify({ exported: new Date().toISOString(), records: S.records.map(({ _src, ...r }) => r) }, null, 1)) }, Dx.expJson),
      h('span', { style: { flex: 1 } }),
      h('button', { class: 'linkbtn', style: { color: 'var(--critical-ink)' }, onclick: () => { if (confirm(Dx.clear + '?')) { S.records = []; saveRecords(); render(); } } }, Dx.clear))),
  ];
}
function downloadText(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'text/csv' })), download: name });
  document.body.append(a); a.click(); a.remove();
}
const csvCell = (v) => { const s0 = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); const s1 = /^[=+\-@]/.test(s0) ? `'${s0}` : s0; return /[",\n]/.test(s1) ? `"${s1.replace(/"/g, '""')}"` : s1; };
const toCSV = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
function attemptsCSV(R) {
  const doms = ['Assessment', 'Treatment', 'Escalation', 'Communication', 'Safety'];
  const head = ['id', 'startedAt', 'learner', 'cohort', 'institution', 'scenario', 'variant', 'lang', 'score', ...doms.map((d) => `domain_${d}`), 'outcome', 'durationSec', 'criticalMissed', 'newsStart', 'newsEnd', 'coach', 'speed', 'device', 'json'];
  return toCSV([head, ...R.map((r) => [r.id, r.startedAt, r.learner, r.cohort, r.institution, r.scenario, r.variant, r.lang, r.score, ...doms.map((d) => r.domains[d]), r.outcome, r.durationSec, critMissed(r), r.newsStart, r.newsEnd, r.coach, r.speed, r.device, JSON.stringify((({ _src, ...x }) => x)(r))])]);
}
function itemsCSV(R) {
  const rows = [['attemptId', 'startedAt', 'learner', 'cohort', 'scenario', 'item', 'label', 'domain', 'critical', 'targetSec', 'doneSec', 'status']];
  for (const r of R) {
    const sc = SCENARIO[r.scenario];
    for (const i of r.items) { const e = sc?.expected.find((x) => x.id === i.id); rows.push([r.id, r.startedAt, r.learner, r.cohort, r.scenario, i.id, e ? tx(e.label) : i.id, e?.domain, !!i.critical, i.by ?? e?.by, i.t, i.t == null ? 'missed' : i.onTime ? 'on_time' : 'late']); }
  }
  return toCSV(rows);
}
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ''));
}
function parseCSVRecords(text) {
  const rows = parseCSV(text); if (rows.length < 2) return [];
  const head = rows[0], j = head.indexOf('json');
  if (j < 0) throw new Error('CSV has no "json" column');
  return rows.slice(1).map((r) => { try { return JSON.parse(r[j]); } catch (e) { return null; } }).filter(Boolean);
}

// ---------------------------------------------------------------- demo cohort
const DEMO_TALK = {
  asthma: {
    en: [[35, 'N', "Hi, I'm Alex, one of the nurses. How are you feeling?"], [38, 'P', "Can't... get my... breath..."], [52, 'N', 'Any allergies to medicines?'], [55, 'P', 'Aspirin... makes it... worse.'], [140, 'N', "I'm going to give you a nebuliser to open your airways."], [144, 'P', 'Okay... thank you...']],
    it: [[30, 'N', "Buongiorno, sono Giulia, l'infermiera. Come si sente?"], [34, 'P', 'Non... respiro...'], [50, 'N', 'Ha allergie a farmaci?'], [53, 'P', "L'aspirina... mi peggiora..."]],
  },
  sepsis: {
    en: [[40, 'N', "Hello, my name's Sam, I'm one of the nurses. Do you know where you are?"], [44, 'P', "Is this... the hospital? Where's my daughter?"], [70, 'N', 'Are you allergic to anything?'], [73, 'P', 'Penicillin. I came out in a rash all over.']],
    it: [[42, 'N', "Buongiorno, mi chiamo Marco, sono l'infermiere. Sa dove si trova?"], [46, 'P', "È l'ospedale? Dov'è mia figlia?"], [80, 'N', 'È allergico a qualcosa?'], [83, 'P', 'Alla penicillina. Mi erano venute macchie dappertutto.']],
  },
  stemi: {
    en: [[25, 'N', "I'm Priya, the nurse looking after you. Where's the pain?"], [28, 'P', "Right in the middle. It's going into my arm and my jaw."], [60, 'N', 'Out of ten, how bad is it?'], [62, 'P', 'Nine. Is it a heart attack?']],
    it: [[25, 'N', "Sono Luca, l'infermiere. Dove sente il dolore?"], [28, 'P', 'Qui in mezzo, va al braccio e alla mandibola.'], [60, 'N', 'Da uno a dieci quanto è forte?'], [62, 'P', 'Nove. È un infarto?']],
  },
  anaphylaxis: {
    en: [[20, 'N', "Hi, I'm Jo, one of the nurses. What happened?"], [23, 'P', 'Curry... peanuts... my throat is tight...'], [40, 'N', "I'm going to give you an injection of adrenaline in your thigh."], [43, 'P', "Please... don't leave me..."]],
    it: [[20, 'N', "Ciao, sono Anna, l'infermiera. Cosa è successo?"], [23, 'P', 'Il curry... arachidi... la gola si chiude...'], [40, 'N', "Le faccio un'iniezione di adrenalina nella coscia."], [43, 'P', 'Non mi lasci... sola...']],
  },
};
function demoCohort() {
  let seed = 20261211;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const out = [];
  const now = Date.now();
  for (let L0 = 0; L0 < 18; L0++) {
    const learner = `N${1040 + L0 * 7}`, cohort = L0 < 10 ? 'Demo · Band 5 preceptorship' : 'Demo · Newly qualified (IT)';
    const base = 0.42 + rnd() * 0.3, nA = 2 + Math.floor(rnd() * 5);
    for (let k = 0; k < nA; k++) {
      const sc = SCENARIOS[Math.floor(rnd() * SCENARIOS.length)];
      const skill = Math.min(0.95, base + k * 0.07 + (rnd() - 0.5) * 0.12);
      const when = now - (68 - (k / nA) * 60 - rnd() * 6) * 864e5;
      let got = 0, max = 0; const dom = {};
      const items = sc.expected.map((e) => {
        const by = Math.min(e.by, sc.minutes * 60);
        const p = Math.min(0.97, skill + (e.critical ? 0.08 : -0.05) + (rnd() - 0.5) * 0.25);
        const done = rnd() < p;
        const t = done ? Math.round(by * (0.35 + (1.25 - skill) * rnd() * 1.3)) : null;
        const onTime = done && t <= e.by;
        const sc0 = done ? (onTime ? e.weight : e.weight * 0.5) : 0;
        got += sc0; max += e.weight; (dom[e.domain] ||= [0, 0]); dom[e.domain][0] += sc0; dom[e.domain][1] += e.weight;
        return { id: e.id, t, onTime, critical: !!e.critical, by: e.by };
      });
      const avoid = (sc.avoid || []).filter(() => rnd() < (1 - skill) * 0.25).map((a) => a.id);
      const score = Math.max(0, Math.round((got / max) * 100 - avoid.length * 8));
      const outcome = score >= 78 ? 'improving' : score >= 60 ? 'unchanged' : score >= 40 ? 'deteriorating' : 'peri';
      const lang0 = L0 < 10 ? 'en' : 'it';
      const dialogue = rnd() < 0.6 ? (DEMO_TALK[sc.id] || {})[lang0] || [] : [];
      out.push({ v: 1, demo: true, dialogue, id: `demo-${L0}-${k}`, startedAt: new Date(when).toISOString(), scenario: sc.id, variant: Math.floor(rnd() * 2), lang: lang0,
        durationSec: Math.round(sc.minutes * 60 * (0.7 + rnd() * 0.3)), score, domains: Object.fromEntries(Object.entries(dom).map(([d, [g, m]]) => [d, Math.round((g / m) * 100)])), outcome, endReason: 'time',
        newsStart: 7 + Math.floor(rnd() * 3), newsEnd: outcome === 'improving' ? 3 + Math.floor(rnd() * 2) : outcome === 'peri' ? 11 : 6, coach: rnd() < 0.5, speed: 1,
        items, avoid, safety: [], actions: [], learner, cohort, institution: 'Demo hospital', device: 'Quest 2', quality: 'low' });
    }
  }
  return out;
}

// ---------------------------------------------------------------- boot
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => { prefs.lang = b.dataset.lang; savePrefs(); setLang(b.dataset.lang); render(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { document.getElementById('drawer').classList.remove('open'); document.getElementById('scrim').classList.remove('open'); } });
const q = new URLSearchParams(location.search);
let savedLang = null; try { savedLang = localStorage.getItem('edvr.lang'); } catch (e) { /* blocked */ }
setLang(q.get('lang') || prefs.lang || savedLang || ((navigator.language || '').startsWith('it') ? 'it' : 'en'));
if (q.has('demo') && !S.records.length) addRecords(demoCohort(), 'demo');
if (!TABS.includes(S.tab)) S.tab = 'overview';
loadServerConfig().then(() => renderShell());
render();
window.__dash = S;
