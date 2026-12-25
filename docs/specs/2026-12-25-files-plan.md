# Files — Plan
Spec: docs/specs/2026-12-25-files.md

> Built on 2026-12-25. Kept as it was planned; where it differs, the spec holds. Images go through the file store like
> everything else, `transfers.ts` became `depot.ts`, and the large-file check is a gated unit test, not an e2e script.
Approach: `Message` gets an optional `files` list beside `images`. Images up to 10 MB stay in the blob store and in
`images`, so older apps show them; everything else goes to a new file store in the folder the person picked. Members
fetch files in 2 MB pieces over the signed peer API that exists; phones download over the phone server with a
short-lived ticket. The Files page is a query over messages.

## Files
- New: `packages/core/src/files.ts` — `FileStore`: the folder, the local index, pieces, hash check.
- New: `packages/core/src/transfers.ts` — `Transfers`: downloads from members, resume, progress.
- New: `apps/desktop/src/renderer/src/files/FilesView.tsx`, `FileCard.tsx`, `files.css`.
- New: `packages/core/test/files.test.ts`, `apps/desktop/e2e/files.mjs`, `apps/desktop/e2e/files-large.mjs`.
- Change: `packages/protocol/src/workspace.ts` (`MessageFile`, limits), `index.ts` (RPC, events, error codes),
  the settings schema (`filesFolder`).
- Change: `packages/core/src/store.ts` — `messageExtra`, `message.edited`, local table `local_files`, list query.
- Change: `packages/core/src/server.ts` — RPC, `/v1/file`, `attach_file`, `fetchImages`, `send`.
- Change: `packages/core/src/jobs.ts` — a message's images and file paths in the turn.
- Change: `packages/core/src/phone.ts` — `GET /api/file/<ticket>`.
- Change: preload and `shared/bridge.ts` — `files.pathOf(file)`, `files.pick()`, `files.reveal()`; `web.ts` for phones.
- Change: `ChannelView.tsx`, `Reports.tsx` (previews, `Lightbox`), shell navigation, Settings, both locales.
- Change: `PLAN.md` 5.32, `CHANGELOG.md`.

## Steps
### S1: protocol and store (K1, K7, K10)
- [ ] `MessageFile { hash, name, size, mime? }`; `FILE_MAX_BYTES` 2 GiB, `MESSAGE_FILES_MAX` 8. `messageExtra` cleans it:
      64 hex characters, name at most 200 characters without path separators or control characters, whole size.
- [ ] `FILES_CHANNEL = 'files'`: a file dropped on the Files page is a message with this channel id and no channel
      behind it, so no new event type is needed. It is left out of unread counts, notifications, search by channel
      and what agents read. Test what 0.12.0 does with such a message (no notification, no crash).
- [ ] `message.edited` may carry the `files` and `images` that remain; absent means unchanged.
- [ ] On the first start of this version, messages received earlier with `files` get them from the stored events.
- [ ] Verify: tests for cleaning, for the edit, and for a store that ignores the field as 0.12.0 does.

### S2: file store (K8)
- [ ] `add(path)`: copies in a stream while hashing, returns a `MessageFile`. `open(hash)`: the path when its size
      and time still match the index, else the file counts as not here.
- [ ] `part(hash)`: a `.part` file with its length; `finish(hash, name)`: checks the hash, renames, adds `(2)` when
      the name is taken, writes `Zone.Identifier` on Windows. Reserved Windows names (`CON`, `NUL`) get a prefix.
- [ ] Verify: a wrong hash leaves nothing under the name; a file deleted by hand counts as not here.

### S3: between members (K3, K4, K5, K6, K11)
- [ ] `/v1/file { message, hash, offset }` → `{ data, size }`, 2 MB at a time. Allowed only when that message in that
      workspace carries the hash. `{ probe: true }` answers only whether it is here.
- [ ] `Transfers.start(message, hash)`: probes online members (4 s at most), sender first; takes pieces from the
      `.part` length on; changes to another member when one fails; event `file.progress` at most 4 times a second.
      Nobody has it: error `file_away` with the sender's name. One download at a time per file.
- [ ] `fetchImages` covers the newest 60 messages of every channel, not only reports.
- [ ] Verify: two cores in a test: a removed file is refused, resume after a cut, a removed member, a foreign workspace, nobody online.
- [ ] Verify: `node e2e/files-large.mjs` → same hash, memory growth printed and under 200 MB.

### S4: chat (K1)
- [ ] RPC `files.add { path }`, `files.addImage { dataUrl }`, `files.list`, `files.download`, `files.remove`;
      `messages.send` takes `images` and `files` and allows an empty text with them. `files.add` and
      `messages.send` with a path are refused from a phone.
- [ ] Composer: drop, paste, button, waiting items; pasting an image no longer makes a record.
- [ ] Previews: one large image, a grid for several, `FileCard` with states here / elsewhere / downloading / away;
      download on hover and focus, always visible on a phone; the same in `Lightbox`.
- [ ] Verify: `node e2e/files.mjs`; screenshots at 960 and 1280 px.

### S5: Files page and folder setting (K2, K10, K11)
- [ ] `FilesView`: grid for images, rows for files, search, filter, open the message, remove from the
      list (own files, with a confirm that says disk copies stay), show in folder, drop straight into the list; empty
      state. Settings: the folder. Changing it leaves old files where they are and
      still finds them.
- [ ] Verify: `e2e/files.mjs` finds an agent's image there; `pnpm check:copy`.

### S6: phone (K2)
- [ ] RPC `files.ticket { message, hash }` → a random address valid 5 minutes for that one file;
      `GET /api/file/<ticket>` streams it with `Range` and `Content-Disposition: attachment`.
- [ ] A file the PC lacks: the phone shows the PC's progress, then downloads.
- [ ] Verify: `e2e/phone.mjs` compares hashes; an old ticket and a ticket for a removed file get 403; a narrow-width screenshot.

### S7: agents (K9)
- [ ] `attach_file { path, caption? }`: the real path must be inside the agent's real folder. Agents without a
      folder of their own do not get the tool.
- [ ] A turn started by a message with images gets them as attachments; files as name, size and path, marked as
      information. What is not on this computer yet is fetched first, for at most 20 s, then named as missing.
- [ ] Verify: tests for `..`, an absolute path outside and a link that leads out.

### S8: finish (K7, K10, K12)
- [ ] `pnpm check`; build; e2e files, channel, reports, team, phone, layout. Independent scripts run side by side.
- [ ] By hand: the installed 0.12.0 in one workspace with this build; Kaan's phone.
- [ ] `PLAN.md`, `CHANGELOG.md`. Version, tag and push only after Kaan says so.

## Watch out
- **A gap in the event sequence.** No new event type anywhere in this work; the S1 test stands guard.
- **A file changed in the folder** after it was sent must not go out under its old hash: `open` checks size and time,
  and the receiver checks the hash.
- **The wrong workspace.** A download that ends after the person switched workspaces must land in, and be told to,
  the workspace it began in (`within(ws, …)`).
