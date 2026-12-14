import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderTime, sendReminders, morningList, unconfirmedList, afterVisits, askReviews } from '../src/followups.js';
import { weeklyReport, guarantee } from '../src/report.js';
import { bookAppointment, cancelAppointment } from '../src/booking.js';
import { serviceById } from '../src/slots.js';
import { getAppt, getConv, getClient, logEvent, q, setApptStatus } from '../src/store.js';
import { israelParts } from '../src/time.js';
import { makeTestCtx, sentTo, at, OWNER, CUST, TECH } from './helpers.js';

const book = (ctx, day, hhmm, svc = 'facial', phone = CUST, name = 'שירה כהן', extra = {}) =>
  bookAppointment(ctx, { service: serviceById(ctx.clinic, svc), start: at(day, hhmm), phone, name, ...extra }).then(r => r.appt);

test('reminder time: the day before at noon, Friday at most 12, Sunday appointments → Friday', () => {
  const c = makeTestCtx().clinic;
  const p = (ms) => `${israelParts(ms).date} ${israelParts(ms).time}`;
  assert.equal(p(reminderTime(c, at('2026-12-15', '10:00'))), '2026-12-14 12:00');   // Tue → Mon 12:00
  assert.equal(p(reminderTime(c, at('2026-12-20', '10:00'))), '2026-12-18 12:00');   // Sun → Fri (not Shabbat)
  assert.equal(p(reminderTime({ ...c, reminders: { hour: 17 } }, at('2026-12-20', '10:00'))), '2026-12-18 12:00'); // Friday capped
  assert.equal(p(reminderTime({ ...c, reminders: { hour: 17 } }, at('2026-12-16', '10:00'))), '2026-12-15 17:00');
});

test('reminders: inside the 24h window as buttons, outside as the template; not for last-minute bookings', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-10', '10:00') });
  const a1 = await book(ctx, '2026-12-15', '10:00');
  const a2 = await book(ctx, '2026-12-15', '12:00', 'facial', '972542222222', 'דנה לוי');
  const conv = await getConv(ctx.env, '972542222222');
  conv.lastUserAt = at('2026-12-14', '09:00'); // she wrote this morning
  await q.run(ctx.env, 'INSERT INTO conversations (phone, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET data = excluded.data', '972542222222', JSON.stringify(conv), ctx.now).catch(() => {});
  const { saveConv } = await import('../src/store.js');
  await saveConv(ctx.env, conv, ctx.now);
  assert.equal(await sendReminders({ ...ctx, now: at('2026-12-14', '11:50') }), 0, 'before noon');
  assert.equal(await sendReminders({ ...ctx, now: at('2026-12-14', '12:00') }), 2);
  assert.equal(sentTo(ctx.env, CUST)[0].template, 'clinic_reminder_v1');
  const b = sentTo(ctx.env, '972542222222')[0];
  assert.deepEqual(b.buttons, [`c:${a2.id}`, `r:${a2.id}`, `x:${a2.id}`]);
  // Booked this evening for tomorrow afternoon (under 20h): she just talked to us, no reminder
  const late = await book({ ...ctx, now: at('2026-12-14', '19:00') }, '2026-12-15', '14:30', 'facial', '972543333333', 'רות אבן');
  assert.equal(await sendReminders({ ...ctx, now: at('2026-12-14', '19:10') }), 0);
  assert.equal(sentTo(ctx.env, '972543333333').length, 0);
  assert.ok((await getAppt(ctx.env, late.id)).remindedAt);
  // Owner, evening: who hasn't confirmed
  await setApptStatus(ctx.env, a1.id, 'confirmed', ctx.now);
  assert.equal(await unconfirmedList({ ...ctx, now: at('2026-12-14', '19:05') }), true);
  const m = sentTo(ctx.env, OWNER).at(-1).text;
  assert.match(m, /דנה לוי/); assert.doesNotMatch(m, /שירה כהן/);
  assert.equal(await unconfirmedList({ ...ctx, now: at('2026-12-14', '19:15') }), false, 'once');
});

test('morning list goes once, at 07:30, with sources', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-10', '10:00') });
  await book(ctx, '2026-12-15', '10:00');
  assert.equal(await morningList({ ...ctx, now: at('2026-12-15', '07:00') }), false);
  assert.equal(await morningList({ ...ctx, now: at('2026-12-15', '07:30') }), true);
  assert.equal(await morningList({ ...ctx, now: at('2026-12-15', '07:40') }), false);
  assert.match(sentTo(ctx.env, OWNER).at(-1).text, /התורים להיום \(1\)/);
});

