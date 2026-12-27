import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectAgents } from '../src/agents.js';
import { listModels } from '../src/models.js';

const root = mkdtempSync(join(tmpdir(), 'rumpus-cli-'));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe.runIf(process.platform === 'win32')('a hand-made claude.cmd before the real program', () => {
  it('is passed over for the .exe, and cannot be started as it is', async () => {
    const shims = join(root, 'shims');
    const bin = join(root, '.local', 'bin');
    mkdirSync(shims, { recursive: true });
    mkdirSync(bin, { recursive: true });
    const cmd = join(shims, 'claude.cmd');
    writeFileSync(cmd, `@echo off\r\n"${join(bin, 'claude.exe')}" %*\r\n`);
    const none = async () => ({ code: 0, stdout: '', stderr: '', timedOut: false });
    const find = async () =>
      (await detectAgents({ home: root, env: { PATH: shims, APPDATA: root }, platform: 'win32', runner: none })).find(
        (c) => c.kind === 'claude-code',
      )?.path;
    expect(await find()).toBe(cmd);
    expect((await listModels('claude-code', { file: cmd, args: [] }, undefined)).models).toEqual([]);
    writeFileSync(join(bin, 'claude.exe'), '');
    expect(await find()).toBe(join(bin, 'claude.exe'));
  });
});
