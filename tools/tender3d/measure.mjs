// מדידה והשוואה: הדף החי (רצף פריימים) מול אב-הטיפוס בתלת-ממד
// live = הדף החי לפני המעבר (רצף פריימים, קנבס דו-ממדי) · page = הדף החי אחרי המעבר לתלת-ממד · 3d = אב-הטיפוס
// node measure.mjs <live|3d> <desktop|mobile> <outdir> [extra query]
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [which, dev, out, extra = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const MOB = dev === 'mobile';
const url = 'http://localhost:5173/s/maitzim/' + (which === '3d' ? 'tender3d.html' : 'index.html') + (extra ? '?' + extra : '');
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader=false', '--disable-frame-rate-limit=false'] });
const pg = await b.newPage();
await pg.setViewport(MOB ? { width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1440, height: 900, deviceScaleFactor: 1 });
if (MOB) await pg.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36');
const cdp = await pg.createCDPSession();
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
const reqs = new Map(); const bytes = [];
cdp.on('Network.responseReceived', e => reqs.set(e.requestId, e.response.url));
cdp.on('Network.loadingFinished', e => bytes.push([reqs.get(e.requestId) || '', e.encodedDataLength]));
// הגעה ישר לתחילת הסקשן, ומדידת הזמן עד שמופיעה תמונה בקנבס
await pg.evaluateOnNewDocument((live) => {
  window.__first = 0;
  document.addEventListener('DOMContentLoaded', () => {
    const go = () => { const ts = document.getElementById('tscroll'); if (ts) window.scrollTo({ top: ts.getBoundingClientRect().top + scrollY + 2, behavior: 'instant' }) };
    go(); setTimeout(go, 50);
    if (live) {
      const cv = document.getElementById('tcv'), cx = cv.getContext('2d');
      const poll = () => { try { if (cv.width && cx.getImageData(0, 0, cv.width, cv.height).data.some((v, i) => i % 4 === 3 && v > 0)) { window.__first = performance.now(); return } } catch (e) {} setTimeout(poll, 20) };
      poll();
    }
  });
}, which === 'live');
const t0 = Date.now();
await pg.goto(url, { waitUntil: 'load' });
await pg.waitForFunction(() => window.__first || (window.__t3 && (window.__t3.ttfi || window.__t3.reason)), { timeout: 30000 });
await new Promise(r => setTimeout(r, 4000)); // שאר הפריימים / הטקסטורות
const info = await pg.evaluate(() => {
  const c = document.createElement('canvas').getContext('webgl'); const d = c && c.getExtension('WEBGL_debug_renderer_info');
  return { gpu: d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'none', first: Math.round(window.__first || (window.__t3 && window.__t3.ttfi) || 0), t3: window.__t3 || null,
    hscroll: document.documentElement.scrollWidth > innerWidth, sw: document.documentElement.scrollWidth, iw: innerWidth };
});

async function goP(p, wait) {
  await pg.evaluate(p => { const ts = document.getElementById('tscroll'), top = ts.getBoundingClientRect().top + scrollY; window.scrollTo({ top: top + p * (ts.offsetHeight - innerHeight), behavior: 'instant' }) }, p);
  await new Promise(r => setTimeout(r, wait));
}
for (const [n, p, w] of [['start', 0.0, 1500], ['mid', 0.5, 1500], ['end', 1.0, 9000]]) {
  await goP(p, w);
  await pg.screenshot({ path: `${out}/${which}_${dev}_${n}.png` });
}
// FPS: גלילה רציפה לאורך כל הסקשן (8 שניות) + תנועת עכבר במחשב, ספירת זמני פריים
await goP(0, 800);
const perf = await pg.evaluate(async (mob) => new Promise(res => {
  const ts = document.getElementById('tscroll'), top = ts.getBoundingClientRect().top + scrollY, len = ts.offsetHeight - innerHeight;
  const d = [], D = 8000; let t0 = 0, last = 0;
  const step = now => {
    if (!t0) t0 = last = now; else { d.push(now - last); last = now }
    const t = (now - t0) / D, e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    window.scrollTo({ top: top + Math.min(1, e) * len, behavior: 'instant' });
    if (!mob) window.dispatchEvent(new PointerEvent('pointermove', { clientX: innerWidth * (.5 + .45 * Math.sin(now / 700)), clientY: innerHeight * (.5 + .4 * Math.cos(now / 900)) }));
    if (t < 1) requestAnimationFrame(step); else {
      const s = d.slice().sort((a, b) => a - b);
      res({ frames: d.length, fps: Math.round(1000 * d.length / d.reduce((a, b) => a + b, 0)), p95: +s[Math.floor(s.length * .95)].toFixed(1), max: +s[s.length - 1].toFixed(1), over33: d.filter(x => x > 33.4).length, over50: d.filter(x => x > 50).length });
    }
  };
  requestAnimationFrame(step);
}), MOB);
const tender = bytes.filter(([u]) => /img\/tender\/|\/t3d\//.test(u));
const res = { which, dev, url, ...info, perf, wallMs: Date.now() - t0,
  tenderReqs: tender.length, tenderBytes: tender.reduce((a, [, n]) => a + n, 0), allBytes: bytes.reduce((a, [, n]) => a + n, 0) };
fs.writeFileSync(`${out}/${which}_${dev}.json`, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
await b.close();
