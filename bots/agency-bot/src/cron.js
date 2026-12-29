// משימות מתוזמנות: כל 15 דקות (תזכורות, מעקבים, ביקורות, קבלות), וכל יום ראשון (דוח שבועי).
import { BUSINESS, CAMPAIGNS, FEATURES, MESSAGES, SALES, TEMPLATES, TIMING, msg as tmsg } from './config.js';
import { salesFollowups } from './sales.js';
import { ilParts, ilTime, nowIso, whenLabel, displayPhone, wazeLink } from './util.js';
import { aiRespond, customerLang, flushDueSummaries, logEvent, sendToCustomer, sendToOwner } from './handler.js';
import { fetchNewDocuments } from './yesh.js';
import { deliverReceipt } from './receipts.js';
import { customerHours, restNow, silentRest } from './hours.js';
import { runNudges } from './nudges.js';
import { upsertLead } from './sheets.js';
import { tableLink } from './table.js';
import { setWindowAlwaysOpen } from './util.js';
import { isUltra } from './whatsapp.js';
import { ownerByEmail, retryOwnerEmails } from './email.js';

// לקוח שכתב "הסר" לא מקבל הודעות יזומות
async function optedOut(env, phone) {
  return !!(await env.DB.prepare('SELECT opted_out FROM customers WHERE phone = ?').bind(phone).first())?.opted_out;
}

// הודעות מתוזמנות ללקוחות רק בין 08:00 ל-21:00, ולא בשבת
const canMessageNow = customerHours;
import { flushMissedCalls } from './missedcall.js';

export async function runEvery15(env, now = new Date()) {
  setWindowAlwaysOpen(isUltra(env));
  // כל שלב בנפרד: תקלה באחד (למשל רשת) לא עוצרת את השאר
  const step = async (name, fn) => { try { await fn(env, now); } catch (err) { console.error(`cron ${name} failed`, err); } };
  // בוט המכירות: רק המעקבים שלו והמיילים שלא יצאו (בלי תזכורות תור, ביקורות ומעקבים של בעל מקצוע)
  if (SALES.prompt) {
    await step('sales followups', salesFollowups);
    await step('owner retry', retryOwnerOutbox);
    await step('cleanup', cleanup);
    return;
  }
  // שבת שקטה: בשבת ובחג לא רץ כלום (לא סיכומים, לא תזכורות, לא הודעות). הכל ממשיך במוצאי שבת
  if (silentRest(now)) return;
  await step('summaries', flushDueSummaries);
  await step('appointments', appointmentReminders);
  await step('agenda', ownerAgenda);
  await step('owner job reminders', ownerJobReminders);
  await step('nudges', runNudges);
  await step('invoices', invoices);
  await step('missed calls', flushMissedCalls);
  await step('owner retry', retryOwnerOutbox);
  await step('cleanup', cleanup);
  if (!canMessageNow(now)) return;
  await step('followups', followups);
  await step('reviews', reviews);
  await step('referrals', referrals);
  await step('yearly', yearly);
  await step('campaigns', campaigns);
  await step('after shabbat', resumeAfterRest);
}

// הודעה לחנן שלא נשלחה (UltraMsg לא מחובר, תקלה ברשת): מנסים שוב כל 15 דקות, עד 12 שעות
async function retryOwnerOutbox(env, now) {
  if (ownerByEmail(env)) return retryOwnerEmails(env, now);
  if (!isUltra(env)) return; // ב-Meta ההודעות מחכות לחנן עד שהוא כותב לבוט
  const pending = (await env.DB.prepare("SELECT * FROM owner_outbox WHERE sent = 0 AND failed = 1 AND created_at >= ? ORDER BY id LIMIT 5").bind(new Date(now.getTime() - 12 * 3600000).toISOString()).all()).results;
  for (const it of pending) {
    const r = await sendToOwner(env, it.text, now, it.about, env.OWNER_PHONE, { retry: true });
    if (r.ok) await env.DB.prepare('UPDATE owner_outbox SET sent = 1 WHERE id = ?').bind(it.id).run();
    else break;
  }
}

