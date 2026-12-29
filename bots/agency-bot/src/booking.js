// קביעת ביקור על ידי הבוט (FEATURES.booking): אחרי שנאספו הפרטים, הבוט מציע ללקוח שעות פנויות מהיומן של בעל העסק,
// והלקוח בוחר. הביקור נכנס כמו "תור" שבעל העסק קובע: תזכורות ללקוח ולבעל העסק, ויומן גוגל אם מחובר.
// השעות שמותר להציע: business.booking בקובץ של הלקוח. "סגור מחר" / "פתח 30/12" מבעל העסק סוגרים ופותחים ימים.
import { BUSINESS, FEATURES } from './config.js';
import { ilParts, isHoliday, nowIso, parseIlDateTime, whenLabel } from './util.js';
import { addAppointment, calendarConfigured } from './gcal.js';
import { getAccessToken } from './sheets.js';
import { upsertLead } from './sheets.js';

const DEFAULTS = {
  days: [0, 1, 2, 3, 4],                       // באילו ימים מציעים ביקורים (0 = ראשון)
  starts: ['08:00', '10:00', '12:00', '14:00', '16:00'], // שעות ההתחלה שמציעים
  friday: [],                                  // שעות בשישי (ריק = לא מציעים בשישי)
  slotMinutes: 90,                             // כמה זמן תופס ביקור (גם לבדיקת חפיפה)
  minLeadHours: 3,                             // לא מציעים שעה שמתחילה בפחות מזה
  horizonDays: 7,                              // כמה ימים קדימה
  maxPerDay: 5,                                // כמה ביקורים לכל היותר ביום
  list: 8,                                     // כמה שעות פנויות ה-AI רואה (הוא מציע שתיים בכל פעם)
};

export const bookingOn = () => !!FEATURES.booking;
export const bookingConfig = () => ({ ...DEFAULTS, ...(BUSINESS.booking || {}) });

const ymd = (p) => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
export const dayKey = (date) => ymd(ilParts(date));

// ימים שבעל העסק סגר ("סגור מחר")
export async function blockedDays(env) {
  const v = (await env.DB.prepare("SELECT value FROM settings WHERE key = 'blocked_days'").first())?.value;
  try { return JSON.parse(v || '[]'); } catch { return []; }
}
async function saveBlocked(env, list) {
  const v = JSON.stringify([...new Set(list)].sort());
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('blocked_days', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(v).run();
}
export async function setDayBlocked(env, key, blocked, now = new Date()) {
  const today = dayKey(now);
  const list = (await blockedDays(env)).filter((d) => d >= today && d !== key);
  if (blocked) list.push(key);
  await saveBlocked(env, list);
}

// אירועים ביומן גוגל של בעל העסק (גם אישיים): לא מציעים שעה שחופפת להם. תקלה ביומן = מתעלמים ממנו
async function calendarBusy(env, from, to) {
  if (!calendarConfigured(env)) return [];
  try {
    const token = await getAccessToken(env, 'https://www.googleapis.com/auth/calendar.events');
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(env.CALENDAR_ID)}/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return [];
    return ((await res.json()).items || [])
      .filter((e) => e.status !== 'cancelled' && e.transparency !== 'transparent')
      .map((e) => e.start?.dateTime
        ? [new Date(e.start.dateTime).getTime(), new Date(e.end?.dateTime || e.start.dateTime).getTime()]
        // אירוע של יום שלם (חופש, מילואים): כל היום תפוס
        : [parseIlDateTime(e.start.date.split('-').reverse().join('/'), '00:00').getTime(), parseIlDateTime(e.end.date.split('-').reverse().join('/'), '00:00').getTime()]);
  } catch (e) { console.error('calendar busy', e); return []; }
}

const DAY_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export function slotLabel(at, now = new Date()) {
  const w = whenLabel(at, now);
  const p = ilParts(at);
  // "מחר ב-13:30 (יום ד׳)": הלקוח לא צריך לחשב איזה יום זה
  return /^(היום|מחר)/.test(w) ? `${w} (יום ${DAY_SHORT[p.dow]})` : w;
}

