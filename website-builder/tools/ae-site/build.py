#!/usr/bin/env python3
"""Assemble the A.E Automations multi-page site from page bodies + shared header/footer."""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[3] / 'ae'
SRC = pathlib.Path(__file__).parent / 'pages'

NAV = [('', 'בית'), ('services/', 'שירותים'), ('how/', 'איך זה עובד'), ('results/', 'תוצאות'),
       ('pricing/', 'מחירים'), ('work/', 'עבודות'), ('contact/', 'צור קשר')]

ICON_WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>'
TICKS = '<svg viewBox="0 0 17 11" aria-hidden="true"><path d="M1 6l3 3 6-7M7 9l1 1 7-8" fill="none" stroke="#34B7F1" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
TRIAL = 'היי, ראיתי את האתר של A.E Automations ואשמח לשבוע ניסיון'

def head(title, desc, p):
    return f'''<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:locale" content="he_IL">
<meta property="og:image" content="https://arieleilon900-bit.github.io/ariel4/ae/img/ph/owners.jpg">
<meta name="theme-color" content="#0E3B2C">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%230E3B2C'/%3E%3Ctext x='32' y='41' font-family='Arial' font-weight='700' font-size='24' fill='%23C6F16A' text-anchor='middle'%3EA.E%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Hebrew:wght@700;800&family=Assistant:wght@400;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{p}assets/site.css">
</head>
<body>
'''

def header(cur, p):
    cur_attr = ' aria-current="page"'
    items = ''.join(
        f'<li><a href="{p}{href}"{cur_attr if href == cur else ""}>{label}</a></li>'
        for href, label in NAV)
    return f'''<header class="site-head">
  <div class="wrap">
    <a class="brand" href="{p}"><i>A.E</i>Automations</a>
    <ul class="menu" id="menu">{items}</ul>
    <div class="head-cta">
      <a class="btn sm" data-wa="{TRIAL}" href="https://wa.me/972524666175">שבוע ניסיון בחינם</a>
      <button class="burger" aria-label="תפריט" aria-controls="menu" aria-expanded="false"><span></span></button>
    </div>
  </div>
</header>
'''

def final(p, img='phone-woman.jpg'):
    return f'''<section class="final">
  <div class="wrap">
    <div class="final-box rv">
      <div class="txt">
        <h2>שבוע אחד בחינם. בסופו תדע כמה לקוחות פספסת.</h2>
        <p>המזכירה עונה ללקוחות שלך שבוע שלם. בסוף השבוע תקבל דוח עם כל הפניות, ואז תחליט.</p>
        <a class="btn" data-wa="{TRIAL}" href="https://wa.me/972524666175">{ICON_WA}להתחיל שבוע ניסיון</a>
        <div class="alt">מעדיף לדבר? אריאל עונה בעצמו: <a class="num" href="tel:+972524666175">052-466-6175</a></div>
      </div>
      <div class="img"><img src="{p}img/ph/{img}" alt="בעלת עסק קוראת הודעה בטלפון" loading="lazy" width="1000" height="563"></div>
    </div>
  </div>
</section>
'''

