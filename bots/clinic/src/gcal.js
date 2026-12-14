// Google Calendar, both ways:
// - every appointment the bot books goes into the provider's calendar (and leaves it on cancel)
// - anything the clinic puts in that calendar by hand (another booking system that syncs to
//   Google, a private appointment, a day off) makes that time unavailable to the bot.
//
// Setup (no Google login screens, nothing to renew): a Google Cloud service account whose
// key is the secret GCAL_SA_JSON; each provider's calendar is shared with the service
// account's email ("Make changes to events"); the calendar ids go in CLINIC.providers[].calendarId.

import { getCache, putCache, setApptGcal, setBlockGcal } from './store.js';
import { israelToUtc, israelParts, addDays, localPhone, DAY } from './time.js';
import { providerById } from './slots.js';

// The same Google service account as the agency bot (GOOGLE_SA_JSON) or its own.
const saJson = (env) => env.GCAL_SA_JSON || env.GOOGLE_SA_JSON || '';

const API = 'https://www.googleapis.com/calendar/v3';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/calendar';
const READ_CACHE_MS = 3 * 60e3;

export const calendarIdFor = (clinic, providerId) => providerById(clinic, providerId)?.calendarId || clinic.calendarId || null;
export const calendarOn = (clinic) => (clinic.providers || []).some(p => p.calendarId) || !!clinic.calendarId;

// ---------- auth: a signed JWT exchanged for a 1-hour token ----------
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
const pemToPkcs8 = (pem) => Uint8Array.from(atob(String(pem).replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));

