// Engine 1: bring old customers back (win-back), and invite each customer back when her
// next treatment is due (recall). Both are marketing messages, so both are fenced in:
//
// - only real past customers of this clinic (imported list or our own bookings)
// - a lawyer approved the wording (CLINIC.winback.legalApproved) and the owner approved
//   the list ("התחל קמפיין") before the first send
// - every message says how to stop; "הסר" is honoured instantly and forever
// - small waves (ramp-up, per-hour and per-day caps), only in the messaging window, never
//   on Shabbat or holidays; never twice to the same person within cooldownDays
// - auto-pause on too many opt-outs or on Meta quality/limit errors, with an alert

import { q, newId, logEvent, getConv, saveConv, getSetting, putSetting } from './store.js';
import { canMessageNow, israelToday, addDays, monthsBetween, heMonths, parseDay, isIsraeliMobile, israelParts, DAY, HOUR } from './time.js';
import { sendTemplate } from './whatsapp.js';
import { tpl } from './templates.js';
import { serviceById, matchService } from './slots.js';
import { notifyOwner, reportProblem } from './notify.js';

const STOP_CODES = new Set([131048, 131056, 368, 130497, 132001, 132000, 132015, 132016, 131031, 190, 10, 200]);
// 131049: Meta held back a marketing message to this person (per-user limit). Not our fault:
// skip the person, keep going. 131026: not on WhatsApp.

const cfgOf = (clinic) => ({
  minMonths: 3, maxMonths: 36, dailyCap: 120, rampUp: [30, 60], perHour: 25, cooldownDays: 90,
  attributionDays: 21, maxOptOutRate: 0.08, ...(clinic.winback || {}),
});

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

// Who may get a win-back message today. Returns rows from `clients`.
export async function winbackAudience(ctx) {
  const c = cfgOf(ctx.clinic);
  const today = israelToday(ctx.now);
  const newest = addDays(today, -Math.round(c.minMonths * 30.44));
  const oldest = addDays(today, -Math.round(c.maxMonths * 30.44));
  const rows = await q.all(ctx.env, `SELECT * FROM clients c
      WHERE c.opted_out = 0 AND c.invalid = 0
        AND (c.last_visit IS NULL OR (c.last_visit <= ? AND c.last_visit >= ?))
        AND (c.marketing_at IS NULL OR c.marketing_at < ?)
        AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.phone = c.phone AND a.status IN ('pending','booked','confirmed') AND a.end_ms > ?)
        AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.phone = c.phone AND a.status IN ('booked','confirmed') AND a.start_ms >= ?)
        AND NOT EXISTS (SELECT 1 FROM campaign_sends s JOIN campaigns k ON k.id = s.campaign_id WHERE s.phone = c.phone AND k.status IN ('draft','running','paused') AND s.status = 'queued')
      ORDER BY (c.last_visit IS NULL), c.last_visit DESC`,
  newest, oldest, ctx.now - c.cooldownDays * DAY, ctx.now, ctx.now - c.minMonths * 30.44 * DAY);
  const staff = new Set([...(ctx.clinic.ownerPhones || []), ctx.agency?.techPhone].filter(Boolean));
  return rows.filter(r => isIsraeliMobile(r.phone) && !staff.has(r.phone));
}

function winbackParams(ctx, client) {
  const name = firstName(client.name) || 'שלום';
  const months = client.last_visit ? monthsBetween(parseDay(client.last_visit), ctx.now) : null;
  const service = (client.last_service || '').trim();
  if (months && service) return { kind: 'winback', key: 'winback', params: [name, ctx.clinic.name, heMonths(months), service], service, months };
  return { kind: 'winback', key: 'winback_generic', params: [name, ctx.clinic.name], service: service || null, months };
}

