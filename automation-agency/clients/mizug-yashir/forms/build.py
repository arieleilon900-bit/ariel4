# בונה את שני השאלונים לאריאל ממיזוג ישיר (בוט ושיווק) מתוך רשימת השאלות כאן.
# הרצה: python3 automation-agency/clients/mizug-yashir/forms/build.py
# יוצא: automation-agency/demos/public/forms/mizug-bot.html, mizug-marketing.html (עולים לבד ל-onerishon-demo.pages.dev/forms/)
#        automation-agency/clients/mizug-yashir/questionnaires.md (גרסת טקסט להעתקה)
import html, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[4]
OUT = ROOT / 'automation-agency/demos/public/forms'
WA = '972524666175'  # אריאל, עונה ראשון

# (id, שאלה, סוג, רמז). סוג: t = שורה, a = כמה שורות, tel, email
BOT = {
    'slug': 'mizug-bot', 'store': 'mizugBot',
    'title': 'המזכירה של מיזוג ישיר: כמה שאלות',
    'lead': 'כדי שהמזכירה תענה ללקוחות בדיוק כמוך. כתבתי בכל שאלה מה הבנתי מהאתר שלך, אז ברוב המקומות מספיק לכתוב "כן" או לתקן. אפשר לדלג על מה שלא בטוח, ונשלים בשיחה. לוקח בערך 10 דקות.',
    'head': 'תשובות לשאלון המזכירה (מיזוג ישיר):',
    'groups': [
        ('איך היא מדברת', [
            ('name', 'בשם מי המזכירה עונה? אנחנו חשבנו: "כאן מיזוג ישיר, העוזר של אריאל". מתאים?', 't', 'כן, או כתוב איך'),
            ('langs', 'באילו שפות לקוחות כותבים לך? (היא עונה בעברית, ערבית, רוסית ואנגלית)', 't', 'למשל: בעיקר עברית, לפעמים רוסית'),
            ('style', 'יש משפטים שאתה תמיד אומר ללקוחות? איך אתה פותח שיחה, ואיך אתה סוגר?', 'a', 'למשל: "היי, אריאל ממיזוג ישיר, מה קורה עם המזגן?"'),
            ('emoji', 'אתה כותב ללקוחות עם אימוג׳ים, או בלי?', 't', 'עם / בלי / קצת'),
        ]),
        ('העבודה', [
            ('services', 'מה אתה עושה? באתר כתוב: תיקון, מילוי גז, ניקוי יסודי, תיקון נזילות, התקנה והחלפה, מיני מרכזי. חסר משהו?', 'a', 'כן, או מה להוסיף'),
            ('notdo', 'מה אתה לא עושה? (למשל מזגן מרכזי גדול, מקררים, מזגנים לרכב, עבודות בגובה מיוחד)', 'a', ''),
            ('brands', 'יש מותגים שאתה לא עובד איתם?', 't', 'אין / רשימה'),
            ('areas', 'אזורים: באתר כתוב הרצליה, כפר סבא, רעננה, הוד השרון, רמת השרון. עוד ערים? ומה לענות למי שמחוץ לאזור?', 'a', 'למשל: גם תל אביב צפון. מחוץ לאזור: "לצערי לא מגיע לשם"'),
            ('hours', 'שעות עבודה: אנחנו חשבנו א׳-ה׳ 08:00-19:00 ושישי עד הצהריים. נכון?', 't', 'כן, או כתוב את השעות'),
            ('shabbat', 'שבת וחגים: אתה עובד? מה המזכירה עונה בשבת? (בשבת היא אף פעם לא שולחת הודעות יזומות)', 'a', 'למשל: לא עובד בשבת, היא עונה ואוספת פרטים, ואני חוזר במוצאי שבת'),
        ]),
        ('מה היא שואלת את הלקוח', [
            ('ask', 'לפני ביקור, היא שואלת: מה קורה למזגן, עילי או מיני מרכזי, יצרן אם יודעים, קוד תקלה, תמונה, וכתובת. זה מה שאתה צריך? חסר משהו?', 'a', 'כן, או מה להוסיף או להוריד'),
            ('askInstall', 'בהתקנה או החלפה: מה אתה צריך לדעת? (אנחנו חשבנו: גודל החדר, תמונה של הקיר ושל המקום ליחידה בחוץ, והדגם הישן)', 'a', ''),
            ('askClean', 'בניקוי: מה אתה צריך לדעת? (אנחנו חשבנו: כמה מזגנים ובאילו חדרים)', 'a', ''),
            ('gas', 'מישהו כותב "חסר לי גז". באתר כתבת שחוסר קירור לא אומר בהכרח שחסר גז. שהיא תסביר את זה ככה?', 't', 'כן / לא'),
            ('faq', 'מה הלקוחות שואלים אותך הכי הרבה? ומה אתה עונה? (כל מה שתכתוב כאן היא תענה כמעט מילה במילה)', 'a', 'למשל: "אתה נותן אחריות?" ← "כן, X חודשים על..."'),
            ('warranty', 'אחריות: על מה ולכמה זמן? מותר לה להגיד?', 'a', ''),
        ]),
        ('דחוף', [
            ('urgent', 'מתי היא מעבירה אליך מיד, בלי שאלות? אנחנו חשבנו: קשיש, תינוק, אישה בהריון או חולה בבית בלי מזגן בחום כבד. ריח שרוף, עשן או ניצוצות. מים על שקע חשמל. מתאים? עוד משהו?', 'a', 'כן, או מה להוסיף'),
            ('urgentNight', 'דחוף בלילה או בשבת: להעביר אליך גם אז? (בכל מקרה היא אומרת ללקוח שבסכנה מתקשרים ל-101 או 100)', 't', 'כן / רק בשעות העבודה'),
        ]),
        ('מחירים', [
            ('price', 'אצלך המחיר נקבע אחרי שאתה רואה את המזגן? אז היא לא אומרת מחיר בכלל, רק שאתה מסביר ואומר מחיר לפני שמתחילים. מתאים?', 't', 'כן, או מה מותר לה להגיד'),
            ('visitFee', 'יש מחיר קבוע לביקור או לבדיקה? מותר לה להגיד אותו?', 't', 'למשל: ביקור 250 ₪, מותר / אסור'),
            ('pay', 'איך הלקוחות משלמים לך?', 't', 'מזומן, ביט, פייבוקס, אשראי, העברה'),
        ]),
        ('קביעת ביקורים', [
            ('booking', 'המזכירה יכולה לקבוע ללקוח ביקור לבד, מתוך השעות שאתה פנוי, ואתה מקבל סיכום עם השעה. לקבוע לבד, או רק להציע ואתה מאשר?', 't', 'לקבוע לבד / אני מאשר'),
            ('slots', 'באילו שעות היא יכולה לקבוע? אנחנו חשבנו: א׳-ה׳ 08:30, 10:30, 13:00, 15:00, 17:00. שישי 08:30, 10:30', 'a', 'כן, או כתוב את השעות שלך'),
            ('visitLen', 'כמה זמן בממוצע לוקח ביקור, כולל נסיעה?', 't', 'למשל: שעה וחצי'),
            ('perDay', 'כמה ביקורים לכל היותר ביום?', 't', ''),
            ('lead', 'כמה זמן מראש לפחות? (למשל לא לקבוע ביקור שמתחיל בעוד פחות משלוש שעות)', 't', ''),
            ('calendar', 'אתה עובד עם יומן גוגל בטלפון? אם כן, איזה מייל? (ככה היא רואה מתי אתה עסוק, וכל ביקור נכנס ליומן לבד)', 't', 'כן, ...@gmail.com / לא'),
        ]),
        ('מה מגיע אליך', [
            ('notify', 'לאיזה מספר לשלוח לך את הסיכומים? (חייב להיות מספר אחר מהמספר של העסק. אם אין, אפשר במייל)', 'tel', ''),
            ('summary', 'מה חשוב לך לראות בסיכום של כל לקוח? אנחנו חשבנו: שם, טלפון, מה קורה, סוג מזגן, כתובת עם קישור לוויז, תמונות, ושעת הביקור', 'a', 'כן, או מה לשנות'),
            ('morning', 'כל בוקר ב-07:00 רשימה: לאן אתה נוסע היום, באיזו שעה, ומה התקלה. ועוד תזכורת שעה לפני כל ביקור. מתאים?', 't', 'כן, או כתוב מתי'),
            ('nudge', 'פנייה שלא חזרת אליה: תזכורת אחרי שעה ואחרי שעתיים, והלקוח מקבל הודעה שמטפלים בו. מתאים?', 't', ''),
            ('report', 'דוח שבועי ביום ראשון בבוקר: כמה פניות, כמה ביקורים נקבעו, כמה ביקורות. מתאים?', 't', ''),
        ]),
        ('אחרי העבודה', [
            ('reminder', 'תזכורת ללקוח יום לפני הביקור, עם כפתור "מאשר" או "צריך לשנות", ועוד אחת שעתיים לפני. מתאים?', 't', ''),
            ('review', 'קישור לכתיבת ביקורת עליך בגוגל', 't', 'בגוגל מפות, בעסק שלך: "בקשת ביקורות" ← העתקת קישור'),
            ('reviewOk', 'כמה שעות אחרי שסיימת, הלקוח מקבל בקשה לביקורת. ואחרי שבוע: "אם מישהו צריך טכנאי, תעביר את המספר". להשאיר?', 't', ''),
            ('spring', 'באמצע מרץ, לקוחות שעבדת אצלם מקבלים הודעה אחת: "הקיץ מתקרב, רוצה שנקבע ניקוי?", עם כפתור הסרה. מתאים? מאיזה תאריך?', 't', ''),
        ]),
        ('קבלות ושיחות', [
            ('invoice', 'במה אתה מפיק קבלות וחשבוניות? (יש חשבונית, חשבונית ירוקה, מורנינג, ביד...) ואתה עוסק פטור או מורשה?', 't', ''),
            ('calls', 'הרבה לקוחות מתקשרים ולא עונים להם? אפשר שכל שיחה שלא ענית תהפוך להודעת וואטסאפ ללקוח תוך דקה. מעניין אותך? באיזו חברת סלולר אתה?', 't', ''),
        ]),
        ('פרטים לחיבור', [
            ('address', 'כתובת העסק (בשביל האימות מול וואטסאפ)', 't', ''),
            ('email', 'מייל של העסק (באתר: mizugyashir10@gmail.com. נכון?)', 'email', ''),
            ('filter', 'יש לך בטלפון נטפרי או סינון אחר?', 't', 'כן / לא'),
            ('auto', 'יש לך בוואטסאפ ביזנס הודעת פתיחה או היעדרות אוטומטית? מה כתוב בה?', 'a', ''),
            ('chats', 'הכי חשוב: אחרי הטופס, שלח לי 10-20 צילומי מסך של שיחות אמיתיות עם לקוחות (בלי שמות זה בסדר). ככה היא תכתוב בדיוק כמוך. אפשר?', 't', 'כן, אשלח'),
        ]),
    ],
}

