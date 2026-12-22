// The friends page (PLAN.md 5.20, 5.31): who is online, everyone, the requests on their way, and adding someone
// with a friend code. A friend who was last reached on another Tailscale network can be connected to from here.
// Beside it stand the direct conversations (in the channel list's place) and what is active now.
import { FRIEND_PREFIX, type Friend, type FriendsState, type ImageRef } from '@rumpus/protocol';
import { Avatar, Button, Icon, IconButton, type PresenceDot } from '@rumpus/ui';
import { type MouseEvent, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMedia } from '../media';
import { ErrorLine, TailscaleRow } from '../parts';
import { nameStyle, presenceDot, presenceWord, useFace } from '../people/people';
import { NavButton } from '../shell/ChannelList';
import { openMenu } from '../shell/ContextMenu';
import { UserPanel } from '../shell/UserPanel';
import { type FriendsTab, PHONE, useApp } from '../store';
import { ago, useTick } from './time';

const NONE: FriendsState = { friends: [], requests: [], sent: [] };
const LISTS: FriendsTab[] = ['online', 'all', 'pending'];
/** A paired phone reaches this computer over the network a switch would leave: it is not offered there. */
const onPhone = typeof document !== 'undefined' && document.documentElement.dataset.phone === '1';

/** A friend's avatar: their picture when it has arrived, else the first letter of their name. */
export function FriendAvatar({
  name,
  avatar,
  size = 28,
  presence,
}: {
  name: string;
  avatar?: ImageRef | undefined;
  size?: number;
  presence?: PresenceDot | undefined;
}) {
  const [over, setOver] = useState(false);
  const src = useFace(avatar, over);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only starts a moving picture; nothing to operate
    <span className="face" onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}>
      <Avatar name={name} size={size} src={src} {...(presence ? { presence } : {})} />
    </span>
  );
}

const byName = (a: Friend, b: Friend) => a.name.localeCompare(b.name);

/** The list beside the page: the friends page itself and every direct conversation, whoever is online first. */
export function FriendsSide({ onSettings }: { onSettings: () => void }) {
  const { t } = useTranslation();
  const friends = useApp((s) => s.friends) ?? NONE;
  const activity = useApp((s) => s.activity);
  const openWorkspace = useApp((s) => s.openWorkspace);
  const phone = useMedia(PHONE);
  const list = useMemo(
    () => [...friends.friends].sort((a, b) => Number(b.online ?? false) - Number(a.online ?? false) || byName(a, b)),
    [friends.friends],
  );
  return (
    <aside className="side" aria-label={t('friends.directList')}>
      <div className="grp">
        {/* A phone has no rail to leave the page by. */}
        {phone && (
          <NavButton
            on={false}
            icon="chevronLeft"
            label={t('friends.toWorkspace')}
            onClick={() => useApp.getState().setView('channel')}
          />
        )}
        <NavButton
          on
          icon="users"
          label={t('friends.title')}
          {...(friends.requests.length > 0 ? { unread: { count: friends.requests.length } } : {})}
          onClick={() => useApp.getState().openFriends()}
        />
      </div>
      <div className="grp">
        <h2>{t('friends.directList')}</h2>
        {list.map((f) => (
          <button
            key={f.device}
            type="button"
            className={`dmrow ${f.online ? '' : 'is-away'} ${activity[f.workspace] ? 'is-fresh' : ''}`}
            onClick={() => {
              useApp.setState({ panel: undefined });
              void openWorkspace(f.workspace);
            }}
          >
            <FriendAvatar name={f.name} avatar={f.avatar} size={32} presence={presenceDot(f)} />
            <span className="dmrow__text">
              <b>{f.name}</b>
              {f.profile?.status && <span>{f.profile.status}</span>}
            </span>
            {activity[f.workspace] && <span className="dmrow__dot" title={t('workspaces.news')} />}
          </button>
        ))}
        {list.length === 0 && <p className="crew__none">{t('friends.none')}</p>}
      </div>
      <span className="grow" />
      <UserPanel onSettings={onSettings} />
    </aside>
  );
}

