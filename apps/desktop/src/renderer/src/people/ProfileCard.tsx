// The card of whoever was clicked: a person, an agent or an advisor (PLAN.md 5.19, 5.30). One frame for the three: a
// banner, a face, the name, what is going on now, a few quiet facts, quota or budget, and at the foot one thing to do
// with the rest as icons. A picture is changed where it is shown, on the face or the banner. It opens next to what
// was clicked, and a person's stands as the preview in Settings → Profile. The card is no modal: the page under it
// stays in use.
import { type Advisor, type Agent, handleOf, type RoleTag } from '@rumpus/protocol';
import { Avatar, Button, Chip, Icon, IconButton, LiveDot, Track } from '@rumpus/ui';
import { motion } from 'motion/react';
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { remoteOwner, runsHere } from '../agents/owner';
import { stepOf } from '../agents/step';
import { ErrorLine } from '../parts';
import { loginTitle, QuotaBars, QuotaBlock, quotaWindows, useMinuteTick } from '../shell/quota';
import { useApp } from '../store';
import { AgentAvatar } from './AgentAvatar';
import { nameStyle, type Person, PictureSpot, ProfileAvatar, RoleChip, useFace, usePerson } from './people';

/** Puts `@handle` into the message box of the channel on screen. */
function mention(handle: string): void {
  useApp.setState({ profileCard: undefined, view: 'channel', inject: { text: `@${handle} `, at: Date.now() } });
}

/** The frame every card shares; what is in `foot` stays in sight while the rest scrolls. */
function CardFrame({
  className = '',
  style,
  banner,
  soft = false,
  bannerEdit,
  face,
  faceEdit,
  children,
  foot,
}: {
  className?: string;
  style?: CSSProperties;
  /** The banner's picture; with `soft` a face spread out and blurred in its place. */
  banner?: string | undefined;
  soft?: boolean;
  bannerEdit?: ReactNode;
  face: ReactNode;
  faceEdit?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <div className={`pcard ${className}`} style={style}>
      <div className="pcard__scroll">
        <div className={`pcard__banner ${banner ? 'has-picture' : ''}`}>
          {banner && (
            <span
              className={`pcard__pic ${soft ? 'is-soft' : ''}`}
              style={{ backgroundImage: `url("${banner}")` }}
              aria-hidden="true"
            />
          )}
          {bannerEdit}
        </div>
        <div className="pcard__body">
          <div className="pcard__face">
            {face}
            {faceEdit}
          </div>
          {children}
        </div>
      </div>
      {/* A preview has no foot, and stands in a dialog that shows errors itself. */}
      {foot && (
        <div className="pcard__error">
          <ErrorLine />
        </div>
      )}
      {foot && <div className="pcard__foot">{foot}</div>}
    </div>
  );
}

