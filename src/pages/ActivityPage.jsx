import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSiteLinks } from '../lib/useSiteLinks';
import { WhatsAppIcon } from '../components/icons';
import { Honeypot, isBot, checkName, checkPhone, checkEmail, checkMax } from '../lib/formGuard';
import { CONSENT_VERSION, CONSENT_TEXT } from './MailPage';
import { ACTIVITIES } from '../content/activities';
import './activity.css';

/* ── /p/[slug] · תבנית דף פעילות (תכלס שיווק, S-261217-05) ─────────────────
   שלד אחד לכל הפעילויות. מחליפים רק קובץ config ב-src/content/activities/[slug].js.
   זרימה: טופס → העלאת תמונה (אם יש) → שורה אחת ב-activity_entries → מסך ערך באותו URL.
   🔴 בלי מעבר דף ובלי שליחה ב-pagehide: השליחה קורית בלחיצה, והמסך מתחלף אחרי שהבקשה חזרה.
   🔴 בלי פרטים אישיים ב-URL. קריאה ל-Supabase רק דרך /sb (פרוקסי, חשוב לקהל מסונן). */

const MAX_IMG = 5 * 1024 * 1024;
const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

// נרמול טלפון לפני שמירה (אותו נרמול כמו בטופס הלידים)
const normalizePhone = (v) => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (d.length === 9 && d[0] === '5') d = '0' + d;
  return d || String(v || '').trim();
};

