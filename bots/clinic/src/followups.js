// Engine 3: everything around an appointment, run from the cron.
// - the day before: a reminder with "confirm / change / cancel" buttons
// - the owner: today's list every morning, and who hasn't confirmed the evening before
// - after the visit: aftercare tips, the visit recorded, a Google review request next day

import { q, toAppt, stampAppt, getConv, saveConv, logEvent, claimRun, recordVisit } from './store.js';
import { israelParts, israelToday, addDays, israelToUtc, heWhen, toMinutes, holidayName, canMessageNow, HOUR, MIN, DAY } from './time.js';
import { sendProactive } from './whatsapp.js';
import { tpl } from './templates.js';
import { serviceById } from './slots.js';
import { apptLine } from './booking.js';
import { notifyOwner, reportProblem } from './notify.js';
import { SOURCE_HE } from './gcal.js';

const WINDOW_24H = 24 * HOUR - 10 * MIN;
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const inWindow = (conv, now) => !!conv.lastUserAt && now - conv.lastUserAt < WINDOW_24H;
const live = `status IN ('booked','confirmed')`;

// When the day-before reminder goes out: the day before at `hour`, but never on Shabbat or
// a holiday (then the last allowed day before), and not after 14:00 on a Friday/erev chag.
export function reminderTime(clinic, start) {
  const hour = clinic.reminders?.hour ?? 12;
  let day = addDays(israelParts(start).date, -1);
  for (let i = 0; i < 4; i++) {
    const dow = new Date(Date.parse(day + 'T00:00:00Z')).getUTCDay();
    const closed = dow === 6 || holidayName(day, clinic.closedDates);
    if (!closed) {
      const erev = dow === 5 || holidayName(addDays(day, 1), clinic.closedDates);
      return israelToUtc(day, Math.min(hour, erev ? 12 : hour) * 60);
    }
    day = addDays(day, -1);
  }
  return israelToUtc(day, hour * 60);
}

export async function sendReminders(ctx) {
  const R = ctx.clinic.reminders || {};
  if (R.dayBefore === false) return 0;
  const win = ctx.clinic.messaging?.window || { from: 9, to: 20 };
  if (!canMessageNow(ctx.now, win, ctx.clinic.closedDates)) return 0;
  const rows = (await q.all(ctx.env, `SELECT * FROM appointments WHERE ${live} AND reminded_at IS NULL AND start_ms > ? AND start_ms < ?`,
    ctx.now + 3 * HOUR, ctx.now + 4 * DAY)).map(toAppt);
  let sent = 0;
  for (const a of rows) {
    if (!a.phone || a.phone.startsWith('ig:')) continue;
    if (ctx.now < reminderTime(ctx.clinic, a.start)) continue;
    if (a.start - a.createdAt < 20 * HOUR) { await stampAppt(ctx.env, a.id, 'reminded_at', ctx.now); continue; } // just booked: no need
    if (!(await stampAppt(ctx.env, a.id, 'reminded_at', ctx.now))) continue;
    const when = heWhen(a.start, ctx.now);
    const conv = await getConv(ctx.env, a.phone);
    const name = firstName(a.name || conv.name);
    const text = `היי${name ? ' ' + name : ''}, תזכורת לתור שלך ל${a.serviceName} ${when} 🌸\n📍 ${ctx.clinic.address}\nנשמח לאישור הגעה:`;
    try {
      await sendProactive(ctx.env, a.phone, {
        inWindow: inWindow(conv, ctx.now), text,
        buttons: [{ id: `c:${a.id}`, title: 'אישור הגעה ✅' }, { id: `r:${a.id}`, title: 'שינוי מועד' }, { id: `x:${a.id}`, title: 'ביטול התור' }],
        tpl: tpl(ctx.clinic, 'reminder'), params: [name || 'שלום', ctx.clinic.name, a.serviceName, when],
        payloads: [`c:${a.id}`, `r:${a.id}`, `x:${a.id}`],
      });
      conv.messages.push({ role: 'assistant', text: `[תזכורת:] תזכורת לתור שלך ל${a.serviceName} ${when}. נשמח לאישור הגעה.` });
      if (conv.messages.length === 1) conv.messages.unshift({ role: 'user', text: '[קבעה תור]' });
      await saveConv(ctx.env, conv, ctx.now);
      await logEvent(ctx.env, 'reminder_sent', { phone: a.phone, apptId: a.id }, ctx.now);
      sent++;
    } catch (e) {
      await reportProblem(ctx, 'תזכורת לתור לא נשלחה', `${a.id}: ${e.message}`, { customer: a.phone });
    }
  }
  return sent;
}