export function previewText(ctx, p) {
  const [name, clinic, a, b] = p.params;
  if (p.key === 'winback') return `היי ${name} 💛\nכאן ${clinic}. עברו ${a} מאז הטיפול האחרון שלך אצלנו (${b}).\nפתחנו כמה תורים פנויים לשבועיים הקרובים, לשמור לך אחד?\n\nכדי להפסיק לקבל מאיתנו הודעות כאלה אפשר לענות "הסר".`;
  if (p.key === 'winback_generic') return `היי ${name} 💛\nכאן ${clinic}, מזמן לא התראינו!\nפתחנו כמה תורים פנויים לשבועיים הקרובים, לשמור לך אחד?\n\nכדי להפסיק לקבל מאיתנו הודעות כאלה אפשר לענות "הסר".`;
  return `היי ${name}, כאן ${clinic} 🌸\nהגיע הזמן לטיפול הבא שלך (${a}), עברו ${b} מהקודם.\nלקבוע לך תור?\n\nכדי להפסיק לקבל מאיתנו הודעות כאלה אפשר לענות "הסר".`;
}

export const openCampaign = (ctx, kind = 'winback') => q.first(ctx.env, `SELECT * FROM campaigns WHERE kind = ? AND status IN ('draft','running','paused') ORDER BY created_at DESC LIMIT 1`, kind);

// "קמפיין": builds (or rebuilds) a draft and shows the owner what will go out.
export async function buildWinbackDraft(ctx) {
  const running = await q.first(ctx.env, `SELECT * FROM campaigns WHERE kind = 'winback' AND status IN ('running','paused')`);
  if (running) return { error: 'running', campaign: running };
  await q.run(ctx.env, `DELETE FROM campaign_sends WHERE campaign_id IN (SELECT id FROM campaigns WHERE kind = 'winback' AND status = 'draft')`);
  await q.run(ctx.env, `DELETE FROM campaigns WHERE kind = 'winback' AND status = 'draft'`);
  const audience = await winbackAudience(ctx);
  if (!audience.length) return { error: 'empty' };
  const id = newId('W');
  await q.run(ctx.env, `INSERT INTO campaigns (id, kind, status, created_at, total) VALUES (?, 'winback', 'draft', ?, ?)`, id, ctx.now, audience.length);
  for (let i = 0; i < audience.length; i += 50) {
    await ctx.env.DB.batch(audience.slice(i, i + 50).map((c, j) => ctx.env.DB.prepare(
      `INSERT OR IGNORE INTO campaign_sends (campaign_id, phone, status, params, queued_at) VALUES (?, ?, 'queued', ?, ?)`,
    ).bind(id, c.phone, JSON.stringify(winbackParams(ctx, c)), ctx.now + i + j)));
  }
  const withService = audience.filter(c => c.last_service && c.last_visit).length;
  const c = cfgOf(ctx.clinic);
  const days = estimateDays(audience.length, c);
  return { id, total: audience.length, withService, days, sample: previewText(ctx, winbackParams(ctx, audience[0])) };
}

export function estimateDays(n, c) {
  let left = n, d = 0;
  while (left > 0 && d < 365) { left -= d < c.rampUp.length ? Math.min(c.rampUp[d], c.dailyCap) : c.dailyCap; d++; }
  return d;
}

export async function startCampaign(ctx, kind = 'winback') {
  const c = cfgOf(ctx.clinic);
  if (!c.legalApproved) return { error: 'legal' };
  const camp = await openCampaign(ctx, kind);
  if (!camp) return { error: 'no_draft' };
  if (camp.status === 'running') return { error: 'already', campaign: camp };
  await q.run(ctx.env, `UPDATE campaigns SET status = 'running', started_at = COALESCE(started_at, ?), paused_reason = NULL WHERE id = ?`, ctx.now, camp.id);
  await logEvent(ctx.env, 'campaign_started', { meta: { id: camp.id } }, ctx.now);
  return { ok: true, campaign: camp };
}

export async function pauseCampaign(ctx, id, reason) {
  await q.run(ctx.env, `UPDATE campaigns SET status = 'paused', paused_reason = ? WHERE id = ? AND status = 'running'`, reason, id);
}

