// Local stand in for the Vercel functions: node scripts/dev-api.js  (port 8787)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

for (const f of ['.env.local', '.env']) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PORT = Number(process.env.PORT || 8787);
http.createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  const file = path.resolve('api', `${name}.js`);
  if (!/^[a-z-]+$/.test(name) || !fs.existsSync(file)) {
    res.statusCode = 404;
    return res.end('not found');
  }
  try {
    const mod = await import(pathToFileURL(file).href);
    await mod.default(req, res);
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    res.end('error');
  }
}).listen(PORT, () => console.log(`Lango API on http://localhost:${PORT}`));
