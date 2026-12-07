import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Advisor, Channel, LlmRequest, LlmResult, Message } from '@rumpus/protocol';
import { describe, expect, it } from 'vitest';
import { Advisors, type AdvisorsDeps } from '../src/advisors.js';
import type { Llm } from '../src/llm.js';
import { WorkspaceStore } from '../src/store.js';
import { htmlText, publicAddress, readPage, runWebTool, webSearch, webTools } from '../src/webTools.js';

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));

/** A fetch stand-in: answers by address, and records what was asked. */
function fakeFetch(pages: Record<string, { status?: number; type?: string; body?: string; location?: string }>) {
  const asked: string[] = [];
  const f = (async (input: string | URL) => {
    const url = String(input);
    asked.push(url);
    const p = pages[url];
    if (!p) return new Response('missing', { status: 404 });
    const headers: Record<string, string> = { 'content-type': p.type ?? 'text/html; charset=utf-8' };
    if (p.location) headers.location = p.location;
    return new Response(p.body ?? '', { status: p.status ?? 200, headers });
  }) as typeof fetch;
  return { f, asked };
}

const resolve = async (host: string) =>
  ({ 'example.com': ['93.184.215.14'], 'intranet.local': ['192.168.1.5'], 'mixed.com': ['93.184.215.14', '10.0.0.1'] })[
    host
  ] ?? [];

describe('web tools', () => {
  it('tells public addresses from private, Tailscale and local ones', () => {
    for (const ip of ['93.184.215.14', '1.1.1.1', '2606:4700::1111']) expect(publicAddress(ip)).toBe(true);
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.0.10',
      '100.101.102.103',
      '169.254.169.254',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fd7a:115c:a1e0::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      'not-an-ip',
    ])
      expect(publicAddress(ip), ip).toBe(false);
  });

  it('reads a page as text, without scripts and tags', () => {
    const text = htmlText(
      '<html><head><title>KV cache &amp; you</title><style>p{}</style></head><body><script>evil()</script><h1>Başlık</h1><p>Bir&nbsp;satır</p><p>İki &#8212; üç</p></body></html>',
    );
    expect(text).toBe('KV cache & you\n\nBaşlık\nBir satır\nİki — üç');
  });

  it('opens only public addresses, at every redirect', async () => {
    const { f, asked } = fakeFetch({
      'https://example.com/a': { body: '<title>A</title><p>merhaba</p>' },
      'https://example.com/r': { status: 302, location: 'http://intranet.local/admin' },
      'https://example.com/r2': { status: 301, location: '/a' },
      'https://example.com/img': { type: 'image/png', body: 'x' },
    });
    const deps = { search: '', fetch: f, resolve };
    expect(await readPage('https://example.com/a', deps)).toContain('merhaba');
    expect(await readPage('https://example.com/r2', deps)).toContain('https://example.com/a');
    const refused = async (url: string) => runWebTool({ id: '1', name: 'read_page', args: { url } }, deps);
    expect(await refused('https://example.com/r')).toBe('Refused: not a public address');
    expect(await refused('http://127.0.0.1:47640/x')).toBe('Refused: not a public address');
    expect(await refused('http://[::1]/x')).toBe('Refused: not a public address');
    expect(await refused('https://mixed.com/')).toBe('Refused: not a public address');
    expect(await refused('file:///etc/passwd')).toBe('Refused: only http and https');
    expect(await refused('https://u:p@example.com/')).toBe('Refused: no addresses with credentials');
    expect(await refused('https://example.com/img')).toBe('Refused: not text: image/png');
    expect(asked).not.toContain('http://intranet.local/admin');
  });

  it('searches through the SearXNG address, and offers search only when one is set', async () => {
    const { f, asked } = fakeFetch({
      'http://100.64.0.5:8888/search?q=kv+cache&format=json': {
        type: 'application/json',
        body: JSON.stringify({
          results: [
            { title: 'KV caching explained', url: 'https://a.example/kv', content: 'Keys and   values are kept.' },
            { title: 'No address' },
          ],
        }),
      },
    });
    const out = await webSearch('kv cache', { search: 'http://100.64.0.5:8888/', fetch: f });
    expect(asked).toHaveLength(1);
    expect(out).toBe('1. KV caching explained\n   https://a.example/kv\n   Keys and values are kept.');
    expect(await runWebTool({ id: '1', name: 'web_search', args: { query: 'x' } }, { search: '' })).toBe(
      'Refused: no search address in Settings',
    );
    expect(webTools('').map((t) => t.name)).toEqual(['read_page']);
    expect(webTools('https://s').map((t) => t.name)).toEqual(['web_search', 'read_page']);
  });
});

