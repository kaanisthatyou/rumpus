# Rumpus — rules for Claude

An open-source (Apache-2.0) desktop hub where people and the CLI coding agents they already have work together.
It is the general version of roblox-factory's Fabrika app. Owner: Kaan. This repo is separate on
purpose; never change roblox-factory for it.

- Reply to the user in **Turkish**. Everything in the repo is **English**. The UI has both languages
  (`apps/desktop/src/renderer/src/locales/tr.json` and `en.json`, always both).
- The product's name is **Rumpus** (`packages/protocol/src/brand.ts`, and `{{app}}` in the locale files); the slug
  `rumpus` is written out in package names (`@rumpus/*`), environment variables (`RUMPUS_*`), `window.rumpus`, wire
  headers and file names. Never write the product's name into UI strings or prompts by hand.
- **Read `PLAN.md` first**: decisions, principles, phases, and what the current phase contains. Research behind it
  is in `docs/research/`.
- Rumpus has **no agent of its own**. It drives the user's own CLIs (Claude Code, Codex, OpenCode...). Model calls
  of its own are only for advisors, memory upkeep and voice, on the user's API keys.
- **No relay and no hosted server**, now or later: solo needs nothing, teams connect over Tailscale.

## Layout

| What | Where |
|---|---|
| Contract between core and clients: settings schema, RPC methods and events, error codes | `packages/protocol` |
| Core logic, transport-agnostic: CLI detection, settings, workspace store (`node:sqlite`), CLI drivers, jobs, prompts, RPC server | `packages/core` |
| Design system "Grafit & tek vurgu": tokens, base CSS, components, line icons, motion presets | `packages/ui` |
| Electron main process: window, security, updater, IPC for what only main can do | `apps/desktop/src/main` |
| The core as an Electron utility process (one MessagePort per window) | `apps/desktop/src/core` |
| Preload bridge (`window.rumpus`) | `apps/desktop/src/preload`, types in `src/shared/bridge.ts` |
| The keeper: the core without a window, an always-on member for a server (`rumpus-keeper`) | `apps/keeper` |
| The UI: launcher, shell, settings, store, RPC client | `apps/desktop/src/renderer` |
| Real-app tests (launcher, shell, settings, restart; update from a local feed) | `apps/desktop/e2e` |
| Copy rules check, icon renderer | `scripts/` |

## Rules

- **Principles in PLAN.md section 3 are the product.** Safe defaults (agents read-only and owner-only), the owner's
  machine decides what an agent may do, only a person's message starts work, Rumpus never reads or copies a CLI's
  login files, no "Sign in with Claude/Gemini". Do not weaken them.
- **UI copy is impersonal** (PLAN.md 7.1): no `sen`/`siz` or `you`/`your`, no `!`, no emoji, no greetings or
  praise, the app never speaks as itself. Buttons are plain verbs or nouns. `pnpm check:copy` enforces part of it.
- Every refusal is a code (`CoreError('not_installed')`, list in `packages/protocol`) with a line in both locales
  under `errors.`.
- Icons are line SVGs from `packages/ui/src/icons.tsx`; never emoji or symbol characters as icons. Native controls
  (`<button>`, `<input type="radio">` in a `<label>`) over ARIA roles on divs.
- Motion explains state changes, stays short, and respects `prefers-reduced-motion` and the Motion setting.
- Renderer: sandboxed, context-isolated; it talks to the core over the MessagePort and to main only through
  `window.rumpus`. Main checks that IPC comes from the app's own page. Keep it that way.
- Supply chain: pnpm installs only versions older than 7 days (`minimumReleaseAge`) and pins them exactly. Install
  scripts run only for packages in `allowBuilds` (`pnpm-workspace.yaml`).

## After a change

