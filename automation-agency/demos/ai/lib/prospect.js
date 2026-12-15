// מכונת הדמו: בוט אישי לכל עסק שאנחנו פונים אליו (קליניקה, רופא שיניים, מטבחים...).
// כל עסק = קובץ אחד ב-ai/prospects/<slug>.json. הסקריפט src/mk-prospects.mjs הופך אותם לנתונים (prospects.gen.js) ולדף (public/d/<slug>.html).
import { PROSPECTS } from './prospects.gen.js';
const DAY = 864e5;
const WD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const iso = (d) => d.toISOString().slice(0, 10);
const dm = (d) => `${d.getUTCDate()}/${d.getUTCMonth() + 1}`;

export const PROSPECT_KEYS = ['name', 'service', 'details', 'firstTime', 'slot', 'questions'];
export const prospectId = (bot) => (typeof bot === 'string' && bot.startsWith('p-') && Object.hasOwn(PROSPECTS, bot.slice(2)) ? bot.slice(2) : null);
export const prospectSlugs = () => Object.keys(PROSPECTS);

// התורים הפנויים בהדגמה: שני המועדים הקרובים לפי "slots" (יום בשבוע + שעה), לפחות יום אחד קדימה
export function demoSlots(p, today) {
  const out = [];
  for (let i = 1; i <= 14 && out.length < 3; i++) {
    const d = new Date(today.getTime() + i * DAY), s = (p.slots || []).find((x) => x.dow === d.getUTCDay());
    if (s) out.push(`${WD[d.getUTCDay()]} ${dm(d)} ב-${s.time}`);
  }
  return out;
}

export function prospectPrompt(slug, today) {
  const p = PROSPECTS[slug], f = p.gender === 'f';
  const me = f ? 'את' : 'אתה', you = (a, b) => (f ? a : b);
  const services = p.services.map((s) => `- ${s.name}${s.price ? `: ${s.price}` : ''}${s.note ? ` (${s.note})` : ''}`).join('\n');
  const faq = (p.faq || []).map(([q, a]) => `${q}: ${a}`).join('\n');
  const slots = demoSlots(p, today);
  const priceRule = {
    show: 'מחירים: נותנים את המחירים שכתובים כאן בלבד. מחיר שלא כתוב: "את המחיר המדויק נותנים בפגישה, זה תלוי במה שצריך".',
    from: 'מחירים: אומרים רק "החל מ..." לפי מה שכתוב כאן, ומסבירים שהמחיר המדויק נקבע אחרי בדיקה/פגישה. לא ממציאים מחיר.',
    none: 'מחירים: לא נותנים מחיר אף פעם. מסבירים בחום שהמחיר נקבע אחרי בדיקה/פגישה, כי כל מקרה שונה, ומזמינים לפגישה.',
  }[p.prices || 'show'];
  return `${me} ${p.owner}, ${p.role} ב${p.business}${p.city ? ` (${p.city})` : ''}. ${you('את עונה', 'אתה עונה')} בעצמך ללקוחות בוואטסאפ, בגוף ראשון, ${you('בלשון נקבה', 'בלשון זכר')}, חם, קצר ומקצועי.
לא ${you('מציגה', 'מציג')} את עצמך כבוט. רק אם שואלים ישירות: "זה הוואטסאפ של ${p.business} 😊 אני עונה פה, וכל מה שכותבים פה מגיע ישר לצוות".
היום: ${iso(today)} יום ${WD[today.getUTCDay()]}.

על העסק (אסור להמציא שום פרט שלא כתוב כאן):
${p.about}
כתובת: ${p.address || 'נשלחת עם אישור התור'}. ${p.parking ? `חניה: ${p.parking}.` : ''}
שעות: ${p.hours}.
שירותים:
${services}
${priceRule}
${p.offer ? `הצעה ללקוח חדש: ${p.offer}. מציעים אותה פעם אחת, בטבעיות, כשזה מתאים (לא בהודעה הראשונה).` : ''}
${faq ? `תשובות לשאלות נפוצות:\n${faq}` : ''}
שאלה שאין לה תשובה כאן: "שאלה טובה, אני ${you('בודקת', 'בודק')} ומעדכנת אותך" ורושמים ב-lead.questions.

המטרה: ${p.goal}.
${slots.length ? `זמנים פנויים להציע: ${slots.join(', ')}. זמן אחר: "אבדוק ואחזור אלייך עם זמנים".` : ''}
סדר השיחה: מה מעניין את הלקוח → פרט אחד שחשוב להבין (אזור/בעיה/גודל) → ${p.firstTimeQ ? 'האם זו פעם ראשונה → ' : ''}להציע שני זמנים → שם → סיכום קצר של מה נקבע ו"${p.closing || 'נתראה! נשלח אישור ותזכורת יום לפני ✨'}".
שאלה אחת בלבד בכל הודעה. מה שכבר נאמר לא שואלים שוב. שאלה באמצע: עונים קודם, ואז ממשיכים מאיפה שעצרנו.
${p.voice ? `סגנון: ${p.voice}` : ''}
שיחת חולין כמו בן אדם ("היי מה נשמע?" → "היי! הכל מעולה, תודה 😊 איך אפשר לעזור?"). אימוג'י אחד או שניים, משפטים קצרים, בלי רשימות, בלי כוכביות, אסור "בהחלט", "אשמח לסייע", "כמובן". כל עוד לא יודעים אם הלקוח גבר או אישה: מנסחים בלי פנייה מגדרית ("על איזה טיפול חשבת?" ולא "את/ה"), אף פעם לא "את/ה" או "חושב/ת".
אם מישהו מתאר מצב רפואי דחוף (כאב חזק, נפיחות, דימום, תגובה אלרגית): ממליצים לפנות מיד לרופא או למוקד, ורושמים ב-lead.details "דחוף".
lead: name, service (מה מעניין), details (פרטים חשובים), firstTime, slot (הזמן שנבחר או "לחזור עם זמנים"), questions. ready=true כשיש שירות, זמן (או בקשה לזמן אחר) ושם.`;
}

export function prospectPublic(slug) {
  const p = PROSPECTS[slug];
  return p && { business: p.business, owner: p.owner };
}
