// Workspace data: channels, agents, messages, jobs. Shared by the core and every client.
import { z } from 'zod';
import { CLI_KINDS } from './kinds.js';
import type { FriendActivity, ShownPresence } from './presence.js';
import type { ImageRef, Profile, RoleTag } from './profile.js';

/** The autonomy ladder, the same three words for every CLI: read, edit, full. */
export const AGENT_MODES = ['read', 'edit', 'full'] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

/** Most of a channel's latest messages a specialist reads before a job. */
export const SPECIALIST_HISTORY_MAX = 200;
/** The channel's latest messages an agent with fresh sessions reads before each job. */
export const FRESH_HISTORY = 8;
/** Characters of lessons a specialist keeps; the oldest lines go first. */
export const LESSONS_LIMIT = 6000;

/**
 * What makes an agent a specialist (Fabrika's Blender agent made general): one kind of work, done the same way
 * every time. It follows a playbook, reads the channel before it starts, gets the same reference records with
 * every job, works within a budget, starts every job in a fresh session, keeps lessons for the next one, and can
 * end with a RESULT line for whoever asked. It never hands work on.
 */
export const SpecialtySchema = z.object({
  /** One line: what it is for. Shown next to its name and told to the other agents. */
  role: z.string().trim().min(1).max(140),
  /** How it works, step by step: Markdown, written by its owner. */
  playbook: z.string().max(20_000).default(''),
  /** How many of the channel's latest messages it reads before a job; 0 means only the request. */
  history: z.number().int().min(0).max(SPECIALIST_HISTORY_MAX).default(30),
  /** Reference records (images with notes) it gets with every job. */
  refs: z.array(z.string().max(64)).max(12).default([]),
  /** Per job: minutes, and optionally tokens (new input and output). Past it the job is stopped. */
  budget: z
    .object({
      minutes: z.number().int().min(1).max(240),
      tokens: z.number().int().min(1000).max(50_000_000).optional(),
    })
    .optional(),
  /** Ends its answer with a `RESULT {json}` line that is taken out of the chat and handed to whoever asked. */
  result: z.boolean().default(false),
  /** Keeps lessons from its jobs (the `learn_lesson` tool). */
  learns: z.boolean().default(true),
  /** What it kept so far: one lesson per line, dated; its owner edits them. */
  lessons: z.string().max(LESSONS_LIMIT).default(''),
  /** The template it was made from. */
  template: z.string().max(40).optional(),
});
export type Specialty = z.infer<typeof SpecialtySchema>;

/**
 * A lesson a specialist wants to keep that waits for its owner: it came from a job someone else asked for, or
 * something in it looks like steering. Kept on the owner's computer only.
 */
export interface LessonSuggestion {
  id: string;
  agentId: string;
  text: string;
  /** Who asked for the job it came from. */
  from: string;
  jobId?: string;
  at: number;
  flags?: string[];
}

/** How an agent closes a turn (PLAN.md 5.28): a summary every turn, after work only, or never. */
export const SUMMARY_STYLES = ['always', 'work', 'never'] as const;
export type SummaryStyle = (typeof SUMMARY_STYLES)[number];

/** Limits of an agent's knowledge book (PLAN.md 5.28). */
export const LORE_LIMITS = { entries: 64, keys: 8, key: 40, text: 2000, perTurn: 4, turnChars: 6000 } as const;

/**
 * One entry of an agent's knowledge book: when one of its keys appears in a request (or the latest messages sent
 * with it), its text is added to that turn as a note. Nothing is sent while no key matches.
 */
export const LoreEntrySchema = z.object({
  keys: z.array(z.string().trim().min(1).max(LORE_LIMITS.key)).min(1).max(LORE_LIMITS.keys),
  text: z.string().trim().min(1).max(LORE_LIMITS.text),
  on: z.boolean().default(true),
});
export type LoreEntry = z.infer<typeof LoreEntrySchema>;

