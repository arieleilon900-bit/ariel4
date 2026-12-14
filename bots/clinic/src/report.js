// The weekly ₪ report (Sunday morning) and the guarantee counter. Both are built from the
// appointments table, so a booking that was later cancelled doesn't count.

import { q, claimRun } from './store.js';
import { israelParts, israelToday, addDays, israelToUtc, parseDay, DAY } from './time.js';
import { notifyOwner } from './notify.js';
import { sendNotify } from './whatsapp.js';
import { tpl } from './templates.js';

const nis = (n) => `${Math.round(n || 0).toLocaleString('en-US')} ₪`;
const BOT_SOURCES = `('bot','winback','recall','waitlist','missed_call')`;

export async function weekNumbers(ctx, from, to) {
  const env = ctx.env;
  const one = (sql, ...a) => q.first(env, sql, ...a);
  // New appointments the system booked this week (not moves, not by hand), still standing.
  const booked = await q.all(env, `SELECT source, COUNT(*) AS n, COALESCE(SUM(value),0) AS v FROM appointments
      WHERE created_at >= ? AND created_at < ? AND rescheduled_from IS NULL AND source IN ${BOT_SOURCES}
        AND status IN ('pending','booked','confirmed') GROUP BY source`, from, to);
  const by = Object.fromEntries(booked.map(r => [r.source, r]));
  const total = booked.reduce((s, r) => ({ n: s.n + r.n, v: s.v + r.v }), { n: 0, v: 0 });
  const afterHours = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(value),0) AS v FROM appointments
      WHERE created_at >= ? AND created_at < ? AND after_hours = 1 AND rescheduled_from IS NULL AND status IN ('pending','booked','confirmed')`, from, to);
  const afterHoursLeads = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'after_hours_lead' AND ts >= ? AND ts < ?`, from, to);
  const leads = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'lead' AND ts >= ? AND ts < ?`, from, to);
  const reminders = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'reminder_sent' AND ts >= ? AND ts < ?`, from, to);
  const confirmed = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'confirmed' AND ts >= ? AND ts < ?`, from, to);
  const cancels = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'cancelled' AND ts >= ? AND ts < ? AND meta NOT LIKE '%"by":"system"%'`, from, to);
  const noShows = await one(`SELECT COUNT(*) AS n FROM appointments WHERE status = 'no_show' AND start_ms >= ? AND start_ms < ?`, from, to);
  const reviews = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'review_asked' AND ts >= ? AND ts < ?`, from, to);
  const winbackSent = await one(`SELECT COUNT(*) AS n FROM events WHERE kind IN ('winback_sent','recall_sent') AND ts >= ? AND ts < ?`, from, to);
  const optouts = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'optout' AND ts >= ? AND ts < ?`, from, to);
  const handoffs = await one(`SELECT COUNT(*) AS n FROM events WHERE kind = 'handoff' AND ts >= ? AND ts < ?`, from, to);
  const cost = await one(`SELECT COALESCE(SUM(cost_micros),0) AS m FROM usage WHERE ts >= ? AND ts < ?`, from, to);
  const z = (r) => r || { n: 0, v: 0 };
  return {
    total, newLeads: z(by.bot), winback: z(by.winback), recall: z(by.recall), waitlist: z(by.waitlist), missedCall: z(by.missed_call),
    afterHours: z(afterHours), afterHoursLeads: afterHoursLeads.n, leads: leads.n, reminders: reminders.n, confirmed: confirmed.n,
    cancels: cancels.n, noShows: noShows.n, reviews: reviews.n, winbackSent: winbackSent.n, optouts: optouts.n, handoffs: handoffs.n,
    costUsd: cost.m / 1e6,
  };
}

// The guarantee: "15 new treatments in 30 days". A new treatment = booked through the system
// (not by hand, not a move) and attended (the time passed and nobody marked "לא הגיעה").
export async function guarantee(ctx) {
  const G = ctx.clinic.guarantee || {};
  if (!G.enabled || !G.startDate) return null;
  const from = israelToUtc(G.startDate, 0);
  const to = israelToUtc(addDays(G.startDate, G.days ?? 30), 0);
  const rows = await q.all(ctx.env, `SELECT status, end_ms, value FROM appointments WHERE created_at >= ? AND created_at < ?
      AND rescheduled_from IS NULL AND source IN ${BOT_SOURCES} AND status IN ('booked','confirmed','pending')`, from, to);
  const attended = rows.filter(r => r.end_ms <= ctx.now && r.status !== 'pending');
  const upcoming = rows.filter(r => r.end_ms > ctx.now);
  const daysLeft = Math.max(0, Math.ceil((to - ctx.now) / DAY));
  return {
    target: G.target ?? 15, attended: attended.length, upcoming: upcoming.length, value: attended.reduce((s, r) => s + r.value, 0),
    daysLeft, ended: ctx.now >= to, met: attended.length >= (G.target ?? 15), endDay: addDays(G.startDate, G.days ?? 30),
  };
}

