import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { processWebhook } from '../src/index.js';
import { handleMissedCall, flushQueuedMissedCalls } from '../src/missedcall.js';
import { handleMessage } from '../src/handler.js';
import { fakeD1, makeTestCtx, testClinic, scriptedClient, say, textMsg, sentTo, at, OWNER, CUST } from './helpers.js';

const waBody = (msgs, extra = {}) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'WABA1', changes: [{ value: { metadata: { phone_number_id: 'PN1' }, contacts: [{ wa_id: CUST, profile: { name: 'שירה' } }], messages: msgs, ...extra } }] }],
});
const execCtx = () => { const p = []; return { waitUntil: (x) => p.push(x), done: () => Promise.all(p) }; };

async function sign(raw, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw));
  return 'sha256=' + [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

test('webhook security: Meta signature, Dualhook key + our account only', async () => {
  const env = { DB: fakeD1(), OUTBOX: [], WA_APP_SECRET: 's3cret', BOT_OFF: '1' };
  const raw = JSON.stringify(waBody([]));
  const post = (url, headers = {}, body = raw) => worker.fetch(new Request(url, { method: 'POST', body, headers }), env, execCtx());
  assert.equal((await post('https://x/webhook')).status, 401);
  assert.equal((await post('https://x/webhook', { 'x-hub-signature-256': await sign(raw, 'wrong') })).status, 401);
  assert.equal((await post('https://x/webhook', { 'x-hub-signature-256': await sign(raw, 's3cret') })).status, 200);

  const dual = { DB: fakeD1(), OUTBOX: [], WA_PROVIDER: 'dualhook', DUALHOOK_WEBHOOK_KEY: 'Blue Moon 42', WABA_ID: 'WABA1', WA_PHONE_NUMBER_ID: 'PN1', BOT_OFF: '1' };
  const dpost = (url, body = raw) => worker.fetch(new Request(url, { method: 'POST', body }), dual, execCtx());
  assert.equal((await dpost('https://x/webhook?key=bluemoon42')).status, 200);
  assert.equal((await dpost('https://x/webhook?key=bluemoon43')).status, 401);
  const foreign = JSON.stringify({ ...waBody([]), entry: [{ id: 'OTHER', changes: [] }] });
  assert.equal((await dpost('https://x/webhook?key=bluemoon42', foreign)).status, 403);
  const v = await worker.fetch(new Request('https://x/webhook?hub.mode=subscribe&hub.verify_token=BLUEMOON42&hub.challenge=777'), dual, execCtx());
  assert.equal(await v.text(), '777');
  const bad = await worker.fetch(new Request('https://x/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=777'), dual, execCtx());
  assert.equal(bad.status, 403);
});

test('the same message delivered twice is answered once; BOT_OFF still lets the owner in', async () => {
  const env = { DB: fakeD1(), OUTBOX: [] };
  const client = scriptedClient([say('היי שירה!')]);
  const body = waBody([{ id: 'wamid.A', from: CUST, type: 'text', text: { body: 'היי' } }]);
  const extra = { clinic: testClinic(), client, now: at('2026-12-14', '10:00') };
  await processWebhook(env, body, extra);
  await processWebhook(env, body, extra);
  assert.equal(sentTo(env, CUST).length, 1);
  const off = { ...env, BOT_OFF: '1' };
  await processWebhook(off, waBody([{ id: 'wamid.B', from: CUST, type: 'text', text: { body: 'עוד' } }]), extra);
  assert.equal(sentTo(env, CUST).length, 1);
  await processWebhook(off, waBody([{ id: 'wamid.C', from: OWNER, type: 'text', text: { body: 'עזרה' } }]), extra);
  assert.match(sentTo(env, OWNER).at(-1).text, /מה אפשר לכתוב לי/);
});

test('button taps from templates and interactive replies are parsed with their payloads', async () => {
  const { incomingMessages } = await import('../src/whatsapp.js');
  const [a, b] = incomingMessages(waBody([
    { id: '1', from: CUST, type: 'button', button: { payload: 'c:ABC', text: 'אישור הגעה' } },
    { id: '2', from: CUST, type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'xx:ABC', title: 'כן, לבטל' } } },
  ]));
  assert.equal(a.payload, 'c:ABC'); assert.equal(a.text, 'אישור הגעה');
  assert.equal(b.payload, 'xx:ABC'); assert.equal(b.name, 'שירה');
});

test('missed call → WhatsApp: mobiles only, once a day, queued at night, and the AI knows', async () => {
  const clinic = testClinic({ missedCall: { enabled: true, cooldownHours: 24 } });
  const ctx = makeTestCtx({ clinic });
  assert.equal((await handleMissedCall(ctx, { from: '' })).reason, 'hidden_number');
  assert.equal((await handleMissedCall(ctx, { from: '03-1234567' })).reason, 'not_mobile');
  assert.equal((await handleMissedCall(ctx, { from: '0500000001' })).reason, 'staff');
  assert.equal((await handleMissedCall(ctx, { from: '054-1111111' })).status, 'sent');
  assert.equal(sentTo(ctx.env, CUST)[0].template, 'clinic_missed_call_v1');
  assert.equal((await handleMissedCall({ ...ctx, now: ctx.now + 3600e3 * 2 }, { from: '+972541111111' })).reason, 'cooldown');
  // She writes back: the AI is told not to apologize again, and the booking source is missed_call
  const client = scriptedClient([say('היי! במה אפשר לעזור?', (p) => assert.match(JSON.stringify(p.messages.at(-1)), /התקשרה לקליניקה/))]);
  await handleMessage({ ...ctx, now: ctx.now + 600e3, client }, textMsg(CUST, 'היי התקשרתי'));
  // At night: queued, sent in the morning unless she wrote first
  const night = { ...ctx, now: at('2026-12-14', '23:30') };
  assert.equal((await handleMissedCall(night, { from: '0542222222' })).status, 'queued');
  assert.equal((await handleMissedCall(night, { from: '0543333333' })).status, 'queued');
  const c2 = scriptedClient([say('בוקר טוב')]);
  await handleMessage({ ...ctx, now: at('2026-12-15', '06:00'), client: c2 }, textMsg('972543333333', 'שלום'));
  assert.equal(await flushQueuedMissedCalls({ ...ctx, now: at('2026-12-15', '08:10') }), 1);
  assert.equal(sentTo(ctx.env, '972542222222').length, 1);
  assert.equal(sentTo(ctx.env, '972543333333').filter(m => m.template).length, 0);
  // The endpoint needs its token
  const env = { ...ctx.env, MISSED_CALL_TOKEN: 'tok' };
  assert.equal((await worker.fetch(new Request('https://x/missed-call?token=bad&from=0541'), env, execCtx())).status, 403);
});