MKT = {
    'slug': 'mizug-marketing', 'store': 'mizugMkt',
    'title': 'השיווק של מיזוג ישיר: כמה שאלות',
    'lead': 'כדי שהסרטונים, הפוסטים והגוגל ידברו כמוך וימשכו את העבודות שאתה הכי רוצה. אפשר לענות בקצרה, ולדלג על מה שלא בטוח. לוקח בערך 10 דקות.',
    'head': 'תשובות לשאלון השיווק (מיזוג ישיר):',
    'groups': [
        ('העסק', [
            ('years', 'כמה שנים אתה טכנאי? איך התחלת?', 'a', ''),
            ('different', 'למה לקוחות בוחרים בך ולא בטכנאי אחר? מה הם אומרים עליך?', 'a', 'למשל: מגיע בזמן, מסביר, לא ממלא גז סתם'),
            ('want', 'איזו עבודה אתה הכי רוצה יותר ממנה?', 't', 'התקנות / ניקויים / תיקונים / מיני מרכזי'),
            ('dontwant', 'איזו עבודה אתה מעדיף פחות, או לא רוצה בכלל?', 't', ''),
            ('customer', 'מי הלקוח הכי טוב שלך? (בית פרטי, דירה, משרד, ועד בית, קבלן)', 't', ''),
            ('season', 'מתי יש לך הכי הרבה עבודה, ומתי הכי מעט?', 't', 'למשל: הכי הרבה יוני-אוגוסט, הכי מעט ינואר-פברואר'),
            ('goal', 'כמה עבודות נוספות בחודש היו עושות לך הבדל?', 't', ''),
        ]),
        ('מה יש לך היום', [
            ('google', 'יש לך כרטיס עסק בגוגל (שמופיע בגוגל מפות)? אתה הבעלים שלו?', 't', 'כן / לא / לא יודע'),
            ('social', 'יש לך אינסטגרם, טיקטוק או פייסבוק לעסק? מה שם המשתמש? (בלי סיסמאות! את הגישה מסדרים יחד בשיחה)', 'a', ''),
            ('where', 'מאיפה מגיעים אליך לקוחות היום?', 't', 'המלצות, גוגל, האתר, פייסבוק, קבוצות שכונה...'),
            ('ads', 'פרסמת פעם בתשלום? איפה, ואיך זה עבד?', 'a', ''),
            ('site', 'מה אתה אוהב באתר הנוכחי, ומה היית משנה?', 'a', ''),
        ]),
        ('צילום', [
            ('camera', 'נוח לך להופיע בסרטונים ולדבר למצלמה? או רק ידיים ועבודה?', 't', 'מדבר / רק ידיים / לא בטוח'),
            ('when', 'מתי יהיה לך הכי נוח לצלם 10 דקות בשבוע? (ממילא תוך כדי עבודה)', 't', ''),
            ('look', 'יש לך חולצה עם לוגו, רכב עם שם העסק, או קובץ של הלוגו?', 't', ''),
            ('photos', 'יש לך כבר תמונות וסרטונים מעבודות? (לפני ואחרי, התקנות, מסננים מלוכלכים) כמה בערך?', 't', ''),
            ('privacy', 'יש משהו שאסור לצלם או להראות? (בתים של לקוחות, מחירים, מתחרים)', 'a', ''),
        ]),
        ('על מה מדברים', [
            ('questions', 'אילו שאלות לקוחות שואלים אותך שוב ושוב? (מכל שאלה כזו יוצא סרטון)', 'a', ''),
            ('stories', 'עבודה או לקוח שאתה גאה בהם? (למשל תקלה שאחרים לא מצאו, כמו בביקורת של דניאלה)', 'a', ''),
            ('myths', 'מה אנשים טועים בו לגבי מזגנים? (גז, מעלות, ניקוי, חשמל)', 'a', ''),
            ('offers', 'מוכן לתת מבצע עונתי? (למשל ניקוי לפני הקיץ, או הנחה על שני מזגנים) אם כן, מה?', 't', 'כן / לא / רק לפעמים'),
            ('never', 'משהו שלא מדברים עליו בכלל? (מחירים, מתחרים, מותגים מסוימים)', 'a', ''),
            ('tone', 'איך אתה רוצה להישמע? (רציני ומקצועי, חברי ופשוט, עם הומור)', 't', ''),
        ]),
        ('איך עובדים יחד', [
            ('approve', 'פעם בחודש שולחים לך את כל התוכן של החודש הבא לאישור. מתאים? מי מאשר, אתה או עוד מישהו?', 't', ''),
            ('replies', 'מותר לנו לענות לביקורות בגוגל ולתגובות ברשתות בשמך? (ביקורת שלילית תמיד עוברת קודם אליך)', 't', 'כן / רק אחרי שאני מאשר'),
            ('report', 'דוח חודשי: בוואטסאפ, ושיחה של רבע שעה. איזה יום ושעה נוחים לך?', 't', ''),
            ('else', 'עוד משהו שחשוב לך שנדע?', 'a', ''),
        ]),
    ],
}


