// The contract between Rumpus's core process and its clients (the renderer today; the phone and other
// members' apps later). Everything that crosses a process boundary is defined here.
import { z } from 'zod';
import type { ConnectorInput, ConnectorsState, ToolPolicy } from './connectors.js';
import { PRESENCES } from './presence.js';
import {
  type PictureSlot,
  PROFILE_FIELDS,
  ProfileSchema,
  type RoleInput,
  type RoleTag,
  type WorkspaceSlot,
} from './profile.js';
import type { RegistryServer } from './registry.js';
import type { MessageFind, MessagesFound } from './search.js';
import type {
  Advisor,
  AdvisorInput,
  Agent,
  AgentInput,
  Card,
  CardStatus,
  Channel,
  ChannelGroup,
  FileEntry,
  FriendsState,
  GitState,
  Goal,
  GoalBudget,
  GoalComment,
  GoalInput,
  Job,
  MemberRole,
  MemorySection,
  MemoryState,
  Message,
  MessageFile,
  Overview,
  ProjectInput,
  ProjectStatusInput,
  ProjectView,
  Quota,
  Race,
  RaceInput,
  RecordInput,
  RecordItem,
  RecordKind,
  ReportMark,
  Routine,
  RoutineInput,
  TranscriptEntry,
  WorkspaceState,
  WorkspaceSummary,
} from './workspace.js';

export * from './brand.js';
export * from './cards.js';
export * from './catalog.js';
export * from './commands.js';
export * from './connectors.js';
export * from './presence.js';
export * from './profile.js';
export * from './providers.js';
export * from './registry.js';
export * from './search.js';
export * from './specialists.js';
export * from './traits.js';
export * from './workspace.js';

// ---------------------------------------------------------------- settings

export const LANGUAGES = ['tr', 'en'] as const;
export const THEMES = ['dark', 'light', 'system'] as const;
export const ACCENTS = ['lime', 'blue', 'orange', 'violet', 'teal', 'rose', 'amber'] as const;
export const MOTION = ['system', 'reduced'] as const;
/** The whole UI drawn smaller or larger (the window's zoom). */
export const TEXT_SIZES = ['small', 'normal', 'large'] as const;
/** How much room rows, messages and cards take. */
export const DENSITIES = ['comfortable', 'compact'] as const;
export const CLOCKS = ['24', '12'] as const;
/** What a start shows first: the overview, or the channel that was open last. */
export const START_VIEWS = ['home', 'last'] as const;
/**
 * The panel of agents and members: the whole panel, or a strip of avatars. A narrow window shows the strip either
 * way, and the panel opens over the page from it.
 */
export const CREW_LAYOUTS = ['panel', 'strip'] as const;

/** The settings fields as they are checked; the stored file fills in the newer ones from defaults (below). */
const SETTINGS_FIELDS = {
  v: z.literal(1),
  language: z.enum(LANGUAGES),
  theme: z.enum(THEMES),
  accent: z.enum(ACCENTS),
  motion: z.enum(MOTION),
  /** Who the person is to others: the name, and how their profile looks (PLAN.md 5.19). */
  profile: z.object(PROFILE_FIELDS),
  /** Where workspaces, records and history live. Empty means the default inside the app's data folder. */
  dataDir: z.string(),
  onboarded: z.boolean(),
  /** Hours when advisors speak only when asked, `HH:MM` to `HH:MM`; equal times turn it off. */
  quietHours: z.object({ from: z.string().regex(/^\d\d:\d\d$/), to: z.string().regex(/^\d\d:\d\d$/) }),
  /** The open workspace. */
  workspace: z.string().max(64),
  /** Serve the UI to this person's paired phones over Tailscale. */
  phone: z.boolean(),
  /** Rebound shortcuts: action → combo like `Ctrl+Shift+K`. Missing actions use the defaults. */
  shortcuts: z.record(z.string(), z.string().max(40)),
  textSize: z.enum(TEXT_SIZES),
  density: z.enum(DENSITIES),
  clock: z.enum(CLOCKS),
  startView: z.enum(START_VIEWS),
  crew: z.enum(CREW_LAYOUTS),
  /** The channel list is on screen (off: the middle column gets its room). */
  sidebar: z.boolean(),
  /** Channel groups this person closed in the list (groups are the workspace's; closing one is this person's). */
  closedGroups: z.array(z.string().max(40)).max(500),
  /** Workspaces this person muted: no sounds, notifications or marks from them, except an approval that waits. */
  mutedWorkspaces: z.array(z.string().max(40)).max(200),
  /** OS notifications while the app is in the background. */
  notifications: z.boolean(),
  /** Short sounds for a job that ended or waits, a request to join, another member's message. */
  sounds: z.boolean(),
  /** How this person is shown to friends and team members; do not disturb also silences this computer (5.31). */
  presence: z.enum(PRESENCES),
  /** Friends see how many of this person's agents are working, and nothing more about it. */
  shareActivity: z.boolean(),
  /** The folder a new agent works in when none is picked. Empty means the desktop. */
  agentFolder: z.string().max(1024),
  /**
   * Closing the window leaves the app running in the tray: agents keep working, other members can still reach this
   * computer, and what they write arrives (PLAN.md 6.5). Quitting is in the tray's menu.
   */
  tray: z.boolean(),
  /** The app starts with the system, in the tray (the installed app only). */
  startAtLogin: z.boolean(),
  /**
   * A SearXNG address advisors search the web through when they may read it (PLAN.md 5.26); empty: they only read
   * pages they are given. https, or http on this computer, the local network and Tailscale.
   */
  webSearch: z.string().trim().max(300),
  /** Per workspace: the folder its files are kept in, and where a download goes when not there (PLAN.md 5.32). */
  depots: z.record(
    z.string().max(64),
    z.object({ folder: z.string().max(1024).optional(), downloads: z.string().max(1024).optional() }),
  ),
};

