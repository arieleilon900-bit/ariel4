import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleMessage } from '../src/handler.js';
import { handleEcho } from '../src/handoff.js';
import { sendReminders } from '../src/followups.js';
import { bookAppointment } from '../src/booking.js';
import { serviceById } from '../src/slots.js';
import { getAppt, getConv, q, isOptedOut } from '../src/store.js';
import { makeTestCtx, scriptedClient, toolUse, say, lastToolResult, textMsg, tap, sentTo, at, OWNER, CUST, TECH } from './helpers.js';

const run = (ctx, client, msg, over = {}) => handleMessage({ ...ctx, client, ...over }, msg);

test('a full booking: slots come from code, the booking lands, the owner gets one alert', async () => {
  const ctx = makeTestCtx();
  let offered;
  const client = scriptedClient([
    toolUse('find_slots', { service_id: 'facial', from_day: '2026-12-15', to_day: '2026-12-16', part_of_day: 'morning', weekdays: null, after: null, before: null, provider_id: null }),
    say('יש מחר ב-10:00 או ב-11:00. מה מתאים?', (p) => { offered = lastToolResult(p); }),
  ]);
  await run(ctx, client, textMsg(CUST, 'היי רציתי טיפול פנים מחר בבוקר'));
  assert.equal(offered.service, 'טיפול פנים מעמיק');
  assert.ok(offered.options.length >= 2 && offered.options.every(o => o.start.startsWith('2026-12-1')));
  assert.ok(offered.options.every(o => /^\d{4}-\d\d-\d\dT(0[89]|1[01]):\d\d$/.test(o.start)), 'morning only');
  // The first message also tells the system prompt "today"; the system is cache-stable
  assert.ok(typeof client.calls[0].system === 'string' || Array.isArray(client.calls[0].system));
  assert.match(JSON.stringify(client.calls[0].messages.at(-1)), /היום יום/);

  const pick = offered.options[0].start;
  let booked;
  const client2 = scriptedClient([
    toolUse('book_appointment', { service_id: 'facial', start: pick, full_name: 'שירה', provider_id: null, intake_answers: null, notes: null, phone: null }),
    (p) => { assert.equal(lastToolResult(p).error, 'need_full_name'); return toolUse('book_appointment', { service_id: 'facial', start: pick, full_name: 'שירה כהן', provider_id: null, intake_answers: null, notes: null, phone: null })(); },
    say('קבענו ✓', (p) => { booked = lastToolResult(p); }),
  ]);
  await run({ ...ctx, now: ctx.now + 60e3 }, client2, textMsg(CUST, 'הראשון. שירה'));
  assert.equal(booked.booked, true);
  const a = await getAppt(ctx.env, booked.id);
  assert.equal(a.status, 'booked');
  assert.equal(a.name, 'שירה כהן');
  assert.equal(sentTo(ctx.env, OWNER).filter(m => /תור חדש/.test(m.text)).length, 1);
  assert.deepEqual(sentTo(ctx.env, CUST).map(m => m.text), ['יש מחר ב-10:00 או ב-11:00. מה מתאים?', 'קבענו ✓']);
  const conv = await getConv(ctx.env, CUST);
  assert.equal(conv.name, 'שירה כהן');
  assert.equal(conv.messages.length, 4); // history kept as text only
});