export async function signJwt(sa, now = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const unsigned = `${b64urlJson({ alg: 'RS256', typ: 'JWT' })}.${b64urlJson({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}

let tokenCache = null;
async function accessToken(env) {
  if (tokenCache && tokenCache.exp > Date.now() + 60e3 && tokenCache.key === saJson(env)) return tokenCache.token;
  if (!saJson(env)) throw new Error('GCAL_SA_JSON לא מוגדר (מפתח של חשבון השירות של גוגל)');
  let sa;
  try { sa = JSON.parse(saJson(env)); } catch { throw new Error('GCAL_SA_JSON הוא לא JSON תקין'); }
  const res = await fetch(TOKEN_URL, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signJwt(sa) }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`Google token: ${json.error_description || json.error || res.status}`);
  tokenCache = { token: json.access_token, exp: Date.now() + (json.expires_in || 3600) * 1000, key: saJson(env) };
  return json.access_token;
}

async function gapi(env, method, path, body) {
  const f = env.gcalFetch || fetch; // tests inject a fake
  const res = await f(API + path, {
    method,
    headers: { authorization: `Bearer ${env.gcalFetch ? 'test' : await accessToken(env)}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || `HTTP ${res.status}`;
    const err = new Error(res.status === 404 || res.status === 403
      ? `גוגל קלנדר: ${msg}. כנראה היומן לא שותף עם חשבון השירות ("Make changes to events").` : `גוגל קלנדר: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const enc = encodeURIComponent;
const isoZ = (ms) => new Date(ms).toISOString();

// ---------- writing ----------
export function apptEvent(clinic, a) {
  const pending = a.status === 'pending';
  return {
    summary: `${pending ? '⏳ ממתין לאישור: ' : ''}${a.name || 'לקוחה'} · ${a.serviceName}`,
    description: [
      `תור ${a.id} (נקבע דרך הבוט${a.source && a.source !== 'bot' ? `, ${SOURCE_HE[a.source] || a.source}` : ''})`,
      a.phone ? `טלפון: ${localPhone(a.phone)}` : '', a.notes ? `הערות: ${a.notes}` : '',
      pending ? `לאישור שלחו לבוט: אשר ${a.id}` : '',
    ].filter(Boolean).join('\n'),
    start: { dateTime: isoZ(a.start), timeZone: 'Asia/Jerusalem' },
    end: { dateTime: isoZ(a.end), timeZone: 'Asia/Jerusalem' },
    colorId: pending ? '5' : '10',
    extendedProperties: { private: { apptId: a.id, source: 'bot' } },
  };
}

export const SOURCE_HE = { bot: 'פנייה חדשה', winback: 'החזרת לקוחה', recall: 'תזכורת לטיפול הבא', waitlist: 'מרשימת המתנה', owner: 'נקבע ידנית', missed_call: 'אחרי שיחה שלא נענתה' };

export async function syncAppt(ctx, a) {
  const calId = calendarIdFor(ctx.clinic, a.providerId);
  if (!calId) return null;
  if (a.status === 'cancelled') return removeAppt(ctx, a);
  const body = apptEvent(ctx.clinic, a);
  if (a.gcalEventId) {
    try { await gapi(ctx.env, 'PATCH', `/calendars/${enc(calId)}/events/${enc(a.gcalEventId)}`, body); return a.gcalEventId; }
    catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
  }
  const ev = await gapi(ctx.env, 'POST', `/calendars/${enc(calId)}/events`, body);
  await setApptGcal(ctx.env, a.id, ev.id);
  a.gcalEventId = ev.id;
  return ev.id;
}

export async function removeAppt(ctx, a) {
  const calId = calendarIdFor(ctx.clinic, a.providerId);
  if (!calId || !a.gcalEventId) return null;
  try { await gapi(ctx.env, 'DELETE', `/calendars/${enc(calId)}/events/${enc(a.gcalEventId)}`); }
  catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
  await setApptGcal(ctx.env, a.id, null);
  return null;
}

export async function syncBlock(ctx, blk) {
  const ids = blk.provider_id ? [blk.provider_id] : (ctx.clinic.providers || []).map(p => p.id);
  const calId = calendarIdFor(ctx.clinic, ids[0]);
  if (!calId) return null;
  const ev = await gapi(ctx.env, 'POST', `/calendars/${enc(calId)}/events`, {
    summary: `🔒 חסום${blk.note ? ` · ${blk.note}` : ''}`,
    description: `חסימה ${blk.id} מהבוט. לביטול שלחו לבוט: שחרר ${blk.id}`,
    start: { dateTime: isoZ(blk.start_ms), timeZone: 'Asia/Jerusalem' }, end: { dateTime: isoZ(blk.end_ms), timeZone: 'Asia/Jerusalem' },
    colorId: '8', extendedProperties: { private: { blockId: String(blk.id), source: 'bot' } },
  });
  await setBlockGcal(ctx.env, blk.id, ev.id);
  return ev.id;
}

export async function removeBlockEvent(ctx, blk) {
  const ids = blk.provider_id ? [blk.provider_id] : (ctx.clinic.providers || []).map(p => p.id);
  const calId = calendarIdFor(ctx.clinic, ids[0]);
  if (!calId || !blk.gcal_event_id) return;
  try { await gapi(ctx.env, 'DELETE', `/calendars/${enc(calId)}/events/${enc(blk.gcal_event_id)}`); }
  catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
}

// ---------- reading ----------
// An event → a busy interval in ms. All-day events block the whole Israeli day(s).
// "Free" (transparent) events, cancelled ones and the bot's own events don't count.
export function eventBusy(ev) {
  if (ev.status === 'cancelled' || ev.transparency === 'transparent') return null;
  if (ev.extendedProperties?.private?.source === 'bot' && ev.extendedProperties?.private?.apptId) return null;
  if (ev.start?.date) {
    const end = ev.end?.date || addDays(ev.start.date, 1);
    return { start: israelToUtc(ev.start.date, 0), end: israelToUtc(end, 0), allDay: true, summary: ev.summary || '' };
  }
  if (!ev.start?.dateTime) return null;
  const start = Date.parse(ev.start.dateTime);
  const end = Date.parse(ev.end?.dateTime || ev.start.dateTime);
  return end > start ? { start, end, summary: ev.summary || '' } : null;
}

export async function calendarBusy(ctx, calId, fromMs, toMs, { fresh = false } = {}) {
  const key = `gcal:${calId}:${israelParts(fromMs).date}:${Math.ceil((toMs - fromMs) / DAY)}`;
  if (!fresh) {
    const cached = await getCache(ctx.env, key, READ_CACHE_MS, ctx.now);
    if (cached) return cached;
  }
  const params = new URLSearchParams({ timeMin: isoZ(fromMs), timeMax: isoZ(toMs), singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' });
  const out = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const r = await gapi(ctx.env, 'GET', `/calendars/${enc(calId)}/events?${params}${pageToken ? `&pageToken=${enc(pageToken)}` : ''}`);
    for (const ev of r?.items || []) { const b = eventBusy(ev); if (b) out.push(b); }
    if (!r?.nextPageToken) break;
    pageToken = r.nextPageToken;
  }
  await putCache(ctx.env, key, out, ctx.now);
  return out;
}

// Busy time per provider from Google. A calendar shared by several providers blocks all of them.
// Throws if Google can't be read (the caller decides: we don't offer slots we can't verify).
export async function googleBusyByProvider(ctx, providerIds, fromMs, toMs, opts) {
  const out = {};
  const byCal = new Map();
  for (const id of providerIds) {
    const cal = calendarIdFor(ctx.clinic, id);
    if (cal) (byCal.get(cal) || byCal.set(cal, []).get(cal)).push(id);
  }
  for (const [cal, ids] of byCal) {
    const busy = await calendarBusy(ctx, cal, fromMs, toMs, opts);
    for (const id of ids) out[id] = busy;
  }
  return out;
}

export async function checkCalendars(ctx) {
  const out = [];
  for (const p of ctx.clinic.providers || []) {
    const calId = calendarIdFor(ctx.clinic, p.id);
    if (!calId) { out.push({ provider: p.name, ok: false, error: 'אין יומן מוגדר' }); continue; }
    try { const cal = await gapi(ctx.env, 'GET', `/calendars/${enc(calId)}`); out.push({ provider: p.name, ok: true, calendar: cal.summary }); }
    catch (e) { out.push({ provider: p.name, ok: false, error: e.message }); }
  }
  return out;
}