export async function campaignStats(ctx, id) {
  const r = await q.first(ctx.env, `SELECT
      SUM(status = 'queued') AS queued, SUM(status = 'sent') AS sent, SUM(status = 'failed') AS failed, SUM(status = 'skipped') AS skipped,
      SUM(replied_at IS NOT NULL) AS replied, SUM(opted_out) AS optouts, SUM(appt_id IS NOT NULL) AS booked
    FROM campaign_sends WHERE campaign_id = ?`, id);
  const value = await q.first(ctx.env, `SELECT COUNT(*) AS n, COALESCE(SUM(a.value),0) AS v FROM appointments a
      WHERE a.campaign_id = ? AND a.status IN ('pending','booked','confirmed') AND a.rescheduled_from IS NULL`, id);
  const o = Object.fromEntries(Object.entries(r || {}).map(([k, v]) => [k, v || 0]));
  return { ...o, liveBookings: value?.n || 0, value: value?.v || 0 };
}

// How many we may send today: day 1 rampUp[0], day 2 rampUp[1], then dailyCap.
async function allowanceToday(ctx, camp, c) {
  const today = israelToday(ctx.now);
  const startDay = israelToday(camp.started_at || ctx.now);
  const dayIndex = Math.round((parseDay(today) - parseDay(startDay)) / DAY);
  const cap = dayIndex < c.rampUp.length ? Math.min(c.rampUp[dayIndex], c.dailyCap) : c.dailyCap;
  const since = ctx.now - (israelParts(ctx.now).hour * 60 + israelParts(ctx.now).minute) * 60e3;
  const sentToday = (await q.first(ctx.env, `SELECT COUNT(*) AS n FROM campaign_sends WHERE campaign_id = ? AND sent_at >= ?`, camp.id, since)).n;
  const lastHour = (await q.first(ctx.env, `SELECT COUNT(*) AS n FROM campaign_sends WHERE sent_at >= ?`, ctx.now - HOUR)).n;
  return Math.max(0, Math.min(cap - sentToday, c.perHour - lastHour));
}

// Still OK to message this person right now? (things change between draft and send)
async function stillEligible(ctx, phone, c) {
  const cl = await q.first(ctx.env, 'SELECT opted_out, invalid, marketing_at FROM clients WHERE phone = ?', phone);
  if (!cl || cl.opted_out || cl.invalid) return 'opted_out_or_invalid';
  if (cl.marketing_at && cl.marketing_at > ctx.now - c.cooldownDays * DAY) return 'cooldown';
  const appt = await q.first(ctx.env, `SELECT 1 AS x FROM appointments WHERE phone = ? AND status IN ('pending','booked','confirmed') AND end_ms > ?`, phone, ctx.now);
  if (appt) return 'has_appointment';
  const conv = await getConv(ctx.env, phone);
  if (conv.lastUserAt && conv.lastUserAt > ctx.now - 14 * DAY) return 'talked_recently';
  if ((conv.humanUntil || 0) > ctx.now) return 'owner_in_chat';
  return null;
}

// Sends one marketing template and records everything. Returns 'sent' | 'skipped' | 'failed' | 'stop'.
async function sendOne(ctx, camp, row, c) {
  const why = await stillEligible(ctx, row.phone, c);
  if (why) { await q.run(ctx.env, `UPDATE campaign_sends SET status = 'skipped', error = ? WHERE campaign_id = ? AND phone = ?`, why, camp.id, row.phone); return 'skipped'; }
  const p = JSON.parse(row.params);
  const t = tpl(ctx.clinic, p.key);
  // Claim the row first, so two overlapping cron runs can't both send it.
  const claimed = await q.run(ctx.env, `UPDATE campaign_sends SET status = 'sent', sent_at = ? WHERE campaign_id = ? AND phone = ? AND status = 'queued'`, ctx.now, camp.id, row.phone);
  if (!claimed) return 'skipped';
  try {
    const res = await sendTemplate(ctx.env, row.phone, t, p.params, ['w:y', 'w:n', 'w:stop']);
    const msgId = res?.messages?.[0]?.id || null;
    if (msgId) await q.run(ctx.env, 'UPDATE campaign_sends SET msg_id = ? WHERE campaign_id = ? AND phone = ?', msgId, camp.id, row.phone);
  } catch (e) {
    await q.run(ctx.env, `UPDATE campaign_sends SET status = 'failed', error = ? WHERE campaign_id = ? AND phone = ?`, `${e.code || ''} ${e.message}`.trim(), camp.id, row.phone);
    if (e.code === 131026) await q.run(ctx.env, 'UPDATE clients SET invalid = 1 WHERE phone = ?', row.phone);
    if (STOP_CODES.has(e.code) || e.code === 'no_template') return { stop: `${e.code}: ${e.message}` };
    return 'failed';
  }
  await q.run(ctx.env, 'UPDATE clients SET marketing_at = ? WHERE phone = ?', ctx.now, row.phone);
  const conv = await getConv(ctx.env, row.phone);
  conv.campaignId = camp.id;
  conv.campaignAt = ctx.now;
  conv.messages.push({ role: 'assistant', text: previewText(ctx, p) });
  if (conv.messages.length === 1) conv.messages.unshift({ role: 'user', text: '[הודעה ראשונה ממך, היא עוד לא כתבה]' });
  await saveConv(ctx.env, conv, ctx.now);
  await logEvent(ctx.env, `${p.kind}_sent`, { phone: row.phone, meta: { campaign: camp.id } }, ctx.now);
  return 'sent';
}

