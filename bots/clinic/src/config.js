// One clinic per Worker. Everything the bot knows about the clinic lives here.
// A new clinic = copy this file, fill it in, deploy. Nothing else changes.
//
// The values below are a demo clinic. Fields marked (חובה) must be filled for a real one.

export const CLINIC = {
  name: 'קליניקת אור לאסתטיקה',        // (חובה) how customers know the clinic
  botName: 'נועה',                     // the receptionist the customers talk to
  ownerName: 'מיכל',                   // (חובה)
  ownerPhones: ['972500000001'],       // (חובה) who gets alerts and may send owner commands
  audience: 'female',                  // 'female' | 'mixed': how the bot addresses customers in Hebrew
  address: 'רחוב הרצל 10, נתניה (קומה 2)',
  directions: 'חניה כחולה-לבן ברחוב ובחניון העירייה ממול.',
  wazeLink: '',
  reviewLink: '',                      // Google review link (g.page/r/.../review); empty = no review requests
  instagram: '',

  // How the clinic talks. Short, warm, no "AI" phrasing.
  style: [
    'חמה, קצרה ועניינית. משפט או שניים, כמו הודעה מהקבלה של הקליניקה.',
    'אימוג׳י אחד לכל היותר בהודעה, ולא בכל הודעה.',
    'כותבת בגובה העיניים, בלי "בשמחה רבה" ובלי "אשמח לעזור לך בכל שאלה".',
  ],

  // Opening hours per weekday (0 = Sunday). A gap between ranges is a break.
  hours: {
    0: [['09:00', '14:00'], ['14:30', '20:00']],
    1: [['09:00', '14:00'], ['14:30', '20:00']],
    2: [['09:00', '14:00'], ['14:30', '20:00']],
    3: [['09:00', '14:00'], ['14:30', '20:00']],
    4: [['09:00', '14:00'], ['14:30', '20:00']],
    5: [['08:30', '13:00']],
    6: [],
  },
  closedDates: {},                     // { '2026-12-31': 'חופשה' } on top of the holiday list
  erevHolidayClose: '13:00',           // erev chag: last appointment ends by then

  booking: {
    mode: 'instant',                   // 'instant' = the slot is booked on the spot; 'request' = the owner approves ("אשר <קוד>")
    slotStepMin: 15,                   // appointments start on these minute steps
    minLeadMin: 120,                   // no booking less than 2 hours ahead
    maxDaysAhead: 45,
    askFullName: true,
  },

  cancellation: {
    freeUntilHours: 24,
    policy: 'אפשר לבטל או לשנות עד 24 שעות לפני התור בלי חיוב. ביטול מאוחר יותר או אי הגעה עלולים להיות מחויבים לפי מדיניות הקליניקה.',
  },

  // Who gives treatments. calendarId = the provider's Google Calendar (optional).
  providers: [
    { id: 'michal', name: 'מיכל', calendarId: '', services: ['laser_small', 'laser_full_legs', 'laser_full_body', 'facial', 'consult'] },
    { id: 'dana', name: 'דנה', calendarId: '', services: ['laser_small', 'laser_full_legs', 'facial', 'consult'],
      hours: { 0: [['14:00', '20:00']], 2: [['14:00', '20:00']], 4: [['09:00', '14:00']] } },
  ],

  // Services. price: { fixed } | { from } | { from, to }. priceMode 'show' = the bot may quote it,
  // 'consult' = "the price is set at a consultation". resource = shared machine (one laser).
  // intake = questions for a first booking of this service; any "yes" goes to the owner, not booked.
  // recallDays = when to invite back; series = a course of sessions.
  services: [
    {
      id: 'consult', name: 'פגישת ייעוץ', aliases: ['ייעוץ', 'התאמה', 'בדיקת התאמה'], durationMin: 20, bufferMin: 0,
      price: { fixed: 0 }, priceMode: 'show', note: 'ייעוץ ובדיקת התאמה ללא עלות.',
    },
    {
      id: 'laser_small', name: 'הסרת שיער בלייזר - אזור קטן', aliases: ['בית שחי', 'שפם', 'סנטר', 'מפשעה', 'ביקיני'],
      durationMin: 20, bufferMin: 10, price: { from: 120, to: 200 }, priceMode: 'show', resource: 'laser',
      intake: ['האם את בהריון או מניקה?', 'האם נטלת רואקוטן בחצי השנה האחרונה?', 'האם נחשפת לשמש או לשיזוף בשבועיים האחרונים?'],
      prep: 'לגלח את האזור יום לפני, בלי קרמים ובלי שיזוף שבועיים לפני.',
      aftercare: 'בלי שמש ובלי סאונה 48 שעות, קרם הגנה על אזורים חשופים, ואפשר אלוורה אם יש אדמומיות.',
      series: { sessions: 8, everyDays: 35 }, recallDays: 40,
    },
    {
      id: 'laser_full_legs', name: 'הסרת שיער בלייזר - רגליים מלאות', aliases: ['רגליים', 'שוקיים', 'ירכיים'],
      durationMin: 45, bufferMin: 10, price: { from: 350, to: 450 }, priceMode: 'show', resource: 'laser',
      intake: ['האם את בהריון או מניקה?', 'האם נטלת רואקוטן בחצי השנה האחרונה?', 'האם נחשפת לשמש או לשיזוף בשבועיים האחרונים?'],
      prep: 'לגלח את האזור יום לפני, בלי קרמים ובלי שיזוף שבועיים לפני.',
      aftercare: 'בלי שמש ובלי סאונה 48 שעות, קרם הגנה, ואפשר אלוורה אם יש אדמומיות.',
      series: { sessions: 8, everyDays: 40 }, recallDays: 45,
    },
    {
      id: 'laser_full_body', name: 'הסרת שיער בלייזר - גוף מלא', aliases: ['גוף מלא', 'כל הגוף'],
      durationMin: 90, bufferMin: 15, price: { from: 690 }, priceMode: 'consult', resource: 'laser',
      intake: ['האם את בהריון או מניקה?', 'האם נטלת רואקוטן בחצי השנה האחרונה?', 'האם נחשפת לשמש או לשיזוף בשבועיים האחרונים?'],
      firstVisit: 'consult', // a first-timer books a consultation first
      aftercare: 'בלי שמש ובלי סאונה 48 שעות, קרם הגנה, ואפשר אלוורה אם יש אדמומיות.',
      series: { sessions: 8, everyDays: 45 }, recallDays: 50,
    },
    {
      id: 'facial', name: 'טיפול פנים מעמיק', aliases: ['טיפול פנים', 'ניקוי פנים', 'פנים'],
      durationMin: 60, bufferMin: 15, price: { fixed: 380 }, priceMode: 'show',
      aftercare: 'יומיים בלי איפור כבד ובלי פילינג, לשתות הרבה מים, וקרם הגנה.',
      recallDays: 60,
    },
  ],

  // Short answers the bot may give as-is. Anything medical beyond this goes to the owner.
  faq: [
    { q: 'כואב?', a: 'מרגישים עקצוץ קל, והמכשיר מקרר את העור תוך כדי. רוב המטופלות מסתדרות בלי בעיה.' },
    { q: 'כמה טיפולים צריך?', a: 'בדרך כלל 6-8 טיפולים, בהפרש של 4-6 שבועות. מדויק יותר נקבע בייעוץ.' },
    { q: 'אמצעי תשלום', a: 'אשראי, ביט ומזומן. אפשר גם כרטיסייה לסדרה.' },
  ],

  // Things the bot must never do or say for this clinic (on top of the built-in rules).
  rules: [],

  reminders: {
    dayBefore: true, hour: 12,         // the day before, at 12:00 (Shabbat/holiday → the last allowed day)
    sameDay: false, sameDayHoursBefore: 3,
    ownerUnconfirmedHour: 19,          // the evening before: who hasn't confirmed
  },
  morningList: { hour: 7, minute: 30 }, // today's appointments to the owner
  aftercare: { enabled: true, hoursAfter: 2 },
  reviews: { enabled: true, hour: 11, everyDays: 180 },
  recall: { enabled: true, maxPerDay: 20 },
  waitlist: { enabled: true, offerTo: 3, offerMinutes: 90 },

  // Engine 1: bring old customers back. Stays OFF until a lawyer approved the wording
  // and the owner approved the list ("התחל קמפיין").
  winback: {
    enabled: true,
    legalApproved: false,              // (חובה לפני קמפיין) after the lawyer approves
    minMonths: 3, maxMonths: 36,       // last visit between 3 months and 3 years ago
    dailyCap: 120, rampUp: [30, 60],   // first day 30, second 60, then up to dailyCap
    perHour: 25,
    cooldownDays: 90,                  // never message the same person twice within this
    attributionDays: 21,               // a booking within this after the message counts for the campaign
    maxOptOutRate: 0.08,               // more "הסר" than this (after 40 sends) pauses the campaign
  },

  // Proactive messages (reminders, campaigns, offers) only inside this window, never on
  // Shabbat or holidays. Replies to a customer who wrote us go out any time.
  messaging: { window: { from: 9, to: 20 } },

  missedCall: { enabled: false, cooldownHours: 24 },

  guarantee: { enabled: true, startDate: '', days: 30, target: 15 }, // startDate = go-live day
  report: { weekday: 0, hour: 9 },     // Sunday 09:00
  handoff: { pauseHours: 12 },
  modules: { instagram: true, voiceAndPhotos: true },

  // Approved WhatsApp templates (names in Meta). See src/templates.js.
  templates: {},
};

export const AGENCY = {
  name: 'עונה ראשון',
  techPhone: '',                       // gets bot problems (not the clinic owner)
  copyWeeklyReport: true,
};
