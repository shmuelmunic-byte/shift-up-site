import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';

/* 30.12: internal documents (call prep, outputs waiting for approval) are self-contained HTML made by
   md_to_html.py. They run in a sandboxed frame with its own origin, so nothing inside a document can
   reach the admin session. The frame has no storage of its own: ticks and notes arrive by message and
   are kept here, in this browser, under the document's id. */
const BUCKETS = ['hub-prep', 'hub-files'];
const MARK = '<!--shiftup-internal-doc-->';
const KEY_RE = /^idoc:[0-9a-f]{12}$/;

export default function DocPage() {
  const [params] = useSearchParams();
  const bucket = params.get('b'), key = params.get('k');
  const frame = useRef(null);
  const [html, setHtml] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      if (!BUCKETS.includes(bucket) || !/^[\w-]+\.html$/.test(key || '')) { setErr('הקישור לא תקין'); return; }
      const { data, error } = await supabase.storage.from(bucket).download(key);
      const text = error || !data ? '' : await data.text();
      if (!live) return;
      if (!text.slice(0, 200).includes(MARK)) { setErr('המסמך לא נמצא. כנראה יש גרסה חדשה יותר, לפתוח שוב מהמסך'); return; }
      document.title = 'מסמך פנימי'; // generic on purpose: the tab title reaches the analytics tags
      setHtml(text);
    })();
    return () => { live = false; };
  }, [bucket, key]);

  useEffect(() => {
    const onMsg = (e) => {
      const w = frame.current?.contentWindow, m = e.data;
      if (!w || e.source !== w || !KEY_RE.test(m?.idoc || '')) return;
      try {
        if (m.ready) w.postMessage({ idocLoad: m.idoc, state: JSON.parse(localStorage.getItem(m.idoc) || '{}') }, '*');
        else if (m.save && typeof m.save === 'object') localStorage.setItem(m.idoc, JSON.stringify(m.save).slice(0, 200000));
      } catch { /* private mode or full storage: the document still works, only without memory */ }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  return (
    <div dir="rtl" style={{ position: 'fixed', inset: 0, zIndex: 2147483000, background: '#f6f7f4', color: '#0d1418' }}>
      {html ? (
        <iframe ref={frame} title="מסמך" srcDoc={html} allow="clipboard-write"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-to-custom-protocols"
          style={{ width: '100%', height: '100%', border: 0, display: 'block' }} />
      ) : (
        <p role="status" style={{ padding: 24, fontSize: 18 }}>{err || 'פותח…'} {err && <a href="/admin" style={{ color: '#6a4fb5' }}>חזרה למסך</a>}</p>
      )}
    </div>
  );
}