// השעות הפנויות הקרובות: [{ id: 'S1', at: Date, label }]
export async function freeSlots(env, now = new Date(), { limit } = {}) {
  const cfg = bookingConfig();
  const max = limit ?? cfg.list;
  const blocked = new Set(await blockedDays(env));
  const horizonEnd = new Date(now.getTime() + (cfg.horizonDays + 1) * 86400000);
  const jobs = (await env.DB.prepare("SELECT scheduled_at FROM jobs WHERE status = 'open' AND scheduled_at IS NOT NULL AND scheduled_at >= ? AND scheduled_at <= ?")
    .bind(new Date(now.getTime() - 86400000).toISOString(), horizonEnd.toISOString()).all()).results.map((j) => new Date(j.scheduled_at).getTime());
  const busy = await calendarBusy(env, now, horizonEnd);
  const slotMs = cfg.slotMinutes * 60000;
  const out = [];
  for (let i = 0; i <= cfg.horizonDays && out.length < max; i++) {
    const day = new Date(now.getTime() + i * 86400000);
    const p = ilParts(day);
    const key = ymd(p);
    if (blocked.has(key) || isHoliday(BUSINESS.holidays, day) || p.dow === 6) continue;
    const starts = p.dow === 5 ? cfg.friday : (cfg.days.includes(p.dow) ? cfg.starts : []);
    const sameDay = jobs.filter((t) => dayKey(new Date(t)) === key).length;
    if (sameDay >= cfg.maxPerDay) continue;
    for (const s of starts) {
      const at = parseIlDateTime(`${p.d}/${p.m}/${p.y}`, s, now);
      if (!at) continue;
      const t = at.getTime();
      if (t < now.getTime() + cfg.minLeadHours * 3600000) continue;
      // לא חופף לביקור אחר (כל ביקור תופס slotMinutes) או לאירוע ביומן
      if (jobs.some((j) => Math.abs(j - t) < slotMs)) continue;
      if (busy.some(([a, b]) => t < b && t + slotMs > a)) continue;
      out.push({ id: `S${out.length + 1}`, at, label: slotLabel(at, now) });
      if (out.length >= max) break;
    }
  }
  return out;
}

// מה ה-AI רואה: רשימת השעות עם מזהים
export function slotsForPrompt(slots) {
  return slots.map((s) => `${s.id}: ${s.label}`).join('\n');
}

// הלקוח בחר שעה: נכנס כביקור (אותו דבר כמו "תור" של בעל העסק). מחזיר { ok, at, calNote } או { ok:false }
export async function bookSlot(env, { phone, conv, slotAt, now = new Date() }) {
  const t = new Date(slotAt).getTime();
  // השעה עוד פנויה? (אולי לקוח אחר תפס אותה בינתיים)
  const still = (await freeSlots(env, now, { limit: 200 })).some((s) => s.at.getTime() === t);
  if (!still) return { ok: false };
  const at = new Date(t);
  const job = await env.DB.prepare('INSERT INTO jobs (phone, conv_id, issue, address, scheduled_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(phone, conv?.id || null, conv?.issue || null, conv?.address || null, at.toISOString(), nowIso(now)).run();
  if (conv) await env.DB.prepare('UPDATE conversations SET followup_sent = 1 WHERE id = ?').bind(conv.id).run();
  await upsertLead(env, phone, { status: `ביקור נקבע דרך הבוט: ${whenLabel(at, now)}`, address: conv?.address || '' }, now);
  let calNote = '';
  if (calendarConfigured(env)) {
    try {
      const cust = await env.DB.prepare('SELECT name FROM customers WHERE phone = ?').bind(phone).first();
      const eventId = await addAppointment(env, { phone, name: cust?.name, issue: conv?.issue, address: conv?.address, at });
      await env.DB.prepare('UPDATE jobs SET gcal_event_id = ? WHERE id = ?').bind(eventId, job.meta?.last_row_id).run();
      calNote = ' כבר ביומן.';
    } catch (e) {
      console.error('calendar add', e);
      calNote = ' (לא נכנס ליומן הגוגל, צריך להוסיף ביד.)';
    }
  }
  return { ok: true, at, calNote, jobId: job.meta?.last_row_id };
}

// "סגור מחר" / "סגור 30/12" / "פתח 30/12": מחזיר מפתח יום (YYYY-MM-DD) או null
export function parseDayWord(word, now = new Date()) {
  if (word === 'היום') return dayKey(now);
  if (word === 'מחר') return dayKey(new Date(now.getTime() + 86400000));
  const at = parseIlDateTime(word, '12:00', now);
  return at ? dayKey(at) : null;
}