test('laser for a new customer: consultation first, and suitability questions are required', async () => {
  const ctx = makeTestCtx();
  const results = [];
  const grab = (p) => { results.push(lastToolResult(p)); };
  const client = scriptedClient([
    toolUse('book_appointment', { service_id: 'laser_full_body', start: '2026-12-15T10:00', full_name: 'שירה כהן', provider_id: null, intake_answers: null, notes: null, phone: null }),
    (p) => { grab(p); return toolUse('book_appointment', { service_id: 'consult', start: '2026-12-15T10:00', full_name: 'שירה כהן', provider_id: null, intake_answers: null, notes: null, phone: null })(); },
    (p) => { grab(p); return say('שאלות התאמה...')(p); },
  ]);
  await run(ctx, client, textMsg(CUST, 'רוצה לייזר רגליים מלאות מחר ב-10'));
  assert.equal(results[0].error, 'needs_first_visit');
  assert.equal(results[1].booked, true); // the consultation itself has no questions
  // Legs (no consult needed) without the suitability answers: refused with the questions
  const c2 = scriptedClient([
    toolUse('book_appointment', { service_id: 'laser_full_legs', start: '2026-12-16T10:00', full_name: 'שירה כהן', provider_id: null, intake_answers: null, notes: null, phone: null }),
    (p) => { results.push(lastToolResult(p)); return toolUse('book_appointment', { service_id: 'laser_full_legs', start: '2026-12-16T10:00', full_name: 'שירה כהן', provider_id: null, intake_answers: 'לא בהריון, בלי רואקוטן, בלי שמש', notes: null, phone: null })(); },
    (p) => { results.push(lastToolResult(p)); return say('נקבע')(p); },
  ]);
  await run({ ...ctx, now: ctx.now + 1000 }, c2, textMsg(CUST, 'וגם רגליים ברביעי ב-10'));
  assert.equal(results[2].error, 'intake_required');
  assert.equal(results[2].questions.length, 3);
  assert.equal(results[3].booked, true);
  const a = await getAppt(ctx.env, results[3].id);
  assert.match(a.notes, /רואקוטן/);
});

test('"הסר" is handled in code: no AI call, opted out, a confirmation', async () => {
  const ctx = makeTestCtx();
  const client = scriptedClient([]);
  await run(ctx, client, textMsg(CUST, 'הסר'));
  assert.equal(client.calls.length, 0);
  assert.equal(await isOptedOut(ctx.env, CUST), true);
  assert.match(sentTo(ctx.env, CUST)[0].text, /הוסרת/);
  // A sentence that merely contains the word goes to the AI
  const c2 = scriptedClient([say('בטח')]);
  await run({ ...ctx, now: ctx.now + 1000 }, c2, textMsg(CUST, 'איך מסירים שיער מהשפה?'));
  assert.equal(c2.calls.length, 1);
});

test('reminder buttons: confirm, then cancel asks again, then really cancels and tells the owner', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-10', '10:00') });
  const { appt } = await bookAppointment(ctx, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-15', '10:00'), phone: CUST, name: 'שירה כהן' });
  const t = { ...ctx, now: at('2026-12-14', '12:05') };
  assert.equal(await sendReminders(t), 1);
  assert.equal(await sendReminders(t), 0, 'once');
  const rem = sentTo(ctx.env, CUST).at(-1);
  assert.equal(rem.template, 'clinic_reminder_v1'); // she never wrote: outside the 24h window
  assert.deepEqual(rem.payloads, [`c:${appt.id}`, `r:${appt.id}`, `x:${appt.id}`]);

  const none = scriptedClient([]);
  await run(t, none, tap(CUST, `c:${appt.id}`, 'אישור הגעה ✅'));
  assert.equal((await getAppt(ctx.env, appt.id)).status, 'confirmed');
  assert.match(sentTo(ctx.env, CUST).at(-1).text, /מחכות לך/);

  await run({ ...t, now: t.now + 60e3 }, none, tap(CUST, `x:${appt.id}`, 'ביטול התור'));
  assert.deepEqual(sentTo(ctx.env, CUST).at(-1).buttons, [`xx:${appt.id}`, `r:${appt.id}`, `k:${appt.id}`]);
  assert.equal((await getAppt(ctx.env, appt.id)).status, 'confirmed', 'not cancelled yet');

  await run({ ...t, now: t.now + 120e3 }, none, tap(CUST, `xx:${appt.id}`, 'כן, לבטל'));
  assert.equal((await getAppt(ctx.env, appt.id)).status, 'cancelled');
  assert.match(sentTo(ctx.env, CUST).at(-1).text, /ביטלתי/);
  assert.match(sentTo(ctx.env, CUST).at(-1).text, /דמי ביטול|חיוב|ביטול מאוחר|24/); // < 24h: the policy is shown
  assert.ok(sentTo(ctx.env, OWNER).some(m => /ביטול תור/.test(m.text) && /מאוחר/.test(m.text)));
  // A stale button later does nothing harmful
  await run({ ...t, now: t.now + 180e3 }, none, tap(CUST, `c:${appt.id}`, 'אישור הגעה ✅'));
  assert.match(sentTo(ctx.env, CUST).at(-1).text, /כבר בוטל/);
  assert.equal(none.calls.length, 0);
  // Someone else's appointment id: ignored by the button code, goes to the AI
  const other = scriptedClient([say('במה אפשר לעזור?')]);
  await run({ ...t, now: t.now + 240e3 }, other, tap('972549999999', `xx:${appt.id}`, 'כן, לבטל'));
  assert.equal(other.calls.length, 1);
});

