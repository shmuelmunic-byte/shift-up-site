// לשונית "תוכנית חודשית": תוכנית סושיאל לחודש של Shift Up (15.12.2026)
// מפרט: "צמיחה ותוכן/תוכניות_חודשיות/SPEC_תוכנית_חודשית.md" במרכז.
// הכפתור רק יוצר בקשה (hub_actions kind='social_plan_build'). Claude במרכז בונה ודוחף ל-social_plans / social_posts.
// מכאן: אישור / דילוג / עריכת טקסט / "אשר הכול" / "תזמן את מה שמוכן" = עדכון ישיר (RLS: hub admin בלבד).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

const BRAND = 'shiftup';
const TZ = 'Asia/Jerusalem';
const POLL_MS = 15000;

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const WEEKDAY = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
const WEEKDAY_LONG = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

const CHANNELS = [
  { id: 'status', label: 'סטטוס' },
  { id: 'instagram', label: 'אינסטגרם' },
  { id: 'linkedin', label: 'לינקדאין' },
  { id: 'group', label: 'קבוצה' },
];
const CHANNEL_LABEL = Object.fromEntries(CHANNELS.map(c => [c.id, c.label]));
const FORMAT_LABEL = { post: 'פוסט', reel: 'ריל', story: 'סטורי', carousel: 'קרוסלה', status: 'סטטוס' };
const fmtLabel = (p) => (p.channel === 'status' && p.format === 'story' ? 'תמונה/סרטון' : FORMAT_LABEL[p.format] || p.format || 'פרסום');
const STATUS_LABEL = {
  draft: 'טיוטה', approved: 'אושר', scheduled: 'מתוזמן', published: 'פורסם',
  reminded: 'נשלח אליך לפרסום', failed: 'נכשל', skipped: 'דולג',
};
const LOCKED = new Set(['scheduled', 'published', 'reminded']);

// נכס (תמונה/וידאו) לכל פרסום. עמודות media_* נוספות במיגרציה 20261215b: אם עוד לא קיימות, undefined = 'none'.
const MEDIA_LABEL = {
  none: 'אין צורך', needed: 'חסר נכס', in_progress: 'בעבודה', review: 'לבדיקה שלך',
  changes: 'הוחזר לתיקון', approved: 'נכס אושר',
};
const OWNER_LABEL = { designer: 'מעצב', 'video-editor': 'עורך וידאו', shmuel: 'שמואל' };
const mstat = (p) => p?.media_status || 'none';
const MISSING = new Set(['needed', 'in_progress', 'changes']);
const isMissing = (p) => MISSING.has(mstat(p));
const isReview = (p) => mstat(p) === 'review';
// תזמון/פרסום רק כשאין נכס או שהנכס אושר (גם הדרישה במסד)
const assetReady = (p) => mstat(p) === 'none' || mstat(p) === 'approved';
const MEDIA_SHORT = { needed: 'חסר נכס', in_progress: 'בעבודה', review: 'לבדיקה', changes: 'הוחזר', approved: 'נכס ✓' };
// שגרות קבועות (טיפ יומי, סרטוני Instinct, קריאייטיב): יוצאות מהצינור שלהן, לא מהמסך הזה
const isAuto = (p) => String(p?.external_id || '').startsWith('auto:');
const AUTO_LABEL = { 'auto:daily-tip': 'טיפ יומי', 'auto:instinct': 'סרטוני Instinct', 'auto:creative': 'קריאייטיב' };
const isVideoUrl = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || '');

const DEFAULT_STEPS = [
  { key: 'profile', label: 'קורא את הפרופיל ואת המטרות', done: false },
  { key: 'history', label: 'בודק מה עבד ומתי הקהל פעיל', done: false },
  { key: 'campaigns', label: 'מתכנן קמפיינים ותאריכים', done: false },
  { key: 'posts', label: 'כותב את כל הפרסומים', done: false },
];
const CAMPAIGN_FALLBACK = ['var(--cat-client)', 'var(--cat-lead)', 'var(--cat-internal)', 'var(--cat-money)'];

