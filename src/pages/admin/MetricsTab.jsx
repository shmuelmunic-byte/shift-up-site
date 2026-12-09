// לשונית "מדדים": איפה אני מול היעד, איפה המשפך דולף, מאיזה ערוץ באים הלקוחות ומי נתקע (9.12.2026)
// מקור: hub_metrics (key='main'), נכתב ע"י "0 - תשתית קבועה/סוכנות/metrics.py" במרכז (כל בוקר + בלילה). קריאה בלבד.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const TZ = 'Asia/Jerusalem';
const fmtTs = (iso) => (iso ? new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '-');
const nis = (n) => (n == null ? '-' : `${Number(n).toLocaleString('he-IL')} ₪`);
const MONTHS = ['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יוני', 'יולי', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'];
const monthLabel = (k) => MONTHS[Number(k.split('-')[1]) - 1];

const cell = { padding: '8px 10px', borderBottom: '1px solid var(--border, rgba(127,127,127,.2))', textAlign: 'right', whiteSpace: 'nowrap' };
const h = { margin: '26px 0 10px', fontSize: 16, fontWeight: 700 };
const muted = { color: 'var(--text-secondary)' };

function Bar({ value, max, label, sub, strong, below }) {
  const w = max ? Math.max(2, Math.round((100 * value) / max)) : 0;
  return (
    <div style={{ margin: '6px 0' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr 76px', alignItems: 'center', gap: 10 }}>
        <span>{label}</span>
        <div style={{ height: 14, background: 'rgba(127,127,127,.14)' }}>
          <div style={{ width: `${w}%`, height: '100%', background: strong ? 'var(--accent, #e8562a)' : 'var(--text-primary, #222)', opacity: strong ? 1 : 0.75 }} />
        </div>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}><b>{value}</b>{sub && !below ? <span style={muted}> · {sub}</span> : null}</span>
      </div>
      {sub && below && <div style={{ ...muted, fontSize: 13, paddingInlineStart: 74 }}>{sub}</div>}
    </div>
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

  if (err) return <p style={{ color: 'var(--danger, #c33)' }}>{err}</p>;
  if (!m) return <div className="hub-skel" />;

  const g = m.goal, f = range === '90d' ? m.funnel_90d : m.funnel_all, sp = m.speed_days;
  const steps = [['ליד → שיחה', f.lead_to_call], ['שיחה → הצעה', f.call_to_prop], ['הצעה → סגירה', f.prop_to_won]].filter(s => s[1] != null);
  const leak = steps.length ? steps.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
  const maxMonth = Math.max(1, ...m.months.map(x => x.leads));
  const dq = m.data_quality;

  return (
    <div style={{ maxWidth: 860 }}>
      <p style={{ margin: '0 0 6px', ...muted }}>מחושב מהקבצים במרכז · עודכן {fmtTs(at)}</p>

      <h3 style={{ ...h, marginTop: 8 }}>היעד: הכנסה חודשית קבועה</h3>
      <p style={{ fontSize: 28, fontWeight: 800, margin: '0 0 6px', fontVariantNumeric: 'tabular-nums' }}>
        {nis(g.current)} <span style={{ fontSize: 16, fontWeight: 500, ...muted }}>מתוך {nis(g.target)} ({g.pct}%)</span>
      </p>
      <div style={{ height: 10, background: 'rgba(127,127,127,.14)', marginBottom: 10 }}>
        <div style={{ width: `${Math.min(100, g.pct || 0)}%`, height: '100%', background: 'var(--accent, #e8562a)' }} />
      </div>
      <p style={{ margin: 0 }}>
        חסרים <b>{nis(g.gap)}</b> = <b>{g.clients_needed}</b> לקוחות בעסקה ממוצעת של {nis(g.avg_deal)}
        {g.leads_needed != null && <> ≈ <b>{g.leads_needed}</b> לידים בקצב ההמרה הנוכחי</>}.
        {g.interim && g.interim_days_left != null && <> יעד ביניים {nis(g.interim)} בעוד {g.interim_days_left} ימים.</>}
      </p>

      <h3 style={h}>המשפך</h3>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        {[['90d', '90 יום'], ['all', 'מההתחלה']].map(([k, l]) => (
          <button key={k} className="admin-tab" data-active={range === k} onClick={() => setRange(k)}>{l}</button>
        ))}
      </div>
      <Bar label="לידים" value={f.leads} max={f.leads} />
      <Bar label="שיחות" value={f.calls} max={f.leads} sub={`${f.lead_to_call}%`} strong={leak?.[0] === 'ליד → שיחה'} />
      <Bar label="הצעות" value={f.proposals} max={f.leads} sub={`${f.call_to_prop}%`} strong={leak?.[0] === 'שיחה → הצעה'} />
      <Bar label="סגירות" value={f.won} max={f.leads} sub={`${f.prop_to_won}%`} strong={leak?.[0] === 'הצעה → סגירה'} />
      {leak && <p style={{ margin: '8px 0 0' }}>הדליפה הגדולה: <b>{leak[0]}</b> ({leak[1]}%). זמן חציוני: ליד→שיחה {sp.lead_to_call ?? '-'} ימים · שיחה→הצעה {sp.call_to_prop ?? '-'} · הצעה→סגירה {sp.prop_to_close ?? '-'}.</p>}

      <h3 style={h}>חודשים</h3>
      {m.months.map(x => (
        <Bar key={x.month} label={monthLabel(x.month)} value={x.leads} max={maxMonth} sub={`${x.leads} לידים · ${x.calls} שיחות · ${x.proposals} הצעות · ${x.closes} סגירות`} below />
      ))}

      <h3 style={h}>מאיפה באים</h3>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
          <thead><tr><th style={cell}>ערוץ</th><th style={cell}>לידים</th><th style={cell}>הגיעו לשיחה</th><th style={cell}>נסגרו</th><th style={cell}>אחוז סגירה</th></tr></thead>
          <tbody>
            {m.sources.map(s => (
              <tr key={s.source}>
                <td style={cell}>{s.source}</td><td style={cell}>{s.leads}</td><td style={cell}>{s.calls}</td>
                <td style={{ ...cell, fontWeight: 700 }}>{s.won}</td><td style={cell}>{s.win_rate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={h}>בלי מגע</h3>
      {m.stuck.length === 0 ? <p style={muted}>אין. כל הפעילים והחיים קיבלו מגע בשבוע האחרון.</p> : (
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
          <thead><tr><th style={cell}>תיק</th><th style={cell}>שלב</th><th style={cell}>ימים בלי מגע</th></tr></thead>
          <tbody>
            {m.stuck.map(s => (
              <tr key={s.folder}><td style={cell}>{s.folder}</td><td style={cell}>{s.stage}</td><td style={{ ...cell, fontWeight: 700 }}>{s.idle_days ?? '?'}</td></tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 style={h}>כמה המספרים אמינים</h3>
      <p style={{ margin: 0, ...muted }}>
        בלי מקור ליד ידוע: {dq.missing_source.length} · לקוח פעיל בלי תגית סגירה: {dq.won_without_close_tag.length} · עסקאות בלי שווי: {dq.deals_without_value} · שורות לוג בלי שנה (לא נספרות): {dq.log_lines_without_year}
      </p>
    </div>
  );
}