def footer(p):
    return f'''<footer class="site-foot">
  <div class="wrap">
    <div class="cols">
      <div>
        <a class="brand" href="{p}"><i>A.E</i>Automations</a>
        <p>מזכירה בוואטסאפ ומחלקת שיווק לעסקים קטנים. אריאל ואליה, ישראל.</p>
      </div>
      <div><h4>שירותים</h4><ul>
        <li><a href="{p}services/#answer">מזכירה בוואטסאפ</a></li>
        <li><a href="{p}services/#brand">אתר ומיתוג</a></li>
        <li><a href="{p}services/#reach">גוגל, תוכן וסושיאל</a></li>
        <li><a href="{p}services/#return">ביקורות ולקוחות חוזרים</a></li></ul></div>
      <div><h4>החברה</h4><ul>
        <li><a href="{p}how/">איך זה עובד</a></li>
        <li><a href="{p}results/">תוצאות</a></li>
        <li><a href="{p}work/">אתרים שבנינו</a></li>
        <li><a href="{p}pricing/">מחירים</a></li></ul></div>
      <div><h4>דברו איתנו</h4><ul>
        <li><a data-wa="{TRIAL}" href="https://wa.me/972524666175">וואטסאפ</a></li>
        <li><a class="num" href="tel:+972524666175">052-466-6175</a></li>
        <li><a href="{p}contact/">טופס פנייה</a></li></ul></div>
    </div>
    <div class="bottom"><span>© 2026 A.E Automations</span><span><a href="{p}privacy/">מדיניות פרטיות</a></span></div>
  </div>
</footer>
<div class="mbar">
  <a class="btn" data-wa="{TRIAL}" href="https://wa.me/972524666175">{ICON_WA}שבוע ניסיון בחינם</a>
  <a class="tel" href="tel:+972524666175">חיוג</a>
</div>
<script src="{p}assets/site.js"></script>
</body>
</html>
'''

PAGES = [
    # (file in pages/, output path, nav key, title, description, final image or None)
    ('home.html', 'index.html', '', 'A.E Automations | מזכירה בוואטסאפ ומחלקת שיווק לעסק שלך',
     'כל לקוח שפונה לעסק שלך מקבל תשובה תוך 3 שניות. מזכירה בוואטסאפ, אתר, גוגל, ביקורות וסושיאל בתשלום חודשי אחד. שבוע ניסיון בחינם.', 'phone-woman.jpg'),
    ('services.html', 'services/index.html', 'services/', 'שירותים | A.E Automations',
     'מה אנחנו בונים לעסק שלך: מזכירה בוואטסאפ, זימון תורים, הצעות מחיר וגבייה, אתר, גוגל, ביקורות, תוכן וסושיאל.', 'cafe.jpg'),
    ('how.html', 'how/index.html', 'how/', 'איך זה עובד | A.E Automations',
     'מהשיחה הראשונה ועד הסיכום השבועי: המזכירה באוויר תוך 72 שעות, ומה קורה בחודש הראשון.', 'phone-cafe.jpg'),
    ('results.html', 'results/index.html', 'results/', 'תוצאות | A.E Automations',
     'מספרים אמיתיים מהיומן של מנעולן בנתניה: 19 פניות נענו ו-11 חשבוניות יצאו בארבעת הימים הראשונים.', 'phone-woman.jpg'),
    ('pricing.html', 'pricing/index.html', 'pricing/', 'מחירים | A.E Automations',
     'שלוש חבילות במחיר חודשי קבוע, השוואה מלאה, ההתחייבויות שלנו בחוזה ושאלות נפוצות.', 'owners.jpg'),
    ('work.html', 'work/index.html', 'work/', 'אתרים שבנינו | A.E Automations',
     'אתרים שבנינו לעסקים בישראל: מנעולנים, דירות אירוח, אדריכלות, עיצוב פנים ופרויקטים.', 'phone-cafe.jpg'),
    ('contact.html', 'contact/index.html', 'contact/', 'צור קשר | A.E Automations',
     'ספר לנו על העסק שלך ונחזור אליך בוואטסאפ. אפשר גם להתקשר: 052-466-6175.', None),
]

for src, out, key, title, desc, fin in PAGES:
    p = '' if out == 'index.html' else '../'
    body = (SRC / src).read_text().replace('{P}', p).replace('{WA}', ICON_WA).replace('{TICKS}', TICKS).replace('{TRIAL}', TRIAL)
    html = head(title, desc, p) + header(key, p) + '<main>\n' + body + (final(p, fin) if fin else '') + '</main>\n' + footer(p)
    dest = ROOT / out
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(html)
    print('wrote', dest, len(html))
