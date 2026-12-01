# Design

## Context

See proposal.md for the integrated motivation and spec deltas for the product contract. This is the single planning record for already implemented PR 100, consolidating four approved feature plans without changing their product scope. Startup, jobs, workspace discovery, Hands and the runtime already have reusable boundaries; the implementation extends those instead of adding independent lifecycles or plugin-specific behavior.

## Goals / Non-Goals

**Goals:** preserve the tested implementation, describe all five PR outcomes coherently, retain scenario coverage across modified requirements, and give delivery automation one complete association.

**Non-Goals:** unrelated product behavior, diagnosing the original reported Pull hang, rollback of completed checkout changes, cancellation of desktop prerequisite installation, automatic settings migration, syncing development changes back, sandboxing trusted scripts, or claiming real device/model acceptance from fixture tests.

## Decisions

### 1. Startup conflict presentation

Reuse maintenance spinner/header, themed log and inset copy markup rather than maintaining a second startup style. The bootstrap explicitly allowlists the dependency-free clipboard helper. Omit visible checkout/log-path rows without removing copied diagnostics. Keep both conflict actions on one right-aligned row rather than squeezing continuation text into the footer. Persist confirmed switching in bootstrap session state so the setup hint stays absent after reload as well as immediately after consent. Existing keep/switch consent is unchanged.

### 2. Cancellation owns processes and recovery

Extend existing job cancellation to Update instead of merely cancelling polling. Optional abort signals reach Git, follow-up phases and fresh build/readiness recipes. Non-Windows owned process groups and Windows owned process trees stop commands and descendants. Cooperative Node workers receive IPC cancellation, finish command/receipt/lock cleanup, and have a bounded forced fallback.

Cancellable fast-forwards use the existing immutable checkout transaction even without protected-data differences. Interruption preserves its recovery journal and original index; retry resumes recorded source changes without reset, stash or deletion of unknown locks. Completed disk changes are not rolled back.

A distinct cancelled terminal state remains compatible with existing cancellation flags; waiting, SSE, Jobs cards and filters recognize it separately from failure. The dialog exposes disabled Cancel before preflight, reserves one pending maintenance operation per panel origin, and joins repeated actions. Cancel freezes the current header and label while cleanup drains. Rejected requests stay retryable; cancelled Update never auto-restarts. This avoids duplicate preflight completion reopening a placeholder or launching another phase.

### 3. Opt-in isolated development snapshots

Use `tools/dev-panel/dev-panel.mjs --from=<existing-workspace>` instead of changing ordinary launches or pointing a development panel at the live workspace. `docs/development.md` documents the exact command, port override, reuse, refresh and settings policy. Workspace, isolated home/application data and package-manager caches live together under ignored snapshot storage; child project-root selection is explicit rather than ambient.

Copy plain contents, installed dependencies, native binaries and projects, excluding Git and build/download caches. Internal package-manager links become independent files; escaping/cyclic links refuse preparation and dangling internal aliases are reported/omitted without repairing the source. CMake caches are excluded because they retain absolute source/output paths. Rebase copied pnpm virtual-store metadata and saved JSON source paths; older snapshots receive only the generated-metadata isolation repair, not recopying assets or replacing settings.

Validate native compatibility and installed mesh runtime receipts/content before rebinding copied receipts. Copy companion installed device generations from their checked runtime namespace without invoking setup, installers or downloads. Keep normal checks on use. Initial copy or explicit refresh may be large; ordinary reuse scans source plugin stamps, warns when stale and leaves snapshot asset/settings files alone. Refresh prepares a sibling snapshot and retains the old one as a reported backup.

A preparation/running lease excludes refresh and survives in-panel child restarts. Occupied ports refuse without stopping/switching another panel. Snapshot mode blocks Update before Git/service work, preventing Git-less workspace ancestry from targeting the development core. Builds use copied storage, including this core's own host build when needed.

### 4. Hands run-only tuning and preset identity

Use an in-memory synthetic run editor identity seeded from the app's launch snapshot. Existing adjustment/mesh validation runs against its volatile writer rather than disk. Unbound reads discover the current run; bound writes retain their owner identity. Retired writes and old idle writes fail instead of falling back to another run or preset.

Optional drawing overrides travel outside persisted HandProfile through the acknowledged profile envelope. Runtime application is ordered and frame-boundary-bound. Only changed geometry releases held interactions and resets filters; visibility/appearance do not change acquisition, gestures or processing configuration generation. New mesh geometry cannot override hidden visibility. Rapid drawing edits coalesce to the latest intention.

Generic mesh layer changes reuse validated configure/generation/retirement paths; no plugin-specific controls enter core. Asynchronous preparation remains honest about requested, applied and drawn evidence. Acquisition keeps its launch provider and the source picker is disabled during an app run, rather than starting a second capture session.

