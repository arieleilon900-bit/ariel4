// Messages to people who aren't customers: the clinic owner (new bookings, questions the
// bot must not answer) and the agency's tech partner (bot problems, throttled).

import { sendNotify } from './whatsapp.js';
import { logError, recentlyAlerted, markAlerted } from './store.js';
import { tpl } from './templates.js';

const WINDOW = 15 * 60e3;

export async function notifyOwner(ctx, text) {
  const phones = ctx.clinic.ownerPhones || [];
  let ok = 0;
  for (const to of phones) {
    try { await sendNotify(ctx.env, to, text, tpl(ctx.clinic, 'owner_alert')); ok++; }
    catch (e) { await reportProblem(ctx, 'הודעה לבעלת הקליניקה לא נשלחה', `${e.message}\n${text.slice(0, 300)}`); }
  }
  return ok;
}

// Each kind of problem alerts at most once per 15 minutes; all are logged for /health.
export async function reportProblem(ctx, kind, detail, extra = {}) {
  const env = ctx.env;
  console.error('[problem]', kind, detail);
  try {
    await logError(env, kind, detail, ctx.now);
    const to = ctx.agency?.techPhone;
    if (!to || (await recentlyAlerted(env, kind, WINDOW, ctx.now))) return;
    await markAlerted(env, kind, ctx.now);
    const lines = [
      `⚠️ *תקלה בבוט של ${ctx.clinic.name}*`, `סוג: ${kind}`,
      extra.customer ? `לקוחה: +${extra.customer}` : null,
      `פרטים: ${String(detail).slice(0, 500)}`,
      extra.customer ? 'הלקוחה קיבלה תשובה כללית, צריך לבדוק ולחזור אליה.' : null,
    ].filter(Boolean);
    await sendNotify(env, to, lines.join('\n'), tpl(ctx.clinic, 'owner_alert'));
  } catch (e) {
    console.error('alert failed', e);
  }
}
