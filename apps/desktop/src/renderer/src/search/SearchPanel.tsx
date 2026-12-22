// Message search (PLAN.md 5.29), in the place of the crew panel: a field that takes words and filters, chips for
// the filters, suggestions while one is typed, and the messages found, by channel or as a grid of their images.
import {
  type Author,
  BRAND,
  type Channel,
  type FilterKey,
  handleOf,
  MESSAGE_HAS,
  type Message,
  type MessageHas,
  type MessageImage,
  markFound,
  readDay,
  readFilter,
  readSearch,
  type SearchFilter,
  type SearchNames,
  searchFold,
  toFind,
  type WorkspaceState,
} from '@rumpus/protocol';
import { Avatar, Button, Icon, IconButton, type IconName, Kbd } from '@rumpus/ui';
import { motion } from 'motion/react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { clock, dayLabel } from '../channel/format';
import { MessageImages, Picture } from '../channel/Reports';
import { bindings, comboLabel } from '../keys';
import { AgentAvatar } from '../people/AgentAvatar';
import { PersonAvatar } from '../people/people';
import { RefImage } from '../records/RecordsView';
import { core } from '../rpc';
import { useApp } from '../store';
import {
  clearSearch,
  closeSearch,
  dropFilter,
  openSearch,
  pickFilter,
  startFilter,
  typeSearch,
  useSearch,
} from './state';

const PAGE = 25;
const KEYS: { key: FilterKey; icon: IconName }[] = [
  { key: 'from', icon: 'user' },
  { key: 'in', icon: 'hash' },
  { key: 'has', icon: 'image' },
  { key: 'before', icon: 'clock' },
  { key: 'after', icon: 'clock' },
  { key: 'on', icon: 'clock' },
];
const HAS_ICON: Record<MessageHas, IconName> = { image: 'image', link: 'external', file: 'folder', code: 'terminal' };

/** The field in a channel's header that opens the search. */
export function SearchOpener() {
  const { t } = useTranslation();
  const open = useSearch((s) => s.open);
  const settings = useApp((s) => s.settings);
  if (open) return null;
  return (
    <button
      type="button"
      className="mfind-open"
      aria-label={t('find.title')}
      title={t('find.title')}
      onClick={openSearch}
    >
      <Icon name="search" size={14} />
      <span className="grow">{t('find.short')}</span>
      <Kbd>{comboLabel(bindings(settings).find)}</Kbd>
    </button>
  );
}

const channelName = (c: Channel, ws: WorkspaceState | undefined) =>
  ws?.agents.find((a) => c.kind === 'agent' && a.id === c.agentId)?.name ?? c.name;

/** Everyone and every channel a filter can name. */
function namesOf(ws: WorkspaceState | undefined): SearchNames {
  if (!ws) return { people: [], channels: [] };
  const people = new Map<string, string[]>();
  people.set(ws.me.id, [ws.me.name, handleOf(ws.me.name)]);
  for (const m of ws.members ?? []) people.set(m.device, [m.profile?.name || m.name, handleOf(m.name), m.name]);
  for (const a of [...ws.agents, ...ws.advisors]) people.set(a.id, [a.name, a.handle]);
  return {
    people: [...people].map(([id, names]) => ({ id, names })),
    channels: ws.channels.map((c) => {
      const agent = ws.agents.find((a) => c.kind === 'agent' && a.id === c.agentId);
      return { id: c.id, names: agent ? [agent.name, agent.handle] : [c.name] };
    }),
  };
}

/** The picture of whoever wrote a message or a filter names. */
function Face({ id, name, size }: { id: string; name: string; size: number }) {
  const agent = useApp((s) => s.workspace?.agents.find((a) => a.id === id));
  const advisor = useApp((s) => s.workspace?.advisors.some((a) => a.id === id));
  if (agent) return <AgentAvatar agent={agent} size={size} />;
  if (advisor || !id) return <Avatar name={name} size={size} />;
  return <PersonAvatar id={id} name={name} size={size} />;
}

const authorId = (a: Author) => (a.kind === 'system' ? '' : a.id);
const authorName = (a: Author) => (a.kind === 'system' ? BRAND.name : a.name);

