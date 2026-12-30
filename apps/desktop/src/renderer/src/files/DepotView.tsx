// The depot (PLAN.md 5.32): every file and picture of the workspace in one list, by name, with its place.
import { FILES_CHANNEL, type FileEntry, fileExt, fileKind } from '@rumpus/protocol';
import { Button, Icon, IconButton, Segmented } from '@rumpus/ui';
import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dayLabel } from '../channel/format';
import { useApp } from '../store';
import { CopyButton, DownloadButton, FileStateLine, openFile, Poster, StagedTile } from './FileView';
import { addToDepot, askRemove, loadDepot, loadFiles, onPhone, sizeText, useFiles } from './state';

const FILTERS = ['all', 'image', 'doc', 'other'] as const;
type Filter = (typeof FILTERS)[number];
const groupOf = (name: string): Filter => {
  const kind = fileKind(name);
  return kind === 'image' ? 'image' : kind === 'text' || kind === 'pdf' ? 'doc' : 'other';
};
function Row({ f, folder, onOpen }: { f: FileEntry; folder: string | undefined; onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const channel = useApp((s) => s.workspace?.channels.find((c) => c.id === f.channelId)?.name);
  const by = f.author.kind === 'system' ? '' : f.author.name;
  const day = dayLabel(f.created, i18n.language, t('channel.today'), t('channel.yesterday'));
  const place = onPhone ? undefined : f.path;
  // Noted where it lies, outside the depot's folder: there is nothing to download, only a place to show.
  const linked = Boolean(place && folder && !place.startsWith(folder));
  return (
    <li className="drow">
      <button type="button" className="drow__open" aria-label={f.name} onClick={onOpen}>
        {onPhone && f.here && fileKind(f.name) === 'video' ? (
          <Poster item={f} />
        ) : (
          <span className="drow__ext l-mono">{fileExt(f.name).slice(0, 5) || '?'}</span>
        )}
        <span className="drow__text">
          <b>{f.name}</b>
          {place && (
            <span className="drow__place l-mono" title={place}>
              {place}
            </span>
          )}
          {f.here ? null : f.mine ? (
            <span className="fstate is-bad">{t('files.moved')}</span>
          ) : (
            <FileStateLine item={f} />
          )}
        </span>
        <span className="drow__meta l-mono">{[sizeText(f.size), by, day].filter(Boolean).join(' · ')}</span>
      </button>
      <span className="factions">
        {fileKind(f.name) === 'text' && (
          <span className="is-extra">
            <CopyButton item={f} />
          </span>
        )}
        {f.channelId !== FILES_CHANNEL && channel && (
          <IconButton
            size="sm"
            icon="chat"
            label={t('files.toMessage', { channel })}
            onClick={() => void useApp.getState().jumpTo(f.channelId, f.message)}
          />
        )}
        {f.mine && (
          <IconButton
            className="is-extra"
            size="sm"
            icon="trash"
            label={t('files.remove')}
            onClick={() => askRemove(f)}
          />
        )}
        {place && (
          <IconButton
            size="sm"
            icon="folder"
            label={t('files.showInFolder')}
            onClick={() => void window.rumpus.shell.showInFolder(place)}
          />
        )}
        {!linked && <DownloadButton item={f} />}
      </span>
    </li>
  );
}

export function DepotView() {
  const { t } = useTranslation();
  const list = useFiles((s) => s.list);
  const staged = useFiles((s) => s.staged.depot);
  const depot = useFiles((s) => s.depot);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [over, setOver] = useState(false);
  const [shown, setShown] = useState(120);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    useFiles.setState({ list: undefined, depot: undefined });
    void loadFiles();
    void loadDepot();
    // Nobody looks at the list any more: it need not follow every message.
    return () => useFiles.setState({ list: undefined });
  }, []);
  const found = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return (list ?? []).filter(
      (f) => (filter === 'all' || groupOf(f.name) === filter) && (!q || f.name.toLocaleLowerCase().includes(q)),
    );
  }, [list, query, filter]);
  const drop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setOver(false);
    void addToDepot([...e.dataTransfer.files]);
  };
  return (
    <main
      className={`chat depot ${over ? 'is-dropping' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={drop}
    >
      <header className="chat__head">
        <h2>
          <Icon name="cube" size={15} />
          {t('shell.depot')}
        </h2>
        <span className="chat__topic">{list ? t('files.count', { count: list.length }) : ''}</span>
      </header>
      <div className="depot__scroll">
        <div className="depot__bar">
          <Button variant="primary" icon="plus" className="depot__add" onClick={() => input.current?.click()}>
            {t('files.add')}
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            aria-label={t('files.add')}
            onChange={(e) => {
              void addToDepot([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
          <span className="records__search depot__search">
            <Icon name="search" size={14} />
            <input
              value={query}
              placeholder={t('files.search')}
              aria-label={t('files.search')}
              onChange={(e) => setQuery(e.target.value)}
            />
          </span>
          <Segmented
            label={t('files.filter')}
            value={filter}
            onChange={setFilter}
            layoutId="depot-filter"
            options={FILTERS.map((value) => ({ value, label: t(`files.filters.${value}`) }))}
          />
          {!onPhone && (
            <IconButton
              icon="settings"
              label={t('files.settings')}
              onClick={() => useApp.setState({ settingsTab: 'storage' })}
            />
          )}
        </div>
        {!onPhone && depot && (
          <p className="depot__where l-mono" title={depot.folder}>
            <Icon name="folder" size={12} />
            {depot.folder}
          </p>
        )}
        {(staged?.length ?? 0) > 0 && (
          <div className="staging">
            {staged?.map((s) => (
              <StagedTile key={s.id} item={s} />
            ))}
          </div>
        )}
        {list && found.length === 0 ? (
          <section className="empty depot__empty">
            <span className="depot__zero l-mono">0</span>
            <p>{t(list.length ? 'files.noMatch' : 'files.empty')}</p>
          </section>
        ) : (
          <ul className="drows">
            {found.slice(0, shown).map((f, i) => (
              <Row key={`${f.message}/${f.hash}`} f={f} folder={depot?.folder} onOpen={() => openFile(found, i)} />
            ))}
          </ul>
        )}
        {found.length > shown && (
          <Button variant="quiet" onClick={() => setShown(shown + 120)}>
            {t('files.showMore')}
          </Button>
        )}
      </div>
      {over && <p className="depot__drop">{t('files.drop')}</p>}
    </main>
  );
}
