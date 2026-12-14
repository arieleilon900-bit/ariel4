// Booking, cancelling and moving appointments. Every path (the AI, a reminder button,
// a waitlist "yes", an owner command) goes through here, so the rules live in one place.

import { freeSlots, pickOptions, providersFor, providerById, serviceValue } from './slots.js';
import { addDays, israelParts, israelToUtc, heWhen, localPhone, DAY, HOUR, toMinutes } from './time.js';
import {
  dbBusy, insertAppointmentIfFree, newId, cancelAppt, getAppt, logEvent, q, liveApptsForPhone,
} from './store.js';
import { calendarOn, googleBusyByProvider, syncAppt, removeAppt, SOURCE_HE } from './gcal.js';
import { notifyOwner, reportProblem } from './notify.js';

// Free slots for a service between two days, from our database and Google together.
// Throws { code: 'calendar_unavailable' } if Google can't be read: we don't offer a time
// we can't verify.
export async function availability(ctx, service, { fromDay, toDay, providerId = null, fresh = false }) {
  const from = israelToUtc(fromDay, 0);
  const to = israelToUtc(addDays(toDay, 1), 0);
  const db = await dbBusy(ctx.env, from, to);
  const ids = providersFor(ctx.clinic, service.id, providerId).map(p => p.id);
  let google = {};
  if (calendarOn(ctx.clinic)) {
    try { google = await googleBusyByProvider(ctx, ids, from, to, { fresh }); }
    catch (e) {
      await reportProblem(ctx, 'יומן גוגל לא נקרא', e.message);
      throw Object.assign(new Error('calendar_unavailable'), { code: 'calendar_unavailable' });
    }
  }
  const busyByProvider = {};
  for (const id of ids) busyByProvider[id] = [...(db.byProvider[id] || []), ...db.allProviders, ...(google[id] || [])];
  return freeSlots({ clinic: ctx.clinic, service, fromDay, toDay, now: ctx.now, busyByProvider, busyByResource: db.byResource, providerId });
}

// Is the clinic open right now? (for "answered after hours" in the report)
export function clinicOpen(clinic, now) {
  const p = israelParts(now);
  const m = p.hour * 60 + p.minute;
  return (clinic.hours?.[p.dow] || []).some(([a, b]) => m >= toMinutes(a) && m < toMinutes(b));
}

export function apptLine(ctx, a, { withPhone = false, withId = true } = {}) {
  const prov = providerById(ctx.clinic, a.providerId);
  const many = (ctx.clinic.providers || []).length > 1;
  return `${israelParts(a.start).time} ${a.name || 'לקוחה'} · ${a.serviceName}${many && prov ? ` · ${prov.name}` : ''}`
    + `${withPhone && a.phone ? ` · ${localPhone(a.phone)}` : ''}${withId ? ` (${a.id})` : ''}`;
}

// The win-back/recall campaign this booking came from, if the customer got one recently.
async function attribution(ctx, phone) {
  const days = ctx.clinic.winback?.attributionDays ?? 21;
  const r = await q.first(ctx.env, `SELECT s.campaign_id, c.kind FROM campaign_sends s JOIN campaigns c ON c.id = s.campaign_id
      WHERE s.phone = ? AND s.status = 'sent' AND s.sent_at >= ? ORDER BY s.sent_at DESC LIMIT 1`, phone, ctx.now - days * DAY);
  return r ? { campaignId: r.campaign_id, source: r.kind } : null;
}

// Books one appointment. Returns { appt } or { error, alternatives? }.
// opts: { service, start, providerId?, phone, name, source?, notes?, afterHours?, rescheduledFrom?, status? }
export async function bookAppointment(ctx, opts) {
  const { service } = opts;
  const day = israelParts(opts.start).date;
  let slots;
  try { slots = await availability(ctx, service, { fromDay: day, toDay: day, providerId: opts.providerId || null, fresh: true }); }
  catch (e) { if (e.code === 'calendar_unavailable') return { error: 'calendar_unavailable' }; throw e; }
  const candidates = slots.filter(s => s.start === opts.start);
  if (!candidates.length) {
    const near = await availability(ctx, service, { fromDay: day, toDay: addDays(day, 3), providerId: opts.providerId || null }).catch(() => []);
    return { error: 'slot_taken', alternatives: pickOptions(near, {}, 4) };
  }

  let source = opts.source || 'bot';
  let campaignId = null;
  if (opts.phone && !opts.rescheduledFrom && ['bot', 'missed_call'].includes(source)) {
    const att = await attribution(ctx, opts.phone);
    if (att) { source = att.source; campaignId = att.campaignId; }
  }
  const status = opts.status || (ctx.clinic.booking?.mode === 'request' ? 'pending' : 'booked');

  // Several providers may be free at that minute: try each until one insert wins.
  for (const slot of candidates) {
    const a = {
      id: newId(), status, providerId: slot.providerId, serviceId: service.id, serviceName: service.name,
      resource: service.resource || null, start: slot.start, end: slot.end, busyEnd: slot.busyEnd,
      phone: opts.phone || null, name: opts.name || '', source, campaignId, value: serviceValue(service),
      notes: opts.notes || '', afterHours: !!opts.afterHours, createdAt: ctx.now, rescheduledFrom: opts.rescheduledFrom || null,
    };
    if (!(await insertAppointmentIfFree(ctx.env, a))) continue;
    if (campaignId) await q.run(ctx.env, 'UPDATE campaign_sends SET appt_id = ? WHERE campaign_id = ? AND phone = ? AND appt_id IS NULL', a.id, campaignId, a.phone);
    await logEvent(ctx.env, 'booked', { phone: a.phone, apptId: a.id, value: a.value, meta: { source, status } }, ctx.now);
    try { await syncAppt(ctx, a); } catch (e) { await reportProblem(ctx, 'תור לא נכנס ליומן גוגל', `${a.id}: ${e.message}`); }
    return { appt: a };
  }
  return { error: 'slot_taken', alternatives: [] };
}

