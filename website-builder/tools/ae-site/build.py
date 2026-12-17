#!/usr/bin/env python3
"""Assemble the A.E Automations site (v4) from page bodies + shared header/footer.

Placeholders in pages/*.html:
  {P}      path prefix ('' on home, '../' on subpages)
  {WA}     WhatsApp icon      {AR} arrow icon     {TICKS} blue double tick
  {TRIAL}  trial WhatsApp text
  {FACE:color:tilt:delay}  geometric mood face (sad -> happy, animated in site.js)
"""
import pathlib, re, hashlib, json, os
from html import escape as html_escape

ROOT = pathlib.Path(__file__).resolve().parents[3] / 'ae'
SRC = pathlib.Path(__file__).parent / 'pages'
# cache-busting: browsers must fetch new CSS/JS whenever they change
VER = hashlib.sha1((ROOT / 'assets/site.css').read_bytes() + (ROOT / 'assets/site.js').read_bytes()).hexdigest()[:8]

NAV = [('services/', 'שירותים'), ('pricing/', 'חבילות ומחירים'), ('work/', 'פרויקטים ותוצאות'),
       ('how/', 'איך זה עובד'), ('contact/', 'צור קשר')]

ICON_WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>'
ICON_AR = '<svg class="ar" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>'
TICKS = '<svg viewBox="0 0 17 11" aria-hidden="true"><path d="M1 6l3 3 6-7M7 9l1 1 7-8" fill="none" stroke="#34B7F1" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
TRIAL = 'היי, ראיתי את האתר של A.E Automations ואשמח לשבוע ניסיון'
COLORS = {'coral': '#E2703A', 'pink': '#EDB7AF', 'yellow': '#E8C54A', 'green': '#8DBB6B', 'blue': '#4A6EA9', 'ink': '#121212', 'white': '#FAFAF7'}

def face(m):
    c = COLORS.get(m.group(1), m.group(1)); tilt = m.group(2) or '0'; d = m.group(3) or '0'
    return (f'<svg class="face-m" viewBox="0 0 100 100" data-tilt="{tilt}" data-d="{d}" aria-hidden="true">'
            f'<rect x="25" y="26" width="13" height="13" fill="{c}"/><rect x="62" y="26" width="13" height="13" fill="{c}"/>'
            f'<path class="mouth" d="M20 72 Q50 42 80 72" fill="none" stroke="{c}" stroke-width="12"/></svg>')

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
<meta property="og:image" content="https://arieleilon900-bit.github.io/ariel4/ae/img/hf/hero-barber.jpg">
<meta name="theme-color" content="#121212">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23121212'/%3E%3Crect x='16' y='18' width='9' height='9' fill='%238DBB6B'/%3E%3Crect x='39' y='18' width='9' height='9' fill='%238DBB6B'/%3E%3Cpath d='M14 40 Q32 56 50 40' fill='none' stroke='%238DBB6B' stroke-width='7'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{p}assets/site.css?v={VER}">
</head>
<body>
<a class="skip" href="#main">דילוג לתוכן</a>
'''

def header(cur, p):
    cur_attr = ' aria-current="page"'
    items = ''.join(
        f'<li><a href="{p}{href}"{cur_attr if href == cur else ""}>{label}</a></li>'
        for href, label in NAV)
    return f'''<header class="site-head">
  <div class="wrap">
    <a class="brand" href="{p}" aria-label="A.E Automations, לדף הבית"><i>A.E</i>Automations</a>
    <ul class="menu" id="menu">{items}</ul>
    <div class="head-cta">
      <a class="btn sm" data-wa="{TRIAL}" href="https://wa.me/972524666175">שבוע ניסיון בחינם</a>
      <button class="burger" aria-label="תפריט" aria-controls="menu" aria-expanded="false"><span></span></button>
    </div>
  </div>
</header>
'''

def final(p):
    return f'''<section class="final">
  <img src="{p}img/hf/street.jpg" alt="" loading="lazy" width="1920" height="1080">
  <div class="wrap">
    <h2 class="rv"><span class="l">שבוע אחד בחינם.</span>בסופו תדע כמה לקוחות פספסת.</h2>
    <p class="rv d1">קודם אנחנו עובדים בשבילך שבוע שלם, בחינם. בסופו מקבלים דוח עם כל הפניות, ורק אז מחליטים.</p>
    <div class="row rv d2">
      <a class="btn" data-wa="{TRIAL}" href="https://wa.me/972524666175">{ICON_WA}להתחיל שבוע ניסיון</a>
      <a class="btn line" href="{p}contact/">להשאיר פרטים</a>
    </div>
    <div class="alt rv d3">מעדיפים לדבר? <a class="num" href="tel:+972524666175">052-466-6175</a></div>
  </div>