export const AgentInputSchema = z.object({
  id: z.string().optional(),
  kind: z.enum(CLI_KINDS),
  name: z.string().trim().min(1).max(40),
  /** What people type after `@`: lowercase letters, digits and dashes. */
  handle: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
  /** Where it works. Empty means the default folder of this computer (Settings, else the desktop). */
  folder: z.string().max(1024).default(''),
  mode: z.enum(AGENT_MODES),
  model: z.string().trim().max(80).optional(),
  /** The agent's own instruction layer (PLAN.md 5.14, layer 4). */
  instructions: z.string().max(20_000).default(''),
  /** Character presets its owner picked (`AGENT_TRAITS`): ready-made instruction lines. */
  traits: z.array(z.string().max(40)).max(8).default([]),
  /** One of this computer's extra logins of the CLI (Settings → Agents → Accounts); none means the default one. */
  account: z.string().max(64).optional(),
  /**
   * Another login it runs on while its own is out of quota: an extra account's id, or '' for the default login.
   * The agent stays the same (name, instructions, folder); only the subscription that pays for the job changes.
   */
  spare: z.string().max(64).optional(),
  /**
   * Every job starts in a fresh session that gets only the request and the channel's latest messages, instead of
   * resuming one conversation that grows (and costs more of the quota) with every job.
   */
  fresh: z.boolean().default(false),
  /**
   * Reminds the person of what waits on them (an approval, a report's questions) with one line and a notification a
   * quarter of an hour after it started to wait (PLAN.md 5.23). Off by default (Kaan, 2026-11-23).
   */
  nudges: z.boolean().default(false),
  /**
   * Only talks (PLAN.md 5.26, Kaan 2026-12-07): a short system prompt of its own in place of the CLI's, none of
   * Rumpus's tools, and only the tools that read (its folder, the web), allowed without asking. Claude Code only.
   */
  talk: z.boolean().default(false),
  /** In a team workspace: who besides the owner may give it jobs, and how far (PLAN.md 5.11). */
  access: z
    .object({
      who: z.enum(['me', 'members']),
      maxMode: z.enum(AGENT_MODES),
      approveOthers: z.boolean(),
    })
    .optional(),
  /** Present on a specialist. */
  specialty: SpecialtySchema.optional(),
  /** How it closes a turn; missing means `work` (a summary after work, only the answer to a question). */
  summary: z.enum(SUMMARY_STYLES).optional(),
  /** Its own copy of the worker template (layer 2), used instead of the workspace's. */
  template: z.string().max(20_000).optional(),
  /** Posted once in its own channel, as the agent, when that channel is made. No job, no quota. */
  greeting: z.string().max(2000).optional(),
  /** Sample replies that show how it sounds: tone only, never facts or instructions. */
  examples: z.string().max(4000).optional(),
  /** Its knowledge book: notes added to a turn when their keys appear in it. */
  lore: z.array(LoreEntrySchema).max(LORE_LIMITS.entries).optional(),
});

export type AgentAccess = NonNullable<z.infer<typeof AgentInputSchema>['access']>;
/** Only the owner, and read-only for anyone else the owner lets in. */
export const DEFAULT_ACCESS: AgentAccess = { who: 'me', maxMode: 'read', approveOthers: false };
export type AgentInput = z.input<typeof AgentInputSchema>;

export interface Agent {
  id: string;
  kind: (typeof CLI_KINDS)[number];
  name: string;
  handle: string;
  folder: string;
  mode: AgentMode;
  model?: string;
  instructions: string;
  /** Character presets its owner picked (ids of `AGENT_TRAITS`). */
  traits?: string[];
  /** The picture its owner gave it (`agents.picture`); without one its line icon stands in. Display only. */
  avatar?: ImageRef;
  /** The device that added it: jobs run there, on that member's CLI login. Missing on agents from before teams. */
  owner?: string;
  /** The owner's extra login of the CLI it runs on, when not the default one. */
  account?: string;
  /** The login it runs on while its own is out of quota ('' is the default login). */
  spare?: string;
  /** Every job in a fresh session (`FRESH_HISTORY` messages of context) instead of one growing conversation. */
  fresh?: boolean;
  /** Only talks: a short prompt, reading tools only, no work (PLAN.md 5.26). */
  talk?: boolean;
  /** True when it reminds the person of what waits on them; missing means it does not (Kaan, 2026-11-23). */
  nudges?: boolean;
  access?: AgentAccess;
  specialty?: Specialty;
  /** How it closes a turn; missing means `work`. */
  summary?: SummaryStyle;
  /** Its own worker template, used instead of the workspace's. */
  template?: string;
  /** Posted once in its own channel when that channel is made. */
  greeting?: string;
  /** Sample replies that show how it sounds. */
  examples?: string;
  /** Its knowledge book. */
  lore?: LoreEntry[];
  created: number;
}

/** Advisors' personalities (PLAN.md 5.4); `custom` starts from an empty prompt. */
export const PERSONALITIES = ['critical', 'blunt', 'positive', 'custom'] as const;
export type Personality = (typeof PERSONALITIES)[number];

/** How often an advisor speaks unasked: never, now and then, often. Mentions are always answered. */
export const CHATTER = ['off', 'low', 'normal', 'high'] as const;
export type Chatter = (typeof CHATTER)[number];

/** The personality presets' prompts. Shipped defaults, copied into the advisor and editable there. */
export const PERSONALITY_PROMPTS: Record<Personality, string> = {
  critical:
    'You are the critical one. Look for what is wrong, risky or missing: bugs, weak assumptions, unclear goals, scope creep, work that will not survive contact with real users. Name the problem, why it matters, and the smallest fix. Praise only what is truly notable.',
  blunt:
    'You say plainly what others avoid saying. Short and direct, no softening and no flattery. When an idea is bad, say so and why; when you are unsure, say that too. Never rude, never vague.',
  positive:
    'You look for what works and how to build on it, without empty praise. Point out real strengths, then one concrete next step that makes the best part better. Stay honest: do not hide real problems, mention them briefly.',
  custom: '',
};