test('"change time" button: the AI gets the context and moves the appointment', async () => {
  const ctx = makeTestCtx({ now: at('2026-12-10', '10:00') });
  const { appt } = await bookAppointment(ctx, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-15', '10:00'), phone: CUST, name: 'שירה כהן' });
  let moved;
  const client = scriptedClient([
    (p) => { assert.match(JSON.stringify(p.messages.at(-1)), new RegExp(`שינוי מועד.*${appt.id}`)); return say('לאיזה יום?')(p); },
    toolUse('reschedule_appointment', { appointment_id: appt.id, new_start: '2026-12-16T12:00' }),
    say('הוזז ✓', (p) => { moved = lastToolResult(p); }),
  ]);
  const t = { ...ctx, now: at('2026-12-14', '12:05') };
  await run(t, client, tap(CUST, `r:${appt.id}`, 'שינוי מועד'));
  await run({ ...t, now: t.now + 60e3 }, client, textMsg(CUST, 'רביעי ב-12'));
  assert.equal(moved.moved, true);
  assert.equal((await getAppt(ctx.env, appt.id)).status, 'cancelled');
  assert.equal((await getAppt(ctx.env, moved.id)).status, 'booked');
  assert.ok(sentTo(ctx.env, OWNER).some(m => /תור הוזז/.test(m.text)));
});

test('when the owner answers herself, the bot goes quiet in that chat', async () => {
  const ctx = makeTestCtx();
  await handleEcho(ctx, { to: CUST, text: 'היי שירה, זו מיכל, אני מטפלת בזה' });
  const client = scriptedClient([]);
  await run({ ...ctx, now: ctx.now + 60e3 }, client, textMsg(CUST, 'תודה!'));
  assert.equal(client.calls.length, 0);
  assert.equal(sentTo(ctx.env, CUST).length, 0);
  // 13 hours later the bot is back
  const c2 = scriptedClient([say('היי!')]);
  await run({ ...ctx, now: ctx.now + 13 * 3600e3 }, c2, textMsg(CUST, 'שאלה נוספת'));
  assert.equal(c2.calls.length, 1);
  assert.match(JSON.stringify(c2.calls[0].messages), /ענתה בעצמה/);
});

test('when the AI is down: the customer gets a polite reply, the owner and tech are told', async () => {
  const ctx = makeTestCtx();
  const broken = { messages: { create: async () => { throw Object.assign(new Error('overloaded'), { status: 529 }); } } };
  await run(ctx, broken, textMsg(CUST, 'היי'));
  assert.match(sentTo(ctx.env, CUST)[0].text, /אחזור אלייך/);
  assert.ok(sentTo(ctx.env, OWNER).some(m => /לא הצלחתי לענות/.test(m.text)));
  assert.ok(sentTo(ctx.env, TECH).length >= 1);
});

test('medical question → notify_owner, urgent, with a wa.me link', async () => {
  const ctx = makeTestCtx();
  const client = scriptedClient([
    toolUse('notify_owner', { kind: 'medical', urgent: true, summary: 'אדמומיות ושלפוחית אחרי לייזר אתמול', full_name: null, phone: null }),
    say('העברתי למיכל, היא תחזור אלייך בהקדם.'),
  ]);
  await run(ctx, client, textMsg(CUST, 'יש לי שלפוחית אחרי הלייזר'));
  const m = sentTo(ctx.env, OWNER).at(-1).text;
  assert.match(m, /דחוף/); assert.match(m, /wa\.me\/972541111111/);
});

test('owner commands: today list, block, confirm a pending request, help', async () => {
  const ctx = makeTestCtx();
  const none = scriptedClient([]);
  const own = (text, dt = 0) => run({ ...ctx, now: ctx.now + dt }, none, textMsg(OWNER, text));
  await bookAppointment(ctx, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-14', '12:00'), phone: CUST, name: 'שירה כהן' });
  await own('היום');
  assert.match(sentTo(ctx.env, OWNER).at(-1).text, /שירה כהן/);
  await own('חסום 15/12 14:30-16:00 קורס', 1000);
  assert.match(sentTo(ctx.env, OWNER).at(-1).text, /חסמתי/);
  const blocks = await q.all(ctx.env, 'SELECT * FROM blocks');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].start_ms, at('2026-12-15', '14:30'));
  await own('מה נשמע', 2000);
  assert.match(sentTo(ctx.env, OWNER).at(-1).text, /מה אפשר לכתוב לי/);
  // request mode → אשר
  const req = { ...ctx, clinic: { ...ctx.clinic, booking: { ...ctx.clinic.booking, mode: 'request' } } };
  const { appt } = await bookAppointment(req, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-16', '10:00'), phone: '972542222222', name: 'דנה לוי' });
  await own(`אשר ${appt.id.toLowerCase()}`, 3000);
  assert.equal((await getAppt(ctx.env, appt.id)).status, 'booked');
  assert.ok(sentTo(ctx.env, '972542222222').length === 1);
  assert.equal(none.calls.length, 0);
  // "בדיקה ..." lets the owner try the bot as a customer
  const c2 = scriptedClient([say('היי!')]);
  await run({ ...ctx, now: ctx.now + 4000 }, c2, textMsg(OWNER, 'בדיקה כמה עולה לייזר?'));
  assert.equal(c2.calls.length, 1);
});

test('while the AI is down: one polite reply and one owner alert, not one per message', async () => {
  const ctx = makeTestCtx();
  const broken = { messages: { create: async () => { throw Object.assign(new Error('overloaded'), { status: 529 }); } } };
  for (let i = 0; i < 4; i++) await run({ ...ctx, now: ctx.now + i * 60e3 }, broken, textMsg(CUST, 'הודעה ' + i));
  assert.equal(sentTo(ctx.env, CUST).length, 1);
  assert.equal(sentTo(ctx.env, OWNER).length, 1);
  assert.equal(sentTo(ctx.env, TECH).length, 1);
  // and the history keeps every message, so when the AI is back it answers in context
  const ok = scriptedClient([say('סליחה על העיכוב! ...', (p) => assert.match(JSON.stringify(p.messages), /הודעה 3/))]);
  await run({ ...ctx, now: ctx.now + 40 * 60e3 }, ok, textMsg(CUST, 'הלו?'));
  assert.equal(sentTo(ctx.env, CUST).length, 2);
});

test('waitlist from chat: the same first-time rules as booking', async () => {
  const ctx = makeTestCtx();
  const results = [];
  const client = scriptedClient([
    toolUse('join_waitlist', { service_id: 'laser_full_body', from_day: null, to_day: null, part_of_day: 'any', provider_id: null, full_name: 'שירה כהן', intake_answers: null }),
    (p) => { results.push(lastToolResult(p)); return toolUse('join_waitlist', { service_id: 'laser_small', from_day: null, to_day: null, part_of_day: 'any', provider_id: null, full_name: 'שירה כהן', intake_answers: null })(); },
    (p) => { results.push(lastToolResult(p)); return toolUse('join_waitlist', { service_id: 'laser_small', from_day: null, to_day: null, part_of_day: 'any', provider_id: null, full_name: 'שירה כהן', intake_answers: 'לא, לא, לא' })(); },
    (p) => { results.push(lastToolResult(p)); return say('רשמתי')(p); },
  ]);
  await run(ctx, client, textMsg(CUST, 'תרשמו אותי להמתנה'));
  assert.deepEqual(results.map(r => r.error || 'ok'), ['needs_first_visit', 'intake_required', 'ok']);
  const w = await q.first(ctx.env, 'SELECT * FROM waitlist');
  assert.equal(w.notes, 'לא, לא, לא');
});
