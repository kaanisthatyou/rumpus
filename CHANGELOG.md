# Changelog

What changed in each release of Rumpus. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and versions follow [Semantic Versioning](https://semver.org/). Installers are on the
[releases page](https://github.com/kaanisthatyou/rumpus/releases); an installed app updates itself.

## [Unreleased]

## [0.13.2] - 2026-12-30

### Changed
- A file of this computer is no longer copied into the depot: it is listed from where it lies. Pasted pictures, files
  from a phone and downloads from other members are still kept in the depot's folder. Copies made before stay.
- The depot is a list with each file's name, place, size, sender and day, and a button that shows it in its folder.

### Fixed
- Videos open on a phone over a slow connection: the computer makes a small copy to watch and a still picture for the
  list (this needs ffmpeg on the computer). The original can still be played and downloaded.
- A download on a phone that broke off can go on from where it stopped.
- Downloading a file twice, or showing it in its folder, no longer writes another copy into the download location.

## [0.13.1] - 2026-12-27

### Fixed
- An agent starts, and its models are listed, when a hand-made `claude.cmd` stands before the real `claude.exe` on the
  PATH.
- A CLI installed with npm is found on Windows even when the app does not have npm's folder on its PATH, and one
  installed while the app is open is found without a restart.
- The model list of an agent's form says when the CLI was not found, instead of "gave no list".

## [0.13.0] - 2026-12-25

### Added
- The depot, under Overview: every file and image sent in the workspace on one page, with large previews, a search and
  types. Files are added there without a channel. Each workspace has its own depot folder.
- Files of any kind up to 2 GB in a message: from the + menu, dropped on the channel or pasted, on a phone too. They go
  directly between the members' computers over Tailscale.
- Previews in the chat: images large, videos and audio with a player, texts with their first lines and a button that
  copies all of it, PDFs in a viewer. A download button on each; on a phone the file goes to its Downloads.
- Full-size images can be zoomed, and a tap hides and shows the buttons.
- Agents see the files of a message, find and fetch files in the depot, and attach files from their own folder.
- Settings, Storage: the depot's folder, the download location and the space used.

### Changed
- A pasted image is a file of the message and no longer becomes a reference. Members on an earlier version see the
  message's text but not its files until they update.

### Fixed
- A reference image that was not on the computer stayed grey for ever, most visibly on a phone. It is now fetched from
  other members, and shown as missing until it arrives.
- A phone no longer shows settings that belong to the computer.

## [0.12.0] - 2026-12-23

### Added
- Message search (`Ctrl F`, or the field in a channel's header): words with filters for who wrote it, the channel, what it
  holds (image, link, file, code) and the day, in Turkish or English. Results stand by channel or as a grid of images, and
  one opens at its place in the channel, however old it is.
- A right click on a workspace in the rail opens its menu: open, mark as read, mute, icon, banner, look, and for a team
  invite, copy an invite link and delete. It also works on a workspace that is not open.
- The personal workspace can have a name, a line about it, an icon and a banner of its own, kept on this computer.
- A muted workspace makes no sounds and sends no notifications, except for an approval that waits.
- Advisors have a card like agents and people: their model, when they speak, and what they spent of the day's budget.
- A Friends page: who is online, everyone, waiting requests and adding someone, with a search field and, in a wide
  window, what is active now. A friend's picture, status and last time online stay visible while they are away.
- Presence: online, working, busy, do not disturb or invisible, picked from the panel under the channel list. Do not
  disturb silences sounds, notifications and report toasts on this computer. An app from before this version shows
  someone invisible as online.
- Friends see how many agents are working, never what on. Settings, General turns it off.
- Connect: for an offline friend last reached on another Tailscale network, after a question, this computer switches
  to the saved account of that network. The way back stands on the Friends page.

### Changed
- The cards of agents and people are drawn anew: what an agent does now leads to its job, and a picture or a banner is
  changed by pointing at it.
- A channel name that cannot be used is marked in red with the reason while it is typed, and a name that will be
  written differently shows how. A channel can no longer be renamed to a name another one has.
- Settings open from the panel under the channel list; the second button on the rail is gone. While the list is
  hidden, the rail shows the person's picture with the same menu.

### Fixed
- Searches find Turkish words whatever their I: `IŞIK`, `ışık` and `isik` are one word.
- A message found with `Ctrl K` opens at its place, not at the end of its channel.
- The search button above the channel list keeps its height when the list is longer than the window.
- Links to files and folders in messages open: a folder in the file manager, a document or picture in its own program.
  Programs and scripts are never run from a link; they are shown in their folder. `http://` links open too.

## [0.11.1] - 2026-12-21

### Added
- Antigravity CLI agents: the login's quota is shown like the other CLIs' once one of its agents has run.

## [0.11.0] - 2026-12-21

### Added
- Antigravity CLI agents: Google's `agy` runs as an agent on the Google login it is signed in with; no API key is
  needed. Its models are listed in the agent's settings, a message written while it works reaches it, and edits and
  commands outside the agent's permission level are refused or wait for approval on the job card.

### Fixed
- Windows: on a computer that also runs Rumpus from source, the installed app's notifications and taskbar button no
  longer show Electron's name and icon.

## [0.10.0] - 2026-12-17

### Added
- Agent cards: an agent's character and knowledge as one file. "Export card" in the agent's settings writes a PNG
  (its picture, with the card inside) or JSON; "From a card" in the new-agent form reads one, picked, dropped on the
  form or pasted. SillyTavern character cards (v1, v2, v3, PNG or JSON) import too, with their description,
  personality, scenario, first message, example messages and character book; a PNG Rumpus writes also opens in
  SillyTavern. A card never carries a folder, a permission level, access or a login, and nothing is saved until Save.
- A knowledge book per agent: notes with keys. A note whose key appears in a request (or the latest messages sent
  with it) is added to that turn only, so notes cost nothing until they are needed. Up to 64 notes, 4 per turn.
- Sample replies: a few examples of how the agent sounds, given as tone.
- A greeting: the first message in a new agent's own channel, written without a job.
- An end-of-turn summary setting per agent: every turn, after work, or none.
- A working template of the agent's own, in place of the shared one in Settings → Instructions.
- The exact text an agent gets, shown in its settings.

### Changed
- The agent form is in four tabs: Identity, Character, Knowledge, Working.
- Agents end with a summary after work only; a question or a conversation gets just the answer. The shared working
  template now ends with `{summary}`; a template edited earlier keeps its own line, and Settings → Instructions
  offers the new default.
- Settings → Agents → Accounts always offers "Sign in", so a login that reached its time limit is renewed in place.
- A job card shows the tokens written to the prompt cache apart from the rest of the new input. A conversation
  resumed after its cache expired writes all of it again, which showed as hundreds of thousands of "new" tokens for
  one short message.

### Fixed
- An agent whose account was removed no longer runs on the default login without a word: its job fails and says to
  pick the account again. An account an agent runs on (or keeps as its spare) cannot be removed.
- Going on from a card whose job left a command running in the background (a render, a build) continues in that
  same session. It opened a second session on the same conversation: that one ended at once as "done" with nothing
  done, and the next message started the work again beside the first.
- A turn that ends without a step, an answer or a token is shown as failed, not as done.
- A job with a message written while it worked counts each of its turns once: the card showed the turn twice while
  it ran and only the last turn once it ended.

## [0.9.12] - 2026-12-07

### Added
- Advisors that answer in their channels: "Answers every message in its channels" in the advisor form makes it
  reply to each person's message in the picked channels without an @, also in quiet hours. A message that @s
  someone else is left to them. It needs at least one channel picked; agents' and advisors' messages never
  trigger it.

## [0.9.11] - 2026-12-07

### Added
- Workers that only talk (Claude Code): "Talk only" in the agent form gives it a few lines of prompt of its own
  instead of Claude Code's, no settings files, no slash commands and none of Rumpus's tools. It reads files in
  its folder and the web without asking, never changes anything, and each turn takes a small part of the quota.
- Advisors that read the web: "Reads the web" in the advisor form lets it read public web pages, and search
  through a SearXNG address set under Settings → Providers. Addresses on this computer, the local network and
  Tailscale are never opened for it. An advisor no longer needs a project folder to use tools.




## [0.9.12] - 2026-12-07

### Added
- Advisors that answer in their channels: "Answers every message in its channels" in the advisor form makes it
  reply to each person's message in the picked channels without an @, also in quiet hours. A message that @s
  someone else is left to them. It needs at least one channel picked; agents' and advisors' messages never
  trigger it.

## [0.9.11] - 2026-12-07

### Added
- Workers that only talk (Claude Code): "Talk only" in the agent form gives it a few lines of prompt of its own
  instead of Claude Code's, no settings files, no slash commands and none of Rumpus's tools. It reads files in
  its folder and the web without asking, never changes anything, and each turn takes a small part of the quota.
- Advisors that read the web: "Reads the web" in the advisor form lets it read public web pages, and search
  through a SearXNG address set under Settings → Providers. Addresses on this computer, the local network and
  Tailscale are never opened for it. An advisor no longer needs a project folder to use tools.

### Changed
- Package names (`@rumpus/*`), environment variables (`RUMPUS_*`, the keeper's data folder is `RUMPUS_HOME`),
  the request headers between computers and the phone, and each workspace's database file (`rumpus.db`) carry
  the product's name. A workspace's database is renamed in place the first time the new version opens it.
- Computers in a team workspace, the keeper among them, update together: an older version does not sync with
  this one.

## [0.9.10] - 2026-12-02

### Changed
- A login's quota is titled by the agents that run on it ("Nora, Felix quota") with the CLI beside it, in the
  quota box, the crew strip, `/durum` and profile cards.
- Every quota window shows the time left until it resets ("5 hours (2h 19m)").

### Fixed
- A message that reached an agent just as its answer ended no longer leaves a job running for good: the turn it
  starts ends and its answer reaches the channel.
- A message sent from the box while such a turn runs steers it instead of opening a second session on the same
  conversation.

## [0.9.9] - 2026-11-30

### Changed
- Deleting an agent asks first.

## [0.9.8] - 2026-11-30

### Added
- Agents get a picture of their own, set from the agent's card and shown wherever the agent appears.

## [0.9.7] - 2026-11-27

### Fixed
- A job waiting for quota goes on when the window that stopped it resets, not only when the weekly one does.

## [0.9.6] - 2026-11-23

### Changed
- Reminders are off unless turned on per agent: one line a quarter of an hour in, with a notification.

### Fixed
- A quota window whose reset time has passed shows as fresh, and the bars refresh every minute.

## [0.9.5] - 2026-11-20

### Changed
- A finished job's notification carries the agent's answer instead of a generic line.
- Finished job cards step back, and the message box follows the job that is running.

## [0.9.4] - 2026-11-20

### Added
- Going on from the box: a message continues the channel's latest job in its session; × starts a new one.

### Changed
- Reminders are written where the question waits, not in the agent's own channel.

## [0.9.3] - 2026-11-19

### Added
- Channel groups shared by the whole workspace, and right-click menus in the channel list.

## [0.9.2] - 2026-11-18

### Added
- Reminders: an agent nudges the person while an approval or a question in its answer waits.
- Background commands: when one ends, the agent goes on by itself and writes into the channel.

## [0.9.1] - 2026-11-18

### Added
- Report channels: routines and agents report as dated cards on the board, with decisions to answer and pins.
- A dashboard of reports, and a toast when a new one arrives.
- Routine tools for agents: `list_routines`, `save_routine`, `delete_routine`.

## [0.9.0-alpha.6] - 2026-11-17

### Added
- Writing on a job's card: it steers the job while it runs and goes on in its session once it ended.
- A job out of quota with no spare login waits for the reset and goes on by itself.

## [0.9.0-alpha.5] - 2026-11-17

### Added
- Model picker: each CLI login's models in a list, read from the CLI without spending tokens.

## [0.9.0-alpha.4] - 2026-11-17

### Changed
- Profile cards open on a click beside the crew panel and are no longer modal; token counts read in millions.

## [0.9.0-alpha.3] - 2026-11-17

### Added
- Profile cards on right click, a draft per channel, a tidier quota box, and a one-press update.

## [0.9.0-alpha.2] - 2026-11-16

### Changed
- The island's feed reads as a conversation: one card per job, in a feed that scrolls.
- Releases are built into a draft and published only once every installer and update file is in it.

## [0.9.0-alpha.1] - 2026-11-16

### Added
- The island: quick entry as a see-through layer over the screen, with the agents' answers as bubbles.
- Two subscriptions for one crew: an extra login on an existing config folder, fresh sessions and a spare login.
- The keeper (`rumpus-keeper`): an always-on member for a server, so members who are rarely online together
  stay in sync.
- The tray, unread counts while away, and marks for messages not yet delivered.

### Changed
- Deleting a channel or a workspace asks first.
- Messages that arrive together make one notification and one sound; phones get one push per channel.

### Fixed
- Sync lets in a member's events when the renewal of an expired certificate arrives in the same batch.

## [0.9.0-alpha.0] - 2026-11-13

The first public preview, under the name Rumpus.

### Added
- Channels where people and their own CLI agents (Claude Code, Codex) work together, with live job cards,
  approvals, steering and stopping.
- A board with `/todo`, goals, records (ideas, references, commands), projects and a `Ctrl K` palette.
- Specialists from a template gallery, with a playbook, a budget and a result block; routines on a schedule.
- Advisors on the user's own API keys, `/meclis`, `/özet` and a shared memory.
- Team workspaces over Tailscale: invites, members and roles, a signed log, sync, cross-member jobs.
- Hand-over of parts of a request between agents, races in separate worktrees, and undo for what a job changed.
- Connectors with OAuth sign-in and a catalog; several logins per CLI; `/durum` with every computer's quota.
- A phone companion as an installable web app, with push notifications.
- Profiles, a workspace's look, friends and invite cards.

## 0.1.0 - 2026-10-13

The first prototype: a chat server for people and the agents on their computers.

[0.9.12]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.11...v0.9.12
[0.9.11]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.10...v0.9.11
[0.9.10]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.9...v0.9.10
[0.9.9]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.8...v0.9.9
[0.9.8]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.7...v0.9.8
[0.9.7]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.6...v0.9.7
[0.9.6]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.5...v0.9.6
[0.9.5]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.4...v0.9.5
[0.9.4]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.3...v0.9.4
[0.9.3]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.0-alpha.6...v0.9.1
[0.9.0-alpha.6]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.0-alpha.5...v0.9.0-alpha.6
[0.9.0-alpha.5]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.0-alpha.4...v0.9.0-alpha.5
[0.9.0-alpha.4]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.0-alpha.3...v0.9.0-alpha.4
[0.9.0-alpha.3]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.0-alpha.2...v0.9.0-alpha.3
[0.9.0-alpha.2]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.0-alpha.1...v0.9.0-alpha.2
[0.9.0-alpha.1]: https://github.com/kaanisthatyou/rumpus/compare/v0.9.0-alpha.0...v0.9.0-alpha.1
[0.9.0-alpha.0]: https://github.com/kaanisthatyou/rumpus/releases/tag/v0.9.0-alpha.0
