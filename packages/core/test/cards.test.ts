import {
  CARD_MAX_BYTES,
  type CardDraft,
  cardPng,
  foldCase,
  LORE_LIMITS,
  matchLore,
  parseCard,
  parseCardPng,
  pngTexts,
  toCard,
  toTavern,
  utf8ToBase64,
  withPngTexts,
} from '@rumpus/protocol';
import { describe, expect, it } from 'vitest';

/** A 1×1 PNG. */
const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
);

const draft: CardDraft = {
  name: 'Kâhya',
  handle: 'kahya',
  note: 'Discord botunun bakıcısı.',
  traits: ['careful', 'brief'],
  instructions: 'Sen {user} için Kâhya botuna bakarsın. Türkçe: ığüşöç İI.',
  summary: 'never',
  template: 'How to work:\n- {summary}',
  greeting: 'Merhaba {user}, Kâhya burada.',
  examples: 'Bot ayakta, 3 sunucu bağlı.',
  lore: [
    { keys: ['panel', 'dashboard'], text: 'Panel 8443 portunda çalışır.', on: true },
    { keys: ['yedek'], text: 'Yedekler her gece 03:00.', on: false },
  ],
};

describe('agent cards', () => {
  it('round-trips a Rumpus card as JSON', () => {
    const back = parseCard(JSON.stringify(toCard(draft)));
    expect(back).toEqual(draft);
  });

  it('round-trips through a PNG that SillyTavern can read too', () => {
    const png = cardPng(PNG, toCard({ ...draft, avatar: 'data:image/png;base64,AAAA' }));
    // Still a PNG with its end last.
    expect(Buffer.from(png.subarray(png.length - 8, png.length - 4)).toString('latin1')).toBe('IEND');
    expect(parseCardPng(png)).toEqual(draft);
    const tavern = JSON.parse(Buffer.from(pngTexts(png).chara ?? '', 'base64').toString('utf8'));
    expect(tavern.spec).toBe('chara_card_v2');
    expect(tavern.data.name).toBe('Kâhya');
    expect(tavern.data.first_mes).toBe('Merhaba {{user}}, Kâhya burada.');
    expect(tavern.data.character_book.entries[0].keys).toEqual(['panel', 'dashboard']);
    // Writing again replaces the chunks instead of adding more.
    const twice = cardPng(png, toCard(draft));
    expect(Object.keys(pngTexts(twice)).sort()).toEqual(['chara', 'rumpus']);
  });

  it('reads a SillyTavern v2 card inside a PNG', () => {
    const v2 = {
      spec: 'chara_card_v2',
      spec_version: '2.0',
      data: {
        name: 'Seraphina',
        description: '{{char}} is a guardian of the forest.',
        personality: 'kind, calm',
        scenario: '{{user}} wakes up in a glade.',
        first_mes: '*{{char}} smiles at {{user}}.*',
        mes_example: '<START>\n{{user}}: Who are you?\n{{char}}: A friend.',
        creator_notes: 'A gentle healer.',
        system_prompt: '{{original}} Stay in character.',
        post_history_instructions: '',
        character_book: {
          entries: [
            { keys: ['glade'], content: 'The glade hides {{char}}’s home.', enabled: true },
            { keys: ['secret'], content: 'Off entry.', enabled: false },
            { keys: [], content: 'No keys, dropped.' },
          ],
        },
        extensions: {},
      },
    };
    const card = parseCardPng(withPngTexts(PNG, { chara: utf8ToBase64(JSON.stringify(v2)) }));
    expect(card?.name).toBe('Seraphina');
    expect(card?.handle).toBe('seraphina');
    expect(card?.instructions).toBe(
      'Seraphina is a guardian of the forest.\n\nPersonality: kind, calm\n\nScenario: {user} wakes up in a glade.\n\nStay in character.',
    );
    expect(card?.greeting).toBe('*Seraphina smiles at {user}.*');
    expect(card?.examples).toBe('{user}: Who are you?\nSeraphina: A friend.');
    expect(card?.note).toBe('A gentle healer.');
    expect(card?.lore).toEqual([
      { keys: ['glade'], text: 'The glade hides Seraphina’s home.', on: true },
      { keys: ['secret'], text: 'Off entry.', on: false },
    ]);
  });

  it('reads SillyTavern v3 and v1 JSON', () => {
    const v3 = parseCard(
      JSON.stringify({ spec: 'chara_card_v3', spec_version: '3.0', data: { name: 'Aqua', first_mes: 'Hi!' } }),
    );
    expect(v3?.name).toBe('Aqua');
    expect(v3?.greeting).toBe('Hi!');
    const v1 = parseCard(JSON.stringify({ name: 'Old', description: 'From v1.', first_mes: '' }));
    expect(v1?.instructions).toBe('From v1.');
    expect(parseCard('{"hello": 1}')).toBeUndefined();
    expect(parseCard('not json')).toBeUndefined();
  });

  it('never carries rights, and cuts what is too long', () => {
    const card = parseCard(
      JSON.stringify({
        rumpus: 'agent-card',
        v: 1,
        name: 'X'.repeat(80),
        handle: 'Bad Handle!',
        mode: 'full',
        folder: 'C:\\Windows',
        access: { who: 'members', maxMode: 'full', approveOthers: true },
        account: 'acc',
        traits: ['careful', 'fast', 'nope'],
        instructions: 'i'.repeat(30_000),
        summary: 'sometimes',
        lore: Array.from({ length: 100 }, (_, i) => ({ keys: [`k${i}`], text: 't' })),
        avatar: 'javascript:alert(1)',
      }),
    ) as CardDraft & Record<string, unknown>;
    expect(card.name).toHaveLength(40);
    expect(card.handle).toBe('bad-handle');
    for (const key of ['mode', 'folder', 'access', 'account']) expect(card[key]).toBeUndefined();
    // The later of two opposite presets wins; unknown ones drop.
    expect(card.traits).toEqual(['fast']);
    expect(card.instructions).toHaveLength(20_000);
    expect(card.summary).toBeUndefined();
    expect(card.lore).toHaveLength(LORE_LIMITS.entries);
    expect(card.avatar).toBeUndefined();
  });

  it('refuses a PNG that is too large or not a PNG', () => {
    expect(parseCardPng(new Uint8Array(CARD_MAX_BYTES + 1))).toBeUndefined();
    expect(parseCardPng(new Uint8Array([1, 2, 3]))).toBeUndefined();
    expect(parseCardPng(PNG)).toBeUndefined();
  });

  it('keeps a Rumpus card’s own fields when SillyTavern saved it again', () => {
    const tavern = toTavern(toCard(draft)) as { data: Record<string, unknown> };
    tavern.data.description = 'edited in SillyTavern';
    expect(parseCard(JSON.stringify(tavern))?.instructions).toBe(draft.instructions);
  });
});

