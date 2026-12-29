אני מחבר מספר וואטסאפ של לקוח (מיזוג ישיר) לבוט שלנו דרך Dualhook. תעשה את זה בשבילי בדפדפן, צעד אחרי צעד. אני מחובר ל-GitHub ול-Dualhook.

כללים:
- מפתחות ומילים סודיות לא כותבים בצ'אט, אף פעם. רק מקלידים אותם ישר לשדות באתר.
- אם משהו לא ברור או שונה ממה שכתוב כאן: עוצרים ושואלים אותי.
- אל תיגע בחיבור או בתיק העסקי של "חנן המנעולן".

שלב 1: מילה סודית ל-GitHub
1. תמציא מילה סודית אקראית: 32 תווים, אותיות באנגלית ומספרים, בלי רווחים וסימנים. תזכור אותה לשלב 2, ואל תכתוב לי אותה.
2. תיכנס ל: https://github.com/arieleilon900-bit/ariel4/settings/secrets/actions
3. New repository secret. Name: MIZUG_YASHIR_DUALHOOK_WEBHOOK_KEY. Secret: המילה. Add secret.
4. עוד שלושה סודות באותו מקום (New repository secret לכל אחד):
   - Name: MIZUG_YASHIR_OWNER_EMAIL. Secret: mizug55@gmail.com
   - Name: MIZUG_YASHIR_GMAIL_USER. Secret: eliyabuis12@gmail.com
   - Name: MIZUG_YASHIR_GMAIL_APP_PASSWORD. בשביל זה: בלשונית חדשה https://myaccount.google.com/apppasswords (מחובר כ-eliyabuis12@gmail.com), יוצרים סיסמת אפליקציה בשם "mizug bot", ומקלידים אותה ישר לשדה Secret, בלי רווחים. אם אתה לא מחובר לחשבון הזה או שהדף לא נפתח: עצור ותגיד לי.
5. עצור ותכתוב לי: "שלב 1 גמור. תגיד ל-Claude Code 'המילה בפנים, תעלה' ותחכה שיאשר שהבוט באוויר." אל תמשיך עד שאכתוב לך "תמשיך".

שלב 2: החיבור ב-Dualhook
1. ב-Dualhook: New Connection.
   - Connection name: מיזוג ישיר
   - Webhook URL: https://mizug-yashir-bot.eliyabuis12.workers.dev/webhook?key= ומיד אחרי ה-= המילה הסודית משלב 1, בלי רווח.
   - Verify token: אותה מילה.
2. Connect with WhatsApp. נפתח חלון פייסבוק. אל תסגור את הלשונית של Dualhook עד הסוף.
3. תיצור תיק עסקי חדש בשם "מיזוג ישיר" (לא לבחור תיק קיים). אם מבקשים פרטים שאין לך (כתובת, אתר): עצור ושאל אותי.
4. מספר הטלפון: 050-3404595. תבחר בחיבור של אפליקציית WhatsApp Business הקיימת (Connect existing WhatsApp Business app), לא מספר חדש.
5. כשמופיע QR או קוד: עצור ותכתוב לי "אריאל צריך לאשר עכשיו בטלפון". תחכה שאכתוב "אישר".
6. אם שואלים על שיתוף היסטוריית שיחות: כן.
7. אם מבקשים קוד ב-SMS או בשיחה קולית: עצור מיד ותגיד לי. לא ממשיכים.
8. תחכה ל-Connected.

שלב 3: המספרים והמפתח
1. בחיבור החדש: Overview.
2. תכתוב לי בצ'אט את Phone number ID ואת WABA ID (אלה לא סודות).
3. Outbound API key: תיצור מפתח. הוא מופיע פעם אחת. אל תכתוב אותו בצ'אט.
4. בלשונית חדשה: https://github.com/arieleilon900-bit/ariel4/settings/secrets/actions ← New repository secret. Name: MIZUG_YASHIR_DUALHOOK_API_KEY. Secret: המפתח. Add secret.
5. תכתוב לי: "גמרתי", עם Phone number ID ו-WABA ID.
