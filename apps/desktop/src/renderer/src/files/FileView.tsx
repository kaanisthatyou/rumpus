// How a file looks in a chat, and full size over the page (PLAN.md 5.32).
import { fileExt, fileKind, type Message } from '@rumpus/protocol';
import { Icon, IconButton, Spinner } from '@rumpus/ui';
import { motion } from 'motion/react';
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import {
  askRemove,
  bring,
  copyText,
  download,
  dropLink,
  dropPreview,
  type FileItem,
  itemsOf,
  onPhone,
  saveAs,
  showInFolder,
  sizeText,
  useFile,
  usePreview,
  useText,
  whyFailed,
} from './state';

export const openFile = (items: FileItem[], index: number) => useApp.setState({ lightbox: { items, index } });

export function CopyButton({ item }: { item: FileItem }) {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  return (
    <IconButton
      size="sm"
      icon={done ? 'check' : 'copy'}
      label={t(done ? 'common.copied' : 'files.copyAll')}
      onClick={async (e) => {
        e.stopPropagation();
        if (!(await copyText(item))) return;
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    />
  );
}

export function DownloadButton({ item, size = 'sm' }: { item: FileItem; size?: 'sm' | 'md' }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <IconButton
      size={size}
      icon="download"
      label={t('files.download', { name: item.name })}
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        await download(item);
        setBusy(false);
      }}
    />
  );
}

/** Where a file is when it is not here: on its way, or on whose computer. */
export function FileStateLine({ item }: { item: FileItem }) {
  const { t } = useTranslation();
  const { status, move } = useFile(item);
  if (status === 'loading' && move) {
    const part = move.size ? (move.received ?? 0) / move.size : 0;
    return (
      <span className="fstate" role="status">
        <span className="fstate__bar">
          <span style={{ width: `${Math.round(part * 100)}%` }} />
        </span>
        {Math.round(part * 100)}%
      </span>
    );
  }
  if (status === 'failed') return <span className="fstate is-bad">{whyFailed(move)}</span>;
  if (status === 'elsewhere') return <span className="fstate">{t('files.elsewhere')}</span>;
  return null;
}

/** A picture drawn from its address, holding its room before it is there. */
export function FileImage({ item, className }: { item: FileItem; className?: string }) {
  const { t } = useTranslation();
  const { url, status } = useFile(item);
  if (url)
    return (
      <img
        className={`${className ?? ''} pic`}
        src={url}
        alt={item.caption ?? item.name}
        draggable={false}
        onError={() => dropLink(item)}
      />
    );
  return (
    <span
      className={`${className ?? ''} pic ${status === 'asking' || status === 'loading' ? 'is-loading' : 'is-missing'}`}
      title={status === 'elsewhere' ? t('files.elsewhere') : undefined}
    >
      {(status === 'elsewhere' || status === 'failed') && <Icon name="image" size={18} />}
    </span>
  );
}

function TextFile({ item, onOpen }: { item: FileItem; onOpen: () => void }) {
  const { t } = useTranslation();
  const { status } = useFile(item);
  const found = useText(item, status === 'here');
  const [open, setOpen] = useState(false);
  const lines = found?.text.split('\n') ?? [];
  const more = lines.length > 12;
  return (
    <div className="ftext">
      <header>
        <button type="button" className="ftext__name" onClick={onOpen}>
          <Icon name="book" size={13} />
          <b>{item.name}</b>
          <span className="l-mono">{sizeText(item.size)}</span>
        </button>
        <span className="factions">
          <CopyButton item={item} />
          <DownloadButton item={item} />
        </span>
      </header>
      {found ? (
        <pre className="l-selectable">{(open ? lines.slice(0, 400) : lines.slice(0, 12)).join('\n')}</pre>
      ) : (
        <FileStateLine item={item} />
      )}
      {more && (
        <button
          type="button"
          className="ftext__more"
          aria-expanded={open}
          onClick={() => (open && lines.length > 400 ? onOpen() : setOpen(!open))}
        >
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} />
          {t(open ? 'files.less' : 'files.more', { count: lines.length - 12 })}
        </button>
      )}
    </div>
  );
}

