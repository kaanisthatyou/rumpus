# Rumpus: plan

Status: **0.9 alpha**, Phase 4 under way. Phases 0 to 3 are built (the solo core, advisors and goals, teams over
Tailscale, the phone companion); Phase 4 has memory, projects with status pages, hand-over between agents, several
CLI logins per computer, connectors with OAuth, specialists, routines, reports, races, profiles and friends. Voice
is paused. The done-checks of every phase wait for real use by the owner; see the status blocks under section 8.
Owner: Kaan.

Research behind this plan: `docs/research/` (Claude Desktop, Antigravity, Hermes Agent + Jan, CLI agents, platform:
connectors, voice, networking). Theme: **Graphite & one accent** (section 7).

---

## 1. What Rumpus is

An open-source social development environment, where people and the CLI coding agents they already have work together
(Kaan, 2026-12-22: not a chat app; the social side of Discord around real work in real folders).

- **Alone:** your agents (Claude Code, Codex, OpenCode, ...) in a chat-first cockpit: channels, live job cards you
  can watch, steer and stop, a task board, goals the agent works toward step by step, saved ideas, references and
  commands, memory, voice, one-click connectors, and advisor bots that watch the project and talk about it.
- **Together:** the same space shared with others through a join code and roles. Members and agents are listed on
  the right like a Discord server; anyone allowed can give a task to any agent; each agent still runs on its owner's
  computer, under the owner's own login.

Rumpus **does not have its own coding agent**. It drives the CLIs people install and log in to themselves. The only
model calls Rumpus makes itself are for advisors, memory upkeep and voice, on API keys the person enters.

## 2. Decisions so far

From the Q&A on 2026-10-16.

| Topic | Decision |
|---|---|
| Name | **Rumpus** (a lively noise; a rumpus room is a room for play): one everyday word, in Discord's manner. It lives in `packages/protocol/src/brand.ts` |
| Workspace word | "Workspace", whatever the product is called (2026-11-10) |
| Distribution | Open source, **Apache-2.0** |
| Platforms, first release | Windows, Linux, phone companion (PWA). No macOS yet |
| Stack | Electron + TypeScript |
| Main agents | The user's own CLI agents, driven headless. No agent of our own |
| Provider sign-in | API keys and local endpoints for advisors (Groq, Anthropic, Gemini, NVIDIA NIM, DeepSeek, OpenAI-compatible, Ollama / LM Studio). Subscriptions only through the official CLIs the user logged in to |
| Workspace storage | Local only: every member keeps the whole workspace on their own PC. **No relay and no hosted server**, now or later |
| Networking | Solo needs nothing. Teams connect over Tailscale |
| Code sharing | Git. Rumpus shows status and offers pull/push; chat, records and boards live in Rumpus's own store |
| Advisors | Continuous chatter in the channels they live in, on the advisor owner's keys |
| Cross-member jobs | Run on the agent owner's PC with the owner's login; the owner decides who may call it and how much it may do |
| `/todo`, `/goal` | `/todo` adds a card to the board; `/goal` starts goal mode (step by step until done, stoppable) |
| System prompts | Defaults for every role (worker, advisor, goal step, ...), editable by the people using them, in layers (5.14) |
| Phase order | Team (Phase 3) before memory, voice and the connector store (Phase 4) |
| Viewer role | Reads and posts messages; cannot task agents or edit the board and records |
| Repo | `github.com/kaanisthatyou/rumpus`, public since 2026-11-13, set up as open source from the first commit |
| Telemetry | None. Rumpus sends nothing |
| v0.1 code | Removed from `main` when the v2 skeleton lands; tag `v0.1.0` kept |
| Theme | **Graphite & one accent** (section 7) |
| UI copy | **Impersonal**: Rumpus's own text states facts and actions, with no author presence (7.1) |

## 3. Principles

1. **Solo works with nothing else.** No account, no server, no network, no Tailscale.
2. **The owner's machine decides what an agent may do; the workspace decides who may call it.** Agent folders,
   modes, connectors and limits are set only on the owner's computer and cannot be changed remotely (v0.1 rule).
3. **Only a person starts work.** A person's message, card or goal starts a job. Advisors and agents never start
   jobs of their own; an advisor may propose one as a card a person approves with one click. The agent working on a
   person's request may hand parts of it to other agents (hand-over, 2026-10-17): a part continues that
   person's request under the other agent's owner's limits, and a part is never handed on, so work fans out one step
   from a person and agents can never keep each other going. A routine (5.16, 2026-11-11) is a person's standing
   request: a message they wrote once, posted for them at the times they set, on their own computer, as themselves;
   it starts work exactly as that message would if they typed it. A command the agent left running in the
   background while working on a person's request (5.22, 2026-11-18) may wake it once it ends: that turn goes on
   with the same request, a bounded number of times (`MAX_WAKES`), and never starts a request of its own.
4. **Safe defaults.** New agents: read-only, callable only by their owner. Others' requests are capped at read
   unless the owner raises it. Channel text reaches agents marked as untrusted.
5. **No credential handling.** Rumpus never reads, copies or moves a CLI's login files. It spawns the unmodified
   official binary, which uses its own login. No "Sign in with Claude/Gemini" inside Rumpus. "Claude" is never part
   of an agent's product name in the UI beyond describing what it runs.
6. **Clean room.** Nothing from closed apps (code, strings, assets). Open-source code only with its license notice.
7. **Everything bilingual.** Turkish and English UI from the first build.
8. **One small core with plugin points**, not Hermes-style breadth.

## 4. At a glance

| Part | What it is |
|---|---|
| Channels | A direct channel with each agent, plus channels in a workspace, replicated at every member |
| **Workers** | Any supported CLI agent: job card with steps, tokens and cost, live view, steer, stop |
| **Advisors** | Bots with personality profiles that watch the project and talk about it |
| Capability agents | An agent with tools or connectors only one machine has; later, connectors on another member's computer |
| **Records** | Ideas, References, Commands, Memory |
| Projects | A status page kept current by agents; areas (folders a member mostly works on) given to every job as rules |
| Commands | Saved prompts pinned as tiles, with `{project}` and `{user}` variables |
| Quota | Per agent and per account, `/status` |
| Logins | Per-CLI login state, a "sign in again" button that opens the CLI's own login, several accounts per CLI |
| Phone | A companion over Tailscale, with a key per phone |
| Updates | Installers built by CI, updates from GitHub Releases |
| Left out | Driving a model's web app headless (terms of service); a research tab of its own (web research comes through connectors) |

## 5. The product

### 5.1 First run (launcher)

1. Language (Turkish or English) and theme.
2. Your name and avatar.
3. Data folder: the default under the user's app data, changeable.
4. Agents found on this PC: each supported CLI with version and login state, a "sign in" button that opens the
   CLI's own login in a console, and an API-key option. Nothing installed: links and one-line install commands.
5. Optional: advisor provider keys (free-tier picks first: Groq, NVIDIA NIM, Gemini free tier), voice, Tailscale.
6. A first workspace with a general channel and a direct channel per agent; a short tour.

### 5.2 Layout

Discord-like, three columns plus a rail:

- **Rail:** workspaces (each with its icon), a new-workspace button, then the friends button and the conversations
  with friends as round avatars (5.20), the shortcuts panel.
- **Sidebar:** workspace name, storage and network state, search / command palette (`Ctrl K`), channels, **Board**
  (Tasks, Goals), **Records** (Ideas, References, Commands, Memory), "needs attention" inbox, own card
  (mic, settings).