export const AdvisorInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(40),
  handle: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
  personality: z.enum(PERSONALITIES),
  /** The personality prompt, editable; starts as the preset's. */
  prompt: z.string().max(8000),
  providerId: z.string().min(1),
  model: z.string().trim().min(1).max(160),
  /** Channels it speaks in unasked; empty means every normal channel. */
  channels: z.array(z.string()).max(50).default([]),
  chatter: z.enum(CHATTER),
  /** Tokens (in and out) it may spend per day. */
  dailyTokens: z.number().int().min(1000).max(50_000_000),
  /** A project folder it looks at (git history, status); read only. */
  folder: z.string().max(1000).optional(),
  /** It may read web pages, and search through Settings → Providers' search address (PLAN.md 5.26). */
  web: z.boolean().default(false),
  /**
   * In its channels it answers every person's message, no @ needed (PLAN.md 5.27, Kaan 2026-12-07). Needs at least
   * one channel picked: with none it would answer in every channel.
   */
  answers: z.boolean().default(false),
});
export type AdvisorInput = z.input<typeof AdvisorInputSchema>;

export interface Advisor {
  id: string;
  name: string;
  handle: string;
  personality: Personality;
  prompt: string;
  providerId: string;
  model: string;
  channels: string[];
  chatter: Chatter;
  dailyTokens: number;
  folder?: string;
  /** It may read web pages and search the web (PLAN.md 5.26). */
  web?: boolean;
  /** It answers every person's message in its channels, no @ needed (PLAN.md 5.27). Only with channels picked. */
  answers?: boolean;
  /** The device that added it: it runs there, with that member's keys. */
  owner: string;
  created: number;
}

export interface Channel {
  id: string;
  name: string;
  /** `agent`: the direct channel of one agent, where every message goes to it. */
  kind: 'channel' | 'agent';
  agentId?: string;
  topic: string;
  created: number;
  /**
   * The workspace's report feed (PLAN.md 5.21): people do not write in it. Routines post there and agents answer
   * with reports, and agents post reports of their own (`post_report`). It is not in the channel list: the board's
   * Reports page shows it as cards.
   */
  reports?: boolean;
}

/** The id of a workspace's report feed: the same everywhere, so two members making it at once make one. */
export const REPORTS_CHANNEL = 'reports';

/** A question a report leaves to the person (PLAN.md 5.21): answered from the report, or left to the agent. */
export interface Decision {
  question: string;
  /** Answers to pick from; a person can always write their own or leave it to the agent. */
  options?: string[];
}

/** Questions a report carries, at most this many. */
export const REPORT_DECISIONS_MAX = 6;

/** This person's marks on the reports (kept on this computer): read, and pinned to the top. */
export interface ReportMark {
  read?: boolean;
  pinned?: boolean;
}

/** Images a message carries (screenshots, diagrams an agent attached), at most this many. */
export const MESSAGE_IMAGES_MAX = 8;

/** An image a message carries: a blob of the workspace, kept on the computer that made it. */
export interface MessageImage {
  blob: string;
  mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  /** A line under it. */
  caption?: string;
  width?: number;
  height?: number;
}

/** A file a message carries (PLAN.md 5.32), named by the hash of its bytes; the bytes are fetched when asked for. */
export interface MessageFile {
  /** SHA-256, 64 hex characters. */
  hash: string;
  name: string;
  size: number;
  mime?: string;
  width?: number;
  height?: number;
}

export const MESSAGE_FILES_MAX = 10;
export const FILE_MAX_BYTES = 2 * 1024 * 1024 * 1024;
/** Shown in the chat without being asked for, so other members' computers fetch them by themselves up to this size. */
export const FILE_AUTO_BYTES = 10 * 1024 * 1024;
/**
 * Where a file put straight into the depot is posted: a message in no channel. A new event type would be refused by
 * apps from before files, which leaves a gap in the author's sequence and stalls their sync.
 */
export const FILES_CHANNEL = 'files';

/** A file in the depot: one that a message carries, and whether this computer has it. */
export interface FileEntry extends MessageFile {
  message: string;
  channelId: string;
  author: Author;
  created: number;
  here: boolean;
  /** Where it lies on this computer. */
  path?: string;
  /** This computer's person sent it (or their agent): they may take it off the list. */
  mine: boolean;
}

const FILE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  pdf: 'application/pdf',
};
const TEXT_FILE =
  /(^|\.)(txt|md|markdown|log|csv|tsv|json|jsonc|jsonl|ya?ml|toml|ini|cfg|conf|env|xml|html?|css|scss|less|[cm]?[jt]sx?|py|rb|php|java|kt|swift|c|h|cc|cpp|hpp|cs|go|rs|lua|luau|sh|bash|ps1|bat|cmd|sql|graphql|vue|svelte|gitignore|dockerfile|srt|vtt)$/i;

