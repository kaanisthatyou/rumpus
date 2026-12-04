# Launch quality gate

Goal: someone who has never seen Rumpus downloads it on a clean Windows, installs it, opens it and, **alone and without
Tailscale**, goes through a channel and a job card with one Claude Code agent from start to finish. Everything that
trips them up goes into the list below. Only bugs and rough edges get fixed here, no new features. **No launch until the
known-issues list is empty.**

Version under test: v0.9.10 (`Rumpus-Setup-0.9.10.exe`, GitHub Releases, 2026-12-02).

**Result for v0.9.10: passed** (Kaan, 2026-12-04: the install and first run went without trouble). Keep this walk as the
checklist before each release that changes install, first run or the solo flow.

## Machine (Kaan picks)

| Way | What it needs | Plus | Minus |
|---|---|---|---|
| A. Windows Sandbox | Elevated PowerShell: `Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All`, then a restart | A blank Windows on every start, nothing left behind | Claude Code login again every time |
| B. A new local user | Settings → Accounts → Other users → "rumpus-test" (local, not an administrator) | Closest to a real user, the login stays | Has to be removed afterwards |

On 2026-12-05 Sandbox is not installed on the office PC. Suggested: **A**, as clean as a new user and repeatable.

## Walk (at every step: time taken, a screenshot, what got in the way)

1. **Download:** site → download button → `.exe`. Does SmartScreen warn, and with what text? (Expected for an unsigned
   exe; the README should say so.)
2. **Install:** the installer, install location, desktop shortcut. Does it ask for administrator rights?
3. **First start:** on the empty screen, is it clear what to do? Is the language (TR/EN) picked right?
4. **No Claude Code yet:** try to add an agent while the CLI is missing. Is the `not_installed` refusal clear, does it
   show how to install?
5. **Install Claude Code and log in:** official installer or `npm i -g @anthropic-ai/claude-code`, then `claude` →
   login. Does Rumpus see it without a restart?
6. **Add an agent:** default level `read`; folder, character, instructions.
7. **Channel and message:** ask with `@agent`. Does text stream live, does a job card appear?
8. **Approval card:** set the level to `edit`, have the agent run a command. Do Allow and Deny work?
9. **Board:** can the agent add a card, can it be moved?
10. **Close and reopen:** are the channel, messages and agent still there, does the session go on with `--resume`?
11. **No Tailscale anywhere:** the solo walk must never ask for Tailscale or fail for lack of it (team screens aside).
12. **Uninstall:** does the uninstaller finish cleanly, what is left under `%APPDATA%`?

## Known issues

| # | Step | What happened | Weight | State |
|---|---|---|---|---|
| | | (none for v0.9.10) | | |

Weight: **blocker** (the walk stops) · **rough** (it goes on, but a new user gets stuck) · **cosmetic**.
For launch, blockers and rough edges must be zero.
