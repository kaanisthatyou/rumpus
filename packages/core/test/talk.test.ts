import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Agent, Channel, Frame, Response, WorkspaceState } from '@rumpus/protocol';
import { describe, expect, it } from 'vitest';
import { claudeArgs, TALK_TOOLS } from '../src/drivers/claude.js';
import type { AgentSession, DriverEvent, OpenSession, SessionOptions } from '../src/drivers/types.js';
import { talkPrompt } from '../src/prompts.js';
import { Core } from '../src/server.js';

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));

function setup() {
  const bin = tmp('rumpus-bin-');
  writeFileSync(join(bin, 'claude'), '');
  writeFileSync(join(bin, 'codex'), '');
  const sessions: { opts: SessionOptions; emit: (e: DriverEvent) => void; sent: string[] }[] = [];
  const open: OpenSession = (opts, emit) => {
    const s = { opts, emit, sent: [] as string[] };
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
    appDir: tmp('rumpus-talk-'),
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

const base = {
  launch: { file: 'claude', args: [] },
  cwd: '/tmp/x',
  mode: 'read' as const,
  systemPrompt: 'SHORT',
};

describe('an agent that only talks', () => {
  it('replaces the CLI prompt, loads no settings or MCP, and allows only the reading tools', () => {
    const args = claudeArgs({ ...base, talk: true, model: 'haiku', resume: 's1', mcp: { url: 'u', token: 't' } });
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(after('--system-prompt')).toBe('SHORT');
    expect(args).not.toContain('--append-system-prompt');
    expect(after('--setting-sources')).toBe('');
    expect(args).toContain('--disable-slash-commands');
    expect(args).not.toContain('--mcp-config');
    expect(after('--tools')).toBe(TALK_TOOLS.join(','));
    expect(after('--allowedTools')).toBe(TALK_TOOLS.join(','));
    expect(TALK_TOOLS).not.toContain('Bash');
    expect(TALK_TOOLS).not.toContain('Edit');
    expect(after('--resume')).toBe('s1');
    expect(after('--model')).toBe('haiku');
    // A worker is unchanged.
    const worker = claudeArgs(base);
    expect(worker[worker.indexOf('--append-system-prompt') + 1]).toBe('SHORT');
    expect(worker).not.toContain('--system-prompt');
  });

  it('is told little: who it is, to be short, and its owner’s words', () => {
    const agent = {
      id: 'a',
      kind: 'claude-code',
      name: 'Hoca',
      handle: 'hoca',
      folder: '/tmp/x',
      mode: 'read',
      instructions: 'Teknik eğitmensin.',
      talk: true,
      created: 0,
    } as Agent;
    const p = talkPrompt(agent, { user: 'Kaan', language: 'tr' });
    expect(p).toContain('@hoca');
    expect(p).toContain('Turkish');
    expect(p).toContain('2-6 sentences');
    expect(p).toContain('Teknik eğitmensin.');
    expect(p).not.toContain('hand_over');
    expect(p.length).toBeLessThan(1200);
  });

  it('is saved for Claude Code only, reads only, and its job opens a talking session', async () => {
    const { call, sessions } = setup();
    const folder = tmp('rumpus-proj-');
    const hoca = await call<Agent>('agents.save', {
      kind: 'claude-code',
      name: 'Hoca',
      handle: 'hoca',
      folder,
      mode: 'full',
      talk: true,
    });
    expect(hoca.talk).toBe(true);
    expect(hoca.mode).toBe('read');
    const codex = await call<Agent>('agents.save', {
      kind: 'codex',
      name: 'Codex',
      handle: 'codex',
      folder,
      mode: 'read',
      talk: true,
    });
    expect(codex.talk).toBeUndefined();

    const ws = await call<WorkspaceState>('workspace.get');
    const genel = (ws.channels.find((c) => c.kind === 'channel') as Channel).id;
    await call('messages.send', { channelId: genel, text: '@hoca KV cache nedir?' });
    for (let i = 0; i < 50 && sessions.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
    const s = sessions[0];
    expect(s?.opts.talk).toBe(true);
    expect(s?.opts.mcp).toBeUndefined();
    expect(s?.opts.systemPrompt).toContain('You only talk');
    expect(s?.opts.systemPrompt).not.toContain('Rules Rumpus enforces');
  });
});
