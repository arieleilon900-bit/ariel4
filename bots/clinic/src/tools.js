// Tools the model can call. Times, prices and availability are always computed here in
// code; the model only chooses what to ask for and how to say it.

import { serviceById, providerById, providersFor, pickOptions, priceText } from './slots.js';
import { israelToday, addDays, parseLocal, localIso, heWhen, israelParts, normalizePhone, isIsraeliMobile, localPhone, HOUR } from './time.js';
import { availability, bookAppointment, cancelAppointment, rescheduleAppointment, customerAppointments, ownerNewBookingAlert, getAppt } from './booking.js';
import { joinWaitlist } from './waitlist.js';
import { notifyOwner } from './notify.js';
import { logEvent, setOptOut, q } from './store.js';

// "Nothing" is an empty value ("" or []), not null: strict tool schemas allow only a few
// union (nullable) fields in total, and these tools need none.
const day = { type: 'string', description: 'YYYY-MM-DD, או "" אם לא צוין' };
const nullable = (d) => ({ type: 'string', description: d.replace(/,? ?או null$|, אחרת null$/, '') + ' ("" אם אין)' });

export function toolsFor(clinic) {
  const serviceIds = (clinic.services || []).map(s => s.id);
  const providerIds = (clinic.providers || []).map(p => p.id);
  const many = providerIds.length > 1;
  const service = { type: 'string', enum: serviceIds, description: 'מזהה הטיפול מהרשימה' };
  const provider = many
    ? { type: 'string', enum: [...providerIds, ''], description: 'רק אם הלקוחה ביקשה מטפלת מסוימת, אחרת ""' }
    : { type: 'string', enum: [''], description: 'תמיד ""' };
  const T = [
    {
      name: 'find_slots',
      description: 'מחזיר מועדים פנויים אמיתיים לטיפול. חובה לקרוא לו לפני שמציעים שעה. אף פעם לא ממציאים שעה.',
      strict: true,
      input_schema: {
        type: 'object', additionalProperties: false,
        properties: {
          service_id: service,
          from_day: day, to_day: day,
          part_of_day: { type: 'string', enum: ['morning', 'noon', 'evening', 'any'], description: 'בוקר (עד 12), צהריים (12-16), ערב (מ-16), או any' },
          weekdays: { type: 'array', items: { type: 'integer' }, description: 'ימים מבוקשים 0=ראשון..6=שבת, או [] אם לא צוין' },
          after: nullable('לא לפני השעה HH:MM, או null'),
          before: nullable('להסתיים עד HH:MM, או null'),
          provider_id: provider,
        },
        required: ['service_id', 'from_day', 'to_day', 'part_of_day', 'weekdays', 'after', 'before', 'provider_id'],
      },
    },
    {
      name: 'book_appointment',
      description: 'קובע תור. קוראים רק אחרי שהלקוחה בחרה מועד מתוך find_slots ואמרה במפורש שהיא רוצה אותו, ויש שם מלא. בודק זמינות בעצמו ברגע הקביעה (אין צורך ב-find_slots נוסף), ואם נתפס מחזיר חלופות.',
      strict: true,
      input_schema: {
        type: 'object', additionalProperties: false,
        properties: {
          service_id: service,
          start: { type: 'string', description: 'המועד בדיוק כפי שחזר מ-find_slots: YYYY-MM-DDTHH:MM' },
          full_name: { type: 'string' },
          provider_id: provider,
          intake_answers: nullable('התשובות של הלקוחה לשאלות ההתאמה של הטיפול (אם יש לטיפול שאלות), במילים שלה'),
          notes: nullable('בקשה מיוחדת או אזור הטיפול, או null'),
          phone: nullable('רק באינסטגרם: מספר הנייד שהלקוחה נתנה. בוואטסאפ ריק'),
        },
        required: ['service_id', 'start', 'full_name', 'provider_id', 'intake_answers', 'notes', 'phone'],
      },
    },
    {
      name: 'my_appointments',
      description: 'התורים העתידיים של הלקוחה הזו (לבדיקה, שינוי או ביטול).',
      strict: true,
      input_schema: { type: 'object', additionalProperties: false, properties: { phone: nullable('רק באינסטגרם: הנייד שהלקוחה נתנה, אחרת null') }, required: ['phone'] },
    },
    {
      name: 'cancel_appointment',
      description: 'מבטל תור של הלקוחה. קוראים רק אחרי שהיא אישרה במפורש שהיא רוצה לבטל (ואחרי שהצעת לה לשנות מועד במקום).',
      strict: true,
      input_schema: { type: 'object', additionalProperties: false, properties: { appointment_id: { type: 'string' }, reason: nullable('הסיבה אם אמרה, אחרת null') }, required: ['appointment_id', 'reason'] },
    },
    {
      name: 'reschedule_appointment',
      description: 'מעביר תור קיים למועד חדש שהוצע מ-find_slots. בודק זמינות בעצמו (אין צורך ב-find_slots נוסף). התור הישן מתבטל רק אם החדש נקבע.',
      strict: true,
      input_schema: {
        type: 'object', additionalProperties: false,
        properties: { appointment_id: { type: 'string' }, new_start: { type: 'string', description: 'YYYY-MM-DDTHH:MM מתוך find_slots' } },
        required: ['appointment_id', 'new_start'],
      },
    },
    {
      name: 'join_waitlist',
      description: 'רושם את הלקוחה לרשימת המתנה: אם יתפנה תור שמתאים לה, היא תקבל הודעה. רק אחרי שהסכימה.',
      strict: true,
      input_schema: {
        type: 'object', additionalProperties: false,
        properties: {
          service_id: service, from_day: day, to_day: day,
          part_of_day: { type: 'string', enum: ['morning', 'noon', 'evening', 'any'] },
          provider_id: provider, full_name: nullable('שם אם ידוע, אחרת null'),
          intake_answers: nullable('בטיפול עם שאלות התאמה ופעם ראשונה: התשובות שלה, אחרת null'),
        },
        required: ['service_id', 'from_day', 'to_day', 'part_of_day', 'provider_id', 'full_name', 'intake_answers'],
      },
    },
    {
      name: 'notify_owner',
      description: `מעביר ל${clinic.ownerName || 'בעלת הקליניקה'} משהו שהבוט לא עונה עליו: שאלה רפואית, תגובה עורית או כאב אחרי טיפול, תלונה, בקשה לדבר עם אדם, שאלת מחיר שאין לה תשובה ברשימה, או כל דבר שלא בטוח.`,
      strict: true,
      input_schema: {
        type: 'object', additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['medical', 'complaint', 'human', 'price', 'other'] },
          urgent: { type: 'boolean', description: 'true לתגובה חריגה אחרי טיפול, כאב חזק, כוויה, או תלונה קשה' },
          summary: { type: 'string', description: 'מה הלקוחה צריכה, במשפט או שניים, בעברית' },
          full_name: nullable('שם אם ידוע, אחרת null'),
          phone: nullable('רק באינסטגרם: נייד אם נתנה, אחרת null'),
        },
        required: ['kind', 'urgent', 'summary', 'full_name', 'phone'],
      },
    },
    {
      name: 'opt_out_marketing',
      description: 'הלקוחה ביקשה לא לקבל יותר הודעות פרסום (מבצעים, החזרת לקוחות). תזכורות לתורים שלה ימשיכו.',
      strict: true,
      input_schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
    },
  ];
  if (!(clinic.waitlist?.enabled ?? true)) return T.filter(t => t.name !== 'join_waitlist');
  return T;
}