</section>
'''

def footer(p):
    return f'''<footer class="site-foot">
  <div class="wrap">
    <div class="cols">
      <div>
        <a class="brand" href="{p}"><i>A.E</i>Automations</a>
        <p class="quote">לקוח שכתב לך ב-23:00 לא יחכה לבוקר. הוא יכתוב למתחרה.</p>
      </div>
      <div><h4>שירותים</h4><ul>
        <li><a href="{p}services/#answer">מזכירה בוואטסאפ</a></li>
        <li><a href="{p}services/#brand">אתר ומיתוג</a></li>
        <li><a href="{p}services/#reach">גוגל, תוכן ורשתות</a></li>
        <li><a href="{p}services/#return">ביקורות ולקוחות חוזרים</a></li></ul></div>
      <div><h4>A.E Automations</h4><ul>
        <li><a href="{p}pricing/">חבילות ומחירים</a></li>
        <li><a href="{p}work/">פרויקטים ותוצאות</a></li>
        <li><a href="{p}how/">איך זה עובד</a></li>
        <li><a href="{p}privacy/">מדיניות פרטיות</a></li>
        <li><a href="{p}accessibility/">הצהרת נגישות</a></li></ul></div>
      <div><h4>דברו איתנו</h4><ul>
        <li><a data-wa="{TRIAL}" href="https://wa.me/972524666175">וואטסאפ</a></li>
        <li><a class="num" href="tel:+972524666175">052-466-6175</a></li>
        <li><a href="{p}contact/">טופס פנייה</a></li>
        <li>אריאל ואליה, ישראל</li></ul></div>
    </div>
    <div class="bottom"><span>© 2026 A.E Automations</span><span>מזכירה בוואטסאפ ומחלקת שיווק לעסקים קטנים</span></div>
  </div>
</footer>
<a class="fab" data-wa="{TRIAL}" href="https://wa.me/972524666175" aria-label="לכתוב לנו בוואטסאפ">{ICON_WA}</a>
<div class="mbar">
  <a class="btn" data-wa="{TRIAL}" href="https://wa.me/972524666175">{ICON_WA}שבוע ניסיון בחינם</a>
  <a class="tel" href="tel:+972524666175">חיוג</a>
