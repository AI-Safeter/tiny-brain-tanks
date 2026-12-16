// Renders the three cover images. Run: node promo/make-covers.js
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  for (const [w, h, name] of [[1920, 1080, 'cover-landscape'], [800, 1200, 'cover-portrait'], [800, 800, 'cover-square']]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await p.goto('file://' + path.join(__dirname, 'cover.html') + `?w=${w}&h=${h}`);
    await p.waitForFunction(() => document.title === 'ready');
    await p.screenshot({ path: path.join(__dirname, name + '.png'), clip: { x: 0, y: 0, width: w, height: h } });
    await p.close();
  }
  await b.close();
})();