// ─── dates (all by calendar day, no timezone drift) ───
function todayIL() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [y, m, d] = p.split('-').map(Number);
  return { y, m, d, iso: p };
}
const pad = (n) => String(n).padStart(2, '0');
const monthKey = (y, m) => `${y}-${pad(m)}`;
function defaultMonth() {
  const t = todayIL();
  if (t.d > 20) return t.m === 12 ? monthKey(t.y + 1, 1) : monthKey(t.y, t.m + 1);
  return monthKey(t.y, t.m);
}
function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const i = y * 12 + (m - 1) + delta;
  return monthKey(Math.floor(i / 12), (i % 12) + 1);
}
const monthName = (key) => { const [y, m] = key.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
function monthDays(key) {
  const [y, m] = key.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => {
    const d = i + 1;
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return { d, iso: `${key}-${pad(d)}`, wd, shabbat: wd === 6 };
  });
}
function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `יום ${WEEKDAY_LONG[wd]}, ${d}.${m}`;
}
const byTime = (a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'));

// ─── data ───
function useSocialPlan(month) {
  const [plan, setPlan] = useState(undefined); // undefined = loading, null = none
  const [posts, setPosts] = useState([]);
  const [err, setErr] = useState(null);

  const load = useCallback(async () => {
    const { data: p, error: e1 } = await supabase.from('social_plans').select('*').eq('brand', BRAND).eq('month', month).maybeSingle();
    if (e1) {
      const missing = e1.code === '42P01' || e1.code === 'PGRST205' || /does not exist|schema cache/i.test(e1.message || '');
      setErr(missing ? 'הטבלאות של התוכנית עוד לא קיימות ב-Supabase (מיגרציה 20261215_social_plans).' : e1.message);
      setPlan(null); return;
    }
    setErr(null);
    setPlan(p || null);
    if (!p) { setPosts([]); return; }
    const { data: rows, error: e2 } = await supabase.from('social_posts').select('*').eq('plan_id', p.id).order('date').order('time');
    if (e2) { setErr(e2.message); return; }
    setPosts(rows || []);
  }, [month]);

  // month changed: reset during render (not in an effect), then fetch
  const [shown, setShown] = useState(month);
  if (shown !== month) { setShown(month); setPlan(undefined); setPosts([]); }
  useEffect(() => { load(); }, [load]);

  const building = plan && (plan.status === 'requested' || plan.status === 'building');
  useEffect(() => {
    if (!building) return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [building, load]);

  return { plan, posts, setPosts, setPlan, err, reload: load };
}

// ─── confirm dialog (native <dialog>, Esc + focus return from the browser) ───
function Confirm({ open, title, children, okLabel, onOk, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sp-confirm" aria-labelledby="sp-confirm-title" onClose={onCancel}>
      <h1 id="sp-confirm-title">{title}</h1>
      <div className="sp-confirm-body">{children}</div>
      <div className="sp-confirm-actions">
        <button type="button" className="hub-act hub-act-main" onClick={onOk}>{okLabel}</button>
        <button type="button" className="hub-act" autoFocus onClick={onCancel}>ביטול</button>
      </div>
    </dialog>
  );
}

// ─── asset: chip, return-for-changes dialog ───
function AssetChip({ post }) {
  const m = mstat(post);
  if (m === 'none') return null;
  return <span className="sp-as" data-as={m}>{MEDIA_LABEL[m]}</span>;
}

function ReturnDialog({ post, onSubmit, onCancel }) {
  const ref = useRef(null);
  const [text, setText] = useState('');
  const [seen, setSeen] = useState(null);
  if (seen !== (post?.id || null)) { setSeen(post?.id || null); setText(''); }
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (post && !d.open) d.showModal();
    if (!post && d.open) d.close();
  }, [post]);
  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSubmit(post, text.trim());
  };
  return (
    <dialog ref={ref} className="sp-confirm" aria-labelledby="sp-ret-title" onClose={onCancel}>
      <form onSubmit={submit}>
        <h1 id="sp-ret-title">החזרה לתיקון{post?.title ? `: ${post.title}` : ''}</h1>
        <label className="sp-label" htmlFor="sp-ret-note">מה לשנות?</label>
        <textarea id="sp-ret-note" className="sp-body sp-ret-note" required rows={4} dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="sp-confirm-actions">
          <button type="submit" className="hub-act hub-act-main" disabled={!text.trim()}>החזר לתיקון</button>
          <button type="button" className="hub-act" onClick={onCancel}>ביטול</button>
        </div>
      </form>
    </dialog>
  );
}

function AssetButtons({ post, onApprove, onReturn, disabled }) {
  if (!isReview(post)) return null;
  return <>
    <button type="button" className="hub-act hub-act-main" disabled={disabled} onClick={() => onApprove(post)}>אשר נכס</button>
    <button type="button" className="hub-act" disabled={disabled} onClick={() => onReturn(post)}>החזר לתיקון</button>
  </>;
}

