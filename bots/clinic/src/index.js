// Cloudflare Worker entry: the Meta webhook (WhatsApp + Instagram), the missed-call hook,
// a health page, and the cron.

import { CLINIC, AGENCY } from './config.js';
import { verifyWebhook, validSignature, incomingMessages, whatsappEchoes, statusFailures, isDual, normKey, safeEqual, dualhookTrusted } from './whatsapp.js';
import { isOwner } from './owner.js';
import { incomingInstagram, instagramEchoes } from './instagram.js';
import { handleMessage } from './handler.js';
import { handleEcho } from './handoff.js';
import { handleMissedCall, callerFrom } from './missedcall.js';
import { campaignDeliveryFailed } from './campaigns.js';
import { runCron } from './cron.js';
import { alreadySeen, q } from './store.js';
import { reportProblem } from './notify.js';
import { checkCalendars } from './gcal.js';

export function makeCtx(env, extra = {}) {
  return { env, clinic: extra.clinic || CLINIC, agency: extra.agency || AGENCY, now: extra.now ?? Date.now(), ...extra };
}

export async function processWebhook(env, payload, extra = {}) {
  const base = makeCtx(env, extra);
  for (const f of statusFailures(payload)) {
    try { await campaignDeliveryFailed(base, f); } catch (e) { console.error(e); }
  }
  for (const echo of [...whatsappEchoes(payload), ...instagramEchoes(payload)]) {
    try { await handleEcho(base, echo); } catch (e) { console.error(e); }
  }
  const msgs = [...incomingMessages(payload), ...incomingInstagram(payload)];
  for (const msg of msgs) {
    if (await alreadySeen(env, msg.id, base.now)) continue;
    const ctx = makeCtx(env, { ...extra, now: extra.now ?? Date.now() });
    if (env.BOT_OFF === '1' && !isOwner(ctx.clinic, msg.from)) continue;
    try { await handleMessage(ctx, msg); }
    catch (e) { await reportProblem(ctx, 'שגיאה בטיפול בהודעה', e.stack || e.message, { customer: msg.from }); }
  }
  return msgs.length;
}

export default {
  async fetch(request, env, execCtx) {
    const url = new URL(request.url);
    if (url.pathname === '/webhook' && request.method === 'GET') return verifyWebhook(url, env);
    if (url.pathname === '/webhook' && request.method === 'POST') {
      const raw = await request.text();
      const sig = request.headers.get('x-hub-signature-256');
      // Dualhook: the secret key is in our webhook address (/webhook?key=...), and the body must be ours.
      const dualKey = normKey(env.DUALHOOK_WEBHOOK_KEY);
      const viaDual = isDual(env) && !!dualKey && safeEqual(normKey(url.searchParams.get('key')), dualKey);
      const ok = viaDual
        || await validSignature(raw, sig, env.WA_APP_SECRET)
        || (env.IG_APP_SECRET && await validSignature(raw, sig, env.IG_APP_SECRET));
      if (!ok) return new Response('bad signature', { status: 401 });
      let payload;
      try { payload = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }
      if (viaDual && !dualhookTrusted(env, payload)) return new Response('wrong account', { status: 403 });
      execCtx.waitUntil(processWebhook(env, payload));
      return new Response('ok');
    }
    if (url.pathname === '/missed-call') {
      if (!env.MISSED_CALL_TOKEN || url.searchParams.get('token') !== env.MISSED_CALL_TOKEN) return new Response('forbidden', { status: 403 });
      let params = Object.fromEntries(url.searchParams);
      if (request.method === 'POST') {
        const ct = request.headers.get('content-type') || '';
        try { params = { ...params, ...(ct.includes('json') ? await request.json() : Object.fromEntries(await request.formData())) }; } catch { /* query only */ }
      }
      const r = await handleMissedCall(makeCtx(env), { from: callerFrom(params), source: params.source || '' });
      return Response.json(r);
    }
    if (url.pathname === '/health') {
      if (!env.HEALTH_TOKEN || url.searchParams.get('token') !== env.HEALTH_TOKEN) return new Response('forbidden', { status: 403 });
      const ctx = makeCtx(env);
      const errors = await q.all(env, 'SELECT ts, kind, detail FROM errors ORDER BY ts DESC LIMIT 20');
      const counts = await q.first(env, `SELECT (SELECT COUNT(*) FROM appointments) AS appts, (SELECT COUNT(*) FROM clients) AS clients, (SELECT COUNT(*) FROM conversations) AS convs`);
      const cal = url.searchParams.get('calendar') === '1' ? await checkCalendars(ctx) : undefined;
      return Response.json({ ok: true, clinic: ctx.clinic.name, off: env.BOT_OFF === '1', counts, calendars: cal, errors });
    }
    return new Response('ok');
  },
  async scheduled(event, env, execCtx) {
    execCtx.waitUntil(runCron(makeCtx(env)));
  },
};
