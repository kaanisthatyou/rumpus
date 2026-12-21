import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AgentMode } from '@rumpus/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAntigravityAuth } from '../src/agents.js';
import { brokeReadOnly, openAntigravity, parseAntigravityQuota, readCall } from '../src/drivers/antigravity.js';
import type { AgentSession, DriverEvent, SessionOptions } from '../src/drivers/types.js';
import { parseAntigravityModels } from '../src/models.js';

const FAKE = join(import.meta.dirname, 'fixtures', 'fake-agy.mjs');
const open: AgentSession[] = [];
afterEach(() => {
  for (const s of open.splice(0)) s.dispose();
});

function session(mode: AgentMode, over: Partial<SessionOptions> = {}, env: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rumpus-agy-'));
  const file = join(dir, 'log.jsonl');
  const events: DriverEvent[] = [];
  const waiting: { type: string; done: (e: DriverEvent) => void }[] = [];
  const s = openAntigravity(
    {
      launch: { file: process.execPath, args: [FAKE] },
      cwd: dir,
      mode,
      systemPrompt: 'Be brief.',
      env: { FAKE_AGY_LOG: file, ...env },
      ...over,
    },
    (e) => {
      events.push(e);
      const i = waiting.findIndex((w) => w.type === e.type);
      if (i >= 0) waiting.splice(i, 1)[0]?.done(e);
    },
  );
  open.push(s);
  return {
    s,
    events,
    types: () => events.map((e) => e.type),
    next: (type: DriverEvent['type']) => new Promise<DriverEvent>((done) => waiting.push({ type, done })),
    sent: () =>
      readFileSync(file, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l)),
  };
}