export function FriendsView() {
  const { t } = useTranslation();
  const friends = useApp((s) => s.friends) ?? NONE;
  const tab = useApp((s) => s.friendsTab);
  const [filter, setFilter] = useState('');
  useTick(60_000);

  // Opening the friends is what starts the app listening for them.
  useEffect(() => {
    void useApp.getState().loadFriends(true);
  }, []);

  const pending = friends.requests.length + friends.sent.length;
  const shown = useMemo(() => {
    const word = filter.trim().toLocaleLowerCase();
    return friends.friends
      .filter((f) => (tab === 'online' ? f.online : true))
      .filter((f) => !word || f.name.toLocaleLowerCase().includes(word))
      .sort((a, b) => Number(b.online ?? false) - Number(a.online ?? false) || byName(a, b));
  }, [friends.friends, tab, filter]);
  const pick = (next: FriendsTab) => useApp.setState({ friendsTab: next, error: undefined });

  return (
    <main className="chat fpage">
      <header className="chat__head fpage__head">
        <h2>
          <Icon name="users" size={15} />
          {t('friends.title')}
        </h2>
        <nav className="fpage__tabs" aria-label={t('friends.tabsLabel')}>
          {LISTS.map((id) => (
            <button
              key={id}
              type="button"
              className={`fpage__tab ${tab === id ? 'is-on' : ''}`}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => pick(id)}
            >
              {t(`friends.tabs.${id}`)}
              {id === 'pending' && pending > 0 && (
                <span className={friends.requests.length > 0 ? 'badge-count' : 'fpage__count'}>{pending}</span>
              )}
            </button>
          ))}
          <button
            type="button"
            className={`fpage__tab fpage__tab--add ${tab === 'add' ? 'is-on' : ''}`}
            aria-current={tab === 'add' ? 'page' : undefined}
            onClick={() => pick('add')}
          >
            {t('friends.tabs.add')}
          </button>
        </nav>
      </header>
      <Network friends={friends} />
      {tab === 'add' ? (
        <AddFriend friends={friends} />
      ) : tab === 'pending' ? (
        <Pending friends={friends} />
      ) : (
        <div className="fpage__body">
          {friends.friends.length > 0 && (
            <label className="fpage__find">
              <Icon name="search" size={14} />
              <input
                type="search"
                value={filter}
                placeholder={t('friends.filter')}
                aria-label={t('friends.filter')}
                onChange={(e) => setFilter(e.target.value)}
              />
            </label>
          )}
          <h3 className="fpage__title">
            {t(`friends.tabs.${tab}`)} <span className="l-mono">{shown.length}</span>
          </h3>
          {shown.length === 0 ? (
            <p className="fpage__none">
              {t(
                friends.friends.length === 0
                  ? 'friends.none'
                  : filter.trim()
                    ? 'friends.noMatch'
                    : 'friends.noneOnline',
              )}
            </p>
          ) : (
            <ul className="fpage__list" aria-label={t('friends.list')}>
              {shown.map((f) => (
                <Row key={f.device} f={f} current={friends.network?.current} />
              ))}
            </ul>
          )}
        </div>
      )}
      <ErrorLine />
    </main>
  );
}

/** After a switch: the network this computer is on now, and the way back to the one it left. */
function Network({ friends }: { friends: FriendsState }) {
  const { t } = useTranslation();
  const back = friends.network?.back;
  if (!back || onPhone) return null;
  const current = friends.network?.current ?? t('friends.unknownNetwork');
  return (
    <div className="fpage__net" role="status">
      <Icon name="network" size={14} />
      <span className="grow">{t('friends.networkNow', { network: current })}</span>
      <Button
        size="sm"
        icon="undo"
        onClick={() =>
          useApp.setState({
            confirm: {
              title: t('friends.backTitle', { network: back }),
              body: t('friends.backBody', { current }),
              action: t('friends.backAction'),
              icon: 'undo',
              run: () => useApp.getState().networkBack(),
            },
          })
        }
      >
        {t('friends.back', { network: back })}
      </Button>
    </div>
  );
}

function Row({ f, current }: { f: Friend; current: string | undefined }) {
  const { t, i18n } = useTranslation();
  const where = f.elsewhere;
  const doing = f.activity && t('friends.activity', { count: f.activity.agents });
  const word = t(`presence.${presenceWord(f)}`);
  const line = f.online
    ? [word, doing, f.profile?.status].filter(Boolean).join(' · ')
    : [word, f.lastSeen ? t('friends.lastSeen', { when: ago(f.lastSeen, i18n.language) }) : '', f.profile?.status]
        .filter(Boolean)
        .join(' · ');
  const card = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return { id: f.device, name: f.name, x: r.right + 10, left: r.left - 10, y: r.top };
  };
  const menu = (e: MouseEvent<HTMLElement>) => {
    const at = card(e.currentTarget);
    openMenu(e, t('friends.more', { name: f.name }), [
      { label: t('friends.profile'), icon: 'user', run: () => useApp.setState({ profileCard: at }) },
      { rule: true },
      {
        label: t('friends.removeAction'),
        icon: 'trash',
        danger: true,
        run: () =>
          useApp.setState({
            confirm: {
              title: t('friends.removeTitle', { name: f.name }),
              body: t('friends.removeBody'),
              action: t('friends.removeAction'),
              run: () => useApp.getState().removeFriend(f.device),
            },
          }),
      },
    ]);
  };
  const connect = () =>
    where &&
    useApp.setState({
      confirm: {
        title: t('friends.connectTitle', { network: where.network }),
        body: t('friends.connectBody', { name: f.name, current: current ?? t('friends.unknownNetwork') }),
        action: t('friends.connectAction'),
        icon: 'network',
        run: () => useApp.getState().connectFriend(f.device),
      },
    });
  return (
    <li className={`frow ${f.online ? '' : 'is-away'}`}>
      <button
        type="button"
        className="frow__who"
        data-card={f.device}
        aria-label={t('profile.open', { name: f.name })}
        onClick={(e) => useApp.setState({ profileCard: card(e.currentTarget.firstElementChild as HTMLElement) })}
      >
        <FriendAvatar name={f.name} avatar={f.avatar} size={36} presence={presenceDot(f) ?? 'off'} />
      </button>
      <div className="frow__text">
        <b className={f.profile?.color ? 'named' : ''} style={nameStyle(f.profile?.color ?? '')}>
          {f.name}
        </b>
        <span>{line}</span>
        {where && (
          <span className="frow__net">
            {t(where.saved ? 'friends.elsewhere' : 'friends.elsewhereMissing', { network: where.network })}
          </span>
        )}
      </div>
      {where?.saved && !onPhone && (
        <Button size="sm" icon="network" onClick={connect}>
          {t('friends.connect')}
        </Button>
      )}
      <IconButton
        icon="chat"
        label={`${t('friends.message')}: ${f.name}`}
        onClick={() => void useApp.getState().openWorkspace(f.workspace)}
      />
      <IconButton icon="more" label={t('friends.more', { name: f.name })} aria-haspopup="menu" onClick={menu} />
    </li>
  );
}