test('after the visit: counted once, aftercare with a next-session invite, review next day (not after a complaint)', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-10', '10:00') });
  const a = await book(ctx, '2026-12-15', '10:00', 'laser_small', CUST, 'שירה כהן', { notes: 'x' });
  const b = await book(ctx, '2026-12-15', '12:00', 'facial', '972542222222', 'דנה לוי');
  await logEvent(ctx.env, 'handoff', { phone: '972542222222', meta: { kind: 'complaint', urgent: false } }, at('2026-12-15', '13:00'));
  assert.equal(await afterVisits({ ...ctx, now: at('2026-12-15', '11:00') }), 0, 'too soon for tips');
  assert.equal((await getClient(ctx.env, CUST)).visits, 1);
  assert.equal(await afterVisits({ ...ctx, now: at('2026-12-15', '12:30') }), 1);
  assert.equal((await getClient(ctx.env, CUST)).visits, 1, 'counted once');
  const tip = sentTo(ctx.env, CUST).at(-1);
  assert.equal(tip.template, 'clinic_aftercare_v1');
  assert.match(tip.params[2], /הטיפול הבא בסדרה/);
  assert.match((await getConv(ctx.env, CUST)).context, /find_slots/);
  assert.equal(await afterVisits({ ...ctx, now: at('2026-12-15', '15:00') }), 1, 'Dana, 2h after her facial');
  assert.doesNotMatch(sentTo(ctx.env, '972542222222').at(-1).params[2], /סדרה/);
  assert.equal(await afterVisits({ ...ctx, now: at('2026-12-15', '16:00') }), 0);
  // Review: next day from 11:00, only Shira (Dana complained)
  assert.equal(await askReviews({ ...ctx, now: at('2026-12-16', '10:00') }), 0);
  assert.equal(await askReviews({ ...ctx, now: at('2026-12-16', '11:00') }), 1);
  assert.equal(sentTo(ctx.env, CUST).at(-1).template, 'clinic_review_v1');
  assert.equal(await askReviews({ ...ctx, now: at('2026-12-16', '12:00') }), 0);
  // Two weeks later, another visit: no second review request within 180 days
  const c = await book({ ...ctx, now: at('2026-12-20', '10:00') }, '2026-12-28', '10:00');
  await afterVisits({ ...ctx, now: at('2026-12-28', '12:00') });
  assert.equal(await askReviews({ ...ctx, now: at('2026-12-29', '11:00') }), 0);
  void b; void a; void c;
});

test('weekly report and the guarantee count only bookings that stood and happened', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-14', '10:00') });
  const a = await book(ctx, '2026-12-15', '10:00');                                      // happens
  const b = await book(ctx, '2026-12-15', '12:00', 'facial', '972542222222', 'דנה לוי');   // no-show
  const c = await book(ctx, '2026-12-16', '10:00', 'facial', '972543333333', 'רות אבן');   // cancelled
  const d = await book(ctx, '2026-12-22', '10:00', 'laser_small', '972544444444', 'מאיה שם'); // still ahead
  await bookAppointment(ctx, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-17', '10:00'), phone: '972545555555', name: 'ידנית', source: 'owner' });
  await setApptStatus(ctx.env, b.id, 'no_show', ctx.now);
  await cancelAppointment(ctx, c, { by: 'customer' });
  const g = await guarantee({ ...ctx, now: at('2026-12-20', '10:00') });
  assert.equal(g.attended, 1);
  assert.equal(g.upcoming, 1);
  assert.equal(g.value, 380);
  assert.equal(g.met, false);
  // Sunday 20/12 09:00: last week's report, once, with the internal copy to the tech partner
  const r = await weeklyReport({ ...ctx, agency: { ...ctx.agency, copyWeeklyReport: true }, now: at('2026-12-20', '09:05') });
  assert.ok(r);
  assert.equal(r.w.total.n, 2); // a + d (b is a no-show, c cancelled, owner's own not counted)
  assert.match(r.text, /ערבות 30 יום:\* 1\/15/);
  assert.ok(sentTo(ctx.env, TECH).some(m => /עלות AI/.test(m.text)));
  assert.equal(await weeklyReport({ ...ctx, now: at('2026-12-20', '10:05') }), null, 'once a week');
  assert.equal(await weeklyReport({ ...ctx, now: at('2026-12-21', '09:05') }), null, 'only Sundays');
  void a; void d;
});
