import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Channel, Frame, Job, Response, WorkspaceState } from '@rumpus/protocol';
import { describe, expect, it } from 'vitest';
import type { DriverEvent, OpenSession, SessionOptions } from '../src/drivers/types.js';
import { Core } from '../src/server.js';

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const pause = (ms = 10) => new Promise((r) => setTimeout(r, ms));

// PLAN.md 5.24 (Kaan, 2026-11-19): the box points at the channel's latest card, and a message sent from it goes on in
// that job's conversation instead of opening a new session.
async function setup() {
  const bin = tmp('rumpus-bin-');
  writeFileSync(join(bin, 'claude'), '');
  const sessions: {
    opts: SessionOptions;
    emit: (e: DriverEvent) => void;
    sent: string[];
    handle: { background: number };
  }[] = [];
  const open: OpenSession = (opts, emit) => {
    const sent: string[] = [];
    const handle = {
      steering: 'live' as const,
      busy: false,
      background: 0,
      send: (text: string) => sent.push(text),
      stop: () => {},
      dispose: () => {},
    };
    sessions.push({ opts, emit, sent, handle });
    return handle;
  };
  const core = new Core({
    appDir: tmp('rumpus-follow-'),
    language: 'en',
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
  const frames: Frame[] = [];
  core.attach({ send: (f) => frames.push(f), onFrame: (l) => (listener = l) });
  let id = 0;
  const call = async <T>(method: string, params?: unknown): Promise<T> => {
    const rid = ++id;
    listener({ id: rid, method, params });
    for (let i = 0; i < 1000; i++) {
      const r = frames.find((f) => 'id' in f && f.id === rid && ('result' in f || 'error' in f)) as
        | Response
        | undefined;
      if (r) {
        if ('error' in r) throw new Error(r.error.code);
        return r.result as T;
      }
      await pause(5);
    }
    throw new Error(`no answer: ${method}`);
  };
  const nth = async (n: number) => {
    for (let i = 0; i < 200 && sessions.length < n; i++) await pause();
    const s = sessions[n - 1];
    if (!s) throw new Error(`no session ${n}`);
    for (let i = 0; i < 200 && s.sent.length === 0; i++) await pause();
    return s;
  };

  const folder = tmp('rumpus-proj-');
  for (const [name, handle] of [
    ['Felix', 'felix'],
    ['Nora', 'nora'],
  ])
    await call('agents.save', { kind: 'claude-code', name, handle, folder, mode: 'edit', fresh: true });
  const ws = await call<WorkspaceState>('workspace.get');
  const genel = (ws.channels.find((c) => c.kind === 'channel') as Channel).id;
  const jobs = async () => (await call<{ jobs: Job[] }>('messages.list', { channelId: genel })).jobs;
  const settle = async () => {
    for (let i = 0; i < 100 && (await jobs()).some((j) => j.state === 'running'); i++) await pause();
  };
  return { call, nth, sessions, genel, jobs, settle };
}

describe('going on from the box', () => {
  it('goes on in the pointed job without naming the agent, and starts fresh without it or for another agent', async () => {
    const { call, nth, sessions, genel, jobs, settle } = await setup();

    await call('messages.send', { channelId: genel, text: '@felix first task' });
    const first = await nth(1);
    first.emit({ type: 'session', id: 'session-1' });
    first.emit({ type: 'end', ok: true, final: 'first done' });
    await settle();
    const firstJob = (await jobs()).at(-1) as Job;

    // Sent from the box pointing at Felix's card, without naming him: his conversation goes on.
    await call('messages.send', { channelId: genel, text: 'and the tests too', follow: firstJob.id });
    const followed = await nth(2);
    expect(followed.opts.resume).toBe('session-1');
    expect(followed.sent[0]).toContain('and the tests too');
    expect(followed.sent[0]).not.toContain('channel_context');
    const followJob = (await jobs()).at(-1) as Job;
    expect(followJob).toMatchObject({ agentId: firstJob.agentId });
    expect(followJob.id).not.toBe(firstJob.id);
    followed.emit({ type: 'session', id: 'session-1' });
    followed.emit({ type: 'end', ok: true, final: 'tests done' });
    await settle();

    // A message naming only another agent is that agent's, in a session of its own.
    await call('messages.send', { channelId: genel, text: '@nora a look please', follow: followJob.id });
    const nora = await nth(3);
    expect(nora.opts.resume).toBeUndefined();
    expect(nora.sent[0]).toContain('a look please');
    expect(sessions).toHaveLength(3);
    nora.emit({ type: 'end', ok: true, final: 'looked' });
    await settle();

    // Closed with ×: the message goes out without `follow` and starts a new session.
    await call('messages.send', { channelId: genel, text: '@felix something new' });
    const fresh = await nth(4);
    expect(fresh.opts.resume).toBeUndefined();
    expect(fresh.sent[0]).toContain('something new');
    fresh.emit({ type: 'end', ok: true, final: 'new done' });
    await settle();
  });

  // Kaan, 2026-12-02: a message that reached the CLI just as the answer ended starts a turn of its own (a "woke" job);
  // the next message from the box went into a second session on the same conversation and that job never ended.
  it('steers the turn a late message started instead of opening a second session', async () => {
    const { call, nth, sessions, genel, jobs, settle } = await setup();
    await call('messages.send', { channelId: genel, text: '@felix first task' });
    const first = await nth(1);
    first.emit({ type: 'session', id: 'session-1' });
    first.emit({ type: 'end', ok: true, final: 'first done' });
    // The CLI takes the late message as a new turn of its own.
    first.emit({ type: 'wake' });
    first.emit({ type: 'session', id: 'session-1' });
    for (let i = 0; i < 100 && !(await jobs()).some((j) => j.state === 'running'); i++) await pause();
    const done = (await jobs()).find((j) => j.state === 'done') as Job;

    await call('messages.send', { channelId: genel, text: 'are you there', follow: done.id });
    for (let i = 0; i < 100 && !first.sent.some((t) => t.includes('are you there')); i++) await pause();
    expect(sessions).toHaveLength(1);
    expect(first.sent.at(-1)).toContain('are you there');

    first.emit({ type: 'end', ok: true, final: 'here' });
    await settle();
    expect((await jobs()).every((j) => j.state === 'done')).toBe(true);
  });

  // Kaan, 2026-12-16: the job before had a render running in the background. "Devam et" resumed its conversation in a
  // second CLI, which ended at once with nothing done (a card that said "done"); the next message started the render
  // again beside the first, and the two deleted each other's frames.
  it('goes on in the session that keeps a background command, and a follow-up to that card too', async () => {
    const { call, nth, sessions, genel, jobs, settle } = await setup();
    await call('messages.send', { channelId: genel, text: '@felix render the video' });
    const first = await nth(1);
    first.emit({ type: 'session', id: 'session-1' });
    first.handle.background = 1;
    first.emit({ type: 'tasks', running: 1 });
    first.emit({ type: 'end', ok: true, final: 'rendering in the background' });
    await settle();
    const renderJob = (await jobs()).at(-1) as Job;

    await call('messages.send', { channelId: genel, text: 'start from the town instead', follow: renderJob.id });
    for (let i = 0; i < 100 && first.sent.length < 2; i++) await pause();
    expect(sessions).toHaveLength(1);
    expect(first.sent[1]).toContain('start from the town instead');
    const second = (await jobs()).at(-1) as Job;
    expect(second.id).not.toBe(renderJob.id);
    first.emit({ type: 'end', ok: true, final: 'changed the first shot' });
    await settle();

    // Written on the second card: still the same conversation.
    await call('messages.send', { channelId: genel, text: 'slower please', follow: second.id });
    for (let i = 0; i < 100 && first.sent.length < 3; i++) await pause();
    expect(sessions).toHaveLength(1);
    expect(first.sent[2]).toContain('slower please');
    first.emit({ type: 'end', ok: true, final: 'slower' });
    await settle();
  });

  it('does not call a turn that did nothing done', async () => {
    const { call, nth, genel, jobs, settle } = await setup();
    await call('messages.send', { channelId: genel, text: '@felix anything' });
    const first = await nth(1);
    first.emit({ type: 'end', ok: true, usage: { in: 0, cached: 0, out: 0 } });
    await settle();
    expect((await jobs()).at(-1)).toMatchObject({ state: 'failed', error: 'empty_turn' });
  });

  // A card's tokens are its own job's: every turn once, never the turns of the job before (Kaan, 2026-12-16).
  it("counts a job's turns once each, and cache writes apart", async () => {
    const { call, nth, genel, jobs, settle } = await setup();
    await call('messages.send', { channelId: genel, text: '@felix first' });
    const first = await nth(1);
    first.emit({ type: 'session', id: 'session-1' });
    first.emit({ type: 'usage', usage: { in: 5000, cached: 1000, written: 4990 } });
    first.emit({ type: 'usage', usage: { out: 50 } });
    first.emit({ type: 'end', ok: true, final: 'one', usage: { in: 5000, cached: 1000, out: 50, written: 4990 } });
    await settle();
    const one = (await jobs()).at(-1) as Job;
    expect(one.usage).toEqual({ in: 5000, cached: 1000, out: 50, written: 4990 });

    // The next job in the same conversation starts from nothing; a message while it works is a second turn of it.
    await call('messages.send', { channelId: genel, text: 'and more', follow: one.id });
    const next = await nth(2);
    const two = (await jobs()).at(-1) as Job;
    await call('jobs.steer', { id: two.id, text: 'also this' });
    next.emit({ type: 'usage', usage: { in: 10, cached: 6000, written: 0 } });
    next.emit({ type: 'end', ok: true, final: 'two', usage: { in: 10, cached: 6000, out: 20 }, more: true });
    next.emit({ type: 'usage', usage: { in: 30, cached: 6100 } });
    next.emit({ type: 'end', ok: true, final: 'three', usage: { in: 30, cached: 6100, out: 40 } });
    await settle();
    expect((await jobs()).find((j) => j.id === two.id)?.usage).toEqual({ in: 40, cached: 12_100, out: 60 });
  });
});
