# בונה את שאלון המזכירה ליופי (צימרים). מבוסס על השאלון של מיזוג ישיר.
# הרצה: python3 automation-agency/clients/yofi-zimmer/forms/build.py
# יוצא: automation-agency/demos/public/forms/yofi-bot.html (עולה לבד ל-onerishon-demo.pages.dev/forms/)
#        automation-agency/clients/yofi-zimmer/questionnaire.md (גרסת טקסט)
import html, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[4]
OUT = ROOT / 'automation-agency/demos/public/forms'
WA = '972524666175'  # אריאל, עונה ראשון

# (id, שאלה, סוג, רמז). סוג: t = שורה, a = כמה שורות, tel, email
BOT = {
    'slug': 'yofi-bot', 'store': 'yofiBot',
    'title': 'המזכירה של הצימרים: כמה שאלות',
    'lead': 'כדי שהמזכירה תענה לאורחים בדיוק כמוך, ותדע להגיד את הדברים הנכונים על הצימרים. אפשר לענות בקצרה ולדלג על מה שלא בטוח, ונשלים בשיחה. לוקח בערך 15 דקות.',
    'head': 'תשובות לשאלון המזכירה (הצימרים של יופי):',
    'groups': [
        ('איך היא מדברת', [
            ('name', 'איך קוראים למתחם, ובשם מי המזכירה עונה? אנחנו חשבנו: "כאן הצימרים של יופי". מתאים?', 't', 'כן, או כתוב את השם המדויק'),
            ('langs', 'באילו שפות אורחים כותבים לך? (היא עונה בעברית, ערבית, רוסית ואנגלית)', 't', 'למשל: בעיקר עברית, לפעמים אנגלית'),
            ('style', 'איך אתה פותח שיחה עם אורח, ואיך אתה סוגר? יש משפטים שאתה תמיד אומר?', 'a', 'למשל: "היי, יופי מהצימרים, לאיזה תאריך חשבתם?"'),
            ('emoji', 'אתה כותב לאורחים עם אימוג׳ים, או בלי?', 't', 'עם / בלי / קצת'),
        ]),
        ('הצימרים', [
            ('units', 'כמה צימרים יש? לכל אחד: שם, לכמה אנשים, ומה יש בו', 'a', 'למשל: "צימר הגפן: זוג, ג׳קוזי, נוף. צימר הזית: עד 5, מטבח מלא"'),
            ('features', 'מה יש במתחם לכולם? (בריכה, בריכה מחוממת, סאונה, מנגל, גינה, נוף, מטבחון, חניה)', 'a', ''),
            ('where', 'איפה המתחם, ואיך מגיעים? (ישוב, קישור לוויז, חניה, דרך עפר?)', 'a', ''),
            ('who', 'למי זה מתאים? רק זוגות, גם משפחות עם ילדים? יש גיל מינימום?', 't', ''),
            ('pets', 'חיות מחמד: מותר? בתוספת תשלום?', 't', 'כן / לא / בתוספת'),
            ('access', 'נגישות: יש מדרגות? מתאים לכיסא גלגלים או לאנשים מבוגרים?', 't', ''),
            ('photos', 'איפה אפשר לראות תמונות? (אתר, אינסטגרם, דף בצימרטופ) היא תשלח את הקישור', 'a', 'קישור'),
        ]),
        ('מחירים והזמנות', [
            ('price', 'מחירים: מותר למזכירה להגיד מחיר? אם כן, תכתוב מחירון (אמצע שבוע, סוף שבוע, חגים, אוגוסט). אם לא, היא אומרת שאתה חוזר עם מחיר', 'a', 'למשל: אמצע שבוע 900 ₪ לזוג ללילה, סופ״ש 1,300 ₪. או: לא להגיד מחירים'),
            ('minNights', 'יש מינימום לילות? (בסוף שבוע, בחגים, באוגוסט)', 't', 'למשל: סופ״ש מינימום 2 לילות'),
            ('times', 'שעות כניסה ויציאה? אפשר יציאה מאוחרת, ובכמה?', 't', 'למשל: כניסה 15:00, יציאה 11:00, יציאה מאוחרת עד 14:00 ב-200 ₪'),
            ('deposit', 'מקדמה: כמה, ואיך משלמים? (העברה, ביט, אשראי בטלפון)', 't', ''),
            ('cancel', 'מדיניות ביטול: עד מתי מבטלים בלי תשלום? מה קורה אחר כך?', 'a', ''),
            ('pay', 'איך משלמים את היתרה?', 't', 'מזומן, ביט, העברה, אשראי'),
            ('availability', 'איך אתה יודע מה פנוי? (יומן גוגל, מערכת הזמנות, מחברת, בראש) היא לא מבטיחה תאריך, רק אוספת פרטים ומעבירה אליך. מתאים?', 'a', ''),
            ('discounts', 'יש הנחות? (אמצע שבוע, כמה לילות, רגע אחרון, אורח חוזר) מותר לה להציע?', 'a', ''),
        ]),
        ('תוספות ואירועים', [
            ('extras', 'מה אפשר להזמין בתוספת? (ארוחת בוקר, עיסוי, קישוט רומנטי, יין, עוגה) ובכמה?', 'a', ''),
            ('events', 'מישהו כותב "יום נישואין" או "אני רוצה להציע נישואין". מה אתה מציע להם?', 'a', ''),
            ('groups', 'אפשר לשכור את כל המתחם? (משפחה מורחבת, חברים, סדנה) לכמה אנשים?', 't', ''),
            ('dayuse', 'יש צימר לכמה שעות, או "יום כיף" בלי לינה?', 't', 'כן ובכמה / לא'),
        ]),
        ('מאיפה מגיעות פניות', [
            ('sources', 'מאילו אתרים מגיעים אליך אורחים? (צימרטופ, צימר360, בוקינג, אתר שלך, אינסטגרם, פייסבוק, חברים)', 'a', ''),
            ('zimmertop', 'כשמישהו פונה דרך צימרטופ: מגיע לך SMS, מייל, או שניהם? אפשר לשלוח לי צילום מסך של אחד (אפשר להסתיר את המספר)', 't', 'SMS / מייל / שניהם'),
            ('phone', 'הטלפון שלך אנדרואיד או אייפון?', 't', ''),
            ('faq', 'מה אורחים שואלים הכי הרבה? ומה אתה עונה? (מה שתכתוב כאן היא תענה כמעט מילה במילה)', 'a', 'למשל: "יש ג׳קוזי בפנים?" ← "כן, בכל צימר..."'),
            ('expensive', 'אורח אומר "יקר לי". מה אתה עונה לו?', 'a', ''),
        ]),
        ('אורחים שכבר במתחם', [
            ('arrival', 'יום לפני ההגעה, המזכירה יכולה לשלוח לאורח הודעה עם הוראות הגעה, שעת כניסה ומה להביא. רוצה? מה לכתוב בה?', 'a', 'כן, ומה לכתוב / לא'),
            ('stayInfo', 'מה אורחים שואלים בזמן השהייה? (סיסמת וויפי, איך מדליקים את הג׳קוזי, איפה המפתח, מסעדות באזור) היא יכולה לענות במקומך', 'a', ''),
            ('urgent', 'מתי היא מעבירה אליך מיד? אנחנו חשבנו: אורח נעול בחוץ, אין מים חמים או חשמל, נזילה, משהו שבור, פציעה. מתאים? עוד משהו?', 'a', 'כן, או מה להוסיף'),
            ('review', 'אחרי שהאורחים עוזבים, היא יכולה לשלוח תודה ובקשה לביקורת. איפה הכי חשוב לך ביקורות? (גוגל, צימרטופ)', 't', ''),
            ('shabbat', 'שבת וחגים: הרבה אורחים כותבים בשבת. שהמזכירה תענה גם בשבת, או תשתוק ותענה במוצאי שבת?', 't', 'לענות / לשתוק עד מוצ״ש'),
        ]),
        ('מה מגיע אליך', [
            ('notify', 'לאיזה מספר לשלוח לך את הסיכום של כל פנייה? (חייב להיות מספר אחר מהמספר של הצימרים. אם אין, אפשר במייל)', 'tel', ''),
            ('summary', 'מה חשוב לך לראות בסיכום? אנחנו חשבנו: שם, טלפון, תאריכים, כמה אנשים, איזה צימר, אירוע מיוחד, ומאיפה הגיע', 'a', 'כן, או מה לשנות'),
            ('replyTime', 'תוך כמה זמן אתה בדרך כלל חוזר לאורח? (אם לא חזרת, היא מזכירה לך)', 't', 'למשל: תוך שעה'),
        ]),
        ('פרטים לחיבור', [
            ('address', 'כתובת המתחם (בשביל האימות מול וואטסאפ)', 't', ''),
            ('email', 'מייל של העסק', 'email', ''),
            ('filter', 'יש לך בטלפון נטפרי או סינון אחר?', 't', 'כן / לא'),
            ('auto', 'יש לך בוואטסאפ ביזנס הודעת פתיחה או היעדרות אוטומטית? מה כתוב בה?', 'a', ''),
            ('chats', 'הכי חשוב: אחרי הטופס, שלח לי 3-5 שיחות אמיתיות עם אורחים (ייצוא צ׳אט מוואטסאפ, בלי מדיה). ככה היא תכתוב בדיוק כמוך. אפשר?', 't', 'כן, אשלח'),
        ]),
    ],
}