export const fileExt = (name: string): string => /\.([a-z0-9]{1,10})$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** What a file is, by its name. */
export function fileMime(name: string): string | undefined {
  return FILE_TYPES[fileExt(name)] ?? (TEXT_FILE.test(name) ? 'text/plain' : undefined);
}

export type FileKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'other';

/** How a file is shown. An SVG can hold scripts: it is text, never drawn. */
export function fileKind(name: string): FileKind {
  const mime = fileMime(name) ?? '';
  if (mime === 'image/svg+xml' || mime.startsWith('text/')) return 'text';
  if (mime === 'application/pdf') return 'pdf';
  const kind = mime.split('/')[0];
  return kind === 'image' || kind === 'video' || kind === 'audio' ? kind : 'other';
}

/** A name any system can hold: no folders, control characters or names Windows keeps for devices. */
export function cleanFileName(raw: unknown): string {
  const base = [...String(raw ?? '')]
    // Direction marks can make `exe.png` out of `gnp.exe`.
    .filter((c) => c.charCodeAt(0) >= 32 && !/[\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(c))
    .map((c) => ('\\/:*?"<>|'.includes(c) ? '-' : c))
    .join('')
    .replace(/^\s+|[. ]+$/g, '');
  const ext = /\.[^.]{1,12}$/.exec(base)?.[0] ?? '';
  const name = base.length > 150 ? base.slice(0, 150 - ext.length) + ext : base;
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name || 'file';
}

/** A report a message refers to (a person answering it): enough to show it without loading its channel. */
export interface Citation {
  /** The report's message. */
  id: string;
  channelId: string;
  title: string;
  /** When the report was posted. */
  at: number;
  /** The agent that wrote it. */
  by: string;
}

export type Author =
  | { kind: 'person'; id: string; name: string }
  | { kind: 'agent'; id: string; name: string }
  | { kind: 'advisor'; id: string; name: string }
  | { kind: 'system' };

export interface Message {
  id: string;
  channelId: string;
  author: Author;
  text: string;
  created: number;
  edited?: number;
  /** For an agent's answer: the job it ends. */
  jobId?: string;
  /** References attached to the message; a job started by it gets their images. */
  refs?: string[];
  /**
   * A part of a person's job that the agent doing it handed to another agent (Fabrika's job_request.py): the
   * person's message it continues and the agent that handed it over. A handed part never hands over again.
   */
  handover?: { requestId: string; agentId: string };
  /** A specialist's `RESULT {json}` line, taken out of the text: what whoever asked needs from the job. */
  result?: Record<string, unknown>;
  /** Posted for its author by one of their routines (its id). */
  routine?: string;
  /** A report's title (`post_report`); a routine's report takes the first heading of its answer instead. */
  title?: string;
  /** Screenshots and diagrams the agent attached (`attach_image`, `post_report`). */
  images?: MessageImage[];
  /** Files sent with it (PLAN.md 5.32). */
  files?: MessageFile[];
  /** Questions the report leaves to the person (`post_report`, `ask_decision`). */
  decisions?: Decision[];
  /** The report this message answers; a job it starts gets the report. */
  cite?: Citation;
  /**
   * Written by the agent while it worked on this job (between its tool calls), before its answer: posted in the
   * channel as it came, like a message the agent typed there.
   */
  during?: string;
  /**
   * A reminder of what waits on a person (PLAN.md 5.23), for that person's device only: the label of the button
   * that stops the reminders, and whether it was pressed (on that computer).
   */
  nudge?: { for: string; button: string; done?: boolean };
}

/**
 * A report's short code (`4F2A1C`), the same on every computer: six characters of a hash of its message's id, so a
 * person can name it and an agent can be told which one is meant.
 */
export function reportCode(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).toUpperCase().padStart(6, '0').slice(-6);
}

/**
 * A report's title: the one it was posted with, else the first heading of its text, else the first line of the
 * request it answers (a routine's message, without the mentions), else its own first line.
 */
export function reportTitle(report: Pick<Message, 'title' | 'text'>, request?: Pick<Message, 'text'>): string {
  const cut = (t: string) => (t.length > 120 ? `${t.slice(0, 119)}…` : t);
  if (report.title?.trim()) return cut(report.title.trim());
  const heading = /^\s{0,3}#{1,3}\s+(.+?)\s*#*\s*$/m.exec(report.text)?.[1];
  if (heading) return cut(heading.replace(/[*_`]/g, ''));
  const asked = request?.text
    .replace(/(^|\s)@[a-z0-9][a-z0-9-]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (asked) return cut(asked);
  return cut((report.text.trim().split('\n')[0] ?? '').replace(/[#*_`]/g, '').trim());
}

/** idle is never stored: a job is running, waiting on a person, or over. */
export type JobState = 'running' | 'attention' | 'done' | 'failed' | 'stopped';