export async function ownerNewBookingAlert(ctx, a, extra = '') {
  if (ctx.clinic.notifyOnBooking === false) return;
  const head = a.status === 'pending' ? '⏳ *בקשה לתור, מחכה לאישור שלך*' : '📅 *תור חדש נקבע*';
  const src = a.source && a.source !== 'bot' ? `\nמקור: ${SOURCE_HE[a.source] || a.source}` : '';
  const lines = [
    head, `${a.name || 'לקוחה'} · ${a.serviceName}`, heWhen(a.start, ctx.now),
    providerById(ctx.clinic, a.providerId)?.name && (ctx.clinic.providers || []).length > 1 ? `אצל: ${providerById(ctx.clinic, a.providerId).name}` : null,
    a.phone && !String(a.phone).startsWith('ig:') ? `טלפון: ${localPhone(a.phone)}` : null,
    a.notes ? `הערות: ${a.notes}` : null,
  ].filter(Boolean).join('\n') + src + extra
    + (a.status === 'pending' ? `\n\nלאישור: *אשר ${a.id}*  ·  לדחייה: *דחה ${a.id}*` : `\nלביטול: בטל ${a.id}`);
  await notifyOwner(ctx, lines);
}

// Cancels a live appointment. by: 'customer' | 'owner' | 'system'.
// Frees the slot for the waitlist. Returns { ok, late } or { error }.
export async function cancelAppointment(ctx, a, { by = 'customer', reason = '' } = {}) {
  if (!(await cancelAppt(ctx.env, a.id, reason || by, ctx.now))) return { error: 'not_live' };
  const late = a.start - ctx.now < (ctx.clinic.cancellation?.freeUntilHours ?? 24) * HOUR;
  await logEvent(ctx.env, 'cancelled', { phone: a.phone, apptId: a.id, value: a.value, meta: { by, late } }, ctx.now);
  try { await removeAppt(ctx, a); } catch (e) { await reportProblem(ctx, 'תור שבוטל לא נמחק מיומן גוגל', `${a.id}: ${e.message}`); }
  // The waitlist gets a chance at the freed time (imported lazily: waitlist imports booking).
  if (a.start - ctx.now > HOUR) {
    try { const { offerFreedSlot } = await import('./waitlist.js'); await offerFreedSlot(ctx, a); }
    catch (e) { await reportProblem(ctx, 'הצעה לרשימת המתנה נכשלה', e.message); }
  }
  return { ok: true, late };
}

// Moves an appointment: books the new time first, then cancels the old one, so a customer
// never ends up with nothing.
export async function rescheduleAppointment(ctx, old, service, start) {
  const args = {
    service, start, phone: old.phone, name: old.name, notes: old.notes, source: old.source,
    providerId: null, rescheduledFrom: old.id, afterHours: old.afterHours,
  };
  // Moving within the same hour (10:00 → 10:30) overlaps the old slot: release it first
  // and put it back if the new time can't be booked.
  const newEnd = start + service.durationMin * 60e3 + (service.bufferMin || 0) * 60e3;
  if (start < old.busyEnd && newEnd > old.start) {
    await cancelAppt(ctx.env, old.id, 'moving', ctx.now);
    const r = await bookAppointment(ctx, args);
    if (r.error) {
      await q.run(ctx.env, `UPDATE appointments SET status = ?, cancelled_at = NULL, cancel_reason = NULL WHERE id = ?`,
        old.status === 'confirmed' ? 'confirmed' : old.status, old.id);
      return r;
    }
    await logEvent(ctx.env, 'rescheduled', { phone: old.phone, apptId: old.id, meta: { to: r.appt.id } }, ctx.now);
    try { await removeAppt(ctx, old); } catch (e) { await reportProblem(ctx, 'תור שהוזז לא נמחק מיומן גוגל', e.message); }
    return r;
  }
  const r = await bookAppointment(ctx, args);
  if (r.error) return r;
  await cancelAppointment(ctx, old, { by: 'system', reason: `moved to ${r.appt.id}` });
  await logEvent(ctx.env, 'rescheduled', { phone: old.phone, apptId: old.id, meta: { to: r.appt.id } }, ctx.now);
  return r;
}

export async function customerAppointments(ctx, phone) {
  return liveApptsForPhone(ctx.env, phone, ctx.now);
}

export { getAppt };
