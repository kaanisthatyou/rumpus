// People as the workspace shows them: the name they go by, their picture, their color and their roles.
import {
  EMPTY_PROFILE,
  type Friend,
  type ImageRef,
  type MemberRole,
  NAME_COLORS,
  type Presence,
  type Profile,
  type RoleTag,
  type Settings,
  type ShownPresence,
  type WorkspaceState,
} from '@rumpus/protocol';
import { Avatar, Icon, type PresenceDot } from '@rumpus/ui';
import type { TFunction } from 'i18next';
import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useMedia } from '../media';
import { openMenu } from '../shell/ContextMenu';
import { useApp } from '../store';
import { firstFrame, PICTURE_TYPES, type PictureShape, readPicture } from './pictures';

export interface Person {
  id: string;
  name: string;
  me: boolean;
  profile: Profile;
  /** The permission level, in a team workspace. */
  role?: MemberRole;
  /** The workspace's roles the person carries. */
  roles: RoleTag[];
  online?: boolean;
  /** How they say they are around; one's own is what one picked. */
  presence?: Presence | ShownPresence;
  /** The color the name is written in: the person's own, else their first role's; empty for none. */
  color: string;
}

const NO_ROLES: RoleTag[] = [];

const DOTS: Record<Presence | ShownPresence, PresenceDot> = {
  online: 'on',
  working: 'working',
  busy: 'away',
  dnd: 'dnd',
  invisible: 'off',
  offline: 'off',
};

/** The mark for someone: what they say of themselves while they are reached; undefined before anyone knows. */
export function presenceDot(
  p: { online?: boolean | undefined; presence?: Presence | ShownPresence | undefined } | undefined,
): PresenceDot | undefined {
  if (p?.online === undefined) return undefined;
  return p.online ? DOTS[p.presence ?? 'online'] : 'off';
}

/** The word for the same, a key of `presence.` in the locale files. */
export function presenceWord(p: {
  online?: boolean | undefined;
  presence?: Presence | ShownPresence | undefined;
}): Presence | ShownPresence {
  return p.online ? (p.presence ?? 'online') : p.presence === 'invisible' ? 'invisible' : 'offline';
}

const reach = (p: { online?: boolean; presence?: ShownPresence } | undefined) =>
  p?.online === undefined ? {} : { online: p.online, ...(p.presence ? { presence: p.presence } : {}) };

/** A person by their device id; `name` is what to call them when the workspace does not know them (any more). */
export function personOf(
  ws: WorkspaceState | undefined,
  settings: Settings | undefined,
  id: string,
  name = '',
  friend?: Friend | undefined,
): Person {
  const me = Boolean(ws && ws.me.id === id);
  const member = ws?.members?.find((m) => m.device === id);
  const profile = me && settings ? settings.profile : (member?.profile ?? friend?.profile ?? EMPTY_PROFILE);
  const roles = member?.roles?.length
    ? (member.roles.map((r) => ws?.roles?.find((x) => x.id === r)).filter(Boolean) as RoleTag[])
    : NO_ROLES;
  return {
    id,
    name: (me ? ws?.me.name : (member?.name ?? friend?.name)) || profile.name || name || '?',
    me,
    profile,
    ...(member ? { role: member.role } : {}),
    roles,
    ...(me ? { online: true, presence: settings?.presence ?? 'online' } : reach(member ?? friend)),
    color: profile.color || roles.find((r) => r.color)?.color || '',
  };
}

export function usePerson(id: string, name?: string): Person {
  const ws = useApp((s) => s.workspace);
  const settings = useApp((s) => s.settings);
  // A friend is known outside the open workspace too, also while they are away.
  const friend = useApp((s) => s.friends?.friends.find((f) => f.device === id));
  return useMemo(() => personOf(ws, settings, id, name, friend), [ws, settings, id, name, friend]);
}

/** A stored picture as a data URL, asked for from the core the first time it is shown. */
export function usePicture(image: ImageRef | null | undefined): string | undefined {
  const blob = image?.blob;
  const url = useApp((s) => (blob ? s.faces[blob] : undefined));
  useEffect(() => {
    if (blob && !url) void useApp.getState().loadFace(blob);
  }, [blob, url]);
  return url;
}

/** First frames of pictures that move, by blob: made once per window. */
const stills = new Map<string, string>();

/**
 * What to show for a picture: itself, or, when it moves, its first frame until `play` says otherwise. With
 * reduced motion it never plays.
 */