# כותרות קצרות להודעת הוואטסאפ (כדי שההודעה לא תהיה ארוכה מדי)
SHORT = {
 'name':'שם המזכירה','langs':'שפות','style':'משפטים קבועים','emoji':'אימוג׳ים','services':'שירותים','notdo':'מה לא עושה',
 'brands':'מותגים','areas':'אזורים','hours':'שעות','shabbat':'שבת וחגים','ask':'מה שואלת בתקלה','askInstall':'מה שואלת בהתקנה',
 'askClean':'מה שואלת בניקוי','gas':'הסבר על גז','faq':'שאלות נפוצות','warranty':'אחריות','urgent':'דחוף','urgentNight':'דחוף בלילה ובשבת',
 'price':'מחירים','visitFee':'מחיר ביקור','pay':'תשלום','booking':'קביעה לבד או באישור','slots':'שעות לביקורים','visitLen':'אורך ביקור',
 'perDay':'ביקורים ביום','lead':'כמה זמן מראש','calendar':'יומן גוגל','notify':'מספר לסיכומים','summary':'מה בסיכום','morning':'רשימת בוקר',
 'nudge':'תזכורת כשלא חזר','report':'דוח','reminder':'תזכורת ללקוח','review':'קישור לביקורות','reviewOk':'ביקורת והמלצה','spring':'ניקוי באביב',
 'invoice':'קבלות','calls':'שיחות שלא נענו','address':'כתובת','email':'מייל','filter':'סינון','auto':'הודעה אוטומטית','chats':'צילומי שיחות',
 'years':'ותק','different':'למה בוחרים בו','want':'עבודה שרוצה יותר','dontwant':'עבודה שרוצה פחות','customer':'הלקוח הכי טוב','season':'עונות',
 'goal':'יעד','google':'כרטיס גוגל','social':'רשתות','where':'מאיפה לקוחות','ads':'פרסום בעבר','site':'האתר','camera':'מצלמה','when':'מתי לצלם',
 'look':'לוגו ורכב','photos':'תמונות קיימות','privacy':'מה לא מצלמים','questions':'שאלות חוזרות','stories':'עבודות שגאה בהן','myths':'טעויות נפוצות',
 'offers':'מבצעים','never':'על מה לא מדברים','tone':'טון','approve':'אישור תוכן','replies':'תשובות לביקורות',
 'else':'עוד',
}
MKT_SHORT = {'report':'דוח חודשי','never':'על מה לא מדברים'}
PART = 1200  # תווים לכל הודעה, כדי שהקישור ייפתח גם באייפון