export const SettingsSchema = z.object({
  ...SETTINGS_FIELDS,
  profile: ProfileSchema,
  quietHours: SETTINGS_FIELDS.quietHours.default({ from: '23:00', to: '08:00' }),
  workspace: SETTINGS_FIELDS.workspace.default('personal'),
  phone: SETTINGS_FIELDS.phone.default(false),
  shortcuts: SETTINGS_FIELDS.shortcuts.default({}),
  textSize: SETTINGS_FIELDS.textSize.default('normal'),
  density: SETTINGS_FIELDS.density.default('comfortable'),
  clock: SETTINGS_FIELDS.clock.default('24'),
  startView: SETTINGS_FIELDS.startView.default('last'),
  crew: SETTINGS_FIELDS.crew.default('panel'),
  sidebar: SETTINGS_FIELDS.sidebar.default(true),
  closedGroups: SETTINGS_FIELDS.closedGroups.default([]),
  mutedWorkspaces: SETTINGS_FIELDS.mutedWorkspaces.default([]),
  notifications: SETTINGS_FIELDS.notifications.default(true),
  sounds: SETTINGS_FIELDS.sounds.default(true),
  presence: SETTINGS_FIELDS.presence.default('online'),
  shareActivity: SETTINGS_FIELDS.shareActivity.default(true),
  agentFolder: SETTINGS_FIELDS.agentFolder.default(''),
  tray: SETTINGS_FIELDS.tray.default(true),
  startAtLogin: SETTINGS_FIELDS.startAtLogin.default(false),
  webSearch: SETTINGS_FIELDS.webSearch.default(''),
  depots: SETTINGS_FIELDS.depots.default({}),
});
export type Settings = z.infer<typeof SettingsSchema>;
export type Language = Settings['language'];
export type Theme = Settings['theme'];
export type Accent = Settings['accent'];
export type TextSize = Settings['textSize'];
export type Density = Settings['density'];
export type CrewLayout = Settings['crew'];

/**
 * A change to some settings. Built from the fields without their defaults: with them, a patch of one field would
 * carry every defaulted field too and reset it (shortcuts, quiet hours, the open workspace, the phone, the look).
 */
export const SettingsPatchSchema = z
  .object(SETTINGS_FIELDS)
  .omit({ v: true })
  .extend({ profile: SETTINGS_FIELDS.profile.partial() })
  .partial();
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>;

/** Actions with a shortcut, and their defaults (PLAN.md 5.10). */
export const SHORTCUTS = {
  palette: 'Ctrl+K',
  settings: 'Ctrl+,',
  shortcuts: 'Ctrl+/',
  prevChannel: 'Alt+ArrowUp',
  nextChannel: 'Alt+ArrowDown',
  stop: 'Ctrl+.',
  prevWaiting: 'Ctrl+Shift+ArrowUp',
  nextWaiting: 'Ctrl+Shift+ArrowDown',
  sidebar: 'Ctrl+B',
  crew: 'Ctrl+Shift+B',
  find: 'Ctrl+F',
  /** Global: works while another app is in front (never Ctrl Space, which editors use). */
  quickEntry: 'Ctrl+Alt+Space',
} as const;
export type ShortcutAction = keyof typeof SHORTCUTS;

export function defaultSettings(language: Language = 'en'): Settings {
  return {
    v: 1,
    language,
    theme: 'dark',
    accent: 'lime',
    motion: 'system',
    profile: {
      name: '',
      pronouns: '',
      status: '',
      bio: '',
      color: '',
      theme: [],
      avatar: null,
      banner: null,
      keeper: false,
    },
    dataDir: '',
    onboarded: false,
    quietHours: { from: '23:00', to: '08:00' },
    workspace: 'personal',
    phone: false,
    shortcuts: {},
    textSize: 'normal',
    density: 'comfortable',
    clock: '24',
    startView: 'last',
    crew: 'panel',
    sidebar: true,
    closedGroups: [],
    mutedWorkspaces: [],
    notifications: true,
    sounds: true,
    presence: 'online',
    shareActivity: true,
    agentFolder: '',
    tray: true,
    startAtLogin: false,
    webSearch: '',
    depots: {},
  };
}

