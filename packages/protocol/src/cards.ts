// Agent cards (PLAN.md 5.28): an agent as one file to share, and its knowledge book's matching. A card is text
// only: it never carries a folder, a mode, access, an account or connectors, so importing one grants nothing. It
// reads SillyTavern's character cards too (v1, v2 `chara_card_v2`, v3 `chara_card_v3`, as JSON or inside a PNG),
// and a PNG Rumpus writes carries a SillyTavern card beside its own, so the same file opens in both.
import { cleanTraits } from './traits.js';
import { LORE_LIMITS, type LoreEntry, SUMMARY_STYLES, type SummaryStyle } from './workspace.js';

/** Biggest card file read (a PNG with a large picture); anything larger is refused before it is parsed. */
export const CARD_MAX_BYTES = 8 * 1024 * 1024;
/** Characters of a card's note about itself. */
export const CARD_NOTE_MAX = 500;

/** What a card fills in the agent form. Every field is the person's to review before anything is saved. */
export interface CardDraft {
  name: string;
  handle: string;
  /** What the card's author wrote about it (SillyTavern's creator notes); shown, never sent to the agent. */
  note: string;
  traits: string[];
  instructions: string;
  summary?: SummaryStyle;
  template?: string;
  greeting: string;
  examples: string;
  lore: LoreEntry[];
  /** A picture as a data URL (a JSON card can carry one); a PNG card is its own picture. */
  avatar?: string;
}

/** The file format: `{"rumpus": "agent-card", "v": 1, ...}`. */
export interface AgentCard extends Omit<CardDraft, 'avatar' | 'note'> {
  rumpus: 'agent-card';
  v: 1;
  note?: string;
  avatar?: string;
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

function handleOf(name: string): string {
  return name
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function cleanLore(raw: unknown): LoreEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: LoreEntry[] = [];
  for (const e of raw) {
    if (out.length >= LORE_LIMITS.entries) break;
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    const keys = (Array.isArray(r.keys) ? r.keys : typeof r.keys === 'string' ? r.keys.split(',') : [])
      .filter((k): k is string => typeof k === 'string')
      .map((k) => k.trim().slice(0, LORE_LIMITS.key))
      .filter(Boolean)
      .slice(0, LORE_LIMITS.keys);
    const text = str(r.text ?? r.content, LORE_LIMITS.text).trim();
    if (keys.length === 0 || !text) continue;
    out.push({ keys, text, on: r.on !== false && r.enabled !== false });
  }
  return out;
}

/** A Rumpus card's fields, cut to the limits; unknown fields (a mode, a folder...) are not read at all. */
function fromRumpus(r: Record<string, unknown>): CardDraft | undefined {
  const name = str(r.name, 40).trim();
  if (!name) return undefined;
  const handle = handleOf(str(r.handle, 32)) || handleOf(name);
  const summary = SUMMARY_STYLES.find((s) => s === r.summary);
  const template = str(r.template, 20_000);
  const avatar = str(r.avatar, 4_000_000);
  return {
    name,
    handle,
    note: str(r.note, CARD_NOTE_MAX),
    traits: cleanTraits(Array.isArray(r.traits) ? r.traits.filter((x): x is string => typeof x === 'string') : []),
    instructions: str(r.instructions, 20_000),
    ...(summary ? { summary } : {}),
    ...(template.trim() ? { template } : {}),
    greeting: str(r.greeting, 2000),
    examples: str(r.examples, 4000),
    lore: cleanLore(r.lore),
    ...(/^data:image\/(png|jpeg|webp|gif);base64,/.test(avatar) ? { avatar } : {}),
  };
}

/** SillyTavern's `{{char}}` is the agent's name; `{{user}}` becomes Rumpus's `{user}`, filled with the person's. */
function macros(text: string, name: string): string {
  return text
    .replace(/\{\{char\}\}|<BOT>/gi, name)
    .replace(/\{\{user\}\}|<USER>/gi, '{user}')
    .replace(/\{\{original\}\}/gi, '')
    .trim();
}

/** A SillyTavern card's `data` (v2/v3) or the whole object (v1). */
function fromTavern(d: Record<string, unknown>): CardDraft | undefined {
  const ext = d.extensions as Record<string, unknown> | undefined;
  // A card Rumpus wrote keeps its own fields beside the SillyTavern ones: those win.
  if (ext && typeof ext.rumpus === 'object' && ext.rumpus) {
    const own = fromRumpus(ext.rumpus as Record<string, unknown>);
    if (own) return own;
  }
  const name = str(d.name, 40).trim();
  if (!name) return undefined;
  const part = (key: string, label?: string) => {
    const text = macros(str(d[key], 20_000), name);
    return text ? (label ? `${label}: ${text}` : text) : '';
  };
  const instructions = [
    part('description'),
    part('personality', 'Personality'),
    part('scenario', 'Scenario'),
    part('system_prompt'),
    part('post_history_instructions'),
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 20_000);
  const examples = macros(str(d.mes_example, 8000), name)
    .replace(/^\s*<START>\s*$/gim, '---')
    .replace(/^(---\s*\n)+/, '')
    .trim()
    .slice(0, 4000);
  const book = d.character_book as { entries?: unknown } | undefined;
  const lore = cleanLore(
    Array.isArray(book?.entries)
      ? book.entries.map((e) => {
          const r = (e ?? {}) as Record<string, unknown>;
          return { ...r, content: macros(str(r.content, LORE_LIMITS.text * 2), name) };
        })
      : [],
  );
  return {
    name,
    handle: handleOf(name),
    note: str(d.creator_notes ?? d.creatorcomment, CARD_NOTE_MAX),
    traits: [],
    instructions,
    greeting: macros(str(d.first_mes, 4000), name).slice(0, 2000),
    examples,
    lore,
  };
}

/** A card's JSON text, Rumpus's own or SillyTavern's; undefined when it is neither. */
export function parseCard(text: string): CardDraft | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (r.rumpus === 'agent-card') return fromRumpus(r);
  if ((r.spec === 'chara_card_v2' || r.spec === 'chara_card_v3') && r.data && typeof r.data === 'object')
    return fromTavern(r.data as Record<string, unknown>);
  // v1: the fields at the top, without a spec.
  if (typeof r.name === 'string' && ('first_mes' in r || 'description' in r || 'personality' in r))
    return fromTavern(r);
  return undefined;
}