CSS = """
:root{--bg:#F4EFE7;--card:#FBF8F3;--ink:#1E1C19;--muted:#6E675D;--line:#DCD3C5;--accent:#B4532E;--body:'Rubik',Arial,sans-serif;}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);font-size:17px;line-height:1.6;-webkit-font-smoothing:antialiased}
.page{max-width:640px;margin:0 auto;padding:28px 16px 64px}
.brand{font-size:14px;color:var(--muted);margin-bottom:6px}
h1{font-family:'Frank Ruhl Libre',Georgia,serif;font-weight:500;font-size:clamp(28px,7vw,38px);line-height:1.15;margin:0}
.lead{color:var(--muted);margin:12px 0 22px;font-weight:300}
.bar{position:sticky;top:0;z-index:5;background:var(--bg);padding:10px 0;margin-bottom:8px}
.bar div{height:3px;background:var(--line);border-radius:3px;overflow:hidden}
.bar i{display:block;height:100%;width:0;background:var(--ink);transition:width .3s}
.bar span{font-size:13px;color:var(--muted)}
fieldset{border:1px solid var(--line);border-radius:14px;background:var(--card);padding:8px 18px 18px;margin:0 0 16px}
legend{font-family:'Frank Ruhl Libre',Georgia,serif;font-size:22px;font-weight:500;padding:0 8px}
legend b{color:var(--accent);font-weight:400;margin-inline-end:6px}
.q{display:grid;gap:6px;margin-top:16px}
.q span{font-weight:500}
input,textarea{font:16px var(--body);color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:11px 12px;width:100%;resize:vertical}
input[type=tel],input[type=email]{direction:ltr;text-align:right}
input:focus-visible,textarea:focus-visible,button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.note{font-size:15px;color:var(--muted);margin:6px 0 14px}
button{font:500 18px var(--body);background:var(--ink);color:var(--bg);border:0;border-radius:999px;padding:15px 18px;width:100%;cursor:pointer}
.alt{margin-top:10px;background:transparent;color:var(--ink);border:1px solid rgba(30,28,25,.25);font-size:16px}
#msg{min-height:1.4em;margin-top:8px;font-size:15px;color:var(--muted)}
"""

