# Design

## Context

The existing task branch already contains the accepted live commits. The branch is a release candidate to review, not a series to replay or squash. The deferred work is glossary and behavior reconciliation, the PC verification tool, targeted testing, and narrowly scoped cleanup if the checks justify it.

## Goals / Non-Goals

- Keep the existing commit identities and one review into the default branch. The approval draft links one OpenSpec change.
- Describe observed behavior and retain failure and ownership boundaries. Do not change the primary checkout, live panels, headset or private workspace.
- Do not add a renderer choice, promise simultaneous input, rework package launch, relax admission or signing checks, or bring in downloaded helpers.

## Decisions

- Verify the live tip and remote base, keep the already managed task branch, and preflight the complete plan before its first publication. The existing active change in the base is not part of this delivery.
- Run the same pinned `pnpm check:types` in this checkout and in a clone under `.artifacts/` pinned to the remote default commit, with separate dependency installations and no links to the live checkout. Record both root and gallery diagnostics even if the script stops at the first failing project. Leave unrelated findings alone unless a required check cannot pass. Group any minimal cleanup in one commit.
- The headset PC check should recognize both owned launch paths and their frame evidence: do not infer a frame or automatic entry from the panel's Running label. Prompt for Enter when the browser path needs it; distinguish an in-place update from a full reload that requires a fresh draw. Use the existing disposable-copy pattern. Unit and integration checks use test doubles, not the physical device.
- Explain how Play prepares the selected build or development server, how the optional launcher is offered and falls back, and what Stop owns. Use the current licence copy in user-facing docs; keep generic capability language in specs. Keep preparation optimizations and bounded timing history separate from claims about perceived or physical speed.
- Cover the AI storage views, selected-key model rules and relay UI without exposing credentials. Preserve workspace-only edits and the distinction between reorderable presets and immutable built-in preset values. Document only the committed UI Kit options, not changes made solely in a private app.
- Audit the full branch range including intermediate commits, not just the tip diff, before publishing. Report any ambiguous material rather than pushing it. Run the required targeted areas in independent, low-concurrency groups and describe tooling or physical skips. Publish the final checked body with Acceptance after approval, without marking ready or merging.

## Risks / Trade-offs

- First Play with the development launcher can fail when the headset is asleep because the system browser can crash; retry and fallback do not dismiss the system crash dialog. Physical prevention remains separate work.
- The browser fallback needs Enter and can report Running before drawing; physical device and packaged immersive acceptance are distinct from stand-in results.
- A checkout that resolves dependencies through the live checkout can misattribute old type errors. Separate installs and per-project logs are necessary to make the comparison meaningful.
