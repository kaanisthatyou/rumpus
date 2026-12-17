# Agent cards and deeper agent customization — Spec
Date: 2026-12-17 · Status: done (Kaan waived the review: "do not wait for my approval, pause and review, start in 15 minutes, release it") · Owner: Felix

## Goal
Kaan wants Rumpus agents as customizable as characters in SillyTavern, and wants them shareable. Agents should
feel like members you shape, not settings you tolerate. Today the parts that exist are hard to find: the worker
template that makes every agent end with a summary is editable, yet Kaan did not know it was. So this release
adds depth (a knowledge book, examples, a greeting, a summary style, a template of the agent's own), a way to
share an agent as one file (an agent card, readable by SillyTavern too), and an agent form organised so each of
these can be found.

## Out of scope
- Advisors and specialists keep their own forms (specialists already copy and paste as text).
- A public card gallery or website; cards travel as files and the clipboard.
- SillyTavern's sampler presets, regex scripts, quick replies, author's note depth, prompt reordering.
- Any change to what an agent may do: a card never carries a folder, mode, access, account, spare, model or
  connectors (principles 2 and 4).
- The full UI tour after the release (Kaan, 2026-12-17).

## What changes

**New fields on an agent** (all optional, text only, owner-only like the rest; sync with the agent as today):
- `summary: 'always' | 'work' | 'never'`: how the agent closes a turn. The worker template's last line becomes
  the `{summary}` variable. Missing means `work`: a summary after work (files changed, commands run, a long task),
  only the answer for a question or a conversation.
- `template?: string`: the agent's own copy of the worker template (layer 2). Without it the workspace's applies.
- `greeting?: string`: posted once in the agent's own channel, as the agent, when that channel is made (create
  or import). No job, no quota.
- `examples?: string`: how it sounds, a few sample replies. Goes into its prompt as tone examples, never facts or
  instructions.
- `lore?: { keys: string[]; text: string; on: boolean }[]`: a knowledge book. An entry whose key appears in the
  request (or the last 4 channel messages sent with it) is added to that turn, as notes. Nothing is sent when no
  key matches, so it costs quota only when it helps.

**Agent card** (`rumpus: 'agent-card', v: 1`): name, handle, a note about it, traits, instructions, summary,
template, greeting, examples, lore, and the picture (in the PNG itself, or a data URL in JSON).
- Export from the agent form: PNG when the agent has a picture (the card inside, as SillyTavern does, plus a
  SillyTavern `chara` chunk so the same file opens there), else JSON. A second button copies the JSON.
- Import in the new-agent form: pick or drop a `.png` / `.json`, or paste JSON. Rumpus cards and SillyTavern
  cards (v1, v2 `chara_card_v2`, v3 `chara_card_v3`) fill the form; nothing is saved until the person saves.
  Mode stays read-only, folder empty, access owner-only.

**Agent form in tabs**: Identity (CLI, name, handle, folder, only-talk, mode, access, accounts, model) ·
Character (traits, instructions, examples, greeting) · Knowledge (lore) · Working (summary, own template, fresh
sessions, reminders, a preview of the exact prompt). Every hint says where else a setting lives.

## Acceptance
- [x] A1: An agent with `summary: 'never'` gets the "no closing summary" line in its system prompt; one without the
      field gets the `work` line; `always` gets today's line. A workspace template edited before this release
      still works (its literal line stays) and Settings offers the new default.
- [x] A2: An agent's own template replaces the workspace's for that agent only.
- [x] A3: A lore entry whose key is in the request is in that turn's prompt; one whose key is not, or that is off,
      is not; at most 4 entries and 6000 characters per turn; matching ignores case and Turkish dotted/dotless I.
- [x] A4: A new agent with a greeting has it as the first message of its channel, authored by the agent.
- [x] A5: Export then import gives back the same name, traits, instructions, summary, template, greeting,
      examples, lore (round trip, unit test on the card functions, JSON and PNG).
- [x] A6: A SillyTavern v2 PNG and a v3 JSON import with name, description, personality, scenario, first message,
      example messages and character book mapped; `{{char}}` and `{{user}}` become the agent's name and `{user}`.
- [x] A7: A card with a mode, folder, access or any unknown field imports without them; lengths over the limits
      are cut or refused; nothing is saved without the person's Save.
- [x] A8: `pnpm check` passes; `e2e/channel.mjs`, `e2e/layout.mjs`, `e2e/nudges.mjs`, `e2e/specialists.mjs` pass
      with the tabbed form.
- [ ] A9: Released as 0.10.0 with a CHANGELOG section; the tag's Release workflow starts.

## Evidence
- A1–A3, A5–A7 → Vitest (`packages/core/test/cards.test.ts`, `prompts` cases in `traits.test.ts` or a new
  `customize.test.ts`), run in this session.
- A4 → a core test on `saveAgent`.
- A8 → command output.
- A9 → `git push` output and `gh run list`.

## Decisions
- Default summary style becomes `work` for every agent (Felix, from Kaan's complaint that chat turns got summaries).
- Lore goes into the turn, not the system prompt: Claude Code keeps a resumed conversation's prompt, and a turn
  is where the matching words are (Felix).
- Cards carry no rights; an imported card is untrusted text the person reviews in the form (Felix, principle 2).
- PNG export writes both our chunk and a SillyTavern `chara` chunk (Felix: the same file works in both, which helps
  people find Rumpus).
- Release is a minor version, 0.10.0 (Felix: new fields and a new file format).

## Risks
- The agent form's e2e scripts break with tabs: updated in the same change.
- Sync: the new fields come from other members' computers like the rest of an agent; they are cleaned where
  applied and only the owner's computer turns them into prompts.
- Push and release: Kaan asked for it in this request (2026-12-17).
