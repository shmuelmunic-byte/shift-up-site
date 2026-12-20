// אזור "תוכן → עכשיו" (20.12.2026, אפיון_דשבורד_תוכן.md סעיפים 5.1 + 5.6)
// שלוש רשימות: מחכה לך · עולה היום · עבר המועד (עלה? כן/לא). כל פריט מופיע פעם אחת, בחלק הכי דחוף.
// מקור: hub_metrics key='content', נכתב ע"י hub-sync.mjs מהפלט של content_overdue.py --json (לוח_תוכן.md במרכז).
// כן/לא → hub_actions content_posted / content_not_posted → hub-sync מריץ content_overdue.py --answer ומעדכן את הלוח.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

const TZ = 'Asia/Jerusalem';
const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const fmtTs = (iso) => (iso ? new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '-');
function fmtDay(d, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return d && d !== '-' ? d : '';
  if (d === today) return 'היום';
  const dt = new Date(d + 'T12:00:00');
  const diff = Math.round((dt - new Date(today + 'T12:00:00')) / 86400000);
  if (diff === 1) return 'מחר';
  return `${DAYS[dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}`;
}
const nowHm = () => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

// הנתונים + ספירות, משותף ל"עכשיו", לשורת התקציר ב"היום" ולמונה בתפריט
export function useContent() {
  const [state, setState] = useState({ data: null, at: null, error: null, loading: true });
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('hub_metrics').select('payload,updated_at').eq('key', 'content').maybeSingle();
    if (error) { setState({ data: null, at: null, error: error.message, loading: false }); return; }
    if (!data) { setState({ data: null, at: null, error: 'עוד אין נתונים. סוכן הסנכרון במחשב צריך לרוץ.', loading: false }); return; }
    const p = data.payload || {};
    setState({ data: p.error ? null : p, at: data.updated_at, error: p.error || null, loading: false });
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60 * 1000);
    return () => clearInterval(t);
  }, [load]);
  return { ...state, reload: load };
}

export function contentCounts(d) {
  if (!d) return { approve: 0, upload: 0, overdue: 0, prep: 0, total: 0 };
  const all = [...(d.up || []), ...(d.waiting || [])];
  const approve = all.filter((x) => x.action === 'לאשר').length;
  const upload = (d.up || []).filter((x) => x.action === 'להעלות').length;
  const uploadLater = (d.waiting || []).filter((x) => x.action === 'להעלות').length;
  const prep = (d.waiting || []).filter((x) => x.action === 'להכין').length;
  const overdue = (d.overdue || []).length;
  return { approve, upload, uploadLater, overdue, prep, total: approve + upload + uploadLater + overdue + prep };
}

// 5.6: שורה אחת במסך "היום". ריקה או שגיאה → לא מוצגת בכלל
export function ContentStrip({ onGo }) {
  const { data, error } = useContent();
  if (error || !data) return null;
  const n = contentCounts(data);
  const parts = [
    n.overdue && `${n.overdue} לסמן אם עלו`,
    n.approve && `${n.approve} לאשר`,
    n.upload && `${n.upload} להעלות היום`,
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <button type="button" className="cn-strip" onClick={onGo}>
      <b>תוכן:</b> {parts.join(' · ')} <span className="cn-strip-go" aria-hidden="true">←</span>
    </button>
  );
}

const VERB_TONE = { 'לאשר': 'approve', 'להעלות': 'upload', 'להכין': 'prep', 'לא מוכן': 'muted', 'עלה?': 'ask' };

function Item({ it, today, past, children, pending }) {
  const sub = [it.platform, it.format !== '-' ? it.format : null].filter(Boolean).join(' · ');
  const when = it.date === today ? '' : fmtDay(it.date, today);
  return (
    <li className="hub-row cn-row" data-pending={pending || undefined} data-tone={VERB_TONE[it.action] || undefined}>
      <div className="hub-row-line cn-line">
        <span className="cn-when" data-past={past || undefined}>
          {when && <span className="cn-day">{when}</span>}
          {it.time && it.time !== '-' && <span className="cn-hm">{it.time}</span>}
        </span>
        <span className="cn-body">
          <span className="main"><span className="cn-verb">{it.action}</span>{it.hook && it.hook !== '-' ? it.hook : it.id}</span>
          <span className="cn-sub">{sub}{sub ? ' · ' : ''}{it.state}{it.owner && it.owner !== '-' ? ` · ${it.owner}` : ''}<span className="cn-id-sep"> · </span><span className="cn-id">{it.id}</span></span>
        </span>
        {children}
      </div>
    </li>
  );
}