</div>
<script src="{p}assets/site.js?v={VER}"></script>
</body>
</html>
'''

PAGES = [
    # (source, output, nav key, title, description, final CTA?)
    ('home.html', 'index.html', '', 'A.E Automations | מזכירה בוואטסאפ ומחלקת שיווק לעסקים קטנים',
     'מזכירה בוואטסאפ שעונה לכל לקוח, גם ב-2 בלילה, ומחלקת שיווק שדואגת שימצאו אותך: אתר, גוגל, ביקורות ורשתות. שבוע ניסיון בחינם.', True),
    ('services.html', 'services/index.html', 'services/', 'שירותים | A.E Automations',
     '20 שירותים בארבעה תחומים: מזכירה בוואטסאפ, זימון תורים, הצעות מחיר וגבייה, אתר, גוגל, ביקורות, תוכן ורשתות.', True),
    ('pricing.html', 'pricing/index.html', 'pricing/', 'חבילות ומחירים | A.E Automations',
     'שלוש חבילות במחיר חודשי קבוע, השוואה מלאה, ההתחייבויות שלנו בחוזה ושאלות נפוצות.', True),
    ('work.html', 'work/index.html', 'work/', 'פרויקטים ותוצאות | A.E Automations',
     'מספרים אמיתיים מהיומן של מנעולן בנתניה, הבוט לדירות נופש, ואתרים שבנינו לעסקים בישראל.', True),
    ('how.html', 'how/index.html', 'how/', 'איך זה עובד | A.E Automations',
     'מהשיחה הראשונה ועד הסיכום השבועי: המזכירה באוויר תוך 72 שעות, ומה קורה בחודש הראשון.', True),
    ('privacy.html', 'privacy/index.html', 'privacy/', 'מדיניות פרטיות | A.E Automations',
     'איזה מידע נשמר כשפונים לעסק שעובד עם A.E Automations, למה, ואיך מוחקים אותו.', False),
    ('accessibility.html', 'accessibility/index.html', 'accessibility/', 'הצהרת נגישות | A.E Automations',
     'מה עשינו כדי שהאתר יהיה נגיש, ואיך פונים אלינו אם נתקלתם בבעיה.', False),
    ('contact.html', 'contact/index.html', 'contact/', 'צור קשר | A.E Automations',
     'ספרו לנו על העסק ונחזור אליכם בוואטסאפ. אפשר גם להתקשר: 052-466-6175.', False),
]


# Client reviews. Only real reviews with written permission go in reviews.json.
# Each entry: name, business, city, stars (1-5), text, consent (date the client
# agreed, e.g. "2026-12-20"), source (where it was written), optional link.
# With no reviews the section is not rendered at all.
REQUIRED = ('name', 'business', 'city', 'stars', 'text', 'consent', 'source')

def load_reviews():
    path = os.environ.get('AE_REVIEWS') or (pathlib.Path(__file__).parent / 'reviews.json')
    data = json.loads(pathlib.Path(path).read_text())
    for i, r in enumerate(data):
        missing = [k for k in REQUIRED if not str(r.get(k, '')).strip()]
        if missing:
            raise SystemExit(f'reviews.json entry {i + 1} is missing {missing}: no review goes live without them')
        if not 1 <= int(r['stars']) <= 5:
            raise SystemExit(f'reviews.json entry {i + 1}: stars must be 1 to 5')
    return data

REVIEWS = load_reviews()

def reviews_html(p):
    if not REVIEWS:
        return ''
    e = html_escape
    cards = []
    for i, r in enumerate(REVIEWS):
        n = int(r['stars'])
        stars = '<span class="stars" aria-label="%d מתוך 5">%s%s</span>' % (
            n, '<i class="on"></i>' * n, '<i></i>' * (5 - n))
        link = r.get('link', '').strip()
        if link and not link.startswith('http'):
            link = p + link
        more = f'<a class="rv-link" href="{e(link)}">לאתר שבנינו {ICON_AR}</a>' if link else ''
        cards.append(
            f'<figure class="rev rv d{i % 3}">{stars}'
            f'<blockquote>{e(r["text"])}</blockquote>'
            f'<figcaption><b>{e(r["name"])}</b><span>{e(r["business"])}, {e(r["city"])}</span>{more}</figcaption></figure>')
    count = len(REVIEWS)
    title = 'מה אומרים בעלי העסקים' if count > 1 else 'מה אומר בעל העסק'
    return f'''<section class="sec paper reviews" id="reviews">
  <div class="wrap">
    <div class="split2" style="align-items:end;margin-bottom:50px">
      <h2 class="h-l rv">{title}</h2>
      <p class="lead rv d1">במילים שלהם, ובאישור שלהם.</p>
    </div>
    <div class="revs">{''.join(cards)}</div>
  </div>
