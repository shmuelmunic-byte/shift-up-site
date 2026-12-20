// אזור "תוכן → עכשיו" (20.12.2026, אפיון_דשבורד_תוכן.md סעיפים 5.1 + 5.6)
// שלוש רשימות: מחכה לך · עולה היום · עבר המועד (עלה? כן/לא). כל פריט מופיע פעם אחת, בחלק הכי דחוף.
// מקור: hub_metrics key='content', נכתב ע"י hub-sync.mjs מהפלט של content_overdue.py --json (לוח_תוכן.md במרכז).
// כן/לא → hub_actions content_posted / content_not_posted → hub-sync מריץ content_overdue.py --answer ומעדכן את הלוח.
// "לאשר את השבוע" → content_week_approve [[P-ID, טביעה]] → content_overdue.py --approve-week (רק אם הטביעה לא השתנתה).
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
  const all = [...(d.up || []), ...(d.waiting || []), ...(d.week?.items || [])];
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

// שלב 3 (20.12): אישור שבועי אחד במקום אישור לכל פריט. הטביעה שהוצגה נשלחת, והמחשב מאשר רק אם התוכן לא השתנה מאז
function WeekApprove({ week, today, onDone }) {
  const [st, setSt] = useState(null); // null | 'sending' | 'wait' | 'err'
  const [err, setErr] = useState('');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const items = week?.items || [];
  if (!items.length) return null;
  const ok = items.filter((it) => it.print && !it.problem);
  const send = async () => {
    setSt('sending'); setErr('');
    const { data, error } = await supabase.from('hub_actions')
      .insert({ kind: 'content_week_approve', target_id: `${week.from}..${week.until}`, payload: { items: ok.map((it) => [it.id, it.print]) } })
      .select('id').single();
    if (error) { setSt('err'); setErr(error.message); return; }
    setSt('wait');
    for (let i = 0; i < 40 && alive.current; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const a = await supabase.from('hub_actions').select('status,error').eq('id', data.id).single();
      const s = a.data?.status;
      if (s === 'applied') { if (alive.current) setSt(null); onDone?.(); return; }
      if (s === 'failed') { if (alive.current) { setSt('err'); setErr(a.data.error || 'נכשל'); } return; }
    }
    if (alive.current) { setSt('err'); setErr('הסנכרון במחשב לא ענה עדיין. האישור יירשם כשהוא ירוץ'); }
  };
  return (
    <Sec title="לאשר את השבוע" n={items.length} hint={`עד ${fmtDay(week.until, today)} · אישור אחד לכולם`}>
      <ul className="hub-rows">
        {items.map((it) => (
          <li key={it.id} className="hub-row cn-row cn-wk" data-tone="approve">
            <div className="hub-row-line cn-line">
              <span className="cn-when">
                <span className="cn-day">{fmtDay(it.date, today)}</span>
                {it.time && it.time !== '-' && <span className="cn-hm">{it.time}</span>}
              </span>
              <span className="cn-body">
                <span className="main">{it.hook && it.hook !== '-' ? it.hook : it.id}</span>
                <span className="cn-sub">{[it.platform, it.format !== '-' ? it.format : null].filter(Boolean).join(' · ')}<span className="cn-id-sep"> · </span><span className="cn-id">{it.id}</span></span>
                {it.problem
                  ? <span className="cn-err">לא ייכלל: {it.problem}</span>
                  : it.text && <details className="cn-text"><summary>הטקסט</summary><p>{it.text}</p></details>}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="cn-wk-go">
        {st === 'err' && <span className="cn-err">{err}</span>}
        {st === 'wait'
          ? <span className="cn-done">נשלח · הלוח במחשב מתעדכן…</span>
          : <button type="button" className="hub-act hub-act-main" disabled={!ok.length || st === 'sending'} onClick={send}>
              {ok.length === items.length ? `מאשר את כל ${ok.length}` : `מאשר ${ok.length} מתוך ${items.length}`}
            </button>}
      </div>
    </Sec>
  );
}

// שלב 5 (20.12): כרטיס ציונים שבועי לפי ערוץ, מ-scorecard.py במחשב. רק מדידות אמיתיות: חסר = "לא נמדד", לא אפס
function ddmm(iso) { return iso ? `${+iso.slice(8, 10)}.${+iso.slice(5, 7)}` : ''; }
function ScoreCell({ ch, w }) {
  if (w.value == null) return <td className="sc-none">לא נמדד</td>;
  const d = w.delta;
  const partial = w.days_measured != null && w.days_measured < w.days;
  return (
    <td>
      <b>{w.value.toLocaleString('he-IL')}</b>
      {d != null && <span className="sc-d" data-sign={d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}>{d === 0 ? 'בלי שינוי' : <><bdi>{d > 0 ? `+${d}` : `${d}`}</bdi> בשבוע</>}</span>}
      {w.plan != null && <span className="sc-sub">תוכנית {w.plan}</span>}
      {partial && <span className="sc-sub">{w.days_measured}/{w.days} ימים</span>}
    </td>
  );
}
function Scorecard({ sc }) {
  if (!sc) return null;
  if (sc.error) return <p className="hub-err cn-errline">כרטיס הציונים לא נבנה: {sc.error}</p>;
  const order = ['ig', 'group', 'linkedin', 'inquiries'];
  return (
    <Sec title="כרטיס ציונים שבועי" hint="שבוע = ראשון עד שבת · רק מדידות אמיתיות">
      <div className="sc-wrap">
        <table className="sc">
          <thead><tr><th scope="col">ערוץ</th>{sc.weeks.map((w) => <th key={w} scope="col">{ddmm(w)}</th>)}<th scope="col">קצב נדרש</th></tr></thead>
          <tbody>
            {order.map((k) => {
              const ch = sc.channels?.[k];
              if (!ch) return null;
              if (ch.error) return <tr key={k}><th scope="row">{ch.name}</th><td colSpan={sc.weeks.length + 1} className="cn-err">{ch.error}</td></tr>;
              const g = ch.goal;
              return (
                <tr key={k}>
                  <th scope="row">{ch.name}{ch.last && <span className="sc-sub">אחרון {ch.last.value} · {ddmm(ch.last.date)}</span>}</th>
                  {ch.weeks.map((w) => <ScoreCell key={w.week} ch={ch} w={w} />)}
                  <td className="sc-goal">{g ? <><b>{Math.round(g.pace_needed_now)}</b><span className="sc-sub">בשבוע ל-{g.target.toLocaleString('he-IL')} עד {ddmm(g.by)}</span></> : <span className="sc-none">-</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Sec>
  );
}

export default function ContentNow({ toast }) {
  const { data, at, error, loading, reload } = useContent();
  if (loading) return <div className="hub-skel" style={{ height: 22, width: '60%', margin: '14px 0' }} aria-label="טוען" />;
  if (error) return <p className="hub-err cn-errline">אזור התוכן לא נטען: {error}</p>;
  const { today, up = [], waiting = [], overdue = [], week, scorecard } = data;
  const hm = nowHm();
  const empty = !up.length && !waiting.length && !overdue.length && !(week?.items || []).length;
  return (
    <div className="cn">
      <div className="cn-head">
        <h2 className="cn-title">עכשיו</h2>
        <span className="cn-stamp">מלוח התוכן במחשב · עודכן {fmtTs(at)}</span>
      </div>
      {empty && <p className="hub-empty">אין משהו שמחכה לך</p>}
      <WeekApprove week={week} today={today} onDone={reload} />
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
      <Scorecard sc={scorecard} />
    </div>
  );
}
