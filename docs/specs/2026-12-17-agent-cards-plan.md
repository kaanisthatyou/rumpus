# Agent cards and deeper agent customization — Plan
Spec: docs/specs/2026-12-17-agent-cards.md
Approach: new optional fields on `Agent`, used in `prompts.ts` (system prompt) and `jobs.ts` (turn); card
encode/decode as pure functions in `packages/protocol` (shared by core tests and the renderer); the agent form
gets tabs and two card buttons; main gets one `shell:saveFile` handler.

## Files
- New: `packages/protocol/src/cards.ts` — card type, `toCard`, `parseCard` (Rumpus + SillyTavern v1/v2/v3),
  `toTavern`, PNG text chunks (`pngTexts`, `withPngTexts`, CRC32), `matchLore`.
- New: `packages/core/test/cards.test.ts`, `packages/core/test/customize.test.ts`.
- Change: `packages/protocol/src/workspace.ts` — schema + `Agent` fields; `index.ts` export.
- Change: `packages/core/src/prompts.ts` — `{summary}`, per-agent template, examples; `lorePrompt`.
- Change: `packages/core/src/jobs.ts` — lore block in the turn.
- Change: `packages/core/src/server.ts` — `saveAgent` keeps the fields, posts the greeting.
- Change: `packages/core/src/instructions.ts` — default worker text follows the new template (diff offer).
- Change: `apps/desktop/src/main/index.ts`, `preload`, `shared/bridge.ts` — `shell.saveFile(name, bytes)`.
- Change: `apps/desktop/src/renderer/src/agents/AgentDialog.tsx` (+ `fields.tsx` for `LoreField`) — tabs, fields,
  import/export; locales tr/en.
- Change: e2e `layout.mjs`, `nudges.mjs` — open the right tab.
- Change: `PLAN.md` 5.28, `CHANGELOG.md`, version 0.10.0.

## Steps
### S1: protocol fields + card functions (A5, A6, A7)
- [x] `AgentInputSchema`: `summary` enum, `template` ≤20000, `greeting` ≤2000, `examples` ≤4000, `lore` ≤64 ×
      `{keys: 1–8 × ≤40, text ≤2000, on}`.
- [x] `cards.ts` functions; tests for round trip, ST v2 PNG, v3 JSON, unknown fields dropped.
### S2: prompts + lore (A1, A2, A3)
- [x] `SUMMARY_TEXT`, `{summary}` in `WORKER_TEMPLATE`, `systemPrompt` uses `agent.template ?? layers.worker`,
      examples section; `lorePrompt(agent, texts)`; jobs adds it.
- [x] Tests in `customize.test.ts`.
### S3: core save + greeting (A4)
- [x] `saveAgent` copies fields; when it creates the agent's channel and the greeting is set, commits a message
      from the agent. Test.
### S4: UI (A7, A8)
- [x] Tabs, fields, preview, import (file input, drop, paste), export (PNG/JSON, copy); `shell.saveFile`.
- [x] Locales both; `pnpm check:copy`.
### S5: verify + release (A8, A9)
- [x] `pnpm check`; build; e2e channel, layout, nudges, specialists.
- [x] PLAN.md, CHANGELOG, bump 0.10.0, commit, tag, push.

## Watch out
- A worker template edited before the release keeps its literal summary line: `{summary}` only in the default.
- A card's `{{user}}` must not become a fill variable that leaks: only `{user}` and `{agent}` are filled.
- PNG chunks: keep `IEND` last, insert text chunks before it; refuse files over 8 MB before parsing.
