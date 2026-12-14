// The clinic owner talks to the bot from her own WhatsApp: short Hebrew commands.
// Anything that isn't a command gets the menu. "בדיקה <טקסט>" lets her try the bot as a customer.

import { sendText } from './whatsapp.js';
import { q, toAppt, getAppt, setApptStatus, logEvent, addBlock, getBlock, removeBlock, getConv, saveConv, setOptOut, getSetting, putSetting } from './store.js';
import { israelParts, israelToday, addDays, israelToUtc, toMinutes, heWhen, heDate, normalizePhone, localPhone, parseDay, DAY_HE } from './time.js';
import { providerById, serviceById } from './slots.js';
import { apptLine, cancelAppointment } from './booking.js';
import { sendProactive } from './whatsapp.js';
import { tpl } from './templates.js';
import { syncAppt, syncBlock, removeBlockEvent, SOURCE_HE } from './gcal.js';
import { buildWinbackDraft, startCampaign, pauseCampaign, campaignStats, openCampaign, campaignTick } from './campaigns.js';
import { weeklyReport, guarantee, guaranteeText } from './report.js';
import { importFile } from './importer.js';
import { downloadMedia } from './whatsapp.js';
import { activeWaitlist } from './waitlist.js';
import { reportProblem } from './notify.js';

export const isOwner = (clinic, phone) => (clinic.ownerPhones || []).map(p => normalizePhone(p)).includes(String(phone));

export const HELP = `🧭 *מה אפשר לכתוב לי*
📅 *היום* / *מחר* / *יומן 24/12*: התורים שנקבעו דרכי
✅ *אשר <קוד>* / *דחה <קוד>*: תור שמחכה לאישור
❌ *בטל <קוד>*: ביטול תור (הלקוחה מקבלת הודעה)
🚫 *לא הגיעה <קוד>* / *הגיעה <קוד>*
🔒 *חסום 24/12* או *חסום 24/12 14:00-16:00* (אפשר להוסיף שם מטפלת)
🔓 *חסימות* / *שחרר <מספר>*
💌 *קמפיין*: הכנת הודעה ללקוחות ותיקות · *התחל קמפיין* · *עצור קמפיין* · *המשך קמפיין*
📎 לייבוא לקוחות ותיקות: שלחי לי קובץ אקסל או CSV
📊 *דוח* · 🎯 *ערבות* · ⏳ *המתנה*
🤫 *השתק 0541234567* / *הפעל 0541234567*: הבוט שותק/חוזר בשיחה
🙅 *הסר 0541234567*: לא לשלוח לה פרסום
🧪 *בדיקה <הודעה>*: לנסות את הבוט כמו לקוחה`;

const say = (ctx, to, text) => sendText(ctx.env, to, text);

// "24/12", "24.12", "24/12/2026", "מחר", "היום", "יום שלישי" → YYYY-MM-DD
export function parseOwnerDay(s, now) {
  const t = String(s || '').trim();
  const today = israelToday(now);
  if (!t || t === 'היום') return today;
  if (t === 'מחר') return addDays(today, 1);
  if (t === 'מחרתיים') return addDays(today, 2);
  const dayIdx = DAY_HE.findIndex(d => t.replace(/^יום\s*/, '') === d);
  if (dayIdx >= 0) { for (let i = 0; i < 7; i++) { const d = addDays(today, i); if (new Date(parseDay(d)).getUTCDay() === dayIdx) return d; } }
  const m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/.exec(t);
  if (!m) return null;
  let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (y < 100) y += 2000;
  let day = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
  if (!parseDay(day)) return null;
  if (!m[3] && day < today) day = `${y + 1}${day.slice(4)}`; // "5/1" in December = next January
  return day;
}

async function dayList(ctx, day) {
  const rows = (await q.all(ctx.env, `SELECT * FROM appointments WHERE status IN ('pending','booked','confirmed','no_show') AND start_ms >= ? AND start_ms < ? ORDER BY start_ms`,
    israelToUtc(day, 0), israelToUtc(addDays(day, 1), 0))).map(toAppt);
  if (!rows.length) return `אין תורים שנקבעו דרכי ל${heDate(day)}.`;
  const icon = { confirmed: '✅', booked: '▫️', pending: '⏳', no_show: '🚫' };
  return `📅 *${heDate(day)}* (${rows.length})\n${rows.map(a => `${icon[a.status]} ${apptLine(ctx, a, { withPhone: true })}${a.source !== 'bot' && SOURCE_HE[a.source] ? ` · ${SOURCE_HE[a.source]}` : ''}`).join('\n')}`;
}