// ניקיון: רישומי שליחה ישנים של UltraMsg
async function cleanup(env, now) {
  await env.DB.prepare('DELETE FROM ultra_sent WHERE created_at < ?').bind(new Date(now.getTime() - 3 * 86400000).toISOString()).run();
}

async function appointmentReminders(env, now) {
  const jobs = (await env.DB.prepare("SELECT * FROM jobs WHERE status = 'open' AND scheduled_at IS NOT NULL AND reminders_sent < 2").all()).results;
  for (const j of jobs) {
    if (await optedOut(env, j.phone)) continue;
    const at = new Date(j.scheduled_at);
    const hoursLeft = (at.getTime() - now.getTime()) / 3600000;
    if (hoursLeft <= 0) continue;
    // עבודה שנקבעה לאותו יום (פחות מ-12 שעות מראש): אין צורך בתזכורת "יום לפני"
    if (j.reminders_sent === 0 && (new Date(j.scheduled_at).getTime() - new Date(j.created_at).getTime()) < 12 * 3600000) {
      await env.DB.prepare('UPDATE jobs SET reminders_sent = 1 WHERE id = ?').bind(j.id).run();
      j.reminders_sent = 1;
    }
    // "יום לפני" שנופל בשבת או בלילה (למשל עבודה ביום ראשון בבוקר): נשלח מוקדם יותר, בשעה האחרונה שמותר
    const dayBeforeWindow = canMessageNow(new Date(at.getTime() - TIMING.reminderDayBeforeHours * 3600000)) ? TIMING.reminderDayBeforeHours : 40;
    if (j.reminders_sent === 0 && hoursLeft <= dayBeforeWindow && hoursLeft > 3 && canMessageNow(now)) {
      const when = whenLabel(at, now);
      const lang = await customerLang(env, j.phone);
      const p = ilParts(at);
      const r = await sendToCustomer(env, j.phone, tmsg(lang, 'reminderDayBefore', lang === 'he' ? when : `${p.d}/${p.m} ${p.hh}:${p.mm}`, j.address), { name: TEMPLATES.reminderDayBefore, params: [when, j.address || '-'] }, now);
      if (r.ok) { await env.DB.prepare('UPDATE jobs SET reminders_sent = 1 WHERE id = ?').bind(j.id).run(); await logEvent(env, 'reminder', j.phone, now); }
    } else if (hoursLeft <= TIMING.reminderTwoHoursBefore + 0.25) {
      // לא בלילה ולא בשבת. תזכורת לעבודה של הבוקר מותרת כבר מ-07:00, אחרת היא לא הייתה יוצאת אף פעם
      const hh = +ilParts(now).hh;
      if (restNow(now) || hh < 7 || hh >= 21) continue;
      const time = ilTime(at);
      const r = await sendToCustomer(env, j.phone, tmsg(await customerLang(env, j.phone), 'reminderTwoHours', time), { name: TEMPLATES.reminderTwoHours, params: [time] }, now);
      if (r.ok) { await env.DB.prepare('UPDATE jobs SET reminders_sent = 2 WHERE id = ?').bind(j.id).run(); await logEvent(env, 'reminder', j.phone, now); }
    }
  }
}

// שורה על עבודה, בשביל ההודעות לחנן
async function jobLine(env, j, now) {
  const c = await env.DB.prepare('SELECT name FROM customers WHERE phone = ?').bind(j.phone).first();
  const at = new Date(j.scheduled_at);
  return [
    `${whenLabel(at, now)}: ${c?.name || 'לקוח'} ${displayPhone(j.phone)}`,
    j.issue ? `תקלה: ${j.issue}` : '',
    j.address ? `כתובת: ${j.address}` : '',
    j.address ? `ניווט: ${wazeLink({ address: j.address })}` : '',
  ].filter(Boolean).join('\n');
}

