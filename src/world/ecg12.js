// 12-lead ECG generator (standard 3x4 layout + lead II rhythm strip).
// 25 mm/s, 10 mm/mV, on a pink millimetre grid, drawn to a canvas.

import { t } from '../i18n/i18n.js';

const gauss = (x, c, s) => Math.exp(-((x - c) ** 2) / (2 * s * s));
const ss = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Normal complexes (mV): P, Q, R, S, T
const NORMAL = {
  I: [0.08, -0.04, 0.7, -0.1, 0.25], II: [0.13, -0.05, 1.05, -0.15, 0.32], III: [0.05, -0.03, 0.45, -0.2, 0.1],
  aVR: [-0.1, 0, 0.12, -0.75, -0.25], aVL: [0.03, -0.05, 0.4, -0.2, 0.12], aVF: [0.09, -0.04, 0.72, -0.15, 0.2],
  V1: [0.06, 0, 0.22, -0.95, 0.06], V2: [0.07, 0, 0.38, -1.25, 0.4], V3: [0.07, 0, 0.72, -0.72, 0.45],
  V4: [0.07, -0.03, 1.15, -0.4, 0.42], V5: [0.07, -0.05, 1.2, -0.2, 0.35], V6: [0.07, -0.05, 1.0, -0.1, 0.3],
};
// Anterior STEMI: ST shift (mV) and hyperacute T boost, plus early Q waves in V1-V3
const ANTERIOR = { V1: [0.18, 0.15, -0.15], V2: [0.38, 0.45, -0.25], V3: [0.42, 0.5, -0.2], V4: [0.32, 0.35, 0], V5: [0.12, 0.1, 0], I: [0.1, 0.05, 0], aVL: [0.14, 0.05, 0], II: [-0.1, -0.08, 0], III: [-0.16, -0.12, 0], aVF: [-0.13, -0.1, 0], aVR: [0.02, 0, 0], V6: [0.02, 0, 0] };

function beat(tau, lead, stemi) {
  const [P, Q, R, S, T] = NORMAL[lead];
  const [st, tb, q] = stemi ? (ANTERIOR[lead] || [0, 0, 0]) : [0, 0, 0];
  const stSeg = st * ss(tau, 0.215, 0.235) * (1 - ss(tau, 0.36, 0.46));
  return P * gauss(tau, 0.08, 0.022) + (Q + q) * gauss(tau, 0.17, 0.01) + R * gauss(tau, 0.19, 0.01)
    + S * gauss(tau, 0.21, 0.011) + stSeg + (T + tb) * gauss(tau, 0.36, 0.055);
}

export function drawECG12(canvas, { hr = 80, stemi = false, name = '', dob = '', interp = '', rhythm = '', showInterp = false, ectopy = 0 }) {
  const W = canvas.width = 1500, H = canvas.height = 980;
  const ctx = canvas.getContext('2d');
  const top = 120, mm = 5.6, rowH = 190;
  ctx.fillStyle = '#fff7f7'; ctx.fillRect(0, 0, W, H);
  // grid
  for (let x = 0; x * mm < W; x++) { ctx.strokeStyle = x % 5 ? '#f6c9cf' : '#e88a96'; ctx.lineWidth = x % 5 ? 0.6 : 1.2; ctx.beginPath(); ctx.moveTo(x * mm + 10, top); ctx.lineTo(x * mm + 10, H - 20); ctx.stroke(); }
  for (let y = 0; y * mm < H - top - 20; y++) { ctx.strokeStyle = y % 5 ? '#f6c9cf' : '#e88a96'; ctx.lineWidth = y % 5 ? 0.6 : 1.2; ctx.beginPath(); ctx.moveTo(10, top + y * mm); ctx.lineTo(W - 10, top + y * mm); ctx.stroke(); }
  // header
  ctx.fillStyle = '#222'; ctx.font = 'bold 24px Arial'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const now = new Date();
  ctx.fillText(`${name}    ${dob}    ${t('mon.bed')}    ${now.toLocaleDateString('en-GB')} ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`, 14, 34);
  ctx.font = '20px Arial';
  const rr = 60 / hr;
  ctx.fillText(t('ecg.header', { hr: Math.round(hr), qt: Math.round(340 + rr * 60), qtc: Math.round((340 + rr * 60) / Math.sqrt(rr)) }), 14, 64);
  ctx.font = 'bold 22px Arial'; ctx.fillStyle = showInterp ? '#a0001c' : '#777';
  ctx.fillText(showInterp ? t('ecg.interp', { x: interp || rhythm }) : t('ecg.hidden'), 14, 98);

  const px = (sec) => sec * 25 * mm;   // seconds -> px
  const py = (mv) => -mv * 10 * mm;    // mV -> px
  const layout = [['I', 'aVR', 'V1', 'V4'], ['II', 'aVL', 'V2', 'V5'], ['III', 'aVF', 'V3', 'V6']];
  // pre-compute beat times so all leads share the same rhythm (with occasional ectopics)
  const beats = []; let tb = 0.15; let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  while (tb < 10.2) { const ect = rnd() < ectopy * 0.2; beats.push({ t: tb, ect }); tb += rr * (ect ? 1.6 : 1 + (rnd() - 0.5) * 0.03); }
  const valAt = (lead, sec) => {
    let v = 0;
    for (const b of beats) { const tau = sec - b.t + 0.0; if (tau > -0.1 && tau < 0.7) v += b.ect ? (lead.startsWith('V') && +lead[1] < 4 ? -1 : 1) * (1.0 * gauss(tau, 0.22, 0.05) - 0.4 * gauss(tau, 0.45, 0.08)) : beat(tau, lead, stemi); }
    return v;
  };
  ctx.strokeStyle = '#111'; ctx.lineWidth = 1.8;
  layout.forEach((row, r) => {
    row.forEach((lead, c) => {
      const x0 = 10 + px(c * 2.5), y0 = top + rowH * r + rowH * 0.55;
      ctx.beginPath();
      for (let s = 0; s <= 2.5; s += 0.004) { const x = x0 + px(s), y = y0 + py(valAt(lead, c * 2.5 + s)); s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
      ctx.fillStyle = '#111'; ctx.font = 'bold 22px Arial'; ctx.fillText(lead, x0 + 8, y0 - 70);
      if (c > 0) { ctx.beginPath(); ctx.moveTo(x0, y0 - 20); ctx.lineTo(x0, y0 + 20); ctx.stroke(); }
    });
  });
  // rhythm strip
  const y0 = top + rowH * 3 + rowH * 0.5;
  ctx.beginPath();
  for (let s = 0; s <= 10; s += 0.004) { const x = 10 + px(s), y = y0 + py(valAt('II', s)); s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
  ctx.stroke(); ctx.font = 'bold 22px Arial'; ctx.fillText('II', 18, y0 - 70);
  // calibration pulse
  ctx.beginPath(); ctx.moveTo(W - 60, y0); ctx.lineTo(W - 55, y0); ctx.lineTo(W - 55, y0 + py(1)); ctx.lineTo(W - 27, y0 + py(1)); ctx.lineTo(W - 27, y0); ctx.lineTo(W - 20, y0); ctx.stroke();
  return canvas;
}
