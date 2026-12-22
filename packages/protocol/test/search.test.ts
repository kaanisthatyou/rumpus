import { describe, expect, it } from 'vitest';
import { markFound, readDay, readSearch, type SearchNames, searchTerms, toFind } from '../src/index.js';

const now = new Date(2026, 11, 22, 14, 0);
const names: SearchNames = {
  people: [
    { id: 'p1', names: ['Kaan Ofis', 'kaan-ofis'] },
    { id: 'a1', names: ['Işık', 'isik'] },
  ],
  channels: [{ id: 'c1', names: ['genel'] }],
};

describe('a search line', () => {
  it('takes finished filters out of the words, in both languages', () => {
    const tr = readSearch('kimden:@kaan-ofis kart kanal:#genel içeren:görsel tasarımı', names, false, now);
    expect(tr.filters).toEqual([
      { key: 'from', id: 'p1' },
      { key: 'in', id: 'c1' },
      { key: 'has', what: 'image' },
    ]);
    expect(tr.text).toBe('kart tasarımı');
    expect(tr.rest).toBe('kart tasarımı');
    const en = readSearch('from:"Kaan Ofis" has:link on:2026-12-01', names, true, now);
    expect(en.filters).toEqual([
      { key: 'from', id: 'p1' },
      { key: 'has', what: 'link' },
      { key: 'on', day: '2026-12-01' },
    ]);
    expect(en.text).toBe('');
  });

  it('keeps the filter being typed for suggestions, and out of the words', () => {
    const r = readSearch('kart kimden:ka', names, false, now);
    expect(r).toMatchObject({ open: { key: 'from', value: 'ka' }, text: 'kart', filters: [], rest: 'kart kimden:ka' });
    expect(readSearch('from:"Kaan O', names, false, now).open).toEqual({ key: 'from', value: 'Kaan O' });
  });

  it('says which filter names nothing, and leaves other colons alone', () => {
    expect(readSearch('from:nobody kart', names, false, now)).toMatchObject({ unknown: ['from:nobody'], text: 'kart' });
    expect(readSearch('tarih:31.02.2026', names, true, now).unknown).toEqual(['tarih:31.02.2026']);
    expect(readSearch('see https://a.b/c note:x', names, true, now).text).toBe('see https://a.b/c note:x');
  });

  it('matches names whatever their I', () => {
    expect(readSearch('KİMDEN:IŞIK', names, true, now).filters).toEqual([{ key: 'from', id: 'a1' }]);
  });

  it('reads days', () => {
    expect(readDay('dün', now)).toBe('2026-12-21');
    expect(readDay('BUGÜN', now)).toBe('2026-12-22');
    expect(readDay('5.1', now)).toBe('2026-01-05');
    expect(readDay('2026-13-01', now)).toBeUndefined();
  });

  it('turns days into local moments', () => {
    expect(
      toFind(
        [
          { key: 'after', day: '2026-12-01' },
          { key: 'before', day: '2026-12-10' },
        ],
        ' kart ',
      ),
    ).toEqual({ text: 'kart', since: +new Date(2026, 11, 2), until: +new Date(2026, 11, 10) });
    expect(toFind([{ key: 'on', day: '2026-12-31' }], '')).toEqual({
      since: +new Date(2026, 11, 31),
      until: +new Date(2027, 0, 1),
    });
  });

  it('marks what matched', () => {
    expect(markFound('Bir ISPARTA, ısparta’da', 'isparta')).toEqual([
      { text: 'Bir ', hit: false },
      { text: 'ISPARTA', hit: true },
      { text: ', ', hit: false },
      { text: 'ısparta', hit: true },
      { text: '’da', hit: false },
    ]);
    expect(searchTerms('"iki kelime" Üç ?')).toEqual([['iki', 'kelime'], ['uc']]);
  });
});