function findProvider(ctx, words) {
  return (ctx.clinic.providers || []).find(p => words.some(w => w === p.name || w === p.id)) || null;
}

async function blockCmd(ctx, rest) {
  const words = rest.split(/\s+/).filter(Boolean);
  const day = parseOwnerDay(words[0], ctx.now);
  if (!day) return 'לא הבנתי את התאריך. למשל: *חסום 24/12* או *חסום 24/12 14:00-16:00*';
  let from = 0, to = 24 * 60, i = 1;
  const range = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(words[1] || '');
  if (range) { from = toMinutes(range[1]); to = toMinutes(range[2]); i = 2; }
  if (from === null || to === null || to <= from) return 'השעות לא תקינות. למשל 14:00-16:00';
  const prov = findProvider(ctx, words.slice(i));
  const note = words.slice(i).filter(w => w !== prov?.name && w !== prov?.id).join(' ');
  const start = israelToUtc(day, from), end = israelToUtc(day, to);
  const id = await addBlock(ctx.env, { providerId: prov?.id || null, start, end, note }, ctx.now);
  try { await syncBlock(ctx, { id, provider_id: prov?.id || null, start_ms: start, end_ms: end, note }); }
  catch (e) { await reportProblem(ctx, 'חסימה לא נכנסה ליומן גוגל', e.message); }
  const clash = (await q.all(ctx.env, `SELECT * FROM appointments WHERE status IN ('pending','booked','confirmed') AND start_ms < ? AND end_ms > ? ${prov ? 'AND provider_id = ?' : ''}`,
    ...(prov ? [end, start, prov.id] : [end, start]))).map(toAppt);
  return `🔒 חסמתי ${heDate(day)}${range ? ` ${range[1]}-${range[2]}` : ' (כל היום)'}${prov ? ` אצל ${prov.name}` : ''}. מספר חסימה: ${id}\nלשחרור: *שחרר ${id}*`
    + (clash.length ? `\n\n⚠️ יש כבר תורים בזמן הזה (לא ביטלתי אותם):\n${clash.map(a => '▫️ ' + apptLine(ctx, a, { withPhone: true })).join('\n')}` : '');
}

async function importDoc(ctx, msg) {
  try {
    const { bytes } = await (ctx.env.downloadMedia || downloadMedia)(ctx.env, msg.mediaId);
    const st = await importFile(ctx, bytes, msg.filename, msg.mime);
    if (st.error === 'no_phone_column') return 'לא מצאתי בקובץ עמודה של טלפון 🤔 צריך עמודות כמו "שם", "טלפון", "תאריך ביקור אחרון", "טיפול".';
    const total = (await q.first(ctx.env, 'SELECT COUNT(*) AS n FROM clients')).n;
    return [`📥 *קלטתי את הקובץ ${msg.filename || ''}*`,
      `${st.ok} לקוחות עם נייד תקין${st.merged ? ` (אוחדו ${st.merged} שורות כפולות)` : ''}`,
      st.badPhone || st.landline ? `${st.badPhone + st.landline} שורות בלי נייד תקין דילגתי` : null,
      st.optedOut ? `${st.optedOut} מסומנות "לא לשלוח" ולא יקבלו פרסום` : null,
      st.noDate ? `ל-${st.noDate} אין תאריך ביקור (יקבלו הודעה כללית)` : null,
      st.oldest ? `ביקורים מ-${st.oldest} עד ${st.newest}` : null,
      `סה"כ ברשימה: ${total}`, '', 'לראות למי ומה נשלח: *קמפיין*'].filter(v => v !== null).join('\n');
  } catch (e) {
    if (e.message === 'old_xls') return 'זה קובץ אקסל ישן (xls). אפשר לשמור אותו מחדש כ-xlsx או CSV ולשלוח שוב?';
    await reportProblem(ctx, 'ייבוא לקוחות נכשל', e.message);
    return 'לא הצלחתי לקרוא את הקובץ 😕 אפשר לשלוח אותו כ-xlsx או CSV?';
  }
}

