import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Honeypot, isBot, checkName, checkEmail } from '../lib/formGuard';

/* ── /mail · רשימת המייל של Shift Up (S-271127-07, 2.12.2026) ─────────────
   שדה אחד (מייל) + תיבת הסכמה נפרדת לדיוור, לא מסומנת מראש (חוק הספאם),
   ושורת יידוע צמודה לכפתור (תיקון 13: מרצון, מי, למה, איפה נשמר, עיון ותיקון).
   הנרשם נשמר בלחיצה בטבלת subscribers עם תיעוד הסכמה (זמן, גרסה, נוסח מלא),
   ומשם Database Webhook → edge function kit-subscribe מעביר ל-Kit.
   הקופי עבר creative-copy-playbook + shmuel-voice (2.12). */

const PHONE = '972534673151';
const WA = `https://wa.me/${PHONE}?text=${encodeURIComponent('היי שמואל, נרשמתי לרשימת המייל')}`;

// המתנה: PDF עמוד אחד (growth-content). עד שהקובץ קיים, דף התודה לא מציג כפתור הורדה
const GIFT_URL = '/gifts/status-top.pdf';

export const CONSENT_VERSION = 'mail-2026-12-02b';
export const CONSENT_TEXT =
  'אני רוצה לקבל ממך מיילים עם תוכן שיווקי, הצעות ופרסומות, ואפשר להסיר את עצמי בכל רגע בקישור שבתחתית כל מייל';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

