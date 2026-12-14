// Everything the bot remembers lives in Cloudflare D1 (binding DB). Schema: migrations/.

const KEEP_TURNS = 40;
export const LIVE = ['pending', 'booked', 'confirmed']; // statuses that hold a slot

export function newId(prefix = '') {
  const t = Date.now().toString(36).slice(-3).toUpperCase();
  const r = Array.from(crypto.getRandomValues(new Uint8Array(3)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
  return prefix + t + r;
}

// Small helpers so modules can run their own indexed queries.
export const q = {
  all: async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results,
  first: (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first(),
  run: async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).run()).meta.changes,
};

// ---------- dedupe (Meta retries webhooks) ----------
export async function alreadySeen(env, msgId, now = Date.now()) {
  return (await q.run(env, 'INSERT OR IGNORE INTO seen_messages (id, ts) VALUES (?, ?)', msgId, now)) === 0;
}

// Once-per-period jobs. True the first time a key is claimed.
export async function claimRun(env, key, now = Date.now()) {
  return (await q.run(env, 'INSERT OR IGNORE INTO runs (key, ts) VALUES (?, ?)', key, now)) === 1;
}

// ---------- conversations ----------
export async function getConv(env, phone) {
  const r = await q.first(env, 'SELECT * FROM conversations WHERE phone = ?', phone);
  if (!r) return { phone, name: '', messages: [], createdAt: Date.now(), nudges: 0, isNew: true };
  return {
    phone: r.phone, name: r.name || '', messages: JSON.parse(r.messages || '[]'),
    createdAt: r.created_at, lastUserAt: r.last_user_at || 0, botAt: r.bot_at || 0,
    humanUntil: r.human_until || 0, nudges: r.nudges || 0,
    campaignId: r.campaign_id || null, campaignAt: r.campaign_at || 0, context: r.context || '',
  };
}

export async function saveConv(env, c, now = Date.now()) {
  c.messages = (c.messages || []).slice(-KEEP_TURNS);
  while (c.messages.length && c.messages[0].role !== 'user') c.messages.shift();
  await q.run(env, `INSERT INTO conversations
      (phone, name, messages, created_at, updated_at, last_user_at, bot_at, human_until, nudges, campaign_id, campaign_at, context)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
    ON CONFLICT(phone) DO UPDATE SET name=?2, messages=?3, updated_at=?5, last_user_at=?6, bot_at=?7,
      human_until=?8, nudges=?9, campaign_id=?10, campaign_at=?11, context=?12`,
  c.phone, c.name || '', JSON.stringify(c.messages), c.createdAt || now, now, c.lastUserAt || null,
  c.botAt || null, c.humanUntil || null, c.nudges || 0, c.campaignId || null, c.campaignAt || null, c.context || null);
}

// A note the model sees with the customer's next message (e.g. "she tapped 'change' on a reminder").
export async function setContext(env, phone, text) {
  const c = await getConv(env, phone);
  c.context = text;
  await saveConv(env, c);
}

// ---------- appointments ----------
export function toAppt(r) {
  return r && {
    id: r.id, status: r.status, providerId: r.provider_id, serviceId: r.service_id, serviceName: r.service_name,
    resource: r.resource || null, start: r.start_ms, end: r.end_ms, busyEnd: r.busy_end_ms,
    phone: r.phone, name: r.name || '', source: r.source, campaignId: r.campaign_id || null, value: r.value || 0,
    notes: r.notes || '', afterHours: !!r.after_hours, createdAt: r.created_at, confirmedAt: r.confirmed_at || null,
    cancelledAt: r.cancelled_at || null, remindedAt: r.reminded_at || null, reminded2At: r.reminded2_at || null,
    aftercareAt: r.aftercare_at || null, reviewAt: r.review_at || null, gcalEventId: r.gcal_event_id || null,
    rescheduledFrom: r.rescheduled_from || null,
  };
}

const LIVE_SQL = `status IN ('pending','booked','confirmed')`;

// Inserts only if the provider (and the shared machine, if any) is free and no block
// covers the time. One statement, so two customers tapping the same slot in the same
// second can't both get it. Returns true when booked.
export async function insertAppointmentIfFree(env, a) {
  const changes = await q.run(env, `INSERT INTO appointments
      (id, status, provider_id, service_id, service_name, resource, start_ms, end_ms, busy_end_ms, phone, name, source,
       campaign_id, value, notes, after_hours, created_at, confirmed_at, rescheduled_from)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19
    WHERE NOT EXISTS (SELECT 1 FROM appointments WHERE ${LIVE_SQL}
        AND start_ms < ?9 AND busy_end_ms > ?7 AND (provider_id = ?3 OR (?6 IS NOT NULL AND resource = ?6)))
      AND NOT EXISTS (SELECT 1 FROM blocks WHERE (provider_id IS NULL OR provider_id = ?3) AND start_ms < ?9 AND end_ms > ?7)`,
  a.id, a.status, a.providerId, a.serviceId, a.serviceName, a.resource || null, a.start, a.end, a.busyEnd,
  a.phone || null, a.name || '', a.source || 'bot', a.campaignId || null, a.value || 0, a.notes || '', a.afterHours ? 1 : 0,
  a.createdAt || Date.now(), a.confirmedAt || null, a.rescheduledFrom || null);
  return changes === 1;
}

export async function getAppt(env, id) {
  return toAppt(await q.first(env, 'SELECT * FROM appointments WHERE id = ?', String(id || '').toUpperCase()));
}

export async function liveApptsForPhone(env, phone, fromMs) {
  return (await q.all(env, `SELECT * FROM appointments WHERE phone = ? AND ${LIVE_SQL} AND end_ms > ? ORDER BY start_ms`, phone, fromMs)).map(toAppt);
}

export async function liveApptsBetween(env, fromMs, toMs) {
  return (await q.all(env, `SELECT * FROM appointments WHERE ${LIVE_SQL} AND start_ms >= ? AND start_ms < ? ORDER BY start_ms`, fromMs, toMs)).map(toAppt);
}

export async function apptsBetween(env, fromMs, toMs) {
  return (await q.all(env, 'SELECT * FROM appointments WHERE start_ms >= ? AND start_ms < ? ORDER BY start_ms', fromMs, toMs)).map(toAppt);
}

// Cancels only a live appointment. Returns true if this call cancelled it.
export async function cancelAppt(env, id, reason, now = Date.now()) {
  return (await q.run(env, `UPDATE appointments SET status = 'cancelled', cancelled_at = ?, cancel_reason = ?
      WHERE id = ? AND ${LIVE_SQL}`, now, reason || '', id)) === 1;
}

export async function setApptStatus(env, id, status, now = Date.now()) {
  const extra = status === 'confirmed' ? ', confirmed_at = ?2' : '';
  return (await q.run(env, `UPDATE appointments SET status = ?1${extra} WHERE id = ?3`, status, now, id)) === 1;
}

const STAMPS = ['reminded_at', 'reminded2_at', 'aftercare_at', 'review_at'];
// Claim a one-time step on an appointment (reminder, aftercare...). True only for the first claimer.
export async function stampAppt(env, id, field, now = Date.now()) {
  if (!STAMPS.includes(field)) throw new Error('bad stamp ' + field);
  return (await q.run(env, `UPDATE appointments SET ${field} = ? WHERE id = ? AND ${field} IS NULL`, now, id)) === 1;
}

export async function setApptGcal(env, id, eventId) {
  await q.run(env, 'UPDATE appointments SET gcal_event_id = ? WHERE id = ?', eventId, id);
}

// Busy intervals from our own database: live appointments (with buffer) and blocks.
export async function dbBusy(env, fromMs, toMs) {
  const appts = await q.all(env, `SELECT provider_id, resource, start_ms, busy_end_ms FROM appointments
      WHERE ${LIVE_SQL} AND start_ms < ? AND busy_end_ms > ?`, toMs, fromMs);
  const blocks = await q.all(env, 'SELECT provider_id, start_ms, end_ms FROM blocks WHERE start_ms < ? AND end_ms > ?', toMs, fromMs);
  const byProvider = {};
  const byResource = {};
  const allProviders = [];
  for (const a of appts) {
    (byProvider[a.provider_id] ||= []).push({ start: a.start_ms, end: a.busy_end_ms });
    if (a.resource) (byResource[a.resource] ||= []).push({ start: a.start_ms, end: a.busy_end_ms });
  }
  for (const b of blocks) {
    if (b.provider_id) (byProvider[b.provider_id] ||= []).push({ start: b.start_ms, end: b.end_ms });
    else allProviders.push({ start: b.start_ms, end: b.end_ms });
  }
  return { byProvider, byResource, allProviders };
}

// ---------- blocks ----------
export async function addBlock(env, b, now = Date.now()) {
  await q.run(env, 'INSERT INTO blocks (provider_id, start_ms, end_ms, note, created_at) VALUES (?, ?, ?, ?, ?)',
    b.providerId || null, b.start, b.end, b.note || '', now);
  return (await q.first(env, 'SELECT last_insert_rowid() AS id')).id;
}
export const getBlock = (env, id) => q.first(env, 'SELECT * FROM blocks WHERE id = ?', Number(id));
export const removeBlock = async (env, id) => (await q.run(env, 'DELETE FROM blocks WHERE id = ?', Number(id))) === 1;
export const setBlockGcal = (env, id, ev) => q.run(env, 'UPDATE blocks SET gcal_event_id = ? WHERE id = ?', ev, id);

// ---------- clients ----------
export async function getClient(env, phone) {
  return q.first(env, 'SELECT * FROM clients WHERE phone = ?', phone);
}

// Import merge: keeps the most recent visit and never un-does an opt-out.
export function importedClientStmt(env, c, now = Date.now()) {
  return env.DB.prepare(`INSERT INTO clients (phone, name, last_visit, last_service, visits, source, imported_at, opted_out, opted_out_at)
      VALUES (?1, ?2, ?3, ?4, ?5, 'import', ?6, ?7, ?8)
    ON CONFLICT(phone) DO UPDATE SET
      name = CASE WHEN clients.name = '' OR clients.name IS NULL THEN ?2 ELSE clients.name END,
      last_service = CASE WHEN ?3 IS NOT NULL AND (clients.last_visit IS NULL OR ?3 > clients.last_visit) THEN ?4 ELSE clients.last_service END,
      last_visit = CASE WHEN ?3 IS NOT NULL AND (clients.last_visit IS NULL OR ?3 > clients.last_visit) THEN ?3 ELSE clients.last_visit END,
      visits = MAX(clients.visits, ?5),
      imported_at = ?6,
      opted_out = MAX(clients.opted_out, ?7),
      opted_out_at = COALESCE(clients.opted_out_at, ?8)`).bind(c.phone, c.name || '', c.lastVisit || null, c.lastService || '', c.visits || 0, now, c.optedOut ? 1 : 0, c.optedOut ? now : null);
}

// Many clients in few round trips (D1 batches run as one transaction).
export async function importClients(env, clients, now = Date.now()) {
  for (let i = 0; i < clients.length; i += 50) {
    await env.DB.batch(clients.slice(i, i + 50).map(c => importedClientStmt(env, c, now)));
  }
}

// A visit that happened (from our own appointments).
export async function recordVisit(env, { phone, name, day, serviceName, serviceId }) {
  await q.run(env, `INSERT INTO clients (phone, name, last_visit, last_service, last_service_id, visits, source)
      VALUES (?1, ?2, ?3, ?4, ?5, 1, 'bot')
    ON CONFLICT(phone) DO UPDATE SET
      name = CASE WHEN clients.name = '' OR clients.name IS NULL THEN ?2 ELSE clients.name END,
      last_service = CASE WHEN clients.last_visit IS NULL OR ?3 >= clients.last_visit THEN ?4 ELSE clients.last_service END,
      last_service_id = CASE WHEN clients.last_visit IS NULL OR ?3 >= clients.last_visit THEN ?5 ELSE clients.last_service_id END,
      last_visit = CASE WHEN clients.last_visit IS NULL OR ?3 > clients.last_visit THEN ?3 ELSE clients.last_visit END,
      visits = clients.visits + 1`, phone, name || '', day, serviceName || '', serviceId || null);
}

export async function setOptOut(env, phone, on = true, now = Date.now()) {
  await q.run(env, `INSERT INTO clients (phone, opted_out, opted_out_at, source) VALUES (?1, ?2, ?3, 'bot')
    ON CONFLICT(phone) DO UPDATE SET opted_out = ?2, opted_out_at = ?3`, phone, on ? 1 : 0, on ? now : null);
}

export async function isOptedOut(env, phone) {
  return !!(await q.first(env, 'SELECT opted_out FROM clients WHERE phone = ?', phone))?.opted_out;
}

// ---------- events (the weekly report and the guarantee are built from these) ----------
export async function logEvent(env, kind, { phone = null, apptId = null, value = 0, meta = null } = {}, now = Date.now()) {
  await q.run(env, 'INSERT INTO events (ts, kind, phone, appt_id, value, meta) VALUES (?, ?, ?, ?, ?, ?)',
    now, kind, phone, apptId, value || 0, meta ? JSON.stringify(meta) : null);
}

export async function countEvents(env, kind, fromMs, toMs) {
  return (await q.first(env, 'SELECT COUNT(*) AS n, COALESCE(SUM(value),0) AS v FROM events WHERE kind = ? AND ts >= ? AND ts < ?', kind, fromMs, toMs));
}

export async function hasEvent(env, kind, phone, sinceMs) {
  return !!(await q.first(env, 'SELECT 1 AS x FROM events WHERE phone = ? AND kind = ? AND ts >= ? LIMIT 1', phone, kind, sinceMs));
}

// ---------- usage, errors, alerts ----------
export async function logUsage(env, u, now = Date.now()) {
  await q.run(env, 'INSERT INTO usage (ts, phone, model, input, output, cache_read, cache_write, cost_micros) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    now, u.phone || null, u.model, u.input, u.output, u.cacheRead, u.cacheWrite, u.costMicros);
}

export async function logError(env, kind, detail, now = Date.now()) {
  await q.run(env, 'INSERT INTO errors (ts, kind, detail) VALUES (?, ?, ?)', now, kind, String(detail).slice(0, 2000));
}

export async function recentlyAlerted(env, kind, windowMs, now = Date.now()) {
  const r = await q.first(env, 'SELECT ts FROM alerts WHERE kind = ?', kind);
  return !!r && now - r.ts < windowMs;
}
export const markAlerted = (env, kind, now = Date.now()) => q.run(env, 'INSERT INTO alerts (kind, ts) VALUES (?, ?) ON CONFLICT(kind) DO UPDATE SET ts = ?2', kind, now);

// ---------- cache and settings ----------
export async function getCache(env, key, maxAgeMs, now = Date.now()) {
  const r = await q.first(env, 'SELECT ts, value FROM cache WHERE key = ?', key);
  return r && now - r.ts < maxAgeMs ? JSON.parse(r.value) : null;
}
export const putCache = (env, key, value, now = Date.now()) => q.run(env, 'INSERT INTO cache (key, ts, value) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET ts = ?2, value = ?3', key, now, JSON.stringify(value));
export const dropCache = (env, prefix) => q.run(env, 'DELETE FROM cache WHERE key LIKE ?', prefix + '%');

export const getSetting = (env, key) => q.first(env, 'SELECT value, ts FROM settings WHERE key = ?', key);
export const putSetting = (env, key, value, now = Date.now()) => q.run(env, 'INSERT INTO settings (key, value, ts) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = ?2, ts = ?3', key, String(value), now);

// Old rows nobody needs (keeps D1 small). Runs nightly.
export async function cleanup(env, now = Date.now()) {
  await q.run(env, 'DELETE FROM seen_messages WHERE ts < ?', now - 7 * 864e5);
  await q.run(env, 'DELETE FROM cache WHERE ts < ?', now - 864e5);
  await q.run(env, 'DELETE FROM errors WHERE ts < ?', now - 90 * 864e5);
  await q.run(env, 'DELETE FROM runs WHERE ts < ?', now - 60 * 864e5);
}

// ---------- per-customer lock (two messages a second apart are handled one after the other) ----------
export async function acquireLock(env, key, { waitMs = 25e3, staleMs = 90e3, sleep = (ms) => new Promise(r => setTimeout(r, ms)) } = {}) {
  const k = 'lock:' + key;
  const until = Date.now() + waitMs;
  for (;;) {
    const now = Date.now();
    if ((await q.run(env, 'INSERT OR IGNORE INTO runs (key, ts) VALUES (?, ?)', k, now)) === 1) return true;
    if ((await q.run(env, 'UPDATE runs SET ts = ? WHERE key = ? AND ts < ?', now, k, now - staleMs)) === 1) return true;
    if (now > until) return false;
    await sleep(700);
  }
}
export const releaseLock = (env, key) => q.run(env, 'DELETE FROM runs WHERE key = ?', 'lock:' + key);
