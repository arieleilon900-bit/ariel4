import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCron } from '../src/cron.js';
import { bookAppointment } from '../src/booking.js';
import { serviceById } from '../src/slots.js';
import { importClients, q } from '../src/store.js';
import { buildWinbackDraft, startCampaign } from '../src/campaigns.js';
import { joinWaitlist } from '../src/waitlist.js';
import { israelParts } from '../src/time.js';
import { makeTestCtx, testClinic, sentTo, at, OWNER } from './helpers.js';

test('a full week of the cron every 10 minutes: no errors, nothing twice, nothing at night or on Shabbat', async () => {
  const clinic = testClinic({ missedCall: { enabled: true } });
  const ctx = makeTestCtx({ clinic, now: at('2026-12-12', '20:00') }); // Saturday night
  const svc = (id) => serviceById(clinic, id);
  const people = Array.from({ length: 12 }, (_, i) => `97254${3000000 + i}`);
  const slots = [['2026-12-14', '10:00', 'facial'], ['2026-12-14', '15:00', 'laser_small'], ['2026-12-15', '11:00', 'laser_full_legs'],
    ['2026-12-16', '09:00', 'facial'], ['2026-12-17', '17:00', 'laser_small'], ['2026-12-18', '09:00', 'facial'], ['2026-12-20', '10:00', 'facial']];
  for (let i = 0; i < slots.length; i++) {
    const [d, t, s] = slots[i];
    const r = await bookAppointment(ctx, { service: svc(s), start: at(d, t), phone: people[i], name: `לקוחה ${i} כהן` });
    assert.ok(r.appt, `booked ${d} ${t}`);
  }
  await importClients(ctx.env, Array.from({ length: 80 }, (_, i) => ({ phone: `97252${4000000 + i}`, name: `ותיקה ${i}`, lastVisit: '2026-02-01', lastService: 'טיפול פנים מעמיק', visits: 2, optedOut: false })), ctx.now);
  await buildWinbackDraft(ctx);
  await startCampaign(ctx);
  await joinWaitlist(ctx, { phone: people[11], name: 'ממתינה', serviceId: 'facial', partOfDay: 'any' });

  const stamps = [];
  for (let t = ctx.now; t < at('2026-12-20', '23:00'); t += 10 * 60e3) {
    const before = ctx.env.OUTBOX.length;
    const done = await runCron({ ...ctx, now: t });
    for (const [k, v] of Object.entries(done)) assert.notEqual(v, 'error', `${k} failed at ${new Date(t).toISOString()}`);
    for (const m of ctx.env.OUTBOX.slice(before)) stamps.push({ ...m, at: t });
  }
  const errors = await q.all(ctx.env, 'SELECT * FROM errors');
  assert.deepEqual(errors, []);

  // Customers: nothing at night, nothing on Shabbat
  const toCustomers = stamps.filter(m => m.to !== OWNER);
  for (const m of toCustomers) {
    const p = israelParts(m.at);
    assert.ok(p.dow !== 6, `sent on Shabbat to ${m.to}`);
    assert.ok(p.hour >= 9 && p.hour < 21, `sent at ${p.time} to ${m.to}`);
    if (p.dow === 5) assert.ok(p.hour < 14, 'Friday afternoon');
  }
  // One reminder per appointment, one win-back per person
  const rem = toCustomers.filter(m => m.template === 'clinic_reminder_v1');
  assert.equal(new Set(rem.map(m => m.payloads[0])).size, rem.length);
  assert.ok(rem.length >= 5, `reminders: ${rem.length}`);
  const wb = toCustomers.filter(m => /winback/.test(m.template || ''));
  assert.equal(new Set(wb.map(m => m.to)).size, wb.length);
  assert.equal(wb.length, 80, 'the whole list within the week');
  // Owner: one morning list per working day with appointments, one weekly report
  const owner = stamps.filter(m => m.to === OWNER);
  const mornings = owner.filter(m => /בוקר טוב/.test(m.text));
  assert.equal(new Set(mornings.map(m => israelParts(m.at).date)).size, mornings.length);
  const reports = owner.filter(m => /📊/.test(m.text));
  assert.deepEqual(reports.map(m => israelParts(m.at).date), ['2026-12-13', '2026-12-20']); // two Sundays, once each
});