const normalizeUrl = (v) => {
  const s = String(v || '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : 'https://' + s;
};

function checkField(f, value, file) {
  if (f.type === 'image') {
    if (!file) return f.required ? 'נא לצרף תמונה' : '';
    if (!IMG_TYPES[file.type]) return 'אפשר להעלות jpg, png או webp';
    if (file.size > MAX_IMG) return 'התמונה גדולה מדי (עד 5MB)';
    return '';
  }
  const s = String(value || '').trim();
  if (!s) return f.required ? 'נא למלא את השדה' : '';
  if (f.type === 'url' && !/^(https?:\/\/)?[^\s/]+\.[^\s]{2,}/i.test(s)) return 'הקישור לא נראה תקין';
  return checkMax(s, f.max || (f.type === 'textarea' ? 1500 : 300), 'message') && 'הטקסט ארוך מדי';
}

function readUtm() {
  const p = new URLSearchParams(window.location.search);
  const out = {};
  UTM_KEYS.forEach((k) => { const v = p.get(k); if (v) out[k] = v.slice(0, 200); });
  return out;
}

function NotFound() {
  return (
    <div dir="rtl" className="c-ty c-act">
      <section className="c-ty__top">
        <div className="c-ty__wrap">
          <Link to="/" className="c-ty__logo" aria-label="Shift Up, לעמוד הראשי">
            <img src="/logo.png" alt="Shift Up" width="1600" height="600" />
          </Link>
          <h1 className="c-ty__h1">הפעילות הזו לא נמצאה</h1>
          <p className="c-ty__sub">ייתכן שהקישור ישן. הפעילות הנוכחית מתפרסמת בקבוצה</p>
        </div>
      </section>
    </div>
  );
}

export default function ActivityPage() {
  const { slug } = useParams();
  const cfg = ACTIVITIES[slug];
  if (!cfg) return <NotFound />;
  return <ActivityView key={cfg.slug} cfg={cfg} />;
}

function ActivityView({ cfg }) {
  const { whatsapp_group: groupUrl } = useSiteLinks();
  const [base, setBase] = useState({ name: '', phone: '', business: '' });
  const [vals, setVals] = useState({});
  const [files, setFiles] = useState({});
  const [open, setOpen] = useState('');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState({ privacy: false, display: false, marketing: false });
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | sending | done | error
  const [hp, setHp] = useState('');
  const doneRef = useRef(null);
  const fired = useRef(false);
  const utm = useMemo(readUtm, []);

  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    if (status === 'done') { window.scrollTo(0, 0); doneRef.current?.focus(); }
  }, [status]);

  const nameMsg = checkName(base.name);
  const phoneMsg = checkPhone(base.phone);
  const bizMsg = base.business.trim() ? '' : 'נא למלא את שם העסק';
  const bizLen = checkMax(base.business, 120, 'business');
  const openMsg = cfg.openQuestion ? checkMax(open, cfg.openQuestion.max || 1000, 'message') : '';
  const emailMsg = consent.marketing ? checkEmail(email, { required: true }) : '';
  const fieldMsgs = Object.fromEntries(cfg.fields.map((f) => [f.key, checkField(f, vals[f.key], files[f.key])]));
  const fieldsOk = Object.values(fieldMsgs).every((m) => !m);
  const valid = !nameMsg && !phoneMsg && !bizMsg && !bizLen && !openMsg && !emailMsg && fieldsOk && consent.privacy;

  const setC = (k) => (e) => setConsent((c) => ({ ...c, [k]: e.target.checked }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || status === 'sending' || !cfg.active) return;
    if (isBot(hp)) { setStatus('done'); return; } // בוט: תודה בלי שמירה ובלי פיקסל
    setStatus('sending');
    try {
      const id = crypto.randomUUID();
      // 1) תמונה (אם יש): נשמרת בנתיב slug/uuid, ובעמודה נשמר הנתיב
      let filePath = null;
      const imgField = cfg.fields.find((f) => f.type === 'image' && files[f.key]);
      if (imgField) {
        const file = files[imgField.key];
        filePath = `${cfg.slug}/${id}.${IMG_TYPES[file.type]}`;
        const { error: upErr } = await supabase.storage.from('activity-uploads')
          .upload(filePath, file, { contentType: file.type, upsert: false });
        if (upErr) throw upErr;
      }
      // 2) שדות הפעילות ל-payload
      const payload = {};
      cfg.fields.forEach((f) => {
        if (f.type === 'image') return;
        const v = String(vals[f.key] || '').trim();
        if (v) payload[f.key] = f.type === 'url' ? normalizeUrl(v) : v;
      });
      // 3) שורה אחת להשתתפות
      const { error } = await supabase.from('activity_entries').insert({
        id,
        slug: cfg.slug,
        name: base.name.trim(),
        phone: normalizePhone(base.phone),
        business: base.business.trim(),
        payload,
        open_answer: open.trim() || null,
        file_url: filePath,
        email: consent.marketing ? email.trim().toLowerCase() : null,
        consents: {
          privacy: true,
          display: consent.display,
          marketing: consent.marketing,
          version: 'activity-2026-12-17',
          marketing_version: consent.marketing ? CONSENT_VERSION : null,
        },
        utm,
      });
      if (error) throw error;

      // 4) הסכמה לדיוור = גם הרשמה לרשימת המייל הקיימת (שם נשמר תיעוד ההסכמה המלא ומשם Kit)
      if (consent.marketing) {
        const { error: subErr } = await supabase.from('subscribers').insert({
          first_name: base.name.trim().split(/\s+/)[0].slice(0, 60),
          email: email.trim().toLowerCase(),
          marketing_opt_in: true,
          consent_version: CONSENT_VERSION,
          consent_text: CONSENT_TEXT,
          source: `activity_${cfg.slug}`.slice(0, 80),
          page: window.location.pathname.slice(0, 300),
        });
        // 23505 = כבר ברשימה. כל שגיאה אחרת לא מכשילה את ההשתתפות (המייל נשמר גם בשורת ההשתתפות)
        if (subErr && subErr.code !== '23505') console.error('[Activity] subscribers insert failed:', subErr.code, subErr.message);
      }

      if (!fired.current) {
        fired.current = true;
        if (typeof window.fbq === 'function') {
          window.fbq('trackCustom', 'ActivityEntry', { activity: cfg.slug });
          if (consent.marketing) window.fbq('track', 'CompleteRegistration', { content_name: 'Mail List' });
        }
        if (typeof window.gtag === 'function') {
          window.gtag('event', 'activity_entry', { activity: cfg.slug, ...(utm.utm_content ? { utm_content: utm.utm_content } : {}) });
          if (consent.marketing) window.gtag('event', 'sign_up', { method: 'mail_list' });
        }
      }
      setStatus('done');
    } catch (err) {
      console.error('[Activity] submit failed:', err?.code, err?.message);
      setStatus('error');
    }
  };

  const { hero, value } = cfg;
  const showErr = (m) => touched && m;

  /* ── מסך ערך אחרי שליחה ── */
  if (status === 'done') {
    return (
      <div dir="rtl" className="c-ty c-act">
        <section className="c-ty__top">
          <div className="c-ty__wrap">
            <Link to="/" className="c-ty__logo" aria-label="Shift Up, לעמוד הראשי">
              <img src="/logo.png" alt="Shift Up" width="1600" height="600" />
            </Link>
            <div className="c-ty__check" aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#070A0E" strokeWidth="3" strokeLinecap="square"><path d="M4 12.5l5 5L20 6.5" /></svg>
            </div>
            <h1 className="c-ty__h1 c-act__h1" ref={doneRef} tabIndex={-1} role="status">{value.title}</h1>
            <p className="c-ty__sub">{value.intro}</p>
          </div>
        </section>
        <section className="c-ty__mid">
          <div className="c-ty__wrap">
            <ol className="c-ty__steps c-act__q">
              {value.items.map((t, i) => (<li key={i}><i aria-hidden="true">{i + 1}</i><span>{t}</span></li>))}
            </ol>
          </div>
        </section>
        <section className="c-ty__end">
          <div className="c-ty__wrap">
            <div className="c-ty__ctas">
              <Link to={value.diagnosis.href} className="c-btn">{value.diagnosis.label}</Link>
              <a href={groupUrl} target="_blank" rel="noopener noreferrer" className="c-wa-btn c-act__wa">
                <WhatsAppIcon size={20} />{value.group.label}
              </a>
            </div>
            <p className="c-act__groupnote">{value.groupNote}</p>
          </div>
        </section>
      </div>
    );
  }

  /* ── טופס ── */
  return (
    <div dir="rtl" className="c-ty c-act">
      <section className="c-ty__top">
        <div className="c-ty__wrap">
          <Link to="/" className="c-ty__logo" aria-label="Shift Up, לעמוד הראשי">
            <img src="/logo.png" alt="Shift Up" width="1600" height="600" />
          </Link>
          <span className="c-tag">{hero.tag}</span>
          <h1 className="c-ty__h1 c-act__h1">{hero.title}</h1>
          <p className="c-ty__sub">{hero.sentence}</p>
          <p className="c-mail__gift-line">{hero.prize}</p>

          <div className="c-lf__panel c-act__panel">
            {!cfg.active ? (
              <div className="c-lf__state"><h2>הפעילות הסתיימה</h2><p>הפעילות הבאה תפורסם בקבוצה</p></div>
            ) : status === 'error' ? (
              <div className="c-lf__state" role="alert">
                <h2>משהו נתקע בשמירה</h2>
                <p>אפשר לנסות שוב. הפרטים שמילאת נשארו בטופס</p>
                <button type="button" className="c-btn" onClick={() => setStatus('idle')}>לנסות שוב</button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="c-form" aria-label={hero.title}>
                <Honeypot value={hp} onChange={setHp} />

                <div className="c-field">
                  <label htmlFor="ac-name">שם מלא *</label>
                  <input id="ac-name" type="text" autoComplete="name" value={base.name}
                    onChange={(e) => setBase({ ...base, name: e.target.value })}
                    className={showErr(nameMsg) ? 'is-err' : ''} placeholder="איך לפנות אליך?"
                    aria-invalid={!!showErr(nameMsg)} aria-describedby={showErr(nameMsg) ? 'ac-name-e' : undefined} />
                  {showErr(nameMsg) && <p id="ac-name-e" className="c-err">{nameMsg}</p>}
                </div>

                <div className="c-field">
                  <label htmlFor="ac-phone">טלפון *</label>
                  <input id="ac-phone" type="tel" autoComplete="tel" value={base.phone}
                    onChange={(e) => setBase({ ...base, phone: e.target.value })}
                    className={showErr(phoneMsg) ? 'is-err' : ''} style={{ direction: 'ltr', textAlign: 'right' }} placeholder="050-0000000"
                    aria-invalid={!!showErr(phoneMsg)} aria-describedby={showErr(phoneMsg) ? 'ac-phone-e' : undefined} />
                  {showErr(phoneMsg) && <p id="ac-phone-e" className="c-err">{phoneMsg}</p>}
                </div>

                <div className="c-field">
                  <label htmlFor="ac-biz">שם העסק *</label>
                  <input id="ac-biz" type="text" autoComplete="organization" value={base.business}
                    onChange={(e) => setBase({ ...base, business: e.target.value })}
                    className={showErr(bizMsg || bizLen) ? 'is-err' : ''}
                    aria-invalid={!!showErr(bizMsg || bizLen)} aria-describedby={showErr(bizMsg || bizLen) ? 'ac-biz-e' : undefined} />
                  {showErr(bizMsg || bizLen) && <p id="ac-biz-e" className="c-err">{bizMsg || bizLen}</p>}
                </div>

                {cfg.fields.map((f) => {
                  const id = `ac-f-${f.key}`;
                  const msg = showErr(fieldMsgs[f.key]);
                  const common = { id, 'aria-invalid': !!msg, 'aria-describedby': msg ? `${id}-e` : (f.help ? `${id}-h` : undefined) };
                  return (
                    <div className="c-field" key={f.key}>
                      <label htmlFor={id}>{f.label}{f.required ? ' *' : ''}</label>
                      {f.type === 'textarea' ? (
                        <textarea {...common} rows={4} value={vals[f.key] || ''} placeholder={f.placeholder}
                          className={msg ? 'is-err' : ''} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
                      ) : f.type === 'image' ? (
                        <div className={`c-act__filebox${msg ? ' is-err' : ''}`}>
                          <input {...common} type="file" accept="image/jpeg,image/png,image/webp" className="c-act__fileinput"
                            onChange={(e) => setFiles({ ...files, [f.key]: e.target.files?.[0] || null })} />
                          <label htmlFor={id} className="c-act__filebtn">{files[f.key] ? 'החלפת תמונה' : 'בחירת תמונה'}</label>
                          <span className="c-act__filename" aria-live="polite">{files[f.key] ? files[f.key].name : 'לא נבחרה תמונה'}</span>
                        </div>
                      ) : (
                        <input {...common} type={f.type === 'url' ? 'url' : 'text'} inputMode={f.type === 'url' ? 'url' : undefined}
                          value={vals[f.key] || ''} placeholder={f.placeholder} className={msg ? 'is-err' : ''}
                          style={f.type === 'url' ? { direction: 'ltr', textAlign: 'right' } : undefined}
                          onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
                      )}
                      {f.help && !msg && <p id={`${id}-h`} className="c-act__help">{f.help}</p>}
                      {msg && <p id={`${id}-e`} className="c-err">{msg}</p>}
                    </div>
                  );
                })}

                {cfg.openQuestion && (
                  <div className="c-field">
                    <label htmlFor="ac-open">{cfg.openQuestion.label}</label>
                    <textarea id="ac-open" rows={3} value={open} placeholder={cfg.openQuestion.placeholder}
                      onChange={(e) => setOpen(e.target.value)} />
                    {showErr(openMsg) && <p className="c-err">{openMsg}</p>}
                  </div>
                )}

                <fieldset className="c-act__consents">
                  <legend className="c-act__sr">הסכמות</legend>
                  <div className="c-field">
                    <label htmlFor="ac-c-privacy" className="c-consent">
                      <input id="ac-c-privacy" type="checkbox" checked={consent.privacy} onChange={setC('privacy')}
                        aria-invalid={touched && !consent.privacy} aria-describedby={touched && !consent.privacy ? 'ac-c-privacy-e' : undefined} />
                      <span>קראתי ואני מסכים/ה ל<a href="/privacy" target="_blank" rel="noopener noreferrer">מדיניות הפרטיות</a>, כולל אחסון הפרטים בשרת בחו"ל, {cfg.consents.privacyTail} *</span>
                    </label>
                    {touched && !consent.privacy && <p id="ac-c-privacy-e" className="c-err">יש לאשר את מדיניות הפרטיות כדי להמשיך</p>}
                  </div>
                  <div className="c-field">
                    <label htmlFor="ac-c-display" className="c-consent">
                      <input id="ac-c-display" type="checkbox" checked={consent.display} onChange={setC('display')} />
                      <span>{cfg.consents.display}</span>
                    </label>
                  </div>
                  <div className="c-field">
                    <label htmlFor="ac-c-mail" className="c-consent">
                      <input id="ac-c-mail" type="checkbox" checked={consent.marketing} onChange={setC('marketing')} />
                      <span>{cfg.consents.marketing}</span>
                    </label>
                    {consent.marketing && (
                      <div className="c-act__email">
                        <label htmlFor="ac-email">המייל שלך *</label>
                        <input id="ac-email" type="email" aria-required="true" inputMode="email" autoComplete="email" value={email}
                          onChange={(e) => setEmail(e.target.value)} className={showErr(emailMsg) ? 'is-err' : ''}
                          style={{ direction: 'ltr', textAlign: 'right' }} placeholder="name@example.com"
                          aria-invalid={!!showErr(emailMsg)} aria-describedby={showErr(emailMsg) ? 'ac-email-e' : 'ac-email-h'} />
                        <p id="ac-email-h" className="c-act__help">{CONSENT_TEXT}</p>
                        {showErr(emailMsg) && <p id="ac-email-e" className="c-err">{emailMsg}</p>}
                      </div>
                    )}
                  </div>
                </fieldset>

                <button type="submit" disabled={status === 'sending'} className="c-btn c-btn--full">
                  {status === 'sending' ? 'שולח…' : 'לשלוח ולקבל את 5 השאלות'}
                </button>
                <p className="c-form__fine">הפרטים משמשים רק לפעילות הזו ולתיאום הפרס, ולא עוברים לאף אחד</p>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
