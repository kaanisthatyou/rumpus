// Message search (PLAN.md 5.29): the conditions of a search as SQL. Every value is a bound parameter.
import { FILES_CHANNEL, MESSAGE_HAS, type MessageFind, type MessageHas, searchTerms } from '@rumpus/protocol';

/**
 * The full-text index of messages. The tokenizer folds case and accents but keeps the dotless ı a letter of its
 * own, so it goes into the index as i, the way a search's words are folded.
 */
const FTS_TRIGGERS = `
CREATE TRIGGER messages_ai AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts (rowid, text) VALUES (new.rowid, replace(new.text, char(305), 'i'));
END;
CREATE TRIGGER messages_au AFTER UPDATE OF text ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, text) VALUES ('delete', old.rowid, replace(old.text, char(305), 'i'));
  INSERT INTO messages_fts (rowid, text) VALUES (new.rowid, replace(new.text, char(305), 'i'));
END;
CREATE TRIGGER messages_ad AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, text) VALUES ('delete', old.rowid, replace(old.text, char(305), 'i'));
END;`;

/** Swaps the index of a database from before 5.29 for one that folds the dotless ı. Run once per database. */
export const FTS_REBUILD = `
DROP TRIGGER IF EXISTS messages_ai;
DROP TRIGGER IF EXISTS messages_au;
DROP TRIGGER IF EXISTS messages_ad;
INSERT INTO messages_fts (messages_fts) VALUES ('delete-all');
INSERT INTO messages_fts (rowid, text) SELECT rowid, replace(text, char(305), 'i') FROM messages;
${FTS_TRIGGERS}`;

/** The words of a search for FTS5: each matches the start of a word, a quoted part as a phrase. Empty: no words. */
export function ftsQuery(text: string): string {
  return searchTerms(text)
    .slice(0, 24)
    .map((words) => `"${words.join(' ')}"*`)
    .join(' ');
}

const HAS_SQL: Record<MessageHas, string> = {
  // Pictures sent or attached, and references with a picture that a person attached.
  image: `(json_array_length(m.extra, '$.images') > 0 OR EXISTS (
    SELECT 1 FROM json_each(m.extra, '$.files') f WHERE json_extract(f.value, '$.mime') LIKE 'image/%') OR EXISTS (
    SELECT 1 FROM json_each(m.refs) x JOIN records r ON r.id = x.value
    WHERE r.deleted = 0 AND json_extract(r.data, '$.image.blob') IS NOT NULL))`,
  link: "(m.text LIKE '%http://%' OR m.text LIKE '%https://%')",
  // A file sent with it, a link to one, or a Windows path.
  file: "(json_array_length(m.extra, '$.files') > 0 OR m.text LIKE '%file://%' OR m.text GLOB '*[A-Za-z]:\\[A-Za-z0-9_.]*')",
  code: "m.text LIKE '%```%'",
};

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 50) : [];
const moment = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** FROM and WHERE of a search with their parameters; undefined when it asks for nothing. */
export function findSql(find: MessageFind, deviceId: string): { sql: string; args: (string | number)[] } | undefined {
  const where: string[] = [];
  const args: (string | number)[] = [];
  const text = typeof find.text === 'string' ? find.text.slice(0, 500) : '';
  const words = ftsQuery(text);
  // Only signs that no word holds ("??"): nothing can match, and it must not read as "everything".
  if (text.trim() && !words) return undefined;
  if (words) {
    where.push('m.rowid IN (SELECT rowid FROM messages_fts WHERE messages_fts MATCH ?)');
    args.push(words);
  }
  const any = (column: string, values: string[]) => {
    if (values.length === 0) return;
    where.push(`${column} IN (${values.map(() => '?').join(', ')})`);
    args.push(...values);
  };
  any("json_extract(m.author, '$.id')", strings(find.authors));
  any('m.channel_id', strings(find.channels));
  const has = strings(find.has).filter((h): h is MessageHas => (MESSAGE_HAS as readonly string[]).includes(h));
  if (has.length) where.push(`(${has.map((h) => HAS_SQL[h]).join(' OR ')})`);
  const since = moment(find.since);
  const until = moment(find.until);
  if (since !== undefined) {
    where.push('m.created >= ?');
    args.push(since);
  }
  if (until !== undefined) {
    where.push('m.created < ?');
    args.push(until);
  }
  if (where.length === 0) return undefined;
  // A deleted channel's messages lead nowhere, and an agent's reminder (5.23) is for one person only.
  args.push(FILES_CHANNEL, deviceId);
  return {
    sql: `FROM messages m LEFT JOIN channels c ON c.id = m.channel_id
      WHERE m.deleted = 0 AND coalesce(c.deleted, 0) = 0 AND ${where.join(' AND ')}
      AND m.channel_id <> ?
      AND coalesce(json_extract(m.extra, '$.nudge.for'), ?) = ?`,
    args: [...args, deviceId],
  };
}