// ---------------------------------------------------------------- agents (CLI) and network

import type { CliKind } from './kinds.js';

export { CLI_KINDS, type CliKind } from './kinds.js';

/**
 * - `ready`: installed and signed in (or an API key is set).
 * - `signed-out`: installed, its own login reports no account.
 * - `needs-key`: installed, but Rumpus only runs it with an API key (Google's terms) and none is set.
 * - `unknown`: installed, the login state cannot be read without spending tokens.
 * - `missing`: not found on this computer.
 */
export type CliState = 'ready' | 'signed-out' | 'needs-key' | 'unknown' | 'missing';

export interface CliInfo {
  kind: CliKind;
  state: CliState;
  /** Absolute path of the executable, when found. */
  path?: string;
  version?: string;
  /** How the CLI is signed in, as the CLI reports it: `subscription`, `api-key`, ... */
  auth?: string;
  /** Plan name the CLI reports, e.g. `pro`. Never an email or account id. */
  plan?: string;
  /** Rumpus can open the CLI's own login in a console. */
  canLogin: boolean;
  install: { windows: string; linux: string; docs: string };
}

/** A model a CLI offers, as the CLI itself lists it (PLAN.md 5.2). */
export interface CliModel {
  /** What the CLI takes as its model flag (`opus`, `claude-opus-4-8`, `gpt-6-sol`). */
  id: string;
  /** The CLI's own name for it (`Opus 5.5`). */
  name: string;
  description?: string;
}

/** The models a CLI offers, and the name of the one it uses when none is set. Empty when the CLI cannot say. */
export interface CliModels {
  models: CliModel[];
  defaultName?: string;
}

/** An extra login of a CLI on this computer: its own config folder, signed in with the CLI's own login. */
export interface CliAccount {
  id: string;
  kind: CliKind;
  name: string;
  folder: string;
  state: CliState;
  auth?: string;
  plan?: string;
}

/** `/durum`: one computer's CLIs, extra logins and quota, as that computer reports them (PLAN.md 5.5). */
export interface DeviceStatus {
  device: string;
  name: string;
  me: boolean;
  /** Installed CLIs only. */
  clis: { kind: CliKind; state: CliState; version?: string; plan?: string }[];
  accounts: { name: string; kind: CliKind; state: CliState; plan?: string }[];
  /** `agents`: names of the device's agents that run on that login, for its title ("Nora, Felix"). */
  quotas: { kind: CliKind; account?: string; agents?: string[]; quota: Quota }[];
  at: number;
}

export interface PhoneState {
  on: boolean;
  /** The address phones open (https behind `tailscale serve`), once it works. */
  url?: string;
  /** Why it does not work yet: `tailscale` (not running), `https` (the tailnet gives no certificates), `serve`. */
  problem?: 'tailscale' | 'https' | 'serve' | 'port';
  phones: { id: string; name: string; created: number; lastSeen?: number; push: boolean }[];
}

export interface TailscaleInfo {
  state: 'missing' | 'stopped' | 'needs-login' | 'running' | 'unknown';
  ip?: string;
  host?: string;
  /** The device's name in the tailnet (`pc.tailnet.ts.net`). */
  dns?: string;
  /** The tailnet hands out HTTPS certificates (needed for `tailscale serve` and an installable phone app). */
  https?: boolean;
  /** The tailnet's name, as Tailscale shows it. */
  tailnet?: string;
  /** The other devices this one can see: its own tailnet's and ones shared with it. */
  peers?: { name: string; ip: string; online: boolean }[];
}

/**
 * What an invite says before anything is sent (PLAN.md 5.11): which workspace, and whether the inviter's computer
 * can be reached from here, so a join that cannot work is explained instead of failing.
 */
export interface InviteCheck {
  /** The workspace the invite is for. */
  workspace: string;
  /** The workspace's name: as the inviter's app gives it now, else as the invite carries it. */
  name: string;
  /** The inviter's address (`100.x.y.z:47640`). */
  address: string;
  tailscale: TailscaleInfo['state'];
  /** The inviter's device among the ones Tailscale shows here; none when it is not in sight. */
  peer?: { name: string; online: boolean };
  /** A connection to the inviter's app opened. */
  reachable: boolean;
  /**
   * What the inviter's app says about the invite and its workspace, when it answers: whether the code still
   * works, and enough of the workspace to show a card (its icon as a data URL).
   */
  invite?: {
    state: 'valid' | 'used' | 'expired';
    role?: MemberRole;
    expires?: number;
    about?: string;
    members?: number;
    online?: number;
    icon?: string;
  };
  /** This computer already has the workspace (or a request waiting). */
  joined: boolean;
}

// ---------------------------------------------------------------- RPC

