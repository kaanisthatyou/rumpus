import {
  type Advisor,
  type Agent,
  BRAND,
  type Channel,
  type CommandKey,
  commandName,
  commandNames,
  findInvites,
  handleOf,
  type Job,
  type Message,
  parseCommand,
} from '@rumpus/protocol';
import { Avatar, Bub, Button, Chip, Icon, IconButton, Kbd } from '@rumpus/ui';
import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { remoteOwner } from '../agents/owner';
import { MessageFiles, StagedTile } from '../files/FileView';
import { type Staged, stage, unstage, useFiles } from '../files/state';
import { GoalCard } from '../goals/GoalCard';
import { AgentAvatar } from '../people/AgentAvatar';
import { nameStyle, PersonAvatar, PersonButton, usePerson } from '../people/people';
import { RaceCard } from '../races/RaceCard';
import { fillCommand, RefImage } from '../records/RecordsView';
import { core } from '../rpc';
import { SearchOpener } from '../search/SearchPanel';
import { useApp } from '../store';
import { clock, dayKey, dayLabel } from './format';
import { InviteCard } from './InviteCard';
import { JobCard } from './JobCard';
import { Markdown } from './Markdown';
import { CiteChip } from './Reports';

const EMPTY: Message[] = [];
const NO_ADVISORS: Advisor[] = [];
const NO_AGENTS: Agent[] = [];
const NO_REFS: string[] = [];
const NO_STAGED: Staged[] = [];

