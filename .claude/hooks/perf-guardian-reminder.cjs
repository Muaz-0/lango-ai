#!/usr/bin/env node
// PostToolUse hook: the first time app or server code is edited in a session, remind Claude that the
// Mobile Performance Guardian must review the change before the work is called done. Never blocks.
const fs = require('fs');
const os = require('os');
const path = require('path');

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  try {
    const input = JSON.parse(raw || '{}');
    const file = String((input.tool_input && input.tool_input.file_path) || (input.tool_response && input.tool_response.filePath) || '');
    const rel = file.replace(/\\/g, '/');
    if (!/(^|\/)(src|api)\/.+\.(tsx?|jsx?|cjs|mjs)$/.test(rel)) return;
    const mark = path.join(os.tmpdir(), `lango-perf-guardian-${String(input.session_id || 'session').replace(/[^\w-]/g, '')}`);
    if (fs.existsSync(mark)) return;
    fs.writeFileSync(mark, '1');
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext:
          'Lango AI rule: app or server code was edited. Before reporting this work as done, run the ' +
          'mobile-performance-guardian subagent on the full diff, fix its confirmed findings, and re-run ' +
          'the checks in docs/MOBILE_PERFORMANCE.md. Do not report numbers that were not measured.',
      },
    }));
  } catch {
    // A reminder must never get in the way of the edit.
  }
});
