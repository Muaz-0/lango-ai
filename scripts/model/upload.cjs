// The purchased Santa model is licensed for use in the app, not for publishing as a file, so it is not in
// this repository. This script (run by whoever holds the file) does two things:
//   node scripts/model/upload.cjs manifest <santa.glb>          writes the fingerprints the server accepts
//   node scripts/model/upload.cjs send <santa.glb> <site url>   stores the file in the site's key-value store
// The server (api/_lib/santaModelRoute.js, reached through api/health.js) only accepts pieces whose fingerprint is in the manifest, so nothing else
// can ever be stored through it, and no password is needed.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PART = 600 * 1024;
const [cmd, file, site] = process.argv.slice(2);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const data = fs.readFileSync(file);
const parts = []; for (let i = 0; i < data.length; i += PART) parts.push(data.subarray(i, i + PART));
if (cmd === 'manifest') {
  const m = { bytes: data.length, sha256: sha(data), parts: parts.map(sha) };
  fs.writeFileSync(path.join(__dirname, '../../api/_lib/santaModel.js'), `// Written by scripts/model/upload.cjs: the fingerprints of the Santa model the server accepts and serves.\nexport const MANIFEST = ${JSON.stringify(m, null, 2)};\n`);
  fs.writeFileSync(path.join(__dirname, '../../src/lib/santa3d/modelVersion.ts'), `// Written by scripts/model/upload.cjs: the fingerprint of the Santa model the server may serve.\nexport const SANTA_MODEL_VERSION = '${m.sha256.slice(0, 12)}';\n`);
  console.log('manifest written:', m.bytes, 'bytes,', parts.length, 'parts');
} else if (cmd === 'send') {
  (async () => {
    for (const [i, p] of parts.entries()) {
      const r = await fetch(site.replace(/\/$/, '') + '/api/health?asset=santa', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ part: i, data: p.toString('base64') }) });
      console.log('part', i, r.status, (await r.text()).slice(0, 120));
      if (!r.ok) process.exit(1);
    }
    const g = await fetch(site.replace(/\/$/, '') + '/api/health?asset=santa&v=' + sha(data).slice(0, 12));
    const b = Buffer.from(await g.arrayBuffer());
    console.log('read back:', g.status, b.length, 'bytes', sha(b) === sha(data) ? 'identical' : 'DIFFERENT');
  })();
} else { console.log('usage: manifest <file> | send <file> <site>'); }