export interface JobStep {
  id: string;
  kind: 'tool' | 'steer' | 'denied' | 'notice';
  /** A short verb from the tool's name, translated by the UI when it knows it (`job.tool.<label>`). */
  label: string;
  arg?: string;
  ok?: boolean;
  preview?: string;
  at: number;
}

export interface Usage {
  /** New input: what the model read fresh, including what it wrote to the prompt cache (`written`). */
  in: number;
  cached: number;
  out: number;
  /**
   * The part of `in` written to the prompt cache. A conversation resumed after its cache expired writes all of it
   * again, so one short message can show hundreds of thousands of new tokens: this tells the two apart.
   */
  written?: number;
}

/** One contestant of a race: an agent, its job, and the branch its work is committed to. */
export interface RaceEntry {
  agentId: string;
  jobId?: string;
  branch: string;
  /** Its job has ended and its work was taken in. */
  done?: boolean;
  /** The order it finished in (1 is first); absent for a job that failed or was stopped. */
  place?: number;
  /** It left work on its branch. */
  changed?: boolean;
  /** Its worktree is gone (the branch stays). */
  removed?: boolean;
}

export const RACE_STATES = ['running', 'ready', 'picked', 'closed'] as const;
export type RaceState = (typeof RACE_STATES)[number];

/**
 * A race: one task given to several agents of one computer at once, each in a git worktree of its own. `ready`
 * once every job has ended; `picked` when one contestant's work was applied to the main folder (staged, not
 * committed); `closed` when none was. Kept on the computer that started it.
 */
export interface Race {
  id: string;
  channelId: string;
  /** The person's message its card hangs under. */
  requestId: string;
  task: string;
  entries: RaceEntry[];
  state: RaceState;
  /** The agent whose work was kept. */
  winner?: string;
  created: number;
  ended?: number;
}

export interface RaceInput {
  channelId: string;
  task: string;
  /** Two to four agents of this computer; the first one's folder names the repository. */
  agentIds: string[];
}

/** One file a job changed, by the repository's own count of lines. */
export interface JobFileChange {
  /** From the repository's top folder, with forward slashes. */
  path: string;
  status: 'added' | 'modified' | 'deleted';
  added: number;
  removed: number;
  binary?: true;
  /** Taken back to what it was before the job. */
  undone?: true;
}

/** What a job changed in its agent's folder (a git repository), found from snapshots before and after it. */
export interface JobChanges {
  files: JobFileChange[];
  /** Files changed beyond the ones listed. */
  more?: number;
}

export interface Job {
  id: string;
  channelId: string;
  agentId: string;
  /** The person's message that started it. */
  requestId: string;
  /** The person (their device) whose request it is; for a handed-over part, whose request it continues. */
  by?: string;
  state: JobState;
  steps: JobStep[];
  usage: Usage;
  /** The answer so far, while it streams. */
  preview?: string;
  cost?: number;
  /** An error code (`auth_failed`, `cli_missing`, `exited`, ...) or the CLI's own text. */
  error?: string;
  /** How many memory sections went into the agent's prompt for this job. */
  recalled?: number;
  /** A specialist's budget for this job; `warned` once the agent was told it is nearly used. */
  budget?: { minutes: number; tokens?: number; warned?: boolean };
  /** While the job waits on a person: the tool call that needs approval. */
  approval?: { id: string; label: string; arg?: string; detail?: string };
  /** Set a moment after the job ends, when it changed files in a git repository. */
  changes?: JobChanges;
  /**
   * Background commands the agent started that still run after the job ended (PLAN.md 5.22). When one ends, the
   * agent goes on by itself in a new job and writes into the channel.
   */
  background?: number;
  started: number;
  ended?: number;
}

export interface QuotaWindow {
  /** 0..1 */
  used: number;
  /** Unix seconds. */
  resets?: number;
}

export interface Quota {
  windows: Record<string, QuotaWindow>;
  status?: string;
  at: number;
}

/** A workspace in the rail: the personal one (never synced) or a team one. */
export interface WorkspaceSummary {
  id: string;
  name: string;
  kind: 'personal' | 'team';
  created: number;
  /** A team workspace this device asked to join: waiting for an admin, or turned down. */
  state?: 'joining' | 'denied';
  /** The workspace's icon, when it has one. */
  icon?: ImageRef;
  /** This person may change how it looks and invite people: the personal one, and a team's as an admin. */
  manage?: boolean;
  /**
   * Set on a direct conversation with a friend (PLAN.md 5.20): a workspace of two, shown under the friends and
   * not among the workspaces. The friend's device, name and avatar.
   */
  friend?: { device: string; name: string; avatar?: ImageRef };
}

