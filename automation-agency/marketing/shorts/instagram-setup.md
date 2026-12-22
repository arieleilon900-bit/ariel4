# חיבור האינסטגרם (פעם אחת, כ-15 דקות)

צריך: חשבון אינסטגרם **מקצועי** (עסקי או יוצר). בודקים באפליקציה: הגדרות ← סוג חשבון.

## 1. אפליקציה ב-Meta
1. נכנסים ל-developers.facebook.com (עם הפייסבוק שלך) ← My Apps ← Create App.
2. שם: `One Step Daily`. ב-Use case בוחרים **"Manage messaging & content on Instagram"**. ממשיכים עד Create app.

## 2. חיבור החשבון ומפתח
1. בתוך האפליקציה: Use cases ← Customize ← **API setup with Instagram login**.
2. בסעיף "Generate access tokens" ← **Add account** ← מתחברים לחשבון האינסטגרם ומאשרים.
3. ליד החשבון ← **Generate token** ← מסמנים שמאשרים ← מעתיקים את המפתח. לא שולחים בצ'אט.

## 3. ל-GitHub
github.com/arieleilon900-bit/ariel4 ← Settings ← Secrets and variables ← Actions ← New repository secret:
- שם: `IG_TOKEN`, ערך: המפתח.

כותבים ל-Claude "הכנסתי". מכאן Claude מפרסם כל סרטון ברילס בשעה שנקבעה.

## חשוב
- המפתח תקף כ-60 יום. Claude יזכיר לחדש (חוזרים לצעד 2.3 ומחליפים את הסוד).
- לא צריך אישור של Meta: האפליקציה מפרסמת רק לחשבון שלך.