The preset control keeps the exact idle icon and 28px dimensions, no visible preset-name text and stable tab positions. During a run it is disabled with the generic lock tooltip and accessible launch preset/app identity. No additional header indicator is rendered. Stop/replacement retires overrides, drafts, callbacks and delivery responses, restores the idle editor, and never saves runtime drawing choices to browser storage. Legacy preset import is deferred during runs.

Apps and Hands share named-only preset order. Missing, deleted and legacy default references resolve to the first named preset without rewriting manifests/personal settings; an empty list keeps the base-profile operation fallback and disabled No presets UI. Explicit selection saves the concrete stable id in the proper owner. The resolved snapshot seeds the run, publication or package under existing target capabilities. Remove the static Mesh context footer as an element, not hidden text or an empty slot; supported contexts remain unchanged. Grid/Axes/Object and camera controls stay viewer-local.

### 5. Shared presentation and compatibility

The standalone runtime emits a synchronous notice event. Preview HTML installs an early listener that can supply a removable shared toast handle; otherwise the standalone runtime keeps its independent fallback. Lazy loading retains replacement/removal state. For a managed dev-server iframe without HTML injection, the standalone runtime can instead relay a scoped notice to the panel wrapper, without importing panel UI into the app. The wrapper installs its listener before navigating the frame and authenticates the exact frame window, dev origin, route, token and session. Notice identities fence late clears; page exit clears owned notices. The sender requires loopback launch scope and the expected parent referrer; direct or unscoped pages retain the standalone fallback. Shared styles and dismissible readable asset-failure feedback live only in the wrapper. A shadow root loads shared styles without changing app styles; existing toast callers keep their default root. Dismissal, successful XR entry and disposal remove the current notice.

Plugins and Settings share the visible-controls predicate, including hidden Debug shortcut metadata; populated settings and disabled/read-only controls retain their original semantics. Debug's selected Part Alternation Mark emoji uses the same glyph/font/tint classes as Hands at list/header sizes, not a bespoke SVG. The menu remains plain text.

Remove Monitor preferences/UI mounting and unused monitor geometry rather than migrating saved files. Ignore legacy monitor flags and malformed old resolution preferences. Keep shared SDK view, physical screen-relative drawing, reset, unsmoothed camera behavior, and unrelated live controls intact.

## Risks / Trade-offs

- Interrupted checkout or forced worker exit can leave incomplete state → retain immutable journals, unfinished receipts and ownership locks for explicit safe retry instead of claiming success.
- Large first copies and runtime assets cost time/storage → normal reuse avoids payload copying; explicit refresh retains the previous state.
- Trusted plugins/scripts or configured external services may access machine resources → document storage isolation rather than promising a sandbox; refuse filesystem-link escapes and keep runtime validation.
- Host/ABI changes can invalidate imported assets → retain compatibility checks and task-local host Rebuild; never rebuild the source installation.
- Source changes during snapshot preparation → compare plugin freshness before and after preparation and refuse inconsistent snapshots.
- Late runtime replies can cross run boundaries → owner/revision/generation fencing and retired callbacks prevent retargeting or false acknowledgement.
- Shared CSS and tab geometry can regress presentation → scope maintenance rules and use isolated browser checks for styles, control width and tab positions.

## Migration Plan

The combined change replaces four active plan directories only; original feature history remains in Git. Its five task groups retain every completed source-plan task. The delta retains canonical scenario identities and updates their outcomes where the tested behavior deliberately changed, instead of dropping scenario blocks during archival. Long requirement descriptions move detail into scenarios without losing behavior.

Ordinary user/repository launch semantics and saved files are unchanged by consolidation. Isolated development remains opt-in, settings never sync back, refresh keeps a recovery backup, and app legacy references remain readable without implicit migration. Delivery automation alone archives the combined change and updates canonical specs; agents do not manually finalize or merge it.

## Verification and Known Limits

The implemented evidence includes maintenance process/checkout and real Apps-menu browser regressions, snapshot/runtime fixture checks, profile/drawing contract tests, API non-persistence/fencing checks and isolated browser tests for final Hands/panel presentation. Preview regressions cover a genuinely separate dev-server origin as well as built direct/wrapped documents: early replacement, pointer dismissal, immediate clear, page exit, scope rejection, stylesheet failure and standalone fallback. The persistent preview's native host/components have been built in copied storage; native test executables and the full local suite were not run.

Real tracker/model/GPU execution and hardware mesh acceptance remain for device testing. The original Pull hang's cause is unknown. A prior published host runtime gained an unexplained log file and required Rebuild to recover integrity; a copied custom project failed to resolve a dependency entry; a pre-existing color-popover alignment test remains outside this scope. None is hidden by the plan consolidation or treated as established acceptance.
