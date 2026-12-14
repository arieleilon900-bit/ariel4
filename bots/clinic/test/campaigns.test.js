import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeXlsx } from './xlsx.js';
import { importFile, parseAnyDate, mapColumns } from '../src/importer.js';
import { readSheet } from '../src/sheet.js';
import { buildWinbackDraft, startCampaign, campaignTick, campaignStats, campaignDeliveryFailed, recallTick, winbackAudience } from '../src/campaigns.js';
import { bookAppointment } from '../src/booking.js';
import { handleMessage } from '../src/handler.js';
import { serviceById } from '../src/slots.js';
import { getClient, q, importClients, getAppt } from '../src/store.js';
import { makeTestCtx, testClinic, scriptedClient, toolUse, say, lastToolResult, tap, textMsg, sentTo, at, OWNER, CUST } from './helpers.js';

const HEAD = ['שם פרטי', 'שם משפחה', 'נייד', 'תאריך לידה', 'תאריך ביקור אחרון', 'טיפול אחרון', 'מאשר דיוור'];
const ROWS = [
  ['רונית', 'לוי', '054-1234567', '01/01/1990', '10/03/2026', 'לייזר רגליים', 'כן'],
  ['רונית', 'לוי', '0541234567', '01/01/1990', '02/02/2025', 'טיפול פנים', 'כן'], // same person, older visit
  ['מאיה', 'כץ', '052-111-2222', '', '20/11/2026', 'טיפול פנים', 'כן'],          // was here last month
  ['משרד', '', '03-1234567', '', '01/01/2026', '', ''],                           // landline
  ['שגוי', '', 'abc', '', '', '', ''],
  ['נועה', 'בר', '0503334444', '', '2022-01-01', 'פנים', 'כן'],                   // too long ago (>36 months)
  ['דנה', 'אור', 541112223, '', '', '', 'כן'],                                     // Excel dropped the 0, no date
  ['טל', 'גל', '0549998888', '', '01/01/2026', 'בית שחי', 'לא'],                  // no consent
  ['מיכל', 'הבעלים', '0500000001', '', '01/06/2025', 'פנים', 'כן'],               // the owner herself
  ['שירה', 'כהן', '0541111111', '', '01/05/2025', 'פנים', 'כן'],                   // has a future booking
];