def field(qid, label, kind, hint):
    ph = html.escape(hint)
    lab = html.escape(label)
    if kind == 'a':
        inp = f'<textarea id="{qid}" rows="3" placeholder="{ph}"></textarea>'
    else:
        t = {'t': 'text', 'tel': 'tel', 'email': 'email'}[kind]
        extra = ' inputmode="tel"' if kind == 'tel' else (' inputmode="email"' if kind == 'email' else '')
        inp = f'<input id="{qid}" type="{t}" placeholder="{ph}"{extra}>'
    return f'<label class="q" for="{qid}"><span>{lab}</span>{inp}</label>'

def page(f):
    order, groups = [], []
    for gi, (gname, qs) in enumerate(f['groups'], 1):
        groups.append(f'<fieldset><legend><b>{gi:02d}</b>{html.escape(gname)}</legend>' + ''.join(field(*q) for q in qs) + '</fieldset>')
        order += [[q[0], q[1], (MKT_SHORT if f is MKT else {}).get(q[0]) or SHORT[q[0]]] for q in qs]
    js = """
(function(){
  var ORDER = __ORDER__, KEY = '__STORE__', HEAD = __HEAD__, WA = '__WA__', PART = __PART__;
  function val(q){ return document.getElementById(q[0]).value.trim(); }
  function parts(){
    var lines = [], skipped = [];
    ORDER.forEach(function(q, i){ var v = val(q); if (v) lines.push((i+1)+'. '+q[2]+': '+v); else skipped.push(i+1); });
    if (skipped.length) lines.push('לא ענה על: ' + skipped.join(', '));
    var out = [], cur = '';
    lines.forEach(function(l){
      while (l.length > PART) { if (cur) { out.push(cur); cur = ''; } out.push(l.slice(0, PART)); l = '(המשך) ' + l.slice(PART); }
      if (cur && (cur.length + l.length + 2) > PART) { out.push(cur); cur = ''; }
      cur += (cur ? '\\n\\n' : '') + l;
    });
    if (cur) out.push(cur);
    var n = out.length;
    return out.map(function(t, i){ return HEAD + (n > 1 ? ' (חלק ' + (i+1) + ' מתוך ' + n + ')' : '') + '\\n\\n' + t; });
  }
  function full(){ return parts().join('\\n\\n'); }
  var sent = {}; try { sent = JSON.parse(sessionStorage.getItem(KEY+'Sent') || '{}'); } catch(e){}
  function mark(i){ sent[i] = 1; try { sessionStorage.setItem(KEY+'Sent', JSON.stringify(sent)); } catch(e){} }
  function render(){
    var ps = parts(), box = document.getElementById('sendbox'), note = document.getElementById('partsnote');
    box.innerHTML = '';
    note.textContent = ps.length > 1 ? 'התשובות ארוכות, אז הן נשלחות ב-' + ps.length + ' הודעות. לוחצים על כל כפתור לפי הסדר, שולחים בוואטסאפ, וחוזרים לכאן.' : '';
    ps.forEach(function(t, i){
      var b = document.createElement('button'); b.type = 'button';
      b.textContent = (sent[i] ? '✓ ' : '') + (ps.length > 1 ? 'שליחת חלק ' + (i+1) + ' מתוך ' + ps.length + ' בוואטסאפ' : 'שליחת התשובות בוואטסאפ');
      if (i) b.style.marginTop = '10px';
      b.addEventListener('click', function(){ var u = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(t); mark(i); render(); var w = window.open(u, '_blank'); if (!w) window.location.href = u; });
      box.appendChild(b);
    });
  }
  function progress(){
    var n = ORDER.filter(function(q){ return val(q); }).length;
    document.getElementById('pf').style.width = (100*n/ORDER.length)+'%';
    document.getElementById('pt').textContent = 'ענית על ' + n + ' מתוך ' + ORDER.length;
  }
  function save(){ try { var d = {}; ORDER.forEach(function(q){ d[q[0]] = document.getElementById(q[0]).value; }); localStorage.setItem(KEY, JSON.stringify(d)); } catch(e){} progress(); sent = {}; try { sessionStorage.removeItem(KEY+'Sent'); } catch(e){} render(); }
  try { var d = JSON.parse(localStorage.getItem(KEY) || '{}'); ORDER.forEach(function(q){ if (d[q[0]]) document.getElementById(q[0]).value = d[q[0]]; }); } catch(e){}
  progress(); render();
  document.querySelector('.page').addEventListener('input', save);
  window.__mizugParts = parts;
  document.getElementById('copy').addEventListener('click', function(){
    var t = full(), m = document.getElementById('msg');
    try { navigator.clipboard.writeText(t).then(function(){ m.textContent = 'הועתק. עכשיו אפשר להדביק בוואטסאפ.'; }, function(){ m.textContent = 'לא הצלחתי להעתיק. אפשר לסמן ולהעתיק ידנית.'; }); }
    catch(e) { m.textContent = 'לא הצלחתי להעתיק. אפשר לסמן ולהעתיק ידנית.'; }
  });
})();
""".replace('__ORDER__', json.dumps(order, ensure_ascii=False)).replace('__STORE__', f['store']).replace('__HEAD__', json.dumps(f['head'], ensure_ascii=False)).replace('__WA__', WA).replace('__PART__', str(PART))
    return f"""<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#F4EFE7">
<title>{html.escape(f['title'])}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500&family=Rubik:wght@300;400;500&display=swap" rel="stylesheet">
<style>{CSS}</style>
</head>
<body>
<div class="page">
<div class="brand">עונה ראשון · בשביל אריאל, מיזוג ישיר</div>
<h1>{html.escape(f['title'])}</h1>
<p class="lead">{html.escape(f['lead'])}</p>
<div class="bar" aria-hidden="true"><div><i id="pf"></i></div><span id="pt"></span></div>
{''.join(groups)}
<p class="note">מה שכתבת נשמר בטלפון, אפשר לסגור ולחזור. הלחיצה פותחת וואטסאפ עם כל התשובות מוכנות לשליחה לאריאל מעונה ראשון (052-466-6175).</p>
<p class="note" id="partsnote"></p>
<div id="sendbox"></div>
<button type="button" class="alt" id="copy">העתקת התשובות</button>
<p id="msg" aria-live="polite"></p>
</div>
<script>{js}</script>
</body>
</html>
"""