describe('the Antigravity driver', () => {
  it('opens a session with the instructions, the tools and the model, and maps a turn', async () => {
    const t = session('read', { model: 'gemini-helium-low', mcp: { url: 'http://127.0.0.1:1/mcp', token: 'tok' } });
    const end = t.next('end');
    t.s.send('What is the fruit?', [{ mime: 'image/png', data: 'AAAA', path: 'x.png' }]);
    expect(t.s.busy).toBe(true);
    await end;
    expect(t.s.busy).toBe(false);
    // The quota comes from a command of its own, at any point of the turn.
    expect(t.events.filter((e) => e.type !== 'quota')).toEqual([
      { type: 'session', id: 's1' },
      { type: 'usage', usage: { in: 100, cached: 0, out: 10 } },
      { type: 'tool', id: 'call_1', label: 'read', arg: 'a.txt' },
      { type: 'tool_result', id: 'call_1', ok: true, preview: 'the fruit is mango' },
      { type: 'usage', usage: { in: 30, cached: 90, out: 4 } },
      { type: 'delta', text: 'The fruit ' },
      { type: 'delta', text: 'is mango.\n' },
      { type: 'text', text: 'The fruit is mango.' },
      { type: 'end', ok: true, final: 'The fruit is mango.', usage: { in: 130, cached: 90, out: 14 } },
    ]);
    const sent = t.sent();
    expect(sent[0].argv).toEqual(['acp']);
    const created = sent.find((m) => m.method === 'session/new').params;
    expect(created._meta.antigravity.systemPrompt.append).toBe('Be brief.');
    expect(created.mcpServers).toEqual([
      {
        type: 'http',
        name: 'rumpus',
        url: 'http://127.0.0.1:1/mcp',
        headers: [{ name: 'Authorization', value: 'Bearer tok' }],
      },
    ]);
    expect(sent.find((m) => m.method === 'session/set_mode').params.modeId).toBe('default');
    expect(sent.find((m) => m.method === 'session/set_model').params.modelId).toBe('gemini-helium-low');
    expect(sent.at(-1).params.prompt).toEqual([
      { type: 'text', text: 'What is the fruit?' },
      { type: 'image', mimeType: 'image/png', data: 'AAAA' },
    ]);
  });

  it("reports the login's quota while a turn runs, and again after it", async () => {
    const t = session('read');
    const during = t.next('quota');
    t.s.send('HOLD');
    const quota = { windows: { seven_day: { used: 0.25, resets: 1798453767 } } };
    expect(await during).toMatchObject({ type: 'quota', quota });
    expect(t.s.busy).toBe(true);
    const end = t.next('end');
    const after = t.next('quota');
    t.s.send('Add PINEAPPLE');
    await end;
    expect(await after).toMatchObject({ type: 'quota', quota });
  });

  it('puts the instructions first in the prompt for a CLI that takes no system prompt', async () => {
    const t = session('read', {}, { FAKE_AGY_OLD: '1' });
    for (const text of ['one', 'two']) {
      const end = t.next('end');
      t.s.send(text);
      await end;
    }
    const prompts = t.sent().filter((m) => m.method === 'session/prompt');
    expect(prompts[0].params.prompt[0].text).toBe('<instructions>\nBe brief.\n</instructions>\n\none');
    expect(prompts[1].params.prompt[0].text).toBe('two');
  });

  it('refuses a change by a read-only agent by itself, and lets it finish the answer', async () => {
    for (const what of ['write', 'command', 'other']) {
      const t = session('read');
      const end = t.next('end');
      t.s.send(`ASK ${what}`);
      expect(await end).toMatchObject({ ok: true, final: 'It was not done.', usage: { in: 11, out: 3 } });
      expect(t.types()).toContain('denied');
      expect(t.types()).not.toContain('approval');
      expect(t.sent().find((m) => m.id === '1' && !m.method).result.outcome.optionId).toBe('deny');
    }
  });

  it("lets Rumpus's own tools run without asking at every level", async () => {
    const t = session('read');
    const end = t.next('end');
    t.s.send('ASK own');
    expect(await end).toMatchObject({ ok: true, final: 'Did it.' });
    expect(t.events).toContainEqual({ type: 'tool', id: 'call_1', label: 'tool', arg: 'rumpus.add_card' });
    expect(t.types()).not.toContain('approval');
  });

  it('asks a person at the edit level, showing the whole command, and goes by the answer', async () => {
    const t = session('edit');
    for (const allow of [true, false]) {
      const asked = t.next('approval');
      const end = t.next('end');
      t.s.send('ASK command');
      const ask = (await asked) as Extract<DriverEvent, { type: 'approval' }>;
      expect(ask).toMatchObject({ label: 'command', arg: 'echo hello…', detail: 'echo hello\necho two' });
      t.s.answer?.('another', true);
      t.s.answer?.(ask.id, allow);
      expect(await end).toMatchObject({ ok: true, final: allow ? 'Did it.' : 'It was not done.' });
    }
    expect(t.sent().find((m) => m.method === 'session/set_mode').params.modeId).toBe('accept-edits');
  });

  it('stops a read-only job whose change ran unasked, but not for a plan of the CLI itself', async () => {
    for (const what of ['write', 'command', 'other']) {
      const t = session('read');
      const end = t.next('end');
      t.s.send(`UNASKED ${what}`);
      expect(await end).toMatchObject({ ok: false, error: 'read_only_broken' });
      expect(t.s.busy).toBe(false);
    }
    const plan = session('read');
    const end = plan.next('end');
    plan.s.send('UNASKED plan');
    expect(await end).toMatchObject({ ok: true });
    const edit = session('edit');
    const done = edit.next('end');
    edit.s.send('UNASKED write');
    expect(await done).toMatchObject({ ok: true });
  });

  it('starts with every tool allowed at the full level only', async () => {
    const t = session('full');
    const end = t.next('end');
    t.s.send('UNASKED command');
    expect(await end).toMatchObject({ ok: true });
    expect(t.sent()[0].argv).toEqual(['acp', '--dangerously-skip-permissions']);
  });

  it('takes a message during a turn into the same turn', async () => {
    const t = session('read');
    const first = t.next('delta');
    const end = t.next('end');
    t.s.send('HOLD');
    await first;
    t.s.send('Add PINEAPPLE');
    expect(await end).toMatchObject({ ok: true, final: 'DONE PINEAPPLE', usage: { in: 12, cached: 20, out: 4 } });
    expect(t.types().filter((x) => x === 'end')).toHaveLength(1);
  });

  it('resumes a conversation, and starts a new one when the CLI no longer has it', async () => {
    const t = session('read', { resume: 's1' });
    let end = t.next('end');
    t.s.send('hi');
    await end;
    expect(t.sent().some((m) => m.method === 'session/new')).toBe(false);
    const lost = session('read', { resume: 'gone' });
    end = lost.next('end');
    lost.s.send('hi');
    expect(await end).toMatchObject({ ok: true });
    expect(lost.events.slice(0, 2)).toEqual([
      { type: 'notice', code: 'session_lost' },
      { type: 'session', id: 's1' },
    ]);
  });

  it('goes on in the same conversation after a stop', async () => {
    const t = session('read');
    const first = t.next('delta');
    t.s.send('HOLD');
    await first;
    t.s.stop();
    expect(t.s.busy).toBe(false);
    const end = t.next('end');
    t.s.send('hi');
    expect(await end).toMatchObject({ ok: true });
    expect(t.sent().filter((m) => m.method === 'session/resume')).toHaveLength(1);
    expect(t.types()).not.toContain('exit');
  });

  it('says why a turn failed: no login, an unknown model, no quota, a CLI that closed', async () => {
    const out = session('read', {}, { FAKE_AGY_SIGNED_OUT: '1' });
    let end = out.next('end');
    out.s.send('hi');
    expect(await end).toMatchObject({ ok: false, error: 'Authentication required' });
    expect(out.types()).toEqual(['auth_failed', 'end']);
    const model = session('read', { model: 'nope' });
    end = model.next('end');
    model.s.send('hi');
    expect(await end).toMatchObject({ ok: false, error: 'unknown model' });
    const quota = session('read');
    end = quota.next('end');
    quota.s.send('QUOTA');
    expect(((await end) as { error: string }).error).toMatch(/^usage limit: /);
    const gone = session('read');
    const exit = gone.next('exit');
    gone.s.send('EXIT');
    expect(await exit).toMatchObject({ code: 3 });
  });
});