function FileCard({ item, onOpen }: { item: FileItem; onOpen?: () => void }) {
  return (
    <div className="fcard">
      <button type="button" className="fcard__open" onClick={onOpen ?? (() => void download(item))}>
        <span className="fcard__ext l-mono">{fileExt(item.name).slice(0, 5) || '?'}</span>
        <span className="fcard__text">
          <b>{item.name}</b>
          <span className="l-mono">{sizeText(item.size)}</span>
          <FileStateLine item={item} />
        </span>
      </button>
      <span className="factions">
        <DownloadButton item={item} />
      </span>
    </div>
  );
}

/** A video's still picture on a phone, asked for once it is about to be seen. */
export function Poster({ item }: { item: FileItem }) {
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const eye = new IntersectionObserver((all) => all.some((e) => e.isIntersecting) && setSeen(true), {
      rootMargin: '200px',
    });
    eye.observe(box.current);
    return () => eye.disconnect();
  }, []);
  const still = usePreview(item, 'poster', seen);
  return (
    <span ref={box} className="fposter">
      {still.state === 'ready' && (
        <img src={still.url} alt="" draggable={false} onError={() => dropPreview(item, 'poster')} />
      )}
      <span className="fposter__play" />
    </span>
  );
}

/** A video in a phone's chat: its picture only, so that a chat full of videos loads none of them. */
function VideoTile({ item, onOpen }: { item: FileItem; onOpen: () => void }) {
  const { status } = useFile(item);
  if (status === 'elsewhere' || status === 'loading' || status === 'failed')
    return <FileCard item={item} onOpen={onOpen} />;
  return (
    <div className="fmedia fmedia--video">
      <button type="button" className="fmedia__open" aria-label={item.name} onClick={onOpen}>
        <Poster item={item} />
      </button>
      <footer>
        <b>{item.name}</b>
        <span className="l-mono">{sizeText(item.size)}</span>
        <DownloadButton item={item} />
      </footer>
    </div>
  );
}

/** A video opened on a phone: its small copy, and the file itself when there is none or the person asks for it. */
function PhoneVideo({ item, url }: { item: FileItem; url: string }) {
  const { t } = useTranslation();
  const still = usePreview(item, 'poster', true);
  const small = usePreview(item, 'small', true);
  const [whole, setWhole] = useState(false);
  const original = whole || small.state === 'none';
  const src = original ? url : small.state === 'ready' ? small.url : undefined;
  const poster = still.state === 'ready' ? still.url : undefined;
  return (
    <div className="pvideo">
      {src ? (
        // biome-ignore lint/a11y/useMediaCaption: a file someone sent has no caption track
        <video
          key={src}
          src={src}
          poster={poster}
          controls
          autoPlay
          playsInline
          preload="metadata"
          onError={() => (original ? dropLink(item) : (dropPreview(item, 'small'), setWhole(true)))}
        />
      ) : (
        <span className="pvideo__wait" role="status">
          {poster && <img src={poster} alt="" draggable={false} />}
          <span>
            <Spinner /> {t('files.preparing')}
          </span>
        </span>
      )}
      {!original && (
        <span className="pvideo__more">
          {small.state === 'ready' && (
            <button type="button" onClick={() => saveAs(small.url, item.name.replace(/\.[^.]*$/, '-small.mp4'))}>
              {t('files.downloadSmall', { amount: sizeText(small.size) })}
            </button>
          )}
          <button type="button" onClick={() => setWhole(true)}>
            {t('files.playOriginal', { amount: sizeText(item.size) })}
          </button>
        </span>
      )}
    </div>
  );
}

function Media({ item }: { item: FileItem }) {
  const { url } = useFile(item);
  if (!url) return <FileCard item={item} />;
  return (
    <div className={`fmedia fmedia--${fileKind(item.name)}`}>
      {fileKind(item.name) === 'video' ? (
        // biome-ignore lint/a11y/useMediaCaption: a file someone sent has no caption track
        <video src={url} controls preload="metadata" playsInline onError={() => dropLink(item)} />
      ) : (
        // biome-ignore lint/a11y/useMediaCaption: a file someone sent has no caption track
        <audio src={url} controls preload="metadata" onError={() => dropLink(item)} />
      )}
      <footer>
        <b>{item.name}</b>
        <span className="l-mono">{sizeText(item.size)}</span>
        <DownloadButton item={item} />
      </footer>
    </div>
  );
}

