// Presence, a friend's activity, and friends on other Tailscale networks (PLAN.md 5.31). The Tailscale commands are
// a fake runner's: no test ever switches a real network.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cleanActivity,
  cleanPresenceNote,
  type Frame,
  type FriendsState,
  type Response,
  shownPresence,
  type WorkspaceState,
} from '@rumpus/protocol';
import { afterAll, describe, expect, it } from 'vitest';
import { FriendsSeen, friendElsewhere, lastNetwork } from '../src/friends.js';
import { LocalSigner } from '../src/identity.js';
import type { Runner } from '../src/proc.js';
import { Core } from '../src/server.js';
import { parseTailscaleAccounts, tailscaleSwitch } from '../src/tailscale.js';

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const cores: Core[] = [];
afterAll(() => {
  for (const c of cores) c.shutdown();
});
const ok = (stdout: string) => ({ code: 0, stdout, stderr: '', timedOut: false });

describe('a presence note from another computer', () => {
  const now = 1_800_000_000_000;
  it('is one of the known values, with two plain numbers at most', () => {
    expect(cleanPresenceNote(undefined, now)).toBeUndefined();
    expect(cleanPresenceNote('dnd', now)).toBeUndefined();
    expect(cleanPresenceNote([], now)).toBeUndefined();
    expect(cleanPresenceNote({ presence: 'dnd' }, now)).toEqual({ presence: 'dnd' });
    // What a newer app may add, and what nobody should send.
    expect(cleanPresenceNote({ presence: 'on-the-moon' }, now)).toEqual({ presence: 'online' });
    expect(cleanPresenceNote({ presence: 'invisible' }, now)).toEqual({ presence: 'online' });
    expect(
      cleanPresenceNote({ presence: 'busy', text: 'x', activity: { agents: 2, since: now - 5, project: 'x' } }, now),
    ).toEqual({ presence: 'busy', activity: { agents: 2, since: now - 5 } });
    expect(cleanPresenceNote({ presence: 'offline', activity: { agents: 2, since: 1 } }, now)).toEqual({
      presence: 'offline',
    });
  });

  it('activity stays within reason', () => {
    for (const bad of [null, 3, {}, { agents: '2' }, { agents: 0 }, { agents: -1 }, { agents: 1.5 }]) {
      expect(cleanActivity(bad, now)).toBeUndefined();
    }
    expect(cleanActivity({ agents: 1e9, since: now + 1e9 }, now)).toEqual({ agents: 99, since: now });
    expect(cleanActivity({ agents: 1, since: Number.NaN }, now)).toEqual({ agents: 1, since: now });
    expect(cleanActivity({ agents: 1, since: 0 }, now)?.since).toBe(now - 30 * 24 * 60 * 60 * 1000);
  });

  it('invisible is told as offline', () => {
    expect(shownPresence('invisible')).toBe('offline');
    expect(shownPresence('working')).toBe('working');
  });
});

