// לשונית "מדדים": איפה אני מול היעד, איפה המשפך דולף, מאיזה ערוץ באים הלקוחות ומי נתקע (9.12.2026)
// מקור: hub_metrics (key='main'), נכתב ע"י "0 - תשתית קבועה/סוכנות/metrics.py" במרכז (כל בוקר + בלילה). קריאה בלבד.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const TZ = 'Asia/Jerusalem';
const fmtTs = (iso) => (iso ? new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '-');
const nis = (n) => (n == null ? '-' : `${Number(n).toLocaleString('he-IL')} ₪`);
const MONTHS = ['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יוני', 'יולי', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'];
const monthLabel = (k) => MONTHS[Number(k.split('-')[1]) - 1];

// 17.12 redesign, stage 5: presentation lives in admin.css (.mt-*). Logic below is unchanged.
function Bar({ value, max, label, sub, strong, below }) {
  const w = max ? Math.max(2, Math.round((100 * value) / max)) : 0;
  return (
    <div className="mt-bar" data-leak={strong ? '' : undefined}>
      <div className="mt-bar-row">
        <span className="mt-bar-l">{label}</span>
        <div className="mt-bar-track"><div className="mt-bar-fill" style={{ width: `${w}%` }} /></div>
        <span className="mt-bar-v"><b>{value}</b>{sub && !below ? <span className="mt-muted"> · {sub}</span> : null}</span>
      </div>
      {sub && below && <div className="mt-bar-sub">{sub}</div>}
    </div>
  );
}

const dayMonth = (iso) => { const [, m, d] = iso.split('-'); return `${Number(d)}.${Number(m)}`; };

// תוכנית 50K (31.12): השבוע האחרון שנרשם + המדרגה הקרובה, מתוך תוכנית_50K.md. null = עוד לא נענה, לא אפס
function PlanCard({ p }) {
  const w = p.week;
  const about = (s) => `${s.approx ? 'כ-' : ''}${nis(s.amount)}`;
  const wait = <span className="mt-plan-wait">מחכה לתשובה שלך</span>;
  return (
    <section className="mt-card mt-goal">
      <h3 className="mt-h">תוכנית 50K</h3>
      <dl className="mt-plan">
        <div>
          <dt>שיחות יזומות</dt>
          <dd>{w?.calls == null ? wait : <>{w.calls} <span className="mt-goal-of">מתוך {p.calls_target}</span></>}</dd>
        </div>
        <div>
          <dt>כסף שנכנס</dt>
          <dd>{w?.cash == null ? wait : nis(w.cash)}</dd>
        </div>
        <div>
          <dt>המדרגה הקרובה</dt>
          <dd>{about(p.next)} <span className="mt-goal-of">עד {dayMonth(p.next.date)}</span></dd>
        </div>
      </dl>
      <p className="mt-goal-gap">
        {w && <>השיחות והכסף הם של השבוע שנגמר ב-{dayMonth(w.end)}. </>}
        המדרגה היא מחזור בחודש, כולל עבודות חד-פעמיות. היעד הסופי הוא {about(p.target)} עד {dayMonth(p.target.date)}.{p.target.date.slice(0, 4)}.
      </p>
    </section>
  );
}

export default function MetricsTab() {
  const [m, setM] = useState(null);
  const [at, setAt] = useState(null);
  const [err, setErr] = useState(null);
  const [range, setRange] = useState('90d');

  useEffect(() => {
    let alive = true;
    supabase.from('hub_metrics').select('payload,updated_at').eq('key', 'main').maybeSingle().then(({ data, error }) => {
      if (!alive) return;
      if (error) { setErr(error.message); return; }
      if (!data) { setErr('עוד אין נתונים. להריץ במרכז: metrics.py'); return; }
      setM(data.payload); setAt(data.updated_at);
    });
    return () => { alive = false; };
  }, []);

  if (err) return <p className="mt-err">{err}</p>;
  if (!m) return <div className="hub-skel" />;

  const g = m.goal, f = range === '90d' ? m.funnel_90d : m.funnel_all, sp = m.speed_days;
  const steps = [['ליד → שיחה', f.lead_to_call], ['שיחה → הצעה', f.call_to_prop], ['הצעה → סגירה', f.prop_to_won]].filter(s => s[1] != null);
  const leak = steps.length ? steps.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
  const maxMonth = Math.max(1, ...m.months.map(x => x.leads));
  const dq = m.data_quality;

  return (
    <div className="mt">
      <p className="mt-stamp">מחושב מהקבצים במרכז · עודכן {fmtTs(at)}</p>

      <section className="mt-card mt-goal">
        <h3 className="mt-h">היעד: הכנסה חודשית קבועה</h3>
        <p className="mt-goal-num">
          {nis(g.current)} <span className="mt-goal-of">מתוך {nis(g.target)} ({g.pct}%)</span>
        </p>
        <div className="mt-goal-track"><div className="mt-goal-fill" style={{ width: `${Math.min(100, g.pct || 0)}%` }} /></div>
        <p className="mt-goal-gap">
          חסרים <b>{nis(g.gap)}</b> = <b>{g.clients_needed}</b> לקוחות בניהול של {nis(g.avg_deal)} בחודש
          {g.leads_needed != null && <> ≈ <b>{g.leads_needed}</b> לידים בקצב ההמרה הנוכחי</>}.
          {g.interim && g.interim_days_left != null && <> יעד ביניים {nis(g.interim)} בעוד {g.interim_days_left} ימים.</>}
        </p>
      </section>

      {m.plan && <PlanCard p={m.plan} />}

      <section className="mt-card">
        <div className="mt-head">
          <h3 className="mt-h">המשפך</h3>
          <div className="mt-range">
            {[['90d', '90 יום'], ['all', 'מההתחלה']].map(([k, l]) => (
              <button key={k} className="admin-tab" data-active={range === k} onClick={() => setRange(k)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="mt-scroll mt-funnel">
          <table className="mt-table">
            <thead><tr><th>שלב</th><th>כמות</th><th>מעבר מהשלב הקודם</th></tr></thead>
            <tbody>
              {[['לידים', f.leads, null], ['שיחות', f.calls, f.lead_to_call], ['הצעות', f.proposals, f.call_to_prop], ['סגירות', f.won, f.prop_to_won]].map(([l, n, p]) => (
                <tr key={l}><td>{l}</td><td><b>{n}</b></td><td>{p == null ? '' : `${p}%`}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <Bar label="לידים" value={f.leads} max={f.leads} />
        <Bar label="שיחות" value={f.calls} max={f.leads} sub={`${f.lead_to_call}%`} strong={leak?.[0] === 'ליד → שיחה'} />
        <Bar label="הצעות" value={f.proposals} max={f.leads} sub={`${f.call_to_prop}%`} strong={leak?.[0] === 'שיחה → הצעה'} />
        <Bar label="סגירות" value={f.won} max={f.leads} sub={`${f.prop_to_won}%`} strong={leak?.[0] === 'הצעה → סגירה'} />
        {leak && <p className="mt-leak"><span className="mt-pill" data-k="late">הדליפה הגדולה</span> <b>{leak[0]}</b> ({leak[1]}%). זמן חציוני: ליד→שיחה {sp.lead_to_call ?? '-'} ימים · שיחה→הצעה {sp.call_to_prop ?? '-'} · הצעה→סגירה {sp.prop_to_close ?? '-'}.</p>}
      </section>

      <section className="mt-card mt-months">
        <h3 className="mt-h">חודשים</h3>
        {m.months.map(x => (
          <Bar key={x.month} label={monthLabel(x.month)} value={x.leads} max={maxMonth} sub={`${x.leads} לידים · ${x.calls} שיחות · ${x.proposals} הצעות · ${x.closes} סגירות`} below />
        ))}
      </section>

      <section className="mt-card mt-flush">
        <h3 className="mt-h">מאיפה באים</h3>
        <div className="mt-scroll">
          <table className="mt-table">
            <thead><tr><th>ערוץ</th><th>לידים</th><th>הגיעו לשיחה</th><th>נסגרו</th><th>אחוז סגירה</th></tr></thead>
            <tbody>
              {m.sources.map(s => (
                <tr key={s.source}>
                  <td><span className="mt-pill" data-k="lead">{s.source}</span></td><td>{s.leads}</td><td>{s.calls}</td>
                  <td className="mt-won">{s.won}</td><td>{s.win_rate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-card mt-flush">
        <h3 className="mt-h">בלי מגע</h3>
        {m.stuck.length === 0 ? <p className="mt-empty">אין. כל הפעילים והחיים קיבלו מגע בשבוע האחרון.</p> : (
          <div className="mt-scroll">
            <table className="mt-table">
              <thead><tr><th>תיק</th><th>שלב</th><th>ימים בלי מגע</th></tr></thead>
              <tbody>
                {m.stuck.map(s => (
                  <tr key={s.folder}><td>{s.folder}</td><td><span className="mt-pill" data-k="wait">{s.stage}</span></td><td><span className="mt-pill" data-k="late">{s.idle_days ?? '?'}</span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-card mt-dq">
        <h3 className="mt-h">כמה המספרים אמינים</h3>
        <ul className="mt-dq-list">
          <li>בלי מקור ליד ידוע <b>{dq.missing_source.length}</b></li>
          <li>לקוח פעיל בלי תגית סגירה <b>{dq.won_without_close_tag.length}</b></li>
          <li>עסקאות בלי שווי <b>{dq.deals_without_value}</b></li>
          <li>שורות לוג בלי שנה (לא נספרות) <b>{dq.log_lines_without_year}</b></li>
        </ul>
      </section>
    </div>
  );
}
