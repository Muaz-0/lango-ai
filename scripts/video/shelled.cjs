// Minimal client for the app's existing voice provider (Shelled Voice Studio, MCP over HTTP, no key). Uses curl (proxy aware).
const { execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const URL0 = 'https://app.shelled.ai/api/voice-studio/mcp';
let id = 1;
function rpc(method, params, notify = false, ms = 90) {
  const body = path.join(__dirname, `.req-${process.pid}.json`);
  fs.writeFileSync(body, JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: id++ }) }));
  const text = execFileSync('curl', ['-s', '-m', String(ms), '-X', 'POST', URL0, '-H', 'content-type: application/json', '-H', 'accept: application/json, text/event-stream', '--data-binary', '@' + body], { maxBuffer: 1 << 28 }).toString();
  fs.unlinkSync(body);
  if (notify || !text) return null;
  const line = text.trim().startsWith('{') ? text : (text.match(/^data: (.*)$/m) || [])[1];
  const msg = line ? JSON.parse(line) : null;
  if (!msg) throw new Error('no answer: ' + text.slice(0, 200));
  if (msg.error) throw new Error('rpc: ' + JSON.stringify(msg.error).slice(0, 400));
  return msg.result;
}
module.exports = { rpc, call: (name, args, ms) => rpc('tools/call', { name, arguments: args }, false, ms) };
if (require.main === module) {
  const t = rpc('tools/list', {});
  for (const tool of t.tools) console.log('TOOL', tool.name, '\n ', (tool.description || '').slice(0, 900).replace(/\n/g, '\n  '), '\n  SCHEMA', JSON.stringify(tool.inputSchema).slice(0, 2500));
}