async function seed(ctx) {
  const st = await importFile(ctx, makeXlsx([HEAD, ...ROWS]), 'לקוחות.xlsx', '');
  await bookAppointment(ctx, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-20', '10:00'), phone: CUST, name: 'שירה כהן' });
  return st;
}

test('dates and headers: Israeli formats, Excel serials, typos in the future, birth-date column ignored', () => {
  assert.equal(parseAnyDate('5/3/2025'), '2025-03-05');
  assert.equal(parseAnyDate('05.03.25'), '2025-03-05');
  assert.equal(parseAnyDate(45721), '2025-03-05');
  assert.equal(parseAnyDate('2025-03-05 10:00'), '2025-03-05');
  assert.equal(parseAnyDate('3/25/2025'), '2025-03-25');
  assert.equal(parseAnyDate('01/01/2030', '2026-12-14'), null);
  assert.equal(parseAnyDate('hello'), null);
  const { map } = mapColumns([HEAD]);
  assert.equal(map.date, 4);
  assert.equal(map.phone, 2);
  assert.equal(map.first, 0);
});

test('import from a real xlsx: merged, cleaned, consent respected', async () => {
  const ctx = makeTestCtx();
  const st = await seed(ctx);
  assert.equal(st.merged, 1);
  assert.equal(st.landline, 1);
  assert.equal(st.badPhone, 1);
  assert.equal(st.optedOut, 1);
  const r = await getClient(ctx.env, '972541234567');
  assert.equal(r.name, 'רונית לוי');
  assert.equal(r.last_visit, '2026-03-10');
  assert.match(r.last_service, /רגליים/);
  assert.equal(r.visits, 2);
  assert.ok(await getClient(ctx.env, '972541112223'), 'a number that lost its leading 0 is fixed');
  // Re-importing never undoes an opt-out
  await q.run(ctx.env, 'UPDATE clients SET opted_out = 1 WHERE phone = ?', '972541234567');
  await importFile(ctx, makeXlsx([HEAD, ...ROWS]), 'again.xlsx', '');
  assert.equal((await getClient(ctx.env, '972541234567')).opted_out, 1);
});

test('CSV in Hebrew with a semicolon, and a windows-1255 file', async () => {
  const csv = 'שם;טלפון;תאריך ביקור אחרון\r\n"כהן, רות";054-7654321;1.2.2026\r\n';
  const rows = await readSheet(new TextEncoder().encode('﻿' + csv), 'a.csv');
  assert.deepEqual(rows[1], ['כהן, רות', '054-7654321', '1.2.2026']);
  // "שם" in windows-1255: ש=0xF9 ם=0xED
  const w = new Uint8Array([0xf9, 0xed, 0x2c, 0x70, 0x68, 0x6f, 0x6e, 0x65, 0x0a, 0xf9, 0x2c, 0x30, 0x35, 0x34, 0x31, 0x0a]);
  const r2 = await readSheet(w, 'b.csv');
  assert.equal(r2[0][0], 'שם');
  await assert.rejects(readSheet(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'old.xls'), /old_xls/);
});

test('win-back: the right audience, lawyer gate, waves, a reply that books, attribution', async () => {
  const ctx = makeTestCtx();
  await seed(ctx);
  const aud = (await winbackAudience(ctx)).map(c => c.phone).sort();
  assert.deepEqual(aud, ['972541112223', '972541234567']);
  const d = await buildWinbackDraft(ctx);
  assert.equal(d.total, 2);
  assert.match(d.sample, /9 חודשים|תשעה חודשים/);
  assert.match(d.sample, /הסר/);

  const noLaw = { ...ctx, clinic: testClinic({ winback: { ...ctx.clinic.winback, legalApproved: false } }) };
  assert.equal((await startCampaign(noLaw)).error, 'legal');
  assert.ok((await startCampaign(ctx)).ok);

  // Saturday: nothing. Monday 08:00: nothing (window 10-19). Monday 10:00: both.
  assert.equal(await campaignTick({ ...ctx, now: at('2026-12-19', '12:00') }), 0);
  assert.equal(await campaignTick({ ...ctx, now: at('2026-12-14', '08:00') }), 0);
  assert.equal(await campaignTick(ctx), 2);
  const m = sentTo(ctx.env, '972541234567')[0];
  assert.equal(m.template, 'clinic_winback_v1');
  assert.deepEqual(m.payloads, ['w:y', 'w:n', 'w:stop']);
  assert.equal(sentTo(ctx.env, '972541112223')[0].template, 'clinic_winback_generic_v1');
  // Next tick: nothing left → done, the owner gets the summary
  assert.equal(await campaignTick({ ...ctx, now: ctx.now + 600e3 }), 0);
  assert.ok(sentTo(ctx.env, OWNER).some(x => /הסתיים/.test(x.text)));

  // Ronit taps "yes" a day later; the AI sees the campaign note and books
  let res;
  const client = scriptedClient([
    (p) => { assert.match(JSON.stringify(p.messages.at(-1)), /להחזרת לקוחות/); return toolUse('book_appointment', { service_id: 'facial', start: '2026-12-16T10:00', full_name: 'רונית לוי', provider_id: null, intake_answers: null, notes: null, phone: null })(); },
    say('נקבע!', (p) => { res = lastToolResult(p); }),
  ]);
  await handleMessage({ ...ctx, now: ctx.now + 86400e3, client }, tap('972541234567', 'w:y', 'כן, אשמח'));
  assert.equal(res.booked, true);
  const a = await getAppt(ctx.env, res.id);
  assert.equal(a.source, 'winback');
  const st = await campaignStats(ctx, d.id);
  assert.equal(st.sent, 2); assert.equal(st.replied, 1); assert.equal(st.liveBookings, 1);
  assert.ok(st.value > 0);
  // Dana taps "remove": opted out, no AI
  const none = scriptedClient([]);
  await handleMessage({ ...ctx, now: ctx.now + 86400e3, client: none }, tap('972541112223', 'w:stop', 'הסירו אותי'));
  assert.equal((await getClient(ctx.env, '972541112223')).opted_out, 1);
  assert.equal((await campaignStats(ctx, d.id)).optouts, 1);
  // The next draft won't include anyone who already got one (cooldown) or opted out
  assert.equal((await buildWinbackDraft({ ...ctx, now: ctx.now + 2 * 86400e3 })).error, 'empty');
});

function bulk(n, prefix = '97254') {
  return Array.from({ length: n }, (_, i) => ({ phone: `${prefix}${String(2000000 + i)}`, name: `לקוחה ${i}`, lastVisit: '2026-01-01', lastService: 'טיפול פנים מעמיק', visits: 1, optedOut: false }));
}

test('waves: per-hour cap, day-1 ramp-up, then more the next day', async () => {
  const ctx = makeTestCtx();
  await importClients(ctx.env, bulk(70), ctx.now);
  await buildWinbackDraft(ctx);
  await startCampaign(ctx);
  assert.equal(await campaignTick(ctx), 25);                                      // per hour
  assert.equal(await campaignTick({ ...ctx, now: ctx.now + 20 * 60e3 }), 0);
  assert.equal(await campaignTick({ ...ctx, now: ctx.now + 61 * 60e3 }), 5);       // day-1 cap 30
  assert.equal(await campaignTick({ ...ctx, now: ctx.now + 3 * 3600e3 }), 0);
  const tue = at('2026-12-15', '10:00');
  assert.equal(await campaignTick({ ...ctx, now: tue }), 25);
  assert.equal(await campaignTick({ ...ctx, now: tue + 61 * 60e3 }), 15);          // 70 total
});

test('auto-pause: too many opt-outs, and a Meta quality error', async () => {
  const ctx = makeTestCtx({ clinic: testClinic({ winback: { ...testClinic().winback, perHour: 100, rampUp: [100] } }) });
  await importClients(ctx.env, bulk(60), ctx.now);
  const d = await buildWinbackDraft(ctx);
  await startCampaign(ctx);
  ctx.clinic.winback.dailyCap = 45;
  ctx.clinic.winback.rampUp = [45];
  assert.equal(await campaignTick(ctx), 45);
  await q.run(ctx.env, `UPDATE campaign_sends SET opted_out = 1 WHERE rowid IN (SELECT rowid FROM campaign_sends WHERE campaign_id = ? AND status = 'sent' LIMIT 5)`, d.id);
  ctx.clinic.winback.dailyCap = 120; ctx.clinic.winback.rampUp = [120];
  assert.equal(await campaignTick({ ...ctx, now: ctx.now + 2 * 3600e3 }), 0);
  const camp = await q.first(ctx.env, 'SELECT * FROM campaigns WHERE id = ?', d.id);
  assert.equal(camp.status, 'paused');
  assert.match(sentTo(ctx.env, OWNER).at(-1).text, /עצרתי/);

  // A late "failed" from Meta with a stop code pauses a running campaign
  const ctx2 = makeTestCtx();
  await importClients(ctx2.env, bulk(3), ctx2.now);
  const d2 = await buildWinbackDraft(ctx2);
  await startCampaign(ctx2);
  await campaignTick(ctx2);
  await q.run(ctx2.env, `UPDATE campaigns SET status = 'running' WHERE id = ?`, d2.id);
  await q.run(ctx2.env, `UPDATE campaign_sends SET msg_id = 'wamid.1' WHERE campaign_id = ? AND phone = ?`, d2.id, '972542000000');
  assert.equal(await campaignDeliveryFailed(ctx2, { id: 'wamid.1', code: 131048, title: 'spam rate limit' }), true);
  assert.equal((await q.first(ctx2.env, 'SELECT status FROM campaigns WHERE id = ?', d2.id)).status, 'paused');
});

test('recall: "time for your next treatment" goes once, to the right people', async () => {
  const ctx = makeTestCtx();
  const svc = ctx.clinic.services.find(s => s.recallDays || s.series?.everyDays);
  assert.ok(svc, 'a service with recall');
  const every = svc.series?.everyDays || svc.recallDays;
  const day = (n) => new Date(ctx.now - n * 86400e3).toISOString().slice(0, 10);
  await importClients(ctx.env, [
    { phone: '972543000001', name: 'יעל', lastVisit: day(every + 3), lastService: svc.name, visits: 3, optedOut: false },
    { phone: '972543000002', name: 'גלי', lastVisit: day(every - 10), lastService: svc.name, visits: 3, optedOut: false }, // not yet
    { phone: '972543000003', name: 'רוני', lastVisit: day(every + 3), lastService: svc.name, visits: 3, optedOut: true },
  ], ctx.now);
  assert.equal(await recallTick(ctx), 1);
  assert.equal(sentTo(ctx.env, '972543000001')[0].template, 'clinic_recall_v1');
  assert.equal(await recallTick({ ...ctx, now: ctx.now + 86400e3 }), 0, 'not twice');
});