/** `process.platform` values, without depending on Node's types in the browser. */
export type Platform = 'win32' | 'linux' | 'darwin' | (string & {});

export interface CoreMethods {
  'settings.get': { params: undefined; result: Settings };
  'settings.update': { params: SettingsPatch; result: Settings };
  'clis.list': { params: { refresh?: boolean }; result: CliInfo[] };
  'clis.login': { params: { kind: CliKind; account?: string }; result: { opened: boolean } };
  /** The models a CLI offers for one of its logins, read from the CLI without spending tokens (kept for a while). */
  'clis.models': { params: { kind: CliKind; account?: string; refresh?: boolean }; result: CliModels };
  /** This computer's extra CLI logins with their state (read with each CLI's status command, no tokens). */
  'accounts.list': { params: { refresh?: boolean }; result: CliAccount[] };
  /** `/durum`: this computer, then the members of the open team workspace that answered lately (more arrive as events). */
  'status.get': { params: undefined; result: DeviceStatus[] };
  /** With `folder`, a config folder the CLI already signed in to (e.g. `~/.claude2`), used where it is. */
  'accounts.add': { params: { kind: CliKind; name: string; folder?: string }; result: CliAccount[] };
  /** Forgets an account; its folder stays (the CLI's own files). */
  'accounts.remove': { params: { id: string }; result: CliAccount[] };
  'tailscale.status': { params: undefined; result: TailscaleInfo };
  'system.info': {
    params: undefined;
    result: {
      platform: Platform;
      dataDir: string;
      defaultDataDir: string;
      /** The folder a new agent gets when none is picked: the one in settings, else the desktop. */
      agentFolder: string;
    };
  };
  'workspace.get': { params: undefined; result: WorkspaceState };
  /** Sets or clears (null) one of the person's own pictures: a data URL of a png, jpeg, webp or gif, at most 2 MB. */
  'profile.picture': { params: { slot: PictureSlot; data: string | null }; result: Settings };
  /** A picture of a person or a workspace as a data URL; `not_found` while it has not arrived from its owner. */
  'blobs.get': { params: { blob: string }; result: string };
  /**
   * A workspace's name and the line about it: the personal one's (kept on this computer), or a team's (admins).
   * Without `id`, the open one's.
   */
  'workspace.look': { params: { id?: string; name?: string; about?: string }; result: WorkspaceState };
  /** Sets or clears (null) a workspace's icon or banner, like `workspace.look`. */
  'workspace.picture': {
    params: { id?: string; slot: WorkspaceSlot; data: string | null };
    result: WorkspaceState;
  };
  /** A role of the open team workspace: a name and a color for members (admins). It grants nothing. */
  'roles.save': { params: RoleInput; result: RoleTag };
  'roles.delete': { params: { id: string }; result: { ok: true } };
  /** The roles one member carries, in order (admins). */
  'roles.assign': { params: { device: string; roles: string[] }; result: { ok: true } };
  /**
   * Friends, their requests and this person's own friend code. With `listen` (the person opened their friends)
   * the app starts listening for others on its Tailscale address, as a team workspace does, and keeps doing so
   * at every start; without it only what is known is read.
   */
  'friends.get': { params: { listen?: boolean } | undefined; result: FriendsState };
  /** Sends a friend request to the person whose code this is; they answer on their own computer. */
  'friends.add': { params: { code: string }; result: FriendsState };
  /** Answers a request: accepting makes the direct conversation, a workspace of two. */
  'friends.answer': { params: { id: string; accept: boolean }; result: FriendsState };
  /** Withdraws a request this person sent (the other's app is not told). */
  'friends.cancel': { params: { device: string }; result: FriendsState };
  /** Removes a friend here: the conversation leaves this computer's list; its data stays on disk. */
  'friends.remove': { params: { device: string }; result: FriendsState };
  /**
   * Switches this computer's Tailscale to the saved account of the network a friend was last reached on, and looks
   * for them there (PLAN.md 5.31). What runs over the present network stops meanwhile. Only from this computer's
   * own window, never from a phone.
   */
  'friends.connect': { params: { device: string }; result: FriendsState };
  /** Back to the network this computer was on before `friends.connect`. */
  'friends.back': { params: undefined; result: FriendsState };
  'workspaces.list': { params: undefined; result: WorkspaceSummary[] };
  'workspaces.create': { params: { name: string }; result: WorkspaceSummary };
  /** Makes a workspace the open one; others keep running in the background. */
  'workspaces.open': { params: { id: string }; result: WorkspaceState };
  /**
   * Deletes a team workspace from this computer: it stops syncing and its folder is removed. Other members keep
   * their own copies. The personal workspace and conversations with friends (`friends.remove`) are not deleted here.
   */
  'workspaces.delete': { params: { id: string }; result: { ok: true } };
  'memory.get': { params: undefined; result: MemoryState };
  'memory.save': { params: { section: MemorySection; text: string }; result: MemoryState };
  /** `/hatırla`: a line for the personal notes. */
  'memory.remember': { params: { text: string }; result: MemoryState };
  'memory.accept': { params: { id: string; text?: string }; result: MemoryState };
  'memory.reject': { params: { id: string }; result: MemoryState };
  'phones.state': { params: undefined; result: PhoneState };
  /** A one-time pairing link for a QR, valid for ten minutes. */
  'phones.pair': { params: undefined; result: { url: string; expires: number } };
  'phones.revoke': { params: { id: string }; result: PhoneState };
  /** An invite code for the open team workspace (admins). */
  'invites.create': {
    params: { role: MemberRole; hours?: number };
    result: { code: string; link: string; expires: number };
  };
  /** Asks to join a team workspace with a code; an admin of it approves. */
  'invites.join': { params: { code: string }; result: WorkspaceSummary };
  /** Reads an invite without using it and tries the way to the inviter. */
  'invites.check': { params: { code: string }; result: InviteCheck };
  'invites.answer': { params: { id: string; approve: boolean }; result: { ok: true } };
  'members.setRole': { params: { device: string; role: MemberRole }; result: { ok: true } };
  'members.remove': { params: { device: string }; result: { ok: true } };
  'channels.create': { params: { name: string }; result: Channel };
  'channels.rename': { params: { id: string; name: string }; result: Channel };
  'channels.delete': { params: { id: string }; result: { ok: true } };
  /** The workspace's channel groups, all of them in their order (an admin's; every member sees them). */
  'channels.groups': { params: { groups: ChannelGroup[] }; result: { ok: true } };
  /** A person is typing in a channel (team workspaces tell the others; nothing is stored). */
  'channels.typing': { params: { channelId: string }; result: { ok: true } };
  /** The button under an agent's reminder: that agent stops reminding of what waits now (PLAN.md 5.23). */
  'nudges.stop': { params: { id: string }; result: { ok: true } };
  /** The person has the channel open: what is in it now counts as read. */
  'channels.read': { params: { channelId: string }; result: { ok: true } };
  /** Everything in a workspace's channels counts as read, also in one that is not open. */
  'workspaces.read': { params: { id: string }; result: { ok: true } };
  'overview.get': { params: undefined; result: Overview };
  /**
   * The report feed (PLAN.md 5.21), newest first: its messages before a moment, the jobs behind them, and this
   * person's marks on them. `channel` is the feed's id once it exists.
   */
  'reports.list': {
    params: { before?: number; limit?: number };
    result: { channel?: string; messages: Message[]; jobs: Job[]; marks: Record<string, ReportMark> };
  };
  /** Marks reports read or unread, pinned or not (on this computer); without ids, every report is read. */
  'reports.mark': { params: { ids?: string[]; read?: boolean; pinned?: boolean }; result: { ok: true } };
  /** The report feed, made if it is not there yet (a routine that reports there). */
  'reports.channel': { params: undefined; result: Channel };
  'routines.save': { params: RoutineInput; result: Routine };
  'routines.delete': { params: { id: string }; result: { ok: true } };
  /** Posts a routine's message now, whatever its time (its owner only). */
  'routines.run': { params: { id: string }; result: { ok: true } };
  'messages.list': {
    /** The newest before `before`; the ones after `after`; or `around` a message, as many on each side. */
    params: { channelId: string; before?: number; after?: number; around?: string; limit?: number };
    result: { messages: Message[]; jobs: Job[] };
  };
  'messages.send': {
    /**
     * `cite`: the id of a report the message answers. `follow`: the job whose card the box points at; its agent goes
     * on in that job's conversation instead of a new session (PLAN.md 5.24).
     */
    params: { channelId: string; text: string; refs?: string[]; cite?: string; follow?: string; files?: string[] };
    result: Message;
  };
  /** Keeps a file of this computer for sending; it is posted by its hash (`messages.send`, `files.post`). */
  'files.add': { params: { path: string }; result: MessageFile };
  /** The same for something pasted, which has no path: a data URL. */
  'files.addData': { params: { name: string; data: string }; result: MessageFile };
  /** Puts kept files straight into the depot, in no channel. */
  'files.post': { params: { files: string[] }; result: Message };
  'files.list': { params: undefined; result: FileEntry[] };
  /** An address that shows or saves one file for an hour; `not_here` while this computer lacks it. */
  'files.link': { params: { message: string; hash: string }; result: { url: string } };
  /**
   * The same for a video's small copy or its still picture, for a phone on a slow line. `preparing`: it is being made,
   * ask again. `none`: there is none (no ffmpeg here, or the video is small already) and the file itself is the one.
   */
  'files.preview': {
    params: { message: string; hash: string; as: 'small' | 'poster' };
    result: { state: 'ready'; url: string; size: number } | { state: 'preparing' | 'none' };
  };
  /** A text file's start (at most 2 MB); `cut` when there is more. */
  'files.text': { params: { message: string; hash: string }; result: { text: string; cut: boolean } };
  /** Fetches a file from another member; `file.changed` tells how it goes. */
  'files.fetch': { params: { message: string; hash: string }; result: { here: boolean } };
  /** Puts a file of this computer where downloads go; returns its path. */
  'files.save': { params: { message: string; hash: string }; result: { path: string } };
  /** Takes a file off its message and the list, for everyone. Nothing is deleted from a disk. */
  'files.remove': { params: { message: string; hash: string }; result: { ok: true } };
  'files.depot': { params: undefined; result: DepotState };
  /** `folder_shared`: another workspace keeps its files there; `force` takes it anyway. Empty means the default. */
  'files.setDepot': { params: { folder?: string; downloads?: string; force?: boolean }; result: DepotState };
  /** One of a message's images as a data URL (on the computer that has it). */
  'messages.image': { params: { id: string; blob: string }; result: string };
  /** A message by id, wherever it is (a report opened from a message that answers it). */
  'messages.get': {
    params: { id: string };
    /** For an answer: its job, the message that asked for it, and what the agent wrote while it worked. */
    result: { message: Message; jobs: Job[]; request?: Message; notes?: Message[] };
  };
  'messages.edit': { params: { id: string; text: string }; result: Message };
  'messages.delete': { params: { id: string }; result: { ok: true } };
  'messages.search': { params: { query: string; limit?: number }; result: Message[] };
  /** Messages by words, author, channel, content and day, a page at a time (PLAN.md 5.29). */
  'messages.find': { params: MessageFind; result: MessagesFound };
  'agents.save': { params: AgentInput; result: Agent };
  'agents.delete': { params: { id: string }; result: { ok: true } };
  /** Sets or clears (null) the picture of an agent of this computer: a data URL as for `profile.picture`. */
  'agents.picture': { params: { id: string; data: string | null }; result: Agent };
  /** A specialist's waiting lesson: kept (with the owner's edit) or dropped. */
  'lessons.accept': { params: { id: string; text?: string }; result: { ok: true } };
  'lessons.reject': { params: { id: string }; result: { ok: true } };
  'agents.newSession': { params: { agentId: string; channelId: string }; result: { ok: true } };
  'advisors.save': { params: AdvisorInput; result: Advisor };
  'advisors.delete': { params: { id: string }; result: { ok: true } };
  /** The races started on this computer in the open workspace. */
  'races.list': { params: undefined; result: Race[] };
  /**
   * Gives one task to several of this computer's agents at once, each in a git worktree of its own (made from
   * the commit the first agent's folder is on). The jobs hang under a message posted for the person.
   */
  'races.start': { params: RaceInput; result: Race };
  /** Stops the jobs still running. */
  'races.stop': { params: { id: string }; result: Race };
  /** Applies one contestant's work to the main folder (staged, not committed) and removes the worktrees. */
  'races.pick': { params: { id: string; agentId: string }; result: Race };
  /** Ends the race without keeping anyone's work in the main folder; the branches stay. */
  'races.close': { params: { id: string }; result: Race };
  'goals.list': { params: undefined; result: Goal[] };
  'goals.create': { params: GoalInput; result: Goal };
  /** Approve the plan, with comments that travel with every step. */
  'goals.approve': { params: { id: string; comments: GoalComment[] }; result: Goal };
  'goals.stop': { params: { id: string }; result: Goal };
  /** Removes a finished goal's worktree (its branch stays). */
  'goals.removeWorktree': { params: { id: string }; result: Goal };
  /** Continue a paused goal, optionally with more budget. */
  'goals.resume': { params: { id: string; more?: Partial<GoalBudget> }; result: Goal };
  /** `/meclis`: the advisors in the channel discuss a topic in turn and one sums up. */
  'advisors.council': { params: { channelId: string; topic: string }; result: Message };
  /** An advisor's own notes, kept on the computer it runs on (its owner reads and edits them). */
  'advisors.notes': { params: { id: string }; result: string };
  'advisors.saveNotes': { params: { id: string; text: string }; result: string };
  /** `/özet [hours]`: an advisor of the channel (the one named, else the first) sums up its last hours. */
  'advisors.digest': { params: { channelId: string; hours?: number; handle?: string }; result: Message };
  'jobs.stop': { params: { id: string }; result: { ok: true } };
  /** Writing on a job's card: steers it while it runs; a finished one goes on in its conversation as a new job. */
  'jobs.steer': { params: { id: string; text: string }; result: { ok: true } };
  'jobs.answer': { params: { id: string; allow: boolean }; result: { ok: true } };
  'jobs.transcript': { params: { id: string }; result: TranscriptEntry[] };
  /** One changed file of a job as a unified diff (hunks only). Only on the computer that ran the job. */
  'jobs.diff': { params: { id: string; path: string }; result: { patch: string; truncated?: true } };
  /**
   * Takes a job's changes back: the files given, or all of them. A file that is no longer as the job left it is
   * skipped. Only on the computer that ran the job; the job comes back through `job.updated`.
   */
  'jobs.undo': { params: { id: string; paths?: string[] }; result: { undone: string[]; skipped: string[] } };
  /** Quota per CLI (`claude-code`) and per extra account (`claude-code:<account id>`). */
  'quota.get': { params: undefined; result: Record<string, Quota> };
  'cards.list': { params: undefined; result: Card[] };
  'cards.create': { params: { title: string; channelId?: string; agentHandle?: string }; result: Card };
  'cards.update': {
    params: { id: string; title?: string; status?: CardStatus; assigneeAgentId?: string | null };
    result: Card;
  };
  'cards.delete': { params: { id: string }; result: { ok: true } };
  'cards.run': { params: { id: string }; result: Card };
  'records.list': { params: { kind?: RecordKind }; result: RecordItem[] };
  'records.save': { params: RecordInput; result: RecordItem };
  'records.delete': { params: { id: string }; result: { ok: true } };
  'records.image': { params: { id: string }; result: string };
  'instructions.get': { params: undefined; result: InstructionLayers };
  'instructions.save': { params: { layer: 'worker' | 'workspace'; text: string }; result: InstructionLayers };
  'instructions.reset': { params: { layer: 'worker' }; result: InstructionLayers };
  'instructions.preview': { params: { agentId: string }; result: string };
  'projects.list': { params: undefined; result: ProjectView[] };
  /**
   * Takes over a Fabrika repository (roblox-factory): its ideas, references, saved prompts and games with a status
   * page become records and projects. Things already here (same kind and title, same project name) are skipped.
   */
  'fabrika.import': {
    params: { folder: string };
    result: { ideas: number; references: number; commands: number; projects: number; skipped: number };
  };
  /** Makes or changes a project; `folder` is this computer's clone and stays on this computer. */
  'projects.save': { params: ProjectInput; result: ProjectView };
  'projects.delete': { params: { id: string }; result: { ok: true } };
  'projects.status': { params: ProjectStatusInput; result: ProjectView };
  /** The clone's git state; `fetch` asks the remote first (at most every five minutes unless `force`). */
  'projects.git': { params: { id: string; fetch?: boolean; force?: boolean }; result: GitState };
  'projects.pull': { params: { id: string }; result: { ok: boolean; output: string; git: GitState } };
  'projects.push': { params: { id: string }; result: { ok: boolean; output: string; git: GitState } };
  /** The status page as Markdown in Fabrika's `progress.md` shape. */
  'projects.export': { params: { id: string }; result: string };
  /** This computer's connectors (never synced); secrets come back only as their last characters. */
  'connectors.list': { params: undefined; result: ConnectorsState };
  /**
   * Adds or changes a connector. A new or changed server is tested in the background (`initialize` and
   * `tools/list`, a first `npx` download can take a while): it shows as `testing`, then `connectors.changed`.
   */
  'connectors.save': { params: ConnectorInput; result: ConnectorsState };
  'connectors.test': { params: { id: string }; result: ConnectorsState };
  'connectors.remove': { params: { id: string }; result: ConnectorsState };
  'connectors.policy': { params: { id: string; tool: string; policy: ToolPolicy }; result: ConnectorsState };
  /** The official MCP Registry, searched by name (community entries, not reviewed by Rumpus). */
  'connectors.search': {
    params: { query: string; cursor?: string };
    result: { servers: RegistryServer[]; next?: string };
  };
  /**
   * Starts a sign-in for a remote connector whose server asks for one (OAuth): finds the authorization server,
   * registers the app there unless a client id was entered, listens on 127.0.0.1 for the answer and gives the
   * address to open in the system browser. The rest arrives as `connectors.changed`: `waiting`, then
   * `signed_in` and a new test, or `needed` with what went wrong.
   */
  'connectors.signIn': { params: { id: string }; result: { url: string; state: ConnectorsState } };
  /** Stops waiting for a sign-in. */
  'connectors.cancelSignIn': { params: { id: string }; result: ConnectorsState };
  /** Forgets a connector's tokens on this computer. */
  'connectors.signOut': { params: { id: string }; result: ConnectorsState };
  /** Which programs that run connector packages this computer has. */
  'connectors.runtimes': { params: undefined; result: { npx: boolean; uvx: boolean; docker: boolean } };
}