// כל בוקר: העבודות של היום (חוץ משבת, ורק אם יש עבודות)
async function ownerAgenda(env, now) {
  const p = ilParts(now);
  if (!TIMING.ownerAgendaHour || restNow(now) || +p.hh !== TIMING.ownerAgendaHour) return;
  const sent = await env.DB.prepare("SELECT 1 FROM events WHERE type = 'agenda' AND created_at >= ?").bind(new Date(now.getTime() - 20 * 3600000).toISOString()).first();
  if (sent) return;
  const end = new Date(now.getTime() + 18 * 3600000).toISOString();
  const jobs = (await env.DB.prepare("SELECT * FROM jobs WHERE status = 'open' AND scheduled_at IS NOT NULL AND scheduled_at >= ? AND scheduled_at <= ? ORDER BY scheduled_at").bind(nowIso(now), end).all()).results
    .filter((j) => ilParts(new Date(j.scheduled_at)).d === p.d);
  await logEvent(env, 'agenda', null, now);
  if (!jobs.length) return;
  const lines = [];
  for (const j of jobs) lines.push(await jobLine(env, j, now));
  await sendToOwner(env, `בוקר טוב! העבודות שלך היום (${jobs.length}):\n\n${lines.join('\n\n')}`, now);
}

// תזכורת לחנן לפני כל עבודה מתואמת
async function ownerJobReminders(env, now) {
  if (!TIMING.ownerReminderMinutes || (BUSINESS.shabbat?.enabled && restNow(now))) return;
  const until = new Date(now.getTime() + (TIMING.ownerReminderMinutes + 15) * 60000).toISOString();
  const jobs = (await env.DB.prepare("SELECT * FROM jobs WHERE status = 'open' AND owner_reminded = 0 AND scheduled_at IS NOT NULL AND scheduled_at > ? AND scheduled_at <= ?").bind(nowIso(now), until).all()).results;
  for (const j of jobs) {
    await env.DB.prepare('UPDATE jobs SET owner_reminded = 1 WHERE id = ?').bind(j.id).run();
    await sendToOwner(env, `תזכורת: עבודה ${await jobLine(env, j, now)}`, now, j.phone);
  }
}

async function followups(env, now) {
  const convs = (await env.DB.prepare(
    "SELECT * FROM conversations WHERE state = 'handoff' AND followup_sent = 0 AND followup_at IS NOT NULL AND followup_at <= ?",
  ).bind(nowIso(now)).all()).results;
  for (const c of convs) {
    const job = await env.DB.prepare('SELECT 1 FROM jobs WHERE phone = ? AND created_at >= ?').bind(c.phone, c.started_at).first();
    await env.DB.prepare('UPDATE conversations SET followup_sent = 1 WHERE id = ?').bind(c.id).run();
    // חנן כבר דיבר איתו (ענה מהאפליקציה, כתב "טופל" או פקודה אחרת): לא שולחים "עדיין צריך עזרה?"
    if (c.owner_replied_at) continue;
    const known = await env.DB.prepare('SELECT known FROM customers WHERE phone = ?').bind(c.phone).first();
    if (known?.known) continue;
    if (job || await optedOut(env, c.phone)) continue; // כבר נפתחה עבודה, אין צורך במעקב
    const r = await sendToCustomer(env, c.phone, tmsg(await customerLang(env, c.phone), 'followup'), { name: TEMPLATES.followup }, now);
    if (r.ok) { await logEvent(env, 'followup', c.phone, now); await upsertLead(env, c.phone, { status: 'נשלחה הודעת מעקב' }, now); }
  }
}

