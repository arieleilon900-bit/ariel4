# חיבור ערוץ היוטיוב (פעם אחת, כ-20 דקות)

הכל במחשב, מחוברים לחשבון הגוגל של הערוץ.

## 1. פרויקט בגוגל
1. נכנסים ל-console.cloud.google.com, למעלה "Select a project" ← "New project". שם: `one-step-daily`. Create.
2. בחיפוש למעלה: `YouTube Data API v3` ← Enable.

## 2. מסך ההסכמה
1. בחיפוש: `OAuth consent screen` ← Get started.
2. App name: `One Step Daily Uploader`. Support email: המייל שלך. Audience: **External**. Contact email: המייל שלך. Create.
3. בתפריט "Audience" ← **Publish app** ← Confirm. (בלי זה החיבור נמחק כל 7 ימים.)

## 3. מפתח
1. בתפריט "Clients" ← Create client. Type: **Web application**. Name: `uploader`.
2. ב-Authorized redirect URIs מוסיפים: `https://developers.google.com/oauthplayground`
3. Create. מופיעים **Client ID** ו-**Client secret**. לא שולחים אותם בצ'אט.

## 4. אישור גישה לערוץ
1. נכנסים ל-developers.google.com/oauthplayground
2. גלגל השיניים למעלה מימין ← מסמנים "Use your own OAuth credentials" ← מדביקים את ה-Client ID וה-Client secret.
3. בצד שמאל, בתיבה למטה, מדביקים: `https://www.googleapis.com/auth/youtube.upload` ← Authorize APIs.
4. בוחרים את חשבון הערוץ. מופיע "Google hasn't verified this app" ← Advanced ← Go to (unsafe). זה בסדר, זו האפליקציה שלך. Continue.
5. לוחצים "Exchange authorization code for tokens". מעתיקים את **Refresh token**.

## 5. ל-GitHub (לא לצ'אט)
github.com/arieleilon900-bit/ariel4 ← Settings ← Secrets and variables ← Actions ← New repository secret. שלושה:
- `YT_CLIENT_ID`
- `YT_CLIENT_SECRET`
- `YT_REFRESH_TOKEN`

כותבים ל-Claude "הכנסתי". מכאן כל סרטון שנכנס ל-`queue.json` עולה ומתוזמן לבד.

## 6. בקשת האישור מגוגל (כדי שהסרטונים לא יישארו פרטיים)
טופס: support.google.com/youtube/contact/yt_api_form ← "YouTube API Services - Audit and Quota Extension Form". תשובות מוכנות:
- Organization: עונה ראשון (Oneh Rishon). Website: https://onerishon.pages.dev
- API client: One Step Daily Uploader. Project number: מופיע בדף הבית של הפרויקט ב-console.
- Use case: "Internal tool that uploads and schedules our own short videos to our own YouTube channel. Only our channel is used. No other users, no data collection, no display of YouTube data."
- Which API: YouTube Data API v3, videos.insert only.
- Users: 1 (our own channel). Quota: default is enough.
- Screenshots/video: מתעדים מסך קצר של ההעלאה (Claude יכין אם צריך).
התשובה מגיעה במייל, בדרך כלל תוך כמה שבועות.
