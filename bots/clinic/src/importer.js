// Turns a customer export (any column order, Hebrew or English headers, one row per
// customer or one row per visit) into clean client records.

import { readSheet } from './sheet.js';
import { normalizePhone, isIsraeliMobile, fmtDay, israelToday } from './time.js';
import { importClients } from './store.js';
import { matchService } from './slots.js';

const has = (h, words) => words.some(w => h.includes(w));

export function classifyHeader(raw) {
  const h = String(raw || '').trim().toLowerCase();
  if (!h) return null;
  if (has(h, ['לידה', 'birth', 'גיל', 'age', 'הצטרפות', 'נוצר', 'created', 'joined'])) return 'ignore';
  if (has(h, ['טלפון', 'נייד', 'סלולר', 'פלאפון', 'phone', 'mobile', 'cell', 'tel'])) return 'phone';
  if (has(h, ['תאריך', 'date', 'ביקור אחרון', 'last visit', 'מועד'])) return 'date';
  if (has(h, ['מאשר', 'אישור דיוור', 'consent', 'opt-in', 'optin', 'מסכים'])) return 'consent';
  if (has(h, ['הסר', 'לא לשלוח', 'opt-out', 'optout', 'unsubscribe', 'חסום'])) return 'optout';
  if (has(h, ['מספר ביקורים', 'ביקורים', 'visits', 'כמות טיפולים', 'מספר טיפולים'])) return 'visits';
  if (has(h, ['שם פרטי', 'first'])) return 'first';
  if (has(h, ['שם משפחה', 'last name', 'surname', 'family'])) return 'last';
  if (has(h, ['טיפול', 'שירות', 'service', 'treatment', 'מוצר'])) return 'service';
  if (has(h, ['שם', 'name', 'לקוח', 'client', 'customer'])) return 'name';
  return null;
}

const YES = /^(כן|yes|y|true|1|v|✓|x)$/i;
const NO = /^(לא|no|n|false|0)$/i;

// "15/3/2025", "15.03.25", "2025-03-15", "15-3-2025", an Excel day number (45731), or a Date.
export function parseAnyDate(v, today) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
    const n = Number(v);
    if (n > 20000 && n < 80000) return fmtDay(Math.round((n - 25569) * 864e5));
    return null;
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  let y, mo, d;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(s))) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += y > 50 ? 1900 : 2000;
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]; // an American date slipped in
  } else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990) return null;
  const day = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return today && day > today ? null : day; // a future "last visit" is a typo, not a visit
}

// Finds the header row (first 10 rows) and maps columns. Without headers, guesses from the data.
export function mapColumns(rows) {
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const map = {};
    rows[r].forEach((h, i) => {
      const k = classifyHeader(h);
      if (!k || k === 'ignore') return;
      // Several date columns: the one about the last visit wins.
      if (k === 'date' && map.date !== undefined && /אחרון|ביקור|last/i.test(String(h)) && !/אחרון|ביקור|last/i.test(String(rows[r][map.date]))) map.date = i;
      if (map[k] === undefined) map[k] = i;
    });
    if (map.phone !== undefined && (map.name !== undefined || map.first !== undefined || map.date !== undefined)) return { map, start: r + 1 };
  }
  // No header: the column that's mostly phones, the one that's mostly dates, the first text one.
  const sample = rows.slice(0, 50);
  const width = Math.max(0, ...sample.map(r => r.length));
  const score = (i, f) => sample.filter(r => f(r[i])).length;
  const map = {};
  let best = 0;
  for (let i = 0; i < width; i++) { const s = score(i, v => isIsraeliMobile(normalizePhone(v))); if (s > best) { best = s; map.phone = i; } }
  best = 0;
  for (let i = 0; i < width; i++) { if (i === map.phone) continue; const s = score(i, v => !!parseAnyDate(v)); if (s > best) { best = s; map.date = i; } }
  for (let i = 0; i < width; i++) { if (i !== map.phone && i !== map.date && score(i, v => /[א-תa-z]/i.test(String(v))) > sample.length / 2) { map.name = i; break; } }
  return { map, start: 0 };
}

// Rows → clients merged by phone, plus counts for the owner's report.
export function rowsToClients(rows, clinic, today) {
  const { map, start } = mapColumns(rows);
  const stats = { rows: 0, ok: 0, badPhone: 0, landline: 0, merged: 0, optedOut: 0, noDate: 0, columns: map };
  if (map.phone === undefined) return { clients: [], stats: { ...stats, error: 'no_phone_column' } };
  const byPhone = new Map();
  for (const r of rows.slice(start)) {
    if (!r.some(c => String(c).trim())) continue;
    stats.rows++;
    const phone = normalizePhone(r[map.phone]);
    if (!phone) { stats.badPhone++; continue; }
    if (!isIsraeliMobile(phone)) { stats.landline++; continue; }
    const name = (map.name !== undefined ? String(r[map.name] || '') : [r[map.first], r[map.last]].filter(Boolean).join(' ')).trim().replace(/\s+/g, ' ');
    const lastVisit = map.date !== undefined ? parseAnyDate(r[map.date], today) : null;
    const serviceRaw = map.service !== undefined ? String(r[map.service] || '').trim() : '';
    const visits = map.visits !== undefined ? Number(r[map.visits]) || 0 : 1;
    let optedOut = false;
    if (map.optout !== undefined) optedOut = YES.test(String(r[map.optout]).trim());
    if (map.consent !== undefined && NO.test(String(r[map.consent]).trim())) optedOut = true;
    const prev = byPhone.get(phone);
    if (prev) {
      stats.merged++;
      prev.visits += visits;
      prev.optedOut = prev.optedOut || optedOut;
      if (!prev.name && name) prev.name = name;
      if (lastVisit && (!prev.lastVisit || lastVisit > prev.lastVisit)) { prev.lastVisit = lastVisit; if (serviceRaw) prev.lastService = serviceRaw; }
      continue;
    }
    byPhone.set(phone, { phone, name, lastVisit, lastService: serviceRaw, visits, optedOut });
  }
  for (const c of byPhone.values()) {
    if (c.optedOut) stats.optedOut++;
    if (!c.lastVisit) stats.noDate++;
    // Use the clinic's own service name when the export's wording matches one.
    const s = c.lastService ? matchService(clinic, c.lastService) : null;
    if (s) c.lastService = s.name;
  }
  stats.ok = byPhone.size;
  const dates = [...byPhone.values()].map(c => c.lastVisit).filter(Boolean).sort();
  stats.oldest = dates[0] || null;
  stats.newest = dates.at(-1) || null;
  return { clients: [...byPhone.values()], stats };
}

export async function importFile(ctx, bytes, filename, mime) {
  const rows = await readSheet(bytes, filename, mime);
  const { clients, stats } = rowsToClients(rows, ctx.clinic, israelToday(ctx.now));
  await importClients(ctx.env, clients, ctx.now);
  return stats;
}
