// Waitlist: a customer who didn't find a time asks to hear when one frees up. When an
// appointment is cancelled, the freed time goes to the first few on the list, and the
// first "yes" books it (atomically: two yeses can't both get it).

import { q, newId, logEvent, getConv } from './store.js';
import { serviceById, providerById, slotAt } from './slots.js';
import { israelParts, heWhen, addDays, israelToday, canMessageNow, HOUR, MIN } from './time.js';
import { sendProactive } from './whatsapp.js';
import { tpl } from './templates.js';
import { availability, bookAppointment, ownerNewBookingAlert } from './booking.js';
import { partOfDay } from './slots.js';
import { reportProblem } from './notify.js';

const WINDOW_24H = 24 * HOUR - 5 * MIN;

export async function joinWaitlist(ctx, { phone, name, serviceId, providerId = null, fromDay = null, toDay = null, partOfDay: pod = 'any', notes = '' }) {
  const today = israelToday(ctx.now);
  const from = fromDay && fromDay >= today ? fromDay : today;
  const to = toDay && toDay >= from ? toDay : addDays(from, 30);
  // One active entry per person and service: a new request replaces the old one.
  await q.run(ctx.env, `UPDATE waitlist SET status = 'removed' WHERE phone = ? AND service_id = ? AND status = 'active'`, phone, serviceId);
  await q.run(ctx.env, `INSERT INTO waitlist (phone, name, service_id, provider_id, from_day, to_day, part_of_day, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`, phone, name || '', serviceId, providerId, from, to, pod || 'any', notes || '', ctx.now);
  await logEvent(ctx.env, 'waitlist_joined', { phone, meta: { serviceId } }, ctx.now);
  return { from, to };
}

export const activeWaitlist = (ctx) => q.all(ctx.env, `SELECT * FROM waitlist WHERE status = 'active' AND to_day >= ? ORDER BY created_at`, israelToday(ctx.now));

// Called after a cancellation. Offers the freed start to up to `offerTo` people whose
// wish matches (service, provider, dates, part of day) and for whom it's really free.
export async function offerFreedSlot(ctx, freed) {
  const cfg = ctx.clinic.waitlist || {};
  if (cfg.enabled === false) return 0;
  const day = israelParts(freed.start).date;
  const pod = partOfDay(freed.start);
  const minLead = (ctx.clinic.booking?.minLeadMin ?? 120) * MIN;
  if (freed.start - ctx.now < minLead + 30 * MIN) return 0; // too close to fill
  const entries = (await activeWaitlist(ctx)).filter(w => w.from_day <= day && w.to_day >= day
    && (!w.part_of_day || w.part_of_day === 'any' || w.part_of_day === pod)
    && (!w.provider_id || w.provider_id === freed.providerId)
    && w.phone !== freed.phone);
  if (!entries.length) return 0;
  // Night or Shabbat: keep it, and offer it when messaging opens (if it's still free then).
  if (!canMessageNow(ctx.now, ctx.clinic.messaging?.window, ctx.clinic.closedDates)) {
    if (freed.id) await q.run(ctx.env, `INSERT OR IGNORE INTO freed_slots (appt_id, provider_id, start_ms, phone, created_at) VALUES (?, ?, ?, ?, ?)`, freed.id, freed.providerId, freed.start, freed.phone || null, ctx.now);
    return 0;
  }

  // Each service has its own length: check the freed start fits it, with fresh availability.
  const fits = new Map();
  const picked = [];
  for (const w of entries) {
    if (picked.length >= (cfg.offerTo ?? 3)) break;
    const service = serviceById(ctx.clinic, w.service_id);
    if (!service) continue;
    if (!fits.has(service.id)) {
      const slots = await availability(ctx, service, { fromDay: day, toDay: day, providerId: freed.providerId }).catch(() => []);
      fits.set(service.id, slots.some(s => s.start === freed.start && s.providerId === freed.providerId));
    }
    if (fits.get(service.id)) picked.push({ w, service });
  }
  if (!picked.length) return 0;

  const expires = Math.min(ctx.now + (cfg.offerMinutes ?? 90) * MIN, freed.start - minLead);
  let sent = 0;
  for (const { w, service } of picked) {
    if (!canMessageNow(ctx.now, ctx.clinic.messaging?.window, ctx.clinic.closedDates)) break;
    const id = newId('O');
    await q.run(ctx.env, `INSERT INTO offers (id, waitlist_id, phone, service_id, provider_id, start_ms, created_at, expires_at, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`, id, w.id, w.phone, service.id, freed.providerId, freed.start, ctx.now, expires);
    const when = heWhen(freed.start, ctx.now);
    const first = (w.name || '').split(' ')[0] || '';
    const conv = await getConv(ctx.env, w.phone);
    try {
      await sendProactive(ctx.env, w.phone, {
        inWindow: conv.lastUserAt && ctx.now - conv.lastUserAt < WINDOW_24H,
        text: `היי${first ? ' ' + first : ''}, התפנה תור ל${service.name}: *${when}* 🙌\nלשריין לך אותו? התור הולך למי שמאשר ראשון.`,
        buttons: [{ id: `o:${id}:y`, title: 'כן, אני רוצה' }, { id: `o:${id}:n`, title: 'לא מתאים לי' }],
        tpl: tpl(ctx.clinic, 'slot_offer'), params: [first || 'שלום', service.name, ctx.clinic.name, when],
        payloads: [`o:${id}:y`, `o:${id}:n`],
      });
      sent++;
      await logEvent(ctx.env, 'offer_sent', { phone: w.phone, meta: { offer: id, from: freed.id } }, ctx.now);
    } catch (e) {
      await q.run(ctx.env, `UPDATE offers SET status = 'expired' WHERE id = ?`, id);
      await reportProblem(ctx, 'הצעה מרשימת המתנה לא נשלחה', `${w.phone}: ${e.message}`);
    }
  }
  return sent;
}