/** Short facts, each a quiet label over its value. */
function Facts({ rows }: { rows: { label: string; value: string; title?: string }[] }) {
  return (
    <dl className="pcard__facts">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd title={r.title ?? r.value}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const NO_ROLES: RoleTag[] = [];

export function ProfileView({
  person,
  onAssign,
  allRoles = NO_ROLES,
  extra,
  foot,
  editable = false,
}: {
  person: Person;
  /** More sections under the profile's own (the person's quota on the popover). */
  extra?: ReactNode;
  /** What can be done from the card, along its foot. */
  foot?: ReactNode;
  /** One's own card: its pictures are changed right on it. */
  editable?: boolean;
  /** Given to admins looking at a member: the roles to carry from now on. */
  onAssign?: (roles: string[]) => void;
  allRoles?: RoleTag[];
}) {
  const { t } = useTranslation();
  const { profile } = person;
  const banner = useFace(profile.banner, true);
  const [first, second] = profile.theme;
  const themed = Boolean(first && second);
  const style = {
    ...(themed ? { '--p1': first, '--p2': second } : {}),
    ...(profile.color ? { '--name': profile.color } : {}),
  } as CSSProperties;
  const presence = person.online === undefined ? undefined : person.online ? 'on' : 'off';
  const carried = new Set(person.roles.map((r) => r.id));
  const setPicture = useApp((s) => s.setPicture);
  return (
    <CardFrame
      className={themed ? 'pcard--themed' : ''}
      style={style}
      banner={banner}
      face={<ProfileAvatar profile={profile} name={person.name} size={80} presence={presence} play />}
      foot={foot}
      {...(editable
        ? {
            faceEdit: (
              <PictureSpot
                label={t('profile.avatar')}
                action={t('profile.changeAvatar')}
                shape="avatar"
                has={Boolean(profile.avatar)}
                onPick={(data) => setPicture('avatar', data)}
              />
            ),
            bannerEdit: (
              <PictureSpot
                label={t('profile.banner')}
                action={t('profile.changeBanner')}
                shape="banner"
                has={Boolean(profile.banner)}
                onPick={(data) => setPicture('banner', data)}
              />
            ),
          }
        : {})}
    >
      <div className="pcard__who">
        <h3 className={person.color ? 'named' : ''} style={nameStyle(person.color)}>
          {person.name}
        </h3>
        <p className="pcard__sub">
          {[
            profile.pronouns,
            person.me ? t('members.me') : '',
            presence ? t(presence === 'on' ? 'profile.online' : 'profile.offline') : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      {profile.status && <p className="pcard__status">{profile.status}</p>}
      {(person.role || person.roles.length > 0) && (
        <div className="pcard__chips">
          {person.role && <Chip>{t(`shell.role.${person.role}`)}</Chip>}
          {person.roles.map((r) => (
            <RoleChip key={r.id} role={r} />
          ))}
        </div>
      )}
      {profile.bio && (
        <section className="pcard__section">
          <h4>{t('profile.bio')}</h4>
          <p className="pcard__bio l-selectable">{profile.bio}</p>
        </section>
      )}
      {onAssign && allRoles.length > 0 && (
        <section className="pcard__section">
          <h4>{t('profile.roles')}</h4>
          <div className="pcard__assign">
            {allRoles.map((r) => (
              <button
                key={r.id}
                type="button"
                className="rolechip rolechip--toggle"
                style={nameStyle(r.color)}
                aria-pressed={carried.has(r.id)}
                onClick={() =>
                  onAssign(
                    carried.has(r.id)
                      ? person.roles.filter((x) => x.id !== r.id).map((x) => x.id)
                      : [...person.roles.map((x) => x.id), r.id],
                  )
                }
              >
                <span className="rolechip__dot" aria-hidden="true" />
                {r.name}
              </button>
            ))}
          </div>
        </section>
      )}
      {extra}
    </CardFrame>
  );
}

const WIDTH = 320;
const GAP = 10;

/** The card over the page, next to what was clicked; it stays inside the window. Rendered from App.tsx. */
export function ProfilePopover() {
  const { t } = useTranslation();
  const at = useApp((s) => s.profileCard);
  const workspace = useApp((s) => s.workspace);
  const assignRoles = useApp((s) => s.assignRoles);
  const person = usePerson(at?.agent || at?.advisor ? '' : (at?.id ?? ''), at?.name);
  const agent = useApp((s) => (at?.agent ? s.workspace?.agents.find((a) => a.id === at.id) : undefined));
  const advisor = useApp((s) => (at?.advisor ? s.workspace?.advisors.find((a) => a.id === at.id) : undefined));
  const team = workspace?.kind === 'team';
  const other = Boolean(at && !at.agent && !at.advisor && !person.me);
  // Another member's quota comes with their computer's status, asked for when their card opens.
  useEffect(() => {
    if (team && other) void useApp.getState().loadStatus();
  }, [team, other]);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; origin: string }>();
  const close = () => useApp.setState({ profileCard: undefined });

  useLayoutEffect(() => {
    const el = box.current;
    if (!at || !el) return;
    const place = () => {
      const height = el.offsetHeight;
      // To the right of what was clicked, else to its left; never past the window's edges.
      const width = el.offsetWidth;
      const fitsRight = at.x + width + GAP <= window.innerWidth;
      const fitsLeft = at.left - width >= GAP;
      const left = fitsRight ? at.x : fitsLeft ? at.left - width : Math.max(GAP, window.innerWidth - width - GAP);
      const top = Math.max(GAP + 36, Math.min(at.y, window.innerHeight - height - GAP));
      setPos({ left, top, origin: fitsRight ? 'top left' : 'top right' });
    };
    place();
    // What it shows grows while it is open (a job starts, a picture is refused): it is placed again.
    const grown = new ResizeObserver(place);
    grown.observe(el);
    window.addEventListener('resize', place);
    return () => {
      grown.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [at]);

  // Opened with the keyboard, the card takes the focus; the focus goes back to what opened it when it closes.
  const placed = pos !== undefined;
  const keys = at?.keys === true;
  useEffect(() => {
    if (!placed || !keys) return;
    const opener = document.activeElement;
    const el = box.current;
    el?.focus();
    return () => {
      const now = document.activeElement;
      if ((!now || now === document.body || el?.contains(now)) && opener instanceof HTMLElement) opener.focus();
    };
  }, [placed, keys]);

  useEffect(() => {
    const shut = () => useApp.setState({ profileCard: undefined });
    // A menu open over the card takes the first Escape.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !useApp.getState().menu && shut();
    // The card is no modal: a press anywhere else closes it and still does what it was meant to do. A press
    // on an opener (`data-card`) is left to the opener, which moves the card or closes it.
    const onDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target && (box.current?.contains(target) || target.closest('[data-card], .cmenu'))) return;
      shut();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, []);

  if (!at || (at.agent && !agent) || (at.advisor && !advisor)) return null;
  const admin = workspace?.kind === 'team' && workspace.role === 'admin' && person.role !== undefined;
  return (
    <motion.div
      ref={box}
      className="pcard-pop"
      role="dialog"
      tabIndex={-1}
      aria-label={t('profile.of', { name: agent?.name ?? advisor?.name ?? person.name })}
      style={{
        left: pos?.left ?? at.x,
        top: pos?.top ?? at.y,
        // Never wider than the window (a phone).
        width: Math.min(WIDTH, window.innerWidth - GAP * 2),
        visibility: pos ? 'visible' : 'hidden',
        transformOrigin: pos?.origin ?? 'top left',
      }}
      initial={{ opacity: 0, scale: 0.96, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0, transition: { type: 'spring', stiffness: 520, damping: 36 } }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
    >
      {agent ? (
        <AgentView agent={agent} onClose={close} />
      ) : advisor ? (
        <AdvisorView advisor={advisor} onClose={close} />
      ) : (
        <ProfileView
          person={person}
          extra={<PersonQuota id={person.id} me={person.me} />}
          editable={person.me}
          foot={<PersonFoot person={person} onClose={close} />}
          {...(admin ? { onAssign: (roles: string[]) => void assignRoles(person.id, roles) } : {})}
          {...(workspace?.roles ? { allRoles: workspace.roles } : {})}
        />
      )}
    </motion.div>
  );
}

/** One's own card leads to the profile's settings; a friend's to the conversation with them; a member's to a mention. */
function PersonFoot({ person, onClose }: { person: Person; onClose: () => void }) {
  const { t } = useTranslation();
  const here = useApp((s) => s.workspace?.id);
  const friend = useApp((s) => s.friends?.friends.find((f) => f.device === person.id));
  const handle = handleOf(person.name);
  if (person.me) {
    return (
      <Button
        size="sm"
        variant="primary"
        icon="pencil"
        className="grow"
        onClick={() => {
          onClose();
          useApp.setState({ settingsTab: 'profile' });
        }}
      >
        {t('profile.edit')}
      </Button>
    );
  }
  if (friend && friend.workspace !== here) {
    return (
      <>
        <Button
          size="sm"
          variant="primary"
          icon="chat"
          className="grow"
          onClick={() => {
            onClose();
            void useApp.getState().openWorkspace(friend.workspace);
          }}
        >
          {t('friends.message')}
        </Button>
        {handle && <IconButton icon="at" label={t('profile.mention')} onClick={() => mention(handle)} />}
      </>
    );
  }
  return handle ? (
    <Button size="sm" variant="primary" icon="at" className="grow" onClick={() => mention(handle)}>
      {t('profile.mention')}
    </Button>
  ) : null;
}

/** A person's CLI quota: this computer's logins for oneself, what their computer last reported for a member. */
function PersonQuota({ id, me }: { id: string; me: boolean }) {
  const { t } = useTranslation();
  const quota = useApp((s) => s.quota);
  useMinuteTick();
  const status = useApp((s) => (me ? undefined : s.statuses.find((x) => x.device === id)));
  const mine = me ? Object.entries(quota).filter(([, q]) => quotaWindows(q).length > 0) : [];
  const theirs = (status?.quotas ?? []).filter((q) => quotaWindows(q.quota).length > 0);
  if (mine.length === 0 && theirs.length === 0) return null;
  return (
    <section className="pcard__section">
      <h4>{t('profile.quota')}</h4>
      {mine.map(([key, q]) => (
        <QuotaBlock key={key} id={key} quota={q} />
      ))}
      {theirs.map((q) => (
        <QuotaBars key={`${q.kind}-${q.account ?? ''}`} {...loginTitle(t, q.kind, q)} quota={q.quota} />
      ))}
    </section>
  );
}

const loginKey = (agent: Agent, account: string | undefined) => (account ? `${agent.kind}:${account}` : agent.kind);

/** The last part of a path: the folder's own name. */
const folderName = (path: string) =>
  path
    .split(/[\\/]+/)
    .filter(Boolean)
    .at(-1) ?? path;

/** An agent as a card: what it does now, its CLI and permission, whose computer it runs on, its login's quota. */
function AgentView({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const { t } = useTranslation();
  const workspace = useApp((s) => s.workspace);
  const quota = useApp((s) => s.quota);
  const jobs = useApp((s) => s.jobs);
  const accounts = useApp((s) => s.accounts);
  const statuses = useApp((s) => s.statuses);
  const clis = useApp((s) => s.clis);
  const face = useFace(agent.avatar, false);
  useMinuteTick();
  const owner = remoteOwner(agent, workspace);
  const missing = !owner && clis?.find((c) => c.kind === agent.kind)?.state === 'missing';
  const active = Object.values(jobs).filter(
    (j) => j.agentId === agent.id && (j.state === 'running' || j.state === 'attention'),
  );
  // What waits for this person comes before what runs.
  const job = active.find((j) => j.state === 'attention') ?? active[0];
  const asks = job?.state === 'attention';
  const channel = workspace?.channels.find((c) => c.kind === 'agent' && c.agentId === agent.id);
  const loginName = (account: string | undefined) =>
    account ? (accounts.find((a) => a.id === account)?.name ?? account) : t('profile.defaultLogin');
  // This computer knows its own logins' quota. Another member's agent shows what their computer last reported for
  // its default login; an extra login's id means nothing on this computer.
  const remote = owner ? statuses.find((x) => x.device === agent.owner) : undefined;
  const remoteQuota = remote?.quotas.find((q) => q.kind === agent.kind && !q.account && !agent.account)?.quota;
  const own = owner ? remoteQuota : quota[loginKey(agent, agent.account)];
  const spare = !owner && agent.spare !== undefined ? quota[loginKey(agent, agent.spare || undefined)] : undefined;
  const cli = t(`agent.kind.${agent.kind}`);
  return (
    <CardFrame
      className="pcard--agent"
      banner={face}
      soft
      face={<AgentAvatar agent={agent} size={80} presence={job ? 'busy' : 'on'} play />}
      {...(owner
        ? {}
        : {
            faceEdit: (
              <PictureSpot
                label={t('profile.avatar')}
                action={t('profile.changeAvatar')}
                shape="avatar"
                has={Boolean(agent.avatar)}
                onPick={(data) => useApp.getState().setAgentPicture(agent.id, data)}
              />
            ),
          })}
      foot={
        <>
          {channel && (
            <Button
              size="sm"
              variant="primary"
              icon="chat"
              className="grow"
              onClick={() => {
                onClose();
                void useApp.getState().openChannel(channel.id);
              }}
            >
              {t('profile.openChannel')}
            </Button>
          )}
          <IconButton icon="at" label={t('profile.mention')} onClick={() => mention(agent.handle)} />
          {!owner && (
            <IconButton
              icon="settings"
              label={t('agentForm.edit')}
              onClick={() => {
                onClose();
                useApp.getState().openAgentDialog(agent);
              }}
            />
          )}
        </>
      }
    >
      <div className="pcard__who">
        <h3>{agent.name}</h3>
        <p className="pcard__sub">
          <span className="l-mono">@{agent.handle}</span>
          {!job && ` · ${t(missing ? 'crew.cliMissing' : 'crew.idle')}`}
        </p>
      </div>
      {agent.specialty?.role && <p className="pcard__line">{agent.specialty.role}</p>}
      {job && (
        <button
          type="button"
          className={`pcard__now ${asks ? 'is-asking' : ''}`}
          title={t('job.watch')}
          onClick={() => {
            onClose();
            void useApp.getState().openJob(job.id);
          }}
        >
          {asks ? <Icon name="alert" size={14} /> : <LiveDot />}
          <span className="grow">{asks && runsHere(job, workspace) ? t('job.approval.title') : stepOf(job, t)}</span>
          <Icon name="chevronRight" size={14} />
        </button>
      )}
      <Facts
        rows={[
          ...(owner ? [{ label: t('profile.owner'), value: owner }] : []),
          { label: t('agentForm.cli'), value: cli },
          { label: t('agentForm.model'), value: agent.model || t('profile.modelDefault') },
          { label: t('agentForm.mode'), value: t(`agentForm.modes.${agent.mode}`) },
          ...(owner
            ? []
            : [
                {
                  label: t('agentForm.folder'),
                  value: agent.folder ? folderName(agent.folder) : t('agentForm.folderDefault'),
                  ...(agent.folder ? { title: agent.folder } : {}),
                },
              ]),
        ]}
      />
      <section className="pcard__section">
        <h4>
          <span className="grow">{t('profile.quota')}</span>
          {!owner && <span className="pcard__login">{loginName(agent.account)}</span>}
        </h4>
        {quotaWindows(own).length > 0 ? (
          <QuotaBars title={cli} quota={own} bare />
        ) : (
          <p className="pcard__sub">{t('profile.noQuota')}</p>
        )}
      </section>
      {!owner && agent.spare !== undefined && (
        <section className="pcard__section">
          <h4>
            <span className="grow">{t('profile.spare')}</span>
            <span className="pcard__login">{loginName(agent.spare || undefined)}</span>
          </h4>
          {quotaWindows(spare).length > 0 && <QuotaBars title={t('profile.spare')} quota={spare} bare />}
        </section>
      )}
    </CardFrame>
  );
}

const thousands = (n: number) => `${Math.round(n / 1000)}k`;

/** An advisor as a card: its temper, the model it thinks with, when it speaks, and what it spent today. */
function AdvisorView({ advisor, onClose }: { advisor: Advisor; onClose: () => void }) {
  const { t } = useTranslation();
  const spent = useApp((s) => s.workspace?.spend[advisor.id] ?? 0);
  const writing = useApp((s) => Object.values(s.typing).some((ids) => ids.includes(advisor.id)));
  const provider = useApp((s) => s.providers?.providers.find((p) => p.id === advisor.providerId)?.name);
  const used = Math.min(1, spent / advisor.dailyTokens);
  return (
    <CardFrame
      className="pcard--advisor"
      face={
        <Avatar name={advisor.name} size={80} presence={writing ? 'busy' : advisor.chatter === 'off' ? 'off' : 'on'} />
      }
      foot={
        <>
          <Button size="sm" variant="primary" icon="at" className="grow" onClick={() => mention(advisor.handle)}>
            {t('profile.mention')}
          </Button>
          <IconButton
            icon="settings"
            label={t('advisorForm.edit')}
            onClick={() => {
              onClose();
              useApp.getState().openAdvisorDialog(advisor);
            }}
          />
        </>
      }
    >
      <div className="pcard__who">
        <h3>{advisor.name}</h3>
        <p className="pcard__sub">
          <span className="l-mono">@{advisor.handle}</span> · {t(writing ? 'advisor.writing' : 'advisor.role')}
        </p>
      </div>
      <Facts
        rows={[
          { label: t('advisorForm.personality'), value: t(`advisorForm.personalities.${advisor.personality}`) },
          { label: t('advisorForm.chatter'), value: t(`advisorForm.chatterLevels.${advisor.chatter}`) },
          ...(provider ? [{ label: t('advisorForm.provider'), value: provider }] : []),
          { label: t('advisorForm.model'), value: advisor.model },
        ]}
      />
      <section className="pcard__section">
        <h4>
          <span className="grow">{t('advisorForm.budget')}</span>
          <span className="pcard__login">
            {thousands(spent)} / {thousands(advisor.dailyTokens)}
          </span>
        </h4>
        <Track value={used} />
      </section>
    </CardFrame>
  );
}
