// Creates the clinic's WhatsApp message templates at Meta (through Dualhook or directly),
// and prints the status of each. Safe to run again: existing templates are left alone.
//
//   WA_PROVIDER=dualhook DUALHOOK_API_KEY=... WABA_ID=... node scripts/setup-templates.js
//   WA_TOKEN=... WABA_ID=... node scripts/setup-templates.js          (Meta directly)
//   add CHECK_ONLY=1 to only print the status.

import { TEMPLATE_DEFS, metaTemplate } from '../src/templates.js';

const env = process.env;
const dual = env.WA_PROVIDER === 'dualhook';
const base = dual ? 'https://api.dualhook.com/v25.0' : (env.WA_GRAPH_URL || 'https://graph.facebook.com/v21.0');
const key = dual ? env.DUALHOOK_API_KEY : env.WA_TOKEN;
const waba = env.WABA_ID || env.WA_WABA_ID;
if (!key || !waba) {
  console.error(`חסר ${!key ? (dual ? 'DUALHOOK_API_KEY' : 'WA_TOKEN') : ''} ${!waba ? 'WABA_ID' : ''} (ב-GitHub Secrets)`);
  process.exit(1);
}
const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
const STATUS_HE = { APPROVED: '✅ מאושרת', PENDING: '⏳ ממתינה לאישור של Meta', REJECTED: '❌ נדחתה', PAUSED: '⏸️ מושהית', DISABLED: '⛔ כבויה' };

async function existing() {
  const all = new Map();
  let url = `${base}/${waba}/message_templates?fields=name,status,language,category,rejected_reason&limit=200`;
  while (url) {
    const res = await fetch(url, { headers });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`רשימת התבניות: ${res.status} ${j?.error?.message || ''}`);
    for (const t of j.data || []) all.set(`${t.name}|${t.language}`, t);
    url = j.paging?.next || null;
  }
  return all;
}

const have = await existing();
let created = 0, failed = 0;
for (const def of TEMPLATE_DEFS) {
  const t = have.get(`${def.name}|he`);
  if (t) { console.log(`${STATUS_HE[t.status] || t.status}  ${def.name}${t.rejected_reason && t.rejected_reason !== 'NONE' ? ` (${t.rejected_reason})` : ''}`); continue; }
  if (env.CHECK_ONLY === '1') { console.log(`▫️ חסרה  ${def.name}`); continue; }
  const res = await fetch(`${base}/${waba}/message_templates`, { method: 'POST', headers, body: JSON.stringify(metaTemplate(def)) });
  const j = await res.json().catch(() => ({}));
  if (res.ok) { created++; console.log(`🆕 נשלחה לאישור  ${def.name} (${j.status || 'PENDING'})`); }
  else { failed++; console.log(`❌ ${def.name}: ${j?.error?.error_user_msg || j?.error?.message || res.status}`); }
}
console.log(`\nסה"כ ${TEMPLATE_DEFS.length} תבניות. נשלחו עכשיו לאישור: ${created}. נכשלו: ${failed}.`);
console.log('תבנית מאושרת בדרך כלל תוך דקות עד יום. בלי תבנית מאושרת, הודעה יזומה (תזכורת, החזרת לקוחות) לא יוצאת, והבוט מדווח על כך.');
if (failed) process.exit(1);