export function guaranteeText(g) {
  if (!g) return '';
  const bar = '🟩'.repeat(Math.min(g.target, g.attended)) + '⬜'.repeat(Math.max(0, g.target - g.attended));
  return `🎯 *ערבות 30 יום:* ${g.attended}/${g.target} טיפולים חדשים שהתקיימו${g.upcoming ? ` (+${g.upcoming} שכבר ביומן)` : ''}\n${bar}\n${g.met ? 'עמדנו ביעד ✅' : g.ended ? 'תקופת הערבות הסתיימה' : `נשארו ${g.daysLeft} ימים`}`;
}

export function reportText(ctx, w, g, label) {
  const lines = [`📊 *השבוע ב${ctx.clinic.name}* (${label})`, ''];
  lines.push(`💰 *בערך ${nis(w.total.v)} ביומן* מ-${w.total.n} תורים שהמערכת קבעה`);
  const parts = [
    w.newLeads.n && `• ${w.newLeads.n} מפניות חדשות (${nis(w.newLeads.v)})`,
    w.winback.n && `• ${w.winback.n} מלקוחות ישנות שחזרו (${nis(w.winback.v)})`,
    w.recall.n && `• ${w.recall.n} מתזכורות לטיפול הבא (${nis(w.recall.v)})`,
    w.waitlist.n && `• ${w.waitlist.n} ביטולים שמולאו מרשימת המתנה (${nis(w.waitlist.v)})`,
    w.missedCall.n && `• ${w.missedCall.n} משיחות שלא נענו (${nis(w.missedCall.v)})`,
  ].filter(Boolean);
  lines.push(...parts);
  if (w.afterHoursLeads || w.afterHours.n) lines.push(`🌙 ${w.afterHoursLeads} פניות נענו מחוץ לשעות הפעילות${w.afterHours.n ? `, ${w.afterHours.n} מהן קבעו תור` : ''}`);
  if (w.reminders) lines.push(`🔔 ${w.reminders} תזכורות נשלחו, ${w.confirmed} אישרו הגעה${w.noShows ? ` · ${w.noShows} לא הגיעו` : ''}`);
  if (w.cancels) lines.push(`❌ ${w.cancels} ביטולים${w.waitlist.n ? ` (${w.waitlist.n} מולאו מחדש)` : ''}`);
  if (w.winbackSent) lines.push(`💌 ${w.winbackSent} הודעות ללקוחות ותיקות${w.optouts ? ` · ${w.optouts} ביקשו הסרה` : ''}`);
  if (w.reviews) lines.push(`⭐ ${w.reviews} בקשות ביקורת בגוגל`);
  if (w.handoffs) lines.push(`🙋 ${w.handoffs} שאלות הועברו אלייך`);
  if (g) lines.push('', guaranteeText(g));
  lines.push('', '_הסכומים לפי המחירון, בערך. תורים שבוטלו לא נספרים._');
  return lines.join('\n');
}

// Sunday at report.hour: last week (Sunday to Saturday).
export async function weeklyReport(ctx, { force = false } = {}) {
  const R = ctx.clinic.report || {};
  const p = israelParts(ctx.now);
  if (!force && (p.dow !== (R.weekday ?? 0) || p.hour < (R.hour ?? 9))) return null;
  const thisSunday = addDays(p.date, -p.dow);
  const from = israelToUtc(addDays(thisSunday, -7), 0);
  const to = force ? ctx.now : israelToUtc(thisSunday, 0);
  if (!force && !(await claimRun(ctx.env, `weekly:${thisSunday}`, ctx.now))) return null;
  const w = await weekNumbers(ctx, force ? ctx.now - 7 * DAY : from, to);
  const g = await guarantee(ctx);
  const label = force ? '7 הימים האחרונים' : `${fmt(addDays(thisSunday, -7))}-${fmt(addDays(thisSunday, -1))}`;
  const text = reportText(ctx, w, g, label);
  await notifyOwner(ctx, text);
  if (ctx.agency?.copyWeeklyReport && ctx.agency.techPhone) {
    const internal = `${text}\n\n— פנימי —\nעלות AI: $${w.costUsd.toFixed(2)} · פניות חדשות: ${w.leads}`;
    try { await sendNotify(ctx.env, ctx.agency.techPhone, internal, tpl(ctx.clinic, 'owner_alert')); } catch { /* internal copy only */ }
  }
  return { text, w, g };
}

const fmt = (day) => { const [, m, d] = day.split('-'); return `${Number(d)}/${Number(m)}`; };
export { israelToday, parseDay };