async function reviews(env, now) {
  const cutoff = new Date(now.getTime() - TIMING.reviewAfterHours * 3600000).toISOString();
  const jobs = (await env.DB.prepare("SELECT * FROM jobs WHERE status = 'done' AND review_sent_at IS NULL AND done_at <= ?").bind(cutoff).all()).results;
  for (const j of jobs) {
    // לא מבקשים ביקורת פעמיים מאותו לקוח בחצי שנה
    const asked = await env.DB.prepare('SELECT 1 FROM jobs WHERE phone = ? AND id != ? AND review_sent_at >= ?').bind(j.phone, j.id, new Date(now.getTime() - 180 * 86400000).toISOString()).first();
    if (asked || await optedOut(env, j.phone)) {
      await env.DB.prepare('UPDATE jobs SET review_sent_at = ?, referral_sent_at = ? WHERE id = ?').bind(nowIso(now), nowIso(now), j.id).run();
      continue;
    }
    // אין עדיין קישור לביקורות, או שהעבודה נגמרה מזמן (הקישור נוסף מאוחר): מדלגים על הביקורת, וההמלצה ממשיכה כרגיל
    if (!env.REVIEW_LINK || j.done_at < new Date(now.getTime() - 3 * 86400000).toISOString()) {
      await env.DB.prepare('UPDATE jobs SET review_sent_at = ? WHERE id = ?').bind(nowIso(now), j.id).run();
      await logEvent(env, 'review_skipped', j.phone, now);
      continue;
    }
    const r = await sendToCustomer(env, j.phone, tmsg(await customerLang(env, j.phone), 'review', env.REVIEW_LINK), { name: TEMPLATES.review, params: [env.REVIEW_LINK] }, now);
    await env.DB.prepare('UPDATE jobs SET review_sent_at = ? WHERE id = ?').bind(nowIso(now), j.id).run();
    if (r.ok) { await logEvent(env, 'review', j.phone, now); await upsertLead(env, j.phone, { status: 'עבודה הסתיימה, נשלחה בקשת ביקורת' }, now); }
  }
}

async function referrals(env, now) {
  const cutoff = new Date(now.getTime() - TIMING.referralAfterDays * 86400000).toISOString();
  const jobs = (await env.DB.prepare("SELECT * FROM jobs WHERE status = 'done' AND review_sent_at IS NOT NULL AND referral_sent_at IS NULL AND review_sent_at <= ?").bind(cutoff).all()).results;
  for (const j of jobs) {
    if (await optedOut(env, j.phone)) { await env.DB.prepare('UPDATE jobs SET referral_sent_at = ? WHERE id = ?').bind(nowIso(now), j.id).run(); continue; }
    const r = await sendToCustomer(env, j.phone, tmsg(await customerLang(env, j.phone), 'referral'), { name: TEMPLATES.referral }, now);
    await env.DB.prepare('UPDATE jobs SET referral_sent_at = ? WHERE id = ?').bind(nowIso(now), j.id).run();
    if (r.ok) await logEvent(env, 'referral', j.phone, now);
  }
}

async function yearly(env, now) {
  const cutoff = new Date(now.getTime() - TIMING.yearlyAfterDays * 86400000).toISOString();
  const jobs = (await env.DB.prepare("SELECT * FROM jobs WHERE status = 'done' AND yearly_sent_at IS NULL AND done_at <= ?").bind(cutoff).all()).results;
  for (const j of jobs) {
    // היה אצלו שוב בשנה האחרונה, או ביקש הסרה: לא שולחים
    const newer = await env.DB.prepare("SELECT 1 FROM jobs WHERE phone = ? AND id > ? AND status = 'done'").bind(j.phone, j.id).first();
    if (newer || await optedOut(env, j.phone)) { await env.DB.prepare('UPDATE jobs SET yearly_sent_at = ? WHERE id = ?').bind(nowIso(now), j.id).run(); continue; }
    const r = await sendToCustomer(env, j.phone, tmsg(await customerLang(env, j.phone), 'yearly'), { name: TEMPLATES.yearly }, now);
    await env.DB.prepare('UPDATE jobs SET yearly_sent_at = ? WHERE id = ?').bind(nowIso(now), j.id).run();
    if (r.ok) await logEvent(env, 'yearly', j.phone, now);
  }
}

