// A stand-in for `agy acp` (JSON-RPC lines over stdio), shaped after what agy 1.6.1 sent. What a prompt says decides
// what happens; every message it receives is appended to the file in FAKE_AGY_LOG.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

if (process.argv[2] === 'usage') {
  const bucket = {
    id: 'gemini-weekly',
    window: 'weekly',
    remaining_fraction: 0.75,
    reset_time: '2026-12-28T10:29:27Z',
  };
  const data = { groups: [{ name: 'Gemini Models', buckets: [bucket] }] };
  console.log(JSON.stringify({ status: 'SUCCESS', command: { name: 'usage', data } }));
  process.exit(0);
}

const cwd = process.cwd();
const log = (o) => process.env.FAKE_AGY_LOG && appendFileSync(process.env.FAKE_AGY_LOG, `${JSON.stringify(o)}\n`);
log({ argv: process.argv.slice(2) });
const send = (o) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`);
const update = (u) => send({ method: 'session/update', params: { sessionId: 's1', update: u } });
const say = (messageId, text) =>
  update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text }, messageId });
const usage = (inputTokens, outputTokens, cachedReadTokens = 0) => ({ inputTokens, outputTokens, cachedReadTokens });
const spent = (u) => update({ sessionUpdate: 'usage_update', used: 1, _meta: { antigravity: { turnUsage: u } } });
const end = (id, u = usage(10, 2)) => send({ id, result: { stopReason: 'end_turn', usage: u } });

const CALLS = {
  read: { name: 'read_file', kind: 'read', rawInput: { Path: `${cwd}/a.txt` }, title: 'File a.txt' },
  write: { name: 'write_file', kind: 'edit', rawInput: { Path: `${cwd}/b.txt`, Content: 'hi' }, title: 'File b.txt' },
  plan: {
    name: 'write_file',
    kind: 'edit',
    rawInput: { Path: '/data/brain/plan.md', Content: 'plan', ArtifactMetadata: {} },
    title: 'File plan.md',
  },
  command: { name: 'run_command', kind: 'execute', rawInput: { CommandLine: 'echo hello\necho two' }, title: 'echo' },
  own: {
    name: 'call_mcp_tool',
    kind: 'execute',
    rawInput: { ServerName: 'rumpus', ToolName: 'add_card', Arguments: {} },
    title: 'MCP Tool add_card',
  },
  other: {
    name: 'call_mcp_tool',
    kind: 'execute',
    rawInput: { ServerName: 'studio', ToolName: 'run', Arguments: {} },
    title: 'MCP Tool run',
  },
};

let calls = 0;
let asks = 0;
let held;
const pending = new Map();
const start = (what) => {
  const call = { toolCallId: `call_${++calls}`, ...CALLS[what] };
  update({ sessionUpdate: 'tool_call', ...call, status: 'in_progress' });
  return call;
};
const finish = (call, ok, text = '') =>
  update({
    sessionUpdate: 'tool_call_update',
    ...call,
    status: ok ? 'completed' : 'failed',
    content: [{ type: 'content', content: { type: 'text', text } }],
  });
const ask = (call) =>
  new Promise((done) => {
    const id = String(++asks);
    pending.set(id, done);
    send({
      id,
      method: 'session/request_permission',
      params: {
        sessionId: 's1',
        toolCall: { ...call, status: 'pending' },
        options: [
          { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
          { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
        ],
      },
    });
  });

async function prompt(id, text) {
  if (held !== undefined) {
    // A message during a turn: the earlier prompt is answered at once, the work goes on under this one.
    end(held, usage(5, 1));
    held = undefined;
    say('m2', '\n\nDONE ');
    say('m2', 'PINEAPPLE');
    return end(id, usage(7, 3, 20));
  }
  if (text.includes('That call was refused') || text.includes('A person denied that call')) {
    say('after', 'It was not done.');
    return end(id, usage(1, 1));
  }
  if (text.includes('HOLD')) {
    held = id;
    return say('m1', 'Working on it.');
  }
  if (text.includes('QUOTA'))
    return send({ id, error: { code: -32603, message: 'RESOURCE_EXHAUSTED: weekly quota reached' } });
  if (text.includes('EXIT')) return process.exit(3);
  const what = /ASK (\w+)/.exec(text)?.[1];
  if (what) {
    const call = start(what);
    const allowed = await ask(call);
    finish(call, allowed, allowed ? 'ok' : 'user denied permission');
    // A refused call ends the turn without a word.
    if (allowed) say('m1', 'Did it.');
    return end(id);
  }
  const unasked = /UNASKED (\w+)/.exec(text)?.[1];
  if (unasked) {
    finish(start(unasked), true, 'ok');
    say('m1', 'Did it.');
    return end(id);
  }
  spent(usage(100, 10));
  finish(start('read'), true, 'the fruit is mango');
  spent(usage(130, 14, 90));
  say('m1', 'The fruit ');
  say('m1', 'is mango.\n');
  end(id, usage(130, 14, 90));
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  log(m);
  if (!m.method) {
    pending.get(m.id)?.(m.result?.outcome?.optionId === 'allow');
    pending.delete(m.id);
    return;
  }
  const login = process.env.FAKE_AGY_SIGNED_OUT;
  switch (m.method) {
    case 'initialize':
      return send({
        id: m.id,
        result: {
          protocolVersion: 1,
          agentCapabilities: process.env.FAKE_AGY_OLD
            ? {}
            : { _meta: { antigravity: { systemPrompt: { append: true } } } },
        },
      });
    case 'session/new':
      if (login) return send({ id: m.id, error: { code: -32000, message: 'Authentication required' } });
      return send({ id: m.id, result: { sessionId: 's1' } });
    case 'session/resume':
      if (m.params.sessionId === 'gone')
        return send({ id: m.id, error: { code: -32603, message: 'Failed to read session gone' } });
      return send({ id: m.id, result: {} });
    case 'session/set_model':
      if (m.params.modelId === 'nope') return send({ id: m.id, error: { code: -32602, message: 'unknown model' } });
      return send({ id: m.id, result: {} });
    case 'session/set_mode':
      return send({ id: m.id, result: {} });
    case 'session/prompt':
      return void prompt(m.id, m.params.prompt[0].text);
  }
});