</section>
'''

# The three plans, in one place for home and pricing. Prices must match package/PACKAGE.md.
PLAN_DATA = [
    dict(key='full', name='מחלקה מלאה', face='green', hot=False, monthly=2990, per_day='פחות מ-₪100 ליום',
         setup='הקמה ₪1,000', term='התחייבות לשנה',
         who='לעסק שרוצה מחלקת שיווק בלי להעסיק אחת',
         items=['מזכירה בוואטסאפ 24/7, עם תורים ותזכורות',
                'הצעות מחיר, חשבוניות וגבייה',
                'אתר שעובר לבעלותך אחרי שנה, ומייל עסקי',
                'גוגל: פרופיל, 2 מאמרים בחודש וביקורות',
                'רשתות: 12 פוסטים ו-8 רילסים בחודש, ועריכת תמונות',
                'לוגו, מיתוג, מצגת וכרטיס ביקור דיגיטלי ולדפוס',
                'וואטסאפ עסקי, קטלוג, רשימת תפוצה ומועדון לקוחות',
                'פגישה חודשית, דוח מתחרים וסיכום כל ראשון'],
         cta='לקבוע שיחת היכרות', wa='היי, מעניינת אותי חבילת מחלקה מלאה'),
    dict(key='growth', name='צמיחה', face='coral', hot=True, monthly=1490, per_day='פחות מ-₪50 ליום',
         setup='הקמה לפי היקף העסק', term='התחייבות לשנה',
         who='לעסק שרוצה שימצאו אותו בגוגל ויבחרו בו',
         items=['מזכירה בוואטסאפ 24/7, עם תורים ותזכורות',
                'הצעות מחיר, חשבוניות וגבייה',
                'אתר שעובר לבעלותך אחרי שנה, ומייל עסקי',
                'גוגל: פרופיל, 2 מאמרים בחודש וביקורות',
                'קטלוג ורשימת תפוצה בוואטסאפ',
                'וואטסאפ עסקי מסודר וכרטיס ביקור דיגיטלי',
                'סיכום כל יום ראשון'],
         cta='לדבר איתנו על צמיחה', wa='היי, מעניינת אותי חבילת צמיחה'),
    dict(key='sec', name='מזכירה', face='blue', hot=False, monthly=690, per_day='פחות מ-₪25 ליום',
         setup='הקמה לפי היקף העסק', term='התחייבות לחצי שנה',
         who='לעסק של אדם אחד שמפספס הודעות באמצע עבודה',
         items=['מזכירה בוואטסאפ 24/7, גם בהודעות קוליות',
                'שיחה שלא ענית הופכת להודעה בוואטסאפ',
                'זימון תורים ותזכורת יום לפני',
                'הצעות מחיר, חשבוניות וגבייה',
                'וואטסאפ עסקי מסודר וכרטיס ביקור דיגיטלי',
                'סיכום כל יום ראשון'],
         cta='להתחיל בשבוע ניסיון', wa='היי, מעניינת אותי חבילת מזכירה'),
]

def plans_html(pricing):
    out = []
    for i, d in enumerate(PLAN_DATA):
        delay = f' d{i}' if i else ''
        m = d['monthly']
        num = f'<b class="num" data-m="{m}">₪{m:,}</b>' if pricing else f'<b class="num">₪{m:,}</b>'
        note = '<span data-annual-note hidden> · בתשלום שנתי מראש</span>' if pricing else ''
        badge = '<span class="badge">הכי מתאימה לרוב העסקים</span>' if d['hot'] else ''
        items = ''.join(f'<li>{x}</li>' for x in d['items'])
        btn = 'btn' if d['hot'] else 'btn line'
        out.append(f'''      <div class="plan{' hot' if d['hot'] else ''} rv{delay}">
        {badge}<div class="pc">{{FACE:{d['face']}:0}}</div>
        <h3>{d['name']}</h3><p class="who">{d['who']}</p>
        <div class="price">{num}<small>לחודש</small></div>
        <div class="perday">{d['per_day']}</div>
        <div class="setup">{d['setup']} · {d['term']}{note}</div>
        <ul>{items}</ul>
        <a class="{btn}" data-wa="{d['wa']}" href="https://wa.me/972524666175">{d['cta']}</a>
      </div>
''')
    return '<div class="plans">\n' + ''.join(out) + '    </div>'

PLANS = ['מזכירה', 'צמיחה', 'מחלקה מלאה']

def plan_tags(m):
    return ''.join('<span%s>%s</span>' % (' class="on"' if f == '1' else '', n)
                   for f, n in zip(m.group(1), PLANS))

def render(text, p):
    text = text.replace('{PLANS:home}', plans_html(False)).replace('{PLANS:pricing}', plans_html(True))
    text = text.replace('{REVIEWS}', reviews_html(p))
    text = re.sub(r'\{PL:([01]{3})\}', plan_tags, text)
    text = re.sub(r'\{FACE:([a-z#0-9]+):?(-?[0-9.]*):?([0-9]*)\}', face, text)
    return (text.replace('{P}', p).replace('{WA}', ICON_WA).replace('{AR}', ICON_AR)
                .replace('{TICKS}', TICKS).replace('{TRIAL}', TRIAL))

for src, out, key, title, desc, fin in PAGES:
    p = '' if out == 'index.html' else '../'
    body = render((SRC / src).read_text(), p)
    html = (head(title, desc, p) + header(key, p) + '<main id="main">\n' + body +
            (final(p) if fin else '') + '</main>\n' + footer(p))
    html = render(html, p)
    dest = ROOT / out
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(html)
    print('wrote', dest.relative_to(ROOT.parent), len(html))

# old URL from v3: /ae/results/ now lives in /ae/work/#results
(ROOT / 'results').mkdir(exist_ok=True)
(ROOT / 'results' / 'index.html').write_text('''<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><title>תוצאות | A.E Automations</title>
<meta http-equiv="refresh" content="0; url=../work/#results"><link rel="canonical" href="../work/">
</head><body><a href="../work/#results">התוצאות עברו לעמוד הפרויקטים</a></body></html>
''')
print('wrote results redirect')
