// Live voice conversation with the AI patient (OpenAI Realtime API over WebRTC).
//
// Your relay (tools/ai-relay) holds the OpenAI key and hands this page a short-lived
// session key; the headset then talks to OpenAI directly with low latency. The nurse
// holds a button to talk (push-to-talk): nothing is sent to the model until the button
// is released, and the patient replies in its own voice. Scripted patient lines from
// the scenario are spoken in the same voice.
const OPENAI_CALLS = 'https://api.openai.com/v1/realtime/calls';

export class RealtimePatient {
  constructor({ relay, getCode, onState, onHeard, onReplyDelta, onReplyDone, onError, onAnalyser }) {
    this.relay = String(relay || '').replace(/\/+$/, '');
    this.getCode = getCode; this.cb = { onState, onHeard, onReplyDelta, onReplyDone, onError, onAnalyser };
    this.state = 'off'; this.queue = []; this.reply = ''; this.replyKind = null; this.talkT = 0;
  }
  get connected() { return ['ready', 'listening', 'thinking', 'speaking'].includes(this.state); }
  _set(s, info) { this.state = s; this.cb.onState && this.cb.onState(s, info); }
  _send(ev) { if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(ev)); }

  async connect({ lang, voice, speed, instructions }) {
    if (this.pc || this.state === 'connecting') return;
    this._set('connecting');
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) { this._set('error', 'mic'); throw Object.assign(new Error('mic'), { kind: 'mic' }); }
    try {
      const r = await fetch(`${this.relay}/session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: (this.getCode && this.getCode()) || '', lang, voice, speed, instructions }),
      });
      if (r.status === 401) throw Object.assign(new Error('code'), { kind: 'code' });
      const tok = await r.json().catch(() => ({}));
      if (!r.ok || !tok.value) throw new Error(tok.error || `relay ${r.status}`);
      const pc = new RTCPeerConnection();
      this.pc = pc;
      pc.ontrack = (e) => this._remote(e.streams[0]);
      pc.onconnectionstatechange = () => { if (['failed', 'closed', 'disconnected'].includes(pc.connectionState) && this.pc === pc) { this.close(); this._set('error', 'lost'); } };
      for (const tr of this.mic.getTracks()) pc.addTrack(tr, this.mic);
      const dc = pc.createDataChannel('oai-events'); this.dc = dc;
      const opened = new Promise((res, rej) => { dc.onopen = res; setTimeout(() => rej(new Error('timeout')), 15000); });
      dc.onmessage = (e) => { try { this._event(JSON.parse(e.data)); } catch (x) { /* ignore */ } };
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      const ans = await fetch(`${OPENAI_CALLS}?model=${encodeURIComponent(tok.model || '')}`, {
        method: 'POST', body: offer.sdp, headers: { Authorization: `Bearer ${tok.value}`, 'Content-Type': 'application/sdp' },
      });
      if (!ans.ok) throw new Error(`OpenAI ${ans.status}: ${(await ans.text()).slice(0, 160)}`);
      await pc.setRemoteDescription({ type: 'answer', sdp: await ans.text() });
      await opened;
      // push-to-talk: the model only answers when we commit the nurse's audio
      this._send({ type: 'session.update', session: { type: 'realtime', audio: { input: { turn_detection: null } } } });
      this._set('ready');
      this._drain();
    } catch (e) {
      this.close(true);
      this._set('error', e.kind || e.message);
      throw e;
    }
  }

  _remote(stream) {
    // the element plays the voice; Web Audio only listens to it for lip-sync
    if (!this.el) { this.el = new Audio(); this.el.autoplay = true; this.el.setAttribute('playsinline', ''); }
    this.el.srcObject = stream; this.el.play().catch(() => {});
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = this.ctx || new AC();
      const src = this.ctx.createMediaStreamSource(stream), an = this.ctx.createAnalyser(); an.fftSize = 1024;
      src.connect(an); this.analyser = an;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.cb.onAnalyser && this.cb.onAnalyser(an);
    } catch (e) { /* lip-sync is optional */ }
  }

  _event(ev) {
    switch (ev.type) {
      case 'conversation.item.input_audio_transcription.completed':
        if (ev.transcript && ev.transcript.trim()) this.cb.onHeard && this.cb.onHeard(ev.transcript.trim());
        break;
      case 'response.created': this.reply = ''; break;
      case 'response.output_audio_transcript.delta': case 'response.audio_transcript.delta':
        this.reply += ev.delta || ''; this.cb.onReplyDelta && this.cb.onReplyDelta(this.reply, this.replyKind); break;
      case 'response.output_audio_transcript.done': case 'response.audio_transcript.done':
        this.reply = ev.transcript || this.reply; this.cb.onReplyDone && this.cb.onReplyDone(this.reply, this.replyKind); break;
      case 'output_audio_buffer.started': this._set('speaking'); break;
      case 'output_audio_buffer.stopped': case 'output_audio_buffer.cleared':
        if (this.state === 'speaking') this._set('ready'); this.replyKind = null; this._drain(); break;
      case 'response.done':
        if (ev.response && ev.response.status && ev.response.status !== 'completed' && this.state === 'thinking') this._set('ready');
        setTimeout(() => { if (this.state === 'thinking') this._set('ready'); this._drain(); }, 1500);
        break;
      case 'error': {
        const code = ev.error && (ev.error.code || ev.error.type);
        if (/buffer.*(empty|too_small)|commit_empty/i.test(String(code) + (ev.error && ev.error.message))) { if (this.state === 'thinking') this._set('ready'); break; }
        this.cb.onError && this.cb.onError(ev.error && ev.error.message ? ev.error.message : String(code));
        if (this.state === 'thinking') this._set('ready');
        break;
      }
      default: break;
    }
  }

  // ------------------------------------------------------------- push to talk
  pressTalk() {
    if (!this.connected) return false;
    if (this.state === 'speaking' || this.state === 'thinking') { this._send({ type: 'response.cancel' }); this._send({ type: 'output_audio_buffer.clear' }); }
    this._send({ type: 'input_audio_buffer.clear' });
    this.talkT = performance.now(); this._set('listening');
    return true;
  }
  releaseTalk(instructions) {
    if (this.state !== 'listening') return;
    if (performance.now() - this.talkT < 400) { this._send({ type: 'input_audio_buffer.clear' }); this._set('ready'); return; }
    this.replyKind = 'free';
    this._send({ type: 'input_audio_buffer.commit' });
    this._send({ type: 'response.create', response: { instructions } });
    this._set('thinking');
  }

  // A scripted line from the scenario, spoken in the patient's voice.
  sayLine(text, instructions) {
    this.queue.push({ text, instructions }); if (this.queue.length > 2) this.queue.shift();
    this._drain();
  }
  _drain() {
    if (this.state !== 'ready' || !this.queue.length) return;
    const { text, instructions } = this.queue.shift();
    this.replyKind = 'line';
    this._send({ type: 'response.create', response: { instructions: `${instructions}\n\nNow say exactly this line, in character and in the voice your current state calls for, and nothing else: "${text}"` } });
    this._set('thinking');
  }

  // Tell the patient what just happened (no reply), e.g. a cannula going in.
  inform(text) {
    this._send({ type: 'conversation.item.create', item: { type: 'message', role: 'system', content: [{ type: 'input_text', text }] } });
  }

  close(silent) {
    try { this.dc && this.dc.close(); } catch (e) { /* closed */ }
    try { this.pc && this.pc.close(); } catch (e) { /* closed */ }
    if (this.mic) this.mic.getTracks().forEach((t) => t.stop());
    if (this.el) this.el.srcObject = null;
    this.pc = null; this.dc = null; this.mic = null; this.queue = []; this.analyser = null;
    if (!silent) this._set('off');
  }
}