- **Center:** the channel (messages, job cards, goal strip, typing), or the board, a record, a job's live view.
- **Right, the people panel:** invite code, **workers** (CLI agents, with state), **advisors** (with profile chip and
  today's budget), **members** (with role and presence), quota of your own agents.
- Phone: the same UI in its narrow layout (bottom tabs), from the desktop app over Tailscale.
- **The shell adapts to its room** (2026-11-11). The crew panel stands beside the page only in a wide window (from
  1180 px); below that, or when the person narrows it, it is a **strip** of avatars (who is here, a turning ring on
  a working agent, a still one in the warning color on one that waits for approval, the quota as a small ring) and
  the whole panel opens over the page from it. The live view does the same in a narrow window. The channel list
  hides and comes back (`Ctrl B`, a button on the rail; `Ctrl Shift B` for the crew panel). Pages lay themselves
  out by their own width, not the window's (container queries on the middle column): the board keeps readable
  columns and scrolls sideways one column at a time, records put the list above the record, the overview goes to
  one column. The first window is 1440 × 900 where the screen has the room.

### 5.3 Workers (CLI agents)

- An agent = a CLI kind + an owner + a machine + a folder + a mode + connectors + who may call it.
- **The folder does not have to be picked** (2026-11-11): an agent added without one works in this computer's
  default folder, which is a setting (Settings → General) and the desktop until it is set (as the system reports
  it, so a desktop moved to OneDrive is found). New agents stay read-only, so the default is safe to take.
- **Job card:** agent, CLI, mode, state, steps (read, edit with +/− lines, command, test), tokens (new / cache /
  output), cost when known, buttons: live view, steer, stop. Ends with a short summary message.
- **One state model for every CLI:** idle, running, **needs attention** (waiting on a permission, a question or plan
  approval), done, failed, stopped. Needs-attention items get a sidebar inbox, inline approve/deny, and a push to
  the phone (Antigravity's best idea).
- **Steering:** a message sent to a running job is queued and delivered at the next safe break (Claude Code takes it
  mid-turn; Codex through its app server later; others get it as the next turn). Written on a finished job's card,
  it goes on in that job's conversation as a new job (4.31).
- **Autonomy ladder**, the same three words everywhere: *Read*, *Edit*, *Full* (warned).
  Mapped per CLI (Claude Code `plan` / `acceptEdits` / `bypassPermissions`; Codex `read-only` / `workspace-write` /
  `danger-full-access`; Gemini/agy `plan` / `auto_edit` / `yolo`). Command allow/deny lists where the CLI has them;
  deny wins.
- **Worktrees:** a job can run in its own git worktree, with a merge-back check before it closes.
- **What a job changed, and undo** (2026-11-11): where the agent's folder is a git repository, the folder is
  remembered before the job's first step and after its end; the card lists the files with their lines, shows a
  file's diff, and takes a file or the whole job back to what it was before. A file someone worked on after the
  job is left as it is. Other members see the list; the diff and the undo are the owner's, on the owner's
  computer.
- **Context given to every job:** who asked, the channel's recent messages (marked untrusted), referenced records,
  the workspace memory snapshot, area rules, the goal state. Shown on the card as "what was given".
- **Rumpus's own MCP server** for the agents it runs: search history and records, read references (images), read
  and update board cards and goal steps, post progress. This is how agents keep `/todo` and `/goal` current.

### 5.4 Advisors

- A profile = name, avatar, personality, provider + model, channels it lives in, cadence, daily token budget, its
  own memory space, what it may read.
- Personalities: **Critical**, **Blunt**, **Positive** to start, plus custom (a prompt template). Honest
  takes over praise.
- Continuous chatter: they react to activity (a commit, a finished job, a new idea, a goal step) and drop in on
  their own now and then; they answer people and each other. Limits: daily budget per bot, at most a few bot turns
  in a row before a person speaks, quiet hours, small talk only in chosen channels.
- They read through read-only tools on the owner's machine: git log and diffs, file read and search in the project
  folder, the board, the goal, recent messages. **They never write code and never start jobs**; a suggested job
  appears as a card with "Run as job".
- Run on the member who added them, with that member's keys. Spend per bot is visible.

### 5.5 Commands

| Command | Does |
|---|---|
| `/todo <text> [@who]` | A board card; assigned to an agent it becomes a job on one click |
| `/goal <goal> [@agent]` | Goal mode: plan, approval, step by step with a report each step, until done, the budget ends, or someone stops it |
| `/council [topic]` | Advisors discuss a topic in turn and end with a short summary |
| `/race <task>` | The same task for several agents at once, each in its own worktree; one result is kept (5.18) |
| `/remember <fact>` | Add to personal or workspace memory |
| `/summary [period]` | Summary of a channel |
| `/status` | Every agent's account, login and quota on every machine |
| `/new-session` | In an agent's own channel: the agent leaves the conversation and starts the next one fresh |
| `/<saved command>` | A saved prompt with variables |

Every command also has a Turkish name (`packages/protocol/src/commands.ts`, 2026-11-12). The app offers
the name of its language and writes it into the messages it posts for a command; each command answers to all of its
names whatever the language, so members who use different languages can read and type each other's commands.

**Goal mode:** the person sets the goal, the agent, an optional budget (steps, time, tokens) and a done check
(e.g. a test command). The agent first writes a plan; the person approves it, with comments on any line
(comments travel as structured data, "proceed with 2 comments"). Then: step, report, check, next step. Advisors
comment per step. Each step continues the person's goal, so it does not break principle 3. Reference: Qwen Code's
native `/goal`.

### 5.6 Records

- **Ideas**: title, body, tags, status, an advisor's notes section.
- **References**: images and screenshots with notes and tags; attach to a message or a job.
- **Commands**: saved prompts with variables, pinnable as tiles.
- **Memory**: see 5.7.
- Anything in chat can be saved with a hover button; any record can be shared back into a channel or attached to a
  job. Optional later: mirror records as plain files in the project repo.

### 5.7 Memory and context

Learned from Hermes: small, bounded, human-editable memory beats a big opaque store.

- **Personal** (private, on your own PC): a profile and notes, a few hundred tokens each, Markdown, editable.
- **Workspace** (shared): decisions, conventions, glossary; Editors edit; bounded.
- **Per advisor**: each bot's own notes, never shared with other bots.
- **History**: full-text search (SQLite FTS5) over messages, jobs and records, offered to agents as a tool.
- Writes come as suggestions with their source (which chat, which date), are scanned for injection, and show in
  Memory with edit and delete. A "what was recalled" line on each job card.
- Upkeep (summaries, suggestions) runs on a cheap model from the person's providers.

### 5.8 Voice

- **Dictation** into the composer, **read aloud** of job summaries and advisor messages, and a **voice mode** for
  talking to an agent (speech → message → job → spoken summary).
- Push to talk: `Ctrl Space` inside Rumpus, toggle by default (Electron only sees key presses), plus the mic
  button. From anywhere: the quick-entry window (`Ctrl Alt Space`) with the same mic. `Ctrl Space` is never
  registered globally, because editors use it for completion.
- Local by default, downloaded on first use: whisper.cpp sidecar with the multilingual `small` model; Piper with a
  Turkish voice. Silero VAD (2 MB) ships with the app for auto-stop, silence trimming and barge-in.
- Cloud options: Groq Whisper, OpenAI, ElevenLabs. **Bring your own:** any OpenAI-compatible audio server, or a
  command template (`{input_path}`, `{output_path}`) for anything else (Hermes' pattern).
- No wake word and no full-duplex voice in v1.

### 5.9 Connector store

- **Catalog:** a curated list (~30 entries, "Verified by Rumpus") published as an open, signed static index that
  anyone can mirror or self-host; each entry points at an official MCP Registry entry. Live registry search below
  it, marked "community, unreviewed". A workspace can keep its own allowlist and recommended set.
- **One click per kind:** remote without auth (add); remote with OAuth (system browser, a one-shot loopback callback
  that checks Host, state, duplicate parameters and Referer; PKCE; Client ID Metadata Document, dynamic registration
  as fallback); remote with an API key (one field); MCPB bundle (the public format, imported as-is: download,
  signature and publisher shown, settings form from its `user_config`); `npx` / `uvx` packages (runtime check,
  pinned download offered). Every flow ends with a test (`initialize` + `tools/list`).
- **Install pipeline** (Claude Desktop's, which is sound): stage, verify signature and hash, confirm (publisher,
  compatibility, the folders and network it asks for), blocklist check, atomic move, install record (source,
  version, hash) re-checked at startup; settings kept across updates; an env deny list when spawning servers.
- **Tool policy per tool**, four values: allow, ask every time, ask once per job, blocked. A team-visible log of
  tool decisions.
- **Rumpus MCP gateway.** Headless CLIs cannot ask the person anything, so connectors do not go to the CLIs
  directly: Rumpus runs or connects every connector itself and gives each job one local HTTP MCP endpoint with a
  per-job token that exposes only that agent's connectors. "Ask" becomes a needs-attention approval on the job
  card; secrets never leave Rumpus; one audit point. The same endpoint serves Rumpus's own tools (5.3). For a CLI
  without HTTP MCP support, Rumpus writes a per-run config instead (Claude Code `--mcp-config --strict-mcp-config`,
  Codex a temporary `CODEX_HOME`, Gemini a per-run settings dir).
- **Secrets** in Electron `safeStorage` (DPAPI, libsecret, KWallet), in the main process only; the UI sees masked
  values. Never a plaintext fallback: without an OS secret store, an encrypted file behind an app passphrase.
- Connectors belong to a member's machine (principle 2). Node bundles run in an Electron utility process; Python
  ones through a downloaded `uv`.

### 5.10 Keyboard shortcuts

Rebindable, with a conflict checker, rollback when a global shortcut cannot be registered, the GlobalShortcuts
portal on Wayland, and one searchable panel (`Ctrl /`). Defaults:

| Keys | Action |
|---|---|
| `Ctrl Alt Space` (global) | The island (quick entry, 2026-11-16): a see-through layer over the screen the pointer is on, with a floating text box to message or task an agent from anywhere, in any workspace (choosing one there opens it in the app too, since the island hears the open workspace's agents); above it runs a short conversation (2026-11-16): this person's messages on the right, and on the left one card per job of their agents that keeps the place it began in, shows the line being written while it works (graphite) and turns into the answer (the accent) when it ends; the earlier text it wrote folds into a note list. A message that went into a job already running gets that job's answer below it. The feed is as tall as what it holds up to a cap, then scrolls and keeps to its newest line unless scrolled up, when a button says newer lines are there (never tool calls, commands or code blocks). Clicks pass through except over the box and the bubbles; it stays up when another window takes focus, the key again or Esc puts it away. The title bar names the key |
| `Ctrl K` | Search and command palette |
| `Ctrl F` | Search messages (5.29) |
| `Ctrl Space` | Push to talk (inside Rumpus, toggle) |
| `Alt ↑ / ↓` | Previous / next channel |
| `Ctrl Shift ↑ / ↓` | Previous / next item that needs attention |
| `Ctrl .` | Stop the focused job |
| `Ctrl Shift S` | Steer the focused job |
| `Ctrl Shift M` | Mute advisors in this channel |
| `Ctrl ,` | Settings |
| `↑` in an empty composer | Edit your last message |

### 5.11 Team

- **Invite:** an Admin makes a code or link with a role, an expiry (default 24 h) and one use; the joiner asks, an
  Admin approves ("Ada wants to join as Editor"). Codes carry ≥128 bits.
- **Roles:**

| | Viewer | Editor | Admin |
|---|---|---|---|
| Read channels, jobs, records | ✓ | ✓ | ✓ |
| Post messages | ✓ | ✓ | ✓ |
| Give agents tasks (if the agent's owner allows) | — | ✓ | ✓ |
| Board, goals, records | read | edit | edit |
| Add own agents and advisors | — | ✓ | ✓ |
| Channels, invites, roles, removing members, workspace settings | — | — | ✓ |

- **Agent access,** set by its owner: who may call it (only me / named members / every Editor), the highest mode
  for others (default *Read*), "approve others' jobs first" (off by default), folders, connectors, time and token
  limits.
- Presence, typing, OS notifications, phone push for needs-attention, an activity feed.
- **A notification is about what is the person's own, and names who it is from** (2026-11-12; every bot was
  once announced as the same person's, whoever it belonged to). A job that waits for approval rings and notifies only on
  the computer its agent runs on, since only its owner can answer; it used to ring on every member's computer,
  and counted among their waiting jobs. The end of a job is told for this computer's agents and for jobs this
  person asked for (a job carries whose request it is, `by`). Another member's message is announced under the
  name the workspace knows the device by, not the one the message carries; another member's agent or advisor
  only when it names this person, and then with its owner ("Test (Deniz)"). A person's own agents and advisors
  never notify them as if someone else spoke.
- **Deleting asks first** (2026-11-16): a channel (Admins, from its header; the last one stays) and a workspace
  (Settings of the workspace, or a right-click on its icon in the rail; a turned-down join is deleted with a click)
  go only after a confirm dialog that says what is lost. Deleting a channel is an event every member receives.
  Deleting a team workspace is this computer's own act: it stops syncing and its folder is removed; the other
  members keep their copies, and coming back takes a new invite. The personal workspace cannot be deleted, and a
  conversation with a friend leaves with the friend (5.20).
- The three **permission levels** above are what the UI calls "Yetki" / "Permission" since 2026-11-12; "role"
  now means a workspace's own roles (5.19), which grant nothing.

### 5.12 Phone companion

The desktop app serves the UI to the person's own phone over Tailscale (`tailscale serve` for HTTPS so it installs
as an app), paired once with a QR, one token per phone (revoke one phone without the others). Everything runs on
the PC. Needs-attention pushes from day one.

### 5.13 Projects and git

A project = a git repo; each member points it at their own clone. Rumpus shows branch, changes, ahead/behind, and
offers pull/push; jobs can end with a commit (owner's choice). Advisors read commits and diffs. Areas (folders
a member mostly works on): every job gets them as a record, never a lock (a claim rule only slows people down); an
agent that changes someone else's area says so in its summary. The project's status page (where it stands,
milestones, next) is kept current by agents through Rumpus's tools.

### 5.14 Agent instructions (system prompts)

Every role ships with a default instruction template, and people can change them.

- **Roles with a default:** worker (who you are and for whom, where you run, language, no interactive prompts so
  ask in plain text and end the turn, the autonomy mode, area rules, what to do after the work: summary, board and
  goal updates, commit policy, how to treat channel context), advisor (one per personality: honesty over praise,
  length, when to stay silent, never offer to do work), goal step (plan, step, report format), `/council`
  moderator, memory upkeep, quick entry.
- **Layers,** assembled in this order for every job:
  1. Rumpus's core rules (untrusted context, only people start work, the owner's limits). Shown read-only, because
     Rumpus enforces them in code; the text only explains them to the model.
  2. The role's default template: editable, with "reset to default" and a diff against the default.
  3. Workspace instructions (Admins): team conventions, language, areas.
  4. The agent's or advisor's own instructions (its owner).
  5. The job's context pack (5.3).
- **Variables:** `{user}`, `{agent}`, `{workspace}`, `{channel}`, `{project}`, `{mode}`, `{language}`,
  `{members}`, `{areas}`, `{goal}`, `{date}`. A preview shows the exact text a sample job would receive.
- **Files, not database rows:** Markdown with frontmatter, with history and revert; export and import, and share
  as a workspace preset. When a release changes a default the person edited, Rumpus offers the new default as a
  merge instead of overwriting.
- **Personalities are presets:** Critical, Blunt and Positive are editable templates; duplicate one to make
  a new advisor.
- **Character presets for agents** (2026-11-11): twelve ready-made instruction lines an owner picks as chips in the
  agent form instead of writing them (thorough, quick, asks first, decides alone, few words, explains, light
  touch, test-minded, plans first, questions things, keeps notes, brings options). Opposites exclude each other
  (thorough/quick, asks first/decides alone, few words/explains), at most six per agent. The agent keeps the ids
  and the text comes from `packages/protocol/src/traits.ts` every time, so a better wording reaches every agent
  that picked it; they go into the prompt as part of the owner's layer (4), before the owner's own words, and
  specialists can carry them next to their playbook. Like every instruction text they are English and grant
  nothing.
- **Text never grants rights.** No instruction layer can widen an agent's mode, folders or connectors; those come
  only from the owner's settings (principle 2).
- Delivery per driver: Claude Code `--append-system-prompt` (or `--system-prompt` to replace);
  other CLIs through their equivalent, else the first message of the session.

### 5.15 Specialists

An agent for one kind of work (2026-11-10), done the same way every time.
A specialist is an agent with a `specialty`:

- **Role**: one line, shown next to its name and told to the other agents, so a worker knows whom to hand a part to.
- **Playbook**: how it works, step by step; its owner's Markdown, given with every job instead of the worker
  template.
- **Channel history**: it reads the channel's latest messages (0-200, whoever wrote them) before each job, so it
  knows what the people there are doing; search tools reach further back.
- **Fixed references**: reference records it gets with every job, next to the ones attached to the request.
- **Budget per job**: minutes and optionally tokens. At three quarters it is told to wrap up; past it the job is
  stopped (`over_budget`). Time spent waiting on a person's approval does not stop it.
- **A fresh session per job**: nothing carries over but the playbook and the lessons.
- **Lessons**: with `learn_lesson` it keeps one-line lessons for later jobs. A lesson from a job its owner asked
  for is kept at once; one from someone else's request, or one that looks like steering, waits for the owner.
  Lessons are part of the agent (shared with the workspace, bounded, the oldest lines go first) and its owner edits
  them.
- **RESULT line**: it can end with `RESULT {json}`, which is taken out of the chat, shown as a small table, and
  handed to whoever asked (`part_status` gives it to the agent that handed the part over).
- It never hands work on. Its mode, folder, access rules and connectors are an ordinary agent's (principle 2).

Templates (a start, copied into the agent): code reviewer, test writer, researcher, 3D modeler, interface
designer, documentation writer, security auditor, blank. A specialist's definition can be copied as text and
pasted into another person's gallery (without its folder, references and lessons).

### 5.16 Routines

A message a person asked to have posted for them at a set time on set days ("@test run the suite" every morning).
Shared with the workspace; only its owner changes or runs it, and only its owner's computer posts it, while the app
runs there (a missed time is caught up within an hour, an older one is let go). The message is the person's own, so
agents' access rules treat it as theirs. "Run now" posts it at once.

Agents see routines through Rumpus's tools (2026-11-17): `list_routines` for anyone; `save_routine` and
`delete_routine` only for an agent with full access, on its owner's computer, while it works on that person's own
message (not a routine's job, not a handed-over part), and only on that person's routines. So a routine an agent
sets is still the person's standing request, made on their word ("set my morning summary for 08:30").

### 5.17 Overview and unread

- **Overview**: what runs now (with the current step and budget), people and the agents on their computers,
  projects with their milestones, the latest finished jobs, today's numbers (jobs, tokens, cost, messages) with the
  last seven days, and the setup steps until they are done or hidden.
- **Unread**: each channel shows how many messages arrived since it was last open (kept on this computer) and
  whether one names the person (`@name`); members complete after `@`; a line marks where the new ones start.
- A person's messages in quick succession read as one run.

### 5.18 Races

One task given to two to four of a person's own agents at once (`/race`), each in a git worktree of
its own on a branch of its own, made from the commit the first agent's folder is on, so they cannot be in each
other's way and the main folder is not touched while they work. The card under the person's message shows them
side by side: what each is doing now, the order they finished in, time, tokens and cost, what each changed (with
every file's diff) and its answer. The person keeps one: its work is applied to the main folder as staged
changes, nothing is committed, and the worktrees go; or keeps none. The branches stay in the repository. It is
one request of one person to several agents, so it starts work as that person's message would (principle 3); an
agent's mode is its owner's as always (an agent on Read only writes what it would do).

### 5.19 Profiles, the look of a workspace, roles, invite cards

Asked by Kaan on 2026-11-12: more of Discord's feel, with what Discord sells in Nitro simply there.

- **Limits, counted.** What people name and write about themselves has a length (`LIMITS` in
  `packages/protocol/src/profile.ts`: a person's name 40, pronouns 24, status 60, the lines about them 190, a
  workspace's name 40 and description 240, a role's name 24, 24 roles per workspace and 6 per member, 2 MB per
  picture), and the field shows how much is used ("12 / 40"), warning near the end.
- **Profile** (Settings → Profile, with the card others see beside the form): name, pronouns, a status line, a
  few lines about the person, an avatar, a banner, the color the name is written in, and a two-color theme that
  draws the card's edge and, without a banner picture, the banner. Pictures may move (GIF, animated WebP): they
  stand still until pointed at, play in an open profile, and never play with reduced motion. A still picture is
  cut to its shape and made small before it is sent; one that moves goes as it is.
- **The profile card** opens from a person's avatar or name anywhere (a message, the members list, the strip,
  the person's own card under the channel list): banner, avatar with presence, the name in its color, status,
  permission level and roles, the lines about them. On their own card: Edit profile.
- **In a team workspace** a profile is the member's own word about themselves: `profile.saved`, written by their
  own device and refused from anyone else. People are shown as the workspace knows them now (name, color,
  picture), also on messages written under an earlier name. The name a member joined with is the fallback.
- **Pictures travel between members on request**: content-addressed in one store per computer (`<data>/faces`),
  named in events by the hash of their bytes, asked for from the owner first (`/v1/blob`, signed like the rest
  and answered only for pictures that workspace shows), and kept only when the bytes hash to the name, are the
  image type the name says and fit the limit.
- **An agent's picture** (Kaan, 2026-11-30): its owner gives it one from the agent's card (`agents.picture`,
  only on the owner's computer); it stands in for the line icon wherever the agent appears (messages, the crew
  and the strip, jobs, reports, races, the overview, the mention list). It is part of `agent.saved`, kept when the
  agent is saved again, cleaned where it is applied, and travels to members like a profile's picture.
- **The look of a workspace** (admins; the chevron next to its name opens it for everyone): name (a rename
  reaches every member's rail), a description under the name in the channel list, an icon in the rail, a banner
  over the channel list. `look.saved`.
- **Roles** in Discord's sense: a name and a color that admins give to members (`tag.saved`, `tagged.saved`;
  given from the member's profile card). They color the name where the person picked no color of their own,
  group the members list, and show on the card. **They grant nothing**: what a member may do is their
  permission level (5.11), enforced by certificates as before. Principle 2 and the role table are untouched.
- **An invite written in a message is a card**: the workspace's icon, name and description, how many members it
  has and how many are there now, and one button: Join (sends the request; an admin approves as always), Open
  when this computer already has the workspace, or why it cannot be used (used, no longer valid, the inviter's
  computer out of reach, with Try again). The inviter's app is asked about the invite when the card shows
  (`/v1/invite/peek`), answers only to whoever holds the code, and uses nothing up. A message that is only an
  invite shows only its card. Only people's messages get cards, never an agent's or an advisor's.

### 5.20 Friends

People added outside any workspace (asked by Kaan on 2026-11-12). No account and no server: a friend is another
person's computer, reached over Tailscale like a team member's.

- **A friend code** (`RUMPUSF1.…`) names a computer: its device, its public key, its name and its address. It is
  not a secret; it stands on the person's Friends page (5.31). Opening that page is what starts the app listening
  for others (as a team workspace does), and from then on it listens at every start.
- **A request** goes straight to the computer the code names, signed with the asker's key, and waits there for
  that person's answer; at most 20 wait at once. Accepting makes the conversation.
- **A conversation with a friend is a workspace of two**: started by the one who accepted, both certified as
  admins (the asker with the key their request proved), one channel, synced, signed and checked like every team
  workspace. So everything a workspace has works in it (agents, the board, records, profiles, the invite card),
  with no second transport or store to keep right. It stands under the friends button in the rail as a round
  avatar, not among the workspaces; nobody is invited into it.
- Removing a friend takes the conversation off this computer's lists and stops its sync; its folder stays on
  disk, and the other person is not told (their side simply stops hearing from this one).

### 5.21 Reports

Asked by Kaan on 2026-11-18: what routines and agents report should read as dated reports, not as chat. The same day
he chose a page over a kind of channel: the workspace has **one report feed** (a channel of the kind `reports`
under the fixed id `reports`, made by the first routine or agent that reports there, by an editor; two members
making it at once make one), and it is not in the channel list. The board's **Reports** page ("Raporlar", under
"Pano") shows it, with the number of unread reports beside its name. A routine is aimed at "Raporlar (Pano)" or at
a text channel.

- **Nobody types in a report channel** (`reports_only`). Routines post there (the person's standing request, as
  before), the agent mentioned answers there, and an agent posts reports of its own with `post_report` while it works
  on any job (title, Markdown body, images, decisions; at most three per job; a report is never read for mentions,
  so it never starts work). Advisors do not speak there.
- **Cards, not messages**: one card per job (the routine's message, the job, its answer) or per posted report,
  grouped by day, newest first. A card shows the agent, the routine or report mark, the time, the title (the
  report's own, else the answer's first heading, else the routine's text), a short summary, thumbnails, the job's
  state, time and tokens, and a short code (`#4F2A1C`, a hash of the message id, the same on every computer). The
  agent answering in a report channel is told its answer is a report card (start with a `# Title`, attach images).
- **A card opens the report** over the page: all its text, its images in a gallery and full size (arrows, Esc), what
  the agent wrote while working, the request, and the live view of its job.
- **Answering a report** ("Answer"): the agent's own channel opens with the report attached to the next message,
  as an object above the box (removable). The sent message carries a `Citation` (id, channel, title, date, agent;
  filled in by the core, not taken from the client) shown as a chip that opens the report again; the job it starts
  gets the report's text in a `<report>` block, as information, and its images as attachments.
- **Images on any answer**: `attach_image` puts an image file (PNG, JPEG, WebP or GIF by its own bytes, at most
  10 MB, an absolute path or one in the agent's folder) on the current job's answer, at most eight. They are blobs
  of the workspace, kept on the computer that made them; another member's app shows a placeholder until blobs of
  messages sync (below).
- **Decisions** ("Your decision"): a choice that is the person's (spending, publishing, a direction) is a question
  on the report, not a line in its text: `ask_decision` on the current job's answer, or `decisions` in
  `post_report` (at most six, each with up to five options). The report shows them in a box: each is answered with
  an option, with words of the person's own, or left to the agent ("Your decision"), and the answers go to the
  agent's own channel as the person's message with the report attached. Anything else is answered with "Answer".
  "Your decision" is the person's words to the agent, so the copy rules let `reports.said.*` use the second person.
- **Read and pinned**: a report is read once it is opened (or all at once, "All read"), and can be marked unread;
  a pin (green when on) keeps it above the days. The marks are this person's, on this computer (`report_marks`,
  not synced). Filters: all, unread, pinned, awaiting a decision; and by agent.
- **Bub's toast**: a report of this person's (their agent wrote it, or the job was theirs) plays a short chime and
  brings Bub over the lower right corner of the screen, in a see-through window that never takes the keyboard:
  floating a little, the report's title, agent, code and questions beside it; under the pointer it raises its hand.
  A click opens the report in the main window. Not while the Reports page is in front; not with notifications off.
- **Images in a team**: another member's app asks for a report's images (`/v1/image`, only images a message of the
  workspace carries, at most 10 MB, kept under the hash of their bytes), the computer of the agent that made them
  first; the page asks again once they arrive.
- **Efficiency**: on the Reports page and the overview, a dial like a battery's health: the share of the last seven
  days' jobs that were completed out of those that ended (done, failed, stopped), to two decimals, never rounded,
  with its state in words (Good, Fair, Poor).

**The overview's dashboard** (same day): tokens of the last seven days (the total, per day on hover, and where they
went: input, cache, output, each named beside its color), the efficiency dial with the jobs done, failed and
stopped, today's figures (jobs, tokens, cost, average time of an ended job, messages) and the agents by the tokens
their jobs used. One series per chart.

**What an agent writes while it works** (same day, Kaan): the text an agent writes before a tool call used to show
only in the live view and the island; it is now posted in the channel at once, as the agent's message (`during`:
the job's id), so the channel reads as if the agent typed there. The answer stays its own message (`jobId`); a job
that ends on a tool call, whose answer is the last note, takes the note back so it is not shown twice. Notes and the
answer read as one run. In the report feed they are part of the report's card (its "notes" in the report).

### 5.22 Background commands (2026-11-18, Kaan)

An agent that starts a long command in the background (a CI run, a build, a deploy) and says it will write when it
ends could not: its job ended with the turn, the CLI's own turn on the command's end came with no job to belong to
and Rumpus dropped it, and the idle session was closed after 20 minutes with the command in it.

- **The CLI does the waking.** Claude Code in stream-json mode keeps its background commands while the process
  lives (`background_tasks_changed`), and when one ends it takes a turn on it by itself (`task_notification`, then
  a normal turn). The driver reports the count (`tasks`) and the turn that came with no message (`wake`); any
  turn event while no turn runs counts as one too.
- **The session stays.** While commands run, an idle session is kept for up to three hours instead of 20 minutes,
  and a specialist's or a part's session (closed when its job ends) is closed only after the last one.
- **A job goes on.** A wake opens a new job on the same request (`requestId`, `by`), with a "woke" step that carries
  the command's summary; its notes and answer go into the channel like any job's, so the agent writes there with
  nobody writing to it. One request may wake its agent `MAX_WAKES` (8) times; past that the session stops, so an
  agent cannot keep itself going with commands that wake it.
- **The card says so.** A finished job whose commands still run shows how many, with a button that stops them (the
  session stops; its conversation stays). The count is the owner's display only: it is not published to the team,
  and it is cleared when the app opens again (the commands ended with it).
- The Codex driver reports none for now: only Claude Code's turns of its own are read.

### 5.23 Reminders of what waits on a person (2026-11-18, Kaan; once only since 2026-11-23)

Agents ask for approvals and leave questions in their reports, and the person is often away from the screen. An
agent whose setting is on taps them on the shoulder once, like a colleague would.

- **What waits.** A job of the agent's that waits for an approval (one asked while it works, or the go-ahead before
  it starts), and an answer or report of the last week with questions (`decisions`) nobody answered: no person's
  message cites it and, outside the reports, nobody wrote in its channel after it. Also a question an agent asks in
  the text of its answer: its last word in a channel in the last two days ends with a question, or says something
  waits on the person ("your call"), and nobody wrote there after it nor cites it (`askedIn`, `store.lastAnswers`).
  In a team only this computer's own agents remind, and only of what is this person's.
- **How.** Fifteen minutes after something started to wait, the agent writes one line where it waits, after
  showing that it types for a few seconds: in the channel the approval or question was asked in, in its own channel
  for a report's question. The person's computer shows a notification of it. What it was about is not reminded of
  again; something new that starts to wait gets its own line. A line every few minutes, as at first, was too many
  (Kaan, 2026-11-23). Nothing is written in quiet hours (Settings, 23:00 to 08:00 by default).
- **The line** is put together from pieces in `packages/core/src/nudges.ts`, in the person's language: no model
  call, no tokens. No exclamation marks and no emoji; it speaks as the agent, never as the app.
- **The button** under the line marks it seen. Answering first, in the agent's channel or where something of its
  waits, naming it, or citing its message (`Nudger.answered`), means no line is written.
- **The setting.** "Reminds of waiting work" in the agent's settings, off by default (2026-11-23).
- Reminders are not part of the conversation: they never reach the agent as channel context. Whether a button was
  pressed is a mark of the computer it is for, not a logged change; other members do not see reminders at all.

### 5.24 Going on from the box (2026-11-19, Kaan)

- **Why.** An agent with a fresh session per job (Felix, Nora) paid the whole start (some 12k tokens) for every
  message, as if a new CLI window opened each time. Going on in a job's conversation was a button and a field of
  its own on the card.
- **What.** By default the channel's box points at its latest card of an agent of this computer's: a green outline
  round the box, the card marked, and a line above the box ("Go on with Felix", the request) that scrolls to it. A
  message sent from there goes on in that job's conversation (`messages.send` with `follow`; a running job is
  steered), without naming the agent. A message that names only other agents is theirs. × above the box sends the
  next message to a new session; the next card points the box at itself again. The card's "Go on" points the box
  at an older card.
- Not for another member's agent (it runs on their computer) nor a handed-over part (its conversation ends with it).

### 5.25 Tools (2026-12-03, Kaan)

- **Why.** Fabrika's `@gemini` answers in the chat by itself: the app types the prompt into a hidden browser tab,
  waits for the picture and posts it as Gemini. In Rumpus only agents could post pictures, so the same thing needed a
  Claude (or a Haiku specialist) in the middle, spending quota on carrying a prompt. Kaan wants such bridges and
  pipelines added quickly, as their own kind of member: **Tools** ("Araçlar"), next to agents, specialists and
  advisors.
- **What a tool is.** A program on this computer with a name and a handle. A message that mentions it (`@gemini
  draw …`) runs it and its answer (text and images) is posted in the channel under the tool's name. No model call,
  no CLI, no tokens: Rumpus only starts the program and carries its input and output. Rumpus never signs in to
  anything for it; whatever the program uses (a browser profile, an API key in its own folder) is the program's.
- **Contract.** Rumpus starts `command` with `args` (no shell, the tool's folder as working directory, the same
  environment rules as local connectors), one run per request, and writes one JSON line to its stdin:
  `{v: 1, text, images: [absolute paths of the message's pictures], channel: {id, name}, from: {name}, thread}`
  (`text` without the mention; `thread` the channel id, for tools that keep a conversation going). The program may
  print `{"progress": "…"}` lines (shown on the tool's card) and ends with one line `{"text": "…", "images":
  [absolute paths]}` or `{"error": "…"}`. A non-zero exit or no final line is an error, shown in one line. Images are
  copied into the blob store (size and type limits as for `attach_image`). Per tool: a timeout (default 10 minutes,
  then the process tree is stopped), one run at a time (later requests queue), a stop button on its card.
- **Adding one quickly.** Tools → New tool: name, handle, icon, command, arguments, folder, timeout. Or pick a folder
  that has a `rumpus-tool.json` manifest (the same fields, paths relative to it) and the form is filled from it. Or
  paste a shared tool (Share copies the definition as text, as specialists do).
- **Pipelines.** A tool can instead be a list of steps, each another tool with a text template (`{text}`, the
  previous step's text): the images of one step go in as the next step's pictures, the last step's answer is posted.
  Every step shows on the card. Steps are fixed in the definition; a tool's answer never mentions-starts another tool.
- **Agents use them too.** The workspace MCP gets `use_tool(handle, text, images?)`, which runs the tool for the
  agent's current job and returns its text and image paths (to look at, or `attach_image`). Only for tools of this
  computer, only inside a job a person started (the job's own rules apply), never from a handed-over part.
- **Who may run one.** Tools run only on their owner's computer. The owner's own messages run them; another
  member's message waits for the owner's approval like a connector tool on `ask` (per tool: ask, or allow for
  members). A bot's or an advisor's message never runs a tool.
- **Where.** A "Tools" group in the crew panel and in Settings (the list, the form, the last runs with their
  errors). A tool's message carries a small "tool" chip.
- **Tests.** `e2e/tools.mjs` with a fake tool (a node script that answers with text and a generated PNG, one that
  fails, one that never ends): mention, queue, timeout and stop, an image in and out, a pipeline of two, `use_tool`
  from a fake-claude job, another member's request waiting for approval.

### 5.26 Members that only talk (2026-12-07, Kaan)

Kaan wanted a tutor to chat with in short turns, on free keys first and on the Claude login if those do not
satisfy, which reads files and the web when asked and never does work. Two ways, kept apart on purpose: advisors
speak on their own and workers start only from a person's message (principle 3), so they are not merged.

- **A worker that only talks** (`talk` on the agent, Claude Code only): Rumpus's short prompt (`TALK_TEMPLATE`, the
  agent's character and its owner's words; no workspace instructions, memory, project or roster) replaces Claude
  Code's own with `--system-prompt`; `--setting-sources ""` loads no settings files (so no CLAUDE.md, hooks or
  plugins of the login), `--disable-slash-commands`, no Rumpus MCP, and only `Read, Grep, Glob, WebSearch,
  WebFetch`, allowed without asking. Its mode is always read. A turn is ~4-5k tokens of context (measured on
  Haiku, ~$0.001), against a worker's tens of thousands. Switching `talk` starts new conversations: Claude Code
  keeps a conversation's first system prompt on every resume.
- **An advisor that reads the web** (`web` on the advisor): `read_page` (public addresses only: the name is
  resolved and every address must be public, at every redirect; no loopback, private, link-local, Tailscale or
  multicast ranges; text only, 2 MB read, 8000 characters kept) and, when Settings → Providers has a SearXNG
  address (`webSearch`, https or a local/Tailscale http address), `web_search` (top 6 results). Without a folder
  it still gets these. Keyless public search (DuckDuckGo's HTML pages) answers bots with a captcha, so search is
  the person's own SearXNG.
- **Tests.** `packages/core/test/talk.test.ts` (the CLI arguments, the prompt, saving, the session it opens),
  `packages/core/test/web.test.ts` (public addresses, redirects to private ones, page text, SearXNG results, an
  advisor without a folder reading a page).
### 5.27 An advisor that answers in its channel (2026-12-07, Kaan)

Kaan wanted to chat with the tutor advisor like with a person, in a channel of its own, without writing @ every time.
A worker already works that way in its own channel; an advisor did not.

- **`answers` on the advisor**, only with channels picked (with none it would speak in every channel; the core drops
  the flag then, the dialog keeps the switch off). In those channels a person's message without any @ gets a turn
  of kind `direct`: asked, so it answers even in quiet hours and after a run of bot turns, like a mention.
- A message that @s anyone is left to the normal rules: the mentioned answer, this advisor stays quiet unless it is
  one of them. Messages from agents and advisors never trigger it, so it cannot loop with another bot.
- Several advisors set to answer in one channel all answer; one per channel is the intended use. Its unasked
  chatter is separate and can stay Off.
- **Test.** `packages/core/test/advisors.test.ts` ("answers every person in its channels...").

### 5.28 Agent cards and the agent's own shape (2026-12-17, Kaan)

Kaan wanted agents as customizable as SillyTavern's characters, and shareable. He also had not found that the
shared worker template (the line that made every turn end with a summary) was editable: what exists has to be
findable where people look. Spec: `docs/specs/2026-12-17-agent-cards.md`.

- **New fields on an agent**, text only, owner-only like its instructions: `summary` (`always` / `work` /
  `never`; missing is `work`), filled into the worker template's `{summary}` line (`SUMMARY_TEXT`); `template`
  (its own layer 2, used instead of the workspace's); `examples` (sample replies, in the owner's layer as tone);
  `greeting` (posted once as the agent's message when its own channel is made: no job, no quota); `lore` (the
  knowledge book: up to 64 entries of keys and a note).
- **The knowledge book goes into the turn, not the system prompt** (`lorePrompt`, `<knowledge>` block): a key
  matches at the start of a word in the request or the 4 latest messages sent with it, folding case the Turkish way
  (I, İ, ı, i). At most 4 entries and 6000 characters a turn. Nothing is sent when nothing matches.
- **Agent cards** (`packages/protocol/src/cards.ts`): `{"rumpus": "agent-card", "v": 1}` with name, handle, a
  note, traits, instructions, summary, template, greeting, examples, lore and a picture. Export writes a PNG (the
  agent's picture with `rumpus` and SillyTavern `chara` text chunks, so it opens in both) or JSON; main's
  `shell.saveFile` asks where. Import reads Rumpus cards and SillyTavern v1/v2/v3 cards (JSON, or PNG `ccv3` /
  `chara` chunks; `{{char}}` becomes the name, `{{user}}` becomes `{user}`, the character book becomes lore). A
  card never carries a folder, a mode, access, an account or connectors: an imported agent starts read-only and
  owner-only, and the card only fills the form until the person saves (principles 2 and 4).
- **The agent form in tabs:** Identity, Character, Knowledge, Working; the Working tab links to Settings →
  Instructions and shows the exact saved prompt.
- **Tests.** `packages/core/test/cards.test.ts` (round trips, SillyTavern v2 PNG and v3/v1 JSON, limits, rights
  dropped, matching), `packages/core/test/customize.test.ts` (summary styles, an old edited template, own template,
  examples, the greeting, knowledge in a turn only when called up); `e2e/layout.mjs` (tabs, a note, the summary).


### 5.29 Message search (2026-12-22, Kaan)

Kaan asked for Discord's search.

- **Where.** A field in the channel's header and `Ctrl F` open a panel in the crew panel's place (over the page in a
  narrow window, the whole page on a phone). The whole workspace is searched; "Search here" is the first suggestion.
- **The line** (`packages/protocol/src/search.ts`): words, "quoted phrases" and `from:` `in:` `has:` `before:` `after:`
  `on:`, with their Turkish names in either UI language. A finished filter becomes a chip; one whose value names
  nothing is said so and not applied. Several authors, channels or kinds match any of them; different filters all hold.
- **`has:`** image (an agent's, or a reference with a picture), link, file (a `file:` link or a Windows path), code.
- **The core** (`messages.find`, `packages/core/src/search.ts`): bound parameters only, a page and the total. Left out:
  deleted channels, and reminders (5.23) meant for someone else. `messages.search` stays for the palette and agents.
- **The Turkish I.** The full-text tokenizer keeps `ı` apart from `i`, so the index holds it as `i`, like the words
  asked for. A database from before is reindexed once when it opens (`meta.fts`).
- **Opening a result** older than the loaded messages shows the part of the channel around it (`messages.list` with
  `around`), with buttons for older and newer ones and a way back to the newest.
- **Tests.** `packages/protocol/test/search.test.ts`, `packages/core/test/search.test.ts`, `e2e/search.mjs`.

### 5.30 Cards and the look of every workspace (2026-12-22, Kaan)

Kaan found the cards opened from the crew panel careless, the picture button above all, and wanted Discord's server menu.

- **One card for people, agents and advisors** (`people/ProfileCard.tsx`): banner, face, name, what is going on now (a
  button to the job), quiet facts, quota or budget, and a foot with one main action and the rest as icons. The foot
  stays in sight while the middle scrolls. An agent has no banner: its picture's colors stand there, blurred.
- **A picture is changed where it is shown**: a pencil over it on hover or focus. With a picture there it asks change
  or remove, without one it opens the file window. There is no separate picture button on a card.
- Opened with the keyboard, a card takes the focus and gives it back; a menu over it takes the first Escape.
- **Channel names have one check** (`channelNameProblem` in `packages/protocol/src/profile.ts`), used by the field while
  a name is typed and by the core when it is saved. The field turns red (`--error`) with the reason under it.
- **The rail's menu** (`shell/workspaceMenu.ts`) works on any workspace, open or not: `workspace.look` and
  `workspace.picture` take an `id`. Rights are the same as before; the core checks them, the menu only hides lines.
- **The personal workspace has a look too**: `look.saved` in its own log, which never leaves the computer, with its name
  and icon also in `workspaces.json` for the rail. It has no roles, members or invites.
- **Muting** is this person's (`mutedWorkspaces` in the settings): no sounds, notifications, toasts, phone messages or
  mark in the rail. An approval that waits is still told, since work stands still without it.
- Left out: notification levels per channel, timed muting, ordering and folders in the rail, a status set from the menu.

### 5.31 The friends page, presence, and friends on other networks (2026-12-22, Kaan)

- **The page** (a view, from the friends button on the rail): Online, All, Pending, Add a friend; the direct
  conversations stand in the channel list's place, and from 1180 px "Active now" in the crew's.
- **Presence** is a setting (`presence`): online, working, busy, do not disturb, invisible. It travels as a passing
  note with every sync and at once when it changes (`/v1/live`), signed like the rest, never stored in a workspace,
  checked by `cleanPresenceNote`. Invisible is told as `offline`; an older app ignores the note and goes on showing
  whoever it reaches as online. Each mark has a shape of its own.
- **Activity** goes to friends only, as two numbers: how many agents work and since when (`shareActivity`). No task,
  project, channel or workspace name.
- **What is remembered of a friend** (`<app>/friends-seen.json`, never sent): last time online, and the Tailscale
  networks they were reached on with their address there. Their profile is in the conversation's own log.
- **Connect**: online means both are on one tailnet. For an unreached friend last met on another one, the person can
  switch this computer to its saved account (`tailscale switch`), after a question that names the network and what
  drops. Never without a click, never from a phone (it comes in over that network). The network left is kept for the
  way back.
- After any change of the Tailscale address the app listens on the new one and tells its workspaces. Two friends who
  both moved to a network where they never met cannot find each other until they meet on a known one.

### 5.32 Files and the depot (2026-12-25, Kaan)

Files of any kind go with a message or straight into the workspace's depot, and are opened and downloaded on every
member's computer and paired phone. Spec and decisions: `docs/specs/2026-12-25-files.md`.

- A file is always part of a message (`Message.files`); one added on the depot page is a message in `FILES_CHANNEL`, which
  no channel stands behind. There is no new event type, because apps before this version refuse events they do not know
  and their sync would stall.
- A file that already lies on this computer is not copied: its place is noted, and the message says so when it was moved
  or changed (2026-12-30, Kaan: copies filled the disk two or three times over). Only files in the system's temporary
  folder are copied. The depot's page is a list of names with their places.
- Other bytes (pasted, from a phone, from members) stand in a folder the person picks, one per workspace, under the
  files' own names (`core/src/files.ts`); they come from members in 2 MB pieces over the peer API, checked against the SHA-256 (`core/src/depot.ts`).
- The page shows a file through a ticket: a random address for one file of one message, good for an hour, checked on
  every request. The desktop window gets it from a loopback server, a phone from the phone server.
- A phone watches a video's small copy (540 pixels, about 1 Mbit/s) and sees a still picture of it (2026-12-30, Kaan): a
  phone behind a Tailscale relay cannot stream an editor's 20 Mbit/s. ffmpeg makes both when the computer has it
  (`core/src/previews.ts`), one at a time, kept in the workspace's `previews` up to 500 MB; without it the file is sent.
- Removing takes a file off the list and ends its downloads; no disk copy is ever deleted.
- Not yet: a preview of Office and 3D files, and deleting old copies from the folder in the app.

### 6.1 Stack

- **Electron** (latest stable at the start, pinned), **TypeScript strict**, electron-vite.
- **Renderer:** React 19, **Motion** (motion.dev) for animation, CSS variables + CSS Modules from our own design
  tokens, React Aria (or Radix) primitives for accessibility, Zustand for state, i18next (tr, en).
- **Core:** Node in an Electron `utilityProcess`: better-sqlite3 (FTS5), `ws`, `@noble/curves` + `@noble/ciphers`
  (Ed25519, X25519, XChaCha20-Poly1305), zod schemas, cross-spawn + tree kill for CLIs.
- **Tests:** Vitest, Playwright for Electron, a fake CLI agent that replays recorded event streams.
- **Build:** pnpm workspaces, Biome, electron-builder (NSIS for Windows, AppImage + deb for Linux), electron-updater
  on GitHub Releases, code signing through SignPath's free open-source program (to apply for).

### 6.2 Processes

```
Electron main: windows, tray, global shortcuts, deep links, safeStorage, updates
  └ core (utilityProcess): workspace store and sync, jobs and agent drivers, advisors,
  │                         connectors and the MCP gateway, voice sidecars, local HTTP/WS API
  └ renderer: UI only, talks to core over a typed message port
phone / other members ──(Tailscale)──► core's API
```

The renderer, the phone and other members' apps all use one API (events in, commands out), so live view,
reconnects and the phone come for free.

### 6.3 Repo layout

```
apps/desktop        Electron main, preload, renderer entry
packages/protocol   event and command types, zod schemas, versions
packages/core       store, sync, roles and certificates, jobs, scheduler
packages/agents     AgentDriver interface; claude-code, codex, opencode, acp, gemini/agy drivers
packages/providers  LLM clients (OpenAI-compatible, Anthropic, Gemini) and presets
packages/voice      STT/TTS engines, sidecar manager
packages/connectors store, registry, OAuth, MCPB, MCP gateway (with Rumpus's own tools), per-CLI config writers
packages/ui         design tokens, components, motion presets
docs/               PLAN.md stays at the root; research, ADRs
```

The v0.1 Python code is tagged `v0.1.0` and removed from `main` when the skeleton lands; its tests
become TypeScript test cases for the same security rules.

### 6.4 Data

- Per workspace, one SQLite file: an **append-only event log** (message posted/edited/deleted, job created/step/
  ended, card, goal, record, member, channel, certificate events), each event signed by the author's device key and
  ordered by a hybrid logical clock, plus tables built from it and an FTS5
  index.
- Images and files are content-addressed blobs, fetched when needed.
- A job's full transcript stays on the machine that ran it; the log keeps its steps and summary; live view streams
  the rest on request.
- Personal memory and secrets never enter the workspace log.

### 6.5 Sync and networking

- **Peers only, no server.** Every member keeps the whole workspace. Online peers sync directly over Tailscale
  (each app listens on its Tailscale address); whenever any two members are online they catch up, and a third
  member passes on what the other two missed. Nobody is "the server", so a closed PC only means its own agents are
  offline. Rumpus never runs or depends on a relay or hosted service.
- A member who wants the workspace always reachable can leave Rumpus running in the tray on an always-on machine;
  it is just another peer. Closing the window leaves the app in the tray by default (4.29), so a computer that is
  on keeps syncing. For a machine without a desktop there is the **keeper** (`apps/keeper`, 4.29): the core
  without a window or agents, joined with an invite like a person (Viewer is enough) and approved by an admin. It
  is a member on a member's own machine, not a relay: it sees what its certificate allows, and every event it
  passes on is checked against its author's signature by whoever takes it.
- Tailscale is detected and guided: not installed (winget / download), signed out, wrong tailnet.
  Joining a workspace means being in the same tailnet, or the inviter sharing their device with the joiner
  (Tailscale node sharing); the invite screen walks through both.
- **Roles are certificates:** the workspace has an admin key; each device has a key pair; an Admin signs a
  membership certificate (device, role, expiry ~30 days, silently renewed). Peers check certificates on every event
  and refuse actions above the role. Removal = a signed revocation plus key rotation.
- Not v1: an embedded Tailscale (tsnet sidecar), iroh, WebRTC.

### 6.6 Agent drivers

One `AgentDriver` interface: detect, auth status (no tokens spent), start, send, steer, interrupt, stop, quota, and
normalized events (text, tool call, tool result, usage, needs-attention, end), plus a capability map the UI reads
to hide what a CLI cannot do.

| Driver | v1 | Notes |
|---|---|---|
| Claude Code | yes | stream-json in and out, mid-turn steering, interrupt, `rate_limit_event` quota windows, `--mcp-config --strict-mcp-config`, `claude auth status --json` |
| Codex | yes | `codex exec --json`, resume, sandbox modes, temporary `CODEX_HOME` for connectors; app-server driver later for steering |
| OpenCode | yes | `run --format json`, `OPENCODE_CONFIG_CONTENT`, `OPENCODE_PERMISSION` |
| Antigravity CLI (`agy`) | yes (2026-12-21) | `agy acp` on the CLI's own login: Google's terms and FAQ now allow the unmodified CLI to be run from another program. Steering, resume, images, approvals on the job card, Rumpus's MCP endpoint per session. At read, edits and commands are refused by the driver, and a job that changed something unasked (a rule in the person's own CLI settings) is stopped. The person's own MCP servers load too (refused at read, asked at edit). A tool call may take 3 minutes at most, so an approval of a connector call that waits longer fails. The quota is read with `agy usage --json` (no model call) when a session opens and after each turn |
| Gemini CLI | API key or Vertex only | Retired for consumer accounts in June 2026; no driver |
| Generic ACP | v1.x | Qwen Code, Copilot CLI, Cursor, Kimi and others; no steering or quota there |

Windows details: resolve `.cmd` shims to the real executable, send prompts on stdin (never through `cmd` quoting),
kill process trees, hide windows. Each driver has contract tests against recorded output of a pinned CLI version
and warns when the installed version is newer than the last tested one.

### 6.7 Providers (for advisors, memory upkeep, voice)

Presets: Groq, Anthropic, Gemini, NVIDIA NIM, DeepSeek, OpenRouter, OpenAI, plus any OpenAI-compatible URL and local
servers (Ollama, LM Studio, llama.cpp). A provider = base URL, key chain (fallback to the next key on 401/403/429),
model list from `GET /models` with a tolerant parser, per-model limits. Keys in `safeStorage`, main process only.

### 6.8 Security model

- Agents are remote hands on their owner's PC: read-only and owner-only by default; others capped at *Oku*.
- Channel text, records and advisor output reach agents marked as untrusted; memory writes are scanned.
- Every event is signed; roles are enforced by every peer, not by a server.
- Secrets never leave the main process; CLI logins are never touched.
- Per-run connector configs are temporary files removed after the run.
- Phone and peer APIs listen only on loopback and the Tailscale address; a custom header on writes blocks
  cross-site posts.
- What a member says about themselves (5.19) is display only: every field of a profile, a look and a role is
  checked again on the receiving computer, a picture is kept only under the hash of its own bytes, and no role
  or color changes what anyone may do.
- The app calls another person's app only at an IP and a port in Tailscale's ranges (`peerTarget` in
  `packages/core/src/peer.ts`, the one way out), whatever an invite, a friend code or a member's event names as
  an address. What listens is restricted the same way.
- Three peer routes answer without a certificate, each for one thing: the join request and its status (5.11),
  what an invite's holder may see of the workspace (5.19), a friend request and its status (5.20). Each checks
  its own body: the one-time token, or a proof by the asker's key.

## 7. Design

Chosen direction: **Graphite & one accent**.

- **Color:** cool graphite surfaces (ground `#0A0B0D`, panels `#0F1013` / `#0C0D10`, cards `#131418` /
  `#191B20`, hairlines at 7% and 12% white), text `#E9ECF1`, secondary `#969CA7`, meta `#8A909B`, **one accent**
  (lime `#C6F24E` by default, text on it `#0A0B0D`), diff colors `#8BE0A8` / `#FF9F70`. The accent marks only
  what is live or chosen: the active channel, a running job, a mention, the primary button. A few tested accents
  can be picked in Settings (lime, blue, orange, violet, teal, rose, amber); never two at once.
- **Personal** (2026-11-11, Settings → Appearance): text size (small, normal, large: the window's zoom, so
  everything scales together), density (comfortable or compact rows, messages and cards), the time format (24 or
  12 hours), the crew panel as a panel or a strip, the channel list shown or hidden, and the start page (the
  overview or the last channel). Settings → General: system notifications on or off, the default folder for agents.
- **Type:** Geist for UI, Geist Mono for code, tokens, timers, counts and job steps (both OFL, bundled, no font
  requests at runtime). Dense sizes (13.5 px body), slight negative tracking.
- **Shape:** 6-10 px radii, 1 px hairlines instead of shadows, square-ish avatars.
- **Mark and mascot** (2026-11-13, `brand/README.md`): the mark is a speech bubble whose face is a prompt and a
  cursor, in the accent on dark and graphite on light; it is the app icon and stands in the title bar, the rail and
  the launcher. Bub, the same bubble with a mouth, is only a picture on a page with nothing on it yet (an empty
  channel, no job running, an unpaired phone): it never speaks and never moves on its own.
- **Sound** (2026-11-11): a few short tones for what a person may want to hear without looking (a job ended, a
  job waits, someone asks to join, another member wrote); one switch turns them off. No voices, no music, nothing
  on idle screens.
- **Motion:** short springs (`cubic-bezier(.34,1.56,.64,1)`) for things that arrive or are pressed, a plain
  ease-out (`cubic-bezier(.2,.8,.2,1)`) for things that move; 150-450 ms. Job steps appear in order, a live log
  line types, the running agent has a moving ring, buttons press in.
- Next: tokens as a package (`packages/ui`), a component kit, a light version, the phone layout.

Motion rules: animation explains state changes (a job step arriving, a card moving, an agent starting), never
decorates idle screens; entrances stay under 400 ms in the app (the canvas exaggerates); nothing loops except live
indicators; everything respects `prefers-reduced-motion`, and every state stays readable without motion.

### 7.1 UI copy: impersonal

Rumpus's own text (buttons, labels, menus, placeholders, empty states, notifications, errors, tooltips, the
launcher) is impersonal and objective: it names what a control does or states what happened. The author is not
present in it.

- No feelings, opinions, praise, jokes, greetings, encouragement or apologies; no exclamation marks; no emoji.
- No addressing the reader: no "you" / "your" (in Turkish, no `sen` / `siz` forms and no second-person
  possessives).
- The app never speaks as "I" or "we" and is never personified ("Rumpus is thinking" becomes "Processing").
- Buttons are plain verbs or nouns: Save, Stop, Create invite, Settings.
- Errors: what happened, the cause when known, the action: "The job could not start: `claude` was not found. The
  install command was copied."

| Not | But |
|---|---|
| Welcome, Kaan! Let's get started | Setup · 1 / 5 |
| Your Claude Code quota | Claude Code quota |
| Great, the invite is on its way! | Invite sent. |
| Oops, something went wrong :( | No connection: Tailscale is off. |
| Write something here… | Message · #general |
| Your code was copied! | Code copied. |

This is the app's voice only. What people, agents and advisors write is their own content; advisor personalities
are content, not UI. A CI check on the string files (tr, en) flags `!`, emoji and `sen` / `siz` / `senin` /
`sizin` forms; review covers the rest.

## 8. Phases

Each phase ends with something installable that the two of you use for real.

| Phase | Contents | Done when |
|---|---|---|
| **0. Foundation** | Theme choice, tokens and component kit, repo scaffold, CI, Electron shell, first-run launcher, i18n, signed installer, auto-update | An installable empty Rumpus updates itself |
| **1. Solo core** | Channels, messages, records (ideas, references, commands), Claude Code and Codex drivers with job cards, live view, steering, stop, quota, login state, autonomy ladder, needs-attention inbox, `Ctrl K`, shortcuts, `/todo` board, MCP gateway with Rumpus's own tools, worker instruction templates and their editor | Kaan runs a real project from Rumpus for a week |
| **2. Advisors and goals** | Provider presets and keys, advisor profiles with editable personality presets and chatter with budgets, `/council`, `/goal` with plan approval and comments, worktrees | A goal finishes on its own while the advisors comment |
| **3. Team** | Peer sync over Tailscale, invites, approval, role certificates, members panel, cross-member jobs, notifications, phone companion | Two people run a project together on Rumpus |
| **4. Memory, voice, connectors** | Memory layers and recall line, voice (local and cloud, custom servers), connector store with OAuth and MCPB | A connector installs in one click and a job is started by voice |
| **5. Public 1.0** | OpenCode and the generic ACP driver, Linux packages, docs site, contribution guide, security review | Strangers install and use it without help |

### Phase 0 status (2026-10-16)

Built and verified on Windows:

- pnpm monorepo (`apps/desktop`, `packages/protocol`, `packages/core`, `packages/ui`), Electron 44, TypeScript,
  React 19, Motion, Biome, Vitest; dependencies pinned and at least 7 days old.
- Design system "Graphite & one accent" as tokens (dark, light, four accents), components and line icons.
- Electron shell: sandboxed renderer, core in a utility process over MessagePorts, custom title bar, window state,
  single instance, IPC limited to the app's own page.
- First-run launcher: language, appearance, profile, data folder, CLI agents (found, version, login state without
  spending tokens, the CLI's own login in a console, install commands), Tailscale state. Settings dialog with the
  same parts.
- The empty shell (rail, sidebar, channel, people panel) with installed agents listed.
- Turkish and English, impersonal copy checked by `pnpm check:copy`.
- Tests: 26 unit tests; the real app through launcher, shell, settings and restart (`pnpm e2e`), also as the
  packaged build; an update found and downloaded from a local feed (`e2e/update.mjs`).
- Windows installer (NSIS, per user) and Linux targets (AppImage, deb) configured; CI and a tag-driven release
  workflow.

Still open for Phase 0's "done when":

- **Signing:** the installer is unsigned (SmartScreen warns). SignPath's free program needs the public repo.
- **Real auto-update:** works against GitHub Releases only once the repo is public. Verified with a local feed:
  0.2.0-alpha.0 found 0.2.0-alpha.1, downloaded it, offered the restart, and (by accident, before the test hook
  turned install-on-quit off) installed it silently when it closed.
- **Linux:** CI passes on Ubuntu (lint, types, tests, build); the AppImage and deb packages have not been built
  or run on Linux yet (the first tagged release builds them).

### Phase 1 status (done 2026-10-18, 0.3.0-alpha.0)

Built and verified (unit tests, and the real app driven against a fake Claude Code in `e2e/channel.mjs`):

- Workspace store on Node's built-in `node:sqlite`: append-only event log applied to tables, accent-insensitive
  full-text search; jobs and CLI sessions kept locally.
- Channels and agents' own channels; messages as Markdown, edit and delete, `@` completion, `/` commands.
- Agents: CLI, name, handle, folder, permission level, model, instructions; one CLI session per agent and
  channel, kept across jobs; "New session" to start over.
- Claude Code driver over stream-json: live steering (messages sent mid-turn become queued turns of the same
  job), stop, refused tools shown as steps, login failures, quota from rate-limit events. The read and edit flag
  sets were checked against Claude Code 2.1.301 (two Haiku calls).
- Codex driver over `codex exec --json`: checked against codex-cli 0.162.1 installed in a temporary folder and not
  logged in (`packages/core/test/real-cli.test.ts`, run with `RUMPUS_REAL_CODEX`): detection, "Not logged in" (which
  exits 0), the exec flags, `--image`, `resume`, retries (`error` events) before `turn.failed`, a 401 shown as a login
  problem, and Rumpus's MCP endpoint reached through `-c mcp_servers.rumpus.*` with the token in an environment
  variable. A logged-in run (tool calls, answers) is still untested.
- Job cards (live steps, streaming answer, usage, cost, steer, stop), the live view with the whole transcript,
  the quota panel.
- `/todo` and the board: four columns, drag and drop, an agent per card, "Run as job", the card follows the job.
- `Ctrl K` palette (channels, agents, views, actions, message search), `Ctrl /` shortcut list, `Alt ↑ / ↓`,
  `Ctrl .`.

- Records: ideas (with status), references (images pasted, dropped or chosen), saved commands with `{user}`,
  `{channel}`, `{date}`; any message saved as an idea; records attached to a message reach the job as notes,
  references as images (inline for Claude Code, `--image` for Codex).

- Instructions (5.14): Rumpus's core rules shown read-only; the worker template and the workspace's instructions as
  Markdown files (`<data>/instructions/worker.md`, `<workspace>/instructions.md`), with earlier versions kept under
  `history/`, "back to default", a notice when the shipped default changed under an edited copy, and a preview of
  the whole prompt per agent. A session restarts its CLI process (same conversation) when a layer changes.

- The MCP gateway: a small Streamable HTTP endpoint on 127.0.0.1 with one bearer token per agent session (Host
  and Origin checked), serving Rumpus's tools: `search_messages`, `list_records`, `read_record` (with the image),
  `list_cards`, `add_card`, `update_card`, `post_progress`. Claude Code gets it with `--mcp-config` and
  `--allowedTools mcp__rumpus`; checked with a real Claude Code call (connected, tool called without a prompt).
  Codex gets the same endpoint through per-run config overrides.

- Approvals: at read and edit, Claude Code asks Rumpus over stdio (`--permission-prompt-tool stdio`,
  `control_request` / `can_use_tool`, checked with a real call); the job waits as "Onay bekliyor" with Allow and
  Deny on its card, a "Bekleyenler" count in the sidebar, an OS notification when Rumpus is in the background, and
  `Ctrl Shift ↑ / ↓` to go through waiting jobs. Control requests Rumpus does not handle get an error answer.

- Pinned commands as buttons above the message box; shortcuts rebindable in Settings (recorded by pressing them,
  conflicts refused, back to default), the shortcut list showing the current keys.

- `e2e/real-claude.mjs` (by hand, two short Haiku turns): the real Claude Code answers from a project's files
  and moves a board card through Rumpus's MCP tools; the packaged 0.3.0-alpha.0 passes `smoke.mjs` and
  `channel.mjs`.

Left open from Phase 1: a logged-in Codex run (no Codex login on the dev machine). The repository went public on
2026-11-13 (section 10).


### Phase 2 status (built 2026-10-18)

- Providers: presets (Groq, Anthropic, Gemini, NVIDIA NIM, DeepSeek, OpenRouter, OpenAI, Ollama, LM Studio,
  llama.cpp, any OpenAI-compatible URL), kept by the main process in `<app>/providers.json` with keys sealed by
  `safeStorage` (Linux without a keychain is shown as weak protection; with no encryption keys are refused). The
  page sends keys in and gets back only their last four characters. Two wires: OpenAI chat completions and
  Anthropic messages, both streamed; a key chain that moves on after 401, 403 or 429; `GET /models` read
  tolerantly; plain http only for loopback, private networks and Tailscale addresses. The core asks the main
  process for completions over its parent port (`PortLlm`). Tested against a local stand-in server (unit tests and
  `e2e/advisors.mjs`).
- Advisors: profiles (name, handle, personality preset with an editable prompt: Critical, Blunt, Positive,
  Custom; provider and model; channels; how often they speak unasked; a daily token budget; an optional project
  folder whose recent commits and git status they see, read only). They answer `@mentions`, comment now and then
  on finished jobs and new ideas, drop in on their own in active channels, and answer each other. Limits in
  code: the budget, quiet hours (Settings → General) for unasked turns, at most three bot turns in a row before a
  person speaks, one unasked turn per channel per hour, one turn at a time per channel. They never write code or
  start jobs; a `/todo` line in their answer becomes a board card. `/council [topic]`: two rounds in turn, then a
  summary. Each advisor runs on the device that added it. Tested with unit tests and `e2e/advisors.mjs`; not yet
  run against a real provider with a real key. Rumpus gathers the channel, the board and git history for them;
  with a project folder they also get read-only tools (`list_files`, `read_file`, `search`, `git_log`,
  `git_show`), kept inside the folder (symlinks included) with git on fixed arguments: up to three rounds of
  calls, then they answer with what they have; every round counts against the budget. The provider client speaks
  tool calls on both wires (not streamed); a model or server without tools is remembered and gets the gathered
  context only.
- `/goal`: a dialog for the goal, the agent, the budget (steps, minutes, optional tokens) and an optional done
  check (a shell command in the agent's folder; exit code 0 means done). The agent writes a numbered plan; the
  goal card shows it with a comment box on every step and on the plan, and "approve with N comments" sends the
  comments as structured data with every step. Then one job per step, the check after each, a fix step when the
  plan is done but the check fails, `GOAL_DONE` to finish early (only with a passing check). Pauses on the budget
  (continue with more), a failed step, or an app restart; stop at any time. The running step's job card stays for
  steering and approvals; finished ones open from their step. Advisors of the channel take turns commenting on
  each step. A Goals view lists them. Tested with unit tests and `e2e/channel.mjs` against the fake CLI, and once
  with the real Claude Code on Haiku (`e2e/real-claude.mjs`: a four-step plan, an approval, the check passed).
- Worktrees: a goal can run in its own git worktree (`<data>/worktrees/<goal id>`, branch `rumpus/goal-<id>`), in a
  CLI session of its own, so the main folder stays as it is and the agent can take other work meanwhile; each step
  ends with a commit, the done check runs in the worktree, and the session closes when the goal ends. The card
  shows the branch, opens the folder, and removes the worktree when the goal is over (never forced: a worktree
  with changes stays; the branch always stays). Tested with real git in unit tests and `e2e/channel.mjs`.

### Phase 3 design (2026-10-18)

The details behind 5.11 and 6.5, decided before building.

- **Workspaces.** Several per app: "Personal" (never synced, as today) and team workspaces, each in its own folder
  `<data>/workspaces/<id>/` with its own SQLite file. The rail lists them; ＋ creates one or joins with a code.
- **Device identity.** An Ed25519 key pair made on first start; the private key is sealed with `safeStorage` in
  `<app>/identity.json` and signs in the main process for the core (the same pattern as providers), so it never
  sits in the core's memory. Device id: the first 16 bytes of the public key's SHA-256, base32. v1: one device per
  member.
- **Signed events.** Envelope `{id, ws, author, n, hlc, type, data, sig}`: `n` counts the author's events (1, 2,
  …), `hlc` is the hybrid logical clock (now also advanced by clocks seen from peers), `sig` is Ed25519 over the
  canonical JSON of the rest. Every row remembers the HLC of the event that last set it; an older event is kept in
  the log but changes nothing (last writer wins per entity, by HLC), so peers that receive events in any order end
  up the same. The personal workspace stays unsigned.
- **Genesis and roles.** A team workspace starts with a signed `workspace.created` naming the root admin.
  `member.certified {device, publicKey, name, role, expires}` signed by an admin is the membership certificate
  (about 30 days, renewed silently by any online admin); `member.removed` signed by an admin revokes it. Every peer
  checks every event: valid signature, an author certified at the event's time, a role that allows the event type
  (the table in 5.11). Events that fail are kept apart for diagnosis and never applied.
- **Transport.** Each app listens with HTTP on its Tailscale address, port 47640, only while it has a team
  workspace (loopback in tests). Every request carries the device id, a time and an Ed25519 signature over method,
  path, time and the body's hash; requests older than two minutes, from devices without a valid certificate (the
  join request excepted) or from outside Tailscale's ranges (100.64.0.0/10, fd7a:115c:a1e0::/48) are refused.
  WireGuard encrypts the link. Endpoints: heads (`{device: n}`), pull (events the caller lacks, paged), push,
  blobs by hash, join and join status, live (job updates and typing, not stored).
- **Sync.** New events are pushed to online peers at once; every 30 seconds each peer compares heads with every
  known peer and pulls what it lacks, so a third member passes on what two others missed. Addresses come from signed
  `device.endpoint` events and `tailscale status --json`.
- **Invites.** An admin makes a code (role, 24-hour expiry, one use) that carries the workspace id, the inviter's
  addresses and a 128-bit token. The joiner pastes it; the inviter's app shows "Ada wants to join as Editor" to
  the admins; approval writes `member.certified` and the joiner pulls the workspace. The invite screen walks
  through Tailscale: the same tailnet, or the inviter sharing their device.
- **Cross-member jobs.** A message that mentions another member's agent syncs like any message; the agent's owner's
  app starts the job if the agent's access rules allow the sender, runs it on the owner's CLI login and streams the
  job card live; the job's steps and end are signed events, the answer a normal message. Approvals go to the
  owner by default.
- **Built so far:** 3.1. Several workspaces: a registry in `<data>/workspaces.json` next to the personal one, the
  rail lists them and ＋ makes a team workspace; the open one is a setting. Workspaces in the background keep running
  (jobs, goals, advisors); their callbacks run in their own scope, so a background job or an agent's tool call reads
  and writes its own workspace, and only the open workspace's events reach the window.
  3.2. The device key (Ed25519, sealed in `<app>/identity.json`, signing in the main process through
  `PortSigner`); the device id stays the existing random one and certificates will bind it to the key. The log gets
  author counts, signatures (own events are signed after they are applied, so committing stays synchronous) and
  entities; `ingest` takes a peer's event, and an event older than what its entity shows rebuilds the entity from
  the log in clock order. Heads count only gap-free, signed events. Unit tests shuffle the same events into fresh
  copies and get the same tables every time.
  3.3 and the core of 3.4. A team workspace starts with a self-signed genesis naming the root admin, who certifies
  itself; `Membership` checks every incoming event (signature, a certificate valid by this device's clock, the role
  table of 5.11, owners for agents, advisors, messages and endpoints; a removed member's events count only up to what
  the admin had from them). `PeerServer` / `PeerClient`: signed HTTP on the Tailscale address (loopback in tests),
  with time, address-range and membership checks. `Sync` signs own events, compares heads with each member (or the
  inviter's address, for a device that just joined) and takes and gives what is missing, retrying events whose
  certificate comes later. Invites: a code with the workspace, the inviter's address and a one-time token; the joiner
  proves its key, an admin approves, the joiner polls and then pulls everything. Roles: set, remove (the removed
  device hears it for a day), automatic renewal by admins, local actions refused above the role. Tested with two
  cores in one process over loopback (invite, approve, messages both ways, roles, removal) and membership unit tests.
  3.4 in the app: Invite (role, how long the code lasts, the code to copy, Tailscale guidance), ＋ → Join with a
  code, the rail showing a workspace that waits for approval, join requests with Approve / Turn down (and an OS notification), the
  members list with online dots, role changes and removal for admins. `e2e/team.mjs` runs two real apps on one PC
  over loopback: invite, join, approve, messages both ways.
  3.5. Agents carry their owner and access (who may give jobs: only the owner or editors; the highest permission
  for others; "approve others' jobs first"). Only the owner's app runs an agent: a mention from another member
  reaches it through sync, the access rules decide, the mode is capped, and with approval on the job waits as
  "Start the job" until the owner allows it. Job states (start, waiting, end) are signed `job.saved` events, so
  everyone sees the card ("Owner: Kaan"); steering, stopping, approving and the live view stay with the owner.
  Viewers cannot change the board, records or goals; goals and cards use only own agents; agents' own channels
  belong to the agent's owner. Covered in the two-core unit test and `e2e/team.mjs` (one member's mention runs another's
  fake Claude Code and the answer comes back).
  3.6. A live path between members (`/v1/live`, signed like the rest, never stored): "Deniz is typing" under the
  messages (at most every three seconds, at once again after a send), and another member's running job moving on
  everyone's card about once a second (only the agent's owner may report it). The members list shows who answered
  the last sync. A message from another member in a background workspace marks it in the rail; while Rumpus is in the
  background a message from another member gives an OS notification.
  0.5.0-alpha.0 (2026-10-18): the packaged app passes all e2e tests; `e2e/tailscale.mjs` (by hand, on a computer
  with Tailscale) has one app listen on its real Tailscale address: the invite carried the computer's own `100.x.y.z:47640` and the
  second app joined and chatted through it.
  3.7. The phone companion: the core serves the built UI on 127.0.0.1:47620 with `tailscale serve` in front for
  HTTPS (`https://<pc>.<tailnet>.ts.net:47621`); requests are the same frames over POST, events a server-sent
  stream. Settings → Phone turns it on, shows why it cannot work yet (Tailscale off, no HTTPS certificates in the
  tailnet, `tailscale serve` failed, port taken), and pairs a phone with a one-time QR link (ten minutes); each phone
  gets its own key (cookie, or a header and the event address for home-screen apps without cookies; only the hash is
  kept) and can be removed alone. Writes need the app's own request header and a matching origin. On a narrow screen the UI
  is one column with a bottom bar (Channels, Tasks, Waiting, People, Settings) and full-screen dialogs;
  settings about the PC itself are not offered on the phone. `e2e/phone.mjs` pairs a narrow window as the phone.
  Pushes: Web Push with no library (RFC 8291 aes128gcm, RFC 8292 VAPID with a key made once on the PC); the phone
  turns them on with one tap (a banner), its service worker shows them, and the PC sends one when a job waits for
  approval, someone asks to join, or another member writes, but never to a phone that has the app open; dead
  subscriptions are dropped. Tested against a stand-in push service that decrypts what it gets.
  Phase 3 is built (2026-10-18). Left: the real test between two people's computers over Tailscale (the
  phase's done-check), and a real phone with HTTPS certificates turned on in the tailnet.
- **Slices:** 3.1 several workspaces; 3.2 identity, signed log, last-writer-wins; 3.3 transport and sync between
  two apps (two `RUMPUS_HOME` instances on one PC in tests); 3.4 invites, roles, members panel; 3.5 cross-member
  jobs and agent access; 3.6 presence, typing, notifications; 3.7 the phone companion.

### Phase 4 status (started 2026-10-18; voice paused on 2026-10-19)

- 4.1 Memory: personal sections (profile, notes) in `<app>/memory.json`, on this computer only; workspace sections
  (decisions, conventions, glossary) as signed `memory.saved` events that editors write. Each section has a
  character limit, and all of it goes into agents' prompts (as facts kept by people, not instructions) and into
  advisors' prompts; a job card says how many sections it recalled. `/remember` adds a dated line to the notes.
  Agents suggest through the MCP tool `suggest_memory`; suggestions wait in Memory with their source and flags for
  things that look like steering (instructions, role changes, markup, secrets, passwords in addresses, encoded
  blobs, length) until a person edits and accepts or rejects them. Not yet: upkeep by a cheap model (summaries) and
  per-advisor notes (added as 4.8). Search: the MCP tool `search_workspace` looks through messages, records, board cards, goals and
  project status pages (added with 4.5).
- 4.2 Projects (5.13): a project is shared (name, description, areas as
  signed `project.saved` events, the status page as `progress.saved`), its folder is each computer's own clone (a
  local table, never synced). The page shows the clone's git state (branch, upstream, ahead/behind, changes, recent
  commits; fetch at most every five minutes unless asked, `pull --ff-only` and `push`, never forced, git never
  prompts), the status page ("where it stands", milestones, next; a clone with a `progress.md` starts the page
  from it) and the areas. An agent whose folder is inside a project's clone gets the page and the areas in its
  prompt and two MCP tools, `read_status` and `update_status`; advisors whose folder is inside one get the page too.
  Areas are a record, not a lock. Covered by unit tests (git with real repositories, two cores syncing a project and
  a page edit) and `e2e/channel.mjs` (a project from a repository with `progress.md`, the fake agent updating the
  page, a person editing it, the page after a restart).
- 4.3 Hand-over: the MCP tool `hand_over` posts a self-contained part of the person's
  request the agent is working on as `@other task`, marked with the request it continues; it runs in a session of
  its own (closed when the part ends), as that person's request: the other agent's access rules and mode cap apply,
  also when it belongs to another member and runs on their computer, and a part never gets more than the handing
  agent's owner could ask for (the stricter of the two), so a member cannot borrow someone's rights by naming their
  message. `part_status` gives the state and, once done,
  the answer (waiting up to 50 seconds per call). Refused for a job that is itself a part, for the agent itself, and
  past six parts per request; a part may start up to two hours after the handing job started. The message shows a
  "handed-over part" label. Covered by unit tests on one computer and between two (Kaan's agent hands a part to
  another member's, which runs capped at read on that member's computer and answers back).
- 4.4 Several logins per CLI: Settings → Agents → Accounts adds an
  extra login of Claude Code or Codex on this computer. Each is a config folder of the CLI's own under
  `<app>/accounts/<id>` (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`), signed in with the CLI's own login opened there; its
  state is read with the CLI's status command under that folder. An agent can run on an account; its quota shows
  under the account's name. Accounts stay on this computer (`<app>/accounts.json`); removing one leaves its folder.
  Covered by a unit test and `e2e/channel.mjs` (an account added, signed out, offered in the agent form).
- 4.5 `/status` (also in `Ctrl K`): every computer's installed CLIs (version, plan, login state), extra logins and
  latest quota, this computer first. In a team workspace the others are asked over the live link (never stored) and
  answer within seconds, at most every three seconds each; answers are kept to their expected shape. Covered by the
  two-core unit test and `e2e/channel.mjs`.
- 4.6 `/summary [hours | week] [@advisor]`: an advisor of the channel (the one named, else the first) sums up the
  channel's last hours (24 by default): decisions, done work, what is open or blocked, who waits on whom. It reads up
  to 300 messages of the period instead of a normal turn's 30, on its own budget and provider; the summary is the
  advisor's message, so Rumpus never speaks as itself. Covered by a unit test.
- 4.7 Quick entry (5.10): `Ctrl Alt Space` from anywhere (registered globally by the main process; when another app
  holds it, the palette's "Island" entry opens the same window) shows a small always-on-top window on the screen the
  pointer is on: a channel or agent to write to (the last one used is remembered) and a message box; Enter sends and
  the window hides, as it does on Esc or when it loses focus. It is the same UI bundle with its own connection to the
  core. Its key is rebound in Settings → Shortcuts like the others; the main process registers the new one first and
  keeps the old one when another app holds it. Covered by `e2e/channel.mjs` (opened from the palette, a message sent
  to #general, the key listed in Settings) and the packaged build's smoke and channel runs.
- 4.8 Per-advisor notes (5.7): an advisor that ends an answer with a `/not <note>` line keeps the note (dated, at most
  2000 characters, the oldest lines go first) on the computer it runs on; the line is not shown, and the notes go
  into that advisor's prompt only. Its owner reads and edits them in the advisor form. Covered by a unit test.
- 4.9 Importing an older project folder: `Ctrl K` → import takes a folder laid out as `ideas/*.md` (front matter
  kept as status and tags), `references/*.json` with their images, saved prompts (`.claude/commands/*.md`) and
  `games/*/progress.md` (as projects pointed at that folder), and turns them into records and projects of the open
  workspace. Nothing in the folder changes; things already here (same kind and title, same project name) are
  skipped; advisors stay quiet about imported ideas. Covered by unit tests and `e2e/channel.mjs`.
- 4.10 Connectors, the core of the store (5.9), 2026-10-22: Settings → Connectors adds an MCP server by hand, a
  remote one (Streamable HTTP; JSON or event-stream answers, the session id, no redirects, https except loopback,
  private networks and Tailscale) or a local program over stdio (no shell; it gets Rumpus's environment without
  variables that look like keys or tokens, and Rumpus's own). Connectors belong to this computer:
  `<app>/connectors.json`, never synced; header and variable values are sealed by the main process with safeStorage
  (none stored where nothing can seal them) and shown as their last characters. Saving tests the server in the
  background (`initialize`, `tools/list`, up to two minutes for a first `npx` download); a failure shows the server's
  own words. Each connector lists the agents of this computer that may use it, and each tool has a policy: allow
  (the default for tools the server marks read-only), ask every time (the default otherwise), ask once per job,
  blocked (the agent does not see it). The gateway serves an agent's connector tools next to Rumpus's own as
  `<slug>__<tool>` (at most 50 characters, so `mcp__rumpus__…` fits every CLI); a call that asks waits on the job card
  like a CLI's approval (one at a time, ten minutes, then denied; Claude Code gets `MCP_TOOL_TIMEOUT` and Codex
  `tool_timeout_sec` to wait that long), and a request from another member never runs a tool unasked. A changed tool
  list starts the agent's CLI again with the same conversation. Rumpus connects on first use and closes a server
  after ten idle minutes. Covered by unit tests (stdio and HTTP clients, the core end to end), `e2e/channel.mjs`
  (a local connector with a secret, an approval on the card) and `e2e/real-claude.mjs` (`REAL_QUICK=1`: the real
  Claude Code on Haiku called a connector's tools through Rumpus after an approval); the Codex contract test passes
  with the new flag. Not yet: OAuth, MCPB bundles, the team-visible log of tool decisions, and connectors on other
  members' computers.
- 4.11 The catalog (5.9), 2026-10-22: Connectors → Add from catalog shows Rumpus's catalog above a live search of the
  official MCP Registry (`/v0.1/servers`, by name, latest active versions), which is marked as community and not
  reviewed. Both install the same way: a registry `server.json` becomes install plans (a Streamable HTTP remote, or
  an npm, PyPI or OCI package run pinned through `npx -y pkg@version`, `uvx pkg@version` or `docker run -i --rm`),
  each with the fields it asks for (keys, tokens, folders, flags as checkboxes); the form shows what will run and
  which values are sealed, says when npx, uvx or docker is missing, and saves through 4.10 with an install record
  (catalog or registry, the registry name, version, how it runs) shown on the card. A bare key in `Authorization`
  gets `Bearer`; a docker `-e NAME={secret}` becomes a sealed variable passed by name, so secrets never sit in the
  arguments. SSE remotes, MCPB and OAuth-only entries are not offered yet. The catalog (`packages/protocol/src/
  catalog.ts`) holds 11 entries (13 since 4.20) checked on 2026-10-22 that work without OAuth: GitHub, Context7, Microsoft Learn,
  Playwright, Chrome DevTools, Exa, Tavily, Firecrawl, Hugging Face, Supabase (starts read-only) and Sentry, each a
  copy of its registry entry with the plans offered, safe defaults, where to get a key, and corrections found
  against the real server (GitHub's token is required although its entry says optional). It ships with the app;
  a signed index others can mirror waits for the public repository. Covered by unit tests (the conversion on real
  entries, every catalog entry, the search against a stand-in), `e2e/channel.mjs` (the catalog, an entry's form, a
  search against a stand-in registry) and two opt-in checks against the real servers: `RUMPUS_REAL_REMOTE=1`
  (Context7, Microsoft Learn, Exa, Firecrawl and Hugging Face answer `initialize` and `tools/list` through Rumpus's
  client) and `RUMPUS_REAL_NPX=1` (Playwright, Chrome DevTools, Context7 and Firecrawl start through npx on Windows).
  Next for the store: MCPB, a workspace's own allowlist, and the tool-decision log (OAuth: 4.20).
- 4.12 The name in one place (2026-11-10): one constant (`BRAND`) for the name everywhere a person or a model
  reads it (the UI through `{{app}}` in the locale files), the MCP server agents see, git branch prefixes and the
  mark. Invite codes and data folders of earlier builds are still read.
- 4.13 Specialists (5.15), 2026-11-10: the `specialty` of an agent, the specialist prompt, the roster given to
  workers, a session per job, the budget (timers, a token check after every usage report), the RESULT line (kept
  on the message, given through `part_status`), lessons (`learn_lesson`, waiting ones in `lessons.pending` on the
  owner's computer, `lessons.accept` / `lessons.reject`), eight templates. In the app: a gallery, a form in four
  parts, a group of their own in the members panel with what they learned, the budget on the job card, the RESULT
  table. Covered by unit tests and `e2e/specialists.mjs`. Not yet run with a real CLI.
- 4.14 Joining (5.11), 2026-11-11: `rumpus://join/<code>` opens the app (a second copy hands the link to the running
  one) with the join dialog filled in; `invites.check` reads an invite without using it and says which workspace
  it is for, whether Tailscale runs here, whether the inviter's device is in sight and whether its app answers.
  The invite dialog copies the code, the link, or a message with the steps for the person joining. Tailscale's
  status now lists the tailnet and the devices in sight. Covered by unit tests and `e2e/team.mjs` (the link through
  a second copy of the app). The protocol handler is registered only by the installed app; not yet tried there.
- 4.15 Overview and unread (5.17), 2026-11-11: `overview.get`, `channels.read`, unread counts and mentions in the
  workspace state, the Overview page, the channel list's marks, the line above new messages, runs of messages.
- 4.16 Routines (5.16), 2026-11-11: `routine.saved` / `routine.deleted` events (owner-only, like agents), a tick
  every minute on the owner's computer, `routines.save` / `delete` / `run`, the Routines page. Covered by unit
  tests (due times, catch-up, ownership) and `e2e/specialists.mjs`.
- 4.17 Small things, 2026-11-11: the members panel shows what a working agent is doing; an empty channel offers
  the agents that can be called; a specialist is shared as text; after the launcher the Overview opens first. The
  message box empties at once on send (text typed while a message was on its way used to be wiped when it landed;
  `e2e/specialists.mjs` caught it).
- 4.18 Checks on 2026-11-11: all six e2e scripts pass against the built app; the packaged
  installer of 0.9.0-alpha.0 was built and its unpacked app passes `smoke`, `specialists` and `team`
  (invite link through a second copy). `e2e/real-specialist.mjs` (by hand, one Haiku job): the real Claude Code
  as a code reviewer read the channel, found the planted bug with file and line, kept a lesson through
  `learn_lesson` and ended with a RESULT line that was taken out of the chat. Not yet tried on a real
  installation: the `rumpus://` handler (registered only by an installed app without `RUMPUS_HOME`) and the move of
  the former name's data folder.

- 4.33 Reports on the board, decisions, pins, Bub's toast and the dashboard (5.21), 2026-11-18, asked by Kaan.
  Built: the report feed (`REPORTS_CHANNEL`, `reports.list`, `reports.mark`, `reports.channel`; `report_marks`;
  `WorkspaceState.reportChannels` and `reportsUnread`; report channels left out of `channels`); `Decision`,
  `ask_decision`, `decisions` in `post_report`; report images between members (`/v1/image`, `fetchImages`,
  `reports.images`); `Overview.week`, `agents` and each day's usage. The kind picker and the "turn into a report
  channel" button are gone (`channels.reports` too). UI: the Reports page of the board (`ReportsView`), the
  decisions box, pins and read marks, `overview/Dashboard.tsx` and `overview/Meter.tsx`, the toast window
  (`shell/Toast.tsx`, `toast:*` in main), the `report` sound.
  - Tests: `packages/core/test/reports.test.ts` (the feed, decisions, marks and the unread count, the overview's
    week); `e2e/reports.mjs` (the page, a routine aimed at it, the toast and the unread count, a pin, the decisions
    sent to the agent's channel, the dashboard).

- 4.32 Report channels and agents' notes in the channel (5.21), 2026-11-18, asked by Kaan. Built: the channel kind
  (`Channel.reports`, stored as the kind `reports`, the `channel.reports` event for admins), `reports_only`;
  `Message.title`, `images`, `cite` and `during` (one `extra` column, cleaned by `messageExtra` wherever it is
  applied); `messages.get`, `messages.image`; `attach_image` and `post_report`; the cited report in a job's prompt
  (`JobsDeps.citation`) and the report hint (`REPORT_HINT`); notes posted between tool calls (`Jobs.postNote`).
  UI: `channel/Reports.tsx` (the cards, the report dialog, the lightbox, the cite chip, images under messages), the
  kind picker under "Create channel", a group of report channels in the channel list, a button that turns a text
  channel into a report channel and back.
  - Tests: `packages/core/test/reports.test.ts` (refusal, routine, images, a posted report, notes, the answer's
    images and its title, `messages.get`, a cited reply and its prompt, switching kinds; a note giving way to the
    answer); `e2e/reports.mjs` (a report channel from the sidebar, a routine in it, the cards at 1440 and 960 px,
    the report and its image full size, answering it in the agent's channel). The fake CLI answers a morning-report
    request with a note, an image and a posted report, and a cited message with the report's code.

- 4.31 Writing on a job's card, 2026-11-17, asked by Kaan: the card's field is "Write while it works" while the job runs
  (same steering), and "Go on" once it ended.
  What is written on a finished card is a message in the channel, like a steer, and starts a new job of the same
  agent that goes on in that job's conversation (`Jobs.follow`, through `jobs.steer`): an agent with fresh sessions
  (and a specialist) resumes the earlier job's CLI session, which is now kept when the job ends (its process still
  closes; a handed-over part's session is still dropped), and gets only the new message, not the channel again
  (a "goes on in the earlier job's session" step). An agent with one session per channel simply goes on in it, and
  steers its running job there. An `@agent` message still starts a new session, as before. Only the agent's owner
  goes on from a card; another member's request is refused (`not_allowed`) rather than held for approval. Also:
  `FRESH_HISTORY` 12 to 8, and a message in the channel context is cut at 800 characters (2000 before; 600 when
  more than 40 are read), so a turn's prompt stays small.
  - Tests: `accounts.test.ts` (a fresh agent's job written on after it ended: resumed session, no channel context);
    `e2e/channel.mjs` ("Go on" on a stopped job's card).

- 4.30 Two subscriptions for one crew, 2026-11-16, asked by Kaan: he runs two Claude logins (the second through a
  shell alias on `~/.claude2`) and wants to work through Rumpus instead of a terminal, without a long conversation
  eating the quota and without work stopping when one login is out of quota. Built:
  - **An account on an existing config folder** (`accounts.add` with `folder`): a folder the CLI already signed in
    to is used where it is, so nobody signs in again. Rumpus still never reads it; the CLI's status command does.
  - **Every job in a new session** (`Agent.fresh`): like a specialist's jobs, each job starts a fresh CLI session
    that gets the request and the channel's latest `FRESH_HISTORY` (8 since 2026-11-17, 12 before) messages, the agent's own answers among
    them, instead of resuming one conversation that grows with every job. Off by default.
  - **A spare login** (`Agent.spare`: an extra account, or '' for the default login): while the agent's own login is
    out of quota (a rejected rate-limit event, or a job that ended on the limit, held until the window resets or an
    hour), its jobs run on the spare. A job that stops on the limit starts again on the spare once, as the same job
    (a "continues on the spare login" step), told that an earlier try may have left changes. A session on the spare
    is not kept: another login cannot resume it. The agent stays the same; only who pays changes.
  - **Waiting for the quota** (2026-11-16): a job that stops on the limit with no login to move to (no spare, the
    spare out too, or already moved) stays running on its card with a "continues once it resets" step, and starts
    again as the same job two minutes after the first of the agent's logins resets (an hour when the CLI did not
    say), on the same conversation where it can. Messages to it meanwhile are held and sent along; stopping it
    cancels the wait. At most three waits per job; the wait is in memory, so closing the app ends it. A routine's
    job at night thus finishes after the window resets instead of failing.
  - Tests: `accounts.test.ts` (existing folder, fresh sessions, the move at the limit, the next job straight on the
    spare, the wait when the spare runs out too); `e2e/layout.mjs` (the account from a picked folder, the spare and the switch in the agent form).

- 4.29 Members who are rarely online together (6.5), 2026-11-16, asked by Kaan: when the app is closed and the
  others keep writing, opening it should bring everything. Sync already caught up with whoever was online; what
  was missing was someone online. Built:
  - **The keeper** (`apps/keeper`, `rumpus-keeper join <code> | run | status`): `Core` in plain Node with a
    `FileSigner` (an Ed25519 key in a file only its user reads; a server has no keychain), bundled by esbuild into
    one file for Node 22.13+ on any architecture. It sets a display-only `keeper` mark in its profile
    (`cleanProfile` keeps only a plain `true`) and the crew list says "always on, keeps messages for members who
    are away" instead of a status. One keeper per data folder (`keeper.pid`): `join` while the service runs
    stops at once. It logs who is reachable when that changes. Not done: a keeper on Kaan's server (it needs an
    invite and an approval; `apps/keeper/README.md` has the steps and a systemd unit), pictures and files beyond
    profile pictures (messages are text; nothing else travels between peers yet).
  - **The tray** (settings `tray`, default on, and `startAtLogin`, default off): closing the window hides it;
    agents keep working and messages keep arriving; the tray menu has Open and Quit; the first time, a
    notification says where the app went. Starting with the system passes `--hidden` and only the installed app
    registers itself. The page hears from the main process when the window hides and shows (`window:shown`):
    what arrives while it is hidden is unread also in the channel it showed, and on return it is read under the
    New line (it used to count as seen).
  - **The undelivered mark:** each sync round that reached at least one member records when it started
    (`onDelivered`, meta `delivered`, `WorkspaceState.delivered`): everything this device wrote before then is on
    another computer. A person's own message after it shows a small clock (in the header, or in the gutter of a
    message that follows closely) that fades in after three seconds, so a message that leaves at once never
    blinks one.
  - Two sync fixes found on the way: a round stopped while a peer was answering (the workspace closed, the data
    folder changed) wrote to the closed database, an unhandled rejection that can end the core process; and one
    exchange gave at most 500 events, so a member back after a long time away needed several rounds and the
    undelivered mark would have been wrong.
  Covered by `packages/core/test/keeper.test.ts` (one member's app closed while the other writes, the writer's closed before
  the first one's opens: the message comes from the keeper alone, and the answer goes back the same way; the delivered mark),
  `apps/keeper/test` (the built bundle as a process: join, approval, a restart, a second keeper refused, the
  arguments), `sync.test.ts` (a stopped round, paging what is given) and `e2e/team.mjs` (the window hides to
  the tray and still receives, the New line on return, the clock while the other member's app is closed and its end when it
  starts again).

- 4.28 A look before going public (section 8, Phase 5's security review begun), 2026-11-12, asked by Kaan: the
  app and the repository read once with Cloudflare's open-source `security-audit` skill as the method (its
  guidance mode: a finding needs a lower-trust party, a boundary and a concrete result; its companions for
  desktop apps and local IPC, protocols, AI and agents, supply chain and release), by one reader, without its
  fleet of hunter and verifier agents. So this is a first pass with partial coverage, not that skill's full
  audit, and it does not replace Phase 5's review.
  **Found and fixed.** (1) *Where the app calls out was the writer's choice.* An address reached the app in an
  invite, a friend code or a member's own `device.endpoint` event and was called as written: a name to resolve,
  a host on the reader's home network, even a path. A viewer could point every member's app at such an address
  (a request every 30 seconds, with the workspace's events in its body); an invite link on a web page, or an
  invite card in a channel, did the same on sight. Now one client makes every call to another person's app and
  calls only an IP and a port in Tailscale's ranges (`peerTarget`; loopback only when this app listens there
  itself, in tests); an invite or a friend code that names anything else is `bad_code` / `bad_friend_code`
  before anything is sent, and a member's address is kept only in the shape of an IP and a port.
  (2) *A message from another member had no length.* The sender's own app refuses over 20 000 characters, but
  another computer's event was applied as it came (up to the 4 MB of a request), enough to stall every
  member's channel. Applied text is cut to the same length on every copy. (3) *A joining device that learned of
  its certificate after it began to listen never said where it listens*, so nobody could call it (found as a
  flaky e2e run: a friend shown offline, their picture never arriving): the address is published before every
  sync round when it is missing. **Hardened** (no reachable attack shown): the bridge answers only the app's
  own page in its top frame, not any `file://` page; the development server's address is ignored by an
  installed app; the updater's "never install in a test" was undone by the line after it; names and status
  lines are one line (no control characters or line breaks into a prompt or a notification); workflow actions
  are pinned to commits. **Looked at and left as designed:** a paired phone has the desktop's full authority
  (it can give agents work, which is the product); a member can read what their workspace shares; a person
  with code running as them on their own computer is not a boundary.
  **For publishing:** `SECURITY.md` (how to report, what is and is not trusted), `CONTRIBUTING.md`,
  `THIRD-PARTY-NOTICES.txt` shipped with the app (`scripts/notices.mjs`: 167 packages, all MIT, ISC, OFL or
  similar; nothing copyleft), the README brought up to date. No secret in the tree or in the history (78
  commits searched for key shapes). **Real logins:** Claude Code 2.1.322 signed in on Kaan's computer answered
  from a project's README, called a connector's tool through the gateway after an approval
  (`REAL_QUICK=1 e2e/real-claude.mjs`) and reviewed code as a specialist, keeping a lesson
  (`e2e/real-specialist.mjs`); both scripts had gone stale against the UI and were brought up to date.
  **Left for the owners:** every commit carried Kaan's personal e-mail address as its author (rewritten to
  GitHub's private address on 2026-11-13, before the repository went public: section 10); this plan itself is
  frank about names, money and domains; the installer is unsigned until SignPath (which needs the public
  repository); the version and the tag; Linux packages are built by the release workflow since 2026-11-13 and
  have never been run; Codex has never run logged in; and the
  full audit (that skill's or another) before 1.0.
- 4.27 Friends (5.20), 2026-11-12: `packages/core/src/friends.ts` (the code, the requests on their way in
  `<app>/friends.json`), `friends.get` / `add` / `answer` / `cancel` / `remove`, `friends.changed`, two open peer
  routes (`/v1/friend/ask` with a proof by the asker's key, `/v1/friend/status`), a `dm` mark on the
  conversation's entry in `workspaces.json` and `friend` on its summary and state; the friend's name and avatar
  follow their profile in the conversation. In the app: the friends button in the rail (marked while a request
  waits), the Friends dialog (own code, a box for someone else's, requests received and sent, the friends with
  Message and Remove), conversations as round avatars, a request heard and notified. Covered by
  `friends.test.ts` (two cores: a bad code, one's own, a computer that does not answer, the wrong device, ask
  twice, accept, messages both ways, the friend's new name, no invites into it, remove; a request turned down
  and one withdrawn) and `e2e/profiles.mjs`. Not there: telling the other side about a removal, blocking, a
  friend's presence before the conversation's first sync round, friends on the phone's layout looked at, and a
  real run between two computers over Tailscale.
- 4.26 Profiles, the look of a workspace, roles, invite cards (5.19) and whose a notification is (5.11),
  2026-11-12. Protocol: `profile.ts` (`LIMITS`, `ProfileSchema`, `ImageRefSchema`, `cleanProfile`, `RoleTag`),
  the profile inside settings (older files get the new fields from defaults; a patch of one field carries only
  that field), `profile.picture`, `blobs.get`, `workspace.look`, `workspace.picture`, `roles.save` / `delete` /
  `assign`, `blob.added`, `Job.by`, `findInvites`, and what `invites.check` learns from the inviter's app. Core:
  five event types (`profile.saved`, `look.saved`, `tag.saved`, `tag.deleted`, `tagged.saved`) with their
  owners in `Membership` and every field checked again when applied; pictures by what their bytes are, not by
  what they are called; the profile written into each team workspace before a sync round when it differs.
  In the app: `people/` (avatars, the profile card, color and picture pickers), Settings → Profile, the
  workspace's dialog, the invite card, counters on the limited fields, members grouped by role. The permission
  level is called "Yetki" / "Permission" in the UI; "role" is the new thing. Along the way: a job waiting for
  approval on another member's computer no longer rings, notifies or counts as waiting here; a finished job
  notifies; a counter inside a `<label>` changed the field's accessible name and broke `smoke.mjs`, so it
  stands beside the label; the profile form followed the settings as a whole and wiped what was being typed
  in the next field, so each field follows its own saved value. Covered by `profiles.test.ts` (pictures; two
  cores: the profile and its pictures arriving, a rename, the look, roles, what an invite shows before, after
  use and for a code nobody made; who may write which event; a hostile profile cleaned),
  `packages/protocol/test/profile.test.ts`, `apps/desktop/test/owner.test.ts` (whose a job and a notification
  are) and `e2e/profiles.mjs` (two apps: the profile with a picture, a color and a theme, the workspace's look
  and a role, friends, the invite card in their conversation and the join from it, each as the other sees
  them, a role given from the card, a new name reaching earlier messages). Not there: a profile per workspace,
  cropping a picture by hand, custom emoji and reactions, a role's order by drag, pictures and the profile
  card looked at on a real phone, reference images still do not travel between members (the same `/v1/blob`
  would carry them), and a notification's click does not yet open what it is about. **Installed on Kaan's
  computer the same day** (`Rumpus-Setup-0.9.0-alpha.0.exe` over the installation of 4.25, the data folder
  copied beside it first). The packaged build passes `smoke`, `profiles`, `layout` and
  `team`; its first `profiles` run found that the answer to one settings change took a later one back for a
  moment (a color picked right after a text field was left): answers and `settings.changed` are now held back
  while a later change of this window is on its way.
- 4.25 The phone's page as an installable web app (5.12), 2026-11-11, asked by Kaan: two things a real phone
  needs were missing, and no test saw it because the test's "phone" was a narrow desktop window. The page had no
  viewport tag, so a phone's browser would have laid it out 980 px wide and drawn it tiny (the phone layout,
  which goes by width, would not even have shown); and there was no web app manifest, so a browser could only
  bookmark it. Added: the viewport tag (`width=device-width`, `viewport-fit=cover` for the safe areas the
  layout already reserves), `manifest.webmanifest` (standalone, start at `/`, the graphite ground) with icons
  at 192 and 512 px, a maskable 512 px one (the mark inside the middle four fifths) and Apple's 180 px, all
  rendered by `pnpm icon` from the same drawing as the desktop icon; the theme color and the tags iOS reads.
  The shell arrives slightly enlarged, which for a moment made the page 2 px wider than the screen: the app's
  body now clips it, so a phone does not lay the page out wider. `e2e/phone.mjs` now makes its window a phone
  for the browser too (a mobile viewport and touch through the debugging protocol) and checks the page's width
  at once and settled, the manifest and every icon. **Tried on Kaan's computer the same day** (the first real
  installation): `Rumpus-Setup-0.9.0-alpha.0.exe` installed for the user; on its first start the data folder of an
  earlier build was moved to `%APPDATA%\Rumpus` (a copy kept beside it) and the workspace was there; the phone companion turned on and `tailscale serve`
  answered at the computer's tailnet name over HTTPS with a certificate that verifies; a browser window made a
  phone (mobile viewport, touch) paired through that address, was 390 px wide, in a secure context with its
  service worker, stayed paired after a reload, and Chromium listed no installability errors. The app was
  driven for this over its debugging port and started again without it afterwards. A phone that pairs now
  shows in an open Settings → Phone at once (`phones.changed` on pairing; it used to wait for the panel to be
  opened again). Not yet: an install on a real phone seen by a person (Kaan's phones were off the tailnet that
  night), iOS, and the newer pages (a race, a job's changes) looked at on a phone.
- 4.24 Races (5.18), 2026-11-11, the third of the three. `Races` (`packages/core/src/races.ts`, kept in
  `<workspace>/races.json` on the computer that started them; `races.start` / `stop` / `pick` / `close`,
  `race.changed`): worktrees under `<data>/worktrees/race-<id>-<n>` on branches `rumpus/race-<id>-<handle>`;
  each contestant is an ordinary job in a session of its own (its card data, its changes from 4.22, its live
  view), told that it is one of several and must not commit; when a job ends its worktree is committed to its
  branch under the agent's name (the person's hooks are not run for it) and it gets its place; when all have
  ended the race is ready. Keeping one runs `git merge --squash` of its branch in the main folder: refused
  beforehand when the main folder has staged changes, and undone (`reset --merge`) when it does not apply, so a
  failed attempt leaves the folder as it was; then the worktrees are removed, never by force. Everything that
  writes a race goes through one queue per race and reads it again after every wait (the first run in the real
  app lost a job's id to an older copy: a quick contestant was being taken in while the next one started).
  Advisors do not comment on a race's jobs. In the app: the dialog (task, the agents in the order chosen, the
  repository), the card with a lane per contestant, Keep per lane, Keep none. Covered by `races.test.ts` (real
  git, two stand-in agents: worktrees, places, commits, a pick that lands staged, staged changes and a colliding
  file in the main folder, closing) and `e2e/channel.mjs` (a second agent, the dialog, both lanes with their
  changes, keeping one, the files staged in the main folder). Not there: other members do not see the race card
  (they see the jobs), a race across members' agents, running a check on each result, and a real CLI run. Along
  the way: the mention chip in the routine form put the caret after the mention a frame late, so what was typed
  at once landed in front of it; it is immediate now.
- 4.23 Effects that show what happens (7), 2026-11-11, the second of the three: each one stands for a change of
  state, none decorates. **The live view grows out of its job's card** and goes back into it (`LiveView`: the
  panel is laid over the card with a transform and springs to its place, its contents come once it has its
  shape; a plain slide when the card is not in sight, a fade with reduced motion), and the card whose live view
  is open is outlined in the accent. **A board card that changes column without this window doing it** (an agent
  through its tools, a job starting or ending, another member) is outlined for a moment while it travels; cards
  already moved between columns by layout animation. **The taskbar** (`shell:setActivity`, from the shell's page
  only): a moving bar while this computer's agents run jobs, a held one and a round badge with their number
  (drawn by the page, checked and set as the overlay icon by the main process on Windows; the badge count
  elsewhere) while jobs wait for approval, and the window's button flashes when one is added while the window
  is elsewhere. **Sounds** (`sounds.ts`, Settings → General → App sounds, on by default): short tones made with
  Web Audio, no files: a job that ended well (up a fifth), one that failed (down, lower), one that starts to
  wait for approval (a note twice), a request to join (three notes up), another member's message while the app
  is in the background (one note); the same sound at most once in 400 ms; with sounds on, the system's
  notification for the same thing is silent. Covered by `e2e/channel.mjs` (the marked card and the panel
  leaving the page, the sounds through a mark the page keeps of the last one, what the main process asked of
  the taskbar, the moved card). Frames taken during the panel's flight were looked at once by hand. Not there:
  the line between two avatars when work is handed over, the counters that roll, hold-to-allow for risky
  approvals, a look at the taskbar badge itself (the test sees the calls, not the taskbar).
- 4.22 What a job changed, and undo (5.3), 2026-11-11: the first of three things Kaan agreed on that day (then an
  effects pass: the card that grows into the live view, the board card that moves by itself, the taskbar, sounds;
  then the race: one task to several agents in worktrees of their own, compared side by side). `Snapshots`
  (`packages/core/src/snapshots.ts`): before a job's first step and after its end the agent's folder is added to
  an index of its own (a copy of the person's, so little is read again; the person's index and files are never
  touched, and git takes no optional locks), written as a tree and kept as a commit under
  `refs/rumpus/jobs/<job>/before|after`, refs that git neither shows nor pushes by itself; the latest 40 jobs of a
  repository are kept, a job that changed nothing keeps none, and a folder with more than 5000 files git does
  not know is not snapshotted. The first snapshot is taken while the CLI starts and the agent gets its request
  only once it is there (six git calls, under a second on Windows). The difference of the two trees inside the agent's folder becomes `job.changes`
  (path, added / changed / deleted, lines, binary; at most 300 files), a moment after the job ended, also for a
  stopped or failed one, and goes to the other members with the job. `jobs.diff` gives one file's hunks;
  `jobs.undo` writes the `before` content of the files named (or all) back, removes files the job added, and skips
  a file that is no longer as the job left it; a file that had plain LF endings comes back with them where git
  would write CRLF. On the card: Changes with the count and lines, the files, a diff per file, Undo per file and
  Undo all (asked once more). Not there: folders that are no git repository (the default desktop folder among
  them), what a person or another job changed in the same folder while the job ran (it counts as the job's), and
  taking an undo back. Covered by `snapshots.test.ts` (real git: the person's staged and unknown files left alone,
  a subfolder of a repository, no commit yet, line endings, through the core with a stand-in CLI) and
  `e2e/channel.mjs` (the fake CLI edits a file and adds one; the list, a diff, undo of one file and of all, a
  clean `git status` afterwards). Not yet tried with a real CLI.
- 4.21 The name, Rumpus (2026-11-11). `BRAND` holds the name, the slug (`rumpus`: the MCP server agents see,
  `mcp__rumpus__*`; git branch prefixes, `rumpus/goal-…`; the link scheme, `rumpus://join/…`) and the app id
  (`io.github.kaanisthatyou.rumpus`). Invite codes, links and data folders of earlier builds are still accepted.
  Places that had the name written by hand now take it from `BRAND` (the launcher, About, the system author in the
  channel, the palette and the search tools, the invite prefix in the join dialog's hint); the installer config,
  `productName`, the page title, the phone's service worker, the web app manifest and `e2e/locale.mjs` still hold
  it as text. Checked: `pnpm check`, all seven e2e scripts against the built app, and `Rumpus-Setup-0.9.0-alpha.0.exe`
  built with its unpacked app passing `smoke` and `team` (a `rumpus://` link through a second copy).
- 4.20 Sign-in for remote connectors (5.9), 2026-11-11: a remote server that answers 401 (and has no
  `Authorization` header of the person's own) shows "sign-in needed" with a Sign in button. `connectors.signIn`
  asks the server without a token, reads the protected-resource metadata its challenge names (RFC 9728; else the
  well-known places; else the server is its own authorization server), then the authorization server's metadata
  (RFC 8414, or OpenID's), registers the app there as a public client for one redirect address (RFC 7591), opens
  the system browser, and takes the code on a one-shot listener at `http://127.0.0.1:<port>/callback` with PKCE
  (S256), a 256-bit state, the `resource` parameter (RFC 8707) and the `iss` check (RFC 9207). Refused: metadata
  about another site, an issuer that is not the one named, a server without S256, endpoints that are not https
  (http only on this computer and private networks), redirects anywhere on the way, and on the listener another
  path, method or Host, a parameter given twice, a wrong state, and a page's script instead of a navigation
  (`Sec-Fetch-Mode`; this stands where 5.9 says Referer). Tokens and a client secret are sealed like other secrets
  (`connectors.json`; the page gets only `needed` / `waiting` / `signed_in` and the issuer); a token with under
  a minute left, or one the server refuses, is renewed first (requests at the same moment share one renewal, a
  rotated refresh token is kept); when the grant has ended the connector shows it and its agents lose the tools.
  Sign out forgets the tokens here (the server is not told: no revocation yet). The registered client is kept
  and used again while its port is free. For services that register no apps: a client id entered by hand in the
  connector's form, with the fixed redirect address `http://127.0.0.1:47650/callback`. The catalog has Notion and
  Linear (13 entries), marked `signIn`. Covered by unit tests against a stand-in server and authorization server
  (`oauth.test.ts`, `fixtures/fake-oauth-mcp.mjs`: the whole sign-in, renewal, an ended grant, every refusal, a
  client id by hand), `e2e/channel.mjs` (the card through needed, waiting, signed in, signed out; the script
  goes to the copied link as the browser would) and, with `RUMPUS_REAL_REMOTE=1`, the public metadata of Notion's
  and Linear's real servers (the 401, the metadata, a registration endpoint; nothing registered, nobody signed
  in). **Not yet: a real sign-in at a real service** (it needs a person at the browser), Client ID Metadata
  Documents (they need a public https address for the document, so they wait for the public repository), token
  revocation, and a workspace's own allowlist, MCPB and the tool-decision log as before.
- 4.19 The shell, the agent form and personal settings (5.2, 5.3, 5.14, 7), 2026-11-11, from Kaan's notes after
  using 0.9.0: text ran out of the board and the idea status control in a narrower window, a folder had to be
  picked for every agent, and there was little to make the app one's own. Built: the adaptive shell (crew strip,
  the panel and the live view over the page in a narrow window, a channel list that hides, container queries for
  the board, records and overview, a segmented control that wraps), the default agent folder (`system.info` gives
  it, `RUMPUS_DESKTOP_DIR` from the main process, a setting over it), character presets (`traits` on the agent,
  `cleanTraits` / `traitsPrompt`, a session restarts when they change), the look and layout settings (three more
  accents, text size through `shell:setZoom` with the title bar and the quick-entry window following, density,
  time format, start page, notifications). Covered by unit tests (`traits.test.ts`: the presets, the prompt, the
  default folder, old settings files) and `e2e/layout.mjs` (an agent without a folder, presets in the prompt
  preview, every look setting, the strip and the panel over the page at 960 px, columns that keep their width,
  the hidden channel list, a restart). `e2e/tour.mjs` walks every page at several window sizes for looking at
  layouts (no assertions). Not yet: the same pass over the dialogs' own layouts below 760 px (the phone), and a
  real CLI run with presets (they are prompt text only).

## 9. Risks

- **Terms and billing move** (Anthropic's billing for `claude -p` changed twice in 2026; Google bans OAuth reuse):
  API-key mode for every driver, the vendors' current policy linked in the app, written confirmation asked before
  wide release.
- **CLI output formats change:** contract tests on pinned versions, capability detection, version warnings.
- **Tailscale is a hurdle for non-technical people:** a guided flow (install, sign in, invite to the tailnet or
  share the device); an embedded Tailscale (tsnet sidecar) only if it is still the main drop-off. No relay.
- **Members who are rarely online together** sync late; an always-on peer solves it for teams that need it: the
  app in the tray, or the keeper on a machine that stays up (4.29). Without either, a message waits on its
  author's computer, and the author sees that it does (the clock mark).
- **Advisor cost runaway:** budgets, bot-turn caps, free providers by default, spend per bot.
- **Prompt injection through chat and records:** untrusted marking, others capped at read, scans on memory.
- **Scope:** this is a lot; phases ship on their own and each one is used before the next starts.
- **Code signing:** SignPath eligibility is not guaranteed; fallback is a paid certificate.

## 10. Open questions

From 2026-11-11, for the owners:

- **The name.** Rumpus since 2026-11-11. No trademark search has been made yet; a new name is a change to
  `brand.ts`, the icon, `electron-builder.yml`, `productName` in `apps/desktop/package.json`, the page title, `sw.js`
  and `e2e/locale.mjs`.
- **Earning money.** Kaan (2026-11-10): the product could be published and earn money. The plan so far says
  Apache-2.0 with no hosted service. Ways that fit it: paid signed builds with updates and support while the source
  stays open; a paid team tier (more than a few members, an always-on peer, audit log) on an open core; paid packs
  (specialist sets, connector bundles). Not decided; nothing in the code assumes any of them.
- **Routines and principle 3.** Routines were added as a person's standing request. If the owners read "only a
  person starts work" more strictly, routines are one switch to remove.
- **The repository** is `kaanisthatyou/rumpus`, public since 2026-11-13, and the landing page is at rumpus.lol.
  Still open: the installer is unsigned.