// ─── post drawer ───
function PostPanel({ post, campaign, onClose, onSave, onAssetApprove, onAssetReturn }) {
  const ref = useRef(null);
  const [body, setBody] = useState(post?.body || '');
  const [busy, setBusy] = useState(false);
  // another post (or fresh body from the server): reset the draft during render
  const srcKey = `${post?.id || ''}|${post?.body || ''}`;
  const [seen, setSeen] = useState(srcKey);
  if (seen !== srcKey) { setSeen(srcKey); setBody(post?.body || ''); }
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (post && !d.open) d.showModal();
    if (!post && d.open) d.close();
  }, [post]);

  const auto = isAuto(post);
  const locked = post ? LOCKED.has(post.status) || auto : true;
  const dirty = post && body !== (post.body || '');
  const act = async (patch) => {
    setBusy(true);
    const p = { ...patch };
    if (dirty && !locked) p.body = body;
    await onSave(post, p);
    setBusy(false);
  };
  const isVideo = isVideoUrl(post?.media_url);
  const hasAsset = post && (mstat(post) !== 'none' || post.media_need);

  return (
    <dialog ref={ref} className="sp-panel" aria-labelledby="sp-panel-title" onClose={onClose}>
      {post && <>
        <div className="sp-panel-head">
          <div>
            <p className="sp-panel-kicker">{CHANNEL_LABEL[post.channel] || post.channel} · {fmtLabel(post)}{auto && <span className="sp-auto-tag">קבוע</span>}</p>
            <h1 id="sp-panel-title">{post.title || 'בלי כותרת'}</h1>
          </div>
          <button type="button" className="hub-close" aria-label="סגירה" onClick={onClose}>✕</button>
        </div>
        <div className="sp-panel-body">
          <dl className="hub-details">
            <div><dt>מתי</dt><dd>{dayLabel(post.date)}{post.time && <> · <bdi dir="ltr">{post.time}</bdi></>}</dd></div>
            <div><dt>קמפיין</dt><dd>{campaign ? campaign.name : 'שוטף'}</dd></div>
            <div><dt>סטטוס</dt><dd><span className="sp-st" data-st={post.status}>{STATUS_LABEL[post.status] || post.status}</span></dd></div>
            {post.why && <div><dt>למה</dt><dd>{post.why}</dd></div>}
            {post.error && <div><dt>שגיאה</dt><dd className="late">{post.error}</dd></div>}
          </dl>

          {hasAsset && (
            <section className="sp-asset" aria-labelledby="sp-asset-h" data-as={mstat(post)}>
              <h2 id="sp-asset-h" className="sp-asset-h">נכס <AssetChip post={post} />{post.media_version > 0 && <span className="sp-asset-v">גרסה <bdi>{post.media_version}</bdi></span>}</h2>
              <dl className="hub-details">
                <div><dt>סטטוס</dt><dd>{MEDIA_LABEL[mstat(post)]}</dd></div>
                {post.media_owner && <div><dt>אצל</dt><dd>{OWNER_LABEL[post.media_owner] || post.media_owner}</dd></div>}
                {post.media_need && <div><dt>מה צריך</dt><dd>{post.media_need}</dd></div>}
                {post.media_note && <div><dt>הערה שלך</dt><dd>{post.media_note}</dd></div>}
              </dl>
              {post.media_url && (
                <div className="sp-media">
                  {isVideo
                    ? <video src={post.media_url} controls preload="metadata" />
                    : <img src={post.media_url} alt={post.title || 'נכס לפרסום'} loading="lazy" />}
                </div>
              )}
              {isReview(post) && (
                <div className="sp-asset-actions">
                  <AssetButtons post={post} disabled={busy} onApprove={onAssetApprove} onReturn={onAssetReturn} />
                </div>
              )}
            </section>
          )}

          {!hasAsset && post.media_url && (
            <div className="sp-media">
              {isVideo
                ? <video src={post.media_url} controls preload="metadata" />
                : <img src={post.media_url} alt={post.title || 'מדיה לפרסום'} loading="lazy" />}
            </div>
          )}
          {!post.media_url && post.media_path && <p className="hub-folder">מדיה במרכז: <bdi dir="ltr">{post.media_path}</bdi></p>}

          <label className="sp-label" htmlFor="sp-body">הטקסט לפרסום</label>
          <textarea id="sp-body" className="sp-body" value={body} onChange={(e) => setBody(e.target.value)} readOnly={locked} rows={12} dir="auto" />
          {auto && <p className="hub-readonly">{post.external_id === 'auto:daily-tip' ? 'יוצא אוטומטית מבנק הטיפים, לא מהמסך.' : 'מגיע מ-Instinct בבוקר, ואתה מאשר בוואטסאפ לפני העלאה. לא מאושר מהמסך.'}</p>}
          {locked && !auto && <p className="hub-readonly">{post.status === 'scheduled' ? 'מתוזמן. כדי לערוך, קודם "חזרה לטיוטה".' : 'כבר יצא, אי אפשר לערוך.'}</p>}

          {!auto && <div className="sp-panel-actions">
            {!locked && dirty && <button type="button" className="hub-act" disabled={busy} onClick={() => act({})}>שמור טקסט</button>}
            <button type="button" className="hub-act hub-act-main" disabled={busy || post.status === 'approved' || LOCKED.has(post.status)} onClick={() => act({ status: 'approved' })}>אשר</button>
            <button type="button" className="hub-act" disabled={busy || post.status === 'skipped' || post.status === 'published' || post.status === 'reminded'} onClick={() => act({ status: 'skipped' })}>דלג</button>
            <button type="button" className="hub-act" disabled={busy || post.status === 'draft' || post.status === 'published' || post.status === 'reminded'} onClick={() => act({ status: 'draft' })}>חזרה לטיוטה</button>
          </div>}
        </div>
      </>}
    </dialog>
  );
}

// ─── chip ───
function Chip({ post, onOpen }) {
  return (
    <button type="button" className="sp-chip" data-st={post.status} data-auto={isAuto(post) || undefined} onClick={() => onOpen(post)}
      aria-label={`${isAuto(post) ? 'שגרה קבועה, ' : ''}${CHANNEL_LABEL[post.channel]} ${post.time || ''} ${post.title || ''}, ${STATUS_LABEL[post.status] || post.status}${mstat(post) !== 'none' ? `, ${MEDIA_LABEL[mstat(post)]}` : ''}`}>
      <span className="sp-chip-time"><bdi dir="ltr">{post.time || '--:--'}</bdi></span>
      <span className="sp-chip-title">{post.title || fmtLabel(post)}</span>
      {isAuto(post) && <span className="sp-auto-tag">קבוע</span>}
      {mstat(post) !== 'none' && <span className="sp-chip-as" data-as={mstat(post)}>{MEDIA_SHORT[mstat(post)]}</span>}
    </button>
  );
}