// קבלות מיש חשבונית: כל מסמך חדש נשלח ללקוח, והעבודה מסומנת כגמורה (מה שמפעיל בקשת ביקורת)
async function invoices(env, now) {
  if (!FEATURES.receipts) return;
  let docs = [];
  try {
    docs = await fetchNewDocuments(env, now);
  } catch (err) {
    console.error('yesh poll failed', err);
    await logEvent(env, 'yesh_error', null, now);
    return;
  }
  for (const d of docs) {
    const seen = await env.DB.prepare('SELECT 1 FROM jobs WHERE invoice_doc_id = ?').bind(d.id).first();
    if (seen) continue;
    if (!d.phone || !d.pdfUrl) {
      // אין טלפון נייד במסמך: חנן שולח בעצמו
      if (d.customerName) await sendToOwner(env, `הקבלה ל-${d.customerName} לא נשלחה בוואטסאפ, כי אין בה טלפון. ${ownerByEmail(env) ? 'בפעם הבאה כדאי לרשום בחשבונית את הטלפון של הלקוח, ואז היא תישלח לו לבד.' : 'אפשר להעביר לי את ה-PDF עם הטלפון שלו.'}`, now);
      continue;
    }
    // חנן כבר שלח את הקבלה הזו ידנית (העביר PDF לבוט) בשעות האחרונות: רק מסמנים, לא שולחים שוב
    const manual = await env.DB.prepare('SELECT id FROM jobs WHERE phone = ? AND invoice_doc_id IS NULL AND invoice_sent_at >= ? ORDER BY id DESC LIMIT 1')
      .bind(d.phone, new Date(now.getTime() - 12 * 3600000).toISOString()).first();
    if (manual) { await env.DB.prepare('UPDATE jobs SET invoice_doc_id = ? WHERE id = ?').bind(d.id, manual.id).run(); continue; }
    await deliverReceipt(env, d.phone, d.pdfUrl, { docId: d.id, now });
  }
}

// קמפיין עונתי (למשל ניקוי מזגן באביב): מהיום שנקבע ולמשך days ימים, כל לקוח שעבד איתנו בתקופה האחרונה
// מקבל הודעה אחת (תבנית מאושרת, עם כפתור הסרה). לא מי שביקש הסרה, לא אנשי קשר, ולא מי שיש לו עבודה פתוחה.
// עד 25 הודעות בכל רבע שעה, כדי לא להציף את בעל העסק בתשובות בבת אחת
export function campaignActive(c, now = new Date()) {
  const p = ilParts(now);
  const start = Date.UTC(p.y, c.month - 1, c.day);
  const today = Date.UTC(p.y, p.m - 1, p.d);
  return today >= start && today < start + (c.days || 14) * 86400000;
}
async function campaigns(env, now) {
  for (const c of CAMPAIGNS) {
    if (!c.key || !c.template || !campaignActive(c, now)) continue;
    const type = `campaign:${c.key}:${ilParts(now).y}`;
    const since = new Date(now.getTime() - (c.lookbackDays || 730) * 86400000).toISOString();
    // מי מקבל: לקוחות שהבוט סגר איתם עבודה בתקופה, ולקוחות עבר שבעל העסק הכניס (past_customer: ייבוא או כרטיסי איש קשר).
    // לקוח עבר מקבל גם אם הוא איש קשר שמור: כשהוא עונה, הבוט שותק ובעל העסק עונה לו בעצמו
    const rows = (await env.DB.prepare(`SELECT cu.phone FROM customers cu
      WHERE COALESCE(cu.opted_out, 0) = 0 AND COALESCE(cu.blocked, 0) = 0
      AND (EXISTS (SELECT 1 FROM events p WHERE p.phone = cu.phone AND p.type = 'past_customer')
        OR (COALESCE(cu.known, 0) = 0 AND EXISTS (SELECT 1 FROM jobs j WHERE j.phone = cu.phone AND j.status = 'done' AND j.done_at >= ?)))
      AND NOT EXISTS (SELECT 1 FROM jobs o WHERE o.phone = cu.phone AND o.status = 'open')
      AND NOT EXISTS (SELECT 1 FROM events e WHERE e.phone = cu.phone AND e.type = ?)
      ORDER BY cu.phone LIMIT 25`).bind(since, type).all()).results;
    for (const r of rows) {
      const res = await sendToCustomer(env, r.phone, c.text, { name: c.template }, now);
      // נרשם גם כשנכשל: לא מנסים שוב ושוב את אותו מספר
      await logEvent(env, type, r.phone, now);
      if (res.ok) await logEvent(env, 'campaign', r.phone, now);
    }
  }
}

