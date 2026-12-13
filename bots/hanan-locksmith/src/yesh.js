// חיבור ל"יש חשבונית": שליפת מסמכים (קבלות) חדשים כדי לשלוח אותם ללקוח בוואטסאפ.
// התיעוד: https://user.yeshinvoice.co.il/api/doc (Documents ← View = getInvoices)
// הסודות: YESH_USERKEY ו-YESH_SECRET (מהגדרות ה-API בחשבון של חנן ביש חשבונית).
import { ilParts, normalizePhone, nowIso } from './util.js';

const API = 'https://api.yeshinvoice.co.il/api/v1';
// 6 = קבלה, 8 = חשבונית מס, 9 = חשבונית מס/קבלה
const DEFAULT_DOC_TYPES = [6, 8, 9];
// הצעת מחיר: המספר של הסוג ביש חשבונית נקבע ב-YESH_QUOTE_TYPES (ב-wrangler.toml). ריק = לא שולחים הצעות מחיר
const typeList = (v) => String(v || '').split(',').map((x) => Number(x.trim())).filter(Boolean);
export const quoteTypes = (env) => typeList(env.YESH_QUOTE_TYPES);
// חשבונית עסקה: כמו חשבונית (סוגרת עבודה). המספר שלה ביש חשבונית ב-YESH_DEAL_TYPES. ריק = לא נשלחת
export const dealTypes = (env) => typeList(env.YESH_DEAL_TYPES);
// חשבונית זיכוי (ביש חשבונית סוג 10): נשלחת ללקוח, בלי לסגור עבודה ובלי ביקורת. המספר ב-YESH_CREDIT_TYPES. ריק = לא נשלחת
export const creditTypes = (env) => typeList(env.YESH_CREDIT_TYPES);

export const yeshConfigured = (env) => !!(env.YESH_USERKEY && env.YESH_SECRET);

