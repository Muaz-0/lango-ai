// Cover pictures: the end card, with the middle left free for the play button.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, 'stage'); const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(fs.readFileSync(p)); }).listen(0);
(async () => {
  const b = await chromium.launch();
  for (const [layout, W, H, pos] of [['v', 1080, 1920, { logo: 300, endname: 500, slogan: 1290 }], ['w', 1920, 1080, { logo: 90, endname: 235, slogan: 720 }]]) {
    const page = await b.newPage({ viewport: { width: W, height: H } });
    await page.goto(`http://localhost:${srv.address().port}/index.html?layout=${layout}`);
    await page.evaluate(() => window.renderAt(59.95));
    await page.evaluate((pos) => { for (const id in pos) document.getElementById(id).style.top = pos[id] + 'px'; }, pos);
    await page.screenshot({ path: path.join(__dirname, 'out', `poster-${layout}.jpg`), type: 'jpeg', quality: 84 });
    await page.close();
  }
  await b.close(); srv.close();
})();
