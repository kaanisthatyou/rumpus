// Message search (PLAN.md 5.29): what is asked of the core, and how a search line is read. A line holds words and
// filters (`from:`, `in:`, `has:`, `before:`, `after:`, `on:`), in English or Turkish whatever the UI's language.
import { foldCase } from './cards.js';
import type { Message } from './workspace.js';

export const MESSAGE_HAS = ['image', 'link', 'file', 'code'] as const;
export type MessageHas = (typeof MESSAGE_HAS)[number];
export const DAY_FILTERS = ['before', 'after', 'on'] as const;
export type DayFilter = (typeof DAY_FILTERS)[number];
export type FilterKey = 'from' | 'in' | 'has' | DayFilter;

/** What the core looks for: every given condition holds; of several authors, channels or kinds of content, any one. */
export interface MessageFind {
  text?: string;
  authors?: string[];
  channels?: string[];
  has?: MessageHas[];
  /** From this moment on (ms). */
  since?: number;
  /** Before this moment (ms). */
  until?: number;
  sort?: 'newest' | 'oldest';
  limit?: number;
  offset?: number;
}

export interface MessagesFound {
  messages: Message[];
  /** How many match in all, not only on this page. */
  total: number;
}

/** A filter that was read or picked. `day` is `YYYY-MM-DD` in local time. */
export type SearchFilter =
  | { key: 'from' | 'in'; id: string }
  | { key: 'has'; what: MessageHas }
  | { key: DayFilter; day: string };

/** Someone or somewhere a filter can name. */
export interface SearchName {
  id: string;
  /** Every way it may be written: name, handle. */
  names: string[];
}
export interface SearchNames {
  people: SearchName[];
  channels: SearchName[];
}

/** Text as it is compared: one case, no accents, and I, İ, ı and i alike. */
export const searchFold = (text: string): string =>
  foldCase(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const KEYS: Record<string, FilterKey> = {
  from: 'from',
  kimden: 'from',
  in: 'in',
  kanal: 'in',
  has: 'has',
  iceren: 'has',
  before: 'before',
  once: 'before',
  after: 'after',
  sonra: 'after',
  on: 'on',
  tarih: 'on',
};
const HAS: Record<string, MessageHas> = {
  image: 'image',
  gorsel: 'image',
  resim: 'image',
  link: 'link',
  baglanti: 'link',
  file: 'file',
  dosya: 'file',
  code: 'code',
  kod: 'code',
};

const TOKEN = /(^|\s)(\p{L}+):(?:"([^"]*)("?)|(\S*))/gu;

const dayOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A day as people write it: `2026-12-22`, `22.12.2026`, `22/12`, `today`, `dün`. Undefined when it is no day. */
export function readDay(value: string, now = new Date()): string | undefined {
  const word = searchFold(value.trim());
  if (word === 'today' || word === 'bugun') return dayOf(now);
  if (word === 'yesterday' || word === 'dun')
    return dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(word);
  const local = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?$/.exec(word);
  const [y, m, d] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : local
      ? [Number(local[3] ?? now.getFullYear()), Number(local[2]), Number(local[1])]
      : [0, 0, 0];
  const date = new Date(y, m - 1, d);
  // 31.02 would roll over into March: only a day that exists counts.
  if (!y || date.getMonth() !== m - 1 || date.getDate() !== d) return undefined;
  return dayOf(date);
}

/** The filter a word and its value stand for; undefined when the value names nothing. */
export function readFilter(key: FilterKey, value: string, names: SearchNames, now?: Date): SearchFilter | undefined {
  if (key === 'has') {
    const what = HAS[searchFold(value.trim())];
    return what && { key, what };
  }
  if (key === 'from' || key === 'in') {
    const word = searchFold(value.trim().replace(/^[@#]/, ''));
    const list = key === 'from' ? names.people : names.channels;
    const id = word && list.find((x) => x.names.some((n) => searchFold(n) === word))?.id;
    return id ? { key, id } : undefined;
  }
  const day = readDay(value, now);
  return day ? { key, day } : undefined;
}

export interface SearchLine {
  /** The filters that are finished (a space or a closing quote follows, or the line was entered). */
  filters: SearchFilter[];
  /** The words around the filters. */
  text: string;
  /** The filter being typed at the end of the line, for suggestions. */
  open?: { key: FilterKey; value: string };
  /** Filters whose value names nothing, as they were typed. */
  unknown: string[];
  /** The line without the finished filters: what stays in the field once they became chips. */
  rest: string;
}

/** Reads a search line. `entered`: the last word is finished too. */
export function readSearch(line: string, names: SearchNames, entered = false, now?: Date): SearchLine {
  const out: SearchLine = { filters: [], text: '', unknown: [], rest: '' };
  let text = '';
  let rest = '';
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    const key = KEYS[searchFold(m[2] ?? '')];
    if (!key) continue;
    const end = m.index + m[0].length;
    const before = line.slice(at, m.index + (m[1]?.length ?? 0));
    text += before;
    rest += before;
    at = end;
    const value = m[3] ?? m[5] ?? '';
    const finished = entered || m[4] === '"' || (m[3] === undefined && end < line.length);
    const typed = line.slice(m.index + (m[1]?.length ?? 0), end);
    if (!finished) {
      out.open = { key, value };
      rest += typed;
      continue;
    }
    const filter = readFilter(key, value, names, now);
    if (filter) out.filters.push(filter);
    else {
      out.unknown.push(typed);
      rest += typed;
    }
  }
  text += line.slice(at);
  rest += line.slice(at);
  out.text = text.replace(/\s+/g, ' ').trim();
  out.rest = rest.replace(/\s{2,}/g, ' ').replace(/^\s+/, '');
  return out;
}

/** What to ask the core for these filters and words: days become moments of this computer's local time. */
export function toFind(filters: SearchFilter[], text: string): MessageFind {
  const start = (day: string, plus = 0) => {
    const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
    return new Date(y, m - 1, d + plus).getTime();
  };
  const since: number[] = [];
  const until: number[] = [];
  const out: MessageFind = {};
  if (text.trim()) out.text = text.trim();
  for (const f of filters) {
    if (f.key === 'from') out.authors = [...(out.authors ?? []), f.id];
    else if (f.key === 'in') out.channels = [...(out.channels ?? []), f.id];
    else if (f.key === 'has') out.has = [...(out.has ?? []), f.what];
    else {
      if (f.key === 'after') since.push(start(f.day, 1));
      if (f.key === 'before') until.push(start(f.day));
      if (f.key === 'on') {
        since.push(start(f.day));
        until.push(start(f.day, 1));
      }
    }
  }
  if (since.length) out.since = Math.max(...since);
  if (until.length) out.until = Math.min(...until);
  return out;
}

const WORD = /[\p{L}\p{M}\p{N}]+/gu;

/** The words of a search as they are compared; a quoted part is one entry of several words. */
export function searchTerms(text: string): string[][] {
  const out: string[][] = [];
  for (const m of text.matchAll(/"([^"]*)"?|(\S+)/g)) {
    const words = (m[1] ?? m[2] ?? '').match(WORD)?.map(searchFold);
    if (words?.length) out.push(words);
  }
  return out;
}

/** Splits a text into parts, the ones the search matched marked (the start of a word, as the core matches). */
export function markFound(text: string, query: string): { text: string; hit: boolean }[] {
  const words = searchTerms(query).flat();
  if (words.length === 0) return text ? [{ text, hit: false }] : [];
  const out: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(WORD)) {
    const word = searchFold(m[0]);
    if (!words.some((w) => word.startsWith(w))) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index), hit: false });
    out.push({ text: m[0], hit: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}