const err = (error, extra = {}) => ({ error, ...extra });

// Who the customer is: WhatsApp gives the phone; Instagram needs it from the chat.
function customerPhone(ctx, given) {
  if (!String(ctx.phone).startsWith('ig:')) return ctx.phone;
  const p = normalizePhone(given || '');
  return p && isIsraeliMobile(p) ? p : null;
}

const optionOut = (ctx, s) => ({
  start: localIso(s.start), label: heWhen(s.start, ctx.now),
  ...((ctx.clinic.providers || []).length > 1 ? { provider: providerById(ctx.clinic, s.providerId)?.name } : {}),
});

const apptOut = (ctx, a) => ({
  id: a.id, service: a.serviceName, when: heWhen(a.start, ctx.now), start: localIso(a.start),
  status: a.status === 'pending' ? 'ממתין לאישור הקליניקה' : a.status === 'confirmed' ? 'אושר הגעה' : 'נקבע',
  provider: (ctx.clinic.providers || []).length > 1 ? providerById(ctx.clinic, a.providerId)?.name : undefined,
});

async function findSlots(ctx, i) {
  const service = serviceById(ctx.clinic, i.service_id);
  if (!service) return err('unknown_service');
  const today = israelToday(ctx.now);
  const from = i.from_day && i.from_day >= today ? i.from_day : today;
  let to = i.to_day && i.to_day >= from ? i.to_day : addDays(from, 13);
  if (to > addDays(from, 31)) to = addDays(from, 31);
  const prefs = { partOfDay: i.part_of_day, after: i.after, before: i.before, days: i.weekdays };
  let slots;
  try { slots = await availability(ctx, service, { fromDay: from, toDay: to, providerId: i.provider_id || null }); }
  catch (e) { if (e.code === 'calendar_unavailable') return err('calendar_unavailable', { say: 'אי אפשר לבדוק את היומן כרגע. אמרי שבודקים וחוזרים אליה בהקדם, וקראי ל-notify_owner.' }); throw e; }
  let options = pickOptions(slots, prefs, 6);
  let widened = false;
  if (!options.length) {
    // Nothing that matches: the next free ones in the following month, with and without the preference.
    const later = await availability(ctx, service, { fromDay: addDays(to, 1), toDay: addDays(to, 30), providerId: i.provider_id || null }).catch(() => []);
    options = pickOptions(later, prefs, 4);
    if (!options.length) options = pickOptions([...slots, ...later], {}, 4);
    widened = true;
  }
  const out = {
    service: service.name, duration_min: service.durationMin, price: priceText(service),
    options: options.map(s => optionOut(ctx, s)),
  };
  if (widened) out.note = options.length ? `אין מועד פנוי שמתאים בדיוק לבקשה (${from}${to !== from ? ' עד ' + to : ''}${i.after ? ' אחרי ' + i.after : ''}${i.before ? ' לפני ' + i.before : ''}). אלה הקרובים ביותר. מועדים שהוצעו קודם מחיפוש אחר עדיין תקפים: אל תתנצלי עליהם.` : 'אין מועדים פנויים בחודש וחצי הקרובים.';
  if (!options.length && (ctx.clinic.waitlist?.enabled ?? true)) out.waitlist = 'אפשר להציע רשימת המתנה (join_waitlist).';
  return out;
}

