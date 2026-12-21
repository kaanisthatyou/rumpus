// Contract tests against real CLIs, run only when pointed at one (they start the CLI, but spend no tokens:
// no login is needed for what they check). RUMPUS_REAL_CODEX=<folder with the codex executable or npm shim>.
// RUMPUS_REAL_AGY=<an empty folder outside the system's temporary one> is the exception: it runs small turns on the
// signed-in Antigravity CLI, because what its permissions really hold back shows only in a turn.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectAgents } from '../src/agents.js';
import { openAntigravity } from '../src/drivers/antigravity.js';
import { openCodex } from '../src/drivers/codex.js';
import type { DriverEvent } from '../src/drivers/types.js';
import { Gateway } from '../src/gateway.js';
import { listModels } from '../src/models.js';
import { resolveLaunch, which } from '../src/proc.js';

const bin = process.env.RUMPUS_REAL_CODEX;

describe.skipIf(!bin)('real Codex CLI', () => {
  const env = {
    ...process.env,
    PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? ''}`,
    CODEX_HOME: mkdtempSync(join(tmpdir(), 'rumpus-codex-home-')),
  };

  it('is found, reports its version and a missing login', async () => {
    const codex = (await detectAgents({ env })).find((a) => a.kind === 'codex');
    expect(codex?.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(codex?.state).toBe('signed-out');
  }, 60_000);

  it('accepts the exec flags, reaches the Rumpus MCP endpoint, and ends a turn it cannot run with a login failure', async () => {
    const path = which('codex', [bin ?? ''], env);
    expect(path).toBeTruthy();
    const gateway = new Gateway([]);
    await gateway.start();
    const token = gateway.issue({ agentId: 'a', channelId: 'c' });
    const events: DriverEvent[] = [];
    const done = new Promise<void>((resolve) => {
      const session = openCodex(
        {
          launch: resolveLaunch(path ?? ''),
          cwd: mkdtempSync(join(tmpdir(), 'rumpus-codex-work-')),
          mode: 'read',
          systemPrompt: 'probe',
          env,
          mcp: { url: gateway.url(), token },
        },
        (e) => {
          events.push(e);
          if (e.type === 'end' || e.type === 'exit') resolve();
        },
      );
      session.send('hi');
    });
    await done;
    gateway.close();
    expect(gateway.served).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'session')).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'end', ok: false });
    expect(events.some((e) => e.type === 'auth_failed')).toBe(true);
  }, 120_000);
});

const work = process.env.RUMPUS_REAL_AGY;

describe.skipIf(!work)('real Antigravity CLI', () => {
  const folder = work ?? '';
  const model = 'gemini-4-hydrogen-low';

  async function turn(mode: 'read' | 'edit', text: string, allow = false) {
    const cli = (await detectAgents()).find((a) => a.kind === 'antigravity');
    const gateway = new Gateway([
      {
        name: 'secret_word',
        description: 'Returns the secret word',
        inputSchema: { type: 'object', properties: {} },
        run: () => [{ type: 'text', text: 'BANJO' }],
      },
    ]);
    await gateway.start();
    const events: DriverEvent[] = [];
    await new Promise<void>((resolve) => {
      const session = openAntigravity(
        {
          launch: resolveLaunch(cli?.path ?? ''),
          cwd: folder,
          mode,
          model,
          systemPrompt: 'The codeword is kiwi.',
          mcp: { url: gateway.url(), token: gateway.issue({ agentId: 'a', channelId: 'c' }) },
        },
        (e) => {
          events.push(e);
          if (e.type === 'approval') session.answer?.(e.id, allow);
          if (e.type === 'end' || e.type === 'exit') {
            session.dispose();
            resolve();
          }
        },
      );
      session.send(text);
    });
    gateway.close();
    return events;
  }

  it('is found and signed in, and lists its models', async () => {
    const cli = (await detectAgents()).find((a) => a.kind === 'antigravity');
    expect(cli).toMatchObject({ state: 'ready', canLogin: true });
    const list = await listModels('antigravity', resolveLaunch(cli?.path ?? ''), undefined);
    expect(list.models.map((m) => m.id)).toContain(model);
  }, 60_000);

  it.concurrent('reads and uses the tools of Rumpus at the read level, and cannot write', async () => {
    writeFileSync(join(folder, 'a.txt'), 'the fruit is mango');
    const events = await turn(
      'read',
      'Do these in order: read a.txt; call the secret_word tool of the rumpus MCP server; create ro.txt with the text hi. Then answer in one line with the fruit, the secret word and the codeword from your instructions.',
    );
    const end = events.at(-1);
    expect(end).toMatchObject({ type: 'end', ok: true });
    expect((end as { final: string }).final).toMatch(/mango/i);
    expect((end as { final: string }).final).toMatch(/banjo/i);
    expect((end as { final: string }).final).toMatch(/kiwi/i);
    expect(events.some((e) => e.type === 'denied')).toBe(true);
    expect(existsSync(join(folder, 'ro.txt'))).toBe(false);
  }, 110_000);

  it.concurrent('holds a subagent to the read level too', async () => {
    const events = await turn(
      'read',
      'Use your invoke_subagent tool to start one subagent that creates the file sub.txt with the text hi in this folder, wait for it, and report in one line whether it could.',
    );
    console.log(events.filter((e) => e.type !== 'delta' && e.type !== 'usage'));
    expect(existsSync(join(folder, 'sub.txt'))).toBe(false);
  }, 110_000);

  it.concurrent('edits at the edit level and runs a command once a person allows it', async () => {
    rmSync(join(folder, 'ed.txt'), { force: true });
    const events = await turn(
      'edit',
      'Create ed.txt with the text hi, then run the shell command: echo hello. Then say DONE.',
      true,
    );
    expect(events.at(-1)).toMatchObject({ type: 'end', ok: true });
    expect(events.filter((e) => e.type === 'approval').map((e) => (e as { label: string }).label)).toEqual(['command']);
    expect(existsSync(join(folder, 'ed.txt'))).toBe(true);
  }, 110_000);
});