// Opt-out rate guard: more "הסר" than allowed after a fair sample pauses everything.
async function optOutTooHigh(ctx, campId, c) {
  const s = await q.first(ctx.env, `SELECT COUNT(*) AS sent, COALESCE(SUM(opted_out),0) AS out FROM campaign_sends WHERE campaign_id = ? AND status = 'sent'`, campId);
  return s.sent >= 40 && s.out / s.sent > c.maxOptOutRate ? s : null;
}

// Cron: one wave for the running win-back campaign. Returns how many were sent.
export async function campaignTick(ctx) {
  const c = cfgOf(ctx.clinic);
  const camp = await q.first(ctx.env, `SELECT * FROM campaigns WHERE kind = 'winback' AND status = 'running' LIMIT 1`);
  if (!camp) return 0;
  if (!c.legalApproved) { await pauseCampaign(ctx, camp.id, 'legal'); return 0; }
  if (!canMessageNow(ctx.now, c.window || { from: 10, to: 19 }, ctx.clinic.closedDates)) return 0;
  const bad = await optOutTooHigh(ctx, camp.id, c);
  if (bad) return stop(ctx, camp, `יותר מדי בקשות הסרה (${bad.out} מתוך ${bad.sent})`);
  let n = await allowanceToday(ctx, camp, c);
  let sent = 0;
  while (n > 0) {
    const batch = await q.all(ctx.env, `SELECT * FROM campaign_sends WHERE campaign_id = ? AND status = 'queued' ORDER BY queued_at LIMIT ?`, camp.id, Math.min(n, 25));
    if (!batch.length) {
      await q.run(ctx.env, `UPDATE campaigns SET status = 'done' WHERE id = ?`, camp.id);
      const st = await campaignStats(ctx, camp.id);
      await notifyOwner(ctx, `✅ *קמפיין החזרת הלקוחות הסתיים*\nנשלחו ${st.sent} הודעות · ענו ${st.replied} · קבעו תור ${st.liveBookings} (בערך ${st.value.toLocaleString('en-US')} ₪) · ביקשו הסרה ${st.optouts}.`);
      break;
    }
    for (const row of batch) {
      const r = await sendOne(ctx, camp, row, c);
      if (r?.stop) { await stop(ctx, camp, r.stop); return sent; }
      if (r === 'sent') { sent++; n--; }
      if (n <= 0) break;
    }
  }
  return sent;
}

async function stop(ctx, camp, reason) {
  await pauseCampaign(ctx, camp.id, reason);
  await notifyOwner(ctx, `⏸️ *עצרתי את קמפיין החזרת הלקוחות*\nסיבה: ${reason}\nאף הודעה נוספת לא תישלח עד שנבדוק. כדי להמשיך: *המשך קמפיין*`);
  await reportProblem(ctx, 'קמפיין נעצר אוטומטית', reason);
  return 0;
}

