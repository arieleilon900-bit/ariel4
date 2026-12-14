// WhatsApp templates: the only way to message a customer who hasn't written in 24 hours.
// `npm run setup` (scripts/setup-templates.js) submits these to Meta for approval.
// Wording is gender-neutral on purpose (one approved text for every customer).
//
// MARKETING templates open with the word "פרסומת" (Israeli spam law, section 30A) and say
// how to stop. A lawyer approves the final wording before the first campaign.

export const TEMPLATE_DEFS = [
  {
    key: 'reminder', name: 'clinic_reminder_v1', category: 'UTILITY',
    body: 'היי {{1}}, תזכורת מ{{2}}:\nיש לך תור ל{{3}} {{4}}.\n\nנשמח לאישור הגעה 🙏',
    buttons: ['אישור הגעה ✅', 'שינוי מועד', 'ביטול התור'],
    example: ['שירה', 'קליניקת אור', 'טיפול פנים', 'מחר, יום שלישי 16/12 ב-10:30'],
  },
  {
    key: 'winback', name: 'clinic_winback_v1', category: 'MARKETING', header: 'פרסומת',
    body: 'היי {{1}} 💛\nכאן {{2}}. עברו {{3}} מאז הטיפול האחרון שלך אצלנו ({{4}}).\nפתחנו כמה תורים פנויים לשבועיים הקרובים, לשמור לך אחד?\n\nכדי להפסיק לקבל מאיתנו הודעות כאלה אפשר לענות "הסר".',
    buttons: ['כן, אשמח', 'לא עכשיו', 'הסר'],
    example: ['שירה', 'קליניקת אור', '4 חודשים', 'הסרת שיער בלייזר'],
  },
  {
    key: 'winback_generic', name: 'clinic_winback_generic_v1', category: 'MARKETING', header: 'פרסומת',
    body: 'היי {{1}} 💛\nכאן {{2}}, מזמן לא התראינו!\nפתחנו כמה תורים פנויים לשבועיים הקרובים, לשמור לך אחד?\n\nכדי להפסיק לקבל מאיתנו הודעות כאלה אפשר לענות "הסר".',
    buttons: ['כן, אשמח', 'לא עכשיו', 'הסר'],
    example: ['שירה', 'קליניקת אור'],
  },
  {
    key: 'recall', name: 'clinic_recall_v1', category: 'MARKETING', header: 'פרסומת',
    body: 'היי {{1}}, כאן {{2}} 🌸\nהגיע הזמן לטיפול הבא שלך ({{3}}), עברו {{4}} מהקודם.\nלקבוע לך תור?\n\nכדי להפסיק לקבל מאיתנו הודעות כאלה אפשר לענות "הסר".',
    buttons: ['כן, בואו נקבע', 'לא עכשיו', 'הסר'],
    example: ['שירה', 'קליניקת אור', 'הסרת שיער בלייזר', '5 שבועות'],
  },
  {
    key: 'slot_offer', name: 'clinic_slot_offer_v1', category: 'UTILITY',
    body: 'היי {{1}}, ביקשת שנעדכן אם מתפנה תור ל{{2}} ב{{3}}.\nהתפנה עכשיו: {{4}}.\nלשריין לך אותו? התור הולך למי שמאשר ראשון.',
    buttons: ['כן, אני רוצה', 'לא מתאים לי'],
    example: ['שירה', 'טיפול פנים', 'קליניקת אור', 'מחר, יום שלישי 16/12 ב-10:30'],
  },
  {
    key: 'aftercare', name: 'clinic_aftercare_v1', category: 'UTILITY',
    body: 'היי {{1}}, תודה שהגעת היום ל{{2}} 🌿\nכמה דגשים לימים הקרובים: {{3}}\n\nמשהו לא מרגיש תקין? אפשר לכתוב כאן.',
    example: ['שירה', 'קליניקת אור', 'בלי שמש 48 שעות, קרם הגנה'],
  },
  {
    key: 'review', name: 'clinic_review_v1', category: 'MARKETING',
    body: 'היי {{1}}, תודה שבחרת ב{{2}} 💛\nאם נהנית מהטיפול, ביקורת קצרה בגוגל מאוד עוזרת לנו:\n{{3}}\nתודה!',
    example: ['שירה', 'קליניקת אור', 'https://g.page/r/example/review'],
  },
  {
    key: 'booking_ok', name: 'clinic_booking_ok_v1', category: 'UTILITY',
    body: 'היי {{1}}, התור שלך ב{{2}} אושר ✅\n{{3}} {{4}}.\nלשינוי או ביטול אפשר לכתוב כאן.',
    example: ['שירה', 'קליניקת אור', 'טיפול פנים', 'יום שלישי 16/12 ב-10:30'],
  },
  {
    key: 'appt_cancelled', name: 'clinic_appt_cancelled_v1', category: 'UTILITY',
    body: 'היי {{1}}, התור שלך ב{{2}} ({{3}}) בוטל.\nכדי לקבוע מועד חדש אפשר לכתוב כאן ונמצא זמן שנוח לך.',
    example: ['שירה', 'קליניקת אור', 'יום שלישי 16/12 ב-10:30'],
  },
  {
    key: 'missed_call', name: 'clinic_missed_call_v1', category: 'UTILITY',
    body: 'היי, ראינו שהתקשרת ל{{1}} ולא הספקנו לענות 🙏\nאפשר לכתוב כאן במה אפשר לעזור (גם לקבוע תור), ונחזור מיד.',
    example: ['קליניקת אור'],
  },
  {
    key: 'owner_alert', name: 'clinic_owner_alert_v1', category: 'UTILITY',
    body: 'עדכון מהמערכת של הקליניקה:\n{{1}}',
    example: ['תור חדש נקבע: שירה, טיפול פנים, מחר ב-10:30'],
  },
];

// The template to use for a key: config CLINIC.templates[key] wins ({ name, lang } or a
// name, or null to switch it off); otherwise the standard name above.
export function tpl(clinic, key) {
  const c = clinic?.templates?.[key];
  if (c === null || c === false) return null;
  if (typeof c === 'string') return { name: c, lang: 'he' };
  if (c?.name) return { lang: 'he', ...c };
  const def = TEMPLATE_DEFS.find(t => t.key === key);
  return def ? { name: def.name, lang: 'he' } : null;
}

// Meta's create-template body for one definition.
export function metaTemplate(def) {
  const components = [];
  if (def.header) components.push({ type: 'HEADER', format: 'TEXT', text: def.header });
  components.push({ type: 'BODY', text: def.body, ...(def.example?.length ? { example: { body_text: [def.example] } } : {}) });
  if (def.buttons?.length) components.push({ type: 'BUTTONS', buttons: def.buttons.map(t => ({ type: 'QUICK_REPLY', text: t })) });
  return { name: def.name, language: 'he', category: def.category, components };
}