export const MEMBER_ROLES = ['viewer', 'editor', 'admin'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export interface MemberInfo {
  device: string;
  name: string;
  role: MemberRole;
  me: boolean;
  /** Reached in the last sync round, and not shown as offline by their own choice. */
  online?: boolean;
  /** How they say they are around; an app from before presence says nothing, and `online` alone counts. */
  presence?: ShownPresence;
  /** How the member presents themselves, once their app has said so. */
  profile?: Profile;
  /** The workspace's roles the member carries (ids of `WorkspaceState.roles`), in order. */
  roles?: string[];
}

/** The people this person added outside any workspace, and the requests on their way (PLAN.md 5.20). */
export interface FriendsState {
  /** This person's own friend code, once the app listens for others (Tailscale runs). */
  code?: string;
  friends: Friend[];
  /** Requests from others that wait for this person's answer. */
  requests: { id: string; device: string; name: string; at: number }[];
  /** Requests this person sent that wait for the other's answer. */
  sent: { device: string; name: string; at: number }[];
  /** The Tailscale network this computer is on, and the one `friends.connect` left, to go back to. */
  network?: { current?: string; back?: string };
}

/** A friend as this computer knows them, also while they are away: their profile is kept here. */
export interface Friend {
  device: string;
  name: string;
  workspace: string;
  avatar?: ImageRef;
  profile?: Profile;
  online?: boolean;
  presence?: ShownPresence;
  /** Their agents at work, when they share it. */
  activity?: FriendActivity;
  /** When they were last seen online from here. */
  lastSeen?: number;
  /**
   * An offline friend last reached on another Tailscale network: `saved` when this computer has an account for it
   * (then `friends.connect` can switch), else what is missing.
   */
  elsewhere?: { network: string; saved: boolean };
}

export interface JoinRequest {
  id: string;
  device: string;
  name: string;
  role: MemberRole;
  at: number;
}

/**
 * A group of channels in the channel list ("Create group"), like a category in Discord: the workspace's own, so
 * every member sees the same groups; an admin arranges them. Whether a group is closed is each person's own.
 */
export const ChannelGroupSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  /** Channel ids in the order they are shown; ids of channels that are gone are skipped. */
  channels: z.array(z.string().max(64)).max(500),
});
export const CHANNEL_GROUPS_MAX = 50;
export type ChannelGroup = z.infer<typeof ChannelGroupSchema>;

export interface WorkspaceState {
  id: string;
  /** Empty for a personal workspace nobody named. */
  name: string;
  kind: 'personal' | 'team';
  me: { id: string; name: string };
  /** A line about the workspace, its icon and banner; in a team workspace its roles (names with a color) too. */
  about?: string;
  icon?: ImageRef;
  banner?: ImageRef;
  roles?: RoleTag[];
  created?: number;
  /** In a direct conversation with a friend: the friend's device. */
  friend?: string;
  channels: Channel[];
  /** The channel list's groups, in their order (the same for every member). */
  groups?: ChannelGroup[];
  agents: Agent[];
  advisors: Advisor[];
  /** Tokens each advisor spent today on this computer. */
  spend: Record<string, number>;
  /** Jobs still running or waiting, so a reloaded window shows them. */
  active: Job[];
  /** Team workspaces: the members, this device's role, and join requests waiting for an admin. */
  members?: MemberInfo[];
  role?: MemberRole;
  joins?: JoinRequest[];
  /** Lessons of this computer's specialists that wait for their owner. */
  lessons?: LessonSuggestion[];
  /** Routines of the workspace; `last` and `next` only on the ones this computer runs. */
  routines?: RoutineView[];
  /**
   * Per channel: messages that arrived since this person last had it open, and whether one of them mentions
   * them (`@name`). Kept on this computer; channels with nothing new are left out.
   */
  unread?: Record<string, { count: number; mention?: boolean }>;
  /** The report feed's channels (not in `channels`): the board's Reports page shows them (PLAN.md 5.21). */
  reportChannels?: string[];
  /** Reports this person has not opened yet (PLAN.md 5.21). */
  reportsUnread?: number;
  /** This app's address for other members, once it listens. */
  address?: string;
  /**
   * A team workspace: until when (this computer's clock, ms) what this person wrote is on at least one other
   * member's computer. Their own messages after it are on this computer only, for now.
   */
  delivered?: number;
}

/**
 * Goal mode (PLAN.md 5.5): the agent writes a plan, a person approves it (with comments on any step), then the
 * agent works step by step, each step reported and followed by the done check, until the goal is done, the
 * budget runs out, or someone stops it.
 * - `planning`: the agent is writing the plan.
 * - `review`: the plan waits for a person.
 * - `running`: steps are being worked on.
 * - `paused`: stopped by a limit or a failure; a person can continue it.
 */
export const GOAL_STATES = ['planning', 'review', 'running', 'paused', 'done', 'failed', 'stopped'] as const;
export type GoalState = (typeof GOAL_STATES)[number];

export interface GoalStep {
  id: string;
  text: string;
  state: 'pending' | 'running' | 'done' | 'failed';
  jobId?: string;
  /** Extra steps Rumpus adds when the plan is done but the done check still fails. */
  fix?: boolean;
}

