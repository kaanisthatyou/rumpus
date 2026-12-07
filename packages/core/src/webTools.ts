// Advisors' web tools (PLAN.md 5.26): reading a page, and searching through the person's own SearXNG. They only
// read, but a page's address comes from a model (and from whatever text it read), so a page is fetched only from a
// public address: the name is resolved first and every address it resolves to must be public (no loopback, private,
// link-local, Tailscale or multicast ranges), again at every redirect. The search address is the person's own
// setting, so it may be on this computer, the local network or Tailscale. Results are capped and marked as data.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { LlmCall, LlmTool } from '@rumpus/protocol';

export const WEB_TOOLS: LlmTool[] = [
  {
    name: 'web_search',
    description: 'Searches the web. Returns the titles, addresses and short snippets of the top results.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'read_page',
    description: 'Reads a public web page (http or https) as plain text, shortened when long.',
    parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
  },
];

/** The web tools an advisor gets: searching only when a search address is set. */
export function webTools(search: string): LlmTool[] {
  return search ? WEB_TOOLS : WEB_TOOLS.filter((t) => t.name !== 'web_search');
}

export const isWebTool = (name: string) => WEB_TOOLS.some((t) => t.name === name);

const MAX_BYTES = 2_000_000;
const MAX_TEXT = 8000;
const TIMEOUT_MS = 12_000;
const REDIRECTS = 4;
const RESULTS = 6;
const AGENT = 'Mozilla/5.0 (compatible; Rumpus advisor)';

class WebRefusal extends Error {}

export type Resolve = (host: string) => Promise<string[]>;
const resolveAll: Resolve = async (host) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

function publicV4(ip: string): boolean {
  const [a = 0, b = 0, c = 0] = ip.split('.').map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // shared space, Tailscale's addresses
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast and reserved
  );
}

/** True for an address on the public internet. */
export function publicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return publicV4(ip);
  if (kind !== 6) return false;
  const v6 = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6)?.[1];
  if (mapped) return publicV4(mapped);
  if (v6 === '::' || v6 === '::1' || v6.startsWith('::ffff:')) return false;
  const head = Number.parseInt(v6.split(':')[0] || '0', 16);
  return !(
    (head & 0xfe00) === 0xfc00 || // unique local, Tailscale's fd7a:…
    (head & 0xffc0) === 0xfe80 || // link-local
    (head & 0xff00) === 0xff00 // multicast
  );
}

async function checked(raw: string, resolve: Resolve): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new WebRefusal('not a web address');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new WebRefusal('only http and https');
  if (url.username || url.password) throw new WebRefusal('no addresses with credentials');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : await resolve(host);
  } catch {
    throw new WebRefusal(`unknown host: ${host}`);
  }
  if (addresses.length === 0 || !addresses.every(publicAddress)) throw new WebRefusal('not a public address');
  return url;
}

async function body(res: Response, limit = MAX_BYTES): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.byteLength;
    if (size >= limit) {
      await reader.cancel();
      break;
    }
  }
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, limit));
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** A page's readable text: its title, then its text without scripts, styles and tags. */
export function htmlText(html: string): string {
  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? '');
  const text = decode(
    html
      .replace(/<(script|style|noscript|svg|head|template|iframe)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/pre|\/blockquote)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return title ? `${title}\n\n${text}` : text;
}

const cap = (text: string, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}\n… (shortened)` : text);

export interface WebDeps {
  /** The SearXNG address from Settings; empty: no search. */
  search: string;
  fetch?: typeof fetch;
  resolve?: Resolve;
}

export async function readPage(raw: string, deps: WebDeps): Promise<string> {
  const get = deps.fetch ?? fetch;
  let url = await checked(raw, deps.resolve ?? resolveAll);
  for (let hop = 0; hop <= REDIRECTS; hop++) {
    const res = await get(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': AGENT, accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5' },
    });
    const next = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && next) {
      await res.body?.cancel();
      url = await checked(new URL(next, url).toString(), deps.resolve ?? resolveAll);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new WebRefusal(`HTTP ${res.status}`);
    }
    const type = res.headers.get('content-type') ?? '';
    if (type && !/text\/|json|xml/i.test(type)) {
      await res.body?.cancel();
      throw new WebRefusal(`not text: ${type.split(';')[0]}`);
    }
    const raw = await body(res);
    return cap(`${url.toString()}\n\n${/html/i.test(type) || /^\s*</.test(raw) ? htmlText(raw) : raw.trim()}`);
  }
  throw new WebRefusal('too many redirects');
}

interface SearxResult {
  title?: unknown;
  url?: unknown;
  content?: unknown;
}

export async function webSearch(query: string, deps: WebDeps): Promise<string> {
  const q = query.trim().slice(0, 300);
  if (!q) throw new WebRefusal('empty query');
  if (!deps.search) throw new WebRefusal('no search address in Settings');
  const url = new URL(`${deps.search.replace(/\/+$/, '')}/search`);
  url.searchParams.set('q', q);
  url.searchParams.set('format', 'json');
  const res = await (deps.fetch ?? fetch)(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': AGENT, accept: 'application/json' },
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new WebRefusal(`search answered HTTP ${res.status}`);
  }
  let data: { results?: SearxResult[] };
  try {
    data = JSON.parse(await body(res)) as { results?: SearxResult[] };
  } catch {
    throw new WebRefusal('search answer is not JSON (is format=json on?)');
  }
  const lines = (data.results ?? [])
    .filter((r) => typeof r.url === 'string')
    .slice(0, RESULTS)
    .map((r, i) => {
      const snippet = typeof r.content === 'string' ? r.content.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
      return `${i + 1}. ${String(r.title ?? '').trim()}\n   ${String(r.url)}${snippet ? `\n   ${snippet}` : ''}`;
    });
  return lines.length ? cap(lines.join('\n')) : 'No results.';
}

/** Runs one web tool call; a refusal comes back as the tool's text, so the model can go on. */
export async function runWebTool(call: LlmCall, deps: WebDeps): Promise<string> {
  try {
    if (call.name === 'web_search') return await webSearch(String(call.args.query ?? ''), deps);
    if (call.name === 'read_page') return await readPage(String(call.args.url ?? ''), deps);
    return `Unknown tool: ${call.name}`;
  } catch (e) {
    if (e instanceof WebRefusal) return `Refused: ${e.message}`;
    const name = (e as Error)?.name;
    return name === 'TimeoutError' || name === 'AbortError'
      ? 'Failed: the page did not answer in time'
      : `Failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`;
  }
}
