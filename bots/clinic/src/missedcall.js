// A call nobody answered becomes a WhatsApp message within a minute.
// The phone provider reports it: POST /missed-call?token=MISSED_CALL_TOKEN with the
// caller's number (JSON, form or query; field from / From / caller / phone / number).
//
// Never spam: mobile numbers only, not hidden numbers, not staff, not someone who opted
// out or is already chatting, at most once per cooldownHours, and only inside the
// messaging window (otherwise it waits for the morning).

import { normalizePhone, isIsraeliMobile, canMessageNow, localPhone, HOUR } from './time.js';
import { getConv, q, logEvent } from './store.js';
import { sendTemplate } from './whatsapp.js';
import { tpl } from './templates.js';
import { notifyOwner, reportProblem } from './notify.js';

const NOTE_WINDOW = 48 * HOUR;
const cfgOf = (clinic) => ({ enabled: false, cooldownHours: 24, notifyOwner: true, ...(clinic.missedCall || {}) });

export function callerFrom(params) {
  for (const k of ['from', 'From', 'caller', 'Caller', 'callerId', 'CallerID', 'caller_id', 'phone', 'number', 'ani', 'ANI']) {
    if (params?.[k]) return String(params[k]);
  }
  return '';
}

const log = async (env, row) => {
  await q.run(env, 'INSERT INTO missed_calls (phone, ts, status, reason, source) VALUES (?, ?, ?, ?, ?)', row.phone, row.ts, row.status, row.reason || null, row.source || '');
  return (await q.first(env, 'SELECT last_insert_rowid() AS id')).id;
};

export async function handleMissedCall(ctx, { from, source = '' }) {
  const env = ctx.env;
  const cfg = cfgOf(ctx.clinic);
  const phone = normalizePhone(from);
  const skip = async (reason) => { if (phone) await log(env, { phone, ts: ctx.now, status: 'skipped', reason, source }); return { status: 'skipped', reason, phone }; };
  if (!cfg.enabled) return skip('disabled');
  if (!phone) return { status: 'skipped', reason: 'hidden_number', phone: '' };
  if (!isIsraeliMobile(phone)) return skip('not_mobile');
  const staff = [...(ctx.clinic.ownerPhones || []), ctx.agency?.techPhone].map(p => normalizePhone(p)).filter(Boolean);
  if (staff.includes(phone)) return skip('staff');
  const conv = await getConv(env, phone);
  if (conv.lastUserAt && ctx.now - conv.lastUserAt < HOUR) return skip('active_chat');
  const recent = await q.first(env, `SELECT 1 AS x FROM missed_calls WHERE phone = ? AND status = 'sent' AND ts > ?`, phone, ctx.now - cfg.cooldownHours * HOUR);
  if (recent) return skip('cooldown');
  const id = await log(env, { phone, ts: ctx.now, status: 'queued', source });
  if (!canMessageNow(ctx.now, { from: 8, to: 21 }, ctx.clinic.closedDates)) return { status: 'queued', phone };
  return send(ctx, { id, phone, ts: ctx.now });
}

async function send(ctx, row) {
  try { await sendTemplate(ctx.env, row.phone, tpl(ctx.clinic, 'missed_call'), [ctx.clinic.name]); }
  catch (e) {
    await q.run(ctx.env, `UPDATE missed_calls SET status = 'failed', reason = ? WHERE id = ?`, e.message, row.id);
    await reportProblem(ctx, 'הודעה על שיחה שלא נענתה לא נשלחה', e.message, { customer: row.phone });
    return { status: 'failed', phone: row.phone };
  }
  await q.run(ctx.env, `UPDATE missed_calls SET status = 'sent', ts = ? WHERE id = ?`, ctx.now, row.id);
  await logEvent(ctx.env, 'missed_call_msg', { phone: row.phone }, ctx.now);
  if (cfgOf(ctx.clinic).notifyOwner) await notifyOwner(ctx, `📞 שיחה שלא נענתה מ-${localPhone(row.phone)}. שלחתי לה וואטסאפ, ואני ממשיכה איתה משם.`);
  return { status: 'sent', phone: row.phone };
}

export async function flushQueuedMissedCalls(ctx) {
  if (!cfgOf(ctx.clinic).enabled || !canMessageNow(ctx.now, { from: 8, to: 21 }, ctx.clinic.closedDates)) return 0;
  let n = 0;
  for (const row of await q.all(ctx.env, `SELECT * FROM missed_calls WHERE status = 'queued' ORDER BY ts LIMIT 50`)) {
    if (ctx.now - row.ts > 18 * HOUR) { await q.run(ctx.env, `UPDATE missed_calls SET status = 'skipped', reason = 'expired' WHERE id = ?`, row.id); continue; }
    const conv = await getConv(ctx.env, row.phone);
    if (conv.lastUserAt > row.ts) { await q.run(ctx.env, `UPDATE missed_calls SET status = 'skipped', reason = 'wrote_us' WHERE id = ?`, row.id); continue; }
    if ((await send(ctx, row)).status === 'sent') n++;
  }
  return n;
}

export async function missedCallNote(ctx, phone, prevUserAt) {
  if (String(phone).startsWith('ig:')) return '';
  const row = await q.first(ctx.env, `SELECT ts FROM missed_calls WHERE phone = ? AND status = 'sent' AND ts > ? ORDER BY ts DESC LIMIT 1`, phone, ctx.now - NOTE_WINDOW);
  if (!row || (prevUserAt && prevUserAt > row.ts)) return '';
  return '[היא התקשרה לקליניקה ולא נענתה, וקיבלה מאיתנו הודעה בוואטסאפ. אל תתנצלי שוב, פשוט עזרי לה.]';
}
