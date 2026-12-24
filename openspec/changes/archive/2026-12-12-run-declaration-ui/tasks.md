# Tasks

Read design.md's Start here first, then its "What this PR delivered / what remains". This change delivers outcome 1 only; the old outcomes 2 and 3 move to two follow-up pull requests (their tasks are kept verbatim in design.md). Browser-to-unit migration and Headset packaging policy are separately owned.

## 1. Thin declaration-driven Run fields, feature tabs and state adapters

- [x] 1.1 Correct `ui/shared/models/platform-state.d.ts` to model carried rebase receipts with discriminated state before page wiring; add a focused strict type fixture and runtime correspondence case, and pass that fixture plus `pnpm check:types` without changing the existing rebase/owner regressions.
- [x] 1.2 Connect server-owned registry identities and declaration context to one Run/dialog descriptor renderer in `ui/pages/app.js`, removing the display/input/Headset/separate switch factories; declare the missing running locks and pass fast model/baseline tests plus focused field-layout/focus browser checks with unchanged labels, defaults, tooltips and Dev server placement.
- [x] 1.3 Execute parameter/selection/save/order effects through thin page/SettingsWriter adapters with generation-bound completions; add focused pure and Node adapter traces for rapid parent/child edits, 400/409/throw, press-during-rebase, surface switches, reloads, pins and independent projects, verifying optimistic state, rollback and busy completion without timers as state proof.
- [x] 1.4 Render Mouse/Hands/LEFT/RIGHT/Debug and remembered active-tab effects from built-in/public Headset declaration predicates, including selected Build presets; pass visibility/rollback models and actual tab/drag/width browser seams, preserving Publish card absence, Headset Run refusal, non-Headset Embedded, slots and native drag presentation, and document wiring/legitimate launch-only guards in current development docs.