// Optional: a short reminder a few hours before (only inside the 24h window: no template).
export async function sendSameDay(ctx) {
  const R = ctx.clinic.reminders || {};
  if (!R.sameDay) return 0;
  const before = (R.sameDayHoursBefore ?? 3) * HOUR;
  const rows = (await q.all(ctx.env, `SELECT * FROM appointments WHERE ${live} AND reminded2_at IS NULL AND start_ms > ? AND start_ms <= ?`, ctx.now + 30 * MIN, ctx.now + before)).map(toAppt);
  let n = 0;
  for (const a of rows) {
    if (!a.phone || a.phone.startsWith('ig:')) continue;
    if (!(await stampAppt(ctx.env, a.id, 'reminded2_at', ctx.now))) continue;
    const conv = await getConv(ctx.env, a.phone);
    if (!inWindow(conv, ctx.now) || israelParts(ctx.now).hour < 7) continue;
    try { await sendProactive(ctx.env, a.phone, { inWindow: true, text: `נתראה היום ב-${israelParts(a.start).time} 🌸 ${ctx.clinic.address}` }); n++; }
    catch { /* nice to have */ }
  }
  return n;
}

// Every morning: today's appointments to the owner.
export async function morningList(ctx) {
  const { hour = 7, minute = 30 } = ctx.clinic.morningList || {};
  const p = israelParts(ctx.now);
  if (p.hour * 60 + p.minute < hour * 60 + minute) return false;
  const today = p.date;
  if (!(await claimRun(ctx.env, `morning:${today}`, ctx.now))) return false;
  const from = israelToUtc(today, 0), to = israelToUtc(addDays(today, 1), 0);
  const rows = (await q.all(ctx.env, `SELECT * FROM appointments WHERE status IN ('pending','booked','confirmed') AND start_ms >= ? AND start_ms < ? AND phone IS NOT NULL ORDER BY start_ms`, from, to)).map(toAppt);
  if (!rows.length) return false;
  const lines = rows.map(a => `${a.status === 'confirmed' ? '✅' : a.status === 'pending' ? '⏳' : '▫️'} ${apptLine(ctx, a)}${a.source && a.source !== 'bot' && a.source !== 'owner' ? ` · ${SOURCE_HE[a.source]}` : ''}`);
  await notifyOwner(ctx, `☀️ *בוקר טוב! התורים להיום (${rows.length})*\n${lines.join('\n')}\n\n✅ אישרה הגעה · ▫️ עוד לא אישרה${rows.some(a => a.status === 'pending') ? ' · ⏳ מחכה לאישור שלך' : ''}\nמי שלא הגיעה: *לא הגיעה <קוד>*`);
  return true;
}

// The evening before: who hasn't confirmed tomorrow.
export async function unconfirmedList(ctx) {
  const hour = ctx.clinic.reminders?.ownerUnconfirmedHour ?? 19;
  if (hour === false || israelParts(ctx.now).hour < hour) return false;
  const tomorrow = addDays(israelToday(ctx.now), 1);
  if (!(await claimRun(ctx.env, `unconfirmed:${tomorrow}`, ctx.now))) return false;
  const rows = (await q.all(ctx.env, `SELECT * FROM appointments WHERE status = 'booked' AND reminded_at IS NOT NULL AND start_ms >= ? AND start_ms < ? ORDER BY start_ms`,
    israelToUtc(tomorrow, 0), israelToUtc(addDays(tomorrow, 1), 0))).map(toAppt);
  if (!rows.length) return false;
  await notifyOwner(ctx, `🔔 *עוד לא אישרו הגעה למחר (${rows.length})*\n${rows.map(a => `▫️ ${apptLine(ctx, a, { withPhone: true })}`).join('\n')}\nאולי כדאי להתקשר אליהן.`);
  return true;
}

// After the appointment: the visit counts (client record, guarantee), and aftercare tips.
export async function afterVisits(ctx) {
  const rows = (await q.all(ctx.env, `SELECT * FROM appointments WHERE ${live} AND end_ms <= ? AND end_ms > ?`, ctx.now, ctx.now - 3 * DAY)).map(toAppt);
  const A = ctx.clinic.aftercare || {};
  const win = ctx.clinic.messaging?.window || { from: 9, to: 20 };
  let tips = 0;
  for (const a of rows) {
    if (a.phone && !a.phone.startsWith('ig:') && (await claimRun(ctx.env, `visit:${a.id}`, ctx.now))) {
      await recordVisit(ctx.env, { phone: a.phone, name: a.name, day: israelParts(a.start).date, serviceName: a.serviceName, serviceId: a.serviceId });
      await logEvent(ctx.env, 'attended', { phone: a.phone, apptId: a.id, value: a.value, meta: { source: a.source } }, ctx.now);
    }
    const s = serviceById(ctx.clinic, a.serviceId);
    if (A.enabled === false || !s?.aftercare || a.aftercareAt || !a.phone || a.phone.startsWith('ig:')) continue;
    if (ctx.now < a.end + (A.hoursAfter ?? 2) * HOUR) continue;
    if (israelParts(ctx.now).date !== israelParts(a.end).date) { await stampAppt(ctx.env, a.id, 'aftercare_at', ctx.now); continue; } // too late: skip
    if (!canMessageNow(ctx.now, { from: win.from, to: Math.max(win.to, 21) }, ctx.clinic.closedDates)) continue;
    if (!(await stampAppt(ctx.env, a.id, 'aftercare_at', ctx.now))) continue;
    const conv = await getConv(ctx.env, a.phone);
    const name = firstName(a.name || conv.name);
    // A course of sessions: invite her to book the next one now (the biggest no-effort win).
    const next = s.series?.everyDays && !(await hasLaterBooking(ctx, a))
      ? `הטיפול הבא בסדרה מומלץ בעוד כ-${Math.round(s.series.everyDays / 7)} שבועות. רוצה שנשמור לך כבר מועד? פשוט כתבי כאן.` : '';
    try {
      await sendProactive(ctx.env, a.phone, {
        inWindow: inWindow(conv, ctx.now),
        text: `היי${name ? ' ' + name : ''}, תודה שהגעת היום 🌿\nכמה דגשים לימים הקרובים: ${s.aftercare}${next ? `\n${next}` : ''}\nמשהו לא מרגיש תקין? אפשר לכתוב כאן.`,
        tpl: tpl(ctx.clinic, 'aftercare'), params: [name || 'שלום', ctx.clinic.name, next ? `${s.aftercare} ${next}` : s.aftercare],
      });
      if (next) conv.context = `[אחרי הטיפול הצעת לה לקבוע את הטיפול הבא בסדרה (${s.name}) בעוד כ-${s.series.everyDays} יום. אם היא רוצה: find_slots מתאריך ${addDays(israelParts(a.start).date, s.series.everyDays - 5)}.]`;
      conv.messages.push({ role: 'assistant', text: `[אחרי הטיפול:] דגשים: ${s.aftercare}` });
      if (conv.messages.length === 1) conv.messages.unshift({ role: 'user', text: '[הגיעה לטיפול]' });
      await saveConv(ctx.env, conv, ctx.now);
      tips++;
    } catch (e) { await reportProblem(ctx, 'הודעת אחרי טיפול לא נשלחה', e.message); }
  }
  return tips;
}

