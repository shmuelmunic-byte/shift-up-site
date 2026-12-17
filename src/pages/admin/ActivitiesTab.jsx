// לשונית "פעילויות": הגשות מדפי הפעילות (/p/[slug]). מקור: activity_entries, תמונות מהבאקט הפרטי activity-uploads.
// הרשאה: is_hub_admin() דרך RLS (מיגרציה 20261217b). אין כאן כתיבה מלבד עדכון handled.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';

const BUCKET = 'activity-uploads';
const URL_TTL = 300; // שניות. קישור חתום קצר

const waLink = (phone) => {
  let d = (phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '972' + d.slice(1);
  else if (!d.startsWith('972') && d.length <= 10) d = '972' + d;
  return `https://wa.me/${d}`;
};

const fmtDate = (iso) => {
  try { return new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)); }
  catch { return iso; }
};

const safeHref = (u) => (/^https?:\/\//i.test(u || '') ? u : null);

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

export default function ActivitiesTab({ toast }) {
  const [rows, setRows] = useState(null); // null = טוען
  const [err, setErr] = useState(null);
  const [slug, setSlug] = useState('all');
  const [onlyNew, setOnlyNew] = useState(false);
  const [urls, setUrls] = useState({});   // id -> signed url
  const [big, setBig] = useState(null);   // { url, name }

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('activity_entries').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) { setErr(error.message); setRows([]); return; }
    setErr(null);
    setRows(data || []);
    // קישורים חתומים לתמונות (באקט פרטי)
    const withFile = (data || []).filter(r => r.file_url);
    if (withFile.length) {
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(withFile.map(r => r.file_url), URL_TTL);
      const map = {};
      (signed || []).forEach((s, i) => { if (s?.signedUrl) map[withFile[i].id] = s.signedUrl; });
      setUrls(map);
    } else setUrls({});
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!big) return;
    const onKey = (e) => { if (e.key === 'Escape') setBig(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [big]);

  const slugs = useMemo(() => [...new Set((rows || []).map(r => r.slug))], [rows]);
  const shown = useMemo(() => (rows || []).filter(r => (slug === 'all' || r.slug === slug) && (!onlyNew || !r.handled)), [rows, slug, onlyNew]);

  const toggle = async (r) => {
    const { error } = await supabase.from('activity_entries').update({ handled: !r.handled }).eq('id', r.id);
    if (error) return toast?.('שגיאה בעדכון', 'error');
    setRows(rs => rs.map(x => x.id === r.id ? { ...x, handled: !x.handled } : x));
  };

  if (rows === null) return <div className="ac-empty">טוען...</div>;

  if (err) {
    return (
      <div className="ac-empty">
        לא הצלחתי לקרוא את ההגשות. ייתכן שהמיגרציה <code>20261217b_activity_entries</code> עוד לא רצה, או שאין הרשאת אדמין.
        <div className="ac-err">{err}</div>
        <button className="ac-btn" onClick={load}>נסה שוב</button>
      </div>
    );
  }

  const unhandled = rows.filter(r => !r.handled).length;

  return (
    <div className="ac">
      <div className="ac-top">
        <span className="ac-count">{shown.length} הגשות</span>
        {unhandled > 0 && <span className="ac-new">{unhandled} לא טופלו</span>}
        <div style={{ flex: 1 }} />
        <button className="ac-btn" onClick={load}>רענן</button>
      </div>

      <div className="ac-filters">
        <label className="ac-field">
          <span>פעילות</span>
          <select value={slug} onChange={e => setSlug(e.target.value)}>
            <option value="all">כל הפעילויות</option>
            {slugs.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="ac-check">
          <input type="checkbox" checked={onlyNew} onChange={e => setOnlyNew(e.target.checked)} />
          רק מה שלא טופל
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="ac-empty">{rows.length === 0 ? 'עוד אין הגשות. כשמישהו ימלא את דף הפעילות, זה יופיע כאן.' : 'אין הגשות שמתאימות לסינון.'}</div>
      ) : (
        <div className="ac-list">
          {shown.map(r => {
            const p = r.payload || {};
            const c = r.consents || {};
            const utm = r.utm || {};
            const utmShown = UTM_KEYS.filter(k => utm[k]);
            const adLink = safeHref(p.ad_link);
            return (
              <article key={r.id} className="ac-card" data-handled={r.handled ? '' : undefined}>
                <header className="ac-head">
                  <div className="ac-who">
                    <span className="ac-name">{r.name}</span>
                    {r.business && <span className="ac-biz">{r.business}</span>}
                    <span className="ac-slug">{r.slug}</span>
                  </div>
                  <div className="ac-meta">{fmtDate(r.created_at)}</div>
                </header>

                <div className="ac-actions">
                  <a className="ac-wa" href={waLink(r.phone)} target="_blank" rel="noopener noreferrer" dir="ltr">{r.phone}</a>
                  <button className="ac-btn" data-on={r.handled ? '' : undefined} onClick={() => toggle(r)}>
                    {r.handled ? 'סומן כטופל. להחזיר?' : 'נבחר / טופל'}
                  </button>
                </div>

                <div className="ac-consent" data-on={c.display ? '' : undefined}>
                  {c.display ? 'אישר/ה להעלות לביקורת בקבוצה' : 'לא אישר/ה העלאה לביקורת בקבוצה'}
                </div>

                <dl className="ac-dl">
                  {p.ad_text && <><dt>טקסט המודעה</dt><dd className="ac-pre">{p.ad_text}</dd></>}
                  {r.open_answer && <><dt>מה הכי מציק</dt><dd className="ac-pre">{r.open_answer}</dd></>}
                  {adLink && <><dt>קישור למודעה</dt><dd dir="ltr"><a href={adLink} target="_blank" rel="noopener noreferrer">{adLink}</a></dd></>}
                  {r.email && <><dt>מייל</dt><dd dir="ltr"><a href={`mailto:${r.email}`}>{r.email}</a></dd></>}
                </dl>

                {r.file_url && (
                  urls[r.id]
                    ? <button className="ac-thumb" onClick={() => setBig({ url: urls[r.id], name: r.name })} aria-label={`הגדלת התמונה של ${r.name}`}>
                        <img src={urls[r.id]} alt={`תמונה שצורפה על ידי ${r.name}`} loading="lazy" />
                      </button>
                    : <div className="ac-nofile">התמונה לא נטענה</div>
                )}

                <div className="ac-foot">
                  <span className="ac-tags">
                    <span data-ok={c.privacy ? '' : undefined}>פרטיות {c.privacy ? '✓' : '✗'}</span>
                    <span data-ok={c.marketing ? '' : undefined}>דיוור {c.marketing ? '✓' : '✗'}</span>
                  </span>
                  {utmShown.length > 0 && <span className="ac-utm" dir="ltr">{utmShown.map(k => `${k.replace('utm_', '')}=${utm[k]}`).join(' · ')}</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {big && (
        <div className="ac-lb" role="dialog" aria-modal="true" aria-label={`תמונה של ${big.name}`} onClick={() => setBig(null)}>
          <button className="ac-lb-x" onClick={() => setBig(null)} aria-label="סגירה">×</button>
          <img src={big.url} alt={`תמונה שצורפה על ידי ${big.name}`} onClick={e => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}