// ─── gantt ───
function Gantt({ month, campaigns, posts, onOpen, today }) {
  const days = useMemo(() => monthDays(month), [month]);
  const scroller = useRef(null);
  const cols = `var(--sp-label-w) repeat(${days.length}, var(--sp-day-w))`;
  const cell = useMemo(() => {
    const m = {};
    for (const p of posts) (m[`${p.channel}|${p.date}`] ||= []).push(p);
    Object.values(m).forEach(a => a.sort(byTime));
    return m;
  }, [posts]);

  // open on today (RTL: scrollLeft runs from 0 at the right edge to negative values)
  useEffect(() => {
    const el = scroller.current;
    const t = el?.querySelector('[data-today]');
    if (!el || !t) return;
    const max = el.scrollWidth - el.clientWidth;
    const want = t.offsetLeft + t.offsetWidth / 2 - el.clientWidth / 2 - max;
    el.scrollLeft = Math.max(-max, Math.min(0, want));
  }, [month]);

  const span = (c) => {
    const s = days.findIndex(d => d.iso >= (c.start || ''));
    let e = -1;
    for (let i = days.length - 1; i >= 0; i--) if (days[i].iso <= (c.end || c.start || '')) { e = i; break; }
    if (s < 0 || e < 0 || e < s) return null;
    return `${s + 2} / ${e + 3}`;
  };
  const visibleCampaigns = campaigns.map((c, i) => ({ ...c, _span: span(c), _color: c.color || CAMPAIGN_FALLBACK[i % CAMPAIGN_FALLBACK.length] })).filter(c => c._span);

  return (
    <div className="sp-gantt" ref={scroller} role="region" aria-label={`גאנט ${monthName(month)}`} tabIndex={0}>
      <div className="sp-g-grid" style={{ gridTemplateColumns: cols }}>
        {/* day header */}
        <div className="sp-g-label sp-g-head" style={{ gridRow: 1, gridColumn: 1 }} />
        {days.map((d, i) => (
          <div key={d.iso} className="sp-g-day sp-g-head" style={{ gridRow: 1, gridColumn: i + 2 }} data-shabbat={d.shabbat || undefined} data-today={d.iso === today || undefined}>
            <span className="sp-g-wd">{WEEKDAY[d.wd]}</span>
            <span className="sp-g-dn">{d.d}</span>
            {d.shabbat && <span className="sp-g-sh">שבת</span>}
          </div>
        ))}

        {/* campaigns */}
        {visibleCampaigns.length > 0 && <>
          <div className="sp-g-label sp-g-sec" style={{ gridColumn: 1, gridRow: `2 / span ${visibleCampaigns.length}` }}>קמפיינים</div>
          {visibleCampaigns.map((c, i) => (
            <div key={c.id || i} className="sp-g-bar" style={{ gridColumn: c._span, gridRow: i + 2, '--bar': c._color }} title={c.goal ? `${c.name}: ${c.goal}` : c.name}>
              <span>{c.name}</span>
            </div>
          ))}
        </>}

        {/* shabbat shading behind everything below the header */}
        {days.map((d, i) => d.shabbat && (
          <div key={'sh' + d.iso} className="sp-g-shade" aria-hidden="true" style={{ gridColumn: `${i + 2} / ${i + 3}`, gridRow: `2 / span ${visibleCampaigns.length + CHANNELS.length}` }} />
        ))}

        {/* channels */}
        {CHANNELS.map((ch, r) => {
          const row = visibleCampaigns.length + 2 + r;
          return [
            <div key={ch.id} className="sp-g-label sp-g-ch" style={{ gridColumn: 1, gridRow: row }}>{ch.label}</div>,
            ...days.map((d, i) => {
              const list = cell[`${ch.id}|${d.iso}`];
              return (
                <div key={ch.id + d.iso} className="sp-g-cell" style={{ gridRow: row, gridColumn: i + 2 }} data-shabbat={d.shabbat || undefined}>
                  {list?.map(p => <Chip key={p.id} post={p} onOpen={onOpen} />)}
                </div>
              );
            }),
          ];
        })}
      </div>
    </div>
  );
}