// First time in a treatment: a consultation first (firstVisit), and the suitability questions.
// "Before" means a visit in our records (bookings) or in the imported customer list.
async function firstTimeGate(ctx, service, phone, intakeAnswers) {
  const had = async (ids) => !!(await q.first(ctx.env, `SELECT 1 AS x FROM appointments WHERE phone = ? AND service_id IN (${ids.map(() => '?').join(',')}) AND status IN ('booked','confirmed') AND start_ms < ? LIMIT 1`, phone, ...ids, ctx.now))
    || !!(await q.first(ctx.env, `SELECT 1 AS x FROM clients WHERE phone = ? AND (last_service_id IN (${ids.map(() => '?').join(',')}) OR last_service IN (${ids.map(() => '?').join(',')})) LIMIT 1`, phone, ...ids, ...ids.map(id => serviceById(ctx.clinic, id)?.name || id)));
  if (service.firstVisit && !(await had([service.id, service.firstVisit]))) {
    const first = serviceById(ctx.clinic, service.firstVisit);
    return err('needs_first_visit', { say: `ללקוחה חדשה בטיפול הזה קובעים קודם ${first?.name || 'פגישת ייעוץ'} (service_id: ${service.firstVisit}). הציעי את זה ובדקי מועדים.` });
  }
  if (service.intake?.length && !String(intakeAnswers || '').trim() && !(await had([service.id]))) {
    return err('intake_required', { questions: service.intake, say: 'לפני קביעה ראשונה שאלי את שאלות ההתאמה (בהודעה אחת, קצר) והעבירי את התשובות ב-intake_answers.' });
  }
  return null;
}

