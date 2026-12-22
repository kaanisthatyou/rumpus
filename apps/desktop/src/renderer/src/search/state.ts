// The message search's own state (PLAN.md 5.29): the line being typed, the filters that became chips, and how the
// results are shown. It outlives the panel, so a search is still there when the panel opens again.
import { readSearch, type SearchFilter, type SearchNames } from '@rumpus/protocol';
import { create } from 'zustand';

interface SearchState {
  open: boolean;
  line: string;
  filters: SearchFilter[];
  sort: 'newest' | 'oldest';
  view: 'messages' | 'images';
  /** Changes when the field should take the focus (the shortcut pressed again). */
  focus: number;
}

const EMPTY: Pick<SearchState, 'line' | 'filters' | 'view'> = { line: '', filters: [], view: 'messages' };

export const useSearch = create<SearchState>(() => ({ open: false, sort: 'newest', focus: 0, ...EMPTY }));

export const openSearch = () => useSearch.setState((s) => ({ open: true, focus: s.focus + 1 }));
export const closeSearch = () => useSearch.setState({ open: false });
export const clearSearch = () => useSearch.setState(EMPTY);

const same = (a: SearchFilter, b: SearchFilter) => JSON.stringify(a) === JSON.stringify(b);

/** Adds filters: a day filter replaces the one of its kind, and nothing stands there twice. */
export function withFilters(now: SearchFilter[], more: SearchFilter[]): SearchFilter[] {
  let out = now;
  for (const f of more) {
    if ('day' in f) out = out.filter((x) => x.key !== f.key);
    if (!out.some((x) => same(x, f))) out = [...out, f];
  }
  return out;
}

/** The line as typed; a filter that is finished leaves it and becomes a chip. */
export function typeSearch(line: string, names: SearchNames, entered = false): void {
  const read = readSearch(line, names, entered);
  useSearch.setState((s) =>
    read.filters.length ? { line: read.rest, filters: withFilters(s.filters, read.filters) } : { line },
  );
}

/** A suggestion was picked: its chip takes the place of the filter being typed. */
export function pickFilter(filter: SearchFilter): void {
  useSearch.setState((s) => ({
    line: s.line.replace(/(^|\s)\p{L}+:(?:"[^"]*|\S*)$/u, '$1'),
    filters: withFilters(s.filters, [filter]),
    focus: s.focus + 1,
  }));
}

export const dropFilter = (filter: SearchFilter) =>
  useSearch.setState((s) => ({ filters: s.filters.filter((f) => f !== filter), focus: s.focus + 1 }));

/** Starts a filter in the line (`from:`), for its suggestions. */
export const startFilter = (word: string) =>
  useSearch.setState((s) => ({ line: `${s.line.trimEnd()} ${word}:`.trimStart(), focus: s.focus + 1 }));