// The customer tapped "yes" (or "no") on an offer. Returns the text to send back.
export async function answerOffer(ctx, offerId, yes, phone) {
  const o = await q.first(ctx.env, 'SELECT * FROM offers WHERE id = ? AND phone = ?', offerId, phone);
  if (!o) return { text: 'לא מצאתי את ההצעה הזו. אפשר לכתוב לי איזה מועד מחפשים ואבדוק 🙂' };
  const service = serviceById(ctx.clinic, o.service_id);
  if (!yes) {
    await q.run(ctx.env, `UPDATE offers SET status = 'declined' WHERE id = ? AND status = 'open'`, o.id);
    return { text: 'בסדר גמור, נשארת ברשימת ההמתנה ואעדכן כשיתפנה משהו נוסף 🙂' };
  }
  if (o.status !== 'open' || o.expires_at < ctx.now) {
    return { text: 'אוי, התור הזה כבר נתפס 😕 נשארת ברשימת ההמתנה ואעדכן שוב כשיתפנה. אם נוח לך, אפשר גם לבדוק עכשיו מועדים אחרים.' };
  }
  const conv = await getConv(ctx.env, phone);
  const w = o.waitlist_id ? await q.first(ctx.env, 'SELECT * FROM waitlist WHERE id = ?', o.waitlist_id) : null;
  const r = await bookAppointment(ctx, {
    service, start: o.start_ms, providerId: o.provider_id, phone, name: w?.name || conv.name || '', source: 'waitlist',
    notes: w?.notes ? `שאלות התאמה: ${w.notes}` : '',
  });
  if (r.error) {
    await q.run(ctx.env, `UPDATE offers SET status = 'lost' WHERE id = ?`, o.id);
    return { text: 'אוי, מישהי הקדימה ואישרה את התור הזה לפני רגע 😕 נשארת ברשימה ואעדכן שוב כשיתפנה.' };
  }
  await q.run(ctx.env, `UPDATE offers SET status = 'taken' WHERE id = ?`, o.id);
  await q.run(ctx.env, `UPDATE offers SET status = 'lost' WHERE start_ms = ? AND provider_id = ? AND id != ? AND status = 'open'`, o.start_ms, o.provider_id, o.id);
  if (o.waitlist_id) await q.run(ctx.env, `UPDATE waitlist SET status = 'booked' WHERE id = ?`, o.waitlist_id);
  await logEvent(ctx.env, 'waitlist_filled', { phone, apptId: r.appt.id, value: r.appt.value }, ctx.now);
  await ownerNewBookingAlert(ctx, r.appt, '\n(תור שהתבטל ומולא מרשימת ההמתנה 🎯)');
  const pending = r.appt.status === 'pending';
  return {
    text: pending
      ? `מעולה! ביקשתי את התור ל${service.name} ${heWhen(r.appt.start, ctx.now)}, ואעדכן ברגע ש${ctx.clinic.ownerName || 'הקליניקה'} מאשרת ✅`
      : `מעולה, התור שלך נקבע ✅\n${service.name}, ${heWhen(r.appt.start, ctx.now)}.\n📍 ${ctx.clinic.address}${service.prep ? `\nלפני הטיפול: ${service.prep}` : ''}`,
    appt: r.appt,
  };
}

// Cron: cancellations that happened outside the window, offered once it opens.
export async function flushFreedSlots(ctx) {
  if (!canMessageNow(ctx.now, ctx.clinic.messaging?.window, ctx.clinic.closedDates)) return 0;
  let n = 0;
  for (const f of await q.all(ctx.env, 'SELECT * FROM freed_slots WHERE done = 0 ORDER BY start_ms LIMIT 20')) {
    await q.run(ctx.env, 'UPDATE freed_slots SET done = 1 WHERE appt_id = ?', f.appt_id);
    if (f.start_ms < ctx.now) continue;
    n += await offerFreedSlot(ctx, { id: f.appt_id, providerId: f.provider_id, start: f.start_ms, phone: f.phone });
  }
  return n;
}

export async function expireOffers(ctx) {
  await q.run(ctx.env, `UPDATE offers SET status = 'expired' WHERE status = 'open' AND expires_at < ?`, ctx.now);
  await q.run(ctx.env, `UPDATE waitlist SET status = 'expired' WHERE status = 'active' AND to_day < ?`, israelToday(ctx.now));
}

export { providerById, slotAt };