// ─── list (phone-friendly alternative) ───
function ListView({ posts, onOpen }) {
  const [filter, setFilter] = useState('all');
  const nMissing = posts.filter(isMissing).length;
  const nReview = posts.filter(isReview).length;
  const shown = useMemo(() => (filter === 'missing' ? posts.filter(isMissing) : filter === 'review' ? posts.filter(isReview) : posts), [posts, filter]);
  const groups = useMemo(() => {
    const g = new Map();
    [...shown].sort(byTime).forEach(p => { if (!g.has(p.date)) g.set(p.date, []); g.get(p.date).push(p); });
    return [...g.entries()];
  }, [shown]);
  const filters = (
    <div className="sp-filters" role="group" aria-label="סינון">
      {[['all', 'הכול', posts.length], ['missing', 'חסר נכס', nMissing], ['review', 'נכס לבדיקה', nReview]].map(([k, l, n]) => (
        <button key={k} type="button" className="sp-filter" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} <span className="sp-ap-n">({n})</span></button>
      ))}
    </div>
  );
  if (!groups.length) return <div className="sp-list">{filters}<p className="hub-empty">{filter === 'all' ? 'אין פרסומים בתוכנית הזו.' : 'אין פרסומים בסינון הזה.'}</p></div>;
  return (
    <div className="sp-list">
      {filters}
      {groups.map(([date, list]) => (
        <section key={date} className="sp-list-day">
          <h3>{dayLabel(date)}</h3>
          <ul className="hub-rows">
            {list.map(p => (
              <li key={p.id} className="hub-row" data-auto={isAuto(p) || undefined}>
                <button type="button" className="sp-list-btn" onClick={() => onOpen(p)}>
                  <span className="hub-time"><bdi dir="ltr">{p.time || '--:--'}</bdi></span>
                  <span className="sp-list-ch">{CHANNEL_LABEL[p.channel] || p.channel}</span>
                  <span className="main">{p.title || fmtLabel(p)}</span>
                  {isAuto(p) && <span className="sp-auto-tag">קבוע</span>}
                  <AssetChip post={p} />
                  <span className="sp-st" data-st={p.status}>{STATUS_LABEL[p.status] || p.status}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ─── approvals: what waits for a yes, and what already got one ───
const DONE_GROUPS = [
  ['approved', 'אושר, ממתין לתזמון'],
  ['scheduled', 'מתוזמן'],
  ['published', 'פורסם'],
  ['reminded', 'נשלח אליך לפרסום'],
];

function Media({ post }) {
  if (post.media_url) {
    return isVideoUrl(post.media_url)
      ? <video className="sp-ap-media" src={post.media_url} controls preload="metadata" />
      : <img className="sp-ap-media" src={post.media_url} alt={post.title || 'מדיה לפרסום'} loading="lazy" />;
  }
  if (post.media_path) return <p className="hub-folder">מדיה במרכז: <bdi dir="ltr">{post.media_path}</bdi></p>;
  return null;
}

function ApprovalCard({ post, campaignName, children, full }) {
  return (
    <li className="sp-ap-card" data-st={post.status}>
      <p className="sp-ap-meta">
        <span className="sp-ap-when">{dayLabel(post.date)}{post.time && <> · <bdi dir="ltr">{post.time}</bdi></>}</span>
        <span>{CHANNEL_LABEL[post.channel] || post.channel} · {fmtLabel(post)}</span>
        <span>{campaignName || 'שוטף'}</span>
      </p>
      <h4>{post.title || 'בלי כותרת'} <AssetChip post={post} /></h4>
      {full && <>
        {post.body && <p className="sp-ap-body" dir="auto">{post.body}</p>}
        {post.why && <p className="sp-ap-why"><b>למה:</b> {post.why}</p>}
        <Media post={post} />
      </>}
      <div className="sp-ap-actions">{children}</div>
    </li>
  );
}

function ApprovalsView({ posts: allPosts, campaigns, onStatus, onOpen, onAssetApprove, onAssetReturn }) {
  const posts = useMemo(() => allPosts.filter(p => !isAuto(p)), [allPosts]);
  const autoPosts = useMemo(() => allPosts.filter(isAuto), [allPosts]);
  const cname = (p) => campaigns.find(c => String(c.id) === String(p.campaign_id))?.name;
  const waiting = useMemo(() => posts.filter(p => p.status === 'draft').sort(byTime), [posts]);
  const done = useMemo(() => posts.filter(p => DONE_GROUPS.some(([k]) => k === p.status)).sort(byTime), [posts]);
  const review = useMemo(() => posts.filter(isReview).sort(byTime), [posts]);
  const missing = useMemo(() => posts.filter(p => isMissing(p) && p.status !== 'skipped').sort(byTime), [posts]);
  return (
    <div className="sp-ap">
      {autoPosts.length > 0 && (
        <p className="sp-ap-auto">שגרות קבועות: <bdi>{autoPosts.length}</bdi> ({Object.values(AUTO_LABEL).join(', ')}). יוצאות מהצינור שלהן, לא דורשות אישור. אפשר לראות אותן בגאנט וברשימה.</p>
      )}
      {review.length > 0 && (
        <section aria-labelledby="sp-ap-review" className="sp-ap-assets">
          <h3 id="sp-ap-review" className="sp-ap-h">נכסים לבדיקה <span className="sp-ap-n">({review.length})</span></h3>
          <ul className="sp-ap-list">
            {review.map(p => (
              <li key={p.id} className="sp-ap-card sp-as-card" data-as="review">
                <p className="sp-ap-meta">
                  <span className="sp-ap-when">{dayLabel(p.date)}{p.time && <> · <bdi dir="ltr">{p.time}</bdi></>}</span>
                  <span>{CHANNEL_LABEL[p.channel] || p.channel} · {fmtLabel(p)}</span>
                  {p.media_owner && <span>{OWNER_LABEL[p.media_owner] || p.media_owner}</span>}
                  {p.media_version > 0 && <span>גרסה <bdi>{p.media_version}</bdi></span>}
                </p>
                <h4>{p.title || 'בלי כותרת'} <AssetChip post={p} /></h4>
                {p.media_need && <p className="sp-ap-why"><b>מה ביקשת:</b> {p.media_need}</p>}
                {p.media_url
                  ? (isVideoUrl(p.media_url)
                    ? <video className="sp-as-media" src={p.media_url} controls preload="metadata" />
                    : <img className="sp-as-media" src={p.media_url} alt={p.title || 'נכס לבדיקה'} loading="lazy" />)
                  : <p className="hub-err">אין קובץ לנכס הזה (media_url ריק).</p>}
                <div className="sp-ap-actions">
                  <AssetButtons post={p} onApprove={onAssetApprove} onReturn={onAssetReturn} />
                  <button type="button" className="hub-act" onClick={() => onOpen(p)}>פתח</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {missing.length > 0 && (
        <section aria-labelledby="sp-ap-missing">
          <h3 id="sp-ap-missing" className="sp-ap-h">חסר נכס <span className="sp-ap-n">({missing.length})</span></h3>
          <ul className="sp-miss">
            {missing.map(p => (
              <li key={p.id} data-as={mstat(p)}>
                <button type="button" className="sp-miss-btn" onClick={() => onOpen(p)}>
                  <span className="sp-miss-top">
                    <span className="sp-ap-when">{dayLabel(p.date)}</span>
                    <span className="sp-miss-title">{p.title || 'בלי כותרת'}</span>
                    <AssetChip post={p} />
                    {p.media_owner && <span className="sp-miss-owner">{OWNER_LABEL[p.media_owner] || p.media_owner}</span>}
                  </span>
                  {p.media_need && <span className="sp-miss-need">{p.media_need}</span>}
                  {mstat(p) === 'changes' && p.media_note && <span className="sp-miss-note"><b>הערה שלך:</b> {p.media_note}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="sp-ap-wait">
        <h3 id="sp-ap-wait" className="sp-ap-h">מחכה לאישור <span className="sp-ap-n">({waiting.length})</span></h3>
        {waiting.length === 0
          ? <p className="hub-empty">אין טיוטות שמחכות. הכול עבר.</p>
          : <ul className="sp-ap-list">
              {waiting.map(p => (
                <ApprovalCard key={p.id} post={p} campaignName={cname(p)} full>
                  <button type="button" className="hub-act hub-act-main" onClick={() => onStatus(p, 'approved')}>אשר</button>
                  <button type="button" className="hub-act" onClick={() => onStatus(p, 'skipped')}>דלג</button>
                  <button type="button" className="hub-act" onClick={() => onOpen(p)}>ערוך</button>
                </ApprovalCard>
              ))}
            </ul>}
      </section>
      <section aria-labelledby="sp-ap-done">
        <h3 id="sp-ap-done" className="sp-ap-h">אושר <span className="sp-ap-n">({done.length})</span></h3>
        {done.length === 0 && <p className="hub-empty">עוד לא אושר כלום החודש.</p>}
        {DONE_GROUPS.map(([k, label]) => {
          const list = done.filter(p => p.status === k);
          if (!list.length) return null;
          return (
            <div key={k} className="sp-ap-group">
              <h4 className="sp-ap-gh"><span className="sp-st" data-st={k}>{label}</span> <span className="sp-ap-n">{list.length}</span></h4>
              <ul className="sp-ap-list">
                {list.map(p => (
                  <ApprovalCard key={p.id} post={p} campaignName={cname(p)}>
                    <button type="button" className="hub-act" onClick={() => onOpen(p)}>פתח</button>
                    {(k === 'approved' || k === 'scheduled') && (
                      <button type="button" className="hub-act" onClick={() => onStatus(p, 'draft')}>חזרה לטיוטה</button>
                    )}
                  </ApprovalCard>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
    </div>
  );
}

function Goals({ goals }) {
  if (!goals || typeof goals !== 'object') return null;
  const items = [];
  if (goals.followers_from != null || goals.followers_to != null) {
    items.push(['עוקבים', <><bdi>{goals.followers_from ?? '?'}</bdi> ← <bdi>{goals.followers_to ?? '?'}</bdi></>]);
  }
  if (goals.kpi) items.push(['מדד', goals.kpi]);
  for (const [k, v] of Object.entries(goals)) {
    if (['followers_from', 'followers_to', 'kpi'].includes(k) || v == null || typeof v === 'object') continue;
    items.push([k, String(v)]);
  }
  if (!items.length) return null;
  return (
    <dl className="sp-goals">
      {items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

// ─── main ───
export default function SocialPlanTab({ toast, onDrafts }) {
  const [month, setMonth] = useState(defaultMonth);
  const [view, setView] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem('sp-view')) || 'gantt');
  const [openId, setOpenId] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'approve' | 'schedule'
  const [busy, setBusy] = useState(false);
  const { plan, posts: allPosts, setPosts, setPlan, err, reload } = useSocialPlan(month);
  const today = todayIL().iso;
  const say = (m, t) => (toast ? toast(m, t) : undefined);

  const pickView = (v) => { setView(v); try { localStorage.setItem('sp-view', v); } catch (err) { console.error('[SocialPlan] save view failed:', err); } };

  const [showAuto, setShowAuto] = useState(true);
  const autoAll = useMemo(() => allPosts.filter(isAuto), [allPosts]);
  // כל החישובים (ספירות, תגים, פעולות מרוכזות) רק על פרסומים רגילים; שגרות קבועות רק מוצגות
  const posts = useMemo(() => allPosts.filter(p => !isAuto(p)), [allPosts]);
  const calPosts = showAuto ? allPosts : posts;
  const counts = useMemo(() => posts.reduce((a, p) => { a[p.status] = (a[p.status] || 0) + 1; return a; }, {}), [posts]);
  const drafts = counts.draft || 0;
  const reviewN = posts.filter(isReview).length;
  const approvedAll = posts.filter(p => p.status === 'approved');
  const readyIds = approvedAll.filter(assetReady).map(p => p.id);
  const approved = readyIds.length;
  const skippedN = approvedAll.length - readyIds.length;
  const [returning, setReturning] = useState(null);
  const [autoFor, setAutoFor] = useState(null);
  if (plan?.id && posts.length && autoFor !== plan.id) {
    setAutoFor(plan.id);
    if (drafts > 0 || reviewN > 0) setView('approvals');
  }
  useEffect(() => { if (onDrafts && plan !== undefined) onDrafts(drafts + reviewN); }, [drafts, reviewN, plan, onDrafts]);
  const openPost = allPosts.find(p => p.id === openId) || null;
  const campaigns = Array.isArray(plan?.campaigns) ? plan.campaigns : [];
  const openCampaign = openPost?.campaign_id ? campaigns.find(c => String(c.id) === String(openPost.campaign_id)) : null;

  const requestBuild = async () => {
    setBusy(true);
    let p = plan;
    if (!p) {
      const { data, error } = await supabase.from('social_plans')
        .insert({ brand: BRAND, month, status: 'requested', progress: [] }).select().single();
      if (error) { setBusy(false); say('לא נוצרה בקשה: ' + error.message, 'error'); return; }
      p = data;
    }
    const { error: e2 } = await supabase.from('hub_actions').insert({ kind: 'social_plan_build', target_id: p.id, payload: { brand: BRAND, month } });
    setBusy(false);
    if (e2) { say('הבקשה לא נשלחה למרכז: ' + e2.message, 'error'); return; }
    setPlan(p);
    say(`הבקשה לתוכנית ${monthName(month)} נשלחה`);
  };

  const savePost = async (post, patch) => {
    const { data, error } = await supabase.from('social_posts').update(patch).eq('id', post.id).select().single();
    if (error) { say('לא נשמר: ' + error.message, 'error'); return; }
    setPosts(ps => ps.map(x => (x.id === post.id ? data : x)));
    say(patch.status ? `סומן: ${STATUS_LABEL[patch.status]}` : 'הטקסט נשמר');
  };

  // one tap in the approvals list: move it at once, roll back if the server says no
  const quickStatus = async (post, status) => {
    setPosts(ps => ps.map(x => (x.id === post.id ? { ...x, status } : x)));
    const { data, error } = await supabase.from('social_posts').update({ status }).eq('id', post.id).select().single();
    if (error) {
      setPosts(ps => ps.map(x => (x.id === post.id ? post : x)));
      say('לא עודכן: ' + error.message, 'error');
      return;
    }
    if (data) setPosts(ps => ps.map(x => (x.id === post.id ? data : x)));
    say(`"${post.title || 'פרסום'}" סומן: ${STATUS_LABEL[status]}`);
  };

  // נכס: אישור / החזרה לתיקון, אופטימי עם חזרה אחורה
  const assetPatch = async (post, patch, msg) => {
    setPosts(ps => ps.map(x => (x.id === post.id ? { ...x, ...patch } : x)));
    const { data, error } = await supabase.from('social_posts').update(patch).eq('id', post.id).select().single();
    if (error) {
      setPosts(ps => ps.map(x => (x.id === post.id ? post : x)));
      say('לא עודכן: ' + error.message, 'error');
      return false;
    }
    if (data) setPosts(ps => ps.map(x => (x.id === post.id ? data : x)));
    say(msg);
    return true;
  };
  const approveAsset = (post) => assetPatch(post, { media_status: 'approved', media_note: null }, `הנכס של "${post.title || 'פרסום'}" אושר`);
  const returnAsset = async (post, note) => {
    setReturning(null);
    await assetPatch(post, { media_status: 'changes', media_note: note }, `הנכס של "${post.title || 'פרסום'}" הוחזר לתיקון`);
  };

  const bulk = async (from, to) => {
    setBusy(true);
    let q = supabase.from('social_posts').update({ status: to }).eq('plan_id', plan.id).eq('status', from);
    // רק פרסומים רגילים, לפי מזהה: שגרות קבועות (external_id שמתחיל ב-auto:) לא נוגעים בהן.
    // תזמון: בנוסף רק בלי נכס או עם נכס מאושר (לא תלוי בעמודה שאולי עוד לא קיימת)
    const ids = to === 'scheduled' ? readyIds : posts.filter(p => p.status === from).map(p => p.id);
    q = q.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
    const { data, error } = await q.select('id');
    if (!error && to === 'approved') await supabase.from('social_plans').update({ status: 'approved' }).eq('id', plan.id);
    setBusy(false); setConfirm(null);
    if (error) { say('לא עודכן: ' + error.message, 'error'); return; }
    say(`${data?.length || 0} פרסומים סומנו: ${STATUS_LABEL[to]}`);
    reload();
  };

  const scheduled = approvedAll.filter(assetReady);
  const autoN = scheduled.filter(p => p.channel === 'instagram' || p.channel === 'linkedin').length;
  const packN = scheduled.length - autoN;

  let content;
  if (err) content = <p className="hub-err">{err}</p>;
  else if (plan === undefined) content = <div className="hub-skel" />;
  else if (!plan) {
    content = (
      <div className="sp-empty">
        <p>עוד אין תוכנית ל{monthName(month)}.</p>
        <button type="button" className="hub-act hub-act-main sp-big" disabled={busy} onClick={requestBuild}>בנה תוכנית ל{monthName(month)}</button>
      </div>
    );
  } else if (plan.status === 'requested' || plan.status === 'building') {
    const steps = Array.isArray(plan.progress) && plan.progress.length ? plan.progress : DEFAULT_STEPS;
    const cur = steps.findIndex(s => !s.done);
    content = (
      <div className="sp-progress">
        <h2>בונה את התוכנית ל{monthName(month)}</h2>
        <ol>
          {steps.map((s, i) => (
            <li key={s.key || i} data-state={s.done ? 'done' : i === cur && plan.status === 'building' ? 'now' : 'wait'}>
              <span className="sp-step-mark" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
              <span>{s.label || s.step || DEFAULT_STEPS[i]?.label}</span>
              <span className="sp-visually-hidden">{s.done ? ' (בוצע)' : i === cur && plan.status === 'building' ? ' (עכשיו)' : ' (ממתין)'}</span>
            </li>
          ))}
        </ol>
        <p className="sp-progress-note" role="status">
          {plan.status === 'requested'
            ? 'הבקשה נשלחה. Claude בונה את התוכנית בסבב הבא במרכז, ואפשר לסגור את המסך. התוכנית תופיע כאן.'
            : 'Claude באמצע הבנייה. המסך מתעדכן לבד.'}
        </p>
      </div>
    );
  } else {
    const shabbatPosts = posts.filter(p => monthDays(month).find(d => d.iso === p.date)?.shabbat && p.status !== 'skipped');
    content = <>
      {plan.summary && <p className="sp-summary">{plan.summary}</p>}
      <Goals goals={plan.goals} />

      <div className="sp-bar">
        <p className="sp-counts">
          {posts.length} פרסומים · {Object.entries(STATUS_LABEL).filter(([k]) => counts[k]).map(([k, l]) => `${counts[k]} ${l}`).join(' · ')}
          {autoAll.length > 0 && ` · ועוד ${autoAll.length} שגרות קבועות`}
        </p>
        <div className="sp-bar-actions">
          <button type="button" className="hub-act" disabled={busy || !drafts} onClick={() => setConfirm('approve')}>אשר הכול{drafts ? ` (${drafts})` : ''}</button>
          <button type="button" className="hub-act hub-act-main" disabled={busy || !approved} onClick={() => setConfirm('schedule')}>תזמן את מה שמוכן{approved ? ` (${approved})` : ''}</button>
        </div>
      </div>

      {shabbatPosts.length > 0 && <p className="hub-err">{shabbatPosts.length} פרסומים נפלו על שבת. צריך להזיז או לדלג.</p>}

      <div className="admin-tabs sp-view" role="tablist" aria-label="תצוגה">
        {[['approvals', 'אישורים'], ['gantt', 'גאנט'], ['list', 'רשימה לפי תאריך']].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} className="admin-tab" data-active={view === k} onClick={() => pickView(k)}>
            {l}{k === 'approvals' && drafts + reviewN > 0 && <span className="adm-count" aria-label={`${drafts + reviewN} מחכים לאישור`}>{drafts + reviewN}</span>}
          </button>
        ))}
      </div>

      {view !== 'approvals' && autoAll.length > 0 && (
        <div className="sp-filters" role="group" aria-label="שגרות קבועות">
          <button type="button" className="sp-filter" aria-pressed={showAuto} onClick={() => setShowAuto(v => !v)}>שגרות קבועות <span className="sp-ap-n">({autoAll.length})</span></button>
        </div>
      )}

      {view === 'approvals'
        ? <ApprovalsView posts={allPosts} campaigns={campaigns} onStatus={quickStatus} onOpen={(p) => setOpenId(p.id)} onAssetApprove={approveAsset} onAssetReturn={setReturning} />
        : view === 'gantt'
          ? <Gantt month={month} campaigns={campaigns} posts={calPosts} onOpen={(p) => setOpenId(p.id)} today={today} />
          : <ListView posts={calPosts} onOpen={(p) => setOpenId(p.id)} />}

      <ul className="sp-legend" aria-label="מקרא">
        {['draft', 'approved', 'scheduled', 'published', 'reminded', 'failed', 'skipped'].map(s => (
          <li key={s}><span className="sp-chip sp-chip-key" data-st={s} aria-hidden="true" />{STATUS_LABEL[s]}</li>
        ))}
        <li><span className="sp-chip-as sp-as-key" data-as="needed" aria-hidden="true">חסר נכס</span>נכס חסר או הוחזר</li>
        {autoAll.length > 0 && <li><span className="sp-auto-tag" aria-hidden="true">קבוע</span>שגרה קבועה, יוצאת מהצינור שלה</li>}
        <li><span className="sp-shade-key" aria-hidden="true" />שבת, לא מפרסמים</li>
      </ul>
    </>;
  }

  return (
    <div className="sp">
      <div className="sp-month" role="group" aria-label="חודש">
        <button type="button" className="hub-act" onClick={() => setMonth(m => shiftMonth(m, -1))} aria-label="החודש הקודם">→</button>
        <h2 aria-live="polite">{monthName(month)}</h2>
        <button type="button" className="hub-act" onClick={() => setMonth(m => shiftMonth(m, 1))} aria-label="החודש הבא">←</button>
        {plan && <span className="sp-plan-st">{{ requested: 'נשלחה בקשה', building: 'בבנייה', ready: 'מוכנה לאישור', approved: 'אושרה' }[plan.status]}</span>}
      </div>

      {content}

      <PostPanel post={openPost} campaign={openCampaign} onClose={() => setOpenId(null)} onSave={savePost} onAssetApprove={approveAsset} onAssetReturn={setReturning} />
      <ReturnDialog post={returning} onSubmit={returnAsset} onCancel={() => setReturning(null)} />

      <Confirm open={confirm === 'approve'} title={`לאשר ${drafts} טיוטות?`} okLabel={`אשר ${drafts}`}
        onOk={() => bulk('draft', 'approved')} onCancel={() => setConfirm(null)}>
        <p>כל הטיוטות ב{monthName(month)} יעברו ל"אושר". שום דבר לא מתפרסם עד "תזמן את מה שמוכן".</p>
      </Confirm>
      <Confirm open={confirm === 'schedule'} title={`לתזמן ${approved} פרסומים?`} okLabel={`תזמן ${approved}`}
        onOk={() => bulk('approved', 'scheduled')} onCancel={() => setConfirm(null)}>
        {autoN > 0 && <p><b>{autoN}</b> באינסטגרם ובלינקדאין יתפרסמו אוטומטית בשעה שלהם.</p>}
        {skippedN > 0 && <p className="hub-err"><b>{skippedN}</b> לא יתוזמנו כי הנכס שלהם עוד לא אושר. הם נשארים "אושר" עד שהנכס יאושר.</p>}
        {packN > 0 && <p><b>{packN}</b> של סטטוס וקבוצה יגיעו אליך בשעה שלהם ל"הודעה לעצמי" בוואטסאפ, כחבילה מוכנה לפרסום.</p>}
        <p>אחרי התזמון אי אפשר לערוך טקסט בלי להחזיר לטיוטה.</p>
      </Confirm>
    </div>
  );
}
