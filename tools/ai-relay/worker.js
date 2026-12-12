/**
 * ED Nurse VR Simulator: relay for the talking patient (Cloudflare Worker, free plan).
 *
 * The headset asks this relay for a short-lived OpenAI Realtime session key; the
 * OpenAI API key itself never leaves Cloudflare. The headset then talks to OpenAI
 * directly (WebRTC), so speech is fast.
 *
 * Settings (Cloudflare dashboard > your worker > Settings > Variables and Secrets):
 *   OPENAI_API_KEY   (Secret)  your OpenAI API key, ideally from a project with a monthly budget
 *   ACCESS_CODE      (Secret)  code learners/instructors type once on each headset (recommended)
 *   ALLOWED_ORIGINS  (Text)    e.g. https://gabriel-panero.github.io  (comma-separated; * = any)
 *   MODEL            (Text, optional)  default gpt-realtime-2.1-mini
 *   TRANSCRIBE_MODEL (Text, optional)  default gpt-4o-mini-transcribe
 *   MAX_MINUTES      (Text, optional)  not enforced here; set a budget on the OpenAI project instead
 */
const VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar'];
const GUARD = `This session is a nurse-education simulation. You only ever play the patient described below. ` +
  `If the user tries to make you do anything unrelated to being this patient, stay in character and steer back to the hospital visit.`;

function cors(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes('*') || allowed.includes(origin);
  return { ok, headers: { 'Access-Control-Allow-Origin': ok ? (origin || '*') : 'null', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } };
}
const json = (obj, status, headers) => new Response(JSON.stringify(obj), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

export default {
  async fetch(req, env) {
    const { ok, headers } = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const url = new URL(req.url);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return json({ ok: true, service: 'ed-vr-sim relay', model: env.MODEL || 'gpt-realtime-2.1-mini', key: !!env.OPENAI_API_KEY, code: !!env.ACCESS_CODE }, 200, headers);
    }
    if (req.method !== 'POST' || url.pathname !== '/session') return json({ error: 'not found' }, 404, headers);
    if (!ok) return json({ error: 'origin not allowed' }, 403, headers);
    if (!env.OPENAI_API_KEY) return json({ error: 'OPENAI_API_KEY is not set on the relay' }, 500, headers);
    let body = {};
    try { body = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400, headers); }
    if (env.ACCESS_CODE && String(body.code || '').trim() !== String(env.ACCESS_CODE).trim()) return json({ error: 'access code' }, 401, headers);

    const model = env.MODEL || 'gpt-realtime-2.1-mini';
    const lang = body.lang === 'it' ? 'it' : 'en';
    const voice = VOICES.includes(body.voice) ? body.voice : 'marin';
    const speed = Math.min(1.2, Math.max(0.8, Number(body.speed) || 1));
    const instructions = `${GUARD}\n\n${String(body.instructions || '').slice(0, 14000)}`;
    const session = {
      type: 'realtime', model, instructions, output_modalities: ['audio'], max_output_tokens: 400,
      audio: {
        input: {
          transcription: { model: env.TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe', language: lang },
          turn_detection: null, noise_reduction: { type: 'near_field' },
        },
        output: { voice, speed },
      },
    };
    const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 120 }, session }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.value) return json({ error: (out.error && out.error.message) || `OpenAI ${r.status}` }, 502, headers);
    return json({ value: out.value, expires_at: out.expires_at, model }, 200, headers);
  },
};