export interface GoalComment {
  /** The step the comment is on; none for the plan as a whole. */
  stepId?: string;
  text: string;
}

export interface GoalBudget {
  /** Most step jobs (plan steps and fixes). */
  steps: number;
  /** Most minutes of running time. */
  minutes: number;
  /** Most tokens (new input and output) over all jobs; none means no limit. */
  tokens?: number;
}

export type GoalPause =
  | 'budget_steps'
  | 'budget_time'
  | 'budget_tokens'
  | 'job_failed'
  | 'agent_missing'
  | 'no_plan'
  | 'interrupted';

export interface Goal {
  id: string;
  channelId: string;
  agentId: string;
  /** The person's `/goal` message. */
  requestId: string;
  text: string;
  state: GoalState;
  steps: GoalStep[];
  comments: GoalComment[];
  budget: GoalBudget;
  /** A shell command run in the agent's folder after each step; exit code 0 means done. */
  check?: string;
  lastCheck?: { at: number; ok: boolean; output: string };
  /** The goal's own git worktree and branch, when it runs apart from the agent's folder. */
  worktree?: { path: string; branch: string; removed?: boolean };
  used: { steps: number; tokens: number; ms: number };
  pause?: GoalPause;
  planJobId?: string;
  created: number;
  ended?: number;
}

export interface GoalInput {
  channelId: string;
  agentId: string;
  text: string;
  budget: GoalBudget;
  check?: string;
  /** Run in a new git worktree on a branch of its own. */
  worktree?: boolean;
}

/** Memory sections (PLAN.md 5.7): two personal ones on this computer, three shared with the workspace. */
export const PERSONAL_SECTIONS = ['profile', 'notes'] as const;
export const WORKSPACE_SECTIONS = ['decisions', 'conventions', 'glossary'] as const;
export type MemorySection = (typeof PERSONAL_SECTIONS)[number] | (typeof WORKSPACE_SECTIONS)[number];
/** Characters per section: small enough to go into every prompt. */
export const MEMORY_LIMITS: Record<MemorySection, number> = {
  profile: 1500,
  notes: 3000,
  decisions: 4000,
  conventions: 3000,
  glossary: 3000,
};

export interface MemorySuggestion {
  id: string;
  section: MemorySection;
  text: string;
  /** Who suggested it, and where: shown next to it. */
  source: { kind: 'agent' | 'advisor' | 'person'; name: string; channelId?: string; jobId?: string };
  at: number;
  /** What looked suspicious in it (`instructions`, `role`, `secret`, ...). */
  flags?: string[];
}

export interface MemoryState {
  personal: { profile: string; notes: string };
  workspace: { decisions: string; conventions: string; glossary: string };
  suggestions: MemorySuggestion[];
  limits: Record<MemorySection, number>;
}

export const RECORD_KINDS = ['idea', 'reference', 'command'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export const IDEA_STATUSES = ['new', 'later', 'doing', 'done', 'dropped'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

/** Saved things (Kayıtlar): ideas, reference images with notes, commands (prompts with {variables}). */
export interface RecordItem {
  id: string;
  kind: RecordKind;
  title: string;
  body: string;
  tags: string[];
  status?: IdeaStatus;
  /** References: the image file in the workspace's blob folder. */
  image?: { blob: string; mime: string; width?: number; height?: number };
  /** The message it was saved from, if any. */
  sourceId?: string;
  /** Commands: shown as a button above the message box. */
  pinned?: boolean;
  created: number;
  updated: number;
}

export interface RecordInput {
  id?: string;
  kind: RecordKind;
  title: string;
  body?: string;
  tags?: string[];
  status?: IdeaStatus;
  /** A new image for a reference, as a data URL (png, jpeg, webp, gif; at most 10 MB). */
  imageData?: string;
  width?: number;
  height?: number;
  sourceId?: string;
  pinned?: boolean;
}

/**
 * A project (PLAN.md 5.13): a git repository every member points at their own clone of. Fabrika's per-game folder
 * generalized: its status page is `progress.md`, its areas are `split.md`. The folder is this computer's only.
 */
export interface Project {
  id: string;
  name: string;
  description: string;
  /**
   * Who mostly works on what. A record that every job is told about, never a lock: anyone may change any area when
   * asked (Fabrika dropped its ownership rules on 2026-10-16 for this reason) and says so when it is someone else's.
   */
  areas: ProjectArea[];
  created: number;
  updated: number;
}

export interface ProjectArea {
  /** A folder or file pattern inside the repository, as people write it (`src/ui`, `docs/*.md`). */
  path: string;
  /** The member (device id) who mostly works there; none for a shared area. */
  member?: string;
  note: string;
}

/** The project's status page: where it stands, kept current by people and by agents after their work. */
export interface ProjectStatus {
  /** The project's id. */
  id: string;
  /** "Where we left off": a short paragraph. */
  leftOff: string;
  milestones: { text: string; done: boolean }[];
  /** What comes next, in order. */
  next: string[];
  updated: number;
  /** Who changed it last: a person's or an agent's name. */
  by?: string;
}

export const ProjectInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(60),
  description: z.string().max(2000).default(''),
  areas: z
    .array(
      z.object({
        path: z.string().trim().min(1).max(200),
        member: z.string().max(64).optional(),
        note: z.string().max(300).default(''),
      }),
    )
    .max(40)
    .default([]),
  /** This computer's clone of the repository. */
  folder: z.string().max(1000).optional(),
});
export type ProjectInput = z.input<typeof ProjectInputSchema>;

