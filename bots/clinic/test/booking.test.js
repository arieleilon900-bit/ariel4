import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookAppointment, cancelAppointment, rescheduleAppointment, availability } from '../src/booking.js';
import { joinWaitlist, answerOffer } from '../src/waitlist.js';
import { getAppt, q, addBlock } from '../src/store.js';
import { serviceById } from '../src/slots.js';
import { israelParts } from '../src/time.js';
import { makeTestCtx, at, OWNER, CUST, sentTo } from './helpers.js';

const svc = (ctx, id) => serviceById(ctx.clinic, id);

test('two customers tapping the same time in the same second: one gets it', async () => {
  const ctx = makeTestCtx();
  const one = { ...ctx.clinic, providers: [ctx.clinic.providers[0]] };
  const c = { ...ctx, clinic: one };
  const start = at('2026-12-15', '10:00');
  const [a, b] = await Promise.all([
    bookAppointment(c, { service: svc(c, 'facial'), start, phone: '972541111111', name: 'שירה כהן' }),
    bookAppointment(c, { service: svc(c, 'facial'), start, phone: '972542222222', name: 'דנה לוי' }),
  ]);
  assert.equal([a, b].filter(r => r.appt).length, 1);
  assert.equal([a, b].filter(r => r.error === 'slot_taken').length, 1);
});

test('with two providers free, the second booking at the same minute goes to the other one', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-13', '06:00') }); // Sunday: both work in the evening
  const start = at('2026-12-13', '17:00');
  const a = await bookAppointment(ctx, { service: svc(ctx, 'facial'), start, phone: '972541111111', name: 'שירה כהן' });
  const b = await bookAppointment(ctx, { service: svc(ctx, 'facial'), start, phone: '972542222222', name: 'דנה לוי' });
  assert.ok(a.appt && b.appt);
  assert.notEqual(a.appt.providerId, b.appt.providerId);
  const c = await bookAppointment(ctx, { service: svc(ctx, 'facial'), start, phone: '972543333333', name: 'רות' });
  assert.equal(c.error, 'slot_taken');
  assert.ok(Array.isArray(c.alternatives) && c.alternatives.length > 0);
});

test('the shared laser blocks the other provider; blocks and buffers count', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-13', '06:00') });
  const start = at('2026-12-13', '17:00');
  const a = await bookAppointment(ctx, { service: svc(ctx, 'laser_full_legs'), start, phone: '972541111111', name: 'שירה כהן' });
  assert.ok(a.appt);
  const b = await bookAppointment(ctx, { service: svc(ctx, 'laser_small'), start: at('2026-12-13', '17:30'), phone: '972542222222', name: 'דנה לוי' });
  assert.equal(b.error, 'slot_taken'); // the machine is busy until 17:55
  await addBlock(ctx.env, { providerId: null, start: at('2026-12-13', '19:00'), end: at('2026-12-13', '20:00'), note: 'קורס' });
  const c = await bookAppointment(ctx, { service: svc(ctx, 'facial'), start: at('2026-12-13', '19:00'), phone: '972543333333', name: 'רות א' });
  assert.equal(c.error, 'slot_taken');
});

test('moving an appointment 30 minutes later (overlapping itself) works, and a failed move keeps the old one', async () => {
  const ctx = makeTestCtx();
  const one = { ...ctx.clinic, providers: [ctx.clinic.providers[0]] };
  const c = { ...ctx, clinic: one };
  const { appt } = await bookAppointment(c, { service: svc(c, 'facial'), start: at('2026-12-15', '10:00'), phone: CUST, name: 'שירה כהן' });
  const moved = await rescheduleAppointment(c, appt, svc(c, 'facial'), at('2026-12-15', '10:30'));
  assert.ok(moved.appt);
  assert.equal((await getAppt(c.env, appt.id)).status, 'cancelled');
  // Now something else at 12:00 and try to move into it: the current one must survive.
  await bookAppointment(c, { service: svc(c, 'facial'), start: at('2026-12-15', '12:00'), phone: '972542222222', name: 'דנה לוי' });
  const fail = await rescheduleAppointment(c, moved.appt, svc(c, 'facial'), at('2026-12-15', '11:30'));
  assert.equal(fail.error, 'slot_taken');
  assert.equal((await getAppt(c.env, moved.appt.id)).status, 'booked');
});