/** Where the open workspace's files are on this computer. */
export interface DepotState {
  folder: string;
  isDefault: boolean;
  /** Where a download goes when not into the folder; empty: the folder. */
  downloads: string;
  /** Files of the list that the folder itself holds, and their size; ones noted at another place take no room. */
  count: number;
  bytes: number;
}

export interface CoreEvents {
  'settings.changed': Settings;
  'clis.changed': CliInfo[];
  'workspace.changed': WorkspaceState;
  'workspaces.changed': WorkspaceSummary[];
  'connectors.changed': ConnectorsState;
  'phones.changed': PhoneState;
  'memory.changed': MemoryState;
  /** A picture arrived from another member's computer. */
  'blob.added': { blob: string };
  /** Report images arrived from another member's computer: the window asks again for the ones it lacked. */
  'reports.images': { ok: true };
  /** A file is on its way, arrived or could not be had (`who`: the member whose computer has it). */
  'file.changed': {
    hash: string;
    state: 'loading' | 'here' | 'failed';
    received?: number;
    size?: number;
    code?: 'file_away' | 'file_broken' | 'disk';
    who?: string;
  };
  'friends.changed': FriendsState;
  'message.added': Message;
  'message.updated': Message;
  'message.deleted': { id: string; channelId: string };
  'job.updated': Job;
  /** `kind` is the CLI, or `<cli>:<account id>` for an extra account. */
  'quota.changed': { kind: string; quota: Quota };
  /** Another member's computer answered `/durum`. */
  'status.changed': DeviceStatus;
  'card.changed': Card;
  'card.deleted': { id: string };
  'record.changed': RecordItem;
  'record.deleted': { id: string };
  'goal.changed': Goal;
  'race.changed': Race;
  'project.changed': ProjectView;
  'project.deleted': { id: string };
  /** Another member is typing in a channel of the open workspace. */
  'person.typing': { channelId: string; device: string; name: string };
  /** Something new from another member in a workspace that is not open. */
  'workspace.activity': { id: string };
  /** An advisor is writing (or stopped writing) in a channel. */
  'advisor.typing': { advisorId: string; channelId: string; on: boolean };
  'advisor.spend': Record<string, number>;
  /** An agent is writing (or stopped writing) a reminder in a channel (PLAN.md 5.23). */
  'agent.typing': { agentId: string; channelId: string; on: boolean };
  /** An advisor could not answer a mention: over budget, provider error. Not stored. */
  'advisor.failed': { advisorId: string; channelId: string; code: string };
}