function Answer({ it, onDone, toast }) {
  const [st, setSt] = useState(null); // null | 'sending' | 'yes' | 'no' | 'err'
  const [err, setErr] = useState('');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const send = async (yes) => {
    setSt('sending'); setErr('');
    const { data, error } = await supabase.from('hub_actions')
      .insert({ kind: yes ? 'content_posted' : 'content_not_posted', target_id: it.id, payload: { hook: it.hook, date: it.date } })
      .select('id').single();
    if (error) { setSt('err'); setErr(error.message); return; }
    setSt(yes ? 'yes' : 'no');
    // מחכים שהסנכרון במחשב יעדכן את הלוח (בדיקה כל 3 שנ', עד דקה וחצי)
    for (let i = 0; i < 30 && alive.current; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const a = await supabase.from('hub_actions').select('status,error').eq('id', data.id).single();
      const s = a.data?.status;
      if (s === 'applied') { onDone?.(); return; }
      if (s === 'failed') { if (alive.current) { setSt('err'); setErr(a.data.error || 'נכשל'); } return; }
    }
    if (alive.current) toast?.('נרשם. הלוח במחשב יתעדכן כשהסנכרון ירוץ', 'success');
  };
  if (st === 'yes' || st === 'no') return <span className="cn-done">{st === 'yes' ? 'סומן: עלה' : 'סומן: לא עלה'} · מתעדכן…</span>;
  return (
    <span className="cn-acts">
      {st === 'err' && <span className="cn-err" title={err}>לא נקלט</span>}
      <button type="button" className="hub-act hub-act-main" disabled={st === 'sending'} onClick={() => send(true)}>עלה</button>
      <button type="button" className="hub-act" disabled={st === 'sending'} onClick={() => send(false)}>לא עלה</button>
    </span>
  );
}

function Sec({ title, n, hint, children }) {
  return (
    <section className="hub-sec cn-sec">
      <div className="hub-sec-head"><h2>{title}</h2>{n ? <span className="n">{n}</span> : null}{hint && <span className="hub-sec-extra">{hint}</span>}</div>
      {children}
    </section>
  );
}

export default function ContentNow({ toast }) {
  const { data, at, error, loading, reload } = useContent();
  if (loading) return <div className="hub-skel" style={{ height: 22, width: '60%', margin: '14px 0' }} aria-label="טוען" />;
  if (error) return <p className="hub-err cn-errline">אזור התוכן לא נטען: {error}</p>;
  const { today, up = [], waiting = [], overdue = [] } = data;
  const hm = nowHm();
  const empty = !up.length && !waiting.length && !overdue.length;
  return (
    <div className="cn">
      <div className="cn-head">
        <h2 className="cn-title">עכשיו</h2>
        <span className="cn-stamp">מלוח התוכן במחשב · עודכן {fmtTs(at)}</span>
      </div>
      {empty && <p className="hub-empty">אין משהו שמחכה לך</p>}
      {waiting.length > 0 && (
        <Sec title="מחכה לך" n={waiting.length}>
          <ul className="hub-rows">{waiting.map((it) => <Item key={it.id} it={it} today={today} />)}</ul>
        </Sec>
      )}
      {up.length > 0 && (
        <Sec title="עולה היום" n={up.length}>
          <ul className="hub-rows">{up.map((it) => <Item key={it.id} it={it} today={today} past={it.time && it.time !== '-' && it.time < hm} />)}</ul>
        </Sec>
      )}
      {overdue.length > 0 && (
        <Sec title="עבר המועד, עלה?" n={overdue.length} hint="הסימון מעדכן את לוח התוכן">
          <ul className="hub-rows">
            {overdue.map((it) => (
              <Item key={it.id} it={it} today={today} past>
                <Answer it={it} onDone={reload} toast={toast} />
              </Item>
            ))}
          </ul>
        </Sec>
      )}
    </div>
  );
}
