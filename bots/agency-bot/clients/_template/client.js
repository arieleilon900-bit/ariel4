// לקוח חדש: מעתיקים את התיקייה הזו (node scripts/new-client.mjs <שם>), וממלאים.
// כל שדה שלא ממולא לוקח ברירת מחדל מ-src/config.js. מה שחשוב באמת: business.
export default {
  business: {
    name: 'שם העסק המלא',            // איך הבוט מציג את העסק
    shortName: 'שם קצר',              // בתבניות ובהודעות ("תודה שבחרת ב...")
    ownerName: 'שם בעל העסק',         // למי הבוט מעביר ("העברתי ל...")
    ownerNames: { en: '', ru: '', ar: '' },   // השם באנגלית/רוסית/ערבית, להודעות ללקוחות שכותבים בשפות האלה (ריק = השם בעברית)
    shortNames: { en: '', ru: '', ar: '' },   // שם העסק בשפות האלה (ריק = בעברית)
    ownerGender: 'male',              // 'male' / 'female' (בשביל "הוא יחזור" / "היא תחזור")
    trade: 'המקצוע',                  // למשל: מנעולן, טכנאי מזגנים, קוסמטיקאית
    issueLabel: 'תקלה',               // איך נקרא "מה הלקוח צריך" בסיכום (תקלה / טיפול / בקשה)
    needsAddress: true,               // false = הלקוח מגיע לעסק, לא צריך כתובת
    competitor: 'מישהו אחר',          // "כדאי לחזור אליו לפני שהוא פונה ל..."
    services: [],                     // מה העסק עושה
    areas: 'כל הארץ',
    outOfAreaMessage: '',             // מה לענות למי שמחוץ לאזור (ריק = מעבירים כרגיל)
    botGender: 'male',
    shabbat: { enabled: false, message: '' },
    hours: null,                      // null = 24/7. לדוגמה: { days: [0,1,2,3,4], from: '08:00', to: '19:00' }
    afterHoursMessage: 'נחזור אליך בבוקר',
    priceGuidance: null,              // null = הבוט לא נותן מחירים
    intake: {
      steps: [],                      // מה לשאול את הלקוח, לפי הסדר (ריק = ברירת המחדל: בעיה, תמונה, כתובת)
      extraRules: [],                 // כללים מיוחדים לתחום
      handoffWhen: '',                // מתי להעביר לבעל העסק (ריק = ברירת המחדל)
    },
    urgentExamples: [],               // מקרים שעוברים לבעל העסק מיד
    neverSay: ['לא להבטיח זמן הגעה מדויק', 'לא לתת מחיר סופי'],
    voiceHint: '',                    // מילים מהתחום, עוזר לתמלול הודעות קוליות
    learnExample: 'למד ביקור עולה 250 ₪',
    voice: [], faq: [], examples: [], // מהטופס "איך אתה עונה" ומהשיחות האמיתיות
  },
  messages: {},                       // שינוי של הודעות קבועות (אופציונלי)
  templates: {},                      // שינוי של טקסט תבנית לפי שם (אופציונלי)
  // missedCalls: שיחה שלא נענתה ← הודעה בוואטסאפ (צריך ספק טלפוניה וסוד <PREFIX>_MISSED_CALL_KEY). הוראות: automation-agency/pending/missed-calls.md
  features: { receipts: false, missedCalls: false },
  timing: {},
};