export function useFace(image: ImageRef | null | undefined, play: boolean): string | undefined {
  const url = usePicture(image);
  const blob = image?.blob;
  const animated = Boolean(image?.animated);
  const [still, setStill] = useState(() => (blob ? stills.get(blob) : undefined));
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const reduced = useApp((s) => s.settings?.motion === 'reduced') || calm;
  useEffect(() => {
    if (!animated || !blob || !url) return;
    const known = stills.get(blob);
    if (known) {
      setStill(known);
      return;
    }
    let live = true;
    void firstFrame(url).then((frame) => {
      if (!frame) return;
      stills.set(blob, frame);
      if (live) setStill(frame);
    });
    return () => {
      live = false;
    };
  }, [animated, blob, url]);
  if (!animated) return url;
  return play && !reduced ? url : still;
}

/** A person's avatar: their picture when they have one. One that moves plays while it is pointed at. */
export function PersonAvatar({
  id,
  name,
  size = 32,
  presence,
  play,
}: {
  id: string;
  name?: string;
  size?: number;
  presence?: PresenceDot | undefined;
  /** Plays a moving picture whatever the pointer does (an open profile). */
  play?: boolean;
}) {
  const person = usePerson(id, name);
  return <ProfileAvatar profile={person.profile} name={person.name} size={size} presence={presence} play={play} />;
}

export function ProfileAvatar({
  profile,
  name,
  size = 32,
  presence,
  play,
}: {
  profile: Profile;
  name: string;
  size?: number;
  presence?: PresenceDot | undefined;
  play?: boolean | undefined;
}) {
  const [over, setOver] = useState(false);
  const src = useFace(profile.avatar, play ?? over);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only starts a moving picture; nothing to operate
    <span className="face" onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}>
      <Avatar name={name} size={size} src={src} {...(presence ? { presence } : {})} />
    </span>
  );
}

/** The style that writes a name in its color (softened toward the text color, so it reads in both themes). */
export function nameStyle(color: string): CSSProperties | undefined {
  return color ? ({ '--name': color } as CSSProperties) : undefined;
}

/**
 * Where a card stands for what was clicked: beside it, or beside the whole crew panel (or strip) when the click
 * was in there, so the card never lies over the panel it was opened from.
 */
function cardAnchor(el: HTMLElement): { x: number; left: number; y: number } {
  const r = el.getBoundingClientRect();
  const edge = el.closest('.crew, .strip')?.getBoundingClientRect() ?? r;
  return { x: edge.right + 10, left: edge.left - 10, y: r.top };
}

/** Opens a card, or closes it when the click is on what opened it. Openers carry `data-card` (ProfilePopover). */
function toggleCard(card: NonNullable<ReturnType<typeof useApp.getState>['profileCard']>, e: MouseEvent): void {
  const open = useApp.getState().profileCard;
  const same = open && open.id === card.id && open.x === card.x && open.y === card.y;
  // A press of a key clicks with no pointer behind it: the card then takes the focus, so its buttons come next.
  const keys = e.type === 'click' && e.detail === 0;
  useApp.setState({ profileCard: same ? undefined : { ...card, ...(keys ? { keys } : {}) } });
}

/** Opens a person's profile card next to what was clicked. */
export function openProfile(id: string, e: MouseEvent<HTMLElement>, name?: string): void {
  toggleCard({ id, ...cardAnchor(e.currentTarget), ...(name ? { name } : {}) }, e);
}

/** An agent's card (who it is, the login it runs on and that login's quota), next to what was clicked. */
export function openAgentCard(id: string, e: MouseEvent<HTMLElement>): void {
  toggleCard({ id, ...cardAnchor(e.currentTarget), agent: true }, e);
}

/** An advisor's card, next to what was clicked. */
export function openAdvisorCard(id: string, e: MouseEvent<HTMLElement>): void {
  toggleCard({ id, ...cardAnchor(e.currentTarget), advisor: true }, e);
}

/** A button around a person's avatar or name that opens their profile card. */
export function PersonButton({
  id,
  name,
  className,
  children,
}: {
  id: string;
  name: string;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className={`person ${className ?? ''}`}
      aria-label={t('profile.open', { name })}
      title={t('profile.open', { name })}
      data-card={id}
      onClick={(e) => openProfile(id, e, name)}
      onContextMenu={(e) => {
        e.preventDefault();
        openProfile(id, e, name);
      }}
    >
      {children}
    </button>
  );
}

/** A workspace's name; the personal one goes by "Personal" until it is named. */
export const workspaceTitle = (t: TFunction, w: { name: string } | undefined): string =>
  w?.name || t('shell.workspace');

/** A workspace's icon: its picture, else the first two letters of its name. */
export function WorkspaceIcon({ name, icon }: { name: string; icon?: ImageRef | undefined }) {
  const [over, setOver] = useState(false);
  const src = useFace(icon, over);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only starts a moving picture; nothing to operate
    <span className="wsicon" onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}>
      {src ? <img src={src} alt="" draggable={false} /> : name.slice(0, 2)}
    </span>
  );
}

