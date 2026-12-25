import type {
  Advisor,
  AdvisorInput,
  Agent,
  AgentInput,
  Card,
  CardStatus,
  ChannelGroup,
  Citation,
  CliAccount,
  CliInfo,
  CliKind,
  DeviceStatus,
  FriendsState,
  Goal,
  GoalBudget,
  GoalComment,
  GoalInput,
  Job,
  MemberRole,
  MemorySection,
  MemoryState,
  Message,
  Overview,
  PictureSlot,
  ProjectInput,
  ProjectStatusInput,
  ProjectView,
  ProviderInfo,
  ProviderInput,
  ProvidersState,
  Quota,
  Race,
  RaceInput,
  RecordInput,
  RecordItem,
  ReportMark,
  Result,
  RoleInput,
  RoutineInput,
  RoutineView,
  Settings,
  SettingsPatch,
  TailscaleInfo,
  WorkspaceSlot,
  WorkspaceState,
  WorkspaceSummary,
} from '@rumpus/protocol';
import { BRAND, ERROR_CODES, FILES_CHANNEL, handleOf, reportCode, reportTitle } from '@rumpus/protocol';
import type { IconName } from '@rumpus/ui';
import { create } from 'zustand';
import type { AppInfo, UpdateState } from '../../shared/bridge';
import { agentLabel, concernsMe, runsHere, senderOf } from './agents/owner';
import type { FileItem } from './files/state';
import i18n from './i18n';
import { core, RpcError } from './rpc';
import { plain } from './shell/island-text';
import { play, type Sound } from './sounds';

export type View =
  | 'home'
  | 'depot'
  | 'channel'
  | 'tasks'
  | 'goals'
  | 'routines'
  | 'reports'
  | 'ideas'
  | 'references'
  | 'commands'
  | 'memory'
  | 'project'
  | 'friends';

export type FriendsTab = 'online' | 'all' | 'pending' | 'add';

type Unread = Record<string, { count: number; mention?: boolean }>;

export interface ReportFeed {
  /** The workspace it was loaded for; another one's feed is loaded again. */
  ws?: string;
  messages: Message[];
  marks: Record<string, ReportMark>;
}
const NO_FEED: ReportFeed = { messages: [], marks: {} };

/** A report: an agent's message in the feed that is not a note it wrote while working. */
export const isReport = (m: Message) => m.author.kind === 'agent' && !m.during;
const NO_UNREAD: Unread = {};

/** One line of a context menu: a deed, or a heading over the lines after it. */
export type MenuItem =
  | { label: string; icon?: IconName; run: () => void; danger?: boolean; checked?: boolean }
  | { heading: string }
  | { rule: true };

/** A context menu over the page (a right click on a channel or a group), rendered from App.tsx. */
export interface ContextMenu {
  x: number;
  y: number;
  label: string;
  items: MenuItem[];
}

/** What the confirm dialog asks: its title, what will be lost, the button that does it, and the deed. */
export interface Confirm {
  title: string;
  body: string;
  action: string;
  /** The button's icon when nothing is deleted; without one it is the bin of a deletion. */
  icon?: IconName;
  run: () => Promise<boolean>;
}

export interface AppState {
  settings?: Settings;
  clis?: CliInfo[];
  scanning: boolean;
  tailscale?: TailscaleInfo;
  system?: Result<'system.info'>;
  app?: AppInfo;
  update: UpdateState;
  providers?: ProvidersState;
  /** Error code of the last failed action, shown as a translated line. */
  error?: string;
  /** Set when a CLI login console was opened; CLIs are scanned again when the window regains focus. */
  loginPending: boolean;

  workspace?: WorkspaceState;
  view: View;
  channelId?: string;
  messages: Record<string, Message[]>;
  /** Per channel: what arrived since it was last open, and whether it mentions this person. */
  unread: Unread;
  /** An older part of a channel shown instead of its newest messages (a search result opened in place). */
  past?: { channelId: string; messages: Message[]; older: boolean; newer: boolean } | undefined;
  /** The message to bring into sight and light up. */
  jump?: { channelId: string; id: string } | undefined;
  /** Per channel: how many of its latest messages were unread when it was last opened (the "new" line). */
  fresh: Record<string, { count: number; at: number }>;
  /** The Overview page's numbers, loaded when it opens. */
  overview?: Overview;
  jobs: Record<string, Job>;
  /** Per CLI (`claude-code`) and per extra account (`claude-code:<id>`). */
  quota: Record<string, Quota>;
  /** This computer's extra CLI logins. */
  accounts: CliAccount[];
  /** `/durum`: open, and what each computer reported. */
  statusOpen?: boolean;
  statuses: DeviceStatus[];
  /** The job shown in the live view, if any. */
  watching?: string;
  /** The agent dialog: an agent to edit, `new` for a new one, or closed. */
  agentDialog?: Agent | 'new' | { kind: CliKind };
  /** The routine dialog: a routine to edit, `new`, or closed. */
  routineDialog?: RoutineView | 'new';
  /** The specialist dialog: a specialist to edit, `new` for the template gallery, or closed. */
  specialistDialog?: Agent | 'new';
  advisorDialog?: Advisor | 'new';
  goals: Goal[];
  /** Races started on this computer in the open workspace. */
  races: Race[];
  raceDialog?: { channelId: string; text: string };
  workspaces: WorkspaceSummary[];
  newWorkspaceOpen?: boolean;
  /** An invite the app was opened with (a `rumpus://join/…` link): the join dialog starts with it. */
  joinCode?: string;
  inviteOpen?: boolean;
  memory?: MemoryState;
  /** On a narrow screen: the channel list or the crew over the chat. */
  panel?: 'side' | 'crew';
  /** The crew panel opened over the page from its strip (a window too narrow for the panel beside the page). */
  crewPeek?: boolean;
  /** Other members typing, per channel: device → name and when it was last heard. */
  peopleTyping: Record<string, Record<string, { name: string; at: number }>>;
  /** Workspaces in the background with something new from another member. */
  activity: Record<string, boolean>;
  /** `/goal`: the dialog, with the goal text typed so far. */
  goalDialog?: { channelId: string; text: string; agentId?: string };
  /** Advisors writing right now, per channel. */
  typing: Record<string, string[]>;
  cards: Card[];
  records: RecordItem[];
  projects: ProjectView[];
  /** The project shown when the view is `project`. */
  projectId?: string;
  /** The project dialog: a project to edit, `new`, or closed. */
  projectDialog?: ProjectView | 'new';
  /** Records attached to the next message, per channel. */
  attached: Record<string, string[]>;
  /** The report the next message answers, per channel (PLAN.md 5.21). */
  citing: Record<string, Citation>;
  /**
   * Going on in a job's conversation (PLAN.md 5.24), per channel: `pick` a card chosen with its button (else the
   * latest card counts), `off` the card whose going-on was closed with ×, `target` the card the box points at now.
   */
  following: Record<string, { pick?: string; off?: string; target?: string }>;
  /** The report open over the page, by its message id. */
  report?: string | undefined;
  /** The report feed (the board's Reports page), loaded when the page first opens in a workspace. */
  reportFeed: ReportFeed;
  /** Counts up when images that were missing may have arrived: what showed none asks again. */
  imagesEpoch: number;
  /** Images shown full size over the page: a message's, from the one at `index`. */
  lightbox?: { items: FileItem[]; index: number } | undefined;
  /** Messages' images as data URLs, by `<message id>/<blob>`, loaded when first shown. */
  pictures: Record<string, string>;
  /** Full images of references, loaded when first shown. */
  images: Record<string, string>;
  /** People's and workspaces' pictures as data URLs, by blob name, loaded when first shown. */
  faces: Record<string, string>;
  /**
   * The profile card over the page: whose, and where it was opened from (`x` is where it stands to the right of
   * what was clicked, `left` where its right edge stands when it goes to the left instead).
   */
  /** A person's card by device id, or an agent's or an advisor's by its id with `agent` or `advisor` set. */
  profileCard?:
    | {
        id: string;
        x: number;
        left: number;
        y: number;
        name?: string;
        agent?: boolean;
        advisor?: boolean;
        /** Opened with the keyboard: the card takes the focus. */
        keys?: boolean;
      }
    | undefined;
  /** A question before something that cannot be undone (deleting a channel or a workspace). */
  confirm?: Confirm | undefined;
  /** The open context menu. */
  menu?: ContextMenu | undefined;
  /** The open team workspace's own dialog: its look and its roles. */
  workspaceDialog?: boolean;
  /** Friends and the requests on their way (PLAN.md 5.20), shown on their page (5.31). */
  friends?: FriendsState;
  friendsTab: FriendsTab;
  /** The menu of one's own presence, over the person's panel (or the rail while the channel list is hidden). */
  statusMenu?: { left: number; bottom: number; settings?: boolean } | undefined;
  /** Settings open on this tab ("Edit profile"); cleared when they close. */
  settingsTab?: string | undefined;
  /** Text to put into the message box of the open channel (a saved command). */
  inject?: { text: string; at: number };
  paletteOpen: boolean;
  /** A shortcut is being recorded in Settings: global shortcuts pause. */
  recording?: boolean;
  shortcutsOpen: boolean;
  /** A short confirmation line, cleared after a few seconds. */
  note?: string;