export default function MailPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | sending | done | error
  const [giftReady, setGiftReady] = useState(false);
  const fired = useRef(false);
  const [hp, setHp] = useState(''); // honeypot

  useEffect(() => { window.scrollTo(0, 0); }, []);

  // בודק שהמתנה באמת קיימת לפני שמציגים כפתור הורדה
  useEffect(() => {
    if (status !== 'done') return;
    fetch(GIFT_URL, { method: 'HEAD' })
      .then((r) => setGiftReady(r.ok && (r.headers.get('content-type') || '').includes('pdf')))
      .catch((err) => { console.error('[MailPage] gift HEAD check failed:', err?.message); setGiftReady(false); });
  }, [status]);

  const nameMsg = checkName(name);
  const emailMsg = checkEmail(email, { required: true });
  const nameValid = !nameMsg;
  const emailValid = !emailMsg && EMAIL_RE.test(email.trim());
  const valid = nameValid && emailValid && consent;
  const nameError = touched && !nameValid;
  const emailError = touched && !emailValid;
  const consentError = touched && !consent;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || status === 'sending') return;
    if (isBot(hp)) { setStatus('done'); return; } // בוט: תודה בלי שמירה ובלי פיקסל
    setStatus('sending');
    try {
      const { error } = await supabase.from('subscribers').insert({
        first_name: name.trim().slice(0, 60),
        email: email.trim().toLowerCase(),
        marketing_opt_in: true,
        consent_version: CONSENT_VERSION,
        consent_text: CONSENT_TEXT,
        source: 'mail_page',
        page: (window.location.pathname + window.location.search).slice(0, 300),
      });
      // 23505 = המייל כבר ברשימה, מבחינת הגולש זו הצלחה
      if (error && error.code !== '23505') throw error;
      if (!fired.current) {
        fired.current = true;
        if (typeof window.fbq === 'function') window.fbq('track', 'CompleteRegistration', { content_name: 'Mail List' });
        if (typeof window.gtag === 'function') window.gtag('event', 'sign_up', { method: 'mail_list' });
      }
      setStatus('done');
    } catch (err) {
      console.error('[MailPage] insert failed:', err?.code, err?.message);
      setStatus('error');
    }
  };

  return (
    <div dir="rtl" className="c-ty c-mail">
      <section className="c-ty__top">
        <div className="c-ty__wrap">
          <Link to="/" className="c-ty__logo" aria-label="Shift Up, לעמוד הראשי">
            <img src="/logo.png" alt="Shift Up" width="1600" height="600" />
          </Link>

          {status === 'done' ? (
            <div className="c-mail__done" role="status">
              <h1 className="c-ty__h1">{name.trim() ? `נרשמת, תודה ${name.trim().split(/\s+/)[0]}` : 'נרשמת, תודה'}</h1>
              {giftReady ? (
                <>
                  <p className="c-ty__sub">הנה הסטטוס, תשמור אותו</p>
                  <a href={GIFT_URL} download className="c-btn c-mail__gift">להורדת הסטטוס (PDF)</a>
                </>
              ) : null}
              <p className="c-ty__sub">מעכשיו מה שאני כותב בסטטוס מגיע גם למייל שלך</p>
            </div>
          ) : (
            <>
              <span className="c-tag">רשימת המייל של Shift Up</span>
              <h1 className="c-ty__h1 c-mail__h1">
                הסטטוס נעלם אחרי 24 שעות
                <span className="c-g c-block">במייל הוא נשאר אצלך</span>
              </h1>
              <p className="c-ty__sub">מה שאני כותב בסטטוס מגיע ישר למייל, בלי שתצטרך לתפוס אותו לפני שהוא נמחק</p>
              <p className="c-mail__gift-line">מתנה בהרשמה: הסטטוס שהביא לי הכי הרבה פניות, בעמוד אחד שאפשר לשמור</p>

              <div className="c-lf__panel c-mail__panel">
                {status === 'error' ? (
                  <div className="c-lf__state" role="alert">
                    <h2>משהו נתקע בשמירה</h2>
                    <p>אפשר לנסות שוב, או לשלוח לי הודעה בוואטסאפ ואוסיף אותך בעצמי</p>
                    <button type="button" className="c-btn" onClick={() => setStatus('idle')}>לנסות שוב</button>{' '}
                    <a href={WA} target="_blank" rel="noopener noreferrer" className="c-wa-btn">לוואטסאפ</a>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} noValidate className="c-form" aria-label="הרשמה לרשימת המייל">
                    <Honeypot value={hp} onChange={setHp} />
                    <div className="c-field">
                      <label htmlFor="ml-name">שם פרטי *</label>
                      <input id="ml-name" name="first_name" type="text" autoComplete="given-name"
                        value={name} onChange={(e) => setName(e.target.value)}
                        className={nameError ? 'is-err' : ''} placeholder="איך לפנות אליך במייל?"
                        aria-invalid={nameError} aria-describedby={nameError ? 'ml-name-error' : undefined} />
                      {nameError && <p id="ml-name-error" className="c-err">{nameMsg}</p>}
                    </div>

                    <div className="c-field">
                      <label htmlFor="ml-email">המייל שלך *</label>
                      <input id="ml-email" name="email" type="email" inputMode="email" autoComplete="email"
                        value={email} onChange={(e) => setEmail(e.target.value)}
                        className={emailError ? 'is-err' : ''} style={{ direction: 'ltr', textAlign: 'right' }}
                        placeholder="name@example.com"
                        aria-invalid={emailError} aria-describedby={emailError ? 'ml-email-error' : undefined} />
                      {emailError && <p id="ml-email-error" className="c-err">{emailMsg || 'נא למלא כתובת מייל תקינה'}</p>}
                    </div>

                    <div className="c-field">
                      <label htmlFor="ml-consent" className="c-consent">
                        <input id="ml-consent" name="marketing_opt_in" type="checkbox" checked={consent}
                          onChange={(e) => setConsent(e.target.checked)}
                          aria-invalid={consentError} aria-describedby={consentError ? 'ml-consent-error' : undefined} />
                        <span>{CONSENT_TEXT} *</span>
                      </label>
                      {consentError && <p id="ml-consent-error" className="c-err">בלי האישור הזה אני לא יכול לשלוח לך מיילים</p>}
                    </div>

                    <button type="submit" disabled={status === 'sending'} className="c-btn c-btn--full">
                      {status === 'sending' ? 'שולח…' : 'שלח לי את הסטטוס'}
                    </button>

                    <div className="c-mail__notice">
                      <p>מסירת השם והמייל מרצון, ובלי מייל אין לאן לשלוח</p>
                      <p>אני שמואל מוניץ (Shift Up) ומשתמש בהם רק למיילים האלה, והשם כדי לפנות אליך בשמך</p>
                      <p>הם נשמרים במערכת שלי בחו"ל (Supabase) ובמערכת הדיוור Kit בארה"ב</p>
                      <p>לעיון, תיקון או מחיקה: <a href="/privacy" target="_blank" rel="noopener noreferrer">מדיניות הפרטיות</a> או וואטסאפ <a href={`https://wa.me/${PHONE}`} target="_blank" rel="noopener noreferrer" dir="ltr">053-467-3151</a></p>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
