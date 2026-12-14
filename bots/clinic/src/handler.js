// A message from a customer: buttons and opt-outs are handled in code (fast, exact);
// everything else goes to the AI receptionist.

import { reply, FALLBACK_REPLY } from './agent.js';
import { getConv, saveConv, logEvent, setOptOut, q, getAppt, setApptStatus, acquireLock, releaseLock, hasEvent, recentlyAlerted, markAlerted } from './store.js';
import { sendText, sendButtons } from './whatsapp.js';
import { heWhen, israelToday, HOUR, DAY } from './time.js';
import { serviceById } from './slots.js';
import { clinicOpen, cancelAppointment } from './booking.js';
import { answerOffer } from './waitlist.js';
import { notifyOwner, reportProblem } from './notify.js';
import { transcribe, imageBlock } from './media.js';
import { handleOwner, isOwner } from './owner.js';
import { missedCallNote } from './missedcall.js';
import { syncAppt } from './gcal.js';

const OPT_OUT = /^\s*(הסר|הסירו|הסירי|הסרה|להסיר|תסירו|תסירי|stop|unsubscribe|הפסק|תפסיקו)[\s.!]*$/i;
const LIVE = ['pending', 'booked', 'confirmed'];

export async function handleMessage(ctx, msg) {
  if (isOwner(ctx.clinic, msg.from)) {
    const t = (msg.text || '').trim();
    if (!/^בדיקה\s/.test(t)) return handleOwner(ctx, msg);
    msg = { ...msg, text: t.replace(/^בדיקה\s+/, '') }; // the owner tries the bot as a customer
  }
  if (msg.type === 'reaction' || (msg.type === 'unsupported' && !msg.text)) return;

  const phone = msg.from;
  const locked = await acquireLock(ctx.env, phone);
  try {
    const conv = await getConv(ctx.env, phone);
    ctx.phone = phone;
    ctx.conv = conv;
    ctx.channel = msg.channel || 'whatsapp';
    ctx.profileName = msg.name || '';
    ctx.knownPhone = String(phone).startsWith('ig:') ? null : phone;
    const prevUserAt = conv.lastUserAt || 0;
    const firstInWhile = !prevUserAt || ctx.now - prevUserAt > 12 * HOUR;
    conv.lastUserAt = ctx.now;
    conv.nudges = 0;

    // ---- buttons ----
    if (msg.payload) {
      const handled = await handleButton(ctx, msg.payload, msg.text);
      if (handled) { await saveConv(ctx.env, conv, ctx.now); return; }
    }

    // ---- "הסר" ----
    if (OPT_OUT.test(msg.text || '')) {
      await optOut(ctx, msg.text);
      await saveConv(ctx.env, conv, ctx.now);
      return;
    }

    // ---- campaign reply bookkeeping ----
    const notes = [];
    if (conv.campaignId && ctx.now - conv.campaignAt < (ctx.clinic.winback?.attributionDays ?? 21) * DAY) {
      const first = await q.run(ctx.env, 'UPDATE campaign_sends SET replied_at = ? WHERE campaign_id = ? AND phone = ? AND replied_at IS NULL', ctx.now, conv.campaignId, phone);
      if (first) await logEvent(ctx.env, 'campaign_reply', { phone, meta: { campaign: conv.campaignId } }, ctx.now);
      const send = await q.first(ctx.env, 'SELECT params FROM campaign_sends WHERE campaign_id = ? AND phone = ?', conv.campaignId, phone);
      const p = send?.params ? JSON.parse(send.params) : {};
      if (ctx.now - conv.campaignAt < 3 * DAY) {
        notes.push(`[היא עונה להודעה ששלחנו לה ${p.kind === 'recall' ? 'על הטיפול הבא שלה' : 'להחזרת לקוחות ותיקות'}${p.service ? ` (הטיפול האחרון: ${p.service})` : ''}: "פתחנו כמה תורים פנויים לשבועיים הקרובים, לשמור לך אחד?". אם היא רוצה, עוזרים לה לקבוע מיד.]`);
      }
    }

    // ---- who / when ----
    if (!clinicOpen(ctx.clinic, ctx.now)) {
      ctx.afterHours = true;
      if (firstInWhile && !(await hasEvent(ctx.env, 'after_hours_lead', phone, ctx.now - 12 * HOUR))) {
        await logEvent(ctx.env, 'after_hours_lead', { phone }, ctx.now);
      }
    }
    if (conv.isNew) await logEvent(ctx.env, 'lead', { phone, meta: { channel: ctx.channel } }, ctx.now);
    const mc = await missedCallNote(ctx, phone, prevUserAt);
    if (mc) { notes.push(mc); ctx.source = 'missed_call'; }
    if (conv.context) { notes.push(conv.context); conv.context = ''; }

    // ---- the owner is talking to her: stay quiet ----
    if ((conv.humanUntil || 0) > ctx.now) {
      conv.messages.push({ role: 'user', text: msg.text || `[${msg.type}]` });
      await saveConv(ctx.env, conv, ctx.now);
      return;
    }

    // ---- voice notes, photos, files ----
    let text = (msg.text || '').trim();
    // A button that falls through to the AI ("yes" on a campaign, "change time"): say what she tapped.
    if (msg.payload) text = `[לחצה על הכפתור "${text || msg.payload}"]`;
    // A customer from the clinic's own list: the AI knows her name (and asks only to confirm it).
    if (!conv.name && !ctx.knownPhone?.startsWith('ig:')) {
      const c = ctx.knownPhone ? await q.first(ctx.env, 'SELECT name FROM clients WHERE phone = ?', ctx.knownPhone) : null;
      if (c?.name && c.name.trim().split(/\s+/).length >= 2) ctx.listName = c.name.trim();
    }
    const images = [];
    const media = msg.mediaId || (msg.mediaUrl ? { url: msg.mediaUrl } : null);
    if (msg.type === 'audio' && media) {
      try { text = `[הודעה קולית, תמלול:] ${await transcribe(ctx.env, media)}`; }
      catch (e) { await reportProblem(ctx, 'תמלול הודעה קולית נכשל', e.message); text = '[הלקוחה שלחה הודעה קולית שלא הצלחנו לשמוע. בקשי בעדינות שתכתוב במילים.]'; }
    } else if (msg.type === 'image' && media) {
      try { images.push(await imageBlock(ctx.env, media)); text = `[הלקוחה שלחה תמונה${msg.caption ? ` עם הכיתוב: ${msg.caption}` : ''}. אם זה נראה כמו תגובה עורית אחרי טיפול, זה עניין ל-notify_owner (urgent).]`; }
      catch { text = '[הלקוחה שלחה תמונה שלא נפתחה. בקשי שתתאר במילים.]'; }
    } else if (msg.type === 'document') {
      text = '[הלקוחה שלחה קובץ. אי אפשר לפתוח קבצים כאן: בקשי שתכתוב במילים במה אפשר לעזור.]';
    } else if (!text) {
      text = '[הודעה בלי טקסט (סטיקר/מיקום/איש קשר). ענה בחום ושאל במה אפשר לעזור.]';
    }

    ctx.note = notes.join('\n');
    let out;
    try { out = await reply(ctx, text, images); }
    catch (e) {
      out = { text: FALLBACK_REPLY, problem: `שגיאה בחיבור ל-AI: ${e.message}` };
      conv.messages.push({ role: 'user', text }, { role: 'assistant', text: FALLBACK_REPLY });
    }
    // While the AI is down she gets the "we'll get back to you" once, not after every message.
    const isFallback = out.text === FALLBACK_REPLY;
    if (!isFallback || !(await recentlyAlerted(ctx.env, `fallback:${phone}`, 30 * 60e3, ctx.now))) await sendText(ctx.env, phone, out.text);
    if (isFallback) await markAlerted(ctx.env, `fallback:${phone}`, ctx.now);
    conv.botAt = Date.now();
    await saveConv(ctx.env, conv, ctx.now);
    if (out.problem) {
      await reportProblem(ctx, 'הבוט לא הצליח לענות', out.problem, { customer: phone });
      // One alert per customer per half hour, not one per message.
      if (await recentlyAlerted(ctx.env, `fail:${phone}`, 30 * 60e3, ctx.now)) return;
      await markAlerted(ctx.env, `fail:${phone}`, ctx.now);
      await notifyOwner(ctx, `⚠️ לא הצלחתי לענות כמו שצריך ל${conv.name || 'לקוחה'} (${phone.startsWith('ig:') ? 'אינסטגרם' : '+' + phone}).\nההודעה שלה: "${(msg.text || '').slice(0, 200)}"\nכדאי לחזור אליה.${phone.startsWith('ig:') ? '' : `\nhttps://wa.me/${phone}`}`);
    }
  } finally {
    if (locked) await releaseLock(ctx.env, phone);
  }
}

async function optOut(ctx, raw) {
  await setOptOut(ctx.env, ctx.phone, true, ctx.now);
  await q.run(ctx.env, 'UPDATE campaign_sends SET opted_out = 1 WHERE phone = ? AND sent_at >= ?', ctx.phone, ctx.now - 30 * DAY);
  await logEvent(ctx.env, 'optout', { phone: ctx.phone }, ctx.now);
  const t = 'הוסרת מרשימת ההודעות שלנו ✓ לא נשלח לך יותר הודעות פרסום.\nתזכורות לתורים שקבעת ימשיכו להגיע, ואם תרצי לקבוע תור פשוט כתבי כאן.';
  await sendText(ctx.env, ctx.phone, t);
  ctx.conv.messages.push({ role: 'user', text: raw || 'הסר' }, { role: 'assistant', text: t });
}

// Returns true when the tap was fully handled here.
async function handleButton(ctx, payload, title) {
  const say = async (text, buttons) => {
    if (buttons) await sendButtons(ctx.env, ctx.phone, text, buttons); else await sendText(ctx.env, ctx.phone, text);
    ctx.conv.messages.push({ role: 'user', text: title || payload }, { role: 'assistant', text });
    ctx.conv.botAt = Date.now();
  };
  const [kind, id, extra] = String(payload).split(':');

  // Win-back / recall template buttons.
  if (kind === 'w') {
    if (id === 'stop') { await optOut(ctx, title); return true; }
    if (id === 'n') { await say('בסדר גמור 🙂 כשיתאים לך, פשוט כתבי כאן ונמצא זמן.'); return true; }
    return false; // "yes": the AI takes it from here, with the campaign note
  }

  // Waitlist offers.
  if (kind === 'o') {
    const r = await answerOffer(ctx, id, extra === 'y', ctx.phone);
    await say(r.text);
    return true;
  }

  // Reminder buttons: c = confirm, r = change, x = cancel (asks again), xx = really cancel, k = keep.
  if (['c', 'r', 'x', 'xx', 'k'].includes(kind)) {
    const a = await getAppt(ctx.env, id);
    if (!a || a.phone !== ctx.phone) return false;
    const live = LIVE.includes(a.status) && a.end > ctx.now;
    const when = heWhen(a.start, ctx.now);
    if (!live) {
      await say(a.status === 'cancelled' ? 'התור הזה כבר בוטל. רוצה שנמצא מועד חדש?' : 'התור הזה כבר עבר. אפשר לכתוב לי אם רוצים לקבוע חדש 🙂');
      return true;
    }
    if (kind === 'c' || kind === 'k') {
      if (a.status === 'booked') {
        await setApptStatus(ctx.env, a.id, 'confirmed', ctx.now);
        await logEvent(ctx.env, 'confirmed', { phone: ctx.phone, apptId: a.id }, ctx.now);
        try { await syncAppt(ctx, { ...a, status: 'confirmed' }); } catch { /* the calendar title doesn't change */ }
      }
      const s = serviceById(ctx.clinic, a.serviceId);
      await say(`מעולה, מחכות לך ${when} 🌸${s?.prep ? `\nתזכורת קטנה: ${s.prep}` : ''}\n📍 ${ctx.clinic.address}`);
      return true;
    }
    if (kind === 'x') {
      await say(`לבטל את התור ל${a.serviceName} ${when}?\nאפשר גם להזיז למועד אחר במקום.`, [
        { id: `xx:${a.id}`, title: 'כן, לבטל' }, { id: `r:${a.id}`, title: 'להזיז מועד' }, { id: `k:${a.id}`, title: 'לא, טעות' },
      ]);
      return true;
    }
    if (kind === 'xx') {
      const r = await cancelAppointment(ctx, a, { by: 'customer', reason: 'reminder button' });
      if (r.error) { await say('התור הזה כבר לא פעיל. רוצה שנמצא מועד חדש?'); return true; }
      await notifyOwner(ctx, `❌ *ביטול תור* (מהתזכורת)\n${a.name || 'לקוחה'} · ${a.serviceName}\n${when}${r.late ? '\n⚠️ ביטול מאוחר' : ''}`);
      await say(`ביטלתי את התור ✓${r.late && ctx.clinic.cancellation?.policy ? `\n${ctx.clinic.cancellation.policy}` : ''}\nכשתרצי לקבוע מועד חדש, פשוט כתבי כאן.`);
      return true;
    }
    if (kind === 'r') {
      ctx.conv.context = `[היא לחצה "שינוי מועד" על התור ${a.id} (${a.serviceName}, ${when}). שאלי איזה יום ושעה נוחים לה, בדקי ב-find_slots, והזיזי עם reschedule_appointment. אל תבטלי לפני שיש מועד חדש.]`;
      return false; // the AI asks when suits her
    }
  }
  return false;
}

export { israelToday };