  init(): Promise<void>;
  patch(patch: SettingsPatch): Promise<void>;
  scan(): Promise<void>;
  login(kind: CliKind, account?: string): Promise<void>;
  loadAccounts(refresh?: boolean): Promise<void>;
  loadStatus(): Promise<void>;
  addAccount(kind: CliKind, name: string, folder?: string): Promise<boolean>;
  removeAccount(id: string): Promise<void>;
  refreshTailscale(): Promise<void>;
  refreshSystem(): Promise<void>;
  clearError(): void;

  loadWorkspace(): Promise<void>;
  setView(view: View): void;
  /** Hides or shows the channel list. */
  toggleSidebar(): void;
  /** Narrows the crew panel to its strip or opens it: beside the page in a wide window, over it in a narrow one. */
  toggleCrew(): void;
  openChannel(id: string): Promise<void>;
  /** Opens a message where it stands, loading the part of its channel around it when it is an older one. */
  jumpTo(channelId: string, id: string): Promise<void>;
  /** More of the older part shown: before its first message or after its last. */
  morePast(way: 'older' | 'newer'): Promise<void>;
  /** `follow`: the job whose conversation the message goes on in. */
  send(text: string, opts?: { follow?: string; files?: string[] }): Promise<boolean>;
  /** Points the box of a job's channel at it (the card's button), or `off` closes going on there for that card. */
  follow(
    channelId: string,
    patch: { pick?: string | undefined; off?: string | undefined; target?: string | undefined },
  ): void;
  editMessage(id: string, text: string): Promise<boolean>;
  deleteMessage(id: string): Promise<void>;
  createChannel(name: string): Promise<boolean>;
  loadReports(): Promise<void>;
  /** Marks reports read or unread, pinned or not; without ids every report is read. */
  markReports(ids: string[] | undefined, mark: ReportMark): Promise<void>;
  /**
   * Answers a report: the agent's own channel opens with the report attached to the next message; with `text`
   * (the answers to its questions) that message is sent at once.
   */
  answerReport(report: Message, request?: Message, text?: string): Promise<boolean>;
  /** Takes the report off the next message of the open channel. */
  uncite(): void;
  openReport(id: string | undefined): void;
  loadPicture(message: string, blob: string): Promise<string | undefined>;
  deleteChannel(id: string): Promise<boolean>;
  renameChannel(id: string, name: string): Promise<boolean>;
  /** Clears a channel's unread count without opening it. */
  markRead(id: string): void;
  /** The workspace's channel groups, all of them (shown at once, then kept; an admin's). */
  saveGroups(groups: ChannelGroup[]): Promise<boolean>;
  deleteWorkspace(id: string): Promise<boolean>;
  /** `picture`: a data URL to give the agent once it is saved (a card's picture). */
  saveAgent(input: AgentInput, picture?: string): Promise<boolean>;
  deleteAgent(id: string): Promise<boolean>;
  newSession(agentId: string, channelId: string): Promise<void>;
  stopJob(id: string): Promise<void>;
  /** The button under an agent's reminder: it stops reminding of what waits now. */
  stopNudge(id: string): Promise<void>;
  steerJob(id: string, text: string): Promise<boolean>;
  answerJob(id: string, allow: boolean): Promise<void>;
  watch(jobId: string | undefined): void;
  openAgentDialog(target: AppState['agentDialog']): void;
  openSpecialistDialog(target: AppState['specialistDialog']): void;
  saveRoutine(input: RoutineInput): Promise<boolean>;
  deleteRoutine(id: string): Promise<void>;
  runRoutine(id: string): Promise<boolean>;
  /** A specialist's waiting lesson: kept (as edited) or dropped. */
  answerLesson(id: string, keep: boolean, text?: string): Promise<void>;
  openAdvisorDialog(target: AppState['advisorDialog']): void;
  openGoalDialog(target: AppState['goalDialog']): void;
  openRaceDialog(target: AppState['raceDialog']): void;
  startRace(input: RaceInput): Promise<boolean>;
  stopRace(id: string): Promise<void>;
  /** Keeps one contestant's work; false when it could not be applied (the reason is flashed). */
  pickRace(id: string, agentId: string): Promise<boolean>;
  closeRace(id: string): Promise<void>;
  openWorkspace(id: string): Promise<void>;
  createWorkspace(name: string): Promise<boolean>;
  createInvite(role: MemberRole, hours: number): Promise<{ code: string; link: string } | undefined>;
  saveMemory(section: MemorySection, text: string): Promise<void>;
  remember(text: string): Promise<boolean>;
  acceptMemory(id: string, text?: string): Promise<void>;
  rejectMemory(id: string): Promise<void>;
  joinWithCode(code: string): Promise<boolean>;
  answerJoin(id: string, approve: boolean): Promise<void>;
  setMemberRole(device: string, role: MemberRole): Promise<void>;
  removeMember(device: string): Promise<void>;
  loadFace(blob: string): Promise<void>;
  /** Sets one of this person's pictures from a data URL, or takes it away (null). */
  setPicture(slot: PictureSlot, data: string | null): Promise<void>;
  saveLook(patch: { name?: string; about?: string }): Promise<boolean>;
  /** The open workspace's picture, or with `id` another one's. */
  setWorkspacePicture(slot: WorkspaceSlot, data: string | null, id?: string): Promise<void>;
  /** Everything in a workspace counts as read. */
  readWorkspace(id: string): Promise<void>;
  muteWorkspace(id: string, on: boolean): Promise<void>;
  /** Gives an agent of this computer a picture from a data URL, or takes it away (null). */
  setAgentPicture(id: string, data: string | null): Promise<void>;
  saveRole(input: RoleInput): Promise<boolean>;
  deleteRole(id: string): Promise<void>;
  assignRoles(device: string, roles: string[]): Promise<void>;
  /** The friends page, on a tab. */
  openFriends(tab?: FriendsTab): void;
  /** Reads the friends; with `listen` (their page) the app also starts listening for them. */
  loadFriends(listen?: boolean): Promise<void>;
  addFriend(code: string): Promise<boolean>;
  answerFriend(id: string, accept: boolean): Promise<void>;
  cancelFriend(device: string): Promise<void>;
  removeFriend(device: string): Promise<boolean>;
  /** Switches this computer to the network a friend was last on, after the person confirmed it. */
  connectFriend(device: string): Promise<boolean>;
  networkBack(): Promise<boolean>;
  createGoal(input: GoalInput): Promise<boolean>;
  approveGoal(id: string, comments: GoalComment[]): Promise<void>;
  stopGoal(id: string): Promise<void>;
  resumeGoal(id: string, more?: Partial<GoalBudget>): Promise<void>;
  removeWorktree(id: string): Promise<void>;
  saveAdvisor(input: AdvisorInput): Promise<boolean>;
  deleteAdvisor(id: string): Promise<void>;
  council(channelId: string, topic: string): Promise<boolean>;
  digest(channelId: string, hours: number, handle?: string): Promise<boolean>;
  createCard(title: string, opts?: { channelId?: string; agentHandle?: string }): Promise<boolean>;
  updateCard(
    id: string,
    patch: { title?: string; status?: CardStatus; assigneeAgentId?: string | null },
  ): Promise<void>;
  deleteCard(id: string): Promise<void>;
  runCard(id: string): Promise<void>;
  openJob(jobId: string): Promise<void>;
  setPalette(open: boolean): void;
  setShortcuts(open: boolean): void;
  flash(note: string): void;
  saveProvider(input: ProviderInput): Promise<ProviderInfo | undefined>;
  removeProvider(id: string): Promise<void>;
  removeProviderKey(id: string, keyId: string): Promise<void>;
  fetchModels(id: string): Promise<void>;
  saveRecord(input: RecordInput): Promise<RecordItem | undefined>;
  openProject(id: string): void;
  openProjectDialog(target: AppState['projectDialog']): void;
  saveProject(input: ProjectInput): Promise<ProjectView | undefined>;
  deleteProject(id: string): Promise<void>;
  saveStatus(input: ProjectStatusInput): Promise<boolean>;
  deleteRecord(id: string): Promise<void>;
  attach(id: string): void;
  detach(id: string): void;
  loadImage(id: string): Promise<string | undefined>;
  putInComposer(text: string): void;
}

