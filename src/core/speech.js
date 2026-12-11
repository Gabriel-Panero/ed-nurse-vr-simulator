// Text-to-speech for the patient and staff voices (Web Speech API).
// The Quest browser may not ship synthetic voices; if none are available the
// simulator falls back to subtitles only. Lip-sync timing is estimated from text.

const clean = (t) => t
  .replace(/SpO₂/g, 'S P O 2').replace(/O₂/g, 'O 2').replace(/CO₂/g, 'C O 2').replace(/₂/g, '2')
  .replace(/\.\.\./g, ', ').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();

export class Speech {
  constructor() {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.voices = []; this.enabled = true;
    if (this.synth) {
      const load = () => { this.voices = this.synth.getVoices() || []; };
      load(); this.synth.onvoiceschanged = load;
    }
  }
  get available() { return !!(this.synth && this.voices.length); }

  hasLang(lang) { return this.voices.some((x) => x.lang && x.lang.toLowerCase().startsWith(lang)); }

  _voice(gender, lang = 'en') {
    const v = this.voices;
    const local = v.filter((x) => (lang === 'it' ? /^it/i : /en[-_]GB/i).test(x.lang));
    const pool = local.length ? local : v.filter((x) => (lang === 'it' ? /^it/i : /^en/i).test(x.lang));
    if (!pool.length) return null;
    const fem = /female|woman|libby|sonia|hazel|susan|serena|kate|martha|fiona|moira|samantha|karen|tessa|elsa|isabella|alice|federica|paola|giorgia|cosimo-no/i;
    const mal = /male|man|ryan|george|thomas|daniel|arthur|oliver|alex|fred|rishi|diego|cosimo|luca|giuseppe|benigno/i;
    const pick = pool.find((x) => (gender === 'female' ? fem : mal).test(x.name) && !(gender === 'female' ? /\bmale\b/i : /female/i).test(x.name));
    return pick || pool[gender === 'female' ? 0 : Math.min(1, pool.length - 1)] || v[0];
  }

  // Returns an estimated duration in seconds (used for lip-sync and subtitles).
  speak(text, { gender = 'female', rate = 1, pitch = 1, lang = 'en' } = {}, onEnd) {
    const words = text.split(/\s+/).length;
    const pauses = (text.match(/\.\.\.|,|\./g) || []).length;
    const est = (words / 2.6 + pauses * 0.25) / rate + 0.3;
    const voice = this.enabled && this.available ? this._voice(gender, lang) : null;
    if (!voice) { if (onEnd) setTimeout(onEnd, est * 1000); return est; }
    const u = new SpeechSynthesisUtterance(clean(text));
    u.voice = voice; u.lang = voice.lang;
    u.rate = rate; u.pitch = pitch;
    if (onEnd) u.onend = onEnd;
    this.synth.speak(u);
    return est;
  }
  cancel() { if (this.synth) this.synth.cancel(); }
}