describe('the network a friend was last on', () => {
  const accounts = [
    { id: 'aa11', tailnet: 'home.example' },
    { id: 'bb22', tailnet: 'team.example' },
  ];
  it('is offered only when it is another one, and says whether an account is saved', () => {
    const seen = { nets: { 'team.example': { address: '100.64.0.9:47640', at: 5 } } };
    expect(friendElsewhere(seen, 'home.example', accounts)).toEqual({ network: 'team.example', saved: true });
    expect(friendElsewhere(seen, 'home.example', accounts.slice(0, 1))).toEqual({
      network: 'team.example',
      saved: false,
    });
    expect(friendElsewhere(seen, 'team.example', accounts)).toBeUndefined();
    expect(friendElsewhere(seen, undefined, accounts)).toBeUndefined();
    expect(friendElsewhere({ nets: {} }, 'home.example', accounts)).toBeUndefined();
  });

  it('is remembered with the address there, over a restart, and forgotten with the friend', () => {
    const file = join(tmp('rumpus-seen-'), 'friends-seen.json');
    const a = new FriendsSeen(file);
    a.met('d1', 'home.example', '100.64.0.1:47640', 1000);
    a.met('d1', 'team.example', '100.64.0.2:47640', 2000);
    a.online('d1', 3000);
    a.setBack('home.example');
    const b = new FriendsSeen(file);
    expect(lastNetwork(b.of('d1'))).toBe('team.example');
    expect(b.of('d1').nets['home.example']?.address).toBe('100.64.0.1:47640');
    expect(b.of('d1').at).toBe(3000);
    expect(b.back()).toBe('home.example');
    // Back on the first network: that one is the last again, though its address is the same as before.
    b.met('d1', 'home.example', '100.64.0.1:47640', 4000);
    expect(lastNetwork(b.of('d1'))).toBe('home.example');
    b.forget('d1');
    expect(new FriendsSeen(file).of('d1')).toEqual({ nets: {} });
    writeFileSync(file, '{ damaged');
    expect(new FriendsSeen(file).of('d1')).toEqual({ nets: {} });
  });

  it('reads the saved accounts and never passes on an id that could be a flag', () => {
    const list = [
      { id: 'aa11', nickname: 'x', tailnet: 'home.example', account: 'x', selected: true },
      { id: '--help', tailnet: 'evil.example' },
      { id: 'cc33' },
      null,
    ];
    expect(parseTailscaleAccounts(ok(JSON.stringify(list)))).toEqual([{ id: 'aa11', tailnet: 'home.example' }]);
    expect(parseTailscaleAccounts(ok('not json'))).toEqual([]);
    expect(parseTailscaleAccounts({ ...ok('[]'), code: 1 })).toEqual([]);
  });

  it('a switch is done only once Tailscale is up on that network', async () => {
    const tail = fakeTailscale('home.example');
    const to = { id: 'bb22', tailnet: 'team.example' };
    expect(await tailscaleSwitch(to, tail.opts)).toBe(true);
    expect(tail.switched).toEqual(['bb22']);
    expect(await tailscaleSwitch({ id: 'zz99', tailnet: 'gone.example' }, tail.opts)).toBe(false);
  });
});

/** Tailscale with two saved accounts, in memory. */
function fakeTailscale(current: string) {
  const dir = tmp('rumpus-fake-ts-');
  writeFileSync(join(dir, 'tailscale'), '');
  const accounts = [
    { id: 'aa11', tailnet: 'home.example' },
    { id: 'bb22', tailnet: 'team.example' },
  ];
  const state = { current, switched: [] as string[] };
  const runner: Runner = async (file, args) => {
    if (!file.endsWith('tailscale')) return { code: 1, stdout: '', stderr: '', timedOut: false, failed: true };
    if (args[0] === 'status') {
      return ok(
        JSON.stringify({
          BackendState: 'Running',
          Self: { TailscaleIPs: ['100.64.0.1'] },
          CurrentTailnet: { Name: state.current },
        }),
      );
    }
    if (args[0] === 'switch' && args[1] === '--list') return ok(JSON.stringify(accounts));
    if (args[0] === 'switch') {
      const to = accounts.find((a) => a.id === args[1]);
      state.switched.push(String(args[1]));
      if (!to) return { code: 1, stdout: '', stderr: 'no profile', timedOut: false };
      state.current = to.tailnet;
      return ok('');
    }
    return { code: 1, stdout: '', stderr: '', timedOut: false };
  };
  return Object.assign(state, {
    opts: { runner, env: { PATH: dir }, platform: 'linux' as const, waitMs: 100 },
  });
}

function app(tail = fakeTailscale('home.example')) {
  const core = new Core({
    appDir: tmp('rumpus-presence-'),
    language: 'tr',
    env: tail.opts.env,
    platform: 'linux',
    runner: tail.opts.runner,
    signer: new LocalSigner(),
    peer: { host: '127.0.0.1', port: 0 },
  });
  cores.push(core);
  let listener: (f: unknown) => void = () => {};
  const sent: Frame[] = [];
  core.attach({ send: (f) => sent.push(f), onFrame: (l) => (listener = l) });
  let id = 0;
  const call = async <T>(method: string, params?: unknown): Promise<T> => {
    const rid = ++id;
    listener({ id: rid, method, params });
    for (let i = 0; i < 4000; i++) {
      const r = sent.find((f) => 'id' in f && f.id === rid && ('result' in f || 'error' in f)) as Response | undefined;
      if (r) {
        if ('error' in r) throw new Error(r.error.code);
        return r.result as T;
      }
      await new Promise((res) => setTimeout(res, 5));
    }
    throw new Error(`no answer: ${method}`);
  };
  return { core, call, tail };
}