async function campaignCmd(ctx, cmd) {
  const W = ctx.clinic.winback || {};
  if (W.enabled === false) return 'החזרת לקוחות לא מופעלת אצלך.';
  if (cmd === 'קמפיין') {
    const camp = await openCampaign(ctx);
    if (camp && camp.status !== 'draft') {
      const st = await campaignStats(ctx, camp.id);
      return `💌 *קמפיין החזרת לקוחות* (${camp.status === 'running' ? 'פעיל' : `בהשהיה${camp.paused_reason ? `: ${camp.paused_reason}` : ''}`})\nנשלחו ${st.sent} מתוך ${camp.total} · ענו ${st.replied} · קבעו תור ${st.liveBookings} (בערך ${st.value.toLocaleString('en-US')} ₪) · הסרות ${st.optouts}\n${camp.status === 'running' ? 'לעצירה: *עצור קמפיין*' : 'להמשך: *המשך קמפיין*'}`;
    }
    const d = await buildWinbackDraft(ctx);
    if (d.error === 'empty') return 'אין כרגע לקוחות ותיקות שמתאימות לקמפיין (אולי עוד לא ייבאת רשימה? שלחי לי קובץ אקסל).';
    return [`💌 *הכנתי קמפיין החזרת לקוחות*`, `${d.total} לקוחות שלא ביקרו ${W.minMonths ?? 3}-${W.maxMonths ?? 36} חודשים, בלי תור עתידי, ולא ביקשו הסרה.`,
      `ההודעות יוצאות בגלים קטנים (${(W.rampUp || [30, 60]).join(', ')} ואז עד ${W.dailyCap ?? 120} ביום), רק בשעות 10:00-19:00 ולא בשבת וחג. בערך ${d.days} ימים.`,
      '', '*דוגמה להודעה:*', d.sample, '',
      W.legalApproved ? 'להתחלה: *התחל קמפיין*' : '⚖️ לפני ההתחלה עורך הדין צריך לאשר את נוסח ההודעה. אחרי האישור נפעיל, ואז *התחל קמפיין*.'].join('\n');
  }
  if (cmd === 'התחל קמפיין' || cmd === 'המשך קמפיין') {
    const r = await startCampaign(ctx);
    if (r.error === 'legal') return '⚖️ עוד אין אישור של עורך הדין לנוסח. ברגע שיש, עונה ראשון מפעילים את זה ואפשר להתחיל.';
    if (r.error === 'no_draft') return 'אין קמפיין מוכן. כתבי *קמפיין* כדי להכין אחד.';
    if (r.error === 'already') return 'הקמפיין כבר פעיל ✓';
    const sent = await campaignTick(ctx);
    return `🚀 הקמפיין התחיל${sent ? `: ${sent} הודעות ראשונות כבר יצאו` : '. ההודעות יתחילו לצאת בשעות 10:00-19:00'}.\nכל תשובה של לקוחה אני מטפלת בה וקובעת תור. תקבלי עדכון על כל תור.`;
  }
  if (cmd === 'עצור קמפיין') {
    const camp = await openCampaign(ctx);
    if (!camp || camp.status !== 'running') return 'אין קמפיין פעיל.';
    await pauseCampaign(ctx, camp.id, 'עצרת ידנית');
    return '⏸️ עצרתי. לא יישלחו עוד הודעות עד *המשך קמפיין*.';
  }
  return HELP;
}

