// Renders the stage frame by frame: node render.cjs v|w [from] [to] [stills]
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const [layout = 'v', a = '0', b = '61', mode = ''] = process.argv.slice(2);
const ROOT = path.join(__dirname, 'stage'); const FPS = 30;
const [W, H] = layout === 'v' ? [1080, 1920] : [1920, 1080];
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'max-age=3600' }); r.end(fs.readFileSync(p)); }).listen(0);
(async () => {
  const port = srv.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.goto(`http://localhost:${port}/index.html?layout=${layout}`);
  await page.evaluate(() => window.renderAt(0));
  if (mode === 'stills') {
    const times = a.split(',').map(Number); fs.mkdirSync(path.join(__dirname, 'out', 'stills'), { recursive: true });
    for (const t of times) { await page.evaluate((t) => window.renderAt(t), t); await page.screenshot({ path: path.join(__dirname, 'out', 'stills', `${layout}-${String(t).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 80 }); }
    console.log('stills', times.length, 'errors', errs.slice(0, 3));
  } else {
    const out = path.join(__dirname, 'out', process.env.OUT || `video-${layout}.mp4`);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-vf', 'scale=in_range=pc:out_range=tv', '-color_range', 'tv', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n0 = Math.round(+a * FPS), n1 = Math.round(+b * FPS); const t0 = Date.now();
    for (let i = n0; i < n1; i++) {
      await page.evaluate((t) => window.renderAt(t), i / FPS);
      const buf = await page.screenshot({ type: 'jpeg', quality: 96 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (i % 300 === 0) console.log(layout, 'frame', i, 'of', n1, Math.round((Date.now() - t0) / 1000) + 's');
    }
    ff.stdin.end(); await new Promise((r) => ff.on('close', r));
    console.log(layout, 'done', n1 - n0, 'frames in', Math.round((Date.now() - t0) / 1000) + 's', 'errors', errs.slice(0, 3));
  }
  await browser.close(); srv.close();
})().catch((e) => { console.log('FAILED', e.message); process.exit(1); });