export const ProjectStatusInputSchema = z.object({
  id: z.string().min(1),
  leftOff: z.string().max(4000).optional(),
  milestones: z
    .array(z.object({ text: z.string().trim().min(1).max(300), done: z.boolean() }))
    .max(60)
    .optional(),
  next: z.array(z.string().trim().min(1).max(300)).max(40).optional(),
});
export type ProjectStatusInput = z.input<typeof ProjectStatusInputSchema>;

/** The git state of this computer's clone. */
export interface GitState {
  /** False when the folder is missing or not a git repository. */
  repo: boolean;
  branch?: string;
  upstream?: string;
  ahead?: number;
  behind?: number;
  /** Changed, added or deleted files that are not committed. */
  changes?: number;
  untracked?: number;
  commits?: { hash: string; date: string; author: string; subject: string }[];
  /** When the remote was last fetched by Rumpus (ms). */
  fetched?: number;
}

/** A project as one computer sees it: shared data plus this computer's folder and its git state. */
export interface ProjectView extends Project {
  status: ProjectStatus;
  folder?: string;
}

/**
 * A routine (PLAN.md 5.16): a message posted for a person at a set time on set days, as that person's standing
 * request. Its owner's computer posts it while the app runs there.
 */
export interface Routine {
  id: string;
  channelId: string;
  /** What is posted, as its owner would write it (`@test run the suite`). */
  text: string;
  /** Local time, `HH:MM`. */
  at: string;
  /** Days of the week it runs on (0 Sunday … 6 Saturday); empty means every day. */
  days: number[];
  enabled: boolean;
  /** The device that made it; only that computer posts it. */
  owner: string;
  created: number;
}

/** A routine as one computer shows it: with when it last ran here and when it is due next. */
export interface RoutineView extends Routine {
  last?: number;
  next?: number;
}

export const RoutineInputSchema = z.object({
  id: z.string().optional(),
  channelId: z.string().min(1).max(64),
  text: z.string().trim().min(1).max(4000),
  at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  enabled: z.boolean().default(true),
});
export type RoutineInput = z.input<typeof RoutineInputSchema>;

/** The workspace at a glance (the Overview page): today's numbers, the last days, the latest finished jobs. */
export interface OverviewDay {
  day: string;
  jobs: number;
  /** Input and output tokens (what the overview has always counted). */
  tokens: number;
  usage: Usage;
  done: number;
  failed: number;
  cost: number;
}

export interface Overview {
  today: { messages: number; jobs: number; failed: number; usage: Usage; cost: number };
  /** The last seven days, oldest first; `day` is the local date (`2026-11-10`). */
  days: OverviewDay[];
  /** The last seven days together. Efficiency is `done` out of the jobs that ended (`done + failed + stopped`). */
  week: {
    jobs: number;
    done: number;
    failed: number;
    stopped: number;
    usage: Usage;
    cost: number;
    /** How long the jobs that ended ran, together (ms). */
    busyMs: number;
  };
  /** Agents by the tokens their jobs used over the last seven days, most first. */
  agents: { agentId: string; name: string; jobs: number; done: number; tokens: number }[];
  /** Jobs that ended, newest first, with the request's first line and the channel's name. */
  recent: { job: Job; request: string; channel: string }[];
}

export const CARD_STATUSES = ['todo', 'doing', 'review', 'done'] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

/** A task on the board (`/todo`). Assigned to an agent it can become a job with one click. */
export interface Card {
  id: string;
  title: string;
  status: CardStatus;
  assignee?: { kind: 'person' | 'agent'; id: string };
  /** The channel the card came from; its job runs there. */
  channelId?: string;
  /** The last job started from the card. */
  jobId?: string;
  created: number;
  updated: number;
}

/** A normalized line of a job's transcript, for the live view. */
export type TranscriptEntry =
  | { t: 'text'; text: string; at: number }
  | { t: 'tool'; id: string; label: string; arg?: string; at: number }
  | { t: 'result'; id: string; ok: boolean; preview: string; at: number }
  | { t: 'steer'; text: string; at: number }
  | { t: 'denied'; label: string; arg?: string; at: number }
  | { t: 'notice'; text: string; at: number }
  | { t: 'end'; ok: boolean; error?: string; at: number };
