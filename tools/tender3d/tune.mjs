// כיול מהיר: צילום של אב-הטיפוס בכמה וריאציות פרמטרים באותה נקודת גלילה
// node tune.mjs <outdir> <p> <variant1> <variant2> ...
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [out, p, ...vars] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const pg = await b.newPage();
await pg.setViewport({ width: 1440, height: 900 });
for (const [i, v] of vars.entries()) {
  await pg.goto('http://localhost:5173/s/maitzim/tender3d.html?mode=3d&' + v, { waitUntil: 'load' });
  await pg.evaluate(p => { const ts = document.getElementById('tscroll'), top = ts.getBoundingClientRect().top + scrollY; window.scrollTo({ top: top + p * (ts.offsetHeight - innerHeight), behavior: 'instant' }) }, +p);
  await pg.waitForFunction(() => window.__t3 && window.__t3.ttfi, { timeout: 30000 });
  await new Promise(r => setTimeout(r, 1500));
  await pg.screenshot({ path: `${out}/v${i}.png` });
  console.log(i, v);
}
await b.close();