export async function weeklyReport(env, now = new Date()) {
  setWindowAlwaysOpen(isUltra(env));
  const since = new Date(now.getTime() - 7 * 86400000).toISOString();
  const rows = (await env.DB.prepare('SELECT type, COUNT(*) AS n FROM events WHERE created_at >= ? GROUP BY type').bind(since).all()).results;
  const n = Object.fromEntries(rows.map((r) => [r.type, r.n]));
  const c = (k) => n[k] || 0;
  const done = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs WHERE status = 'done' AND done_at >= ?").bind(since).first();
  const text = [
    '📊 הסיכום השבועי',
    '',
    `פניות חדשות: ${c('lead')}`,
    `הועברו אליך: ${c('handoff') + c('urgent')} (מתוכן דחופות: ${c('urgent')})`,
    FEATURES.booking ? `ביקורים שהבוט קבע לבד: ${c('booked')}` : null,
    `עבודות שהסתיימו: ${done?.n || 0}`,
    FEATURES.receipts ? `קבלות שנשלחו: ${c('invoice')}` : null,
    '',
    'מה הבוט עשה בשבילך:',
    `הודעות "בדרך": ${c('eta')}`,
    `תזכורות לעבודות מתואמות: ${c('reminder')}`,
    `מעקבים ללקוחות שלא סגרו: ${c('followup')}`,
    `בקשות ביקורת: ${c('review')}`,
    `בקשות המלצה: ${c('referral')}`,
    `תזכורות שנתיות: ${c('yearly')}`,
    c('campaign') ? `הודעות עונתיות ללקוחות קודמים: ${c('campaign')}` : null,
    `הודעות קוליות שתומללו: ${c('voice')}`,
    `תזכורות ללקוחות שהפסיקו לענות: ${c('customer_nudge')}`,
    `פניות חלקיות שהועברו אליך: ${c('partial')}`,
    `ספאם שסונן: ${c('spam')}`,
    c('opt_out') ? `ביקשו הסרה: ${c('opt_out')}` : null,
    c('ai_error') ? `\nתקלות בבוט (הלקוחות הועברו אליך): ${c('ai_error')}` : null,
    env.SHEET_ID ? `\nכל הלקוחות בטבלה: https://docs.google.com/spreadsheets/d/${env.SHEET_ID}` : (await tableLink(env)) ? `\nכל הלקוחות בטבלה: ${await tableLink(env)}` : null,
  ].filter((l) => l !== null).join('\n');
  return sendToOwner(env, text, now);
}

export { displayPhone };

// שבת שקטה: במוצאי שבת (ובשעות שמותר לכתוב ללקוחות) הבוט עונה לכל מי שכתב בשבת או בחג ועוד לא קיבל תשובה
export async function resumeAfterRest(env, now) {
  if (!(BUSINESS.shabbat?.enabled && BUSINESS.shabbat?.silent) || restNow(now)) return;
  const since = new Date(now.getTime() - 60 * 3600000).toISOString();
  const convs = (await env.DB.prepare(
    `SELECT c.* FROM conversations c WHERE c.state IN ('bot','handoff') AND c.updated_at >= ?
       AND NOT (c.state = 'handoff' AND c.owner_replied_at IS NOT NULL)
       AND (SELECT MAX(id) FROM messages WHERE conv_id = c.id AND role = 'user')
         > COALESCE((SELECT MAX(id) FROM messages WHERE conv_id = c.id AND role = 'assistant'), 0)
     ORDER BY c.updated_at LIMIT 20`,
  ).bind(since).all()).results;
  for (const conv of convs) {
    const last = await env.DB.prepare("SELECT id, text, created_at FROM messages WHERE conv_id = ? AND role = 'user' ORDER BY id DESC LIMIT 1").bind(conv.id).first();
    // רק הודעות שנכתבו בזמן המנוחה (תשובה שנכשלה באמצע השבוע לא נשלחת פתאום מכאן)
    if (!last || !restNow(new Date(last.created_at))) continue;
    const customer = await env.DB.prepare('SELECT * FROM customers WHERE phone = ?').bind(conv.phone).first();
    if (customer?.blocked || customer?.known) continue;
    await aiRespond(env, { conv, phone: conv.phone, customer, contactName: customer?.name || '', myId: last.id, content: { text: last.text }, now });
  }
}