/** The card a person shares: the agent's character and knowledge, never its folder, mode, access or logins. */
export function toCard(d: CardDraft): AgentCard {
  return {
    rumpus: 'agent-card',
    v: 1,
    name: d.name,
    handle: d.handle,
    ...(d.note.trim() ? { note: d.note.trim() } : {}),
    traits: d.traits,
    instructions: d.instructions,
    ...(d.summary ? { summary: d.summary } : {}),
    ...(d.template?.trim() ? { template: d.template } : {}),
    greeting: d.greeting,
    examples: d.examples,
    lore: d.lore,
    ...(d.avatar ? { avatar: d.avatar } : {}),
  };
}

/** The same card as SillyTavern's v2 format, with Rumpus's own fields kept under `extensions.rumpus`. */
export function toTavern(card: AgentCard): Record<string, unknown> {
  const { avatar: _a, ...own } = card;
  const back = (s: string) => s.replace(/\{user\}/g, '{{user}}');
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: card.name,
      description: back(card.instructions),
      personality: '',
      scenario: '',
      first_mes: back(card.greeting),
      mes_example: card.examples ? `<START>\n${back(card.examples)}` : '',
      creator_notes: card.note ?? '',
      system_prompt: '',
      post_history_instructions: '',
      alternate_greetings: [],
      tags: ['rumpus'],
      creator: '',
      character_version: '',
      ...(card.lore.length
        ? {
            character_book: {
              entries: card.lore.map((e, i) => ({
                id: i,
                keys: e.keys,
                content: e.text,
                enabled: e.on,
                insertion_order: i,
                extensions: {},
              })),
              extensions: {},
            },
          }
        : {}),
      extensions: { rumpus: own },
    },
  };
}