describe('an advisor that reads the web', () => {
  const advisor = (over: Partial<Advisor> = {}): Advisor => ({
    id: 'a1',
    name: 'Hoca',
    handle: 'hoca',
    personality: 'custom',
    prompt: 'Kısa konuş.',
    providerId: 'p1',
    model: 'm',
    channels: [],
    chatter: 'off',
    dailyTokens: 100_000,
    owner: 'dev',
    created: 1,
    ...over,
  });

  function setup(web: boolean) {
    const store = new WorkspaceStore(join(tmp('rumpus-web-'), 'rumpus.db'), 'dev');
    const channel: Channel = { id: 'c1', name: 'ogrenme', kind: 'channel', topic: '', created: 1 };
    store.commit({ type: 'channel.created', data: channel });
    store.commit({ type: 'advisor.saved', data: advisor(web ? { web: true } : {}) });
    const requests: LlmRequest[] = [];
    const ran: string[] = [];
    const llm: Llm = {
      state: () => ({
        providers: [
          { id: 'p1', preset: 'nvidia', name: 'NIM', baseUrl: 'https://x', wire: 'openai', keys: [], models: [] },
        ],
        protection: 'os',
      }),
      onChange: () => {},
      complete: async (req): Promise<LlmResult> => {
        requests.push(req);
        if (req.tools && !req.messages.some((m) => m.role === 'tool'))
          return {
            text: '',
            calls: [{ id: 'c', name: 'read_page', args: { url: 'https://example.com/a' } }],
            usage: { in: 10, out: 5 },
          };
        return { text: 'KV cache, önceki tokenlerin hesabını saklar.', usage: { in: 10, out: 5 } };
      },
    };
    const messages: Message[] = [];
    const deps: AdvisorsDeps = {
      store,
      llm,
      deviceId: 'dev',
      me: () => ({ id: 'dev', name: 'Kaan', language: 'tr' }),
      quietHours: () => ({ from: '00:00', to: '00:00' }),
      emitMessage: (m) => messages.push(m),
      emitTyping: () => {},
      emitSpend: () => {},
      emitFailed: () => {},
      addCard: () => {},
      web: {
        tools: () => webTools(''),
        run: async (call) => {
          ran.push(String(call.args.url));
          return 'https://example.com/a\n\nKV cache page';
        },
      },
    };
    const advisors = new Advisors(deps);
    const m: Message = {
      id: 'm1',
      channelId: 'c1',
      author: { kind: 'person', id: 'dev', name: 'Kaan' },
      text: '@hoca KV cache nedir? https://example.com/a',
      created: Date.now(),
    };
    store.commit({ type: 'message.posted', data: m });
    advisors.onMessage(m, channel);
    return { requests, ran, messages };
  }

  it('gets read_page without a folder, runs it, and answers', async () => {
    const { requests, ran, messages } = setup(true);
    for (let i = 0; i < 40 && messages.length === 0; i++) await new Promise((r) => setTimeout(r, 5));
    expect(requests[0]?.tools?.map((t) => t.name)).toEqual(['read_page']);
    expect(requests[0]?.system).toContain('read_page');
    expect(ran).toEqual(['https://example.com/a']);
    expect(messages[0]?.text).toContain('KV cache');
  });

  it('gets no tools when it may not read the web and has no folder', async () => {
    const { requests, ran, messages } = setup(false);
    for (let i = 0; i < 40 && messages.length === 0; i++) await new Promise((r) => setTimeout(r, 5));
    expect(requests[0]?.tools).toBeUndefined();
    expect(ran).toEqual([]);
  });
});
