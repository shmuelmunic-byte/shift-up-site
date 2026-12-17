import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

/* ──────────────────────────────────────────────────────────────────────────
   הודעת עוגיות / מעקב — חוק הגנת הפרטיות (תיקון 13, אוגוסט 2025)
   האתר משתמש ב-Google Analytics 4 וב-Meta Pixel. מוצגת הודעה עם בחירה
   מפורשת. "דחייה" מפעילה את דגל הביטול של GA4 ומסמנת סירוב.

   מ-17.12.2026: GTM (כולל Clarity), GA4 ופיקסל Meta לא נטענים בכלל עד
   שהגולש לוחץ "אישור". הטוען יושב ב-index.html (window.__loadTracking),
   וגולש חוזר שכבר אישר נטען מיד.
   ────────────────────────────────────────────────────────────────────────── */

const STORAGE_KEY = 'shiftup_cookie_consent_v1';
const GA_ID = 'G-RCGQNYG1V8';

function readConsent() {
  try { return localStorage.getItem(STORAGE_KEY); } catch (err) { console.error('[CookieBanner] read consent failed:', err); return null; }
}

function applyRejection() {
  // GA4 opt-out — עוצר שליחת אירועים נוספים
  try { window[`ga-disable-${GA_ID}`] = true; } catch (err) { console.error('[CookieBanner] GA opt-out failed:', err); }
}

const TEXT = {
  he: {
    dir: 'rtl', aria: 'הודעת עוגיות ומעקב',
    body: 'אני משתמש בעוגיות ובכלי מדידה (Google Analytics ו-Meta Pixel) כדי להבין איך משתמשים באתר ולשפר אותו, ופרטים מלאים יש במדיניות הפרטיות.',
    link: 'למדיניות הפרטיות', reject: 'דחייה', accept: 'אישור',
  },
  en: {
    dir: 'ltr', aria: 'Cookie notice',
    body: 'I use cookies and analytics tools (Google Analytics and Meta Pixel) to understand how the site is used and improve it. Full details are in the privacy policy.',
    link: 'Privacy policy', reject: 'Decline', accept: 'Accept',
  },
};

export default function CookieBanner() {
  const [visible, setVisible] = useState(false);
  const { pathname } = useLocation();
  const L = TEXT[pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'he'];

  useEffect(() => {
    const c = readConsent();
    if (!c) { setVisible(true); return; }
    if (c === 'rejected') applyRejection();
  }, []);

  const decide = (value) => {
    try { localStorage.setItem(STORAGE_KEY, value); } catch (err) { console.error('[CookieBanner] save consent failed (private mode?):', err); }
    if (value === 'rejected') applyRejection();
    if (value === 'accepted' && typeof window.__loadTracking === 'function') window.__loadTracking();
    setVisible(false);
  };

  // גובה הבאנר כמשתנה CSS, כדי שכפתור הנגישות יעלה מעליו ולא יסתיר את "דחייה" (AD בנייה 1, #2)
  const ref = useRef(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!visible || !ref.current) { root.style.removeProperty('--cookie-h'); return; }
    const set = () => root.style.setProperty('--cookie-h', `${ref.current.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(ref.current);
    return () => { ro.disconnect(); root.style.removeProperty('--cookie-h'); };
  }, [visible]);

  if (!visible) return null;

  // "ו-Meta Pixel" לא נשבר בין שורות (AD בנייה 1, #8ג). הטקסט עצמו לא השתנה
  const NOWRAP = 'ו-Meta Pixel';
  const body = L.body.includes(NOWRAP)
    ? <>{L.body.split(NOWRAP)[0]}<span className="cookie-nowrap">{NOWRAP}</span>{L.body.split(NOWRAP)[1]}</>
    : L.body;

  return (
    <div className="cookie-banner" role="region" aria-label={L.aria} dir={L.dir} ref={ref}>
      <div className="cookie-inner">
        <p className="cookie-text">
          {body}{' '}
          <a href="/privacy" className="cookie-link">{L.link}</a>
        </p>
        <div className="cookie-actions">
          <button type="button" className="cookie-btn cookie-btn-ghost" onClick={() => decide('rejected')}>
            {L.reject}
          </button>
          <button type="button" className="cookie-btn cookie-btn-primary" onClick={() => decide('accepted')}>
            {L.accept}
          </button>
        </div>
      </div>
    </div>
  );
}
