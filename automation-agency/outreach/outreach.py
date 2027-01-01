"""מערכת המיילים של A.E Automations.

שלוש פקודות (רצות מ-GitHub Actions, outreach.yml):
  send    שולח את המייל הראשון (בקשת רשות) לעסקים הבאים בתור, עד המכסה היומית.
  inbox   קורא תשובות. מעוניין: שולח לו את מכתב המכירה ומודיע לאריאל מיד.
          "הסר": לא כותבים לו יותר. מייל שחזר: מסומן.
  report  סופר מה עובד: אחוז תשובות ומעוניינים לכל נוסח ולכל תחום (report.md).

הכל נשמר ב-state.csv (מי קיבל מה ומתי, ומה ענה). אף עסק לא מקבל מייל ראשון פעמיים.
כל עוד ב-config.json כתוב "live": false, שום מייל לא יוצא (רק סימולציה ללוג).
"""
import csv, datetime as dt, email, email.utils, imaplib, json, os, random, re, smtplib, sys, time, urllib.parse
from email.header import decode_header, make_header
from email.mime.text import MIMEText
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
IL = ZoneInfo("Asia/Jerusalem")
CFG = json.load(open(os.path.join(HERE, "config.json"), encoding="utf-8"))
TPL = json.load(open(os.path.join(HERE, "templates.json"), encoding="utf-8"))
STATE = os.path.join(HERE, "state.csv")
FIELDS = ["email", "business", "category", "variant", "subject", "message_id", "sent_at",
          "status", "reply_at", "reply_summary", "letter_sent_at", "replies"]
SENDER = os.environ.get("OUTREACH_EMAIL", CFG["sender_email"])
PASSWORD = os.environ.get("OUTREACH_GMAIL_APP_PASSWORD", "")
NOTIFY = CFG["notify_email"]
LIVE = bool(CFG.get("live")) and os.environ.get("FORCE_DRY_RUN") != "1"


def now():
    return dt.datetime.now(IL)


def load_state():
    if not os.path.exists(STATE):
        return []
    return list(csv.DictReader(open(STATE, encoding="utf-8")))


def save_state(rows):
    with open(STATE, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in FIELDS})


def leads():
    rows = list(csv.DictReader(open(os.path.join(HERE, "leads.csv"), encoding="utf-8")))
    blocked = {l.strip().lower() for l in open(os.path.join(HERE, "do-not-contact.txt"), encoding="utf-8")
               if l.strip() and not l.startswith("#")}
    out, seen = [], set()
    for r in rows:
        e = r["email"].strip().lower()
        if not e or e in seen or e in blocked or e.split("@")[1] in blocked:
            continue
        seen.add(e)
        out.append(r)
    return out


# ---------- when it's OK to send ----------
def sending_window_open(t):
    if t.weekday() == 4 and t.hour >= 13:  # שישי אחרי 13:00
        return False
    if t.weekday() == 5:  # שבת
        return False
    if t.strftime("%Y-%m-%d") in CFG.get("holidays", []):
        return False
    return CFG["send_hours"][0] <= t.hour < CFG["send_hours"][1]


def daily_cap(state):
    days = sorted({r["sent_at"][:10] for r in state if r.get("sent_at")})
    today = now().strftime("%Y-%m-%d")
    n = len([d for d in days if d != today])
    return min(CFG["max_per_day"], CFG["start_per_day"] + CFG["step_per_day"] * n)


# ---------- which wording to use: learn from results ----------
def variant_stats(state):
    st = {v: {"sent": 0, "replied": 0, "interested": 0} for v in TPL["first"]}
    for r in state:
        v = r.get("variant")
        if v not in st or not r.get("sent_at"):
            continue
        st[v]["sent"] += 1
        if r["status"] in ("interested", "not_interested", "question", "unsubscribe", "hot"):
            st[v]["replied"] += 1
        if r["status"] in ("interested", "question", "hot"):
            st[v]["interested"] += 1
    return st


