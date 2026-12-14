// WhatsApp Cloud API (direct from Meta, or through a BSP like Dualhook that keeps the same
// shape): webhook verification, signature check, parsing, sending text, buttons, templates.
// Env: WA_PHONE_NUMBER_ID, WA_VERIFY_TOKEN, and either
//   Meta direct: WA_TOKEN, WA_APP_SECRET (optional WA_GRAPH_URL), or
//   Dualhook (WA_PROVIDER=dualhook, the agency's official route): DUALHOOK_API_KEY,
//   DUALHOOK_WEBHOOK_KEY, WABA_ID. Meta delivers the webhook to us signed with Dualhook's
//   secret, so the proof is the key in our webhook address plus our own account ids.

import { isInstagram, sendInstagramText, sendInstagramImage } from './instagram.js';

export const DUAL = 'https://api.dualhook.com/v25.0';
export const isDual = (env) => env.WA_PROVIDER === 'dualhook';
const graph = (env) => (isDual(env) ? DUAL : env.WA_GRAPH_URL || 'https://graph.facebook.com/v21.0');
const auth = (env) => ({ authorization: `Bearer ${isDual(env) ? env.DUALHOOK_API_KEY : env.WA_TOKEN}` });

// The secret word is typed by people: no spaces, any case.
export const normKey = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
export function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Dualhook: the body must belong to our WhatsApp account and our number.
export function dualhookTrusted(env, body) {
  if (body?.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) return false;
  return body.entry.every((e) => (!env.WABA_ID || String(e.id) === String(env.WABA_ID))
    && (e.changes || []).every((c) => {
      const pid = c.value?.metadata?.phone_number_id;
      return !pid || !env.WA_PHONE_NUMBER_ID || String(pid) === String(env.WA_PHONE_NUMBER_ID);
    }));
}

export function verifyWebhook(url, env) {
  const p = url.searchParams;
  const token = p.get('hub.verify_token');
  const ok = (env.WA_VERIFY_TOKEN && token === env.WA_VERIFY_TOKEN)
    || (normKey(env.DUALHOOK_WEBHOOK_KEY) && (safeEqual(normKey(token), normKey(env.DUALHOOK_WEBHOOK_KEY)) || safeEqual(normKey(p.get('key')), normKey(env.DUALHOOK_WEBHOOK_KEY))));
  if (p.get('hub.mode') === 'subscribe' && ok) {
    return new Response(p.get('hub.challenge') || '', { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

// Meta signs every webhook body with the app secret (X-Hub-Signature-256).
export async function validSignature(raw, header, secret) {
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw));
  const hex = [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

// Incoming messages. Button taps carry a payload (e.g. "c:AB12C" = confirm appointment AB12C).
export function incomingMessages(payload) {
  const out = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry.changes || []) {
      const v = change.value || {};
      const names = Object.fromEntries((v.contacts || []).map(c => [c.wa_id, c.profile?.name || '']));
      for (const m of v.messages || []) {
        const media = m.audio || m.image || m.document || null;
        out.push({
          id: m.id, from: m.from, name: names[m.from] || '', type: m.type, channel: 'whatsapp',
          mediaId: media?.id || null, mime: media?.mime_type || null,
          filename: m.document?.filename || '',
          caption: m.image?.caption || m.document?.caption || '',
          payload: m.type === 'button' ? m.button?.payload || ''
            : m.type === 'interactive' ? (m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || '') : '',
          text: m.type === 'text' ? m.text?.body || ''
            : m.type === 'button' ? m.button?.text || ''
            : m.type === 'interactive' ? (m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '')
            : m.type === 'location' ? `[מיקום: ${m.location?.latitude},${m.location?.longitude}]`
            : m.type === 'reaction' ? '' : '',
          reaction: m.type === 'reaction' ? m.reaction?.emoji || '' : '',
          context: m.context?.id || null,
        });
      }
    }
  }
  return out;
}

// Delivery failures Meta reports later (e.g. 131049 marketing limit, 131026 not on WhatsApp).
export function statusFailures(payload) {
  const out = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry.changes || []) {
      for (const s of change.value?.statuses || []) {
        if (s.status === 'failed') out.push({ id: s.id, to: s.recipient_id, code: s.errors?.[0]?.code, title: s.errors?.[0]?.title || s.errors?.[0]?.message || '' });
      }
    }
  }
  return out;
}

// Messages the clinic typed itself in the WhatsApp Business app (coexistence).
export function whatsappEchoes(payload) {
  const out = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry.changes || []) {
      for (const m of change.value?.message_echoes || []) {
        if (m.to) out.push({ id: m.id, to: m.to, text: m.type === 'text' ? m.text?.body || '' : '', type: m.type });
      }
    }
  }
  return out;
}