/** A role as a small chip: a dot in its color and its name. */
export function RoleChip({ role }: { role: RoleTag }) {
  return (
    <span className="rolechip" style={nameStyle(role.color)}>
      <span className="rolechip__dot" aria-hidden="true" />
      {role.name}
    </span>
  );
}

/** Color swatches as radios, with "none" and any other color through the system's picker. */
export function ColorPick({
  label,
  value,
  onChange,
  none,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  /** The label of the "no color" choice; left out, a color is always chosen. */
  none?: string;
}) {
  const { t } = useTranslation();
  const group = useId();
  const custom = value !== '' && !(NAME_COLORS as readonly string[]).includes(value);
  return (
    <fieldset className="colors">
      <legend className="l-sr">{label}</legend>
      {none !== undefined && (
        <label className="colors__swatch colors__swatch--none" title={none}>
          <input
            type="radio"
            className="l-sr"
            name={group}
            aria-label={`${label}: ${none}`}
            checked={value === ''}
            onChange={() => onChange('')}
          />
          {value === '' && <span className="colors__ring" />}
        </label>
      )}
      {NAME_COLORS.map((color) => (
        <label key={color} className="colors__swatch" style={{ background: color }} title={color}>
          <input
            type="radio"
            className="l-sr"
            name={group}
            aria-label={`${label}: ${color}`}
            checked={value === color}
            onChange={() => onChange(color)}
          />
          {value === color && <span className="colors__ring" />}
        </label>
      ))}
      <label
        className="colors__swatch colors__swatch--custom"
        style={custom ? { background: value } : undefined}
        title={t('profile.colorCustom')}
      >
        <input
          type="color"
          className="l-sr"
          aria-label={`${label}: ${t('profile.colorCustom')}`}
          value={custom ? value : '#8b8d98'}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
        />
        {custom && <span className="colors__ring" />}
      </label>
    </fieldset>
  );
}

/** Reads a picked file for its shape and hands it on; a file that is no picture is an error on the page. */
export async function takePicture(
  file: File | undefined,
  shape: PictureShape,
  onPick: (data: string) => Promise<void> | void,
): Promise<void> {
  if (!file) return;
  try {
    await onPick(await readPicture(file, shape));
  } catch {
    useApp.setState({ error: 'picture_type' });
  }
}

/**
 * A picture changed where it is shown: a pencil comes over it when it is pointed at or focused. With a picture
 * there it opens a small menu (change, remove), without one the system's file window.
 */
export function PictureSpot({
  label,
  action,
  shape,
  has,
  onPick,
}: {
  label: string;
  /** What the button does, as its name. */
  action: string;
  shape: PictureShape;
  has: boolean;
  onPick: (data: string | null) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = () => input.current?.click();
  return (
    <span className={`picspot picspot--${shape} ${busy ? 'is-busy' : ''}`}>
      <input
        ref={input}
        type="file"
        className="l-sr"
        tabIndex={-1}
        accept={PICTURE_TYPES}
        aria-label={`${label}: ${t('profile.choose')}`}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          setBusy(true);
          await takePicture(file, shape, onPick);
          setBusy(false);
        }}
      />
      <button
        type="button"
        className="picspot__button"
        aria-label={action}
        title={action}
        {...(has ? { 'aria-haspopup': 'menu' as const } : {})}
        onClick={(e) => {
          if (!has) return pick();
          openMenu(
            e,
            action,
            [
              { label: t('profile.change'), icon: 'image', run: pick },
              { label: t('profile.remove'), icon: 'trash', danger: true, run: () => void onPick(null) },
            ],
            { card: true },
          );
        }}
      >
        <Icon name="pencil" size={shape === 'banner' ? 14 : 18} />
      </button>
    </span>
  );
}

/** "Choose" and "Remove" for one picture; `onPick` gets the picture as a data URL, or null to take it away. */
export function PicturePick({
  label,
  shape,
  has,
  onPick,
}: {
  label: string;
  shape: PictureShape;
  has: boolean;
  onPick: (data: string | null) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="picpick">
      <span className="picpick__label">{label}</span>
      <label className={`l-btn l-btn--sm picpick__choose ${busy ? 'is-busy' : ''}`}>
        <input
          ref={input}
          type="file"
          className="l-sr"
          accept={PICTURE_TYPES}
          aria-label={`${label}: ${t('profile.choose')}`}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            setBusy(true);
            await takePicture(file, shape, onPick);
            setBusy(false);
          }}
        />
        {t('profile.choose')}
      </label>
      {has && (
        <button type="button" className="l-btn l-btn--sm l-btn--quiet" onClick={() => void onPick(null)}>
          {t('profile.remove')}
        </button>
      )}
    </div>
  );
}
