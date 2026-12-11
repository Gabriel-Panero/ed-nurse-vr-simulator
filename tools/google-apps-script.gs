/**
 * ED Nurse VR Simulator: results collector for Google Sheets.
 *
 * Headsets POST one JSON record per completed scenario; the instructor dashboard
 * (dashboard.html) reads them back with GET.
 *
 * Set-up (about 5 minutes):
 *  1. Create a Google Sheet (in a shared drive your training team controls).
 *  2. Extensions > Apps Script, paste this file, set SHARED_KEY below to a long random string.
 *  3. Deploy > New deployment > type "Web app":
 *       Execute as: Me    Who has access: Anyone
 *     Copy the web app URL (ends in /exec).
 *  4. In config.json next to index.html set
 *       "resultsEndpoint": "<web app URL>", "resultsKey": "<SHARED_KEY>"
 *  5. In dashboard.html > Data, paste the same URL and key and press Load.
 *
 * Data protection (UK GDPR / GDPR, Reg. UE 2016/679):
 *  - Learners sign in with a pseudonymous ID (e.g. a staff or student number), never a
 *    name. Keep the lookup from ID to person outside this sheet.
 *  - Records hold performance data only: no patient data (all patients are simulated).
 *  - Share the sheet only with the education team; set a retention period (e.g. delete
 *    rows older than 24 months) and tell learners how their results are used.
 *  - The key stops casual misuse of the URL; it is not strong authentication. Rotate it
 *    (and redeploy) if the URL or key is shared outside the team.
 */
const SHARED_KEY = 'change-me-to-a-long-random-string';
const SHEET_NAME = 'Results';
const COLUMNS = ['receivedAt', 'id', 'startedAt', 'learner', 'cohort', 'institution', 'scenario', 'variant', 'lang',
  'durationSec', 'score', 'outcome', 'endReason', 'newsStart', 'newsEnd', 'coach', 'speed', 'device', 'quality', 'json'];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) { sh = ss.insertSheet(SHEET_NAME); sh.appendRow(COLUMNS); sh.setFrozenRows(1); }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Headset -> sheet. The simulator sends text/plain JSON (no CORS preflight).
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rec = JSON.parse(e.postData.contents);
    if (SHARED_KEY && rec.key !== SHARED_KEY) return json_({ ok: false, error: 'bad key' });
    delete rec.key;
    const sh = sheet_();
    // ignore duplicates (the headset retries records that failed to send)
    const ids = sh.getRange(2, 2, Math.max(sh.getLastRow() - 1, 1), 1).getValues().flat();
    if (ids.indexOf(rec.id) >= 0) return json_({ ok: true, duplicate: true });
    const row = COLUMNS.map((c) => c === 'receivedAt' ? new Date().toISOString() : c === 'json' ? JSON.stringify(rec) : (rec[c] == null ? '' : rec[c]));
    sh.appendRow(row);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Sheet -> dashboard. GET <url>?key=...&cohort=...(optional)&since=YYYY-MM-DD(optional)
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (SHARED_KEY && p.key !== SHARED_KEY) return json_({ ok: false, error: 'bad key' });
  const sh = sheet_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return json_({ ok: true, records: [] });
  const jsonCol = COLUMNS.indexOf('json') + 1;
  const values = sh.getRange(2, jsonCol, n, 1).getValues();
  let records = values.map((r) => { try { return JSON.parse(r[0]); } catch (x) { return null; } }).filter(Boolean);
  if (p.cohort) records = records.filter((r) => r.cohort === p.cohort);
  if (p.since) records = records.filter((r) => String(r.startedAt) >= p.since);
  return json_({ ok: true, records: records });
}