SHORT = {
 'name':'שם','langs':'שפות','style':'פתיחה וסגירה','emoji':'אימוג׳ים','units':'הצימרים','features':'מה יש במתחם','where':'מיקום והגעה','who':'למי מתאים',
 'pets':'חיות','access':'נגישות','photos':'תמונות','price':'מחירים','minNights':'מינימום לילות','times':'כניסה ויציאה','deposit':'מקדמה','cancel':'ביטול',
 'pay':'תשלום','availability':'איך יודע מה פנוי','discounts':'הנחות','extras':'תוספות','events':'אירועים','groups':'כל המתחם','dayuse':'יום כיף',
 'sources':'מאיפה מגיעים','zimmertop':'צימרטופ','phone':'סוג טלפון','faq':'שאלות נפוצות','expensive':'"יקר לי"','arrival':'הודעה לפני הגעה',
 'stayInfo':'שאלות בזמן השהייה','urgent':'דחוף','review':'ביקורות','shabbat':'שבת','notify':'מספר לסיכומים','summary':'מה בסיכום','replyTime':'זמן חזרה',
 'address':'כתובת','email':'מייל','filter':'סינון','auto':'הודעה אוטומטית','chats':'שיחות לדוגמה',
}
MKT_SHORT = {}
MKT = None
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
        order += [[q[0], q[1], SHORT[q[0]]] for q in qs]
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
  window.__formParts = parts;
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
<div class="brand">עונה ראשון · בשביל יופי, הצימרים</div>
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
    out = ['# שאלון המזכירה ליופי (צימרים)', '', 'נבנה מ-`forms/build.py`. הקישור: https://onerishon-demo.pages.dev/forms/yofi-bot', '',
           'הוא ממלא בטלפון ולוחץ "שליחה בוואטסאפ", והתשובות מגיעות לאריאל (שלנו), בכמה חלקים אם הן ארוכות. אחרי שהתשובות מגיעות: מעדכנים את `bots/agency-bot/clients/yofi-zimmer/client.js` (בחבילה `automation-agency/pending/lead-in.patch`).', '']
    n = 0
    for gname, qs in BOT['groups']:
        out += [f'## {gname}']
        for q in qs:
            n += 1
            out.append(f'{n}. {q[1]}')
        out.append('')
    return '\n'.join(out)

OUT.mkdir(parents=True, exist_ok=True)
(OUT / f"{BOT['slug']}.html").write_text(page(BOT), encoding='utf-8')
(ROOT / 'automation-agency/clients/yofi-zimmer/questionnaire.md').write_text(md(), encoding='utf-8')
print('ok', sum(len(q) for _, q in BOT['groups']))