describe('what the Antigravity CLI prints', () => {
  it('reads the login state without the address', () => {
    const r = (stdout: string, code: number) => ({ code, stdout, stderr: '', timedOut: false });
    expect(parseAntigravityAuth(r('Signed in as a@b.c (Google OAuth).', 0))).toEqual({
      state: 'ready',
      auth: 'subscription',
    });
    expect(parseAntigravityAuth(r("Error: not signed in; run 'agy.exe login' to sign in", 1))).toEqual({
      state: 'signed-out',
    });
    expect(parseAntigravityAuth(r('something else', 0))).toEqual({ state: 'unknown' });
  });

  it("reads what is left of Gemini's windows, and nothing from an answer it does not know", () => {
    const of = (...buckets: object[]) =>
      parseAntigravityQuota(JSON.stringify({ command: { data: { groups: [{ buckets }] } } }), 5);
    const weekly = { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0, reset_time: '2026-12-28T10:29:27Z' };
    expect(of(weekly, { id: 'other-weekly', window: 'weekly', remaining_fraction: 1 })).toEqual({
      windows: { seven_day: { used: 1, resets: 1798453767 } },
      at: 5,
    });
    expect(of({ id: 'gemini-weekly', window: 'weekly', remaining_fraction: 1 })).toEqual({
      windows: { seven_day: { used: 0 } },
      at: 5,
    });
    expect(of({ ...weekly, window: 'monthly' })).toBeUndefined();
    expect(of({ ...weekly, remaining_fraction: undefined })).toBeUndefined();
    expect(parseAntigravityQuota('not signed in')).toBeUndefined();
    expect(parseAntigravityQuota('null')).toBeUndefined();
  });

  it('reads the models and nothing else', () => {
    const out =
      'Fetching available models...\ngemini-helium-high\tGemini Helium (High)\r\ngemini-helium-low\tGemini Helium (Low)\n';
    expect(parseAntigravityModels(out).models).toEqual([
      { id: 'gemini-helium-high', name: 'Gemini Helium (High)' },
      { id: 'gemini-helium-low', name: 'Gemini Helium (Low)' },
    ]);
    expect(parseAntigravityModels('Error: Please sign in to view available models.').models).toEqual([]);
  });

  it('tells a change from a look', () => {
    const cwd = join(tmpdir(), 'x');
    expect(readCall({ name: 'search_web', kind: 'search', rawInput: { query: 'node' } }, cwd)).toEqual({
      label: 'web',
      arg: 'node',
      own: false,
      changes: false,
    });
    const write = (path: string) => ({ name: 'write_file', kind: 'edit', rawInput: { Path: path } });
    expect(brokeReadOnly(write(join(cwd, 'a.txt')), cwd)).toBe(true);
    expect(brokeReadOnly(write(join(tmpdir(), 'scratch.txt')), cwd)).toBe(false);
    expect(brokeReadOnly(write(join(tmpdir(), '..', 'elsewhere.txt')), cwd)).toBe(true);
  });
});
