// "מתי פנוי": יומן שבועי לקביעת שיחה תוך כדי שיחה (31.12.2026).
// תפוס + הוצע בוואטסאפ + כללים: hub_metrics key='availability' (availability.mjs בתיקיית shiftup-whatsapp, כל 2 דק').
// הוצע בעל פה / "לא רלוונטי": hub_slot_offers. קביעה סופית נעשית ביומן גוגל עצמו (נפתח מלא, שמואל שומר).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';

const TZ = 'Asia/Jerusalem';
const STEP = 30;
const STALE_MIN = 15;
const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const LENGTHS = [{ m: 30, l: 'חצי שעה' }, { m: 60, l: 'שעה' }, { m: 120, l: 'שעתיים' }];

const pad = (n) => String(n).padStart(2, '0');
const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const hm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const partsFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
function local(t) {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
function toDate(day, min) { // שעון ירושלים → Date
  const want = Date.parse(`${day}T${hm(min)}:00Z`);
  const off = (t) => { const l = local(t); return Date.parse(`${l.day}T${hm(l.min)}:00Z`) - t; };
  return new Date(want - off(want - off(want)));
}
const plusDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const dow = (day) => new Date(day + 'T12:00:00Z').getUTCDay();
const short = (day) => `${+day.slice(8)}.${+day.slice(5, 7)}`;
const long = (day) => `יום ${DAY_NAMES[dow(day)]}, ${+day.slice(8)} ב${MONTHS[+day.slice(5, 7) - 1]}`;

/* ערב חג וחג: אין שיחות */
const hebFmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const HOLY = { Tishri: { 1: 'ראש השנה', 2: 'ראש השנה', 9: 'ערב יום כיפור', 10: 'יום כיפור', 14: 'ערב סוכות', 15: 'סוכות', 21: 'הושענא רבה', 22: 'שמחת תורה' }, Elul: { 29: 'ערב ראש השנה' }, Nisan: { 14: 'ערב פסח', 15: 'פסח', 20: 'ערב שביעי של פסח', 21: 'שביעי של פסח' }, Sivan: { 5: 'ערב שבועות', 6: 'שבועות' } };
function holiday(day) {
  const p = Object.fromEntries(hebFmt.formatToParts(new Date(day + 'T12:00:00Z')).map((x) => [x.type, x.value]));
  return HOLY[p.month]?.[+p.day] || null;
}

function gcalUrl(day, min, len, name) {
  const d = day.replace(/-/g, '');
  const e = min + len;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `${len <= 30 ? 'שיחת היכרות' : 'פגישה'} - ${name || ''}`.trim(), dates: `${d}T${hm(min).replace(':', '')}00/${d}T${hm(e).replace(':', '')}00`, ctz: TZ });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export default function CalendarTab({ toast }) {
  const [data, setData] = useState(null);
  const [at, setAt] = useState(null);
  const [saved, setSaved] = useState([]);
  const [err, setErr] = useState(null);
  const [len, setLen] = useState(30);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState(null); // {day,min} או {offer}
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const [a, o] = await Promise.all([
      supabase.from('hub_metrics').select('payload,updated_at').eq('key', 'availability').maybeSingle(),
      supabase.from('hub_slot_offers').select('*').gte('starts_at', new Date().toISOString()),
    ]);
    setNow(Date.now());
    if (a.error || !a.data) { setErr(a.error ? 'היומן לא נטען. בדוק את החיבור ונסה שוב.' : 'היומן עוד לא הסתנכרן מהמחשב.'); return; }
    setErr(o.error ? 'המועדים ששמרת לא נטענו.' : null);
    setData(a.data.payload); setAt(a.data.updated_at); if (!o.error) setSaved(o.data || []);
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60000);
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(first); clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [load]);

  const model = useMemo(() => {
    if (!data) return null;
    const r = data.rules, start = toMin(r.start), end = toMin(r.end);
    const cur = local(now), lastDay = local(data.until).day;
    const days = [];
    for (let d = cur.day; d < lastDay; d = plusDays(d, 1)) if (r.days.includes(dow(d)) && !(d === cur.day && cur.min >= end)) days.push(d);

    const blocks = {}, notes = {};
    for (const b of data.blocks) {
      const s = local(b.s), e = local(b.e);
      for (const d of days) {
        if (d < s.day || d > e.day) continue;
        const from = d === s.day ? s.min : 0, to = d === e.day ? e.min : 1440;
        if (to <= from) continue;
        if (b.free) { if (b.all) (notes[d] ||= []).push(b.t); continue; }
        if (from < end && to > start) (blocks[d] ||= []).push({ from: Math.max(from, start), to: Math.min(to, end), t: b.t, realFrom: from, realTo: to });
      }
    }
    const dismissed = new Set(saved.filter((x) => x.state === 'dismissed' && x.source_key).map((x) => x.source_key));
    const offers = [
      ...(data.offers || []).filter((x) => !dismissed.has(x.key)).map((x) => ({ key: x.key, name: x.name, s: x.s, m: 30, wa: true })),
      ...saved.filter((x) => x.state === 'open').map((x) => ({ key: x.id, id: x.id, name: x.name, s: x.starts_at, m: x.minutes })),
    ].filter((x) => Date.parse(x.s) > now)
      .map((x) => { const l = local(x.s); return { ...x, day: l.day, min: l.min }; })
      // נקבע ביומן באותה שעה עם אותו שם → כבר לא הצעה
      .filter((x) => !(x.name && (blocks[x.day] || []).some((b) => b.realFrom === x.min && b.t.includes(x.name))))
      .map((x) => ({ ...x, clash: (blocks[x.day] || []).some((b) => b.from < x.min + x.m && b.to > x.min) }))
      .sort((a, b) => a.s.localeCompare(b.s));

    const best = r.best, bs = toMin(best.start), be = toMin(best.end);
    const slots = {}, near = [];
    for (const d of days) {
      const closed = holiday(d), service = (r.service_days || []).includes(d);
      slots[d] = [];
      for (let m = start; m < end; m += STEP) {
        const hit = (l) => (blocks[d] || []).some((b) => b.from < m + l && b.to > m);
        const past = d === cur.day && m <= cur.min;
        const held = offers.some((o) => o.day === d && o.min < m + len && o.min + o.m > m);
        const ok = !closed && !past && !(service && len > 30) && m + len <= end && !hit(len);
        const top = ok && best.days.includes(dow(d)) && m >= bs && m + len <= be;
        slots[d].push({ m, past, ok, top, held });
        if (ok && !held) near.push({ day: d, min: m, top });
      }
    }
    // שלוש הצעות מוכנות: בימים שונים, קודם בחלון המועדף
    const picks = [];
    for (const pool of [near.filter((x) => x.top), near]) for (const x of pool) if (picks.length < 3 && !picks.some((p) => p.day === x.day)) picks.push(x);
    picks.sort((a, b) => (a.day + hm(a.min)).localeCompare(b.day + hm(b.min)));
    return { start, end, days, blocks, notes, offers, slots, picks, cur, service: r.service_days || [] };
  }, [data, saved, len, now]);

  if (!model) return err ? <p className="mt-err">{err}</p> : <div className="hub-skel" />;

  const { start, end, days, cur } = model;
  const pages = Math.max(1, Math.ceil(days.length / 5));
  const pg = Math.min(page, pages - 1);
  const view = days.slice(pg * 5, pg * 5 + 5);
  const rows = (end - start) / STEP;
  const age = Math.round((now - Date.parse(at)) / 60000);
  const pos = (from, to) => ({ top: `${((from - start) / (end - start)) * 100}%`, height: `${((to - from) / (end - start)) * 100}%` });
  const pick = (day, min) => { setSel({ day, min }); };
  const show = (day) => { const i = days.indexOf(day); if (i >= 0) setPage(Math.floor(i / 5)); };

  const cell = sel && !sel.offer ? model.slots[sel.day]?.find((x) => x.m === sel.min) : null;
  const offer = sel?.offer ? model.offers.find((o) => o.key === sel.offer) : null;
  const target = offer ? { day: offer.day, min: offer.min, len: offer.m, name: offer.name } : cell ? { day: sel.day, min: sel.min, len, name: name.trim() } : null;
  const canBook = offer ? !offer.clash : cell?.ok;

  async function saveOffer() {
    setBusy(true);
    const { error } = await supabase.from('hub_slot_offers').insert({ name: name.trim() || null, starts_at: toDate(sel.day, sel.min).toISOString(), minutes: len, state: 'open' });
    setBusy(false);
    if (error) { toast('לא נשמר. נסה שוב.', 'error'); return; }
    toast('נשמר כמועד שהוצע'); setSel(null); setName(''); load();
  }
  async function dismiss(o) {
    setBusy(true);
    const { error } = o.id
      ? await supabase.from('hub_slot_offers').update({ state: 'dismissed' }).eq('id', o.id)
      : await supabase.from('hub_slot_offers').insert({ name: o.name, starts_at: o.s, minutes: o.m, state: 'dismissed', source_key: o.key });
    setBusy(false);
    if (error) { toast('לא נשמר. נסה שוב.', 'error'); return; }
    toast('ההצעה ירדה מהיומן'); setSel(null); load();
  }

  return (
    <div className="av">
      {err && <p className="mt-err">{err}</p>}
      {age > STALE_MIN && <p className="av-stale" role="status">היומן לא התעדכן {age < 120 ? `${age} דקות` : `${Math.round(age / 60)} שעות`}. לפני שאתה סוגר שעה, תבדוק ביומן גוגל.</p>}
      {data.warn?.length > 0 && <p className="av-stale" role="status">יש אירוע שלא נקרא, ייתכן ששעה תפוסה נראית פנויה: {data.warn.join(' · ')}</p>}

      <div className="av-head">
        <div className="av-len" role="group" aria-label="אורך השיחה">
          {LENGTHS.map((x) => <button key={x.m} aria-pressed={len === x.m} onClick={() => setLen(x.m)}>{x.l}</button>)}
        </div>
        <div className="av-picks">
          <span>להציע עכשיו:</span>
          {model.picks.map((p) => <button key={p.day} onClick={() => { show(p.day); pick(p.day, p.min); }}>{DAY_NAMES[dow(p.day)]} {short(p.day)} <b>{hm(p.min)}</b></button>)}
          {!model.picks.length && <span>אין חלון פנוי באורך הזה ב-30 הימים הקרובים</span>}
        </div>
      </div>

      <div className="av-nav">
        <button onClick={() => setPage(pg - 1)} disabled={pg === 0}>הקודם</button>
        <b>{view.length ? `${short(view[0])} עד ${short(view.at(-1))}` : ''}</b>
        <button onClick={() => setPage(pg + 1)} disabled={pg >= pages - 1}>הבא</button>
      </div>

      <div className="av-grid" style={{ '--rows': rows }}>
        <div className="av-hours" aria-hidden="true">
          {Array.from({ length: rows }, (_, i) => start + i * STEP).map((m) => <span key={m} style={{ top: `${((m - start) / (end - start)) * 100}%` }}>{hm(m)}</span>)}
        </div>
        {view.map((d) => {
          const hol = holiday(d);
          return (
            <section key={d} className="av-day" data-today={d === cur.day || undefined} aria-label={long(d)}>
              <header><b>{DAY_NAMES[dow(d)]}</b><span>{d === cur.day ? 'היום' : short(d)}</span></header>
              <div className="av-col">
                {model.slots[d].map((s) => (
                  <button key={s.m} className="av-slot" style={pos(s.m, s.m + STEP)} disabled={!s.ok}
                    data-kind={s.top ? 'top' : s.ok ? 'ok' : s.past ? 'past' : 'no'}
                    data-sel={(sel && !sel.offer && sel.day === d && s.m >= sel.min && s.m < sel.min + len && cell?.ok) || undefined}
                    aria-label={`${long(d)} ${hm(s.m)}${s.ok ? ' פנוי' : ' לא פנוי'}`} onClick={() => pick(d, s.m)}>{s.ok ? hm(s.m) : ''}</button>
                ))}
                {(model.blocks[d] || []).map((b, i) => (
                  <div key={i} className="av-busy" style={pos(b.from, b.to)} title={`${hm(b.realFrom)}-${hm(b.realTo)} ${b.t}`}><span>{b.t}</span></div>
                ))}
                {model.offers.filter((o) => o.day === d && o.min >= start && o.min < end).map((o) => (
                  <button key={o.key} className="av-offer" data-clash={o.clash || undefined} style={pos(o.min, Math.min(o.min + o.m, end))} onClick={() => setSel({ offer: o.key })}
                    aria-label={`הוצע ל${o.name || 'ללא שם'}, ${long(d)} ${hm(o.min)}`}><span>{o.name ? <><i>הוצע: </i>{o.name}</> : 'הוצע'}</span></button>
                ))}
                {hol && <div className="av-hol">{hol}</div>}
              </div>
              {(model.notes[d] || model.service.includes(d)) && <footer>{[...(model.service.includes(d) ? ['יום שירות, רק שיחות קצרות'] : []), ...(model.notes[d] || [])].join(' · ')}</footer>}
            </section>
          );
        })}
      </div>

      <div className="av-legend">
        <span><i data-k="top" />הכי טוב לשיחות</span><span><i data-k="ok" />פנוי</span><span><i data-k="offer" />הוצע, לא נקבע</span><span><i data-k="busy" />תפוס</span>
        <small>{age < 1 ? 'עודכן עכשיו' : `עודכן לפני ${age} דק'`}</small>
      </div>

      {model.offers.length > 0 && (
        <div className="av-list">
          <h2>הוצעו ועוד לא נקבעו</h2>
          {model.offers.map((o) => (
            <button key={o.key} onClick={() => { show(o.day); setSel({ offer: o.key }); }}>
              <b>{o.name || 'ללא שם'}</b><span>{DAY_NAMES[dow(o.day)]} {short(o.day)}, {hm(o.min)}</span><small>{o.clash ? 'השעה נתפסה בינתיים' : o.wa ? 'מהוואטסאפ' : 'נשמר מהמסך'}</small>
            </button>
          ))}
        </div>
      )}

      {target && (
        <div className="av-panel" role="dialog" aria-label="המועד שנבחר">
          <div className="av-panel-t">
            <b>{long(target.day)}, {hm(target.min)}</b>
            <span>{offer ? `הוצע ל${offer.name || 'ללא שם'}` : `עד ${hm(target.min + target.len)}`}</span>
            <button className="av-x" aria-label="סגירה" onClick={() => setSel(null)}>×</button>
          </div>
          {!canBook && <p>{offer ? 'השעה הזאת נתפסה בינתיים ביומן.' : 'אין מספיק זמן פנוי מהשעה הזאת.'}</p>}
          {!offer && canBook && cell?.held && <p>שים לב, השעה הזאת כבר הוצעה למישהו אחר.</p>}
          {!offer && <input value={name} onChange={(e) => setName(e.target.value)} placeholder="עם מי השיחה" aria-label="עם מי השיחה" maxLength={80} />}
          <div className="av-act">
            {canBook && <a href={gcalUrl(target.day, target.min, target.len, target.name)} target="_blank" rel="noopener noreferrer">לקבוע ביומן</a>}
            {!offer && canBook && <button disabled={busy} onClick={saveOffer}>שמור כהצעה</button>}
            {offer && <button disabled={busy} onClick={() => dismiss(offer)}>לא רלוונטי</button>}
          </div>
        </div>
      )}
    </div>
  );
}