function Pending({ friends }: { friends: FriendsState }) {
  const { t } = useTranslation();
  const answerFriend = useApp((s) => s.answerFriend);
  const cancelFriend = useApp((s) => s.cancelFriend);
  return (
    <div className="fpage__body">
      {friends.requests.length + friends.sent.length === 0 && <p className="fpage__none">{t('friends.nonePending')}</p>}
      {friends.requests.length > 0 && (
        <>
          <h3 className="fpage__title">
            {t('friends.requests')} <span className="l-mono">{friends.requests.length}</span>
          </h3>
          <ul className="fpage__list" aria-label={t('friends.requests')}>
            {friends.requests.map((r) => (
              <li key={r.id} className="frow">
                <Avatar name={r.name} size={36} />
                <div className="frow__text">
                  <b>{r.name}</b>
                  <span>{t('friends.asks')}</span>
                </div>
                <Button size="sm" variant="quiet" onClick={() => void answerFriend(r.id, false)}>
                  {t('invite.deny')}
                </Button>
                <Button size="sm" variant="primary" onClick={() => void answerFriend(r.id, true)}>
                  {t('friends.accept')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {friends.sent.length > 0 && (
        <>
          <h3 className="fpage__title">
            {t('friends.sent')} <span className="l-mono">{friends.sent.length}</span>
          </h3>
          <ul className="fpage__list" aria-label={t('friends.sent')}>
            {friends.sent.map((s) => (
              <li key={s.device} className="frow">
                <Avatar name={s.name} size={36} />
                <div className="frow__text">
                  <b>{s.name}</b>
                  <span>{t('friends.waiting')}</span>
                </div>
                <Button size="sm" variant="quiet" onClick={() => void cancelFriend(s.device)}>
                  {t('friends.withdraw')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function AddFriend({ friends }: { friends: FriendsState }) {
  const { t } = useTranslation();
  const addFriend = useApp((s) => s.addFriend);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="fpage__body fadd">
      <p className="muted">{t('friends.intro')}</p>
      <section>
        <h3>{t('friends.add')}</h3>
        <form
          className="fadd__line"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!code.trim()) return;
            setBusy(true);
            const ok = await addFriend(code.trim());
            setBusy(false);
            // The request stands under Pending from here.
            if (ok) useApp.setState({ friendsTab: 'pending' });
          }}
        >
          <input
            className="l-input l-mono grow"
            value={code}
            spellCheck={false}
            placeholder={t('friends.codePlaceholder', { prefix: FRIEND_PREFIX })}
            aria-label={t('friends.theirCode')}
            onChange={(e) => setCode(e.target.value)}
          />
          <Button type="submit" variant="primary" icon="userPlus" busy={busy} disabled={!code.trim()}>
            {t('friends.send')}
          </Button>
        </form>
        <p className="muted">{t('friends.addHint')}</p>
      </section>
      <section>
        <h3>{t('friends.myCode')}</h3>
        {friends.code ? (
          <div className="fadd__line">
            <textarea
              className="l-input l-mono"
              readOnly
              rows={3}
              value={friends.code}
              aria-label={t('friends.myCode')}
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              icon={copied ? 'check' : 'copy'}
              onClick={async () => {
                await window.rumpus.shell.copy(friends.code ?? '');
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? t('common.copied') : t('common.copy')}
            </Button>
          </div>
        ) : (
          <>
            <p className="muted">{t('friends.noCode')}</p>
            <TailscaleRow />
          </>
        )}
      </section>
      <p className="muted fadd__how">
        <Icon name="network" size={14} />
        {t('friends.how')}
      </p>
    </div>
  );
}
