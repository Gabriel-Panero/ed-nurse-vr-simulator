// National Early Warning Score 2 (Royal College of Physicians, 2017).
// SpO2 Scale 1 is used (no target range of 88-92% has been set for these patients).

export function news2(v) {
  const parts = {};
  const rr = Math.round(v.rr);
  parts.rr = rr <= 8 ? 3 : rr <= 11 ? 1 : rr <= 20 ? 0 : rr <= 24 ? 2 : 3;
  const s = Math.round(v.spo2);
  parts.spo2 = s <= 91 ? 3 : s <= 93 ? 2 : s <= 95 ? 1 : 0;
  parts.o2 = v.onO2 ? 2 : 0;
  const sbp = Math.round(v.sbp);
  parts.sbp = sbp <= 90 ? 3 : sbp <= 100 ? 2 : sbp <= 110 ? 1 : sbp <= 219 ? 0 : 3;
  const hr = Math.round(v.hr);
  parts.hr = hr <= 40 ? 3 : hr <= 50 ? 1 : hr <= 90 ? 0 : hr <= 110 ? 1 : hr <= 130 ? 2 : 3;
  parts.acvpu = v.acvpu && v.acvpu !== 'A' ? 3 : 0;
  const t = Math.round(v.temp * 10) / 10;
  parts.temp = t <= 35.0 ? 3 : t <= 36.0 ? 1 : t <= 38.0 ? 0 : t <= 39.0 ? 1 : 2;
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  const red = Object.values(parts).some((p) => p === 3);
  return { total, parts, band: band(total, red) };
}

export function band(total, red) {
  // label/response are i18n keys (band.* / band.*R)
  if (total >= 7) return { level: 'high', label: 'band.high', response: 'band.highR', colour: '#d7263d' };
  if (total >= 5) return { level: 'medium', label: 'band.medium', response: 'band.mediumR', colour: '#f28c28' };
  if (red) return { level: 'lowmed', label: 'band.lowmed', response: 'band.lowmedR', colour: '#f2c12e' };
  return { level: 'low', label: 'band.low', response: 'band.lowR', colour: '#3fa34d' };
}

export const NEWS2_KEYS = ['rr', 'spo2', 'o2', 'sbp', 'hr', 'acvpu', 'temp'];