describe('the knowledge book', () => {
  const book = [
    { keys: ['panel'], text: 'A', on: true },
    { keys: ['İstanbul'], text: 'B', on: true },
    { keys: ['bot'], text: 'C', on: true },
    { keys: ['yedek'], text: 'D', on: false },
  ];

  it('matches at the start of a word, in any case, Turkish I included', () => {
    expect(matchLore(book, ['Paneli aç'])).toEqual(['A']);
    expect(matchLore(book, ['ISTANBUL ofisi'])).toEqual(['B']);
    expect(matchLore(book, ['istanbul'])).toEqual(['B']);
    expect(matchLore(book, ['botu yeniden başlat'])).toEqual(['C']);
    // Inside a word is not a match.
    expect(matchLore(book, ['robot'])).toEqual([]);
    // An entry that is off never matches.
    expect(matchLore(book, ['yedek al'])).toEqual([]);
    expect(foldCase('IıİiI')).toBe('iiiii');
  });

  it('keeps to the per-turn limits', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ keys: ['x'], text: `${i}`, on: true }));
    expect(matchLore(many, ['x'])).toHaveLength(LORE_LIMITS.perTurn);
    const big = [
      { keys: ['x'], text: 'a'.repeat(4000), on: true },
      { keys: ['x'], text: 'b'.repeat(4000), on: true },
      { keys: ['x'], text: 'c', on: true },
    ];
    expect(matchLore(big, ['x']).map((t) => t[0])).toEqual(['a', 'c']);
    expect(matchLore(undefined, ['x'])).toEqual([]);
  });
});