async function bookTool(ctx, i) {
  const service = serviceById(ctx.clinic, i.service_id);
  if (!service) return err('unknown_service');
  const phone = customerPhone(ctx, i.phone);
  if (!phone) return err('need_phone', { say: 'בקשי מספר נייד ישראלי, כי האישור והתזכורת נשלחים בוואטסאפ.' });
  const start = parseLocal(i.start);
  if (!start) return err('bad_start', { say: 'השתמשי במועד בדיוק כפי שחזר מ-find_slots.' });
  const name = String(i.full_name || '').trim();
  if ((ctx.clinic.booking?.askFullName ?? true) && name.split(/\s+/).length < 2) return err('need_full_name', { say: 'בקשי שם מלא (פרטי ומשפחה).' });

  const gate = await firstTimeGate(ctx, service, phone, i.intake_answers);
  if (gate) return gate;
  const live = await customerAppointments(ctx, phone);
  if (live.length >= 4) return err('too_many', { say: 'יש לה כבר כמה תורים עתידיים. בדקי איתה, ואם צריך העבירי ל-notify_owner.' });
  if (live.some(a => a.serviceId === service.id && Math.abs(a.start - start) < 24 * HOUR)) return err('duplicate', { appointments: live.map(a => apptOut(ctx, a)) });

  const notes = [i.notes, i.intake_answers ? `שאלות התאמה: ${i.intake_answers}` : ''].filter(Boolean).join(' | ');
  const r = await bookAppointment(ctx, {
    service, start, providerId: i.provider_id || null, phone, name, notes,
    source: ctx.source || 'bot', afterHours: !!ctx.afterHours,
  });
  if (r.error === 'slot_taken') {
    return err('slot_taken', { say: 'המועד הזה נתפס הרגע. הציעי את החלופות.', alternatives: (r.alternatives || []).map(s => optionOut(ctx, s)) });
  }
  if (r.error) return err(r.error, { say: 'אי אפשר לקבוע כרגע. אמרי שבודקים וחוזרים אליה, וקראי ל-notify_owner.' });
  if (!ctx.conv.name) ctx.conv.name = name;
  await ownerNewBookingAlert(ctx, r.appt, ctx.afterHours ? '\n🌙 נקבע מחוץ לשעות הפעילות' : '');
  const pending = r.appt.status === 'pending';
  return {
    booked: !pending, pending, id: r.appt.id, service: service.name, when: heWhen(r.appt.start, ctx.now),
    address: ctx.clinic.address, directions: ctx.clinic.directions || undefined, prep: service.prep || undefined,
    provider: (ctx.clinic.providers || []).length > 1 ? providerById(ctx.clinic, r.appt.providerId)?.name : undefined,
    say: pending
      ? `התור נרשם וממתין לאישור של ${ctx.clinic.ownerName || 'הקליניקה'}. אמרי לה שתקבל אישור בוואטסאפ.`
      : 'התור נקבע. אשרי לה בקצרה: טיפול, יום ושעה, כתובת, והכנה אם יש. ציייני שתקבל תזכורת יום לפני.',
  };
}

async function myAppointments(ctx, i) {
  const phone = customerPhone(ctx, i.phone);
  if (!phone) return err('need_phone');
  const list = await customerAppointments(ctx, phone);
  return { appointments: list.map(a => apptOut(ctx, a)) };
}

async function ownAppt(ctx, id) {
  const a = await getAppt(ctx.env, id);
  const mine = a && (a.phone === ctx.phone || a.phone === ctx.knownPhone);
  if (!mine || !['pending', 'booked', 'confirmed'].includes(a.status) || a.end < ctx.now) return null;
  return a;
}

async function cancelTool(ctx, i) {
  const a = await ownAppt(ctx, i.appointment_id);
  if (!a) return err('not_found', { say: 'קראי ל-my_appointments כדי למצוא את התור הנכון.' });
  const r = await cancelAppointment(ctx, a, { by: 'customer', reason: i.reason || '' });
  if (r.error) return err(r.error);
  await notifyOwner(ctx, `❌ *ביטול תור*\n${a.name || 'לקוחה'} · ${a.serviceName}\n${heWhen(a.start, ctx.now)}${r.late ? '\n⚠️ ביטול מאוחר (פחות מ-' + (ctx.clinic.cancellation?.freeUntilHours ?? 24) + ' שעות לפני)' : ''}${i.reason ? `\nסיבה: ${i.reason}` : ''}${(ctx.clinic.waitlist?.enabled ?? true) ? '\nהצעתי את השעה שהתפנתה לרשימת ההמתנה.' : ''}`);
  return { cancelled: true, late: r.late, policy: r.late ? ctx.clinic.cancellation?.policy : undefined, say: 'אשרי את הביטול בקצרה והציעי לקבוע מועד חדש.' };
}

