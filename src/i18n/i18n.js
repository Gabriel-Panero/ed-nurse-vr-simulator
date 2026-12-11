// Minimal i18n: English (UK practice) and Italian (Italian Pronto Soccorso practice).
import EN from './en.js';
import IT from './it.js';

const TABLES = { en: EN, it: IT };
let lang = 'en';
const listeners = [];

export const LANGS = [{ id: 'en', label: 'English (UK)' }, { id: 'it', label: 'Italiano' }];
export const getLang = () => lang;
export function setLang(l) {
  if (!TABLES[l] || l === lang) return;
  lang = l;
  try { localStorage.setItem('edvr.lang', l); } catch (e) { /* storage may be unavailable */ }
  for (const f of listeners) f(l);
}
export function onLang(f) { listeners.push(f); }

// UI string by key, with {placeholders}
export function t(key, vars = {}) {
  const s = TABLES[lang][key] ?? EN[key] ?? key;
  return typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '')) : s;
}
// Inline bilingual choice (used inside scenario functions)
export const L = (en, it) => (lang === 'it' && it != null ? it : en);
// Resolve a bilingual value: {en, it} objects, functions of the session, or plain values
export function tx(v, S) {
  if (typeof v === 'function') return tx(v(S), S);
  if (v && typeof v === 'object' && !Array.isArray(v) && ('en' in v || 'it' in v)) return lang === 'it' ? (v.it ?? v.en) : v.en;
  return v;
}
// Locale-aware number formatting (Italian uses a decimal comma)
export const num = (x, d = 1) => (lang === 'it' ? x.toFixed(d).replace('.', ',') : x.toFixed(d));
// Blood glucose: mmol/L in the UK, mg/dL in Italy
export const glucose = (mmol) => (lang === 'it' ? `${Math.round(mmol * 18)} mg/dL` : `${mmol.toFixed(1)} mmol/L`);
