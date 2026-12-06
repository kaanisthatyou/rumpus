import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adoptDatabase } from '../src/server.js';
import { WorkspaceStore } from '../src/store.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'rumpus-adopt-'));

describe("a workspace's database file", () => {
  it('takes over the one database a folder made under an older file name holds', () => {
    const dir = tmp();
    const old = new WorkspaceStore(join(dir, 'older.db'), 'dev1');
    old.setMeta('opened', '42');
    old.close();
    writeFileSync(join(dir, 'older.db.yedek-2026-11-30'), 'a copy is not a database');

    adoptDatabase(dir);
    expect(existsSync(join(dir, 'older.db'))).toBe(false);
    expect(existsSync(join(dir, 'older.db.yedek-2026-11-30'))).toBe(true);
    const store = new WorkspaceStore(join(dir, 'rumpus.db'), 'dev1');
    expect(store.meta('opened')).toBe('42');
    store.close();
  });

  it('leaves a folder alone when it already has one, or more than one other to choose from', () => {
    const has = tmp();
    writeFileSync(join(has, 'rumpus.db'), '');
    writeFileSync(join(has, 'older.db'), '');
    adoptDatabase(has);
    expect(existsSync(join(has, 'older.db'))).toBe(true);

    const two = tmp();
    writeFileSync(join(two, 'a.db'), '');
    writeFileSync(join(two, 'b.db'), '');
    adoptDatabase(two);
    expect(existsSync(join(two, 'a.db'))).toBe(true);
    expect(existsSync(join(two, 'rumpus.db'))).toBe(false);

    adoptDatabase(join(two, 'missing'));
  });
});