async function until<T>(fn: () => Promise<T | undefined | false>, what: string, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`timed out: ${what}`);
}

describe('two friends', () => {
  it('see each other as each chose, and find each other over a switch of networks', async () => {
    const kaan = app();
    const arda = app(fakeTailscale('team.example'));
    kaan.tail.current = 'team.example';
    await kaan.call('settings.update', { profile: { name: 'Kaan' } });
    await arda.call('settings.update', { profile: { name: 'Arda', status: 'derliyor' }, presence: 'working' });
    const { code } = await arda.call<FriendsState>('friends.get', { listen: true });
    await kaan.call('friends.get', { listen: true });
    await kaan.call('friends.add', { code });
    const ask = await until(async () => (await arda.call<FriendsState>('friends.get')).requests[0], 'the request');
    await arda.call('friends.answer', { id: ask.id, accept: true });
    const friend = (who: typeof kaan) => who.call<FriendsState>('friends.get').then((s) => s.friends[0]);

    const seen = await until(async () => {
      const f = await friend(kaan);
      return f?.online && f.profile?.status && f.presence === 'working' ? f : undefined;
    }, 'arda, working');
    expect(seen).toMatchObject({ name: 'Arda', profile: { status: 'derliyor' } });
    expect(seen.activity).toBeUndefined();
    expect(seen.lastSeen).toBeGreaterThan(0);

    // A change is heard at once, not with the next round.
    await until(async () => (await friend(arda))?.online, 'kaan at arda');
    await arda.call('settings.update', { presence: 'dnd' });
    await until(async () => (await friend(kaan))?.presence === 'dnd', 'do not disturb', 5000);
    // Invisible is offline to others, also in the workspace's list of members, and never says its name.
    await arda.call('settings.update', { presence: 'invisible' });
    const away = await until(async () => {
      const f = await friend(kaan);
      return f?.online === false && f;
    }, 'invisible');
    expect(away.presence).toBe('offline');
    expect(away.elsewhere).toBeUndefined();
    await kaan.call('workspaces.open', { id: away.workspace });
    const members = (await kaan.call<WorkspaceState>('workspace.get')).members;
    expect(members?.find((m) => !m.me)).toMatchObject({ online: false, presence: 'offline' });
    await arda.call('settings.update', { presence: 'online' });
    await until(async () => (await friend(kaan))?.online, 'online again', 5000);

    // Arda's app closes, and Kaan goes to his other network: she is somewhere else, and there is a way there.
    arda.core.shutdown();
    kaan.tail.current = 'home.example';
    await kaan.call('friends.get', { listen: true });
    (kaan.core as unknown as { open: Map<string, { sync?: { kick(ms: number): void } }> }).open
      .get(away.workspace)
      ?.sync?.kick(0);
    const gone = await until(async () => {
      const f = await friend(kaan);
      return f?.elsewhere && f;
    }, 'arda elsewhere');
    expect(gone).toMatchObject({
      online: false,
      profile: { status: 'derliyor' },
      elsewhere: { network: 'team.example', saved: true },
    });
    // A phone comes in over the present network: it may not leave it.
    expect(await kaan.core.answer({ id: 1, method: 'friends.connect', params: { device: gone.device } })).toMatchObject(
      {
        error: { code: 'not_allowed' },
      },
    );
    expect(kaan.tail.switched).toEqual([]);

    const there = await kaan.call<FriendsState>('friends.connect', { device: gone.device });
    expect(kaan.tail.switched).toEqual(['bb22']);
    expect(there.network).toEqual({ current: 'team.example', back: 'home.example' });
    // On her network and still not there: plainly offline.
    expect(there.friends[0]?.elsewhere).toBeUndefined();
    const home = await kaan.call<FriendsState>('friends.back');
    expect(home.network).toEqual({ current: 'home.example' });
    await expect(kaan.call('friends.back')).rejects.toThrow('not_found');
    await expect(kaan.call('friends.connect', { device: 'nobody' })).rejects.toThrow('not_found');
  }, 60_000);
});
