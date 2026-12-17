import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Agent, Channel, Frame, Message, Response, WorkspaceState } from '@rumpus/protocol';
import { describe, expect, it } from 'vitest';
import type { AgentSession, OpenSession, SessionOptions } from '../src/drivers/types.js';
import { SUMMARY_TEXT, systemPrompt, talkPrompt, WORKER_TEMPLATE } from '../src/prompts.js';
import { Core } from '../src/server.js';

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));

function setup() {
  const bin = tmp('rumpus-bin-');
  writeFileSync(join(bin, 'claude'), '');
  const sessions: { opts: SessionOptions; sent: string[] }[] = [];
  const open: OpenSession = (opts) => {
    const s = { opts, sent: [] as string[] };
    sessions.push(s);
    const session: AgentSession = {
      steering: 'live',
      busy: false,
      send: (t) => s.sent.push(t),
      stop: () => {},
      dispose: () => {},
    };
    return session;
  };
  const core = new Core({
    appDir: tmp('rumpus-custom-'),
    language: 'tr',
    env: { PATH: bin },
    platform: 'linux',
    runner: async (_f, args) => ({
      code: 0,
      stdout: args[0] === '--version' ? '2.1.0' : JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }),
      stderr: '',
      timedOut: false,
    }),
    drivers: { 'claude-code': open },
    launch: (path) => ({ file: path, args: [] }),
  });
  let listener: (f: unknown) => void = () => {};
  const sent: Frame[] = [];
  core.attach({ send: (f) => sent.push(f), onFrame: (l) => (listener = l) });
  let id = 0;
  const call = async <T>(method: string, params?: unknown): Promise<T> => {
    const rid = ++id;
    listener({ id: rid, method, params });
    for (let i = 0; i < 400; i++) {
      const r = sent.find((f) => 'id' in f && f.id === rid && ('result' in f || 'error' in f)) as Response | undefined;
      if (r) {
        if ('error' in r) throw new Error(r.error.code);
        return r.result as T;
      }
      await new Promise((res) => setTimeout(res, 5));
    }
    throw new Error(`no answer: ${method}`);
  };
  return { call, sessions };
}

const agent = (extra: Partial<Agent> = {}): Agent => ({
  id: 'a',
  kind: 'claude-code',
  name: 'Felix',
  handle: 'felix',
  folder: '/tmp/x',
  mode: 'read',
  instructions: '',
  created: 0,
  ...extra,
});
const ctx = { user: 'Kaan', language: 'tr' as const };

describe('how an agent closes a turn', () => {
  it('summarizes after work by default, every turn or never when its owner says so', () => {
    expect(WORKER_TEMPLATE).toContain('{summary}');
    expect(systemPrompt(agent(), ctx)).toContain(SUMMARY_TEXT.work);
    expect(systemPrompt(agent({ summary: 'always' }), ctx)).toContain(SUMMARY_TEXT.always);
    const never = systemPrompt(agent({ summary: 'never' }), ctx);
    expect(never).toContain(SUMMARY_TEXT.never);
    expect(never).not.toContain('{summary}');
  });

  it('keeps a workspace template edited before the variable existed', () => {
    const old = 'How to work:\n- End every turn with a short summary.';
    const p = systemPrompt(agent({ summary: 'never' }), ctx, { worker: old });
    expect(p).toContain('End every turn with a short summary.');
    expect(p).not.toContain(SUMMARY_TEXT.never);
  });
});

describe('an agent of its own shape', () => {
  it('uses its own template instead of the workspace’s, only for itself', () => {
    const own = systemPrompt(agent({ template: 'My way:\n- {summary}' }), ctx, { worker: 'Workspace way' });
    expect(own).toContain('My way:');
    expect(own).toContain(SUMMARY_TEXT.work);
    expect(own).not.toContain('Workspace way');
    expect(systemPrompt(agent(), ctx, { worker: 'Workspace way' })).toContain('Workspace way');
    // A blank own template is no template.
    expect(systemPrompt(agent({ template: '  ' }), ctx, { worker: 'Workspace way' })).toContain('Workspace way');
  });

  it('is told its sample replies as tone, in work and in talk', () => {
    const a = agent({ examples: 'Hallettim {user}.' });
    for (const p of [systemPrompt(a, ctx), talkPrompt(a, ctx)]) {
      expect(p).toContain('How you sound');
      expect(p).toContain('Hallettim Kaan.');
    }
    expect(systemPrompt(agent(), ctx)).not.toContain('How you sound');
  });

  it('saves its character, greets in its new channel, and gets its knowledge only when called up', async () => {
    const { call, sessions } = setup();
    const folder = tmp('rumpus-proj-');
    const saved = await call<Agent>('agents.save', {
      kind: 'claude-code',
      name: 'Kâhya',
      handle: 'kahya',
      folder,
      mode: 'read',
      summary: 'never',
      greeting: 'Merhaba {user}, ben {agent}.',
      examples: 'Bot ayakta.',
      lore: [{ keys: ['panel'], text: 'Panel 8443 portunda.', on: true }],
    });
    expect(saved.summary).toBe('never');
    expect(saved.lore).toHaveLength(1);

    const ws = await call<WorkspaceState>('workspace.get');
    const own = ws.channels.find((c) => c.kind === 'agent' && c.agentId === saved.id) as Channel;
    const { messages } = await call<{ messages: Message[] }>('messages.list', { channelId: own.id });
    expect(messages).toHaveLength(1);
    expect(messages[0]?.author).toMatchObject({ kind: 'agent', id: saved.id });
    expect(messages[0]?.text).toMatch(/^Merhaba .*, ben Kâhya\.$/);
    expect(messages[0]?.jobId).toBeUndefined();

    // Saving again does not greet again.
    await call<Agent>('agents.save', { ...saved, greeting: 'Yine merhaba.' });
    const again = await call<{ messages: Message[] }>('messages.list', { channelId: own.id });
    expect(again.messages).toHaveLength(1);

    await call('messages.send', { channelId: own.id, text: 'Paneli kontrol et' });
    for (let i = 0; i < 100 && !sessions[0]?.sent.length; i++) await new Promise((r) => setTimeout(r, 10));
    expect(sessions[0]?.opts.systemPrompt).toContain(SUMMARY_TEXT.never);
    expect(sessions[0]?.sent[0]).toContain('<knowledge>');
    expect(sessions[0]?.sent[0]).toContain('Panel 8443 portunda.');
  });

  it('sends no knowledge when no key is in the request', async () => {
    const { call, sessions } = setup();
    const saved = await call<Agent>('agents.save', {
      kind: 'claude-code',
      name: 'Kâhya',
      handle: 'kahya',
      folder: tmp('rumpus-proj-'),
      mode: 'read',
      lore: [{ keys: ['panel'], text: 'Panel 8443 portunda.', on: true }],
    });
    const ws = await call<WorkspaceState>('workspace.get');
    const own = ws.channels.find((c) => c.kind === 'agent' && c.agentId === saved.id) as Channel;
    await call('messages.send', { channelId: own.id, text: 'Bugün ne yapalım?' });
    for (let i = 0; i < 100 && !sessions[0]?.sent.length; i++) await new Promise((r) => setTimeout(r, 10));
    expect(sessions[0]?.sent[0]).toBeDefined();
    expect(sessions[0]?.sent[0]).not.toContain('<knowledge>');
  });
});