def md():
    out = ['# השאלונים לאריאל ממיזוג ישיר', '',
           'נבנו מ-`forms/build.py` (משנים שם ומריצים שוב).', '',
           '- **שאלון המזכירה:** https://onerishon-demo.pages.dev/forms/mizug-bot.html',
           '- **שאלון השיווק:** https://onerishon-demo.pages.dev/forms/mizug-marketing.html', '',
           'הוא ממלא בטלפון ולוחץ "שליחה בוואטסאפ", והתשובות מגיעות לאריאל (שלנו). אם התשובות ארוכות הן מתחלקות לכמה הודעות ("חלק 1 מתוך 3"), כי וואטסאפ לא פותח קישור ארוך מדי באייפון. נבדק 27/12: כל התשובות מגיעות, שום דבר לא נחתך. אחרי שהתשובות מגיעות: מעדכנים את `bots/agency-bot/clients/mizug-yashir/client.js` (בחבילה `automation-agency/pending/mizug-yashir-bot.patch`) ואת `marketing-month-1.md`.', '']
    for f in (BOT, MKT):
        out += [f'## {f["title"]}', '']
        n = 0
        for gname, qs in f['groups']:
            out += [f'### {gname}']
            for q in qs:
                n += 1
                out.append(f'{n}. {q[1]}')
            out.append('')
    return '\n'.join(out)

OUT.mkdir(parents=True, exist_ok=True)
for f in (BOT, MKT):
    (OUT / f"{f['slug']}.html").write_text(page(f), encoding='utf-8')
(ROOT / 'automation-agency/clients/mizug-yashir/questionnaires.md').write_text(md(), encoding='utf-8')
print('ok', sum(len(q) for _, q in BOT['groups']), sum(len(q) for _, q in MKT['groups']))