def pick_variant(state, lead=None):
    """עד 30 מיילים לכל נוסח: מחלקים שווה בשווה. אחרי זה: נוסח שמביא יותר מעוניינים מקבל
    יותר מיילים (דגימת תומפסון), אבל כל נוסח ממשיך לקבל קצת, כדי שנמשיך ללמוד."""
    st = variant_stats(state)
    group = "trades" if lead and lead.get("category") in TPL.get("trades_categories", []) else "general"
    allowed = [v for v in TPL["first"] if v not in CFG.get("paused_variants", [])
               and TPL["first"][v].get("group", "general") == group]
    least = min(allowed, key=lambda v: st[v]["sent"])
    if st[least]["sent"] < CFG["explore_per_variant"]:
        return least
    score = {v: random.betavariate(1 + st[v]["interested"] * 3 + st[v]["replied"],
                                   1 + st[v]["sent"]) for v in allowed}
    return max(score, key=score.get)


def fill(text, lead, subject=""):
    return text.replace("{biz}", lead["business"].strip()).replace("{subject}", subject)


# ---------- mail ----------
def smtp_send(to, subject, body, reply_to_id=None, variant=""):
    msg = MIMEText(body, "plain", "utf-8")
    msg["Subject"] = str(make_header([(subject, "utf-8")]))
    msg["From"] = email.utils.formataddr((CFG["sender_name"], SENDER))
    msg["To"] = to
    msg["Date"] = email.utils.formatdate(localtime=True)
    mid = email.utils.make_msgid(domain="ae-automations.pages.dev")
    msg["Message-ID"] = mid
    msg["List-Unsubscribe"] = f"<mailto:{SENDER}?subject=%D7%94%D7%A1%D7%A8>"
    if variant:
        msg["X-AE-Variant"] = variant
    if reply_to_id:
        msg["In-Reply-To"] = reply_to_id
        msg["References"] = reply_to_id
    if not LIVE:
        print(f"[סימולציה] אל {to}: {subject}")
        return mid
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=60) as s:
        s.login(SENDER, PASSWORD)
        s.sendmail(SENDER, [to], msg.as_string())
    return mid


def notify(subject, body):
    if not LIVE or not PASSWORD:
        print(f"[התראה, סימולציה] {subject}\n{body}")
        return
    msg = MIMEText(body, "plain", "utf-8")
    msg["Subject"] = str(make_header([(subject, "utf-8")]))
    msg["From"] = email.utils.formataddr(("מערכת המיילים A.E", SENDER))
    msg["To"] = NOTIFY
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=60) as s:
        s.login(SENDER, PASSWORD)
        s.sendmail(SENDER, [NOTIFY], msg.as_string())


