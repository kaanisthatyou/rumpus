import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Message } from '@rumpus/protocol';
import { describe, expect, it } from 'vitest';
import { WorkspaceStore } from '../src/store.js';

const file = () => join(mkdtempSync(join(tmpdir(), 'rumpus-find-')), 'rumpus.db');
let n = 0;
const post = (s: WorkspaceStore, over: Partial<Message>) => {
  n += 1;
  const data: Message = {
    id: `m${n}`,
    channelId: 'c1',
    author: { kind: 'person', id: 'dev1', name: 'Kaan' },
    text: 'merhaba',
    created: n,
    ...over,
  };
  s.commit({ type: 'message.posted', data });
  return data.id;
};
const open = (f = file()) => {
  const s = new WorkspaceStore(f, 'dev1');
  for (const id of ['c1', 'c2'])
    s.commit({ type: 'channel.created', data: { id, name: id, kind: 'channel', topic: '', created: 1 } });
  return s;
};
const ids = (r: { messages: Message[] }) => r.messages.map((m) => m.id);

describe('finding messages', () => {
  it('folds the Turkish I both ways', () => {
    const s = open();
    const a = post(s, { text: 'Işığı KAPAT, ILIK su' });
    const b = post(s, { text: 'İstanbul ışıkları' });
    for (const q of ['IŞIĞI', 'ışığı', 'isigi', 'işiği', 'ILIK', 'ılık', 'ilik'])
      expect(ids(s.find({ text: q }))).toEqual([a]);
    for (const q of ['istanbul', 'İSTANBUL', 'ISTANBUL', 'ıstan']) expect(ids(s.find({ text: q }))).toEqual([b]);
    // The palette and the agents' tool go the same way.
    expect(s.search('ışık').map((m) => m.id)).toEqual([b]);
    s.commit({ type: 'message.edited', data: { id: b, text: 'sıcak', edited: 5 } });
    expect(s.find({ text: 'ışık' }).total).toBe(0);
    expect(ids(s.find({ text: 'SICAK' }))).toEqual([b]);
    s.commit({ type: 'message.deleted', data: { id: b } });
    expect(s.find({ text: 'sıcak' }).total).toBe(0);
    s.close();
  });

  it('filters by author, channel, content and day', () => {
    const s = open();
    const agent = { kind: 'agent', id: 'a1', name: 'Nora' } as const;
    const link = post(s, { text: 'bak https://rumpus.lol', author: agent });
    const code = post(s, { text: '```ts\nkart()\n```', channelId: 'c2', author: agent });
    const path = post(s, { text: 'rapor C:\\Users\\x\\rapor.md', channelId: 'c2' });
    const picture = post(s, {
      text: 'ekran',
      images: [{ blob: `${'b'.repeat(64)}.png`, mime: 'image/png' }],
      author: agent,
    });
    s.commit({
      type: 'record.saved',
      data: {
        id: 'r1',
        kind: 'reference',
        title: 'x',
        body: '',
        tags: [],
        image: { blob: 'c.png', mime: 'image/png' },
        created: 1,
        updated: 1,
      },
    });
    const attached = post(s, { text: 'ek', refs: ['r1'] });
    expect(ids(s.find({ has: ['link'] }))).toEqual([link]);
    expect(ids(s.find({ has: ['code'] }))).toEqual([code]);
    expect(ids(s.find({ has: ['file'] }))).toEqual([path]);
    expect(ids(s.find({ has: ['image'] }))).toEqual([attached, picture]);
    expect(ids(s.find({ authors: ['a1'], channels: ['c2'] }))).toEqual([code]);
    expect(ids(s.find({ authors: ['a1'], sort: 'oldest', limit: 1, offset: 1 }))).toEqual([code]);
    expect(s.find({ authors: ['a1'], limit: 1 }).total).toBe(3);
    const from = s.message(code)?.created ?? 0;
    expect(ids(s.find({ since: from, until: from + 2 }))).toEqual([path, code]);
    s.close();
  });

  it('asks for nothing with nothing, and takes hostile words as words', () => {
    const s = open();
    post(s, { text: 'a' });
    expect(s.find({}).total).toBe(0);
    expect(s.find({ text: ' ?? ' }).total).toBe(0);
    for (const text of ['" OR 1=1 --', 'NEAR(a b)', 'text:a*', "'; DROP TABLE messages; --"])
      expect(() => s.find({ text, authors: ["x') OR 1=1 --"] })).not.toThrow();
    expect(s.find({ authors: ["x') OR 1=1 --"] }).total).toBe(0);
    expect(s.find({ has: ['nonsense' as never], text: 'a' }).total).toBe(1);
    s.close();
  });

  it("leaves out other people's reminders and deleted channels", () => {
    const s = open();
    post(s, { text: 'hatırlatma', nudge: { for: 'dev2', button: 'x' } });
    const mine = post(s, { text: 'hatırlatma', nudge: { for: 'dev1', button: 'x' } });
    post(s, { text: 'hatırlatma', channelId: 'c2' });
    s.commit({ type: 'channel.deleted', data: { id: 'c2' } });
    expect(ids(s.find({ text: 'hatırlatma' }))).toEqual([mine]);
    s.close();
  });

  it('rebuilds the index of an older database once', () => {
    const f = file();
    let s = open(f);
    const id = post(s, { text: 'ışık' });
    s.close();
    // As the older version left it: triggers that index the text as it is.
    const db = new DatabaseSync(f);
    db.exec(`DROP TRIGGER messages_ai; DROP TRIGGER messages_au; DROP TRIGGER messages_ad;
      INSERT INTO messages_fts (messages_fts) VALUES ('delete-all');
      INSERT INTO messages_fts (rowid, text) SELECT rowid, text FROM messages;
      CREATE TRIGGER messages_ai AFTER INSERT ON messages BEGIN
        INSERT INTO messages_fts (rowid, text) VALUES (new.rowid, new.text);
      END;
      DELETE FROM meta WHERE key = 'fts';`);
    db.close();
    s = new WorkspaceStore(f, 'dev1');
    expect(ids(s.find({ text: 'isik' }))).toEqual([id]);
    const later = post(s, { text: 'ışıklı' });
    expect(ids(s.find({ text: 'IŞIK' }))).toEqual([later, id]);
    s.close();
  });

  it('reads the messages after a moment, oldest first', () => {
    const s = open();
    const made = [1, 2, 3, 4].map(() => post(s, {}));
    const at = s.message(made[1] as string)?.created ?? 0;
    expect(s.messagesAfter('c1', at, 1).map((m) => m.id)).toEqual([made[2]]);
    s.close();
  });
});