async function hasLaterBooking(ctx, a) {
  return !!(await q.first(ctx.env, `SELECT 1 AS x FROM appointments WHERE phone = ? AND status IN ('pending','booked','confirmed') AND start_ms > ? LIMIT 1`, a.phone, a.end));
}

// The day after a visit, at reviews.hour: one Google review request per customer per period.
export async function askReviews(ctx) {
  const R = ctx.clinic.reviews || {};
  if (R.enabled === false || !ctx.clinic.reviewLink) return 0;
  if (israelParts(ctx.now).hour < (R.hour ?? 11)) return 0;
  if (!canMessageNow(ctx.now, ctx.clinic.messaging?.window, ctx.clinic.closedDates)) return 0;
  const yesterday = addDays(israelToday(ctx.now), -1);
  const rows = (await q.all(ctx.env, `SELECT * FROM appointments WHERE ${live} AND review_at IS NULL AND start_ms >= ? AND start_ms < ?`,
    israelToUtc(addDays(yesterday, -2), 0), israelToUtc(israelToday(ctx.now), 0))).map(toAppt);
  let n = 0;
  for (const a of rows) {
    if (!(await stampAppt(ctx.env, a.id, 'review_at', ctx.now))) continue;
    if (!a.phone || a.phone.startsWith('ig:')) continue;
    const c = await q.first(ctx.env, 'SELECT review_asked_at, opted_out FROM clients WHERE phone = ?', a.phone);
    if (c?.opted_out) continue;
    if (c?.review_asked_at && c.review_asked_at > ctx.now - (R.everyDays ?? 180) * DAY) continue;
    const unhappy = await q.first(ctx.env, `SELECT 1 AS x FROM events WHERE phone = ? AND kind = 'handoff' AND ts > ? AND (meta LIKE '%complaint%' OR meta LIKE '%medical%')`, a.phone, ctx.now - 7 * DAY);
    if (unhappy) continue; // never ask someone who complained or had a reaction
    const conv = await getConv(ctx.env, a.phone);
    const name = firstName(a.name || conv.name);
    try {
      await sendProactive(ctx.env, a.phone, {
        inWindow: inWindow(conv, ctx.now),
        text: `היי${name ? ' ' + name : ''}, תודה שבחרת ב${ctx.clinic.name} 💛\nאם נהנית מהטיפול, ביקורת קצרה בגוגל מאוד עוזרת לנו:\n${ctx.clinic.reviewLink}`,
        tpl: tpl(ctx.clinic, 'review'), params: [name || 'שלום', ctx.clinic.name, ctx.clinic.reviewLink],
      });
      await q.run(ctx.env, 'UPDATE clients SET review_asked_at = ? WHERE phone = ?', ctx.now, a.phone);
      conv.messages.push({ role: 'assistant', text: `[בקשת ביקורת:] אם נהנית מהטיפול, ביקורת קצרה בגוגל מאוד עוזרת לנו: ${ctx.clinic.reviewLink}` });
      if (conv.messages.length === 1) conv.messages.unshift({ role: 'user', text: '[הגיעה לטיפול]' });
      await saveConv(ctx.env, conv, ctx.now);
      await logEvent(ctx.env, 'review_asked', { phone: a.phone, apptId: a.id }, ctx.now);
      n++;
    } catch (e) { await reportProblem(ctx, 'בקשת ביקורת לא נשלחה', e.message); }
  }
  return n;
}

export { toMinutes };