/** Everything a message carries: pictures large, texts readable, the rest as cards. */
export function MessageFiles({ message }: { message: Message }) {
  const { t } = useTranslation();
  const items = itemsOf(message);
  if (items.length === 0) return null;
  const pictures = items.filter((i) => fileKind(i.name) === 'image');
  const rest = items.filter((i) => fileKind(i.name) !== 'image');
  const open = (item: FileItem) => openFile(items, items.indexOf(item));
  const one = pictures.length === 1 ? pictures[0] : undefined;
  // As large as the chat allows, never larger than it is, and its room is kept before it arrives.
  const fit = (w = 480, h = 300) => Math.round(w * Math.min(1, 520 / w, 420 / h));
  return (
    <div className="files">
      {pictures.length > 0 && (
        <div className={`fpics ${one ? 'fpics--one' : ''}`} data-count={Math.min(pictures.length, 5)}>
          {pictures.map((p, i) => (
            <div
              key={p.hash}
              className="fpics__cell"
              {...(one
                ? {
                    style: {
                      width: Math.max(fit(p.width, p.height), 96),
                      aspectRatio: `${p.width ?? 8} / ${p.height ?? 5}`,
                    },
                  }
                : {})}
            >
              <button
                type="button"
                className="pics__item fpics__item"
                aria-label={p.caption || t('reports.image', { n: i + 1 })}
                title={p.caption ?? p.name}
                onClick={() => open(p)}
              >
                <FileImage item={p} />
              </button>
              <span className="factions factions--over">
                <DownloadButton item={p} />
              </span>
            </div>
          ))}
        </div>
      )}
      {rest.map((f) => {
        const kind = fileKind(f.name);
        return kind === 'text' ? (
          <TextFile key={f.hash} item={f} onOpen={() => open(f)} />
        ) : kind === 'video' && onPhone ? (
          <VideoTile key={f.hash} item={f} onOpen={() => open(f)} />
        ) : kind === 'video' || kind === 'audio' ? (
          <Media key={f.hash} item={f} />
        ) : (
          <FileCard key={f.hash} item={f} {...(kind === 'pdf' && !onPhone ? { onOpen: () => open(f) } : {})} />
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- full size

/** A picture to look into: the wheel or two fingers bring it closer, dragging moves it. */
function Zoom({ item, onTap }: { item: FileItem; onTap: () => void }) {
  const [at, setAt] = useState({ s: 1, x: 0, y: 0 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const scale = (by: number) =>
    setAt((v) => {
      const s = Math.min(8, Math.max(1, v.s * by));
      return s === 1 ? { s, x: 0, y: 0 } : { s, x: (v.x * s) / v.s, y: (v.y * s) / v.s };
    });
  const onMove = (e: ReactPointerEvent) => {
    const last = fingers.current.get(e.pointerId);
    if (!last) return;
    const before = spread();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
    if (Math.abs(dx) + Math.abs(dy) > 2) moved.current = true;
    if (before) scale(spread() / before);
    else setAt((v) => (v.s > 1 ? { ...v, x: v.x + dx, y: v.y + dy } : v));
  };
  const onUp = (e: ReactPointerEvent) => fingers.current.delete(e.pointerId);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard has the buttons themselves, which it cannot hide
    // biome-ignore lint/a11y/noStaticElementInteractions: a touch surface, not a control
    <div
      className="zoom"
      data-zoomed={at.s > 1 || undefined}
      onWheel={(e) => scale(e.deltaY < 0 ? 1.18 : 1 / 1.18)}
      onPointerDown={(e) => {
        if (fingers.current.size === 0) moved.current = false;
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onClick={() => !moved.current && onTap()}
      style={{ transform: `translate(${at.x}px, ${at.y}px) scale(${at.s})` }}
    >
      <FileImage item={item} />
    </div>
  );
}

function Body({ item, onTap }: { item: FileItem; onTap: () => void }) {
  const { t } = useTranslation();
  const kind = fileKind(item.name);
  const { url, status } = useFile(item);
  const text = useText(item, kind === 'text' && status === 'here');
  if (kind === 'image') return <Zoom item={item} onTap={onTap} />;
  if (kind === 'text' && text)
    return (
      <pre className="lightbox__text l-selectable">
        {text.text}
        {text.cut && `\n\n${t('files.cut')}`}
      </pre>
    );
  if (url && kind === 'video' && onPhone) return <PhoneVideo key={item.hash} item={item} url={url} />;
  if (url && (kind === 'video' || kind === 'audio')) return <Media item={item} />;
  // The browser engine's own PDF viewer; a phone's browser opens the file itself.
  if (url && kind === 'pdf' && !onPhone)
    return <iframe className="lightbox__pdf" src={`${url}#navpanes=0`} title={item.name} />;
  return <FileCard item={item} />;
}

/** Files full size, one at a time: arrows step through them, Esc or a click outside closes. */
export function Lightbox() {
  const { t } = useTranslation();
  const box = useApp((s) => s.lightbox);
  // A tap on a picture clears everything off it; another brings the buttons back.
  const [bare, setBare] = useState(false);
  const close = useCallback(() => useApp.setState({ lightbox: undefined }), []);
  const step = useCallback((by: number) => {
    const b = useApp.getState().lightbox;
    if (!b || b.items.length < 2) return;
    useApp.setState({ lightbox: { ...b, index: (b.index + by + b.items.length) % b.items.length } });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useApp.getState().confirm) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [close, step]);
  const item = box?.items[box.index];
  const { status } = useFile(item ?? NONE, Boolean(item));
  // Opening a file is asking for it.
  const [asked, setAsked] = useState('');
  useEffect(() => {
    if (item && status === 'elsewhere' && asked !== item.hash) {
      setAsked(item.hash);
      void bring(item).catch(() => {});
    }
  }, [item, status, asked]);
  if (!box || !item) return null;
  const many = box.items.length > 1;
  return (
    <motion.div
      className={`lightbox ${bare ? 'is-bare' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={item.caption || item.name}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => {
        const on = e.target as HTMLElement;
        if (!onPhone && (on === e.currentTarget || on.tagName === 'FIGURE')) close();
      }}
    >
      <motion.figure
        key={`${item.message}/${item.hash}`}
        data-kind={fileKind(item.name)}
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16 }}
      >
        <Body item={item} onTap={() => setBare(!bare)} />
      </motion.figure>
      <header className="lightbox__bar" inert={bare}>
        <span className="lightbox__name">
          <b>{item.caption || item.name}</b>
          <span className="l-mono">
            {[item.size ? sizeText(item.size) : '', many ? `${box.index + 1} / ${box.items.length}` : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
          <FileStateLine item={item} />
        </span>
        {fileKind(item.name) === 'text' && <CopyButton item={item} />}
        {!onPhone && status === 'here' && (
          <IconButton icon="folder" label={t('files.showInFolder')} onClick={() => void showInFolder(item)} />
        )}
        {item.mine && <IconButton icon="trash" label={t('files.remove')} onClick={() => askRemove(item)} />}
        <DownloadButton item={item} size="md" />
        <IconButton className="lightbox__close" icon="close" label={t('common.close')} onClick={close} />
      </header>
      {many && !bare && (
        <>
          <IconButton
            className="lightbox__prev"
            icon="chevronLeft"
            label={t('reports.previous')}
            onClick={() => step(-1)}
          />
          <IconButton
            className="lightbox__next"
            icon="chevronRight"
            label={t('reports.next')}
            onClick={() => step(1)}
          />
        </>
      )}
    </motion.div>
  );
}
const NONE: FileItem = { hash: '', name: '', size: 0, message: '' };

/** The files above a message box, before they are sent. */
export function StagedTile({
  item,
  onRemove,
}: {
  item: { name: string; size: number; preview?: string; progress?: number; file?: unknown; error?: string };
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <span className={`staged ${item.error ? 'is-bad' : ''}`} title={item.name}>
      {item.preview ? (
        <img src={item.preview} alt="" draggable={false} />
      ) : (
        <span className="fcard__ext l-mono">{fileExt(item.name).slice(0, 5) || '?'}</span>
      )}
      <span className="staged__name">{item.error ? t(`errors.${item.error}`, t('errors.internal')) : item.name}</span>
      {!item.file && !item.error && (
        <span className="staged__busy">{item.progress ? `${Math.round(item.progress * 100)}%` : <Spinner />}</span>
      )}
      {onRemove && (
        <button
          type="button"
          className="staged__x"
          aria-label={t('files.unstage', { name: item.name })}
          onClick={onRemove}
        >
          <Icon name="close" size={11} />
        </button>
      )}
    </span>
  );
}