/** A record attached to a message or to the message being written. */
function RefChip({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const { t } = useTranslation();
  const record = useApp((s) => s.records.find((r) => r.id === id));
  if (!record) return null;
  return (
    <span className="refchip">
      {record.kind === 'reference' ? (
        <RefImage id={record.id} className="refchip__thumb" />
      ) : (
        <Icon name={record.kind === 'idea' ? 'idea' : 'bookmark'} size={13} />
      )}
      <span className="refchip__title">{record.title}</span>
      {onRemove && (
        <button type="button" className="refchip__x" aria-label={t('records.remove')} onClick={onRemove}>
          <Icon name="close" size={11} />
        </button>
      )}
    </span>
  );
}

/** What a specialist handed to whoever asked: the fields of its RESULT line. */
function ResultBlock({ result }: { result: Record<string, unknown> }) {
  const { t } = useTranslation();
  const { ok, ...rest } = result;
  const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
  const fields = Object.entries(rest).filter(([, v]) => v !== null && v !== undefined && v !== '');
  return (
    <div className={`result ${ok === false ? 'is-failed' : ''}`}>
      <span className="result__head">
        <Icon name={ok === false ? 'close' : 'check'} size={12} />
        {t(ok === false ? 'specialists.resultFailed' : 'specialists.resultOk')}
      </span>
      {fields.length > 0 && (
        <dl>
          {fields.slice(0, 12).map(([k, v]) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{show(v)}</dd>
            </Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}

/** How close two messages of one person must be to read as one run (the second without its header). */
const RUN_MS = 5 * 60 * 1000;

function MessageRow({
  message,
  agents,
  jobs,
  compact,
}: {
  message: Message;
  agents: Agent[];
  jobs: Job[];
  /** Follows a message of the same person closely: no avatar or name, the time shows on hover. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const me = useApp((s) => s.workspace?.me.id);
  const myHandle = useApp((s) => handleOf(s.workspace?.me.name ?? ''));
  const editMessage = useApp((s) => s.editMessage);
  const deleteMessage = useApp((s) => s.deleteMessage);
  const saveRecord = useApp((s) => s.saveRecord);
  const flash = useApp((s) => s.flash);
  const [editing, setEditing] = useState(false);
  const saveIdea = async () => {
    const first = message.text.trim().split('\n')[0] ?? '';
    const saved = await saveRecord({
      kind: 'idea',
      title: first.length > 80 ? `${first.slice(0, 80)}…` : first || '—',
      body: message.text,
      sourceId: message.id,
    });
    if (saved) flash(t('records.saved'));
  };
  const [draft, setDraft] = useState(message.text);
  const a = message.author;
  const own = a.kind === 'person' && a.id === me;
  // In a team workspace, a message of this person's that no other member's computer has yet (PLAN.md 6.5).
  const pending = useApp(
    (s) => own && s.workspace?.kind === 'team' && message.created > (s.workspace.delivered ?? Number.POSITIVE_INFINITY),
  );
  const mentioned = !own && Boolean(myHandle) && message.text.toLowerCase().includes(`@${myHandle}`);
  // An advisor's suggested task (`/todo …`) is already a board card: shown as a line of its own.
  const { body, todos } = useMemo(() => {
    // The agent's end-of-goal mark is for Rumpus, not for people.
    if (a.kind === 'agent')
      return { body: message.text.replace(/^\s*GOAL_DONE\s*$/m, '').trim(), todos: [] as string[] };
    if (a.kind !== 'advisor') return { body: message.text, todos: [] as string[] };
    const lines = message.text.split('\n');
    const tasks = lines.flatMap((l) => /^\/todo\s+(.+)$/.exec(l.trim())?.[1] ?? []);
    return { body: lines.filter((l) => !/^\/todo\s+/.test(l.trim())).join('\n'), todos: tasks };
  }, [a.kind, message.text]);
  // A person is shown as the workspace knows them now (name, color, picture), not as the message was signed.
  const person = usePerson(a.kind === 'person' ? a.id : '', a.kind === 'person' ? a.name : '');
  const name = a.kind === 'system' ? BRAND.name : a.kind === 'person' ? person.name : a.name;
  // Invites a person wrote into the message become cards; a message that is only an invite shows only its card.
  const invites = useMemo(() => (a.kind === 'person' ? findInvites(message.text) : []), [a.kind, message.text]);
  const onlyInvite = invites.length === 1 && message.text.trim() === invites[0];
  const agent = a.kind === 'agent' ? agents.find((x) => x.id === a.id) : undefined;
  const advisor = useApp((s) => (a.kind === 'advisor' ? s.workspace?.advisors.find((x) => x.id === a.id) : undefined));
  const goal = useApp((s) => (a.kind === 'person' ? s.goals.find((g) => g.requestId === message.id) : undefined));
  const race = useApp((s) => (a.kind === 'person' ? s.races.find((r) => r.requestId === message.id) : undefined));

  return (
    <motion.article
      data-msg={message.id}
      className={`msg msg--${a.kind} ${mentioned ? 'is-mention' : ''} ${compact ? 'msg--compact' : ''}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 420, damping: 32 } }}
    >
      {compact && pending ? (
        // A message that follows closely has no header: the mark takes the time's place in the gutter.
        <span className="msg__gutter msg__pending" title={t('channel.notDelivered')}>
          <Icon name="clock" size={11} label={t('channel.notDelivered')} />
        </span>
      ) : compact ? (
        <time className="msg__gutter l-mono">{clock(message.created, true)}</time>
      ) : a.kind === 'person' ? (
        <PersonButton id={a.id} name={name} className="msg__face">
          <PersonAvatar id={a.id} name={a.name} size={32} />
        </PersonButton>
      ) : a.kind === 'agent' ? (
        <AgentAvatar agent={agent} size={32} />
      ) : (
        <Avatar name={name} size={32} />
      )}
      <div className="msg__body">
        <div className="msg__meta">
          {a.kind === 'person' ? (
            <PersonButton id={a.id} name={name} className="msg__name">
              <b className={person.color ? 'named' : ''} style={nameStyle(person.color)}>
                {name}
              </b>
            </PersonButton>
          ) : (
            <b>{name}</b>
          )}
          {agent && <Chip mono>@{agent.handle}</Chip>}
          {advisor && <Chip mono>@{advisor.handle}</Chip>}
          {a.kind === 'advisor' && <span className="msg__role">{t('advisor.role')}</span>}
          {message.routine && (
            <span className="msg__role" title={t('routines.messageHint')}>
              <Icon name="clock" size={11} />
              {t('routines.message')}
            </span>
          )}
          {message.handover && (
            <span className="msg__role" title={t('handover.hint')}>
              {t('handover.part')}
            </span>
          )}
          <time className="l-mono">{clock(message.created)}</time>
          {message.edited && <span className="msg__edited">{t('channel.edited')}</span>}
          {pending && !compact && (
            <span className="msg__pending" title={t('channel.notDelivered')}>
              <Icon name="clock" size={11} label={t('channel.notDelivered')} />
            </span>
          )}
          {!editing && (
            <span className="msg__actions">
              <IconButton size="sm" icon="idea" label={t('records.saveMessage')} onClick={() => void saveIdea()} />
              {own && (
                <>
                  <IconButton size="sm" icon="pencil" label={t('channel.edit')} onClick={() => setEditing(true)} />
                  <IconButton
                    size="sm"
                    icon="trash"
                    label={t('channel.delete')}
                    onClick={() => void deleteMessage(message.id)}
                  />
                </>
              )}
            </span>
          )}
        </div>
        {editing ? (
          <form
            className="msg__edit"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await editMessage(message.id, draft)) setEditing(false);
            }}
          >
            <textarea
              className="l-input"
              value={draft}
              // biome-ignore lint/a11y/noAutofocus: edit mode opens on request and typing is the next step
              autoFocus
              aria-label={t('channel.edit')}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditing(false);
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="msg__editbar">
              <Button size="sm" variant="quiet" onClick={() => setEditing(false)}>
                {t('channel.cancel')}
              </Button>
              <Button size="sm" variant="primary" type="submit">
                {t('channel.save')}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {message.cite && <CiteChip cite={message.cite} />}
            {body && !onlyInvite && <Markdown text={body} />}
            <MessageFiles message={message} />
            {invites.map((code) => (
              <InviteCard key={code} code={code} />
            ))}
            {message.result && <ResultBlock result={message.result} />}
            {message.nudge && message.nudge.for === me && !message.nudge.done && (
              <div className="msg__nudge">
                <Button size="sm" icon="check" onClick={() => void useApp.getState().stopNudge(message.id)}>
                  {message.nudge.button}
                </Button>
              </div>
            )}
            {todos.map((task) => (
              <div key={task} className="msg__todo">
                <Icon name="tasks" size={13} />
                <span>{t('advisor.suggested')}</span>
                <b>{task}</b>
              </div>
            ))}
          </>
        )}
        {message.refs?.length ? (
          <div className="msg__refs">
            {message.refs.map((id) => (
              <RefChip key={id} id={id} />
            ))}
          </div>
        ) : null}
        {goal && <GoalCard goal={goal} agent={agents.find((x) => x.id === goal.agentId)} />}
        {race && <RaceCard race={race} />}
        {jobs
          // A goal's finished jobs are reached from its steps; the running one stays, for steering and approvals.
          .filter((job) => !goal || job.state === 'running' || job.state === 'attention')
          // A race shows its jobs side by side; one that waits for approval still gets its card, for the answer.
          .filter((job) => !race || job.state === 'attention')
          .map((job) => (
            <JobCard key={job.id} job={job} agent={agents.find((x) => x.id === job.agentId)} />
          ))}
      </div>
    </motion.article>
  );
}

const NO_PEOPLE: Record<string, { name: string; at: number }> = {};

function Typing({ channelId }: { channelId: string }) {
  const { t } = useTranslation();
  const ids = useApp((s) => s.typing[channelId] ?? NO_REFS);
  const advisors = useApp((s) => s.workspace?.advisors ?? NO_ADVISORS);
  const crew = useApp((s) => s.workspace?.agents ?? NO_AGENTS);
  const people = useApp((s) => s.peopleTyping[channelId] ?? NO_PEOPLE);
  // People's typing lines fade after a few seconds without news.
  const [now, setNow] = useState(Date.now());
  const anyPeople = Object.keys(people).length > 0;
  useEffect(() => {
    if (!anyPeople) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [anyPeople]);
  const names = [
    ...Object.values(people)
      .filter((p) => now - p.at < 5000)
      .map((p) => p.name),
    ...ids.map((id) => advisors.find((a) => a.id === id)?.name ?? crew.find((a) => a.id === id)?.name).filter(Boolean),
  ];
  return (
    <AnimatePresence>
      {names.length > 0 && (
        <motion.div
          className="typing"
          role="status"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
        >
          <span className="typing__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {t('advisor.typing', { names: names.join(', ') })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface Suggestion {
  key: string;
  insert: string;
  label: string;
  detail: string;
  icon: 'terminal' | 'chevronRight' | 'chat' | 'target' | 'users' | 'bolt';
  /** An agent to mention: shown with its own face. */
  agent?: Agent | undefined;
}

/** What was typed in a channel's box and not sent: it waits there when another channel is opened, and over a restart. */
const DRAFT = 'rumpus.draft.';
function readDraft(channelId: string): string {
  try {
    return localStorage.getItem(DRAFT + channelId) ?? '';
  } catch {
    return '';
  }
}
function writeDraft(channelId: string, text: string): void {
  try {
    if (text.trim()) localStorage.setItem(DRAFT + channelId, text);
    else localStorage.removeItem(DRAFT + channelId);
  } catch {
    // Storage full or off: the draft only lives while the box is open.
  }
}

function Composer({ channel, agents }: { channel: Channel; agents: Agent[] }) {
  const { t, i18n } = useTranslation();
  const send = useApp((s) => s.send);
  const createCard = useApp((s) => s.createCard);
  const newSession = useApp((s) => s.newSession);
  const council = useApp((s) => s.council);
  const advisors = useApp((s) => s.workspace?.advisors ?? NO_ADVISORS);
  const flash = useApp((s) => s.flash);
  const note = useApp((s) => s.note);
  const attached = useApp((s) => s.attached[channel.id] ?? NO_REFS);
  const records = useApp((s) => s.records);
  const attach = useApp((s) => s.attach);
  const detach = useApp((s) => s.detach);
  const inject = useApp((s) => s.inject);
  const citing = useApp((s) => s.citing[channel.id]);
  const uncite = useApp((s) => s.uncite);
  const [picking, setPicking] = useState(false);
  const team = useApp((s) => s.workspace?.kind === 'team');
  const members = useApp((s) => s.workspace?.members);
  const typedAt = useRef(0);
  const me = useApp((s) => s.workspace?.me);
  const tiles = records.filter((r) => r.kind === 'command' && r.pinned);
  const [pickQuery, setPickQuery] = useState('');
  const [text, setText] = useState(() => readDraft(channel.id));
  const [pick, setPick] = useState(0);
  const [adding, setAdding] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const staged = useFiles((s) => s.staged[channel.id] ?? NO_STAGED);
  // Files still on their way hold the message back; a message of files alone needs no words.
  const ready =
    staged.every((s) => s.file || s.error) && (text.trim() !== '' || staged.some((s) => s.file !== undefined));
  useEffect(() => writeDraft(channel.id, text), [channel.id, text]);
  const ref = useRef<HTMLTextAreaElement>(null);
  const own = channel.kind === 'agent' ? agents.find((a) => a.id === channel.agentId) : undefined;

  // Going on (Kaan, 2026-11-19; PLAN.md 5.24): by default the box points at the channel's latest card of an agent of
  // this computer's, and a message goes on in that job's conversation instead of a new session. × sends the next
  // one to a new session; a newer card points the box at itself again.
  const jobs = useApp((s) => s.jobs);
  const wsState = useApp((s) => s.workspace);
  const channelMessages = useApp((s) => s.messages[channel.id] ?? EMPTY);
  const following = useApp((s) => s.following[channel.id]);
  const follow = useApp((s) => s.follow);
  const followable = useMemo(() => {
    const parts = new Set(channelMessages.filter((m) => m.handover).map((m) => m.id));
    return Object.values(jobs)
      .filter((j) => {
        if (j.channelId !== channel.id || parts.has(j.requestId)) return false;
        const agent = agents.find((a) => a.id === j.agentId);
        return Boolean(agent) && !remoteOwner(agent, wsState) && (!own || own.id === j.agentId);
      })
      .sort((a, b) => b.started - a.started);
  }, [jobs, channel.id, channelMessages, agents, wsState, own]);
  const latest = followable[0];
  const picked = following?.pick ? followable.find((j) => j.id === following.pick) : undefined;
  const pointed = picked ?? (latest && latest.id !== following?.off ? latest : undefined);
  const pointedAgent = pointed ? agents.find((a) => a.id === pointed.agentId) : undefined;
  // A message that names only other agents is theirs: it does not go on in this card's conversation.
  const named = [...text.matchAll(/(^|\s)@([a-z0-9][a-z0-9-]*)/g)]
    .map((m) => m[2])
    .filter((h) => agents.some((a) => a.handle === h));
  const goesOn =
    pointed && pointedAgent && (named.length === 0 || named.includes(pointedAgent.handle)) ? pointed : undefined;
  useEffect(() => follow(channel.id, { target: goesOn?.id }), [follow, channel.id, goesOn?.id]);
  const pointedRequest = pointed ? channelMessages.find((m) => m.id === pointed.requestId) : undefined;

  // `@` at the caret lists agents; `/` at the start lists commands.
  const caret = ref.current?.selectionStart ?? text.length;
  const mention = /(^|\s)@([a-z0-9-]*)$/.exec(text.slice(0, caret));
  const command = /^\/([a-zçğıöşü-]*)$/.exec(text.slice(0, caret));
  // A command is offered under its name in the app's language and found by any of its names (`/özet`, `/summary`).
  const offer = (key: CommandKey, icon: Suggestion['icon'], detail: string, takesText = true): Suggestion => {
    const name = commandName(key, i18n.language);
    return { key, insert: takesText ? `${name} ` : name, label: name, detail, icon };
  };
  const commands: Suggestion[] = [
    offer('todo', 'chevronRight', t('commands.todo')),
    offer('goal', 'target', t('commands.goal')),
    offer('race', 'bolt', t('commands.race')),
    offer('remember', 'chevronRight', t('commands.remember')),
    ...(channel.kind === 'channel'
      ? [offer('council', 'chat', t('commands.council')), offer('digest', 'chat', t('commands.digest'))]
      : []),
    offer('status', 'terminal', t('commands.status'), false),
    ...(own ? [offer('newSession', 'chevronRight', t('commands.newSession'), false)] : []),
  ];
  const options: Suggestion[] = mention
    ? [
        ...agents.map((a) => ({
          key: a.id,
          handle: a.handle,
          detail: a.specialty ? `${a.name} · ${a.specialty.role}` : a.name,
          icon: 'terminal' as const,
        })),
        ...(channel.kind === 'channel' ? advisors : []).map((a) => ({
          key: a.id,
          handle: a.handle,
          detail: a.name,
          icon: 'chat' as const,
        })),
        // Other members: a mention marks the message for them and shows on their channel list.
        ...(channel.kind === 'channel' ? (members ?? []) : [])
          .filter((m) => !m.me && handleOf(m.name))
          .map((m) => ({ key: m.device, handle: handleOf(m.name), detail: m.name, icon: 'users' as const })),
      ]
        .filter((x) => x.handle.startsWith(mention[2] ?? ''))
        .slice(0, 8)
        .map((x) => ({
          key: x.key,
          insert: `@${x.handle} `,
          label: `@${x.handle}`,
          detail: x.detail,
          icon: x.icon,
          ...(x.icon === 'terminal' ? { agent: agents.find((a) => a.id === x.key) } : {}),
        }))
    : command
      ? commands.filter((c) => commandNames(c.key as CommandKey).some((n) => n.startsWith(`/${command[1] ?? ''}`)))
      : [];

  // A suggestion typed out in full (a command under any of its names): Enter sends instead of completing it again.
  const typed = text.slice(0, caret);
  const exact =
    options.length === 1 &&
    (typed.endsWith(options[0]?.insert.trim() ?? '\u0000') || (!!command && parseCommand(typed) !== undefined));

  // A saved command put into the box from the records view.
  useEffect(() => {
    if (!inject) return;
    setText((prev) => (prev.trim() ? `${prev}\n${inject.text}` : inject.text));
    useApp.setState({ inject: undefined });
    requestAnimationFrame(() => ref.current?.focus());
  }, [inject]);

  const pickable = records
    .filter((r) => !attached.includes(r.id))
    .filter(
      (r) =>
        !pickQuery.trim() || `${r.title} ${r.tags.join(' ')}`.toLowerCase().includes(pickQuery.trim().toLowerCase()),
    )
    .slice(0, 8);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  });

  const insert = (s: Suggestion) => {
    const length = mention ? (mention[2]?.length ?? 0) + 1 : command ? (command[1]?.length ?? 0) + 1 : 0;
    const start = caret - length;
    const next = `${text.slice(0, start)}${s.insert}${text.slice(caret)}`;
    setText(next);
    setPick(0);
    requestAnimationFrame(() => {
      const pos = start + s.insert.length;
      ref.current?.setSelectionRange(pos, pos);
      ref.current?.focus();
    });
  };

  const submit = async () => {
    const value = text.trim();
    if (!ready) return;
    // A command under its Turkish or its English name, whatever the app's language is.
    const cmd = parseCommand(value);
    if (cmd?.key === 'todo' && cmd.rest) {
      const body = cmd.rest;
      const handle = /(^|\s)@([a-z0-9][a-z0-9-]*)/.exec(body)?.[2];
      const title = body.replace(/(^|\s)@[a-z0-9][a-z0-9-]*/g, ' ').trim() || body;
      if (
        await createCard(title, {
          channelId: channel.id,
          ...(handle ? { agentHandle: handle } : own ? { agentHandle: own.handle } : {}),
        })
      ) {
        setText('');
        flash(t('board.added'));
      }
      return;
    }
    if (cmd?.key === 'remember' && cmd.rest) {
      if (await useApp.getState().remember(cmd.rest)) {
        setText('');
        flash(t('memory.remembered'));
      }
      return;
    }
    if (cmd?.key === 'goal') {
      const body = cmd.rest;
      const handle = /(^|\s)@([a-z0-9][a-z0-9-]*)/.exec(body)?.[2];
      const named = handle ? agents.find((x) => x.handle === handle) : undefined;
      useApp.getState().openGoalDialog({
        channelId: channel.id,
        text: named ? body.replace(/(^|\s)@[a-z0-9][a-z0-9-]*/, ' ').trim() : body,
        ...(named ? { agentId: named.id } : own ? { agentId: own.id } : {}),
      });
      setText('');
      return;
    }
    // `/yarış` (`/race`): the same task for several agents at once, each in a worktree of its own.
    if (cmd?.key === 'race') {
      useApp.getState().openRaceDialog({ channelId: channel.id, text: cmd.rest });
      setText('');
      return;
    }
    // `/meclis` (`/council`): the channel's advisors discuss a topic in turn.
    if (cmd?.key === 'council' && channel.kind === 'channel') {
      if (await council(channel.id, cmd.rest)) setText('');
      return;
    }
    // `/özet` (`/summary`) `[hours | gün, day | hafta, week] [@advisor]`: a summary of the channel by an advisor.
    if (cmd?.key === 'digest' && channel.kind === 'channel') {
      const args = cmd.rest;
      const handle = /@([a-z0-9][a-z0-9-]*)/.exec(args)?.[1];
      const word = args
        .replace(/@[a-z0-9-]+/g, '')
        .trim()
        .toLocaleLowerCase('tr');
      const hours = /^\d+$/.test(word) ? Number(word) : /^(hafta|week)/.test(word) ? 168 : 24;
      if (await useApp.getState().digest(channel.id, hours, handle)) setText('');
      return;
    }
    if (cmd?.key === 'status' && !cmd.rest) {
      useApp.setState({ statusOpen: true, statuses: [] });
      setText('');
      return;
    }
    if (cmd?.key === 'newSession' && !cmd.rest && own) {
      await newSession(own.id, channel.id);
      setText('');
      return;
    }
    // The box empties at once, so what is typed while the message is on its way is not wiped when it lands; a
    // message that could not be sent comes back unless something new was written meanwhile.
    setText('');
    // The next words are a new message: others hear about the typing again at once.
    typedAt.current = 0;
    const via = goesOn?.id;
    const files = staged.flatMap((s) => (s.file ? [s.file.hash] : []));
    const ids = staged.map((s) => s.id);
    if (!(await send(value, { ...(via ? { follow: via } : {}), ...(files.length ? { files } : {}) }))) {
      setText((now) => now || value);
      return;
    }
    unstage(channel.id, ids);
    if (following?.pick) follow(channel.id, { pick: undefined });
  };

  const placeholder = citing
    ? t('reports.answerPlaceholder')
    : own
      ? t('channel.composerAgent', { handle: own.handle })
      : t('shell.composer', { channel: channel.name });
  return (
    <div className="composer">
      <AnimatePresence>
        {options.length > 0 && (
          <motion.ul
            className="mentions"
            aria-label={mention ? t('channel.agents') : t('shortcuts.command')}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
          >
            {options.map((o, i) => (
              <li key={o.key} data-selected={i === pick % options.length || undefined}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(o)}>
                  {o.agent ? (
                    <AgentAvatar agent={o.agent} size={22} />
                  ) : o.icon === 'terminal' ? (
                    <Avatar name="" icon="terminal" size={22} />
                  ) : (
                    <Icon name={o.icon} size={14} />
                  )}
                  <b>{o.label}</b>
                  <span>{o.detail}</span>
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {note && (
          <motion.p
            className="composer__note"
            role="status"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <Icon name="check" size={13} />
            {note}
          </motion.p>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {adding && (
          <motion.div
            className="addmenu"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
          >
            <button
              type="button"
              // biome-ignore lint/a11y/noAutofocus: the menu opens on request
              autoFocus
              onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
              onClick={() => {
                setAdding(false);
                fileInput.current?.click();
              }}
            >
              <Icon name="upload" size={15} />
              {t('files.choose')}
            </button>
            <button
              type="button"
              onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
              onClick={() => {
                setAdding(false);
                setPicking(true);
              }}
            >
              <Icon name="layers" size={15} />
              {t('records.pick')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {picking && (
          <motion.div
            className="picker"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
          >
            <input
              className="l-input"
              // biome-ignore lint/a11y/noAutofocus: the picker opens on request to be searched
              autoFocus
              value={pickQuery}
              placeholder={t('records.search')}
              aria-label={t('records.search')}
              onChange={(e) => setPickQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setPicking(false)}
            />
            <ul>
              {pickable.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      attach(r.id);
                      setPicking(false);
                      setPickQuery('');
                      ref.current?.focus();
                    }}
                  >
                    <RefChip id={r.id} />
                    <span className="picker__kind">
                      {t(`shell.${r.kind === 'idea' ? 'ideas' : r.kind === 'reference' ? 'references' : 'commands'}`)}
                    </span>
                  </button>
                </li>
              ))}
              {pickable.length === 0 && <li className="muted picker__none">{t('palette.none')}</li>}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
      {tiles.length > 0 && (
        <div className="composer__tiles">
          {tiles.map((c) => (
            <button
              key={c.id}
              type="button"
              className="tile"
              title={c.body}
              onClick={() => {
                const filled = fillCommand(c.body || c.title, {
                  user: me?.name ?? '',
                  channel: channel.name,
                  date: new Date().toLocaleDateString(),
                });
                setText((prev) => (prev.trim() ? `${prev}\n${filled}` : filled));
                requestAnimationFrame(() => ref.current?.focus());
              }}
            >
              <Icon name="bookmark" size={12} />
              {c.title}
            </button>
          ))}
        </div>
      )}
      {citing && (
        <div className="composer__cite">
          <CiteChip cite={citing} onRemove={uncite} />
        </div>
      )}
      {pointed && pointedAgent && (
        <div className={`composer__follow${goesOn ? '' : ' is-idle'}`}>
          <button
            type="button"
            className="composer__follow-open"
            title={t('channel.followShow')}
            onClick={() =>
              document
                .querySelector(`[data-job="${pointed.id}"]`)
                ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
            }
          >
            <Icon name="chevronRight" size={13} />
            <b>{t('channel.follow', { name: pointedAgent.name })}</b>
            {pointedRequest?.text && <span>{pointedRequest.text.replace(/\s+/g, ' ').slice(0, 80)}</span>}
          </button>
          <button
            type="button"
            className="composer__follow-x"
            aria-label={t('channel.followClose')}
            title={t('channel.followClose')}
            onClick={() => {
              follow(channel.id, { pick: undefined, off: latest?.id });
              ref.current?.focus();
            }}
          >
            <Icon name="close" size={11} />
          </button>
        </div>
      )}
      {staged.length > 0 && (
        <div className="staging">
          {staged.map((s) => (
            <StagedTile key={s.id} item={s} onRemove={() => unstage(channel.id, [s.id])} />
          ))}
        </div>
      )}
      {attached.length > 0 && (
        <div className="composer__refs">
          {attached.map((id) => (
            <RefChip key={id} id={id} onRemove={() => detach(id)} />
          ))}
        </div>
      )}
      <div
        className={`composer__box${goesOn ? ' is-following' : ''}${pointed?.state === 'running' ? ' is-working' : ''}`}
      >
        <IconButton
          icon="plus"
          label={t('files.attach')}
          aria-expanded={adding}
          onClick={() => {
            setAdding((v) => !v && !picking);
            setPicking(false);
          }}
        />
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          aria-label={t('files.choose')}
          onChange={(e) => {
            void stage(channel.id, [...(e.target.files ?? [])]);
            e.target.value = '';
            ref.current?.focus();
          }}
        />
        <label className="l-sr" htmlFor="composer">
          {placeholder}
        </label>
        <textarea
          id="composer"
          ref={ref}
          rows={1}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setPick(0);
            // Other members see "typing" at most every three seconds.
            if (team && e.target.value.trim() && Date.now() - typedAt.current > 3000) {
              typedAt.current = Date.now();
              void core.call('channels.typing', { channelId: channel.id }).catch(() => {});
            }
          }}
          onPaste={(e) => {
            const files = [...e.clipboardData.files];
            // Text copied from an office program comes with a picture of itself: the text is what was meant.
            if (files.length && !e.clipboardData.getData('text/plain')) {
              e.preventDefault();
              void stage(channel.id, files);
            }
          }}
          onKeyDown={(e) => {
            if (options.length > 0) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setPick((p) => (p + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
                return;
              }
              if (e.key === 'Tab' || (e.key === 'Enter' && !exact)) {
                e.preventDefault();
                const chosen = options[pick % options.length];
                if (chosen) insert(chosen);
                return;
              }
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <Kbd>Enter</Kbd>
        <button
          type="button"
          className="composer__send"
          aria-label={t('shell.send')}
          disabled={!ready}
          onClick={() => void submit()}
        >
          <Icon name="send" size={16} />
        </button>
      </div>
    </div>
  );
}

export function ChannelView({ channel }: { channel: Channel }) {
  const { t, i18n } = useTranslation();
  const [dropping, setDropping] = useState(false);
  const agents = useApp((s) => s.workspace?.agents ?? []);
  const newest = useApp((s) => s.messages[channel.id] ?? EMPTY);
  // An older part of the channel, opened from a search result, stands in for the newest messages.
  const past = useApp((s) => (s.past?.channelId === channel.id ? s.past : undefined));
  const stored = past?.messages ?? newest;
  const meId = useApp((s) => s.workspace?.me.id);
  // An agent's reminders (PLAN.md 5.23) are for one person: other members do not see them.
  const messages = useMemo(
    () =>
      stored.some((m) => m.nudge && m.nudge.for !== meId)
        ? stored.filter((m) => !m.nudge || m.nudge.for === meId)
        : stored,
    [stored, meId],
  );
  const jobs = useApp((s) => s.jobs);
  const newSession = useApp((s) => s.newSession);
  const openAgentDialog = useApp((s) => s.openAgentDialog);
  const workspace = useApp((s) => s.workspace);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  // How many of the latest messages arrived while the channel was closed (as it was when it was opened).
  const fresh = useApp((s) => s.fresh[channel.id]);
  const goals = useApp((s) => s.goals);
  const races = useApp((s) => s.races);
  const goalRequests = useMemo(
    () => new Set([...goals.map((g) => g.requestId), ...races.map((r) => r.requestId)]),
    [goals, races],
  );
  // The line sits above the first of them and stays there while newer messages arrive.
  const firstNewAt = useMemo(() => {
    if (!fresh?.count || past) return -1;
    return messages.filter((m) => m.created <= fresh.at).length - fresh.count;
  }, [fresh, messages, past]);
  const own = channel.kind === 'agent' ? agents.find((a) => a.id === channel.agentId) : undefined;

  const jobsByRequest = useMemo(() => {
    const map = new Map<string, Job[]>();
    for (const j of Object.values(jobs)) {
      if (j.channelId !== channel.id) continue;
      map.set(
        j.requestId,
        [...(map.get(j.requestId) ?? []), j].sort((a, b) => a.started - b.started),
      );
    }
    return map;
  }, [jobs, channel.id]);

  // A message opened from a search: brought to the middle and lit up for a moment.
  const jump = useApp((s) => (s.jump?.channelId === channel.id ? s.jump : undefined));
  useEffect(() => {
    if (!jump) return;
    stick.current = false;
    const row = list.current?.querySelector(`[data-msg="${CSS.escape(jump.id)}"]`);
    row?.scrollIntoView({ block: 'center' });
    row?.animate(
      [
        { background: 'color-mix(in srgb, var(--accent) 22%, transparent)' },
        { background: 'color-mix(in srgb, var(--accent) 16%, transparent)', offset: 0.5 },
        { background: 'transparent' },
      ],
      { duration: 2200, easing: 'ease-out' },
    );
    useApp.setState({ jump: undefined });
  }, [jump]);

  // More of an older part: the message at the edge keeps its place on the screen.
  const keep = useRef<{ row: Element; top: number }>(undefined);
  const more = (way: 'older' | 'newer') => {
    const rows = list.current?.querySelectorAll('[data-msg]');
    const row = way === 'older' ? rows?.[0] : rows?.[rows.length - 1];
    if (row) keep.current = { row, top: row.getBoundingClientRect().top };
    stick.current = false;
    void useApp.getState().morePast(way);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the messages on show change
  useLayoutEffect(() => {
    const held = keep.current;
    keep.current = undefined;
    if (held && list.current) list.current.scrollTop += held.row.getBoundingClientRect().top - held.top;
  }, [messages]);

  // Keep the newest message in view while the reader is at the bottom.
  useEffect(() => {
    const el = list.current;
    if (el && stick.current && !past) el.scrollTop = el.scrollHeight;
  });

  return (
    <main
      className={`chat ${dropping ? 'is-dropping' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        void stage(channel.id, [...e.dataTransfer.files]);
      }}
    >
      {dropping && <p className="depot__drop">{t('files.dropChat', { channel: channel.name })}</p>}
      <header className="chat__head">
        <h2>
          <Icon name={own ? 'terminal' : 'hash'} size={15} />
          {own ? own.name : channel.name}
        </h2>
        {own ? (
          <>
            <Chip mono>@{own.handle}</Chip>
            <Chip mono>{t(`agentForm.modes.${own.mode}`)}</Chip>
            <span className="chat__topic l-mono">{own.folder}</span>
          </>
        ) : (
          <span className="chat__topic">{t('channel.channelHint')}</span>
        )}
        <span className="grow" />
        <SearchOpener />
        {!own &&
          channel.kind === 'channel' &&
          (workspace?.kind === 'personal' || workspace?.role === 'admin') &&
          (workspace?.channels.filter((c) => c.kind === 'channel').length ?? 0) > 1 && (
            <IconButton
              icon="trash"
              label={t('channel.deleteChannel', { name: channel.name })}
              onClick={() =>
                useApp.setState({
                  confirm: {
                    title: t('channel.deleteTitle', { name: channel.name }),
                    body: t('channel.deleteBody'),
                    action: t('channel.deleteAction'),
                    run: () => useApp.getState().deleteChannel(channel.id),
                  },
                  error: undefined,
                })
              }
            />
          )}
        {own && (
          <>
            <Button
              size="sm"
              variant="quiet"
              icon="refresh"
              title={t('channel.newSessionHint')}
              onClick={() => void newSession(own.id, channel.id)}
            >
              {t('channel.newSession')}
            </Button>
            <IconButton icon="settings" label={t('agentForm.edit')} onClick={() => openAgentDialog(own)} />
          </>
        )}
      </header>
      <div
        className="feed"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {past?.older && (
          <Button size="sm" className="past-more" onClick={() => more('older')}>
            {t('find.older')}
          </Button>
        )}
        {messages.length === 0 ? (
          <div className="empty">
            <span className="empty__bub">
              <Bub pose={own ? 'wink' : 'wave'} size={84} />
            </span>
            <p className="empty__title">{t('shell.empty.channel')}</p>
            <p className="empty__sub">
              {own ? t('channel.agentChannelHint', { handle: own.handle }) : t('channel.channelHint')}
            </p>
            {!own &&
              (agents.length === 0 ? (
                <div className="empty__acts">
                  <Button icon="terminal" onClick={() => openAgentDialog('new')}>
                    {t('crew.addAgent')}
                  </Button>
                  <Button icon="spark" onClick={() => useApp.getState().openSpecialistDialog('new')}>
                    {t('specialists.new')}
                  </Button>
                </div>
              ) : (
                <div className="empty__acts">
                  {agents.slice(0, 6).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="tile"
                      title={a.specialty?.role ?? a.name}
                      onClick={() => useApp.setState({ inject: { text: `@${a.handle} `, at: Date.now() } })}
                    >
                      @{a.handle}
                    </button>
                  ))}
                </div>
              ))}
          </div>
        ) : (
          messages.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = !prev || dayKey(prev.created) !== dayKey(m.created);
            // What arrived while the channel was closed starts under a line.
            const firstNew = i === firstNewAt;
            // A person's (or advisor's) messages in quick succession read as one run, unless something hangs
            // under the earlier one (a job, a goal) or either carries a mark of its own.
            // An agent's notes while it works, and the answer after them, read as one run too.
            const notes =
              m.author.kind === 'agent' &&
              prev?.during !== undefined &&
              (m.during === prev.during || m.jobId === prev.during);
            const run =
              prev !== undefined &&
              !newDay &&
              !firstNew &&
              (m.author.kind === 'person' || m.author.kind === 'advisor' || notes) &&
              m.author.kind !== 'system' &&
              prev.author.kind === m.author.kind &&
              'id' in prev.author &&
              prev.author.id === m.author.id &&
              m.created - prev.created < RUN_MS &&
              !m.routine &&
              !prev.routine &&
              !(jobsByRequest.get(prev.id)?.length ?? 0) &&
              !goalRequests.has(prev.id);
            return (
              <Fragment key={m.id}>
                {newDay && (
                  <div className="day">
                    {dayLabel(m.created, i18n.language, t('channel.today'), t('channel.yesterday'))}
                  </div>
                )}
                {firstNew && <div className="day day--new">{t('channel.newMessages')}</div>}
                <MessageRow message={m} agents={agents} jobs={jobsByRequest.get(m.id) ?? []} compact={run} />
              </Fragment>
            );
          })
        )}
        {past?.newer && (
          <Button size="sm" className="past-more" onClick={() => more('newer')}>
            {t('find.newer')}
          </Button>
        )}
        <Typing channelId={channel.id} />
      </div>
      {past && (
        <div className="past-bar" role="status">
          <Icon name="clock" size={14} />
          <span className="grow">{t('find.past')}</span>
          <Button
            size="sm"
            onClick={() => {
              stick.current = true;
              useApp.setState({ past: undefined });
            }}
          >
            {t('find.toNewest')}
          </Button>
        </div>
      )}
      <Composer channel={channel} agents={agents} />
    </main>
  );
}