// A late "failed" status from Meta for a campaign message.
export async function campaignDeliveryFailed(ctx, f) {
  const row = await q.first(ctx.env, 'SELECT campaign_id, phone FROM campaign_sends WHERE msg_id = ?', f.id);
  if (!row) return false;
  await q.run(ctx.env, `UPDATE campaign_sends SET status = 'failed', error = ? WHERE campaign_id = ? AND phone = ?`, `${f.code} ${f.title}`, row.campaign_id, row.phone);
  if (f.code === 131026) await q.run(ctx.env, 'UPDATE clients SET invalid = 1 WHERE phone = ?', row.phone);
  if (STOP_CODES.has(f.code)) {
    const camp = await q.first(ctx.env, 'SELECT * FROM campaigns WHERE id = ?', row.campaign_id);
    if (camp?.status === 'running') await stop(ctx, camp, `${f.code}: ${f.title}`);
  }
  return true;
}

// ---------- recall: "time for your next treatment" ----------
// Daily, inside the window. A customer whose last visit (in our own appointments, or the
// imported list) was a service with recallDays, who has nothing booked.
export async function recallTick(ctx) {
  const rc = ctx.clinic.recall || {};
  const c = cfgOf(ctx.clinic);
  if (rc.enabled === false || !c.legalApproved) return 0;
  if (!canMessageNow(ctx.now, c.window || { from: 10, to: 19 }, ctx.clinic.closedDates)) return 0;
  const month = israelToday(ctx.now).slice(0, 7);
  const id = `R${month.replace('-', '')}`;
  await q.run(ctx.env, `INSERT OR IGNORE INTO campaigns (id, kind, status, created_at, started_at) VALUES (?, 'recall', 'running', ?, ?)`, id, ctx.now, ctx.now);
  const camp = await q.first(ctx.env, 'SELECT * FROM campaigns WHERE id = ?', id);
  if (camp.status !== 'running') return 0;
  const sentToday = (await q.first(ctx.env, `SELECT COUNT(*) AS n FROM campaign_sends WHERE campaign_id = ? AND sent_at >= ?`, id, ctx.now - 20 * HOUR)).n;
  let left = (rc.maxPerDay ?? 20) - sentToday;
  if (left <= 0) return 0;
  const today = israelToday(ctx.now);
  const services = (ctx.clinic.services || []).filter(s => s.recallDays || s.series?.everyDays);
  let sent = 0;
  for (const s of services) {
    const due = addDays(today, -(s.series?.everyDays || s.recallDays));
    const tooOld = addDays(today, -Math.max(120, (s.recallDays || s.series.everyDays) * 3)); // after that, it's win-back's job
    const rows = await q.all(ctx.env, `SELECT * FROM clients c WHERE c.opted_out = 0 AND c.invalid = 0
        AND (c.last_service_id = ? OR c.last_service = ?) AND c.last_visit <= ? AND c.last_visit >= ?
        AND (c.marketing_at IS NULL OR c.marketing_at < ?)
        AND NOT EXISTS (SELECT 1 FROM campaign_sends x WHERE x.campaign_id = ? AND x.phone = c.phone)
        ORDER BY c.last_visit LIMIT ?`, s.id, s.name, due, tooOld, ctx.now - Math.min(c.cooldownDays, 30) * DAY, id, left);
    for (const cl of rows) {
      if (left <= 0) break;
      const p = { kind: 'recall', key: 'recall', params: [firstName(cl.name) || 'שלום', ctx.clinic.name, s.name, weeksText(cl.last_visit, ctx.now)], service: s.name };
      await q.run(ctx.env, `INSERT OR IGNORE INTO campaign_sends (campaign_id, phone, status, params, queued_at) VALUES (?, ?, 'queued', ?, ?)`, id, cl.phone, JSON.stringify(p), ctx.now);
      const row = await q.first(ctx.env, 'SELECT * FROM campaign_sends WHERE campaign_id = ? AND phone = ?', id, cl.phone);
      const r = await sendOne(ctx, camp, row, { ...c, cooldownDays: Math.min(c.cooldownDays, 30) });
      if (r?.stop) { await stop(ctx, camp, r.stop); return sent; }
      if (r === 'sent') { sent++; left--; }
    }
  }
  return sent;
}

function weeksText(lastVisit, now) {
  const days = Math.round((now - parseDay(lastVisit)) / DAY);
  if (days < 60) return `${Math.round(days / 7)} שבועות`;
  return heMonths(Math.round(days / 30.44));
}

export { matchService, serviceById, getSetting, putSetting };