/** An RPC refusal carries its code; a main-process refusal arrives as "Error invoking …: Error: <code>". */
const codeOf = (err: unknown): string => {
  if (err instanceof RpcError) return err.code;
  const code = /Error: ([a-z_]+)$/.exec(String((err as Error)?.message ?? ''))?.[1];
  return code && (ERROR_CODES as readonly string[]).includes(code) ? code : 'internal';
};

/** The last open channel, a per-window convenience; storage may be unavailable, so every access is guarded. */
const lastChannel = {
  get(ws = 'personal'): string | undefined {
    try {
      return localStorage.getItem(ws === 'personal' ? 'rumpus.lastChannel' : `rumpus.lastChannel.${ws}`) ?? undefined;
    } catch {
      return undefined;
    }
  },
  set(id: string, ws = 'personal'): void {
    try {
      localStorage.setItem(ws === 'personal' ? 'rumpus.lastChannel' : `rumpus.lastChannel.${ws}`, id);
    } catch {
      // nothing to remember then
    }
  },
};

/** Changes to the settings sent to the core and not answered yet. */
let patchesInFlight = 0;

/** Pictures being asked for from the core right now. */
const loadingFaces = new Set<string>();

/** From this width on the crew panel fits beside the page; below it the strip stands there. */
export const WIDE = '(min-width: 1180px)';
/** The narrow layout: a phone, or a window as narrow as one. */
export const PHONE = '(max-width: 760px)';

/** Jobs that came with a page of messages; a running one is known better here. */
function withJobs(now: Record<string, Job>, page: Job[]): Record<string, Job> {
  const jobs = { ...now };
  for (const j of page) if (!jobs[j.id] || jobs[j.id]?.state !== 'running') jobs[j.id] = j;
  return jobs;
}

/** How many messages of an older part of a channel are loaded at once, on each side. */
const PAST = 60;

function upsert(list: Message[], m: Message): Message[] {
  const i = list.findIndex((x) => x.id === m.id);
  if (i >= 0) return list.map((x) => (x.id === m.id ? m : x));
  return [...list, m].sort((a, b) => a.created - b.created);
}

/** The window is on screen (not hidden in the tray); the main process says when it changes. */
let windowShown = true;
/** Nobody is looking: the window is in the tray, or another app is in front. */
const away = () => !windowShown || !document.hasFocus();

