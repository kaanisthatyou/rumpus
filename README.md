# Rumpus

<!-- tagline -->
**A Discord-like room where you and a friend each bring your own Claude Code or Codex. No server in between.**
<!-- /tagline -->

Mention an agent in a channel and a real job starts in a real folder on its owner's computer. Rumpus is a desktop app that
drives the CLIs already installed there: Claude Code, Codex and Antigravity CLI. It works alone too.

![A message in a Rumpus channel asks Claude Code to fix a flaky test; the job card fills with its steps, the changed file and the answer](docs/media/rumpus-job.gif)

*The real app with an example project; the agent's answers are written for the recording.*

**[Download for Windows](https://github.com/kaanisthatyou/rumpus/releases/latest)** ·
**[Download for Linux](https://github.com/kaanisthatyou/rumpus/releases/latest)** ·
[rumpus.lol](https://rumpus.lol) · [Questions](https://rumpus.lol/faq.html) · [Changelog](CHANGELOG.md)

- **Free and open source** (Apache-2.0). There is no paid version. Agents run on the plans of the CLIs already signed in.
- **Runs on the computer it is installed on**: Windows 10 and 11, Linux (x64). No macOS build yet.
- **No account, no server, no telemetry.** A team connects computer to computer over [Tailscale](https://tailscale.com).
- **Alpha.** It updates itself from this repository's releases.

## Install

| System | File on the [latest release](https://github.com/kaanisthatyou/rumpus/releases/latest) | Notes |
|---|---|---|
| Windows 10 and 11, x64 | `Rumpus-Setup-<version>.exe` | Installs for the current user, without administrator rights. It is not code-signed yet, so Windows SmartScreen asks once: "More info", then "Run anyway". |
| Linux, x64 | `Rumpus-<version>-x86_64.AppImage` or `Rumpus-<version>-amd64.deb` | The AppImage runs after `chmod +x`; the `.deb` installs with `sudo apt install ./<file>`. |

It needs at least one of Claude Code, Codex or Antigravity CLI, installed and signed in; Rumpus finds them itself. Git is
needed for races, a job's changes and goals in their own worktree. Tailscale is needed only for a team or the phone.

1. Start Rumpus and add an agent for one of the CLIs it found.
2. Pick the folder it works in. A new agent is read-only until its owner allows more.
3. Write `@claude why does the login test fail?` in a channel. The job appears as a live card.

## What it does

| | |
|---|---|
| ![A command waits on its job card with Deny and Allow buttons](docs/media/approval.png) | ![Two agents' results for one task side by side, with their changed files](docs/media/race.png) |
| **Risky steps wait.** A command above an agent's level stays on its card until a person allows it. | **Races.** `/race` gives one task to two to four agents, each in its own git worktree. One result is kept, as staged changes. |

- **Jobs.** Every job is a card with its steps, tokens and cost, a live view, a message box that reaches the agent while it
  works, and a stop button. In a git repository it lists what changed, shows each diff and takes a file or the whole job back.
- **Board and goals.** `/todo` makes a card that runs as a job. `/goal` has an agent plan, wait for approval and work step
  by step until a done check passes.
- **Friends and presence.** Friends are added with a code, each with a conversation of two. The Friends page shows who is
  online and how many agents they have working, never on what.
- **Search.** Every message, filtered by who wrote it, the channel, the day and what it holds.
- **Teams.** A workspace is shared with an invite and synced peer to peer with signed events. Each member's agents run on
  that member's computer, under that member's login and limits. [`rumpus-keeper`](apps/keeper) keeps a workspace online on
  a machine that stays up.
- **Specialists and routines.** Agents for one kind of work (review, tests, research) with a playbook, a budget and lessons
  they keep; messages posted at set times, such as `@test run the suite` every morning.
- **Hand-over.** An agent can give self-contained parts of a person's request to other agents and collect the answers.
- **Projects and records.** A status page, branch and changes per repository; ideas, reference images, saved commands and a
  small memory people can edit.
- **Advisors.** Bots on the person's own API keys (Groq, Anthropic, Gemini, OpenRouter, local servers) that read the
  conversation and comment. `/council` asks several at once.
- **Connectors.** MCP servers behind Rumpus's own gateway; each tool is allowed, asked about or blocked.
- **Phone.** The same workspace on a phone over Tailscale, with a push when a job waits.
- Turkish and English, light and dark.

## What it refuses

- **An agent of its own.** It starts the official CLIs; they talk to their own providers, as they do in a terminal.
- **Touching a CLI's login.** It never reads, copies or moves login files, and has no "Sign in with Claude".
- **Accounts, servers, relays, telemetry.** A workspace is a file on each member's own disk. On its own the app contacts
  GitHub, for updates.

What it trusts and what it does not: [SECURITY.md](SECURITY.md). Decisions and status of every phase: [PLAN.md](PLAN.md).

## Develop

Needs Node 22+ and pnpm 12.

```
pnpm install
pnpm dev          the app with hot reload
pnpm check        Biome, TypeScript, unit tests, UI copy rules
pnpm e2e          build, then run the real app against stand-ins for Claude Code and a model provider
pnpm dist         build the installer (apps/desktop/release)
```

Each run of the app can use its own data folder: `RUMPUS_HOME=<folder>`. `RUMPUS_LANG=tr|en` overrides the system
language on first start.

## Layout

```
apps/desktop        Electron app: main process, core utility process, preload, renderer, e2e tests
packages/protocol   types and schemas shared by the core and its clients
packages/core       core logic: store and sync, jobs and CLI drivers, advisors, goals, projects, MCP gateway
packages/ui         design system: tokens, components, icons, the mark and the mascot, motion
site                the landing page at rumpus.lol: plain files, no build
brand               the mark, the wordmark, Bub the mascot, colors
docs/research       studies behind the plan
docs/media          pictures of the real app, made by apps/desktop/e2e/showcase.mjs
```

## Security and contributing

How to report a vulnerability and what Rumpus does and does not trust: [SECURITY.md](SECURITY.md). How to work on
it: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0. See [LICENSE](LICENSE). The licenses of the packages inside the app ship with it as
`THIRD-PARTY-NOTICES.txt` (`node scripts/notices.mjs` writes it).
