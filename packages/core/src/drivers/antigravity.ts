// Google Antigravity through its own ACP server (`agy acp`): JSON-RPC lines over stdio, one long-lived process per
// conversation. Google's terms allow the unmodified CLI to be run by another program through its supported
// interfaces, on the login it already has; Rumpus never touches that login (principle 5).
// Checked against agy 1.6.1:
// - A `session/prompt` sent while a turn runs steers it: the earlier prompt is answered at once (`end_turn`) and the
//   work goes on under the new one, so a turn is over when no prompt is left unanswered.
// - A refused permission ends the turn without a word. The agent is told so and asked to finish (`REFUSED_*`).
// - In its default mode it asks before every edit and command, except in the system's temporary folder. A person's
//   own rules in the CLI's settings can let calls through unasked; a read-only job that changes something that way is
//   stopped.
// - The quota is not part of ACP: `agy usage --json` prints it, without a model call.
// - `_meta.antigravity.systemPrompt.append` adds to the system prompt, for a new and for a resumed session.
import { type ChildProcess, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { isAbsolute, relative, resolve } from 'node:path';
import { type AgentMode, BRAND, MCP_NAME, type Quota, type Usage } from '@rumpus/protocol';
import { killTree, run } from '../proc.js';
import {
  type AgentSession,
  type Attachment,
  cliEnv,
  type DriverEvent,
  LineReader,
  type OpenSession,
  preview,
  type SessionOptions,
  toolArg,
} from './types.js';

const IDLE_MS = 20 * 60 * 1000;
/** How often one request may go on after a refused call before its turn just ends. */
const MAX_REFUSED = 5;
const REFUSED_READ = `[${BRAND.name}] That call was refused: this agent is read-only here, so it cannot change files or run commands. Do not try it another way. Go on without it and finish the answer; say what could not be done.`;
const REFUSED_PERSON = `[${BRAND.name}] A person denied that call in ${BRAND.name}. Do not try it another way. Go on without it and finish the answer; say what was not done.`;

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export function antigravityArgs(mode: AgentMode): string[] {
  return ['acp', ...(mode === 'full' ? ['--dangerously-skip-permissions'] : [])];
}

const LABELS: Record<string, string> = {
  read_file: 'read',
  write_file: 'write',
  edit_file: 'edit',
  run_command: 'command',
  search_web: 'web',
  read_url: 'fetch',
  invoke_subagent: 'subagent',
};
const KIND_LABELS: Record<string, string> = {
  read: 'read',
  search: 'search',
  edit: 'edit',
  delete: 'edit',
  move: 'edit',
  execute: 'command',
  fetch: 'fetch',
};

const CHANGE_KINDS = new Set(['edit', 'delete', 'move', 'execute']);
const CHANGE_TOOLS = new Set(['write_file', 'edit_file', 'run_command']);

interface Call {
  label: string;
  arg?: string;
  /** The whole command, when `arg` shows only a part of it: a person approves what will run, not its first line. */
  detail?: string;
  /** Rumpus's own tools: they touch Rumpus's data, not files, and run without asking at every level. */
  own: boolean;
  /** Changes files, runs something, or cannot be told apart from that (another MCP server's tool). */
  changes: boolean;
}

/** One tool call of the CLI's in Rumpus's words. */
export function readCall(call: Json, cwd: string): Call {
  const name = str(call.name);
  const input = obj(call.rawInput ?? call.args);
  const kind = str(call.kind);
  if (name === 'call_mcp_tool') {
    const server = str(input.ServerName);
    const own = server === MCP_NAME;
    const arg = toolArg(`mcp__${server}__${str(input.ToolName)}`, undefined, cwd);
    return { label: 'tool', ...(arg ? { arg } : {}), own, changes: !own };
  }
  const label = LABELS[name] ?? KIND_LABELS[kind] ?? 'tool';
  const command = str(input.CommandLine);
  const path = str(input.Path) || str(obj((call.locations as unknown[] | undefined)?.[0]).path);
  const arg = command
    ? toolArg(name, { command }, cwd)
    : path
      ? toolArg(name, { path }, cwd)
      : toolArg(name, { query: str(input.query) || str(input.Url) || str(call.title) }, cwd);
  return {
    label,
    ...(arg ? { arg } : {}),
    ...(command && command.trim() !== arg ? { detail: command.trim().slice(0, 4000) } : {}),
    own: false,
    changes: CHANGE_KINDS.has(kind) || CHANGE_TOOLS.has(name),
  };
}

const inside = (dir: string, path: string): boolean => {
  const rel = relative(resolve(dir), resolve(path));
  return !rel.startsWith('..') && !isAbsolute(rel);
};

/**
 * A finished call that changed something a read-only agent may not. Two writes do not count: the CLI's own plan and
 * notes (artifacts, kept in its data folder) and scratch files in the system's temporary folder.
 */
export function brokeReadOnly(call: Json, cwd: string): boolean {
  if (!readCall(call, cwd).changes) return false;
  const input = obj(call.rawInput ?? call.args);
  const path = str(input.Path);
  if (!path || str(input.CommandLine)) return true;
  if (inside(cwd, path)) return true;
  return input.ArtifactMetadata === undefined && !inside(tmpdir(), path);
}

const ZERO: Usage = { in: 0, cached: 0, out: 0 };

/** ACP's counts: `inputTokens` leaves out what came from the cache, `outputTokens` has the thinking in it. */
function usageOf(raw: unknown): Usage | undefined {
  const u = obj(raw);
  if (typeof u.inputTokens !== 'number') return undefined;
  return { in: u.inputTokens, cached: Number(u.cachedReadTokens ?? 0), out: Number(u.outputTokens ?? 0) };
}

const USAGE_TIMEOUT_MS = 30_000;

/** The CLI's window names in Rumpus's. Only `weekly` was seen (agy 1.6.1); a window with another name is left out. */
const windowName = (window: string): string | undefined =>
  /^week/i.test(window) ? 'seven_day' : /^(5|five)[ _-]?h/i.test(window) ? 'five_hour' : undefined;

/**
 * What `agy usage --json` says is left, as a quota. Models come in groups with limits of their own; only Gemini's is
 * read, so another group that ran out does not make the login look empty.
 */
export function parseAntigravityQuota(stdout: string, at = Date.now()): Quota | undefined {
  let groups: unknown;
  try {
    groups = obj(obj(obj(JSON.parse(stdout)).command).data).groups;
  } catch {
    return undefined;
  }
  const windows: Quota['windows'] = {};
  for (const group of Array.isArray(groups) ? groups.map(obj) : []) {
    for (const bucket of Array.isArray(group.buckets) ? group.buckets.map(obj) : []) {
      const name = windowName(str(bucket.window));
      const left = bucket.remaining_fraction;
      if (!name || !str(bucket.id).startsWith('gemini') || typeof left !== 'number') continue;
      const resets = Math.floor(Date.parse(str(bucket.reset_time)) / 1000);
      windows[name] = { used: Math.min(1, Math.max(0, 1 - left)), ...(resets > 0 ? { resets } : {}) };
    }
  }
  return Object.keys(windows).length > 0 ? { windows, at } : undefined;
}

class AntigravitySession implements AgentSession {
  readonly steering = 'live' as const;
  private proc: ChildProcess | undefined;
  private sessionId: string | undefined;
  private ready = false;
  /** Prompts written before the session was open. */
  private waiting: { text: string; images: Attachment[] }[] = [];
  /** Prompts the CLI has not answered yet. */
  private open = 0;
  private turn = false;
  private nextId = 0;
  private replies = new Map<number, (result: Json, error?: Json) => void>();
  private calls = new Map<string, { asked: boolean; settled: boolean }>();
  /** Permission requests a person has to answer, asked one at a time (a job card holds one). */
  private asks: { id: string; request: unknown; options: Json[]; call: Call }[] = [];
  private text = '';
  private messageId = '';
  private final = '';
  private used: Usage = ZERO;
  private seen: Usage = ZERO;
  private refused: string | undefined;
  private refusals = 0;
  private idle: NodeJS.Timeout | undefined;
  private stderr = '';
  /** Counts the quota readings: an earlier one that answers late does not replace a newer one. */
  private readings = 0;
  /** The instructions lead the first prompt when the CLI cannot take them as a system prompt. */
  private lead = '';

  constructor(
    private readonly opts: SessionOptions,
    private readonly emit: (e: DriverEvent) => void,
  ) {
    this.sessionId = opts.resume;
  }

  get busy(): boolean {
    return this.turn;
  }

  send(text: string, images: Attachment[] = []): void {
    clearTimeout(this.idle);
    if (!this.turn) {
      this.turn = true;
      this.final = '';
      this.text = '';
      this.used = ZERO;
      this.refused = undefined;
      this.refusals = 0;
    }
    if (!this.proc) this.spawn();
    if (this.ready) this.prompt(text, images);
    else this.waiting.push({ text, images });
  }

  answer(id: string, allow: boolean): void {
    const ask = this.asks[0];
    if (!ask || ask.id !== id) return;
    this.asks.shift();
    if (!allow) this.refused = REFUSED_PERSON;
    this.decide(ask.request, ask.options, allow);
    this.showAsk();
  }

  stop(): void {
    const proc = this.proc;
    this.reset();
    killTree(proc?.pid);
  }

  dispose(): void {
    clearTimeout(this.idle);
    this.stop();
  }

  private reset(): void {
    this.proc = undefined;
    this.ready = false;
    this.turn = false;
    this.open = 0;
    this.waiting = [];
    this.asks = [];
    this.replies.clear();
    this.calls.clear();
  }

  // ---------------------------------------------------------------- the process

  private spawn(): void {
    const { opts } = this;
    const child = spawn(opts.launch.file, [...opts.launch.args, ...antigravityArgs(opts.mode)], {
      cwd: opts.cwd,
      env: cliEnv(opts),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc = child;
    this.stderr = '';
    const lines = new LineReader((l) => {
      if (this.proc === child) this.line(l);
    });
    child.stdout?.on('data', (c: Buffer) => lines.push(c));
    child.stderr?.on('data', (c: Buffer) => {
      this.stderr = (this.stderr + c.toString()).slice(-2000);
    });
    // A write to a CLI that just closed: its `close` event says so.
    child.stdin?.on('error', () => {});
    const gone = (code: number | null, stderr: string) => {
      if (this.proc !== child) return;
      const wasBusy = this.turn;
      this.reset();
      if (wasBusy) this.emit({ type: 'exit', code, stderr });
    };
    child.on('error', () => gone(null, 'spawn_failed'));
    child.on('close', (code) => gone(code, this.stderr.trim()));
    void this.connect(child);
  }

  private async connect(child: ChildProcess): Promise<void> {
    const { opts } = this;
    const hello = await this.call('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: BRAND.name, version: '1' },
    });
    if (this.proc !== child) return;
    if (hello.error) return this.broken(hello.error);
    const meta = obj(obj(obj(hello.result.agentCapabilities)._meta).antigravity);
    const appends = obj(meta.systemPrompt).append === true;
    this.lead = appends ? '' : `<instructions>\n${opts.systemPrompt}\n</instructions>\n\n`;
    const params = {
      cwd: opts.cwd,
      mcpServers: opts.mcp
        ? [
            {
              type: 'http',
              name: MCP_NAME,
              url: opts.mcp.url,
              headers: [{ name: 'Authorization', value: `Bearer ${opts.mcp.token}` }],
            },
          ]
        : [],
      ...(appends ? { _meta: { antigravity: { systemPrompt: { append: opts.systemPrompt } } } } : {}),
    };
    let opened = this.sessionId
      ? await this.call('session/resume', { ...params, sessionId: this.sessionId })
      : undefined;
    if (this.proc !== child) return;
    if (opened?.error && !needsLogin(opened.error)) {
      // The conversation is gone from the CLI's data (cleaned up, another computer): a new one goes on with the
      // request, and the card says that the agent does not remember the earlier ones.
      this.sessionId = undefined;
      this.emit({ type: 'notice', code: 'session_lost' });
      opened = undefined;
    }
    opened ??= await this.call('session/new', params);
    if (this.proc !== child) return;
    if (opened.error) return this.broken(opened.error);
    this.sessionId = str(opened.result.sessionId) || this.sessionId;
    if (!this.sessionId) return this.broken({ message: 'no session' });
    this.emit({ type: 'session', id: this.sessionId });
    const sessionId = this.sessionId;
    // `default` asks before edits and commands. It is set even though it is the CLI's own default: a person's
    // settings may start sessions in another mode.
    const mode = await this.call('session/set_mode', {
      sessionId,
      modeId: opts.mode === 'edit' ? 'accept-edits' : 'default',
    });
    if (this.proc !== child) return;
    if (mode.error) return this.broken(mode.error);
    if (opts.model) {
      const model = await this.call('session/set_model', { sessionId, modelId: opts.model });
      if (this.proc !== child) return;
      if (model.error) return this.broken(model.error);
    }
    this.ready = true;
    void this.readQuota();
    for (const p of this.waiting.splice(0)) this.prompt(p.text, p.images);
  }

  /** The session could not be opened: the turn that waits for it fails, and the next one starts a new process. */
  private broken(error: Json): void {
    const message = str(error.message) || 'error';
    if (needsLogin(error)) this.emit({ type: 'auth_failed', text: message });
    this.stop();
    this.emit({ type: 'end', ok: false, error: message });
  }

  private write(message: Json): void {
    this.proc?.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  private call(method: string, params: Json): Promise<{ result: Json; error?: Json }> {
    const id = ++this.nextId;
    return new Promise((done) => {
      this.replies.set(id, (result, error) => done({ result, ...(error ? { error } : {}) }));
      this.write({ id, method, params });
    });
  }

  private line(raw: string): void {
    let msg: Json;
    try {
      msg = obj(JSON.parse(raw));
    } catch {
      return;
    }
    if (typeof msg.method === 'string') {
      if (msg.method === 'session/update') this.update(obj(obj(msg.params).update));
      else if (msg.method === 'session/request_permission') this.permission(msg.id, obj(msg.params));
      else if (msg.id !== undefined) this.write({ id: msg.id, error: { code: -32601, message: 'not supported' } });
      return;
    }
    const reply = this.replies.get(Number(msg.id));
    this.replies.delete(Number(msg.id));
    reply?.(obj(msg.result), msg.error ? obj(msg.error) : undefined);
  }

  // ---------------------------------------------------------------- a turn

  private prompt(text: string, images: Attachment[] = []): void {
    const child = this.proc;
    this.open += 1;
    const lead = this.lead;
    this.lead = '';
    void this.call('session/prompt', {
      sessionId: this.sessionId,
      prompt: [
        { type: 'text', text: lead + text },
        ...images.map((i) => ({ type: 'image', mimeType: i.mime, data: i.data })),
      ],
    }).then(({ result, error }) => {
      if (this.proc !== child) return;
      this.answered(result, error);
    });
  }

  private answered(result: Json, error?: Json): void {
    this.open -= 1;
    const usage = usageOf(result.usage);
    if (usage) this.used = add(this.used, usage);
    this.seen = ZERO;
    // An earlier prompt a steer took over: the turn goes on under the newer one.
    if (this.open > 0) return;
    this.flush();
    if (!error && this.refused && result.stopReason !== 'cancelled' && this.refusals < MAX_REFUSED) {
      const note = this.refused;
      this.refused = undefined;
      this.refusals += 1;
      this.prompt(note);
      return;
    }
    const message = error ? str(error.message) || 'error' : '';
    const stop = str(result.stopReason);
    const ok = !error && (stop === 'end_turn' || stop === '');
    if (error && needsLogin(error)) this.emit({ type: 'auth_failed', text: message });
    this.turn = false;
    this.armIdle();
    this.emit({
      type: 'end',
      ok,
      ...(this.final ? { final: this.final } : {}),
      ...(ok ? {} : { error: error ? limitWords(message) : stop }),
      usage: this.used,
    });
    void this.readQuota();
  }

  /** Asks the CLI what is left of the login's quota. One that cannot say leaves the last known quota as it is. */
  private async readQuota(): Promise<void> {
    const { opts } = this;
    const reading = ++this.readings;
    const r = await run(opts.launch.file, [...opts.launch.args, 'usage', '--json'], {
      timeoutMs: USAGE_TIMEOUT_MS,
      env: cliEnv(opts),
    });
    const quota = parseAntigravityQuota(r.stdout);
    if (quota && reading === this.readings) this.emit({ type: 'quota', quota });
  }

  private armIdle(): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.dispose(), IDLE_MS);
    this.idle.unref?.();
  }

  private update(u: Json): void {
    if (!this.turn || !this.ready) return;
    switch (u.sessionUpdate) {
      case 'agent_message_chunk': {
        const text = str(obj(u.content).text);
        const id = str(u.messageId);
        if (id !== this.messageId) this.flush();
        this.messageId = id;
        if (!text) return;
        // What it says after a refused call is its own answer to it: no reminder is needed.
        this.refused = undefined;
        this.text += text;
        this.emit({ type: 'delta', text });
        return;
      }
      case 'usage_update': {
        // Counts of the whole turn so far; the job card adds up what is new.
        const now = usageOf(obj(obj(u._meta).antigravity).turnUsage);
        if (!now) return;
        const usage = {
          in: Math.max(0, now.in - this.seen.in),
          cached: Math.max(0, now.cached - this.seen.cached),
          out: Math.max(0, now.out - this.seen.out),
        };
        this.seen = now;
        this.emit({ type: 'usage', usage });
        return;
      }
      case 'tool_call':
      case 'tool_call_update':
        this.tool(u);
        return;
    }
  }

  private tool(u: Json): void {
    const id = str(u.toolCallId);
    if (!id) return;
    let known = this.calls.get(id);
    if (!known) {
      known = { asked: false, settled: false };
      this.calls.set(id, known);
      this.flush();
      const { label, arg } = readCall(u, this.opts.cwd);
      this.emit({ type: 'tool', id, label, ...(arg ? { arg } : {}) });
    }
    if (known.settled || (u.status !== 'completed' && u.status !== 'failed')) return;
    known.settled = true;
    // Settled without the person's answer (a message written meanwhile took the turn over): nothing left to ask.
    const first = this.asks[0];
    this.asks = this.asks.filter((a) => !a.id.startsWith(`${id}:`));
    if (first && this.asks[0] !== first) this.showAsk();
    const ok = u.status === 'completed';
    const content = Array.isArray(u.content) ? u.content.map((c) => obj(obj(c).content)) : [];
    this.emit({ type: 'tool_result', id, ok, preview: preview(content.filter((c) => c.type === 'text')) });
    if (ok && !known.asked && this.opts.mode === 'read' && brokeReadOnly(u, this.opts.cwd)) {
      this.stop();
      this.emit({ type: 'end', ok: false, error: 'read_only_broken' });
    }
  }

  /** The text of one message is whole: the next one, a tool call or the turn's end follows. */
  private flush(): void {
    const text = this.text.trim();
    this.text = '';
    if (!text) return;
    this.final = text;
    this.emit({ type: 'text', text });
  }

  // ---------------------------------------------------------------- permissions

  private permission(request: unknown, params: Json): void {
    const options = Array.isArray(params.options) ? params.options.map(obj) : [];
    const raw = obj(params.toolCall);
    const call = readCall(raw, this.opts.cwd);
    if (call.own) {
      this.decide(request, options, true);
      return;
    }
    if (this.opts.mode === 'read' && call.changes) {
      this.emit({ type: 'denied', label: call.label, ...(call.arg ? { arg: call.arg } : {}) });
      this.refused = REFUSED_READ;
      this.decide(request, options, false);
      return;
    }
    const known = this.calls.get(str(raw.toolCallId));
    if (known) known.asked = true;
    this.asks.push({ id: `${str(raw.toolCallId)}:${String(request)}`, request, options, call });
    if (this.asks.length === 1) this.showAsk();
  }

  private showAsk(): void {
    const ask = this.asks[0];
    if (!ask) return;
    const { label, arg, detail } = ask.call;
    this.emit({ type: 'approval', id: ask.id, label, ...(arg ? { arg } : {}), ...(detail ? { detail } : {}) });
  }

  /** Once only, never "always": what a person allowed for one call must not reach into the CLI's own settings. */
  private decide(request: unknown, options: Json[], allow: boolean): void {
    const pick = options.find((o) => o.kind === (allow ? 'allow_once' : 'reject_once'));
    this.write({
      id: request,
      result: {
        outcome: pick ? { outcome: 'selected', optionId: pick.optionId } : { outcome: 'cancelled' },
      },
    });
  }
}

const needsLogin = (error: Json): boolean =>
  error.code === -32000 || /authentication required|not signed in|\b401\b|unauthenticated/i.test(str(error.message));

/** Google says "quota" and "exhausted"; jobs that wait for a quota look for "usage limit". */
const limitWords = (message: string): string =>
  /quota|exhausted|\b429\b/i.test(message) ? `usage limit: ${message}` : message;

const add = (a: Usage, b: Usage): Usage => ({ in: a.in + b.in, cached: a.cached + b.cached, out: a.out + b.out });

export const openAntigravity: OpenSession = (opts, emit) => new AntigravitySession(opts, emit);