test('a cancellation is offered to the waitlist; the first yes books it, the second hears it is gone', async () => {
  const ctx = makeTestCtx();
  const one = { ...ctx.clinic, providers: [ctx.clinic.providers[0]] };
  const c = { ...ctx, clinic: one };
  const { appt } = await bookAppointment(c, { service: svc(c, 'facial'), start: at('2026-12-16', '17:00'), phone: CUST, name: 'שירה כהן' });
  await joinWaitlist(c, { phone: '972542222222', name: 'דנה לוי', serviceId: 'facial', partOfDay: 'evening' });
  await joinWaitlist(c, { phone: '972543333333', name: 'רות אבן', serviceId: 'facial', partOfDay: 'any' });
  await joinWaitlist(c, { phone: '972544444444', name: 'מאיה', serviceId: 'facial', partOfDay: 'morning' }); // wrong part of day
  await cancelAppointment(c, appt, { by: 'customer' });
  const offers = await q.all(c.env, 'SELECT * FROM offers ORDER BY created_at');
  assert.deepEqual(offers.map(o => o.phone).sort(), ['972542222222', '972543333333']);
  assert.equal(sentTo(c.env, '972544444444').length, 0);
  // Outside the 24h window it's the approved template with yes/no payloads
  const m = sentTo(c.env, '972542222222')[0];
  assert.equal(m.template, 'clinic_slot_offer_v1');
  assert.deepEqual(m.payloads, [`o:${offers[0].id}:y`, `o:${offers[0].id}:n`].filter(p => p.includes(offers.find(o => o.phone === '972542222222').id)));
  const second = offers.find(o => o.phone === '972543333333');
  const first = offers.find(o => o.phone === '972542222222');
  const r1 = await answerOffer({ ...c, now: c.now + 60e3 }, second.id, true, '972543333333');
  assert.match(r1.text, /נקבע/);
  const r2 = await answerOffer({ ...c, now: c.now + 120e3 }, first.id, true, '972542222222');
  assert.match(r2.text, /נתפס|הקדימה/);
  const live = await q.all(c.env, `SELECT * FROM appointments WHERE status = 'booked' AND start_ms = ?`, at('2026-12-16', '17:00'));
  assert.equal(live.length, 1);
  assert.equal(live[0].source, 'waitlist');
  assert.ok(sentTo(c.env, OWNER).some(x => /רשימת ההמתנה/.test(x.text)));
});

test('Google Calendar: a private event blocks the time; the bot books into it; a broken calendar offers nothing', async () => {
  const events = [{ summary: 'רופא שיניים', start: { dateTime: new Date(at('2026-12-15', '10:00')).toISOString() }, end: { dateTime: new Date(at('2026-12-15', '12:00')).toISOString() } },
    { summary: 'יום הולדת', transparency: 'transparent', start: { date: '2026-12-16' }, end: { date: '2026-12-17' } }];
  const posted = [];
  let broken = false;
  const gcalFetch = async (url, init) => {
    if (broken) return new Response(JSON.stringify({ error: { message: 'Not Found' } }), { status: 404 });
    if (init.method === 'GET') return Response.json({ items: events });
    if (init.method === 'POST') { posted.push(JSON.parse(init.body)); return Response.json({ id: 'ev' + posted.length }); }
    return new Response(null, { status: 204 });
  };
  const ctx = makeTestCtx();
  ctx.env.gcalFetch = gcalFetch;
  ctx.clinic = { ...ctx.clinic, providers: [{ ...ctx.clinic.providers[0], calendarId: 'michal@clinic' }] };
  const slots = await availability(ctx, svc(ctx, 'facial'), { fromDay: '2026-12-15', toDay: '2026-12-16' });
  const t15 = slots.filter(s => israelParts(s.start).date === '2026-12-15').map(s => israelParts(s.start).time);
  assert.ok(!t15.includes('10:00') && !t15.includes('11:00') && t15.includes('12:00'));
  assert.ok(slots.some(s => israelParts(s.start).date === '2026-12-16')); // a "free" event doesn't block
  const r = await bookAppointment(ctx, { service: svc(ctx, 'facial'), start: at('2026-12-15', '12:00'), phone: CUST, name: 'שירה כהן' });
  assert.ok(r.appt);
  assert.match(posted[0].summary, /שירה כהן · טיפול פנים/);
  assert.equal((await getAppt(ctx.env, r.appt.id)).gcalEventId, 'ev1');
  broken = true;
  const ctx2 = { ...ctx, now: ctx.now + 10 * 60e3 };
  const r2 = await bookAppointment(ctx2, { service: svc(ctx, 'facial'), start: at('2026-12-15', '14:30'), phone: CUST, name: 'שירה כהן' });
  assert.equal(r2.error, 'calendar_unavailable');
});