// ---------------------------------------------------------------- base64 of UTF-8 (browser and Node alike)

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToUtf8(b64: string): string | undefined {
  try {
    const bin = atob(b64.replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- PNG text chunks

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

interface Chunk {
  type: string;
  start: number;
  /** Offset just past the chunk's CRC. */
  end: number;
  data: Uint8Array;
}

function chunks(bytes: Uint8Array): Chunk[] {
  if (!isPng(bytes)) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Chunk[] = [];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const end = at + 12 + length;
    if (end > bytes.length) break;
    out.push({ type, start: at, end, data: bytes.subarray(at + 8, at + 8 + length) });
    at = end;
    if (type === 'IEND') break;
  }
  return out;
}

/** A PNG's `tEXt` chunks as keyword → text (Latin-1, as the format says). */
export function pngTexts(bytes: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of chunks(bytes)) {
    if (c.type !== 'tEXt') continue;
    const zero = c.data.indexOf(0);
    if (zero <= 0) continue;
    const key = String.fromCharCode(...c.data.subarray(0, zero));
    let text = '';
    const rest = c.data.subarray(zero + 1);
    for (let i = 0; i < rest.length; i += 0x8000) text += String.fromCharCode(...rest.subarray(i, i + 0x8000));
    out[key] = text;
  }
  return out;
}

/** The PNG with these `tEXt` chunks (ASCII values) before its end, in place of any with the same keywords. */
export function withPngTexts(bytes: Uint8Array, texts: Record<string, string>): Uint8Array {
  const all = chunks(bytes);
  const iend = all.find((c) => c.type === 'IEND');
  if (!iend) throw new Error('png');
  const keep = all.filter((c) => {
    if (c.type === 'IEND') return false;
    if (c.type !== 'tEXt') return true;
    const zero = c.data.indexOf(0);
    return !(String.fromCharCode(...c.data.subarray(0, zero)) in texts);
  });
  const added = Object.entries(texts).map(([key, value]) => {
    const data = new Uint8Array(key.length + 1 + value.length);
    for (let i = 0; i < key.length; i++) data[i] = key.charCodeAt(i) & 0xff;
    for (let i = 0; i < value.length; i++) data[key.length + 1 + i] = value.charCodeAt(i) & 0xff;
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) chunk[4 + i] = 'tEXt'.charCodeAt(i);
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    return chunk;
  });
  const parts = [
    bytes.subarray(0, 8),
    ...keep.map((c) => bytes.subarray(c.start, c.end)),
    ...added,
    bytes.subarray(iend.start, iend.end),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The card inside a PNG: Rumpus's own chunk first, then SillyTavern's v3 and v2. */
export function parseCardPng(bytes: Uint8Array): CardDraft | undefined {
  if (bytes.length > CARD_MAX_BYTES) return undefined;
  const texts = pngTexts(bytes);
  for (const key of ['rumpus', 'ccv3', 'chara']) {
    const value = texts[key];
    if (!value) continue;
    const json = base64ToUtf8(value);
    const card = json === undefined ? undefined : parseCard(json);
    if (card) return card;
  }
  return undefined;
}

/** A PNG (the agent's picture) that carries the card, for Rumpus and for SillyTavern. */
export function cardPng(picture: Uint8Array, card: AgentCard): Uint8Array {
  const { avatar: _a, ...own } = card;
  return withPngTexts(picture, {
    rumpus: utf8ToBase64(JSON.stringify(own)),
    chara: utf8ToBase64(JSON.stringify(toTavern(card))),
  });
}

// ---------------------------------------------------------------- knowledge book

/** Folds case the same way in Turkish and English: I, İ, ı and i all match each other. */
export function foldCase(text: string): string {
  return text
    .replace(/[Iİ]/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/\u0307/g, '');
}

/**
 * The texts of the entries whose keys appear in these texts: a key matches at the start of a word (so Turkish
 * endings still match: "botu" for "bot"), whatever the case. In the book's order, at most `perTurn` entries and
 * `turnChars` characters.
 */
export function matchLore(entries: readonly LoreEntry[] | undefined, texts: readonly string[]): string[] {
  if (!entries?.length) return [];
  const haystack = foldCase(texts.join('\n'));
  if (!haystack.trim()) return [];
  const out: string[] = [];
  let chars = 0;
  for (const e of entries) {
    if (!e.on || out.length >= LORE_LIMITS.perTurn) continue;
    const hit = e.keys.some((key) => {
      const k = foldCase(key.trim());
      if (!k) return false;
      const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}`, 'u').test(haystack);
    });
    if (!hit || chars + e.text.length > LORE_LIMITS.turnChars) continue;
    out.push(e.text);
    chars += e.text.length;
  }
  return out;
}
