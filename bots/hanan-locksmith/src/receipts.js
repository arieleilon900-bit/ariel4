// שליחת קבלה ללקוח ורישום העבודה כגמורה (מה שמפעיל אחר כך בקשת ביקורת, המלצה ותזכורת שנתית).
// משמש גם את החיבור האוטומטי ליש חשבונית וגם את השליחה הידנית של חנן (מעביר PDF לבוט).
import { MESSAGES, TEMPLATES } from './config.js';
import { inServiceWindow, nowIso } from './util.js';
import { logEvent, markOwnerReplied } from './handler.js';
import { upsertLead } from './sheets.js';
import * as wa from './whatsapp.js';

// doc = קישור ל-PDF או מזהה מדיה; docId = מזהה המסמך ביש חשבונית (אם יש), כדי לא לשלוח פעמיים
// מסמך המשך (למשל קבלה אחרי חשבונית מס) על עבודה שכבר קיבלה מסמך בתקופה הזו
const FOLLOW_UP_DAYS = 120;

export async function deliverReceipt(env, phone, doc, { docId = null, label = '', filename = 'קבלה.pdf', now = new Date() } = {}) {
  const c = await env.DB.prepare('SELECT last_inbound_at FROM customers WHERE phone = ?').bind(phone).first();
  const caption = label ? `מצורפת ${label} על העבודה. תודה!` : MESSAGES.invoice;
  const r = inServiceWindow(c?.last_inbound_at, now)
    ? await wa.sendDocument(env, phone, doc, filename, caption)
    : await wa.sendTemplate(env, phone, TEMPLATES.invoice, [], doc, filename);

  // אין עבודה פתוחה, אבל כבר נשלח ללקוח מסמך לאחרונה: זה מסמך המשך על אותה עבודה
  const openJob = await env.DB.prepare("SELECT id FROM jobs WHERE phone = ? AND status IN ('open','done') AND invoice_sent_at IS NULL LIMIT 1").bind(phone).first();
  const recentDoc = !openJob && await env.DB.prepare('SELECT id FROM jobs WHERE phone = ? AND invoice_sent_at >= ? ORDER BY id DESC LIMIT 1')
    .bind(phone, new Date(now.getTime() - FOLLOW_UP_DAYS * 86400000).toISOString()).first();
  if (recentDoc) {
    const t = nowIso(now);
    await env.DB.prepare("INSERT INTO jobs (phone, status, done_at, created_at, invoice_doc_id, invoice_sent_at, review_sent_at, referral_sent_at, yearly_sent_at) VALUES (?, 'followup_doc', ?, ?, ?, ?, ?, ?, ?)")
      .bind(phone, t, t, docId, t, t, t, t).run();
    if (r.ok) await logEvent(env, 'invoice', phone, now);
    return r;
  }

  let job = await env.DB.prepare("SELECT * FROM jobs WHERE phone = ? AND status IN ('open','done') AND invoice_sent_at IS NULL ORDER BY id DESC LIMIT 1").bind(phone).first();
  if (!job) {
    const res = await env.DB.prepare("INSERT INTO jobs (phone, status, done_at, created_at) VALUES (?, 'done', ?, ?)").bind(phone, nowIso(now), nowIso(now)).run();
    job = { id: res.meta?.last_row_id, status: 'done' };
    await env.DB.prepare('UPDATE customers SET jobs_count = jobs_count + 1 WHERE phone = ?').bind(phone).run();
  } else if (job.status === 'open') {
    await env.DB.prepare('UPDATE customers SET jobs_count = jobs_count + 1 WHERE phone = ?').bind(phone).run();
  }
  await env.DB.prepare("UPDATE jobs SET invoice_doc_id = ?, invoice_sent_at = ?, status = 'done', done_at = COALESCE(done_at, ?) WHERE id = ?")
    .bind(docId, nowIso(now), nowIso(now), job.id).run();
  await env.DB.prepare("UPDATE conversations SET state = 'closed', followup_sent = 1 WHERE phone = ? AND state IN ('bot','handoff')").bind(phone).run();
  if (r.ok) await logEvent(env, 'invoice', phone, now);
  await upsertLead(env, phone, { status: r.ok ? 'קבלה נשלחה, עבודה הסתיימה' : 'קבלה לא נשלחה (תקלה)', issue: job.issue, address: job.address, note: docId ? `מסמך ${docId}` : '' }, now);
  return r;
}

// הצעת מחיר מיש חשבונית: נשלחת ללקוח, בלי לסגור עבודה ובלי ביקורת.
// זה כמו שחנן כתב ללקוח בעצמו: אם יש איתו פנייה פתוחה, חנן לוקח אותה; אם אין, הלקוח נחשב "מוכר" והבוט לא פונה אליו
export async function deliverQuote(env, phone, doc, { now = new Date() } = {}) {
  const c = await env.DB.prepare('SELECT last_inbound_at FROM customers WHERE phone = ?').bind(phone).first();
  const r = inServiceWindow(c?.last_inbound_at, now)
    ? await wa.sendDocument(env, phone, doc, 'הצעת מחיר.pdf', MESSAGES.quote)
    : await wa.sendTemplate(env, phone, TEMPLATES.quote, [], doc, 'הצעת מחיר.pdf');
  if (!r.ok) return r;
  const conv = await env.DB.prepare("SELECT id, state FROM conversations WHERE phone = ? AND state IN ('bot','handoff') ORDER BY id DESC LIMIT 1").bind(phone).first();
  if (conv) {
    if (conv.state === 'bot') await env.DB.prepare("UPDATE conversations SET state = 'handoff', handed_off_at = ? WHERE id = ?").bind(nowIso(now), conv.id).run();
    await markOwnerReplied(env, phone, now);
  } else if (env.KNOWN_ON_OWNER_MESSAGE !== '0') {
    await env.DB.prepare('INSERT INTO customers (phone, first_seen, known) VALUES (?, ?, 1) ON CONFLICT(phone) DO UPDATE SET known = 1').bind(phone, nowIso(now)).run();
  }
  await logEvent(env, 'quote', phone, now);
  return r;
}

// חשבונית זיכוי מיש חשבונית: נשלחת ללקוח כמו שהיא. לא סוגרת עבודה, לא מפעילה ביקורת ולא משנה את השיחה
export async function deliverCredit(env, phone, doc, { now = new Date() } = {}) {
  const c = await env.DB.prepare('SELECT last_inbound_at FROM customers WHERE phone = ?').bind(phone).first();
  const r = inServiceWindow(c?.last_inbound_at, now)
    ? await wa.sendDocument(env, phone, doc, 'חשבונית זיכוי.pdf', MESSAGES.credit)
    : await wa.sendTemplate(env, phone, TEMPLATES.credit, [], doc, 'חשבונית זיכוי.pdf');
  if (r.ok) await logEvent(env, 'credit', phone, now);
  return r;
}
