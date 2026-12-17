const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const url = 'file:///C:/dev/shift-up-site/docs/admin-redesign/mockup.html';
  for (const [n, w, h] of [['desktop', 1440, 1000], ['phone', 375, 812]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await p.goto(url); await p.waitForTimeout(1200);
    await p.screenshot({ path: `mockup-${n}.png`, fullPage: n === 'phone' });
  }
  await b.close();
})();
