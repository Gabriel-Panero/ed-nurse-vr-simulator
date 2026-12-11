// Optional recorded voice lines. If assets/voice/manifest.json lists a clip for the
// current language, scenario and line key, it is played (spatialised at the patient's
// mouth, with amplitude-driven lip-sync) instead of text-to-speech.
// Manifest format: { "en": { "asthma": { "q_feel": "en/asthma/q_feel.mp3", ... } }, "it": { ... } }
// Variant-specific clips can be keyed "q_feel@1" (second patient variant).
export class VoiceBank {
  constructor(audio, base = 'assets/voice/') { this.audio = audio; this.base = base; this.manifest = {}; this.cache = new Map(); }
  async load() {
    try { const r = await fetch(this.base + 'manifest.json', { cache: 'no-cache' }); if (r.ok) this.manifest = await r.json(); } catch (e) { this.manifest = {}; }
    return this;
  }
  find(lang, scenario, key, variant = 0) {
    const m = this.manifest?.[lang]?.[scenario]; if (!m || !key) return null;
    return m[`${key}@${variant}`] || m[key] || null;
  }
  async play(path, target) {
    const a = this.audio; if (!a.enabled) return null;
    let buf = this.cache.get(path);
    if (!buf) { const r = await fetch(this.base + path); buf = await a.ctx.decodeAudioData(await r.arrayBuffer()); this.cache.set(path, buf); }
    const src = a.ctx.createBufferSource(); src.buffer = buf;
    const an = a.ctx.createAnalyser(); an.fftSize = 512;
    src.connect(an); an.connect(target || a.listener.getInput()); src.start();
    return { analyser: an, duration: buf.duration };
  }
}