async function rescheduleTool(ctx, i) {
  const a = await ownAppt(ctx, i.appointment_id);
  if (!a) return err('not_found', { say: 'קראי ל-my_appointments כדי למצוא את התור הנכון.' });
  const service = serviceById(ctx.clinic, a.serviceId);
  const start = parseLocal(i.new_start);
  if (!service || !start) return err('bad_start');
  const r = await rescheduleAppointment(ctx, a, service, start);
  if (r.error === 'slot_taken') return err('slot_taken', { alternatives: (r.alternatives || []).map(s => optionOut(ctx, s)) });
  if (r.error) return err(r.error);
  await notifyOwner(ctx, `🔁 *תור הוזז*\n${a.name || 'לקוחה'} · ${a.serviceName}\nמ: ${heWhen(a.start, ctx.now)}\nל: ${heWhen(r.appt.start, ctx.now)} (${r.appt.id})`);
  return { moved: true, id: r.appt.id, when: heWhen(r.appt.start, ctx.now), pending: r.appt.status === 'pending' };
}

async function waitlistTool(ctx, i) {
  const service = serviceById(ctx.clinic, i.service_id);
  if (!service) return err('unknown_service');
  const phone = customerPhone(ctx, null) || ctx.knownPhone;
  if (!phone) return err('need_phone');
  // The same first-time rules as booking: a waitlist offer books instantly.
  const gate = await firstTimeGate(ctx, service, phone, i.intake_answers);
  if (gate) return gate;
  const r = await joinWaitlist(ctx, { phone, name: i.full_name || ctx.conv.name, serviceId: service.id, providerId: i.provider_id || null, fromDay: i.from_day, toDay: i.to_day, partOfDay: i.part_of_day, notes: i.intake_answers || '' });
  return { joined: true, from: r.from, to: r.to, say: 'אמרי לה שתקבל הודעה כאן אם יתפנה מועד מתאים, בלי להבטיח שיתפנה.' };
}

async function notifyTool(ctx, i) {
  const phone = String(ctx.phone).startsWith('ig:') ? normalizePhone(i.phone || '') : ctx.phone;
  const label = { medical: '🩺 שאלה רפואית', complaint: '😟 תלונה', human: '🙋 מבקשת לדבר איתך', price: '💬 שאלת מחיר', other: '💬 צריך אותך' }[i.kind] || '💬';
  const lines = [
    `${i.urgent ? '🚨 *דחוף* · ' : ''}*${label}*`,
    `${i.full_name || ctx.conv.name || ''}${phone ? ` · ${localPhone(phone)}` : ''}`.trim(),
    i.summary,
    phone ? `https://wa.me/${phone}` : String(ctx.phone).startsWith('ig:') ? 'הפנייה הגיעה באינסטגרם (הודעה פרטית).' : '',
  ].filter(Boolean);
  await notifyOwner(ctx, lines.join('\n'));
  await logEvent(ctx.env, 'handoff', { phone: ctx.phone, meta: { kind: i.kind, urgent: i.urgent } }, ctx.now);
  return { sent: true, say: `אמרי לה ש${ctx.clinic.ownerName || 'הצוות'} תחזור אליה${i.urgent ? ' בהקדם האפשרי' : ''}.` };
}

async function optOutTool(ctx) {
  await setOptOut(ctx.env, ctx.phone, true, ctx.now);
  await logEvent(ctx.env, 'optout', { phone: ctx.phone }, ctx.now);
  return { done: true };
}

const HANDLERS = {
  find_slots: findSlots, book_appointment: bookTool, my_appointments: myAppointments, cancel_appointment: cancelTool,
  reschedule_appointment: rescheduleTool, join_waitlist: waitlistTool, notify_owner: notifyTool, opt_out_marketing: optOutTool,
};

export async function runTool(name, input, ctx) {
  const h = HANDLERS[name];
  if (!h) return err('unknown_tool');
  try { return await h(ctx, input || {}); }
  catch (e) {
    console.error('tool failed', name, e);
    return err('internal', { say: 'משהו השתבש. אמרי שבודקים וחוזרים אליה, וקראי ל-notify_owner.' });
  }
}

export { providersFor, israelParts };
