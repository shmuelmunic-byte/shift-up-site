/* eslint-disable react-refresh/only-export-components -- small shared form helpers next to the Honeypot component */
/* ── הגנת טפסים בצד הלקוח (בדיקת מערכת 17.12.2026) ─────────────────────────
   1. honeypot: שדה נסתר שגולש לא רואה ולא מגיע אליו במקלדת. בוט שממלא אותו
      מקבל "תודה" מזויפת, בלי שמירה ובלי פיקסל.
   2. בדיקת קלט בסיסית לפני שליחה, עם הודעות ברורות.
   🔴 זו שכבה ראשונה בלבד. בוט שעוקף את הדפדפן מגיע ישר למסד, ולכן הגבלת קצב
   ובדיקת קלט במסד הן משימה נפרדת (מדיניות insert של leads). */

const HP_STYLE = {
  position: 'absolute', left: '-10000px', top: 'auto',
  width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none',
};

export function Honeypot({ value, onChange }) {
  return (
    <div aria-hidden="true" style={HP_STYLE}>
      <label>
        Website
        <input type="text" name="company_website" tabIndex={-1} autoComplete="off"
          value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}

export const isBot = (hp) => String(hp || '').trim().length > 0;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const LINK_RE = /https?:\/\/|www\./i;

const MSG = {
  he: {
    nameShort: 'נא למלא שם (לפחות 2 תווים)',
    nameLong: 'השם ארוך מדי (עד 80 תווים)',
    nameBad: 'נא למלא שם בלי קישורים או סימנים מיוחדים',
    phone: 'נא למלא מספר טלפון תקין, למשל 050-1234567',
    email: 'כתובת המייל לא נראית תקינה, למשל name@gmail.com',
    business: 'שם העסק ארוך מדי (עד 120 תווים)',
    message: 'ההודעה ארוכה מדי (עד 1,000 תווים)',
  },
  en: {
    nameShort: 'Please enter your name (at least 2 characters)',
    nameLong: 'The name is too long (up to 80 characters)',
    nameBad: 'Please enter a name without links or special characters',
    phone: 'Please enter a valid phone number',
    email: 'That email address does not look right',
    business: 'Business field is too long (up to 120 characters)',
    message: 'The message is too long (up to 1,000 characters)',
  },
};

export function checkName(v, lang = 'he') {
  const s = String(v || '').trim();
  if (s.length < 2) return MSG[lang].nameShort;
  if (s.length > 80) return MSG[lang].nameLong;
  if (LINK_RE.test(s) || /[<>{}[\]]/.test(s)) return MSG[lang].nameBad;
  return '';
}

// ישראלי: 0 + 8-9 ספרות (גם 972/5XXXXXXXX). בינלאומי (+ או 00, לא 972): 8-15 ספרות
export function checkPhone(v, lang = 'he') {
  const raw = String(v || '').trim();
  const d = raw.replace(/\D/g, '');
  const intl = (raw.startsWith('+') || d.startsWith('00')) && !/^(\+|00)?972/.test(raw.replace(/[\s-]/g, ''));
  if (intl) return d.length >= 8 && d.length <= 15 ? '' : MSG[lang].phone;
  let n = d;
  if (n.startsWith('972')) n = '0' + n.slice(3);
  if (n.length === 9 && n[0] === '5') n = '0' + n;
  if (lang === 'en' && !n.startsWith('0')) return d.length >= 8 && d.length <= 15 ? '' : MSG[lang].phone;
  return /^0\d{8,9}$/.test(n) ? '' : MSG[lang].phone;
}

export function checkEmail(v, { required = false, lang = 'he' } = {}) {
  const s = String(v || '').trim();
  if (!s) return required ? MSG[lang].email : '';
  return EMAIL_RE.test(s) && s.length <= 120 ? '' : MSG[lang].email;
}

export const checkMax = (v, max, key, lang = 'he') =>
  String(v || '').trim().length > max ? MSG[lang][key] : '';