test('request mode: the booking waits for the owner', async () => {
  const ctx = makeTestCtx();
  ctx.clinic = { ...ctx.clinic, booking: { ...ctx.clinic.booking, mode: 'request' } };
  const r = await bookAppointment(ctx, { service: svc(ctx, 'facial'), start: at('2026-12-15', '12:00'), phone: CUST, name: 'שירה כהן' });
  assert.equal(r.appt.status, 'pending');
  // a pending request holds the slot
  const r2 = await bookAppointment({ ...ctx, clinic: { ...ctx.clinic, providers: [ctx.clinic.providers.find(p => p.id === r.appt.providerId)] } },
    { service: svc(ctx, 'facial'), start: at('2026-12-15', '12:00'), phone: '972542222222', name: 'דנה לוי' });
  assert.equal(r2.error, 'slot_taken');
});

test('a cancellation at night is offered to the waitlist in the morning (if still free)', async () => {
  const { flushFreedSlots } = await import('../src/waitlist.js');
  const ctx = makeTestCtx({ now: at('2026-12-14', '10:00') });
  const one = { ...ctx.clinic, providers: [ctx.clinic.providers[0]] };
  const c = { ...ctx, clinic: one };
  const { appt } = await bookAppointment(c, { service: svc(c, 'facial'), start: at('2026-12-16', '17:00'), phone: CUST, name: 'שירה כהן' });
  const { appt: b } = await bookAppointment(c, { service: svc(c, 'facial'), start: at('2026-12-16', '12:00'), phone: '972549999999', name: 'נגה שם' });
  await joinWaitlist(c, { phone: '972542222222', name: 'דנה לוי', serviceId: 'facial', partOfDay: 'any' });
  const night = { ...c, now: at('2026-12-14', '23:10') };
  await cancelAppointment(night, appt, { by: 'customer' });
  await cancelAppointment(night, b, { by: 'customer' });
  assert.equal(sentTo(c.env, '972542222222').length, 0, 'nothing at night');
  // Someone books 12:00 at 06:00 by herself; at 09:00 only 17:00 is offered
  await bookAppointment({ ...c, now: at('2026-12-15', '06:00') }, { service: svc(c, 'facial'), start: at('2026-12-16', '12:00'), phone: '972548888888', name: 'רות אבן' });
  assert.equal(await flushFreedSlots({ ...c, now: at('2026-12-15', '08:50') }), 0);
  assert.equal(await flushFreedSlots({ ...c, now: at('2026-12-15', '09:00') }), 1);
  assert.equal(await flushFreedSlots({ ...c, now: at('2026-12-15', '09:10') }), 0, 'once');
  const offers = await q.all(c.env, 'SELECT * FROM offers');
  assert.equal(offers.length, 1);
  assert.equal(offers[0].start_ms, at('2026-12-16', '17:00'));
});
