#!/usr/bin/env node
// The stand-in for Claude Code behind the pictures in the README and on the site (showcase.mjs): the CLI surface
// Rumpus uses, with a few written jobs at a pace a person can follow. No model, no account. Its edits are real
// edits in the example project, so the card's changes and diffs are the app's own.
import { closeSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args[0] === '--version') {
  console.log('9.9.9 (Claude Code)');
  process.exit(0);
}
if (args[0] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro' }));
  process.exit(0);
}

const here = dirname(fileURLToPath(import.meta.url));
const tr = process.env.SHOWCASE_LANG === 'tr';
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const resume = args.indexOf('--resume');
const session = resume >= 0 ? args[resume + 1] : `show-${Date.now()}`;
const waiting = new Map();
const queue = [];
let busy = false;
let started = false;
let n = 0;

const block = (content) => out({ type: 'assistant', message: { content: [content] } });
const say = (text) => block({ type: 'text', text });
async function tool(name, input, result, ms, apply) {
  const id = `t${++n}`;
  block({ type: 'tool_use', id, name, input });
  await sleep(ms);
  apply?.();
  out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: result }] } });
}
const read = (file, ms = 800) => tool('Read', { file_path: join(process.cwd(), file) }, readFileSync(file, 'utf8'), ms);
const bash = (command, result, ms = 1100) => tool('Bash', { command }, result, ms);
const edit = (file, from, to, ms = 800) =>
  tool('Edit', { file_path: join(process.cwd(), file), old_string: from, new_string: to }, 'ok', ms, () =>
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(from, () => to),
    ),
  );

async function end(text, usage, cost) {
  for (const part of text.match(/[\s\S]{1,12}/g) ?? []) {
    out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: part } } });
    await sleep(30);
  }
  say(text);
  out({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: text,
    total_cost_usd: cost,
    usage,
    queued_turn_count: queue.length,
  });
}

const FROM = '  refresh(token);\n  return read(token);';
const TO = '  await refresh(token);\n  return read(token);';

/** The first contestant of a race to get here takes the first solution. */
function firstHere() {
  try {
    closeSync(openSync(join(here, 'race-first'), 'wx'));
    return true;
  } catch {
    return false;
  }
}

async function job(text) {
  if (!started) out({ type: 'system', subtype: 'init', session_id: session, tools: ['Read', 'Bash', 'Edit'] });
  started = true;
  const usage = { input_tokens: 2100, cache_creation_input_tokens: 0, cache_read_input_tokens: 18_000 };
  for (const [rateLimitType, utilization] of [
    ['five_hour', 0.37],
    ['seven_day', 0.18],
  ]) {
    const resetsAt = Math.floor(Date.now() / 1000) + 9000;
    out({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType, utilization, resetsAt } });
  }
  out({ type: 'stream_event', event: { type: 'message_start', message: { usage } } });

  if (/push|gönder/i.test(text)) {
    await bash('npm test', '14 passed');
    const id = `t${++n}`;
    const input = { command: 'git push origin main' };
    block({ type: 'tool_use', id, name: 'Bash', input });
    out({
      type: 'control_request',
      request_id: id,
      request: { subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: id, description: 'Push the fix' },
    });
    const allowed = await new Promise((resolve) => waiting.set(id, resolve));
    out({
      type: 'user',
      message: {
        content: [{ type: 'tool_result', tool_use_id: id, content: allowed ? 'ok' : 'denied', is_error: !allowed }],
      },
    });
    await end(allowed ? 'Pushed.' : 'Not pushed.', { ...usage, output_tokens: 90 }, 0.008);
    return;
  }
  if (/parser|ayrıştırıcı/i.test(text)) {
    const first = firstHere();
    await read('src/date.js', first ? 700 : 1000);
    const body = first
      ? "export function parseDate(text) {\n  const [y, m, d] = text.split('-').map(Number);\n  return { y, m, d };\n}\n"
      : "export function parseDate(text) {\n  const parts = text.split('-');\n  if (parts.length !== 3) throw new Error('date');\n  const [y, m, d] = parts.map(Number);\n  if (m > 12 || d > 31) throw new Error('date');\n  return { y, m, d };\n}\n";
    await tool('Write', { file_path: join(process.cwd(), 'src/date.js') }, 'ok', 600, () =>
      writeFileSync('src/date.js', body),
    );
    await bash('npm test', '14 passed', first ? 900 : 2300);
    const answers = tr
      ? [
          'Ayraçtan böldüm, üç satır. Hatalı tarih denetlenmiyor.',
          'Ayraçtan böldüm, sonra ay ve gün sınırını denetledim.',
        ]
      : [
          'Splits on the dash, three lines. Bad dates are not checked.',
          'Splits on the dash, then checks the month and the day.',
        ];
    await end(answers[first ? 0 : 1], { ...usage, output_tokens: first ? 280 : 460 }, first ? 0.011 : 0.019);
    return;
  }
  await read('test/session.test.js');
  await read('src/session.js');
  await bash('npm test', '13 passed, 1 failed: session survives a restart', 1500);
  await edit('src/session.js', FROM, TO);
  await bash('npm test', '14 passed', 1500);
  await end(
    tr
      ? 'Test, token yenilemesi bitmeden oturumu okuyordu. `restore()` artık yenilemeyi bekliyor; **14 test geçiyor**.'
      : 'The test read the session before the token refresh had finished. `restore()` waits for it now; **14 tests pass**.',
    { ...usage, output_tokens: 640 },
    0.031,
  );
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.type === 'control_request' && msg.request?.subtype === 'initialize') {
    out({
      type: 'control_response',
      response: { subtype: 'success', request_id: msg.request_id, response: { models: [] } },
    });
    return;
  }
  if (msg.type === 'control_response') {
    waiting.get(msg.response?.request_id)?.(msg.response?.response?.behavior === 'allow');
    return;
  }
  if (msg.type !== 'user') return;
  queue.push(msg.message.content.map((b) => b.text ?? '').join(''));
  if (!busy) void run();
});

async function run() {
  busy = true;
  // The request is the last line of the message: the channel's history stands before it, a race's own note after it.
  const asked = (text) =>
    text
      .split('\n')
      .filter((l) => l.trim() && !l.startsWith('['))
      .pop() ?? '';
  while (queue.length > 0) await job(asked(queue.shift()));
  busy = false;
}