# ---------- send ----------
def cmd_send():
    t = now()
    if not sending_window_open(t):
        print("מחוץ לשעות השליחה, לא שולחים עכשיו.")
        return
    state = load_state()
    done = {r["email"] for r in state}
    queue = [l for l in leads() if l["email"].strip().lower() not in done]
    today = t.strftime("%Y-%m-%d")
    sent_today = sum(1 for r in state if r.get("sent_at", "").startswith(today))
    cap = daily_cap(state)
    end_hour = 13 if t.weekday() == 4 else CFG["send_hours"][1]
    hours_left = max(1, end_hour - t.hour)
    batch = min(len(queue), max(0, cap - sent_today), -(-(cap - sent_today) // hours_left))
    print(f"מכסה היום: {cap}, נשלחו היום: {sent_today}, בתור: {len(queue)}, עכשיו: {batch}")
    for lead in queue[:batch]:
        v = pick_variant(state, lead)
        tp = TPL["first"][v]
        subject, body = fill(tp["subject"], lead), fill(tp["body"], lead)
        to = lead["email"].strip().lower()
        try:
            mid = smtp_send(to, subject, body, variant=v)
        except smtplib.SMTPRecipientsRefused:
            state.append(dict(email=to, business=lead["business"], category=lead["category"], variant=v,
                              subject=subject, sent_at=now().isoformat(timespec="seconds"), status="bounced"))
            continue
        except smtplib.SMTPException as e:
            print("השליחה נעצרה:", e)
            break
        state.append(dict(email=to, business=lead["business"], category=lead["category"], variant=v,
                          subject=subject, message_id=mid, sent_at=now().isoformat(timespec="seconds"),
                          status="sent" if LIVE else "dry_run"))
        save_state(state)
        if LIVE:
            time.sleep(random.uniform(*CFG["seconds_between_emails"]))
    if not LIVE:  # בסימולציה לא שומרים, כדי שהעסקים יישארו בתור לשליחה האמיתית
        state[:] = [r for r in state if r.get("status") != "dry_run"]
    save_state(state)


# ---------- inbox ----------
def decode(s):
    try:
        return str(make_header(decode_header(s or "")))
    except Exception:
        return s or ""


def body_text(m):
    if m.is_multipart():
        for p in m.walk():
            if p.get_content_type() == "text/plain" and not p.get_filename():
                return p.get_payload(decode=True).decode(p.get_content_charset() or "utf-8", "replace")
        for p in m.walk():
            if p.get_content_type() == "text/html":
                h = p.get_payload(decode=True).decode(p.get_content_charset() or "utf-8", "replace")
                return re.sub(r"<[^>]+>", " ", h)
        return ""
    return m.get_payload(decode=True).decode(m.get_content_charset() or "utf-8", "replace")


def strip_quote(t):
    lines = []
    for ln in t.splitlines():
        if ln.startswith(">") or re.match(r"^(On|ב-|בתאריך).*(wrote|כתב)", ln.strip()):
            break
        lines.append(ln)
    return "\n".join(lines).strip()[:3000]


def classify(text, business):
    t = text.strip()
    if re.fullmatch(r"[\s\W]*(הסר|הסירו|remove|unsubscribe|stop)[\s\W]*", t, re.I):
        return "unsubscribe", "ביקש להסיר"
    if not os.environ.get("ANTHROPIC_API_KEY"):
        if re.search(r"^\s*(לא|no)\b", t, re.I):
            return "not_interested", t[:120]
        if re.search(r"\bכן\b|מעוניין|מעוניינת|תשלח|שלח|yes", t, re.I):
            return "interested", t[:120]
        return "question", t[:120]
    import anthropic
    client = anthropic.Anthropic()
    prompt = (f"עסק בשם '{business}' קיבל מאיתנו מייל קצר שמציע מזכירה בוואטסאפ ושיווק ושואל אם לשלוח הדגמה. "
              "זו התשובה שלו. סווג אותה לקטגוריה אחת:\n"
              "interested = רוצה הדגמה / מעוניין / ביקש פרטים או מחיר\n"
              "question = שאל שאלה או ביקש שיחזרו אליו, לא ברור אם מעוניין\n"
              "not_interested = לא מעוניין\n"
              "unsubscribe = ביקש לא לשלוח לו יותר / כועס על המייל\n"
              "auto_reply = מענה אוטומטי (חופשה, 'קיבלנו את פנייתך')\n"
              "ענה ב-JSON בלבד: {\"intent\": \"...\", \"summary\": \"משפט אחד בעברית\"}\n\n"
              f"התשובה:\n{t}")
    r = client.messages.create(model=CFG["model"], max_tokens=1024,
                               output_config={"effort": "low"},
                               messages=[{"role": "user", "content": prompt}])
    if r.stop_reason == "refusal":
        return "question", "לא סווג, לבדוק ידנית"
    out = "".join(b.text for b in r.content if b.type == "text")
    try:
        j = json.loads(re.search(r"\{.*\}", out, re.S).group(0))
        intent = j.get("intent", "question")
        if intent not in ("interested", "question", "not_interested", "unsubscribe", "auto_reply"):
            intent = "question"
        return intent, j.get("summary", "")[:200]
    except Exception:
        return "question", t[:120]


def lead_phone(addr):
    with open(os.path.join(HERE, "leads.csv"), encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["email"].strip().lower() == addr:
                return re.sub(r"\D", "", r.get("phone", ""))
    return ""


def log_reply(row, intent, summary, text):
    """כל תשובה נשמרת בעמודה replies ב-state.csv, כדי לנתח מה עובד ולשפר את המיילים."""
    stage = "אחרי מכתב" if row.get("letter_sent_at") else "אחרי מייל ראשון"
    entry = f"[{now():%d/%m %H:%M} | {stage} | {intent}] " + re.sub(r"\s+", " ", text)[:1200]
    row["replies"] = (row.get("replies", "") + " || " + entry).strip(" |")


def cmd_inbox():
    if not PASSWORD:
        print("אין עדיין סיסמה (OUTREACH_GMAIL_APP_PASSWORD), לא קוראים תיבה.")
        return
    state = load_state()
    by_email = {r["email"]: r for r in state}
    by_mid = {r["message_id"]: r for r in state if r.get("message_id")}
    blocked_path = os.path.join(HERE, "do-not-contact.txt")
    M = imaplib.IMAP4_SSL("imap.gmail.com")
    M.login(SENDER, PASSWORD)
    M.select("INBOX")
    since = (now() - dt.timedelta(days=CFG["inbox_lookback_days"])).strftime("%d-%b-%Y")
    typ, data = M.search(None, f'(UNSEEN SINCE {since})')
    changed = False
    for num in data[0].split():
        typ, msgdata = M.fetch(num, "(BODY.PEEK[])")
        m = email.message_from_bytes(msgdata[0][1])
        frm = email.utils.parseaddr(m.get("From"))[1].lower()
        refs = (m.get("In-Reply-To", "") + " " + m.get("References", "")).split()
        row = by_email.get(frm) or next((by_mid[x] for x in refs if x in by_mid), None)
        text = strip_quote(body_text(m))
        if frm.startswith(("mailer-daemon", "postmaster")):
            bounced = re.findall(r"[\w.+-]+@[\w.-]+\.\w+", text)
            for b in bounced:
                if b.lower() in by_email and by_email[b.lower()]["status"] == "sent":
                    by_email[b.lower()]["status"] = "bounced"
                    changed = True
            M.store(num, "+FLAGS", "\\Seen")
            continue
        if not row:
            continue  # מייל שלא קשור למערכת: לא נוגעים, נשאר לא-נקרא
        intent, summary = classify(text, row["business"])
        if intent == "auto_reply":
            M.store(num, "+FLAGS", "\\Seen")
            continue
        row["status"], row["reply_at"], row["reply_summary"] = intent, now().isoformat(timespec="seconds"), summary
        changed = True
        if intent == "unsubscribe" or intent == "not_interested":
            with open(blocked_path, "a", encoding="utf-8") as f:
                f.write(row["email"] + "\n")
        log_reply(row, intent, summary, text)
        if intent in ("interested", "question") and row.get("letter_sent_at"):
            # עבר את שני המיילים ועדיין רוצה: ליד חם. מעבירים לוואטסאפ ומודיעים לאריאל מיד.
            row["status"] = "hot"
            lead = {"business": row["business"]}
            ht = TPL["hot_reply"]
            smtp_send(row["email"], "Re: " + decode(m.get("Subject")).replace("Re: ", ""),
                      fill(ht, lead), reply_to_id=m.get("Message-ID"))
            phone = lead_phone(row["email"])
            wa = ""
            if phone:
                intl = "972" + phone.lstrip("0") if not phone.startswith("972") else phone
                msg = urllib.parse.quote(f"היי {row['business']}, כאן אריאל מ-A.E Automations, לגבי המזכירה בוואטסאפ ששלחתי לך במייל 🙂")
                wa = f"\nלכתוב לו בוואטסאפ בלחיצה: https://wa.me/{intl}?text={msg}"
            notify("🔥🔥 ליד חם, לסגור עכשיו: " + row["business"],
                   f"{row['business']} ({row.get('category','')}) עבר את שני המיילים ועדיין רוצה.\n"
                   f"מייל: {row['email']}\nטלפון: {phone or 'לא ידוע'}{wa}\n\n"
                   f"מה הוא כתב: {summary}\n\nהתשובה המלאה:\n{text[:1500]}\n\n"
                   "שלחתי לו את הוואטסאפ שלך. אם הוא לא כותב לך תוך שעה, כדאי שתכתוב לו אתה.")
            M.store(num, "+FLAGS", "\\Seen")
            continue
        if intent in ("interested", "question"):
            lead = {"business": row["business"]}
            if intent == "interested" and not row.get("letter_sent_at"):
                kind = TPL["first"].get(row["variant"], {}).get("type", "secretary")
                if row.get("category") in TPL.get("trades_categories", []):
                    kind = "trades"
                lt = TPL["letter"][kind]
                smtp_send(row["email"], fill(lt["subject"], lead, decode(m.get("Subject")).replace("Re: ", "")),
                          fill(lt["body"], lead), reply_to_id=m.get("Message-ID"))
                row["letter_sent_at"] = now().isoformat(timespec="seconds")
            notify(("🔥 ליד מעוניין: " if intent == "interested" else "❓ שאלה מליד: ") + row["business"],
                   f"העסק: {row['business']} ({row.get('category','')})\nמייל: {row['email']}\n"
                   f"מה הוא כתב: {summary}\n\nהתשובה המלאה:\n{text[:1500]}\n\n"
                   + ("כבר שלחתי לו את מכתב המכירה עם ההדגמה. עכשיו כדאי להתקשר אליו או לכתוב לו בוואטסאפ."
                      if intent == "interested" else "הוא שאל שאלה. כדאי לענות לו בעצמך."))
        M.store(num, "+FLAGS", "\\Seen")
    M.logout()
    if changed:
        save_state(state)
        cmd_report()


# ---------- report ----------
def cmd_report():
    state = load_state()
    st = variant_stats(state)
    sent = [r for r in state if r.get("sent_at") and r["status"] != "dry_run"]
    cnt = lambda s: sum(1 for r in sent if r["status"] == s)
    pct = lambda a, b: f"{(100 * a / b):.0f}%" if b else "-"
    lines = ["# דוח מיילים", "", f"עודכן: {now():%d/%m/%Y %H:%M}", "",
             f"- נשלחו: {len(sent)}", f"- מעוניינים: {cnt('interested')}", f"- שאלות: {cnt('question')}", f"- 🔥 לידים חמים (עברו את שני המיילים): {cnt('hot')}",
             f"- לא מעוניינים: {cnt('not_interested')}", f"- ביקשו הסרה: {cnt('unsubscribe')}",
             f"- חזרו (כתובת לא קיימת): {cnt('bounced')}", f"- מכסה יומית עכשיו: {daily_cap(state)}", "",
             "## איזה נוסח עובד", "", "| נוסח | סוג | נשלחו | ענו | מעוניינים | אחוז מעוניינים |", "|---|---|---|---|---|---|"]
    for v, s in sorted(st.items(), key=lambda kv: -(kv[1]["interested"] / kv[1]["sent"] if kv[1]["sent"] else 0)):
        kind = "רק מזכירה" if TPL["first"][v]["type"] == "secretary" else "הכל"
        lines.append(f"| {v} | {kind} | {s['sent']} | {s['replied']} | {s['interested']} | {pct(s['interested'], s['sent'])} |")
    cats = {}
    for r in sent:
        c = cats.setdefault(r["category"] or "אחר", [0, 0])
        c[0] += 1
        c[1] += r["status"] in ("interested", "question", "hot")
    lines += ["", "## איזה תחום עונה", "", "| תחום | נשלחו | מעוניינים | אחוז |", "|---|---|---|---|"]
    for c, (n, i) in sorted(cats.items(), key=lambda kv: -kv[1][1]):
        lines.append(f"| {c} | {n} | {i} | {pct(i, n)} |")
    lines += ["", "המערכת שולחת יותר מהנוסח שמביא יותר מעוניינים, אחרי שכל נוסח קיבל לפחות "
              f"{CFG['explore_per_variant']} מיילים."]
    open(os.path.join(HERE, "report.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    {"send": cmd_send, "inbox": cmd_inbox, "report": cmd_report}[sys.argv[1]]()
