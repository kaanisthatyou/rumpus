// The person's own panel under the channel list (PLAN.md 5.31): their picture, name and presence, and the
// settings. A press on it opens the presence menu: how to be shown to others, the status text, the own profile.
// While the channel list is hidden, the rail carries the avatar and the menu carries the settings.
import { EMPTY_PROFILE, LIMITS, PRESENCES, type Presence } from '@rumpus/protocol';
import { Avatar, Icon, IconButton, type PresenceDot } from '@rumpus/ui';
import { motion } from 'motion/react';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { nameStyle, ProfileAvatar, presenceDot } from '../people/people';
import { useApp } from '../store';

type At = NonNullable<ReturnType<typeof useApp.getState>['statusMenu']>;

/** The mark on one's own avatar, as one picked it. */
export function useMyDot(): PresenceDot {
  const presence = useApp((s) => s.settings?.presence);
  return presenceDot({ online: true, presence }) ?? 'on';
}

/** Opens the menu above what was pressed, or closes it when it was open from there. */
function toggle(e: MouseEvent<HTMLElement>, settings: boolean): void {
  const r = e.currentTarget.getBoundingClientRect();
  const at: At = settings
    ? { left: r.right + 10, bottom: window.innerHeight - r.bottom, settings }
    : { left: r.left, bottom: window.innerHeight - r.top + 14 };
  useApp.setState((s) => ({ statusMenu: s.statusMenu ? undefined : at, profileCard: undefined }));
}

export function UserPanel({ onSettings }: { onSettings: () => void }) {
  const { t } = useTranslation();
  const settings = useApp((s) => s.settings);
  const open = useApp((s) => Boolean(s.statusMenu));
  const dot = useMyDot();
  // One's own panel speaks from the settings: it is right also before a workspace has loaded.
  const profile = settings?.profile ?? EMPTY_PROFILE;
  const word = t(`presence.${settings?.presence ?? 'online'}`);
  return (
    <div className="me">
      <button
        type="button"
        className="me__open"
        data-statusmenu
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t('presence.menu')}
        onClick={(e) => toggle(e, false)}
      >
        <ProfileAvatar profile={profile} name={profile.name} size={32} presence={dot} />
        <span className="me__who">
          <b className={profile.color ? 'named' : ''} style={nameStyle(profile.color)}>
            {profile.name}
          </b>
          <span className="me__state">{profile.status || word}</span>
        </span>
      </button>
      <IconButton icon="settings" label={t('shell.settings')} size="sm" onClick={onSettings} />
    </div>
  );
}

/** The same, as one avatar on the rail. */
export function RailMe() {
  const { t } = useTranslation();
  const profile = useApp((s) => s.settings?.profile) ?? EMPTY_PROFILE;
  const open = useApp((s) => Boolean(s.statusMenu));
  const dot = useMyDot();
  return (
    <button
      type="button"
      className="railme"
      data-statusmenu
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={t('presence.menu')}
      title={t('presence.menu')}
      onClick={(e) => toggle(e, true)}
    >
      <ProfileAvatar profile={profile} name={profile.name} size={36} presence={dot} />
    </button>
  );
}

/** The menu itself, over the page. Rendered from App.tsx. */
export function StatusMenu({ at, onSettings }: { at: At; onSettings: () => void }) {
  const { t } = useTranslation();
  const patch = useApp((s) => s.patch);
  const presence = useApp((s) => s.settings?.presence ?? 'online');
  const saved = useApp((s) => s.settings?.profile.status ?? '');
  const me = useApp((s) => s.workspace?.me);
  const [status, setStatus] = useState(saved);
  const box = useRef<HTMLDivElement>(null);
  const close = () => useApp.setState({ statusMenu: undefined });

  useEffect(() => {
    const shut = () => useApp.setState({ statusMenu: undefined });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && shut();
    const onDown = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el && (box.current?.contains(el) || el.closest('[data-statusmenu]'))) return;
      // A status being typed is kept before the menu goes.
      if (document.activeElement instanceof HTMLElement && box.current?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      shut();
    };
    box.current?.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', shut);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', shut);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, []);

  const keep = () => {
    const text = status.trim();
    if (text !== saved) void patch({ profile: { status: text } });
  };
  const hint: Partial<Record<Presence, string>> = {
    dnd: t('presence.dndHint'),
    invisible: t('presence.invisibleHint'),
  };
  return (
    <motion.div
      ref={box}
      className="statusmenu"
      role="dialog"
      aria-label={t('presence.menu')}
      style={{ left: at.left, bottom: at.bottom }}
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 560, damping: 38 } }}
      exit={{ opacity: 0, transition: { duration: 0.08 } }}
    >
      <input
        className="l-input"
        value={status}
        maxLength={LIMITS.status}
        aria-label={t('presence.status')}
        placeholder={t('presence.status')}
        onChange={(e) => setStatus(e.target.value)}
        onBlur={keep}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          keep();
          close();
        }}
      />
      <fieldset className="statusmenu__picks">
        <legend className="l-sr">{t('presence.title')}</legend>
        {PRESENCES.map((p) => (
          <label key={p} className={`statusmenu__pick ${presence === p ? 'is-on' : ''}`}>
            <input
              type="radio"
              name="presence"
              checked={presence === p}
              onChange={() => void patch({ presence: p })}
              aria-describedby={hint[p] ? `presence-${p}` : undefined}
            />
            <span className="statusmenu__dot">
              <Avatar name="" size={12} presence={presenceDot({ online: true, presence: p }) ?? 'on'} />
            </span>
            <span className="grow">{t(`presence.pick.${p}`)}</span>
            {presence === p && <Icon name="check" size={14} />}
          </label>
        ))}
      </fieldset>
      {hint[presence] && (
        <p className="statusmenu__hint" id={`presence-${presence}`}>
          {hint[presence]}
        </p>
      )}
      <div className="statusmenu__foot">
        <button
          type="button"
          className="cmenu__item"
          onClick={(e) => {
            if (!me) {
              useApp.setState({ statusMenu: undefined, settingsTab: 'profile' });
              return;
            }
            const r = box.current?.getBoundingClientRect() ?? e.currentTarget.getBoundingClientRect();
            useApp.setState({
              statusMenu: undefined,
              profileCard: { id: me.id, x: r.left, left: r.left, y: r.top },
            });
          }}
        >
          <span className="cmenu__icon" aria-hidden="true">
            <Icon name="user" size={14} />
          </span>
          <span className="grow">{t('presence.profile')}</span>
        </button>
        {at.settings && (
          <button
            type="button"
            className="cmenu__item"
            onClick={() => {
              close();
              onSettings();
            }}
          >
            <span className="cmenu__icon" aria-hidden="true">
              <Icon name="settings" size={14} />
            </span>
            <span className="grow">{t('shell.settings')}</span>
          </button>
        )}
      </div>
    </motion.div>
  );
}