export type MethodName = keyof CoreMethods;
export type Params<M extends MethodName> = CoreMethods[M]['params'];
export type Result<M extends MethodName> = CoreMethods[M]['result'];
export type EventName = keyof CoreEvents;

/** Every refusal is a code; the UI translates it (`errors.<code>` in the locale files). */
export const ERROR_CODES = [
  'bad_request',
  'unknown_method',
  'invalid_settings',
  'not_installed',
  'login_unavailable',
  'not_found',
  'invalid_agent',
  'handle_taken',
  'folder_missing',
  'account_taken',
  'account_in_use',
  'cli_missing',
  'busy',
  'invalid_advisor',
  'invalid_goal',
  'goal_state',
  'not_git',
  'not_allowed',
  'no_identity',
  'no_address',
  'bad_code',
  'already_member',
  'invite_refused',
  'unreachable',
  'worktree_failed',
  'no_advisors',
  'invalid_project',
  'no_folder',
  'not_fabrika',
  'invalid_connector',
  'connector_storage',
  'connector_failed',
  'registry_unreachable',
  'no_snapshot',
  'picture_type',
  'picture_too_large',
  'too_many_roles',
  'invalid_role',
  'bad_friend_code',
  'already_friend',
  'friend_self',
  'friend_refused',
  'network_unknown',
  'network_failed',
  'invalid_race',
  'race_state',
  'race_conflict',
  'race_dirty',
  'connector_auth',
  'oauth_failed',
  'oauth_unsupported',
  'oauth_cancelled',
  'over_budget',
  'reports_only',
  'file_too_large',
  'file_empty',
  'not_here',
  'folder_shared',
  'provider_bad_url',
  'provider_bad_key',
  'provider_storage',
  'provider_no_key',
  'provider_auth',
  'provider_rate_limited',
  'provider_unreachable',
  'provider_timeout',
  'provider_cancelled',
  'provider_bad_response',
  'provider_refused',
  'provider_no_tools',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** The instruction layers shown in Settings (PLAN.md 5.14). */
export interface InstructionLayers {
  core: string;
  worker: { text: string; isDefault: boolean; defaultChanged: boolean; default: string };
  workspace: string;
  variables: string[];
}

export class CoreError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'CoreError';
  }
}

export type Request = { id: number; method: string; params?: unknown };
export type Response = { id: number; result: unknown } | { id: number; error: { code: ErrorCode; message: string } };
export type Notice = { event: string; data: unknown };
export type Frame = Request | Response | Notice;

export function isResponse(frame: unknown): frame is Response {
  return typeof frame === 'object' && frame !== null && 'id' in frame && ('result' in frame || 'error' in frame);
}

export function isNotice(frame: unknown): frame is Notice {
  return typeof frame === 'object' && frame !== null && 'event' in frame;
}

export function isRequest(frame: unknown): frame is Request {
  return (
    typeof frame === 'object' &&
    frame !== null &&
    'id' in frame &&
    'method' in frame &&
    typeof (frame as Request).method === 'string'
  );
}