/** A message as plain words, cut around the first match so that it is in sight. */
function snippet(text: string, query: string) {
  const plain = text
    .replace(/```\w*\n?/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`|]+|^#+\s|^>\s/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = markFound(plain, query);
  const before = parts[0] && !parts[0].hit && parts.length > 1 ? parts[0].text.length : 0;
  if (before <= 90) return markFound(plain.slice(0, 320), query);
  const from = plain.indexOf(' ', before - 70) + 1;
  return [{ text: '… ', hit: false }, ...markFound(plain.slice(from, from + 320), query)];
}

function Marked({ text, query }: { text: string; query: string }) {
  const parts = useMemo(() => snippet(text, query), [text, query]);
  let at = 0;
  return parts.map((p) => {
    at += p.text.length;
    return p.hit ? <mark key={at}>{p.text}</mark> : <span key={at}>{p.text}</span>;
  });
}

interface Suggestion {
  id: string;
  label: string;
  detail?: string;
  face: ReactNode;
  pick: () => void;
}

/** What the line can go on with: this channel, the filters, or the values of the filter being typed. */
function useSuggestions(open: { key: FilterKey; value: string } | undefined, names: SearchNames, fresh: boolean) {
  const { t, i18n } = useTranslation();
  const ws = useApp((s) => s.workspace);
  const here = useApp((s) => (s.view === 'channel' ? s.channelId : undefined));
  return useMemo<Suggestion[]>(() => {
    const icon = (name: IconName) => <Icon name={name} size={15} />;
    const channel = ws?.channels.find((c) => c.id === here);
    if (open) {
      const { key, value } = open;
      const typed = searchFold(value.replace(/^[@#]/, ''));
      const fits = (words: string[]) =>
        words.some((n) => searchFold(n).startsWith(typed) || searchFold(n).includes(` ${typed}`));
      if (key === 'from')
        return names.people
          .filter((p) => fits(p.names))
          .slice(0, 12)
          .map((p) => ({
            id: p.id,
            label: p.names[0] ?? '',
            detail: `@${p.names[1] ?? ''}`,
            face: <Face id={p.id} name={p.names[0] ?? ''} size={22} />,
            pick: () => pickFilter({ key, id: p.id }),
          }));
      if (key === 'in')
        return [...names.channels]
          .sort((a, b) => Number(b.id === here) - Number(a.id === here))
          .filter((c) => fits(c.names))
          .slice(0, 12)
          .map((c) => {
            const agent = ws?.channels.find((x) => x.id === c.id)?.kind === 'agent';
            return {
              id: c.id,
              label: c.names[0] ?? '',
              ...(c.id === here ? { detail: t('find.here') } : {}),
              face: icon(agent ? 'terminal' : 'hash'),
              pick: () => pickFilter({ key, id: c.id }),
            };
          });
      if (key === 'has') {
        const read = readFilter(key, value, names);
        return MESSAGE_HAS.filter((h) => fits([t(`find.has.${h}`), h]) || (read?.key === 'has' && read.what === h)).map(
          (what) => ({
            id: what,
            label: t(`find.has.${what}`),
            face: icon(HAS_ICON[what]),
            pick: () => pickFilter({ key, what }),
          }),
        );
      }
      const typedDay = readDay(value);
      const days = typedDay
        ? [{ day: typedDay, label: dayText(typedDay, i18n.language) }]
        : (['today', 'yesterday'] as const)
            .map((w) => ({ day: readDay(w) ?? '', label: t(`channel.${w}`) }))
            .filter((d) => fits([d.label]));
      return days.map((d) => ({
        id: d.day,
        label: d.label,
        face: icon('clock'),
        pick: () => pickFilter({ key, day: d.day }),
      }));
    }
    if (!fresh) return [];
    return [
      ...(channel
        ? [
            {
              id: 'here',
              label: t('find.onlyHere'),
              detail: `#${channelName(channel, ws)}`,
              face: icon('hash'),
              pick: () => pickFilter({ key: 'in', id: channel.id }),
            },
          ]
        : []),
      ...KEYS.map((k) => ({
        id: k.key,
        label: `${t(`find.words.${k.key}`)}:`,
        detail: t(`find.hints.${k.key}`),
        face: icon(k.icon),
        pick: () => startFilter(t(`find.words.${k.key}`)),
      })),
    ];
  }, [open, names, fresh, ws, here, t, i18n.language]);
}

function dayText(day: string, lang: string): string {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });
}

function FilterChip({ filter, names }: { filter: SearchFilter; names: SearchNames }) {
  const { t, i18n } = useTranslation();
  const list = filter.key === 'in' ? names.channels : names.people;
  const value =
    'id' in filter
      ? (list.find((x) => x.id === filter.id)?.names[0] ?? '?')
      : 'what' in filter
        ? t(`find.has.${filter.what}`)
        : dayText(filter.day, i18n.language);
  const word = t(`find.words.${filter.key}`);
  return (
    <span className="mfind__chip">
      <span className="mfind__key">{word}:</span>
      <b>{value}</b>
      <button
        type="button"
        aria-label={t('find.remove', { filter: `${word}: ${value}` })}
        onClick={() => dropFilter(filter)}
      >
        <Icon name="close" size={11} />
      </button>
    </span>
  );
}

const NO_IDS: string[] = [];

/** The references with a picture that a message carries. */
function usePictureRefs(message: Message): string[] {
  const records = useApp((s) => s.records);
  return useMemo(
    () => (message.refs ?? NO_IDS).filter((id) => records.some((r) => r.id === id && r.image)),
    [message.refs, records],
  );
}

function Hit({ message, query, onOpen }: { message: Message; query: string; onOpen: (m: Message) => void }) {
  const { t, i18n } = useTranslation();
  const refs = usePictureRefs(message);
  const name = authorName(message.author);
  return (
    <li className="mfind__hit">
      <button type="button" className="mfind__open" onClick={() => onOpen(message)}>
        <Face id={authorId(message.author)} name={name} size={28} />
        <span className="mfind__body">
          <span className="mfind__by">
            <b>{name}</b>
            <time className="l-mono">
              {dayLabel(message.created, i18n.language, t('channel.today'), t('channel.yesterday'))}{' '}
              {clock(message.created)}
            </time>
          </span>
          {message.title && <b className="mfind__title">{message.title}</b>}
          <span className="mfind__text">
            <Marked text={message.text} query={query} />
          </span>
        </span>
      </button>
      {(message.images?.length || refs.length > 0) && (
        <div className="mfind__pics">
          <MessageImages message={message} max={3} />
          {refs.map((id) => (
            <RefImage key={id} id={id} className="mfind__ref" />
          ))}
        </div>
      )}
    </li>
  );
}

/** One picture of the grid; it leads to its message. */
function Shot({
  message,
  image,
  record,
  onOpen,
}: {
  message: Message;
  image?: MessageImage;
  record?: string;
  onOpen: (m: Message) => void;
}) {
  const { t, i18n } = useTranslation();
  const label = `${authorName(message.author)} · ${dayLabel(message.created, i18n.language, t('channel.today'), t('channel.yesterday'))} ${clock(message.created)}`;
  return (
    <li>
      <button type="button" className="mfind__shot" aria-label={label} title={label} onClick={() => onOpen(message)}>
        {image && <Picture message={message.id} image={image} />}
        {record && <RefImage id={record} />}
      </button>
    </li>
  );
}

function Shots({ message, onOpen }: { message: Message; onOpen: (m: Message) => void }) {
  const refs = usePictureRefs(message);
  return (
    <>
      {message.images?.map((image) => (
        <Shot key={image.blob} message={message} image={image} onOpen={onOpen} />
      ))}
      {refs.map((id) => (
        <Shot key={id} message={message} record={id} onOpen={onOpen} />
      ))}
    </>
  );
}

interface Found {
  /** The search these belong to. */
  key: string;
  messages: Message[];
  total: number;
  failed?: boolean;
}

/** The results of a search, asked for a moment after the last change, and page by page. */
function useFound(key: string) {
  const [found, setFound] = useState<Found>();
  const [again, setAgain] = useState(0);
  const [adding, setAdding] = useState(false);
  const live = useRef(key);
  live.current = key;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `again` is the retry button
  useEffect(() => {
    if (!key) return setFound(undefined);
    let alive = true;
    const timer = setTimeout(() => {
      core
        .call('messages.find', { ...JSON.parse(key), limit: PAGE })
        .then((r) => alive && setFound({ key, ...r }))
        .catch(() => alive && setFound({ key, messages: [], total: 0, failed: true }));
    }, 180);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, again]);
  const more = async () => {
    if (!found || adding) return;
    setAdding(true);
    const next = await core
      .call('messages.find', { ...JSON.parse(key), limit: PAGE, offset: found.messages.length })
      .catch(() => undefined);
    setAdding(false);
    if (!next) return void useApp.setState({ error: 'internal' });
    if (live.current !== key) return;
    // A message that came in between moves the pages by one: nothing is shown twice.
    const have = new Set(found.messages.map((m) => m.id));
    setFound({
      key,
      messages: [...found.messages, ...next.messages.filter((m) => !have.has(m.id))],
      total: next.total,
    });
  };
  return { found, more, adding, retry: () => setAgain((n) => n + 1) };
}

/** `over`: drawn over the page instead of beside it; opening a result then puts the panel away. */
export function SearchPanel({ over = false }: { over?: boolean }) {
  const { t } = useTranslation();
  const { line, filters, sort, view, focus } = useSearch();
  const ws = useApp((s) => s.workspace);
  const jumpTo = useApp((s) => s.jumpTo);
  const input = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(0);
  const names = useMemo(() => namesOf(ws), [ws]);
  const read = useMemo(() => readSearch(line, names), [line, names]);

  const find = toFind(filters, read.text);
  const asks = Object.keys(find).length > 0;
  const key = asks ? JSON.stringify({ ...find, ...(view === 'images' ? { has: ['image'] } : {}), sort }) : '';
  const { found, more, adding, retry } = useFound(key);
  const suggestions = useSuggestions(read.open, names, !asks && !read.open);
  const listing = read.open !== undefined || !asks;
  const day = read.open && ['before', 'after', 'on'].includes(read.open.key);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `focus` changes when the field is asked for
  useEffect(() => {
    input.current?.focus();
  }, [focus]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new suggestions start from the first
  useEffect(() => setActive(0), [line, filters]);

  const open = (m: Message) => {
    if (over) closeSearch();
    void jumpTo(m.channelId, m.id);
  };
  const groups = useMemo(() => {
    const out: { id: string; channelId: string; messages: Message[] }[] = [];
    for (const m of found?.messages ?? []) {
      const last = out.at(-1);
      if (last?.channelId === m.channelId) last.messages.push(m);
      else out.push({ id: m.id, channelId: m.channelId, messages: [m] });
    }
    return out;
  }, [found]);
  const place = (id: string) => {
    const c = ws?.channels.find((x) => x.id === id);
    return c ? channelName(c, ws) : ws?.reportChannels?.includes(id) ? t('shell.reports') : '';
  };

  return (
    <motion.aside
      className={`mfind ${over ? 'mfind--over' : ''}`}
      aria-label={t('find.title')}
      initial={over ? { opacity: 0, x: 28 } : { opacity: 0 }}
      animate={{ opacity: 1, x: 0, transition: { duration: 0.16 } }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        closeSearch();
      }}
    >
      <div className="mfind__head">
        <div className="mfind__field">
          <Icon name="search" size={14} />
          <input
            ref={input}
            type="text"
            value={line}
            spellCheck={false}
            autoComplete="off"
            maxLength={300}
            aria-label={t('find.title')}
            placeholder={filters.length ? t('find.more') : t('find.title')}
            onChange={(e) => typeSearch(e.target.value, names)}
            onKeyDown={(e) => {
              const down = e.key === 'ArrowDown';
              if ((down || e.key === 'ArrowUp') && listing && suggestions.length) {
                e.preventDefault();
                setActive((n) => (n + (down ? 1 : suggestions.length - 1)) % suggestions.length);
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                const picked = listing ? suggestions[active] : undefined;
                if (picked) picked.pick();
                else typeSearch(line, names, true);
              } else if (e.key === 'Backspace' && !line) {
                const last = filters.at(-1);
                if (last) dropFilter(last);
              }
            }}
          />
          {(line || filters.length > 0) && (
            <button
              type="button"
              className="mfind__clear"
              aria-label={t('find.clear')}
              title={t('find.clear')}
              onClick={() => {
                clearSearch();
                input.current?.focus();
              }}
            >
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
        <IconButton icon="panelRight" label={t('find.close')} onClick={closeSearch} />
      </div>
      {filters.length > 0 && (
        <div className="mfind__chips">
          {filters.map((f) => (
            <FilterChip key={JSON.stringify(f)} filter={f} names={names} />
          ))}
        </div>
      )}
      {read.unknown.length > 0 && (
        <p className="mfind__note" role="status">
          {t('find.unknown', { filter: read.unknown.join(' ') })}
        </p>
      )}
      {listing ? (
        <div className="mfind__list">
          <h3>{t(read.open ? `find.hints.${read.open.key}` : 'find.narrow')}</h3>
          <ul aria-label={t('find.suggestions')}>
            {suggestions.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`mfind__option ${i === active ? 'is-active' : ''}`}
                  onPointerMove={() => setActive(i)}
                  onClick={s.pick}
                >
                  <span className="mfind__face">{s.face}</span>
                  <b>{s.label}</b>
                  {s.detail && <span className="mfind__detail">{s.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
          {day && read.open && (
            <label className="mfind__day">
              <span>{t('find.day')}</span>
              <input
                type="date"
                className="l-input"
                onChange={(e) => {
                  const picked = readDay(e.target.value);
                  const at = read.open?.key;
                  if (picked && Number(picked.slice(0, 4)) > 1999 && at && at !== 'from' && at !== 'in' && at !== 'has')
                    pickFilter({ key: at, day: picked });
                }}
              />
            </label>
          )}
          {suggestions.length === 0 && !day && <p className="mfind__none">{t('find.noValue')}</p>}
        </div>
      ) : (
        <>
          <div className="mfind__bar">
            <div className="mfind__tabs">
              {(['messages', 'images'] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => useSearch.setState({ view: v })}>
                  {t(`find.views.${v}`)}
                </button>
              ))}
            </div>
            <span className="grow" />
            <Button
              size="sm"
              variant="quiet"
              title={t('find.sort')}
              onClick={() => useSearch.setState({ sort: sort === 'newest' ? 'oldest' : 'newest' })}
            >
              {t(`find.sorts.${sort}`)}
            </Button>
          </div>
          <div className="mfind__results" aria-busy={found?.key !== key}>
            {!found ? (
              <p className="mfind__none">
                <span className="l-spinner" aria-hidden="true" /> {t('find.searching')}
              </p>
            ) : found.failed ? (
              <div className="mfind__none" role="alert">
                <p>{t('find.failed')}</p>
                <Button size="sm" icon="refresh" onClick={retry}>
                  {t('find.retry')}
                </Button>
              </div>
            ) : found.messages.length === 0 ? (
              <div className="mfind__none">
                <Icon name="search" size={20} />
                <p>{t('find.none')}</p>
              </div>
            ) : (
              <>
                <p className="mfind__count" role="status">
                  {t('find.count', { count: found.total })}
                </p>
                {view === 'images' ? (
                  <ul className="mfind__grid" aria-label={t('find.views.images')}>
                    {found.messages.map((m) => (
                      <Shots key={m.id} message={m} onOpen={open} />
                    ))}
                  </ul>
                ) : (
                  groups.map((g) => (
                    <section key={g.id}>
                      <h3>
                        <Icon name="hash" size={12} />
                        {place(g.channelId)}
                      </h3>
                      <ul aria-label={place(g.channelId)}>
                        {g.messages.map((m) => (
                          <Hit key={m.id} message={m} query={read.text} onOpen={open} />
                        ))}
                      </ul>
                    </section>
                  ))
                )}
                {found.messages.length < found.total && found.key === key && (
                  <Button size="sm" className="mfind__next" busy={adding} onClick={() => void more()}>
                    {t('find.next')}
                  </Button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </motion.aside>
  );
}