1. `pnpm check` (Biome, TypeScript, Vitest, copy rules).
2. `pnpm e2e`: the real app with a temporary `RUMPUS_HOME`: `e2e/smoke.mjs` (launcher, shell, settings, restart)
   and `e2e/channel.mjs` (agents, jobs, live view, steer and stop, a background command that wakes the agent, board, palette, projects, a job's changes and undo, a race, restart) against
   `e2e/fake-claude.mjs`, a stand-in for Claude Code that costs no quota; `e2e/specialists.mjs` (a specialist from a template, its lesson and RESULT, the overview, unread marks, a
   routine); `e2e/reports.mjs` (the board's Reports page, a routine's report cards with images, the toast, a pin, answering a report and its decisions, the dashboard);
   `e2e/nudges.mjs` (an agent's reminders of a waiting approval, typing first, the button that stops them, the setting, with
   `RUMPUS_NUDGE_SCALE` shortening the minutes); `e2e/advisors.mjs` (providers, advisors)
   against `e2e/fake-provider.mjs`, a stand-in OpenAI-compatible server; `e2e/team.mjs` (two apps, invite, join,
   sync) and `e2e/profiles.mjs` (two apps: a profile with a picture, a workspace's look and roles, friends, the
   invite card) with `RUMPUS_PEER_HOST=127.0.0.1` instead of Tailscale; `e2e/files.mjs` (files sent, previewed,
   downloaded and taken off the depot's list, on the desktop and on a phone); `e2e/phone.mjs` (pairing a narrow window as a
   phone) with `RUMPUS_PHONE_PORT=0` instead of `tailscale serve`; `e2e/cards.mjs` (cards,
   channel names, the rail's menu, the personal look); `e2e/layout.mjs` (an agent without a folder,
   character presets, the look settings, the crew strip and the hidden channel list in a 960 px window) with
   `RUMPUS_DESKTOP_DIR=<folder>` instead of the real desktop. For a layout change also run `node e2e/tour.mjs`
   (after a build; not part of `pnpm e2e`): it walks every page at 960, 1280 and 1440 px and only takes
   screenshots (`test-results/tour-<width>-<page>.png`). Look at the screenshots in
   `apps/desktop/test-results/` before saying a UI change works. Spend real CLI quota only for a short probe: `e2e/real-specialist.mjs` (one Haiku job) for changes to specialists;
   `e2e/real-claude.mjs` (two Haiku turns) for driver changes, `RUMPUS_REAL_CODEX=<folder> vitest run
   packages/core/test/real-cli.test.ts` for Codex (no login needed, no tokens).
3. Packaging changes: `pnpm dist`, then `E2E_EXE=release/win-unpacked/Rumpus.exe node e2e/smoke.mjs` in
   `apps/desktop`. Updater changes: `e2e/update.mjs` (see its header).

## Gotchas

- Scripted edits: write the script to a file (the Write tool) and run it; a shell heredoc loses backslashes and
  breaks on apostrophes, and `String.replace` with a string replacement expands `$\`` and `$'`. After a broken
  edit never run `biome check --write` on the file: its fixes rewrite what the parser misread.
- A command line that ends in `| tail` or `| grep` hides a failing `pnpm check`; send the output to a file and
  chain the commit with `&&`.

- What several async steps write (a race, a job's changes) is read again after every `await` and written
  through one queue: a copy taken before a wait overwrote a newer one once (a race lost a job's id).

- A Zustand selector must return a stable value: no `.filter`, `.map`, `?? []` or object literals inside
  `useApp((s) => …)`. A new array on every call makes React re-render forever and the window stays blank (it
  happened twice). Select the stored value and derive with `useMemo`, or fall back to a module-level constant.

- The middle column (`.chat`) is a container for container queries (`shell/layout.css`), which can also make it
  the containing block of anything `position: fixed` inside it. Dialogs and overlays are rendered from `App.tsx`,
  outside it; keep it that way. Lay a page out with `@container page (max-width: …)`, not with the window's width:
  the page's room depends on the channel list and the crew panel, not only on the window.
- Nothing but the field's name goes inside a `<label>`: a character counter in it changed the field's accessible
  name and the e2e scripts (and screen readers) no longer found "Alan adı". `TextField`'s `counted` puts it beside.
- A form that keeps drafts follows each field's own saved value, never the settings object as a whole: saving
  one field changes the object and wiped what was being typed in the next (Settings → Profile).
- Class names are global: a new `.profile` took the launcher's `.profile { max-width: 440px }` (it is `.pform`
  now). Grep for a class before naming one.
- What other members' computers send is display data at best: clean every field where it is applied
  (`cleanProfile`, `store.apply`), keep a picture only under the hash of its own bytes, and never let a role, a
  color or a name decide what someone may do.
- An address another computer names (an invite, a friend code, a member's endpoint) is never fetched as written:
  every call to another person's app goes through `Core.peerClient` / `peerTarget` (an IP and port on Tailscale
  only). A new `fetch` to a host that came from someone else is a request forgery waiting to happen.
- The real-CLI probes (`e2e/real-claude.mjs`, `e2e/real-specialist.mjs`) are not part of `pnpm e2e` and go stale
  when the UI they click through changes; run them before a release, not only after driver changes.
- A notification, a sound and a "waiting" count are only for what is this person's (`agents/owner.ts`:
  `runsHere`, `concernsMe`, `senderOf`); a job waiting on another member's computer once rang everywhere.
- Two radios with the same label in one dialog break the e2e scripts' `choose(name)` (it happened with "Açık" for
  the light theme and a shown panel): give options distinct words.
- An update test must never install what it downloaded: the local test feed turns off install-on-quit. If a test
  build gets installed anyway, remove it with its own uninstaller from PowerShell.
- Git Bash rewrites `/S`-style arguments into paths. Run Windows installers, `taskkill` and similar from
  PowerShell (or set `MSYS_NO_PATHCONV=1`).
- Playwright's `page.screenshot` can hang on Electron windows; the e2e scripts use `webContents.capturePage()`.
- electron-builder's icon converter can fail for lack of memory; `pnpm icon` builds `icon.png` and `icon.ico`
  itself from `apps/desktop/build/icon.svg`.
- Releases: tag `v<version>` (matching `apps/desktop/package.json`) and the Release workflow builds the
  installers into a draft and publishes it only once every installer and update file is in it (an installed app
  once checked a release that had no `latest.yml` yet); installed apps update from them (the repository is public
  since 2026-11-13).
- Every release has a `## [<version>] - <date>` section in `CHANGELOG.md` (Added / Changed / Fixed, written for
  the people who use the app, not a list of commits): the workflow refuses a tag without one and publishes it as the
  release's page with the installers (`scripts/release-notes.mjs`). Write it in the commit that bumps the version.
- Commits here carry GitHub's private address (`git config user.email` in this clone), not a personal one: the
  history was rewritten once for that before the repository went public. A fresh clone needs the same setting.
