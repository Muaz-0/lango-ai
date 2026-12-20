// Cover pictures: the end card, with the middle left free for the play button.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, 'stage'); const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(fs.readFileSync(p)); }).listen(0);
(async () => {
  const b = await chromium.launch();
  for (const [layout, W, H, pos] of [['v', 1080, 1920, { logo: 180, title: 390, sub: 1290 }], ['w', 1920, 1080, { logo: 50, title: 175, sub: 760 }]]) {
    const page = await b.newPage({ viewport: { width: W, height: H } });
    await page.goto(`http://localhost:${srv.address().port}/index.html?layout=${layout}`);
    await page.evaluate(() => window.renderAt(59.95));
    await page.evaluate((pos) => { const $ = (i) => document.getElementById(i); $('logo').style.top = pos.logo + 'px'; $('endtitle').style.top = pos.title + 'px'; $('endsub').style.top = pos.sub + 'px'; }, pos);
    await page.screenshot({ path: path.join(__dirname, 'out', `poster-${layout}.jpg`), type: 'jpeg', quality: 84 });
    await page.close();
  }
  await b.close(); srv.close();
})();