export async function handleOwner(ctx, msg) {
  const from = msg.from;
  const reply = async (t) => { await say(ctx, from, t); return t; };
  if (msg.type === 'document') return reply(await importDoc(ctx, msg));
  const text = (msg.text || '').trim().replace(/\s+/g, ' ');
  const [cmd0, ...restArr] = text.split(' ');
  const rest = restArr.join(' ');
  const code = (restArr[0] || '').toUpperCase();

  if (/^(עזרה|תפריט|help|\?)$/i.test(text)) return reply(HELP);
  if (text === 'היום' || text === 'מחר') return reply(await dayList(ctx, parseOwnerDay(text, ctx.now)));
  if (cmd0 === 'יומן') { const d = parseOwnerDay(rest, ctx.now); return reply(d ? await dayList(ctx, d) : 'לא הבנתי את התאריך. למשל: *יומן 24/12*'); }

  if (cmd0 === 'אשר' || cmd0 === 'דחה') {
    const a = await getAppt(ctx.env, code);
    if (!a || a.status !== 'pending') return reply(`לא מצאתי תור שמחכה לאישור עם הקוד ${code || '(חסר)'}.`);
    const conv = await getConv(ctx.env, a.phone);
    const inWin = conv.lastUserAt && ctx.now - conv.lastUserAt < 23.8 * 3600e3;
    if (cmd0 === 'אשר') {
      await setApptStatus(ctx.env, a.id, 'booked', ctx.now);
      try { await syncAppt(ctx, { ...a, status: 'booked' }); } catch { /* reported elsewhere */ }
      const when = heWhen(a.start, ctx.now);
      await sendProactive(ctx.env, a.phone, { inWindow: inWin, text: `התור שלך אושר ✅\n${a.serviceName}, ${when}.\n📍 ${ctx.clinic.address}`, tpl: tpl(ctx.clinic, 'booking_ok'), params: [a.name.split(' ')[0] || 'שלום', ctx.clinic.name, a.serviceName, when] }).catch(e => reportProblem(ctx, 'אישור תור לא נשלח ללקוחה', e.message));
      return reply(`✅ אישרתי ושלחתי לה: ${apptLine(ctx, a)}`);
    }
    await cancelAppointment(ctx, a, { by: 'owner', reason: 'declined' });
    await sendProactive(ctx.env, a.phone, { inWindow: inWin, text: `לצערנו המועד ${heWhen(a.start, ctx.now)} לא מתאים 😕 רוצה שנמצא מועד אחר?`, tpl: tpl(ctx.clinic, 'appt_cancelled'), params: [a.name.split(' ')[0] || 'שלום', ctx.clinic.name, heWhen(a.start, ctx.now)] }).catch(e => reportProblem(ctx, 'הודעת דחייה לא נשלחה', e.message));
    return reply('דחיתי ושלחתי לה שנמצא מועד אחר.');
  }

  if (cmd0 === 'בטל') {
    const a = await getAppt(ctx.env, code);
    if (!a || !['pending', 'booked', 'confirmed'].includes(a.status)) return reply(`לא מצאתי תור פעיל עם הקוד ${code || '(חסר)'}.`);
    await cancelAppointment(ctx, a, { by: 'owner' });
    const conv = await getConv(ctx.env, a.phone);
    const when = heWhen(a.start, ctx.now);
    if (a.phone && a.start > ctx.now) {
      await sendProactive(ctx.env, a.phone, { inWindow: conv.lastUserAt && ctx.now - conv.lastUserAt < 23.8 * 3600e3, text: `היי, התור שלך ל${a.serviceName} ${when} בוטל. רוצה שנמצא מועד חדש?`, tpl: tpl(ctx.clinic, 'appt_cancelled'), params: [a.name.split(' ')[0] || 'שלום', ctx.clinic.name, when] })
        .catch(e => reportProblem(ctx, 'הודעת ביטול לא נשלחה', e.message));
      conv.messages.push({ role: 'assistant', text: `[הקליניקה ביטלה:] התור שלך ל${a.serviceName} ${when} בוטל. רוצה שנמצא מועד חדש?` });
      if (conv.messages.length === 1) conv.messages.unshift({ role: 'user', text: '[קבעה תור]' });
      await saveConv(ctx.env, conv, ctx.now);
    }
    return reply(`❌ ביטלתי: ${apptLine(ctx, a)}\nהלקוחה קיבלה הודעה, והשעה הוצעה לרשימת ההמתנה.`);
  }

  if (text.startsWith('לא הגיעה') || text.startsWith('לא הגיע') || cmd0 === 'הגיעה' || cmd0 === 'הגיע') {
    const noShow = text.startsWith('לא');
    const id = (noShow ? restArr[1] : restArr[0] || '').toUpperCase();
    const a = await getAppt(ctx.env, id);
    if (!a) return reply(`לא מצאתי תור עם הקוד ${id || '(חסר)'}.`);
    await setApptStatus(ctx.env, a.id, noShow ? 'no_show' : (a.status === 'no_show' ? 'booked' : a.status), ctx.now);
    if (noShow) await logEvent(ctx.env, 'no_show', { phone: a.phone, apptId: a.id }, ctx.now);
    return reply(noShow ? `🚫 סימנתי ש${a.name || 'היא'} לא הגיעה. התור לא ייספר בדוח.` : `✅ סימנתי ש${a.name || 'היא'} הגיעה.`);
  }

  if (cmd0 === 'חסום') return reply(await blockCmd(ctx, rest));
  if (text === 'חסימות') {
    const rows = await q.all(ctx.env, 'SELECT * FROM blocks WHERE end_ms > ? ORDER BY start_ms LIMIT 30', ctx.now);
    return reply(rows.length ? `🔒 *חסימות קרובות*\n${rows.map(b => `${b.id}. ${heWhen(b.start_ms, ctx.now)} עד ${israelParts(b.end_ms).time}${b.provider_id ? ` · ${providerById(ctx.clinic, b.provider_id)?.name}` : ''}${b.note ? ` · ${b.note}` : ''}`).join('\n')}` : 'אין חסימות קרובות.');
  }
  if (cmd0 === 'שחרר') {
    const b = await getBlock(ctx.env, restArr[0]);
    if (!b) return reply('לא מצאתי חסימה עם המספר הזה. *חסימות* מציג את כולן.');
    await removeBlock(ctx.env, b.id);
    try { await removeBlockEvent(ctx, b); } catch { /* the calendar event stays; harmless */ }
    return reply(`🔓 שחררתי את החסימה ${b.id}.`);
  }

  if (['קמפיין', 'התחל קמפיין', 'המשך קמפיין', 'עצור קמפיין'].includes(text)) return reply(await campaignCmd(ctx, text));
  if (text === 'דוח') { const r = await weeklyReport(ctx, { force: true }); return r ? r.text : reply('אין נתונים עדיין.'); }
  if (text === 'ערבות') { const g = await guarantee(ctx); return reply(g ? guaranteeText(g) : 'הערבות עוד לא התחילה (אין תאריך עלייה לאוויר).'); }
  if (text === 'המתנה') {
    const rows = await activeWaitlist(ctx);
    return reply(rows.length ? `⏳ *רשימת המתנה (${rows.length})*\n${rows.map(w => `▫️ ${w.name || localPhone(w.phone)} · ${serviceById(ctx.clinic, w.service_id)?.name || w.service_id} · ${w.from_day.slice(5).split('-').reverse().join('/')}-${w.to_day.slice(5).split('-').reverse().join('/')}${w.part_of_day && w.part_of_day !== 'any' ? ` · ${{ morning: 'בוקר', noon: 'צהריים', evening: 'ערב' }[w.part_of_day]}` : ''}`).join('\n')}` : 'רשימת ההמתנה ריקה.');
  }

  if (cmd0 === 'השתק' || cmd0 === 'הפעל') {
    const phone = normalizePhone(rest);
    if (!phone) return reply('צריך מספר טלפון. למשל: *השתק 0541234567*');
    const conv = await getConv(ctx.env, phone);
    conv.humanUntil = cmd0 === 'השתק' ? ctx.now + 30 * 864e5 : 0;
    await saveConv(ctx.env, conv, ctx.now);
    return reply(cmd0 === 'השתק' ? `🤫 הבוט שותק בשיחה עם ${localPhone(phone)} (עד *הפעל ${localPhone(phone)}*).` : `🤖 הבוט חזר לענות ל-${localPhone(phone)}.`);
  }
  if (cmd0 === 'הסר') {
    const phone = normalizePhone(rest);
    if (!phone) return reply('צריך מספר טלפון. למשל: *הסר 0541234567*');
    await setOptOut(ctx.env, phone, true, ctx.now);
    await logEvent(ctx.env, 'optout', { phone, meta: { by: 'owner' } }, ctx.now);
    return reply(`🙅 ${localPhone(phone)} לא תקבל יותר הודעות פרסום.`);
  }

  return reply(HELP);
}

export { getSetting, putSetting };
