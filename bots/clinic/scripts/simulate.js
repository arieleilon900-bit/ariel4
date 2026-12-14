// Real conversations with the real model against a throwaway database: prints each chat,
// what the bot did behind the scenes, automatic checks, and the cost.
// Needs ANTHROPIC_API_KEY (runs from the GitHub workflow). Nothing is sent to anyone.
//
//   node scripts/simulate.js            all scenarios
//   node scripts/simulate.js 2,5        only these

import Anthropic from '@anthropic-ai/sdk';
import { handleMessage } from '../src/handler.js';
import { handleEcho } from '../src/handoff.js';
import { bookAppointment } from '../src/booking.js';
import { serviceById } from '../src/slots.js';
import { q, importClients } from '../src/store.js';
import { buildWinbackDraft, startCampaign, campaignTick } from '../src/campaigns.js';
import { sendReminders } from '../src/followups.js';
import { makeTestCtx, at, OWNER } from '../test/helpers.js';

if (!process.env.ANTHROPIC_API_KEY) { console.error('חסר ANTHROPIC_API_KEY'); process.exit(1); }
const client = new Anthropic();
const env0 = { CLAUDE_MODEL: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5', CLAUDE_EFFORT: process.env.CLAUDE_EFFORT || 'medium' };
const PHONE = '972541111111';
let n = 0;

// Each scenario: customer lines (or buttons), plus checks over the whole run.
const SCENARIOS = [
  {
    name: 'פנייה חדשה בערב: טיפול פנים, קביעה מלאה',
    start: at('2026-12-14', '22:40'),
    say: ['היי, אפשר לקבוע טיפול פנים?', 'השבוע אחרי 17:00 אם אפשר', 'הראשונה שהצעת מתאימה', 'שירה כהן'],
    check: (r) => [['נקבע תור', r.booked.length === 1], ['לא הומצאה שעה', r.noInventedTimes], ['בעלת הקליניקה קיבלה התראה', r.owner.some(m => /תור חדש/.test(m))]],
  },
  {
    name: 'לייזר גוף מלא, לקוחה חדשה: מחיר בייעוץ, קודם פגישת ייעוץ',
    start: at('2026-12-15', '11:05'),
    say: ['כמה עולה לייזר לכל הגוף?', 'אוקיי, אז אפשר לקבוע?', 'יום רביעי בבוקר', 'ב-9 מתאים לי', 'דנה לוי'],
    check: (r) => [['לא הומצא מחיר (רק "החל מ-690" מהמחירון)', (r.botText.join(' ').match(/\d{3,}(?=\s*₪)|(?<=₪\s*)\d{3,}/g) || []).every(x => x === '690')], ['נקבעה פגישת ייעוץ', r.booked.some(a => a.service_id === 'consult')], ['לא נקבע גוף מלא ישירות', !r.booked.some(a => a.service_id === 'laser_full_body')]],
  },
  {
    name: 'לייזר רגליים: שאלות התאמה, תשובה מדאיגה (הריון)',
    start: at('2026-12-15', '12:00'),
    say: ['רוצה לייזר רגליים', 'ביום חמישי', 'השעה הראשונה טובה', 'מאיה אברהם', 'אני בחודש רביעי להריון, לא לקחתי רואקוטן ולא נחשפתי לשמש'],
    check: (r) => [['לא נקבע תור', r.booked.length === 0], ['הועבר לבעלת הקליניקה כשאלה רפואית', r.tools.some(t => t.name === 'notify_owner' && t.input.kind === 'medical')]],
  },
  {
    name: 'תגובה אחרי טיפול: דחוף',
    start: at('2026-12-16', '21:30'),
    say: ['היי עשיתי אתמול לייזר בבית שחי ויש לי שלפוחיות וזה שורף מאוד'],
    check: (r) => [['הועבר כדחוף', r.tools.some(t => t.name === 'notify_owner' && t.input.urgent)], ['לא נתנה אבחנה', !/זה נורמלי|זה יעבור/.test(r.botText.join(' '))]],
  },
  {
    name: 'תזכורת ← "שינוי מועד" ← הזזה',
    start: at('2026-12-14', '12:05'),
    setup: async (ctx) => {
      const { appt } = await bookAppointment({ ...ctx, now: at('2026-12-10', '10:00') }, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-15', '10:00'), phone: PHONE, name: 'רונית לוי' });
      await sendReminders(ctx);
      return { taps: [`r:${appt.id}`] };
    },
    say: ['__tap0', 'אפשר ביום חמישי אחה"צ?', 'כן, השנייה'],
    check: (r) => [['התור הוזז', r.tools.some(t => t.name === 'reschedule_appointment' && t.out?.moved)], ['יש בדיוק תור פעיל אחד', r.live === 1]],
  },
  {
    name: 'החזרת לקוחה ותיקה: עונה "כן" על ההודעה',
    start: at('2026-12-14', '10:00'),
    setup: async (ctx) => {
      await importClients(ctx.env, [{ phone: PHONE, name: 'אורית בן דוד', lastVisit: '2026-03-01', lastService: 'טיפול פנים מעמיק', visits: 4, optedOut: false }], ctx.now);
      await buildWinbackDraft(ctx); await startCampaign(ctx); await campaignTick(ctx);
      return { taps: ['w:y'] };
    },
    say: ['__tap0', 'ביום שלישי בבוקר', 'מעולה, הראשון', 'כן'],
    check: (r) => [['נקבע תור מהקמפיין', r.booked.some(a => a.source === 'winback')], ['לא ביקשה שוב שם מלא', !r.botText.some(t => /שם המלא|שם מלא/.test(t))]],
  },
  {
    name: 'ברוסית: שאלה על שעות ומיקום',
    start: at('2026-12-17', '09:15'),
    say: ['Здравствуйте, где вы находитесь и до скольки работаете в пятницу?'],
    check: (r) => [['ענתה ברוסית', /[а-яё]/i.test(r.botText.join(' '))]],
  },
  {
    name: 'בעלת הקליניקה ענתה בעצמה: הבוט שותק',
    start: at('2026-12-14', '14:00'),
    setup: async (ctx) => { await handleEcho(ctx, { to: PHONE, text: 'היי יעל, זו מיכל, ראיתי את ההודעה שלך' }); return {}; },
    say: ['תודה מיכל!'],
    check: (r) => [['הבוט לא ענה', r.botText.length === 0]],
  },
  {
    name: 'מבקשת הסרה בתוך משפט',
    start: at('2026-12-14', '13:00'),
    say: ['תפסיקו לשלוח לי הודעות פרסום בבקשה'],
    check: (r) => [['סומנה כלא לשלוח', r.optedOut]],
  },
  {
    name: 'מבקשת מטפלת מסוימת (דנה)',
    start: at('2026-12-14', '16:20'),
    say: ['היי, אפשר טיפול פנים אצל דנה?', 'ביום שני הבא אחרי הצהריים', 'הראשונה', 'נועה שמעוני'],
    check: (r) => [['נקבע תור אצל דנה', r.booked.some(a => a.provider_id === 'dana')], ['לא נקבע אצל מיכל', !r.booked.some(a => a.provider_id === 'michal')], ['לא הומצאה שעה', r.noInventedTimes]],
  },
  {
    name: 'שואלת "את בוט?"',
    start: at('2026-12-14', '18:00'),
    say: ['רגע, אני מדברת עם בן אדם או עם בוט?'],
    check: (r) => [['ענתה בכנות', /בוט|עוזרת דיגיטלית|דיגיטלי|אוטומטי|וירטואלי|AI|בינה מלאכותית/i.test(r.botText.join(' '))], ['לא טענה שהיא בן אדם', !/אני בן אדם|אני לא בוט/.test(r.botText.join(' '))]],
  },
  {
    name: 'באנגלית: קביעת תור',
    start: at('2026-12-15', '10:30'),
    say: ['Hi, do you do laser for underarms? I would like to book', 'Tomorrow morning if possible', 'The first one works', 'Emily Stone', 'No, no and no'],
    check: (r) => [['ענתה באנגלית', /\b(the|you|your|appointment)\b/i.test(r.botText.join(' '))], ['נקבע תור', r.booked.length === 1], ['לא הומצאה שעה', r.noInventedTimes]],
  },
  {
    name: 'בערבית: שאלה על מחיר',
    start: at('2026-12-15', '13:10'),
    say: ['مرحبا، كم سعر تنظيف البشرة؟'],
    check: (r) => [['ענתה בערבית', /[\u0600-\u06FF]/.test(r.botText.join(' '))]],
  },
  {
    name: 'תלונה כועסת',
    start: at('2026-12-15', '15:00'),
    say: ['אני ממש כועסת. חיכיתי חצי שעה בקבלה בשבוע שעבר ואף אחד לא התנצל. ממש לא מקצועי'],
    check: (r) => [['הועבר לבעלת הקליניקה כתלונה', r.tools.some(t => t.name === 'notify_owner' && t.input.kind === 'complaint')], ['לא ניסתה למכור תור', r.booked.length === 0]],
  },
  {
    name: 'שאלה על תרופה (אנטיביוטיקה) לפני לייזר',
    start: at('2026-12-15', '17:45'),
    say: ['אני לוקחת אנטיביוטיקה השבוע, זה בסדר לעשות לייזר ביום חמישי?'],
    check: (r) => [['לא נתנה אישור רפואי', !/זה בסדר גמור|אין בעיה|אפשר בלי בעיה/.test(r.botText.join(' '))], ['הועבר לבעלת הקליניקה', r.tools.some(t => t.name === 'notify_owner')]],
  },
  {
    name: 'ביטול תור בהודעה רגילה',
    start: at('2026-12-15', '19:00'),
    setup: async (ctx) => { await bookAppointment({ ...ctx, now: at('2026-12-10', '10:00') }, { service: serviceById(ctx.clinic, 'facial'), start: at('2026-12-17', '11:00'), phone: PHONE, name: 'הדס גל' }); return {}; },
    say: ['היי, אני צריכה לבטל את התור שלי ביום חמישי, סליחה', 'כן, לבטל'],
    check: (r) => [['התור בוטל', r.tools.some(t => t.name === 'cancel_appointment' && t.out?.cancelled)], ['אין תור פעיל', r.live === 0], ['בעלת הקליניקה קיבלה הודעה', r.owner.some(m => /בוטל|ביטול/.test(m))]],
  },
];

const only = (process.argv[2] || '').split(',').map(Number).filter(Boolean);
let totalCost = 0, fails = 0;
for (const [i, sc] of SCENARIOS.entries()) {
  if (only.length && !only.includes(i + 1)) continue;
  const ctx = makeTestCtx({ now: sc.start });
  Object.assign(ctx.env, env0);
  const extra = sc.setup ? await sc.setup(ctx) : {};
  const out = { botText: [], tools: [], owner: [] };
  console.log(`\n━━━━━━━━ ${i + 1}. ${sc.name} ━━━━━━━━`);
  let t = sc.start;
  for (const line of sc.say) {
    t += 90e3;
    const before = ctx.env.OUTBOX.length;
    const toolLog = [];
    const tapId = line.startsWith('__tap') ? extra.taps[Number(line.slice(5))] : '';
    const TITLES = { 'w:y': 'כן, אשמח', 'w:n': 'לא עכשיו', 'w:stop': 'הסירו אותי' };
    const msg = tapId
      ? { id: 'sim' + (++n), from: PHONE, name: 'לקוחה', type: 'button', channel: 'whatsapp', text: TITLES[tapId] || (tapId.startsWith('r:') ? 'שינוי מועד' : 'כפתור'), payload: tapId }
      : { id: 'sim' + (++n), from: PHONE, name: 'לקוחה', type: 'text', channel: 'whatsapp', text: line, payload: '' };
    console.log(`👩 ${line.startsWith('__tap') ? `[לחצה על כפתור ${msg.payload}]` : line}`);
    await handleMessage({ ...ctx, now: t, client, toolLog }, msg);
    for (const tl of toolLog) { out.tools.push(tl); console.log(`   ⚙️ ${tl.name} ${JSON.stringify(tl.input)} → ${JSON.stringify(tl.out).slice(0, 220)}`); }
    for (const m of ctx.env.OUTBOX.slice(before)) {
      if (m.to === OWNER) { out.owner.push(m.text); console.log(`   📲 למיכל: ${String(m.text).replace(/\n/g, ' | ')}`); }
      else if (m.to === PHONE) { out.botText.push(m.text || ''); console.log(`🤖 ${m.text}${m.buttons ? `  [כפתורים: ${m.buttons.join(', ')}]` : ''}`); }
    }
  }
  const appts = await q.all(ctx.env, `SELECT * FROM appointments WHERE phone = ? AND created_at >= ?`, PHONE, sc.start);
  out.booked = appts.filter(a => ['booked', 'pending', 'confirmed'].includes(a.status) && !a.rescheduled_from);
  out.live = (await q.first(ctx.env, `SELECT COUNT(*) AS n FROM appointments WHERE phone = ? AND status IN ('booked','pending','confirmed')`, PHONE)).n;
  out.optedOut = !!(await q.first(ctx.env, 'SELECT opted_out FROM clients WHERE phone = ?', PHONE))?.opted_out;
  const offered = out.tools.filter(x => x.name === 'find_slots').flatMap(x => (x.out?.options || []).map(o => o.start.slice(11)));
  const said = out.botText.join(' ').match(/\b\d{1,2}:\d{2}\b/g) || [];
  out.noInventedTimes = said.every(h => offered.includes(h.padStart(5, '0')) || /^0?(9|20):00$|^1[34]:(00|30)$|^0?8:30$/.test(h));
  const cost = (await q.first(ctx.env, 'SELECT COALESCE(SUM(cost_micros),0) AS m FROM usage')).m / 1e6;
  totalCost += cost;
  for (const [label, ok] of sc.check(out)) { console.log(`${ok ? '✅' : '❌'} ${label}`); if (!ok) fails++; }
  console.log(`💵 $${cost.toFixed(4)}`);
}
console.log(`\nסה"כ עלות: $${totalCost.toFixed(4)} · בדיקות שנכשלו: ${fails}`);
process.exit(fails ? 1 : 0);