export const useApp = create<AppState>((set, get) => {
  /** Runs an RPC call; a refusal becomes the error line and returns undefined. */
  async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      const r = await fn();
      set({ error: undefined });
      return r;
    } catch (err) {
      set({ error: codeOf(err) });
      return undefined;
    }
  }

  /** Do not disturb: no sound, no notification and no toast here; everything still arrives and is counted. */
  const quiet = () => get().settings?.presence === 'dnd';

  /** An OS notification, unless they are turned off in Settings; silent when the app plays its own sound. */
  function notify(title: string, body: string): void {
    if (get().settings?.notifications === false || quiet()) return;
    void window.rumpus.shell.notify(title, body, get().settings?.sounds !== false);
  }

  /**
   * Other people's messages while the app is in the background: one notification and one sound for what arrives
   * together (a catch-up after a night away brings many at once), each on its own when it comes alone.
   */
  let notices: { title: string; body: string; channel: string; ws: string }[] = [];
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function noticeMessage(n: { title: string; body: string; channel: string; ws: string }): void {
    notices.push(n);
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      const batch = notices;
      notices = [];
      const first = batch[0];
      if (!first) return;
      sound('message');
      if (batch.length === 1) {
        notify(first.title, first.body);
        return;
      }
      const channels = [...new Set(batch.map((b) => `#${b.channel}`))];
      notify(
        i18n.t('notice.many', { count: batch.length }),
        `${channels.slice(0, 4).join(', ')}${channels.length > 4 ? ' …' : ''} · ${first.ws}`,
      );
    }, 800);
  }

  /**
   * A job that ended well is told with its answer, not only with who finished it. The answer comes into the channel
   * a moment after the job's end, so the notification waits for it and says just who finished when none comes.
   */
  const endings = new Map<string, { who: string; timer: ReturnType<typeof setTimeout> }>();
  function noticeEnding(jobId: string, who: string): void {
    const timer = setTimeout(() => {
      endings.delete(jobId);
      notify(i18n.t('job.notify.done'), who);
    }, 2000);
    endings.set(jobId, { who, timer });
  }
  /** A message that is the answer of a job waiting in `endings`: notified with its words; true when it was. */
  function noticeAnswer(m: Message): boolean {
    const ending = m.jobId ? endings.get(m.jobId) : undefined;
    if (!m.jobId || !ending || m.author.kind === 'person') return false;
    clearTimeout(ending.timer);
    endings.delete(m.jobId);
    const text = plain(m.text);
    if (text) notify(ending.who, text);
    else notify(i18n.t('job.notify.done'), ending.who);
    return true;
  }

  /** Reports that arrived together, for one toast (a catch-up brings several at once). */
  let toasts: Message[] = [];
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * A message in the report feed: on the Reports page if it is loaded, and for a report of this person's (their
   * agent wrote it, or the job was theirs), a sound and Bub's toast over the screen (PLAN.md 5.21).
   */
  function onReport(m: Message): void {
    set((s) =>
      s.reportFeed.ws === s.workspace?.id
        ? { reportFeed: { ...s.reportFeed, messages: upsert(s.reportFeed.messages, m) } }
        : {},
    );
    const ws = get().workspace;
    if (!ws || !isReport(m) || m.author.kind !== 'agent') return;
    const agentId = m.author.id;
    const agent = ws.agents.find((a) => a.id === agentId);
    const job = m.jobId ? get().jobs[m.jobId] : undefined;
    const mine = ws.kind !== 'team' || !agent?.owner || agent.owner === ws.me.id || (job ? concernsMe(job, ws) : false);
    if (!mine || muted()) return;
    sound('report');
    // Reading the Reports page in a window in front: the card is right there.
    if (get().view === 'reports' && !away()) return;
    if (get().settings?.notifications === false || quiet()) return;
    toasts.push(m);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      const batch = toasts;
      toasts = [];
      const last = batch.at(-1);
      if (!last) return;
      const request = last.jobId ? get().jobs[last.jobId]?.requestId : undefined;
      const asked = request ? get().reportFeed.messages.find((x) => x.id === request) : undefined;
      const settings = get().settings;
      const theme =
        settings?.theme === 'light' ||
        (settings?.theme === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches)
          ? 'light'
          : 'dark';
      const decisions = last.decisions?.length ?? 0;
      void window.rumpus.toast.show({
        id: last.id,
        title: reportTitle(last, asked) || i18n.t('reports.untitled'),
        by:
          last.author.kind === 'agent'
            ? agentLabel(
                ws.agents.find((a) => a.id === agentId),
                ws,
              ) || last.author.name
            : '',
        code: reportCode(last.id),
        count: batch.length,
        decisions,
        look: { theme, accent: settings?.accent ?? 'lime', motion: settings?.motion ?? 'system' },
        labels: {
          kind: i18n.t('reports.toast.kind'),
          open: i18n.t('reports.toast.open'),
          close: i18n.t('common.close'),
          more: i18n.t('reports.toast.more', { count: batch.length - 1 }),
          decisions: i18n.t('reports.decisions.waiting', { count: decisions }),
        },
      });
    }, 600);
  }

  /** The open workspace is muted: nothing of it is heard or notified, except an approval that waits. */
  const muted = (): boolean => {
    const { settings, workspace } = get();
    return Boolean(workspace && settings?.mutedWorkspaces?.includes(workspace.id));
  };

  /** One of the app's sounds, unless they are turned off in Settings. */
  function sound(which: Sound): void {
    if (get().settings?.sounds !== false && !quiet()) play(which);
  }

  return {
    scanning: false,
    update: { status: 'disabled' },
    loginPending: false,
    view: 'channel',
    friendsTab: 'online',
    messages: {},
    unread: NO_UNREAD,
    fresh: {},
    jobs: {},
    quota: {},
    accounts: [],
    statuses: [],
    cards: [],
    records: [],
    projects: [],
    attached: {},
    citing: {},
    following: {},
    reportFeed: NO_FEED,
    imagesEpoch: 0,
    pictures: {},
    images: {},
    faces: {},
    paletteOpen: false,
    typing: {},
    goals: [],
    races: [],
    workspaces: [],
    peopleTyping: {},
    activity: {},
    shortcutsOpen: false,

    async init() {
      // The window comes back from the tray: what arrived in the channel on screen meanwhile is read now, under the
      // line that marks it new.
      window.rumpus.shell.onShown((shown) => {
        windowShown = shown;
        if (!shown) return;
        const { view, channelId, unread } = get();
        const missed = channelId ? unread[channelId] : undefined;
        if (view !== 'channel' || !channelId || !missed) return;
        set((st) => {
          const { [channelId]: _read, ...rest } = st.unread;
          return { unread: rest, fresh: { ...st.fresh, [channelId]: { count: missed.count, at: Date.now() } } };
        });
        void core.call('channels.read', { channelId }).catch(() => {});
      });
      // An invite link the app was opened with (or handed by a second copy of it): the join dialog, filled in.
      const join = (link: string | null) => link && set({ newWorkspaceOpen: true, joinCode: link, error: undefined });
      window.rumpus.links.onJoin(join);
      void window.rumpus.links.pending().then(join);
      core.on('settings.changed', (settings) => {
        // While this window's own changes are on their way, their last answer is what the settings are.
        if (patchesInFlight > 0) return;
        set({ settings });
        void i18n.changeLanguage(settings.language);
      });
      core.on('clis.changed', (clis) => set({ clis }));
      core.on('workspace.changed', (workspace) => {
        const before = get().workspace;
        set({ workspace });
        // Someone asks to join while Rumpus is in the background: an OS notification for the admin.
        const fresh = (workspace.joins ?? []).filter((j) => !(before?.joins ?? []).some((b) => b.id === j.id));
        if (fresh.length && before?.id === workspace.id) sound('join');
        if (fresh.length && before?.id === workspace.id && away()) {
          notify(
            i18n.t('invite.notifyTitle'),
            i18n.t('invite.wants', {
              name: fresh[0]?.name ?? '',
              role: i18n.t(`shell.role.${fresh[0]?.role ?? 'viewer'}`),
            }),
          );
        }
        const { channelId } = get();
        if (!channelId || !workspace.channels.some((c) => c.id === channelId)) {
          const first = workspace.channels[0];
          if (first) void get().openChannel(first.id);
        }
      });
      core.on('message.added', (m) => {
        // Files put straight into the depot belong to its page, not to a channel (files/state.ts).
        if (m.channelId === FILES_CHANNEL) return;
        // A job's answer is its end's notification; it is not told again as a message.
        const told = noticeAnswer(m);
        // An agent's one reminder of what waits on this person (PLAN.md 5.23) is a notification too.
        if (m.nudge && !m.nudge.done && m.author.kind === 'agent' && m.nudge.for === get().workspace?.me.id) {
          notify(i18n.t('notice.waiting', { name: m.author.name }), plain(m.text));
        }
        // The report feed is not a channel on screen: its page and its count of unread reports take it.
        if (get().workspace?.reportChannels?.includes(m.channelId)) {
          onReport(m);
          return;
        }
        set((s) => {
          // A message from someone ends their typing line.
          const typing = { ...(s.peopleTyping[m.channelId] ?? {}) };
          if (m.author.kind === 'person') delete typing[m.author.id];
          // In a channel that is not on screen it counts as unread; a mention of this person is marked.
          const me = s.workspace?.me;
          const mine = m.author.kind === 'person' && m.author.id === me?.id;
          // The channel on screen, while the window is: one hidden in the tray sees nothing.
          const seen = s.view === 'channel' && s.channelId === m.channelId && windowShown;
          const handle = handleOf(me?.name ?? '');
          const before = s.unread[m.channelId];
          const fresh =
            mine && s.fresh[m.channelId]?.count ? { ...s.fresh, [m.channelId]: { count: 0, at: 0 } } : s.fresh;
          const unread =
            mine || seen
              ? s.unread
              : {
                  ...s.unread,
                  [m.channelId]: {
                    count: (before?.count ?? 0) + 1,
                    ...(before?.mention || (handle && m.text.toLowerCase().includes(`@${handle}`))
                      ? { mention: true }
                      : {}),
                  },
                };
          return {
            messages: { ...s.messages, [m.channelId]: upsert(s.messages[m.channelId] ?? [], m) },
            peopleTyping: { ...s.peopleTyping, [m.channelId]: typing },
            unread,
            fresh,
          };
        });
        // What arrives in the channel on screen is read as it comes.
        if (get().view === 'channel' && get().channelId === m.channelId && m.author.kind !== 'person' && windowShown) {
          void core.call('channels.read', { channelId: m.channelId }).catch(() => {});
        }
        // Another member writes, or another member's agent or advisor names this person, while Rumpus is in the
        // background: an OS notification under the sender's own name (a bot's with its owner's).
        const ws = get().workspace;
        const from = ws ? senderOf(m, ws) : undefined;
        if (ws && from && away() && !told && !muted()) {
          const channel = ws.channels.find((c) => c.id === m.channelId)?.name ?? '';
          noticeMessage({
            title: `#${channel} · ${ws.name}`,
            body: `${from}: ${m.text.slice(0, 200)}`,
            channel,
            ws: ws.name,
          });
        }
      });
      core.on('memory.changed', (memory) => set({ memory }));
      core.on('blob.added', ({ blob }) => void get().loadFace(blob));
      core.on('reports.images', () => set((s) => ({ imagesEpoch: s.imagesEpoch + 1 })));
      // The toast over the screen was clicked: the report, on its page.
      window.rumpus.toast.onOpen((id) => {
        get().setView('reports');
        get().openReport(id);
      });
      core.on('friends.changed', (friends) => {
        const before = get().friends;
        set({ friends });
        // Someone asks to be friends: heard, and told by the system while the app is in the background.
        const fresh = friends.requests.filter((r) => !(before?.requests ?? []).some((b) => b.id === r.id));
        if (!before || fresh.length === 0) return;
        sound('join');
        if (away()) {
          notify(i18n.t('friends.notifyTitle'), i18n.t('friends.wants', { name: fresh[0]?.name ?? '' }));
        }
      });
      core.on('status.changed', (status) =>
        set((s) => ({
          statuses: s.statuses.some((x) => x.device === status.device)
            ? s.statuses.map((x) => (x.device === status.device ? status : x))
            : [...s.statuses, status],
        })),
      );
      core.on('person.typing', ({ channelId, device, name }) =>
        set((s) => ({
          peopleTyping: {
            ...s.peopleTyping,
            [channelId]: { ...(s.peopleTyping[channelId] ?? {}), [device]: { name, at: Date.now() } },
          },
        })),
      );
      core.on('workspace.activity', ({ id }) => set((s) => ({ activity: { ...s.activity, [id]: true } })));
      core.on('message.updated', (m) =>
        set((s) => ({
          ...(s.past?.messages.some((x) => x.id === m.id)
            ? { past: { ...s.past, messages: upsert(s.past.messages, m) } }
            : {}),
          messages: { ...s.messages, [m.channelId]: upsert(s.messages[m.channelId] ?? [], m) },
          ...(s.workspace?.reportChannels?.includes(m.channelId)
            ? { reportFeed: { ...s.reportFeed, messages: upsert(s.reportFeed.messages, m) } }
            : {}),
        })),
      );
      core.on('message.deleted', ({ id, channelId }) =>
        set((s) => ({
          ...(s.past ? { past: { ...s.past, messages: s.past.messages.filter((m) => m.id !== id) } } : {}),
          messages: { ...s.messages, [channelId]: (s.messages[channelId] ?? []).filter((m) => m.id !== id) },
          ...(s.workspace?.reportChannels?.includes(channelId)
            ? { reportFeed: { ...s.reportFeed, messages: s.reportFeed.messages.filter((m) => m.id !== id) } }
            : {}),
        })),
      );
      core.on('job.updated', (job) => {
        const before = get().jobs[job.id];
        set((s) => ({ jobs: { ...s.jobs, [job.id]: job } }));
        // What can be heard and what notifies is only what is this person's business. An approval is its agent's
        // owner's to give, so a job that waits on another member's computer is silent here (it used to ring and
        // notify everyone); the end of a job is told for this computer's agents and for jobs this person asked for.
        const ws = get().workspace;
        const worked = before?.state === 'running' || before?.state === 'attention';
        const asks = job.state === 'attention' && before?.state !== 'attention' && runsHere(job, ws);
        const ended = worked && (job.state === 'done' || job.state === 'failed') && concernsMe(job, ws) && !muted();
        if (asks) sound('attention');
        else if (ended) sound(job.state === 'done' ? 'done' : 'failed');
        if ((asks || ended) && away()) {
          // An agent of another member is announced with its owner's name.
          const who = agentLabel(
            ws?.agents.find((a) => a.id === job.agentId),
            ws,
          );
          if (asks) {
            const what = [job.approval?.label ? i18n.t(`job.tool.${job.approval.label}`) : '', job.approval?.arg ?? '']
              .filter(Boolean)
              .join(' · ');
            notify(i18n.t('job.approval.notifyTitle'), `${who}: ${what}`);
          } else if (job.state === 'done') {
            noticeEnding(job.id, who);
          } else {
            notify(i18n.t('job.notify.failed'), who);
          }
        }
      });
      core.on('quota.changed', ({ kind, quota }) => set((s) => ({ quota: { ...s.quota, [kind]: quota } })));
      core.on('card.changed', (card) =>
        set((s) => ({
          cards: s.cards.some((c) => c.id === card.id)
            ? s.cards.map((c) => (c.id === card.id ? card : c))
            : [...s.cards, card],
        })),
      );
      core.on('card.deleted', ({ id }) => set((s) => ({ cards: s.cards.filter((c) => c.id !== id) })));
      core.on('record.changed', (record) =>
        set((s) => ({
          records: s.records.some((r) => r.id === record.id)
            ? s.records.map((r) => (r.id === record.id ? record : r))
            : [record, ...s.records],
        })),
      );
      core.on('record.deleted', ({ id }) => set((s) => ({ records: s.records.filter((r) => r.id !== id) })));
      core.on('project.changed', (project) =>
        set((s) => ({
          projects: s.projects.some((p) => p.id === project.id)
            ? s.projects.map((p) => (p.id === project.id ? project : p))
            : [...s.projects, project],
        })),
      );
      core.on('project.deleted', ({ id }) =>
        set((s) => ({
          projects: s.projects.filter((p) => p.id !== id),
          ...(s.projectId === id && s.view === 'project' ? { view: 'channel' as const, projectId: undefined } : {}),
        })),
      );
      core.on('advisor.typing', ({ advisorId, channelId, on }) =>
        set((s) => {
          const now = (s.typing[channelId] ?? []).filter((id) => id !== advisorId);
          return { typing: { ...s.typing, [channelId]: on ? [...now, advisorId] : now } };
        }),
      );
      // An agent writing a reminder shows like an advisor writing: its id in the channel's typing list.
      core.on('agent.typing', ({ agentId, channelId, on }) =>
        set((s) => {
          const now = (s.typing[channelId] ?? []).filter((id) => id !== agentId);
          return { typing: { ...s.typing, [channelId]: on ? [...now, agentId] : now } };
        }),
      );
      core.on('goal.changed', (goal) =>
        set((s) => ({
          goals: s.goals.some((g) => g.id === goal.id)
            ? s.goals.map((g) => (g.id === goal.id ? goal : g))
            : [...s.goals, goal],
        })),
      );
      core.on('race.changed', (race) =>
        set((s) => ({
          races: s.races.some((r) => r.id === race.id)
            ? s.races.map((r) => (r.id === race.id ? race : r))
            : [...s.races, race],
        })),
      );
      core.on('advisor.spend', (spend) => set((s) => (s.workspace ? { workspace: { ...s.workspace, spend } } : {})));
      core.on('advisor.failed', ({ advisorId, code }) => {
        const name = get().workspace?.advisors.find((a) => a.id === advisorId)?.name ?? '';
        get().flash(`${name}: ${i18n.t(`errors.${code}`, i18n.t('errors.internal'))}`);
      });
      window.rumpus.updates.onChange((update) => set({ update }));
      core.on('workspaces.changed', (workspaces) => set({ workspaces }));
      void core.call('workspaces.list').then((workspaces) => set({ workspaces }));
      void get().loadFriends();
      window.rumpus.providers.onChange((providers) => set({ providers }));
      void window.rumpus.providers.state().then((providers) => set({ providers }));

      const [settings, app, update] = await Promise.all([
        core.call('settings.get'),
        window.rumpus.shell.appInfo(),
        window.rumpus.updates.state(),
      ]);
      await i18n.changeLanguage(settings.language);
      // The start page: the overview, or (the default) the channel that was open last.
      set({ settings, app, update, ...(settings.startView === 'home' ? { view: 'home' as const } : {}) });
      // The quick-entry key lives in settings; the main process registers it for the whole system.
      const quickKey = settings.shortcuts.quickEntry;
      if (quickKey) void window.rumpus.quick.setKey(quickKey);
      // Running without a window: the main process hears it now and whenever these settings or the language change.
      let sentBackground = '';
      const sendBackground = (s: Settings | undefined) => {
        if (!s) return;
        const background = {
          tray: s.tray,
          startAtLogin: s.startAtLogin,
          labels: {
            tip: BRAND.name,
            open: i18n.t('tray.open', { app: BRAND.name }),
            quit: i18n.t('tray.quit'),
            hidden: i18n.t('tray.hidden', { app: BRAND.name }),
          },
        };
        const key = JSON.stringify(background);
        if (key === sentBackground) return;
        sentBackground = key;
        void window.rumpus.shell.setBackground(background);
      };
      sendBackground(settings);
      useApp.subscribe((s, prev) => {
        if (s.settings !== prev.settings) sendBackground(s.settings);
      });
      void get().refreshSystem();
      void get().scan();
      void get().loadAccounts();
      void get().refreshTailscale();
      if (settings.onboarded) void get().loadWorkspace();
      // The core may restart; read its state again when a new connection arrives.
      core.onConnect(() => {
        void core.call('settings.get').then((s) => set({ settings: s }));
        if (get().settings?.onboarded) void get().loadWorkspace();
      });
    },

    async patch(patch) {
      // Show the change at once; the core's answer confirms it, a refusal puts the old value back.
      const before = get().settings;
      if (before) {
        set({ settings: { ...before, ...patch, profile: { ...before.profile, ...patch.profile } } });
        if (patch.language) void i18n.changeLanguage(patch.language);
      }
      patchesInFlight += 1;
      try {
        const settings = await core.call('settings.update', patch);
        patchesInFlight -= 1;
        // Answers come in the order the changes were sent, each with everything up to it. While a later change
        // is on its way, showing this answer would take that change back for a moment (a color picked right
        // after a text field was left jumped back; the packaged app's e2e run caught it).
        if (patchesInFlight === 0) set({ settings, error: undefined });
        if (patch.dataDir !== undefined) {
          void get().refreshSystem();
          set({ messages: {}, jobs: {}, channelId: undefined });
          if (settings.onboarded) void get().loadWorkspace();
        }
        if (patch.onboarded) void get().loadWorkspace();
        if (patch.agentFolder !== undefined) void get().refreshSystem();
      } catch (err) {
        patchesInFlight -= 1;
        // With a later change still on its way, its answer says what the settings are.
        const last = patchesInFlight === 0;
        set({ error: codeOf(err), ...(before && last ? { settings: before } : {}) });
        if (before && last) void i18n.changeLanguage(before.language);
      }
    },

    async scan() {
      set({ scanning: true });
      try {
        set({ clis: await core.call('clis.list', { refresh: true }) });
      } catch (err) {
        set({ error: codeOf(err) });
      } finally {
        set({ scanning: false });
      }
    },

    async login(kind, account) {
      if (await attempt(() => core.call('clis.login', { kind, ...(account ? { account } : {}) })))
        set({ loginPending: true });
    },

    async loadAccounts(refresh = false) {
      const accounts = await attempt(() => core.call('accounts.list', { refresh }));
      if (accounts) set({ accounts });
    },

    async loadStatus() {
      const statuses = await attempt(() => core.call('status.get'));
      if (statuses) set({ statuses });
    },

    async addAccount(kind, name, folder) {
      const accounts = await attempt(() => core.call('accounts.add', { kind, name, ...(folder ? { folder } : {}) }));
      if (accounts) set({ accounts });
      return Boolean(accounts);
    },

    async removeAccount(id) {
      const accounts = await attempt(() => core.call('accounts.remove', { id }));
      if (accounts) set({ accounts });
    },

    async refreshTailscale() {
      try {
        set({ tailscale: await core.call('tailscale.status') });
      } catch {
        set({ tailscale: { state: 'unknown' } });
      }
    },

    async refreshSystem() {
      const system = await attempt(() => core.call('system.info'));
      if (system) set({ system });
    },

    clearError() {
      set({ error: undefined });
    },

    // ---------------------------------------------------------------- workspace

    async loadWorkspace() {
      const workspace = await attempt(() => core.call('workspace.get'));
      if (!workspace) return;
      const jobs = { ...get().jobs };
      for (const j of workspace.active) jobs[j.id] = j;
      const quota = (await attempt(() => core.call('quota.get'))) ?? {};
      const cards = (await attempt(() => core.call('cards.list'))) ?? [];
      const records = (await attempt(() => core.call('records.list', {}))) ?? [];
      const goals = (await attempt(() => core.call('goals.list'))) ?? [];
      const races = (await attempt(() => core.call('races.list'))) ?? [];
      const memory = await attempt(() => core.call('memory.get'));
      const projects = (await attempt(() => core.call('projects.list'))) ?? [];
      set({
        workspace,
        jobs,
        quota,
        cards,
        records,
        goals,
        races,
        projects,
        unread: workspace.unread ?? NO_UNREAD,
        ...(memory ? { memory } : {}),
      });
      const current = get().channelId ?? lastChannel.get(workspace.id);
      const target = workspace.channels.find((c) => c.id === current) ?? workspace.channels[0];
      // The overview or the friends stay in front when that is the page on screen (right after a start, for one).
      const before = get().view;
      if (target) await get().openChannel(target.id);
      if (before === 'home' || before === 'friends') set({ view: before });
    },

    setView(view) {
      set({ view, panel: undefined, crewPeek: false });
    },

    toggleSidebar() {
      const settings = get().settings;
      if (settings) void get().patch({ sidebar: !settings.sidebar });
    },

    toggleCrew() {
      const settings = get().settings;
      if (!settings) return;
      if (window.matchMedia(WIDE).matches) void get().patch({ crew: settings.crew === 'panel' ? 'strip' : 'panel' });
      else set((s) => ({ crewPeek: !s.crewPeek }));
    },

    async openChannel(id) {
      set((s) => {
        const { [id]: read, ...unread } = s.unread;
        // Returning to the channel on screen keeps the line where it was; a channel with nothing new has none.
        const fresh =
          s.channelId === id && s.view === 'channel'
            ? s.fresh
            : { ...s.fresh, [id]: { count: read?.count ?? 0, at: Date.now() } };
        return { channelId: id, view: 'channel', panel: undefined, crewPeek: false, unread, fresh, past: undefined };
      });
      void core.call('channels.read', { channelId: id }).catch(() => {});
      lastChannel.set(id, get().workspace?.id);
      const page = await attempt(() => core.call('messages.list', { channelId: id, limit: 150 }));
      if (!page) return;
      set((s) => ({ messages: { ...s.messages, [id]: page.messages }, jobs: withJobs(s.jobs, page.jobs) }));
    },

    async jumpTo(channelId, id) {
      if (get().workspace?.reportChannels?.includes(channelId)) return get().openReport(id);
      await get().openChannel(channelId);
      if (!(get().messages[channelId] ?? []).some((m) => m.id === id)) {
        const page = await attempt(() => core.call('messages.list', { channelId, around: id, limit: PAST }));
        // Another channel was opened meanwhile.
        if (!page || get().channelId !== channelId) return;
        const at = page.messages.findIndex((m) => m.id === id);
        set((s) => ({
          past: {
            channelId,
            messages: page.messages,
            older: at + 1 >= PAST,
            newer: page.messages.length - at - 1 >= PAST,
          },
          jobs: withJobs(s.jobs, page.jobs),
        }));
      }
      if (get().channelId === channelId) set({ jump: { channelId, id } });
    },

    async morePast(way) {
      const past = get().past;
      const edge = way === 'older' ? past?.messages[0] : past?.messages.at(-1);
      if (!past || !edge) return;
      const { channelId } = past;
      const page = await attempt(() =>
        core.call('messages.list', {
          channelId,
          limit: PAST,
          ...(way === 'older' ? { before: edge.created } : { after: edge.created }),
        }),
      );
      if (!page) return;
      set((s) => {
        if (s.past?.channelId !== channelId) return {};
        const jobs = withJobs(s.jobs, page.jobs);
        const messages = page.messages.reduce(upsert, s.past.messages);
        const full = page.messages.length >= PAST;
        if (way === 'older') return { past: { ...s.past, messages, older: full }, jobs };
        // It reached the newest messages: the two parts are one again.
        const newest = s.messages[channelId] ?? [];
        if (!full || newest.some((m) => m.id === page.messages.at(-1)?.id))
          return { past: undefined, messages: { ...s.messages, [channelId]: newest.reduce(upsert, messages) }, jobs };
        return { past: { ...s.past, messages }, jobs };
      });
    },

    follow(channelId, patch) {
      const now = get().following[channelId] ?? {};
      const next = { ...now, ...patch };
      if (now.pick === next.pick && now.off === next.off && now.target === next.target) return;
      set((s) => ({ following: { ...s.following, [channelId]: next } }));
    },

    async send(text, opts = {}) {
      const channelId = get().channelId;
      if (!channelId || (!text.trim() && !opts.files?.length)) return false;
      const refs = get().attached[channelId] ?? [];
      const cite = get().citing[channelId];
      const ok = Boolean(
        await attempt(() =>
          core.call('messages.send', {
            channelId,
            text,
            ...(refs.length ? { refs } : {}),
            ...(cite ? { cite: cite.id } : {}),
            ...(opts.follow ? { follow: opts.follow } : {}),
            ...(opts.files?.length ? { files: opts.files } : {}),
          }),
        ),
      );
      // What was sent stands under the newest messages.
      if (ok && get().past) set({ past: undefined });
      if (ok && (refs.length || cite))
        set((s) => {
          const { [channelId]: _sent, ...citing } = s.citing;
          return { attached: { ...s.attached, [channelId]: [] }, citing };
        });
      return ok;
    },

    async answerReport(report, request, text) {
      const ws = get().workspace;
      if (!ws || report.author.kind !== 'agent') return false;
      const agentId = report.author.id;
      const agent = ws.agents.find((a) => a.id === agentId);
      // The agent's own channel; without one (the agent is gone), the first text channel with its name typed in.
      const own = ws.channels.find((c) => c.kind === 'agent' && c.agentId === agentId);
      const target = own ?? ws.channels.find((c) => c.kind === 'channel' && !c.reports);
      if (!target) return false;
      const cite: Citation = {
        id: report.id,
        channelId: report.channelId,
        title: reportTitle(report, request),
        at: report.created,
        by: report.author.name,
      };
      set((s) => ({ citing: { ...s.citing, [target.id]: cite }, report: undefined, lightbox: undefined }));
      await get().openChannel(target.id);
      if (text) return get().send(!own && agent ? `@${agent.handle} ${text}` : text);
      if (!own && agent) set({ inject: { text: `@${agent.handle} `, at: Date.now() } });
      return true;
    },

    uncite() {
      const channelId = get().channelId;
      if (!channelId) return;
      set((s) => {
        const { [channelId]: _gone, ...citing } = s.citing;
        return { citing };
      });
    },

    openReport(id) {
      set({ report: id, lightbox: undefined });
      // Opening a report reads it.
      if (id && !get().reportFeed.marks[id]?.read) void get().markReports([id], { read: true });
    },

    async loadPicture(message, blob) {
      const key = `${message}/${blob}`;
      const cached = get().pictures[key];
      if (cached) return cached;
      const url = await core.call('messages.image', { id: message, blob }).catch(() => undefined);
      if (url) set((s) => ({ pictures: { ...s.pictures, [key]: url } }));
      return url;
    },

    async editMessage(id, text) {
      return Boolean(await attempt(() => core.call('messages.edit', { id, text })));
    },

    async deleteMessage(id) {
      await attempt(() => core.call('messages.delete', { id }));
    },

    async createChannel(name) {
      const channel = await attempt(() => core.call('channels.create', { name }));
      if (!channel) return false;
      await get().loadWorkspace();
      await get().openChannel(channel.id);
      return true;
    },

    async loadReports() {
      const ws = get().workspace?.id;
      const page = await core.call('reports.list', { limit: 200 }).catch(() => undefined);
      if (!page || get().workspace?.id !== ws) return;
      set((s) => {
        const jobs = { ...s.jobs };
        for (const j of page.jobs) if (!jobs[j.id] || jobs[j.id]?.state !== 'running') jobs[j.id] = j;
        return { reportFeed: { ...(ws ? { ws } : {}), messages: page.messages, marks: page.marks }, jobs };
      });
    },

    async markReports(ids, mark) {
      // Shown at once; the core keeps it (and recounts the unread ones).
      set((s) => {
        const marks = { ...s.reportFeed.marks };
        for (const id of ids ?? s.reportFeed.messages.filter(isReport).map((m) => m.id)) {
          marks[id] = { ...marks[id], ...(ids ? mark : { read: true }) };
        }
        return { reportFeed: { ...s.reportFeed, marks } };
      });
      await core.call('reports.mark', { ...(ids ? { ids } : {}), ...mark }).catch(() => {});
    },

    async deleteChannel(id) {
      const done = await attempt(() => core.call('channels.delete', { id }));
      if (!done) return false;
      if (get().channelId === id) set({ channelId: undefined });
      await get().loadWorkspace();
      return true;
    },

    async renameChannel(id, name) {
      const channel = await attempt(() => core.call('channels.rename', { id, name }));
      if (!channel) return false;
      await get().loadWorkspace();
      return true;
    },

    async saveGroups(groups) {
      const before = get().workspace;
      if (before) set({ workspace: { ...before, groups } });
      const done = await attempt(() => core.call('channels.groups', { groups }));
      if (!done) await get().loadWorkspace();
      return Boolean(done);
    },

    markRead(id) {
      set((s) => {
        const { [id]: _read, ...unread } = s.unread;
        return { unread };
      });
      void core.call('channels.read', { channelId: id }).catch(() => {});
    },

    async deleteWorkspace(id) {
      const wasOpen = get().workspace?.id === id;
      const done = await attempt(() => core.call('workspaces.delete', { id }));
      if (!done) return false;
      set((s) => {
        const { [id]: _gone, ...activity } = s.activity;
        return {
          workspaceDialog: false,
          activity,
          ...(wasOpen ? { channelId: undefined, view: 'channel' as const, jobs: {}, watching: undefined } : {}),
        };
      });
      if (wasOpen) await get().loadWorkspace();
      return true;
    },

    async saveAgent(input, picture) {
      const agent = await attempt(() => core.call('agents.save', input));
      if (!agent) return false;
      if (picture) await attempt(() => core.call('agents.picture', { id: agent.id, data: picture }));
      set({ agentDialog: undefined, specialistDialog: undefined });
      await get().loadWorkspace();
      return true;
    },

    async deleteAgent(id) {
      if (!(await attempt(() => core.call('agents.delete', { id })))) return false;
      set({ agentDialog: undefined, specialistDialog: undefined });
      await get().loadWorkspace();
      return true;
    },

    async newSession(agentId, channelId) {
      await attempt(() => core.call('agents.newSession', { agentId, channelId }));
    },

    async stopNudge(id) {
      await attempt(() => core.call('nudges.stop', { id }));
    },
    async stopJob(id) {
      await attempt(() => core.call('jobs.stop', { id }));
    },

    async steerJob(id, text) {
      return Boolean(await attempt(() => core.call('jobs.steer', { id, text })));
    },

    async answerJob(id, allow) {
      await attempt(() => core.call('jobs.answer', { id, allow }));
    },

    watch(jobId) {
      set({ watching: jobId });
    },

    openAgentDialog(target) {
      // A specialist has a form of its own.
      if (target && target !== 'new' && 'id' in target && target.specialty) {
        set({ specialistDialog: target, error: undefined });
        return;
      }
      set({ agentDialog: target, error: undefined });
    },

    openSpecialistDialog(target) {
      set({ specialistDialog: target, error: undefined });
    },

    async saveRoutine(input) {
      return Boolean(await attempt(() => core.call('routines.save', input)));
    },

    async deleteRoutine(id) {
      await attempt(() => core.call('routines.delete', { id }));
    },

    async runRoutine(id) {
      return Boolean(await attempt(() => core.call('routines.run', { id })));
    },

    async answerLesson(id, keep, text) {
      const done = await attempt(() =>
        keep ? core.call('lessons.accept', { id, ...(text ? { text } : {}) }) : core.call('lessons.reject', { id }),
      );
      if (done) await get().loadWorkspace();
    },

    async openWorkspace(id) {
      if (get().workspace?.id === id) {
        // From the friends page back to the workspace behind it.
        if (get().view === 'friends') get().setView('channel');
        return;
      }
      const state = await attempt(() => core.call('workspaces.open', { id }));
      if (!state) return;
      // A different workspace: what was on screen belongs to the other one.
      set((s) => ({
        workspace: state,
        channelId: undefined,
        view: 'channel',
        jobs: {},
        watching: undefined,
        activity: { ...s.activity, [id]: false },
      }));
      await get().loadWorkspace();
    },

    async saveMemory(section, text) {
      const memory = await attempt(() => core.call('memory.save', { section, text }));
      if (memory) set({ memory });
    },

    async remember(text) {
      const memory = await attempt(() => core.call('memory.remember', { text }));
      if (memory) set({ memory });
      return Boolean(memory);
    },

    async acceptMemory(id, text) {
      const memory = await attempt(() => core.call('memory.accept', { id, ...(text !== undefined ? { text } : {}) }));
      if (memory) set({ memory });
    },

    async rejectMemory(id) {
      const memory = await attempt(() => core.call('memory.reject', { id }));
      if (memory) set({ memory });
    },

    async createInvite(role, hours) {
      const made = await attempt(() => core.call('invites.create', { role, hours }));
      return made ? { code: made.code, link: made.link } : undefined;
    },

    async joinWithCode(code) {
      return Boolean(await attempt(() => core.call('invites.join', { code })));
    },

    async answerJoin(id, approve) {
      await attempt(() => core.call('invites.answer', { id, approve }));
    },

    async setMemberRole(device, role) {
      await attempt(() => core.call('members.setRole', { device, role }));
    },

    async removeMember(device) {
      await attempt(() => core.call('members.remove', { device }));
    },

    async loadFace(blob) {
      if (get().faces[blob] || loadingFaces.has(blob)) return;
      loadingFaces.add(blob);
      try {
        const url = await core.call('blobs.get', { blob });
        set((s) => ({ faces: { ...s.faces, [blob]: url } }));
      } catch {
        // Not on this computer yet: `blob.added` asks again once it has come from its owner.
      } finally {
        loadingFaces.delete(blob);
      }
    },

    async setPicture(slot, data) {
      const settings = await attempt(() => core.call('profile.picture', { slot, data }));
      // A change to the settings that is still on its way answers with the picture too.
      if (settings && patchesInFlight === 0) set({ settings });
    },

    async saveLook(patch) {
      const workspace = await attempt(() => core.call('workspace.look', patch));
      if (workspace) set({ workspace });
      return Boolean(workspace);
    },

    async setWorkspacePicture(slot, data, id) {
      const workspace = await attempt(() => core.call('workspace.picture', { slot, data, ...(id ? { id } : {}) }));
      if (workspace && workspace.id === get().workspace?.id) set({ workspace });
    },

    async readWorkspace(id) {
      if (!(await attempt(() => core.call('workspaces.read', { id })))) return;
      set((s) => ({
        activity: { ...s.activity, [id]: false },
        ...(s.workspace?.id === id ? { unread: NO_UNREAD } : {}),
      }));
    },

    async muteWorkspace(id, on) {
      const rest = (get().settings?.mutedWorkspaces ?? []).filter((x) => x !== id);
      await get().patch({ mutedWorkspaces: on ? [...rest, id] : rest });
    },

    async setAgentPicture(id, data) {
      if (await attempt(() => core.call('agents.picture', { id, data }))) await get().loadWorkspace();
    },

    async saveRole(input) {
      return Boolean(await attempt(() => core.call('roles.save', input)));
    },

    async deleteRole(id) {
      await attempt(() => core.call('roles.delete', { id }));
    },

    async assignRoles(device, roles) {
      await attempt(() => core.call('roles.assign', { device, roles }));
    },

    openFriends(tab) {
      const friends = get().friends;
      const any = (friends?.friends.length ?? 0) > 0;
      set({
        // Nobody yet: the page opens on adding someone; a waiting request comes first.
        friendsTab: tab ?? (friends?.requests.length ? 'pending' : any ? get().friendsTab : 'add'),
        error: undefined,
      });
      get().setView('friends');
    },

    async loadFriends(listen) {
      try {
        set({ friends: await core.call('friends.get', listen ? { listen: true } : undefined) });
      } catch {
        // The rail simply shows no friends then.
      }
    },

    async addFriend(code) {
      const friends = await attempt(() => core.call('friends.add', { code }));
      if (friends) set({ friends });
      return Boolean(friends);
    },

    async answerFriend(id, accept) {
      const friends = await attempt(() => core.call('friends.answer', { id, accept }));
      if (friends) set({ friends });
    },

    async cancelFriend(device) {
      const friends = await attempt(() => core.call('friends.cancel', { device }));
      if (friends) set({ friends });
    },

    async removeFriend(device) {
      const friends = await attempt(() => core.call('friends.remove', { device }));
      if (friends) set({ friends });
      return Boolean(friends);
    },

    async connectFriend(device) {
      const friends = await attempt(() => core.call('friends.connect', { device }));
      if (friends) set({ friends });
      void get().refreshTailscale();
      return Boolean(friends);
    },

    async networkBack() {
      const friends = await attempt(() => core.call('friends.back'));
      if (friends) set({ friends });
      void get().refreshTailscale();
      return Boolean(friends);
    },

    async createWorkspace(name) {
      const created = await attempt(() => core.call('workspaces.create', { name }));
      if (!created) return false;
      await get().openWorkspace(created.id);
      return true;
    },

    openGoalDialog(target) {
      set({ goalDialog: target, error: undefined });
    },

    openRaceDialog(target) {
      set({ raceDialog: target, error: undefined });
    },

    async startRace(input) {
      const race = await attempt(() => core.call('races.start', input));
      if (!race) return false;
      set((s) => ({
        raceDialog: undefined,
        races: s.races.some((r) => r.id === race.id) ? s.races : [...s.races, race],
      }));
      return true;
    },

    async stopRace(id) {
      await attempt(() => core.call('races.stop', { id }));
    },

    async pickRace(id, agentId) {
      try {
        await core.call('races.pick', { id, agentId });
        return true;
      } catch (err) {
        get().flash(i18n.t(`errors.${codeOf(err)}`, i18n.t('errors.internal')));
        return false;
      }
    },

    async closeRace(id) {
      await attempt(() => core.call('races.close', { id }));
    },

    async createGoal(input) {
      const goal = await attempt(() => core.call('goals.create', input));
      if (!goal) return false;
      set((s) => ({
        goalDialog: undefined,
        goals: s.goals.some((g) => g.id === goal.id) ? s.goals : [...s.goals, goal],
      }));
      return true;
    },

    async approveGoal(id, comments) {
      await attempt(() => core.call('goals.approve', { id, comments }));
    },

    async stopGoal(id) {
      await attempt(() => core.call('goals.stop', { id }));
    },

    async removeWorktree(id) {
      await attempt(() => core.call('goals.removeWorktree', { id }));
    },

    async resumeGoal(id, more) {
      await attempt(() => core.call('goals.resume', { id, ...(more ? { more } : {}) }));
    },

    openAdvisorDialog(target) {
      set({ advisorDialog: target, error: undefined });
    },

    async saveAdvisor(input) {
      const advisor = await attempt(() => core.call('advisors.save', input));
      if (!advisor) return false;
      set({ advisorDialog: undefined });
      await get().loadWorkspace();
      return true;
    },

    async deleteAdvisor(id) {
      if (await attempt(() => core.call('advisors.delete', { id }))) {
        set({ advisorDialog: undefined });
        await get().loadWorkspace();
      }
    },

    async council(channelId, topic) {
      return Boolean(await attempt(() => core.call('advisors.council', { channelId, topic })));
    },

    async digest(channelId, hours, handle) {
      return Boolean(
        await attempt(() => core.call('advisors.digest', { channelId, hours, ...(handle ? { handle } : {}) })),
      );
    },

    async createCard(title, opts = {}) {
      const card = await attempt(() => core.call('cards.create', { title, ...opts }));
      return Boolean(card);
    },

    async updateCard(id, patch) {
      // Moving a card shows at once; the core's event confirms it.
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === id
            ? {
                ...c,
                ...(patch.title ? { title: patch.title } : {}),
                ...(patch.status ? { status: patch.status } : {}),
              }
            : c,
        ),
      }));
      await attempt(() => core.call('cards.update', { id, ...patch }));
    },

    async deleteCard(id) {
      await attempt(() => core.call('cards.delete', { id }));
    },

    async runCard(id) {
      await attempt(() => core.call('cards.run', { id }));
    },

    async openJob(jobId) {
      const job = get().jobs[jobId];
      if (!job) return;
      await get().openChannel(job.channelId);
      set({ watching: jobId });
    },

    setPalette(open) {
      set({ paletteOpen: open });
    },

    setShortcuts(open) {
      set({ shortcutsOpen: open });
    },

    async saveRecord(input) {
      return attempt(() => core.call('records.save', input));
    },

    async deleteRecord(id) {
      await attempt(() => core.call('records.delete', { id }));
    },

    openProject(id) {
      set({ view: 'project', projectId: id, panel: undefined });
    },

    openProjectDialog(target) {
      set({ projectDialog: target, error: undefined });
    },

    async saveProject(input) {
      const project = await attempt(() => core.call('projects.save', input));
      if (project) set({ projectDialog: undefined });
      return project;
    },

    async deleteProject(id) {
      if (await attempt(() => core.call('projects.delete', { id }))) set({ projectDialog: undefined });
    },

    async saveStatus(input) {
      return Boolean(await attempt(() => core.call('projects.status', input)));
    },

    attach(id) {
      const channelId = get().channelId;
      if (!channelId) return;
      set((s) => {
        const list = s.attached[channelId] ?? [];
        return list.includes(id) ? {} : { attached: { ...s.attached, [channelId]: [...list, id].slice(0, 8) } };
      });
    },

    detach(id) {
      const channelId = get().channelId;
      if (!channelId) return;
      set((s) => ({ attached: { ...s.attached, [channelId]: (s.attached[channelId] ?? []).filter((x) => x !== id) } }));
    },

    async loadImage(id) {
      const cached = get().images[id];
      if (cached) return cached;
      const url = await attempt(() => core.call('records.image', { id }));
      if (url) set((s) => ({ images: { ...s.images, [id]: url } }));
      return url;
    },

    putInComposer(text) {
      set({ view: 'channel', inject: { text, at: Date.now() } });
    },

    async saveProvider(input) {
      return attempt(() => window.rumpus.providers.save(input));
    },
    async removeProvider(id) {
      await attempt(() => window.rumpus.providers.remove(id));
    },
    async removeProviderKey(id, keyId) {
      await attempt(() => window.rumpus.providers.removeKey(id, keyId));
    },
    async fetchModels(id) {
      const info = await attempt(() => window.rumpus.providers.models(id));
      if (info) get().flash(i18n.t('providers.fetched', { count: info.models.length }));
    },

    flash(note) {
      set({ note });
      setTimeout(() => {
        if (get().note === note) set({ note: undefined });
      }, 3500);
    },
  };
});

window.addEventListener('focus', () => {
  const s = useApp.getState();
  if (s.loginPending) {
    useApp.setState({ loginPending: false });
    void s.scan();
    void s.loadAccounts(true);
  }
});
