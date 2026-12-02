# רשימת המייל: חיבור Kit (S-271127-07, 2.12.2026)

הטופס `/mail` כבר חי ושומר בטבלת `subscribers` (Supabase). Kit מתחבר כך, כ-10 דקות:

1. **שמואל:** פותח חשבון Kit חינמי (kit.com), Settings → Developer → יוצר API key (v4).
2. ב-Kit: Subscribers → Custom fields → יוצרים `consent_at` ו-`consent_version` (בלי זה ה-API עלול לדחות את השדות).
3. (אופציונלי) יוצרים Form ו/או Tag "אתר - רשימת מייל" ושומרים את המזהים.
4. סודות + פריסה:
   ```
   supabase secrets set KIT_API_KEY=... KIT_FORM_ID=... KIT_TAG_ID=... --project-ref fsqstwlapiiqbnyjjzqx
   supabase functions deploy kit-subscribe --project-ref fsqstwlapiiqbnyjjzqx
   ```
5. Database Webhook: Database → Webhooks → INSERT על `public.subscribers` → Edge Function `kit-subscribe` (כמו notify-lead).
6. מי שנרשם לפני החיבור: `select email from subscribers where kit_synced_at is null` → ייבוא CSV ל-Kit, או קריאה ידנית לפונקציה.

## חובה בכל מייל שיווקי (חוק הספאם)
- המילה "פרסומת" בתחילת שורת הנושא כשהמייל כולל הצעה או פרסום.
- שם השולח ודרך יצירת קשר, וקישור הסרה (Kit מוסיף אוטומטית).
- עברית מימין לשמאל: בעורך של Kit אין הגדרת כיוון מתועדת. בלוק HTML עם `<div dir="rtl" style="text-align:right">`, ולבדוק במייל בדיקה ב-Gmail בטלפון לפני הראשון.

## אחרי Kit: ה-API יוצר נרשם כ-Confirmed (בלי double opt-in), כי ההסכמה נאספה ותועדה אצלנו (`consent_at`, `consent_version`, `consent_text`).