async function post(env, body) {
  const res = await fetch(`${graph(env)}/${env.WA_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { ...auth(env), 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message || `WhatsApp ${res.status}`);
    err.code = json?.error?.code;
    throw err;
  }
  return json;
}

export async function sendText(env, to, text) {
  if (env.OUTBOX) { env.OUTBOX.push({ to, text }); return { test: true }; }
  if (env.DRY_RUN === '1') { console.log(`[DRY_RUN → ${to}]\n${text}`); return { dry: true }; }
  if (isInstagram(to)) return sendInstagramText(env, to, text);
  let last;
  for (let s = String(text); s.length; s = s.slice(4000)) last = await post(env, { to, type: 'text', text: { body: s.slice(0, 4000), preview_url: true } });
  return last;
}

// Up to 3 reply buttons (only inside the 24-hour window). buttons: [{ id, title }]
export async function sendButtons(env, to, text, buttons) {
  if (env.OUTBOX) { env.OUTBOX.push({ to, text, buttons: buttons.map(b => b.id) }); return { test: true }; }
  if (env.DRY_RUN === '1') { console.log(`[DRY_RUN buttons → ${to}] ${text}`, buttons); return { dry: true }; }
  if (isInstagram(to)) return sendInstagramText(env, to, text);
  return post(env, {
    to, type: 'interactive',
    interactive: {
      type: 'button', body: { text: String(text).slice(0, 1024) },
      action: { buttons: buttons.slice(0, 3).map(b => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  });
}

export async function sendImage(env, to, link, caption = '') {
  if (env.OUTBOX) { env.OUTBOX.push({ to, image: link, text: caption }); return { test: true }; }
  if (env.DRY_RUN === '1') return { dry: true };
  if (isInstagram(to)) { await sendInstagramImage(env, to, link); return caption ? sendInstagramText(env, to, caption) : null; }
  return post(env, { to, type: 'image', image: { link, caption: caption.slice(0, 1000) } });
}

// Template params can't hold newlines or 4+ spaces.
export const flat = (s) => String(s ?? '').replace(/\s*\n+\s*/g, ' | ').replace(/\s{4,}/g, '   ').slice(0, 900);

// An approved template. params fill {{1}}, {{2}}...; payloads go on the quick-reply buttons
// in order, so a tap comes back as that payload.
export async function sendTemplate(env, to, tpl, params = [], payloads = []) {
  if (!tpl?.name) throw Object.assign(new Error('אין תבנית מאושרת להודעה הזו'), { code: 'no_template' });
  if (env.OUTBOX) { env.OUTBOX.push({ to, template: tpl.name, params, payloads }); return { test: true }; }
  if (env.DRY_RUN === '1') { console.log(`[DRY_RUN template ${tpl.name} → ${to}]`, params, payloads); return { dry: true }; }
  const components = [];
  if (params.length) components.push({ type: 'body', parameters: params.map(p => ({ type: 'text', text: flat(p) })) });
  payloads.forEach((p, i) => components.push({ type: 'button', sub_type: 'quick_reply', index: String(i), parameters: [{ type: 'payload', payload: p }] }));
  return post(env, { to, type: 'template', template: { name: tpl.name, language: { code: tpl.lang || env.WA_TEMPLATE_LANG || 'he' }, components } });
}

// A message we start: inside the 24-hour window plain text (or buttons) is nicer and free;
// outside it only a template is allowed (Meta error 131047), so we fall back to it.
export async function sendProactive(env, to, { text, buttons, tpl, params, payloads, inWindow }) {
  if (inWindow || !tpl?.name) {
    try {
      return buttons?.length ? await sendButtons(env, to, text, buttons) : await sendText(env, to, text);
    } catch (e) {
      if (e.code !== 131047 || !tpl?.name) throw e;
    }
  }
  return sendTemplate(env, to, tpl, params, payloads);
}

// Alerts to the owner or the tech partner. Outside the window: the owner_alert template.
export async function sendNotify(env, to, text, ownerTpl) {
  if (!to) return null;
  try {
    return await sendText(env, to, text);
  } catch (e) {
    if (e.code !== 131047 || !ownerTpl?.name) throw e;
    return sendTemplate(env, to, ownerTpl, [text]);
  }
}

// Incoming voice notes, photos and files: media id → short-lived URL → bytes.
export async function downloadMedia(env, mediaId) {
  const meta = await fetch(`${graph(env)}/${mediaId}`, { headers: auth(env) });
  if (!meta.ok) throw new Error(`media meta ${meta.status}`);
  const info = await meta.json();
  const mime_type = info.mime_type;
  // Dualhook serves the file itself (/content) with the same key.
  const url = isDual(env) ? (String(info.url || '').startsWith(DUAL.replace(/\/v[\d.]+$/, '')) ? info.url : `${DUAL}/${mediaId}/content`) : info.url;
  const file = await fetch(url, { headers: auth(env) });
  if (!file.ok) throw new Error(`media download ${file.status}`);
  return { bytes: new Uint8Array(await file.arrayBuffer()), mime: mime_type };
}