// "yyyy-MM-dd HH:mm" בשעון ישראל, כמו שיש חשבונית מצפים
function ilStamp(date) {
  const p = ilParts(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${p.hh}:${p.mm}`;
}

export async function yeshCall(env, method, body) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: JSON.stringify({ secret: env.YESH_SECRET, userkey: env.YESH_USERKEY }),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.Success === false) throw new Error(`yesh ${method} ${res.status} ${data.ErrorMessage || ''}`.trim());
  return data;
}

// מסמכים שנוצרו מאז הבדיקה הקודמת. בפעם הראשונה: רק מסמנים את הנקודה, כדי לא לשלוח ללקוחות קבלות ישנות
export async function fetchNewDocuments(env, now = new Date()) {
  if (!yeshConfigured(env)) return [];
  const last = (await env.DB.prepare("SELECT value FROM settings WHERE key = 'yesh_last_poll'").first())?.value;
  const save = () => env.DB.prepare("INSERT INTO settings (key, value) VALUES ('yesh_last_poll', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(nowIso(now)).run();
  if (!last) { await save(); return []; }

  // חפיפה של 10 דקות, למקרה שמסמך נוצר בדיוק בזמן הבדיקה (מסמך שכבר נשלח לא יישלח שוב)
  const from = new Date(new Date(last).getTime() - 10 * 60000);
  const quotes = quoteTypes(env);
  const credits = creditTypes(env);
  const docTypes = [...new Set([...(env.YESH_DOC_TYPES ? String(env.YESH_DOC_TYPES).split(',').map(Number) : DEFAULT_DOC_TYPES), ...dealTypes(env), ...quotes, ...credits])];
  const docs = [];
  for (let page = 1; page <= 3; page++) {
    const data = await yeshCall(env, 'getInvoices', {
      CustomerID: -1, PageSize: 50, PageNumber: page, docTypes, Search: '', from: ilStamp(from), to: ilStamp(now),
    });
    for (const d of data.ReturnValue || []) {
      const phone = findPhone(d);
      const pdfUrl = findPdf(d);
      // לבדיקה: אילו שדות יש במסמך (רק השמות, בלי הערכים), כשחסר טלפון או קישור
      if (!phone || !pdfUrl) {
        await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('yesh_doc_fields', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
          .bind(JSON.stringify({ at: nowIso(now), phone: !!phone, pdf: !!pdfUrl, fields: Object.keys(d) })).run();
      }
      docs.push({
        id: `${d.DocumentType}-${d.DocumentNumber}`,
        type: Number(d.DocumentType),
        quote: quotes.includes(Number(d.DocumentType)),
        credit: credits.includes(Number(d.DocumentType)),
        phone,
        pdfUrl,
        customerName: d.CustomerName || '',
        total: d.TotalPrice,
      });
    }
    if (!data.totalpage || page >= data.totalpage) break;
  }
  await save();
  return docs;
}

// הטלפון של הלקוח: קודם בשדות המוכרים, ואחר כך בכל שדה שיש בשמו phone / mobile / cell / tel
const PHONE_FIELDS = ['CustomerPhone', 'CustomerMobile', 'CustomerCell', 'Mobile', 'Phone', 'Cellular', 'ClientPhone', 'ClientMobile'];
export function findPhone(d) {
  const keys = [...PHONE_FIELDS.filter((k) => k in d), ...Object.keys(d).filter((k) => !PHONE_FIELDS.includes(k) && /phone|mobile|cell|tel/i.test(k))];
  const mobiles = keys.map((k) => normalizePhone(d[k])).filter(Boolean);
  // עדיף נייד ישראלי (972 5x), כי לנייח אין וואטסאפ
  return mobiles.find((p) => /^9725\d{8}$/.test(p)) || mobiles[0] || '';
}

// הקישור ל-PDF: בשדות המוכרים, ואחר כך כל קישור שנראה כמו מסמך
const PDF_FIELDS = ['pdfUrl', 'PdfUrl', 'pdfurl', 'PDFUrl', 'PdfLink', 'pdfLink', 'DocumentUrl', 'Url', 'url', 'Link'];
export function findPdf(d) {
  const ok = (v) => typeof v === 'string' && /^https?:\/\/\S+$/.test(v);
  for (const k of PDF_FIELDS) if (ok(d[k])) return d[k];
  const any = Object.entries(d).find(([k, v]) => ok(v) && /pdf|url|link|doc/i.test(k));
  return any ? any[1] : '';
}

// לבדיקה היומית: אילו סוגי מסמכים נוצרו ב-30 הימים האחרונים, כמה מכל סוג, ואיך יש חשבונית קוראים לסוג.
// בלי פרטי לקוחות: רק מספר הסוג, כמות, ושדות שמתארים את הסוג (כמו "הצעת מחיר")
export async function documentTypesSummary(env, now = new Date()) {
  const from = new Date(now.getTime() - 30 * 86400000);
  const data = await yeshCall(env, 'getInvoices', { CustomerID: -1, PageSize: 100, PageNumber: 1, docTypes: [], Search: '', from: ilStamp(from), to: ilStamp(now) });
  const types = {};
  for (const d of data.ReturnValue || []) {
    const t = Number(d.DocumentType);
    const x = (types[t] ||= { count: 0, phone: 0, words: {}, last: '', names: new Set(), url: '' });
    x.count++;
    if (findPhone(d)) x.phone++;
    // מילים שמזהות את סוג המסמך, אם הן מופיעות בטקסט של המסמך (בלי להראות את הטקסט עצמו)
    const text = Object.values(d).filter((v) => typeof v === 'string').join(' ');
    for (const w of ['הצעת מחיר', 'חשבונית עסקה', 'חשבון עסקה', 'חשבונית מס קבלה', 'זיכוי', 'קבלה', 'תרומה', 'הזמנה', 'תעודת משלוח']) if (text.includes(w)) x.words[w] = (x.words[w] || 0) + 1;
    // צורת הקישור ל-PDF בלי מספרים ומזהים (לפעמים שם הסוג מופיע בו)
    const pdf = findPdf(d);
    if (pdf && !x.url) x.url = pdf.replace(/^https?:\/\/[^/]+/, '').split(/[/?&=]/).map((seg) => (/\d|^.{13,}$/.test(seg) ? '*' : seg)).join('/');
    const date = String(d.Date || '').slice(0, 10);
    if (date > x.last) x.last = date;
    for (const [k, v] of Object.entries(d)) if (typeof v === 'string' && /type.*name|typename/i.test(k) && v.length < 40) x.names.add(v);
  }
  return Object.entries(types).map(([t, x]) => {
    const words = Object.entries(x.words).map(([w, n]) => `"${w}"×${n}`).join(' ');
    return `סוג ${t}: ${x.count} מסמכים, ${x.phone} עם טלפון, אחרון ${x.last}${words ? `, מילים: ${words}` : ''}${x.names.size ? ` (${[...x.names].join(' / ')})` : ''}${x.url ? `, קישור: ${x.url}` : ''}`;
  }).join(' | ');
}
