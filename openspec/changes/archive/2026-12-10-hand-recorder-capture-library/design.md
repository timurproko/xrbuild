# Design

## Context

See proposal.md for motivation and the person's approved UI/library boundary and additional UI-polish outcome. This change delivers neutral panel contribution infrastructure and the embedded recorder's real library/settings UI, not native observation or capture.

The [portable UX reference](reference/recorder-proposal.html) and [eleven settled decisions](reference/README.md) remain authoritative for appearance and the eventual product. All fixture data is synthetic. Specification text and those decisions override mock differences; future recording/playing fixtures do not imply backend support in this PR.

Core PR 175 is merged and its published version-one plugin API was rechecked before implementation. Existing owner resolution/config/service primitives are reused. Existing native latest-wins publication paths, provider ownership and retained recording/replay implementations are unchanged.

## Goals / Non-Goals

**Goals:** reviewable real library/settings now; plugin-owned feature code; published core boundaries; passive discovery; durable revisioned metadata editing; honest capability absence; minimal visible increments on the existing panel.

**Non-Goals:** native raw publication tap, fresh-source eligibility computation, capture lease/writer/recovery/deadline/auto-save, Recording/Saving/current-max behavior, Hands replay or managed-app replay. These are separate changes, not unfinished tasks in this PR. No provider ABI change, preset unlocking, legacy migration, camera/media recording, new player/viewport, analysis or motion-data export.

## Decisions

### 1. Three UI outcomes, followed by separate backend changes

| Delivery | Result |
| --- | --- |
| This PR, outcome 1 | Selected-owner extension host, browser-safe helpers and owned after-Pause/header/console/status-bar slots. |
| This PR, outcome 2 | Embedded plugin, normal duration Settings, readable v2 validation and actual local library UI/operations; unavailable Record/Play/Stop. |
| This PR, outcome 3 | Fixed visible Ready/status slot, minimal empty Recordings and concise tooltips, quiet session-close polling, address-only button-less closed-session dialog and automatic recovery. |
| Separate raw-tap change | Owned native app/Hands publications before latest-wins drops, explicit overflow/retirement and source freshness. |
| Separate capture change | Backend capture lease, streaming recoverable writer, monotonic limit, exactly-once save and real Recording/Saving/current-max UI. |
| Separate Hands playback change | Acknowledged recorded input into the existing Hands session with current processing. |
| Separate app playback change | Compatible managed-app admission/transport/consumer acknowledgement with current processing. |

This supersedes the earlier capture-first three-PR grouping. The person's later explicit empty-drawer/tooltip/session decisions qualify the reference's future-state fixtures; the original eleven end-state decisions remain recorded with this addendum. Each later owner needs its own plan/spec deltas and capability tests. No synthetic source or mocked animation may masquerade as real capture/playback.

### 2. Published owner-selected extension lifecycle

Recognize contained `exports: { "panel-extension": "./server.mjs" }` and a supported `createPanelExtension(context)` factory. Activate once per selected enabled owner/panel/home, not per drawer. Context supplies resolved integration home, plugin/config, cancellation, public API location and optional capabilities. Discovery/activation starts no acquisition or recording and writes no defaults.

Factories return version-one browser declarations, scoped JSON handlers, optional busy state and bounded cleanup. Exact browser allowlists and same-origin routes expose no source paths. Missing/disabled/conflicting owners and unsupported versions are unavailable; never fall back to another origin. Executed-code changes require the existing real-restart policy rather than transitive cache-busting. Closing UI does not end valid backend work; retirement aborts owned UI requests/confirmations and refuses late results.

The public API package is additive 1.1 with `PLUGIN_API_VERSION` still 1. The browser leaf has no Node dependencies. Plugin core access uses only `@xr-build/plugin-api` or supplied browser contexts; core cross-package imports use published entries. Native ABI and transport are untouched.

### 3. Owned browser mounts, not private DOM imports

The host supplies owned console toolbar/fixed-strip/body mounts, tab/status opener registration, after-Pause contributions and shared icons, the actual Apps name editor, standard confirmation and toast helpers. Core retains resize bounds/default 320-pixel height, focus, tab order and open/close semantics. Plugin code never imports core UI paths or mutates unrelated DOM.

Header contributions preserve Run/Pause semantics and real lifecycle-error priority. The recorder's only header contribution here is a disabled round Record icon immediately after Pause, with unavailable-capability guidance; it has no Record command, Recording/Saving override or header timer.

Live extension discovery is absent from local-only Design gallery/previews. Panel-only host styling lives separately from the audited packaged prerequisite cascade; that resource's exact bytes, marker pins and no-request tests remain unchanged.

### 4. Plugin-owned format and local library

Use readable `kind: xrbuild-hand-session`, version 2 JSON with panel-metre/provider-published/global-adjustments-false declarations and source/session/epoch/clock provenance. Validation retains native fields, capabilities, 21 joints/scores, optional signals, original clocks, empty hand sets and unchanged poses. Dedicated observation sequence differs from native `frame.seq`. Numeric formatting preserves finite round-trip values including signed zero. This is format/library support, not a capture producer or new legacy replay authority.

Store under `<context.workspace>/recordings`; this is the server-resolved integration home, never a project repository, model-runtime home, browser path or author-specific location. Stable UUID raw filenames remain immutable; separate metadata owns display name, duration and non-destructive In/Out. Enumerate bounded metadata without loading large raw clips.

UUID-only operations check ordinary contained parents and single-linked regular files, bounded input and metadata revisions. An active-file guard remains available for later users of a file. Locks do not steal an unknown existing lock. Rename/range leave raw bytes intact. Confirmed deletion rechecks ID/revision and touches no unrelated files. Passive discovery does not create, migrate, promote or delete files; partial/deleting artifacts are not completed recordings.

Current inventory bounds are 32 KiB metadata, 1000 completed items and 4000 directory entries. Raw format validation has provisional 512-MiB/600000-observation compatibility ceilings; measuring streaming writer budgets and recovery belongs to the separate capture change. No writer, saved-take claim or crash recovery is implied here.

### 5. Standard Settings and exact library UI

`maxClipDurationSeconds` uses ordinary plugin number config: default 120, min 5, max 600, step 1. Existing revision-safe config persistence and busy rules apply. Plugin validation additionally refuses a fractional effective value with guidance. No recorder-specific Settings page or hand-preset field is added. Pinning a take's value/deadline is deferred to capture.

Recordings is beside Jobs/Logs/Debug and opens from the status bar. Empty content is exactly **No recordings yet.** Rows contain only name and `In – Out of total`; selection stays singular with modifiers/keyboard. Right-click Rename uses the actual Apps editor: selected text, internal apply/cancel, Enter/apply commit, Escape cancel, focus-leaving commit, trimmed 100-character maximum and blank-preserves-name. Delete is exactly **Delete recording?**, muted selected name, **Cancel / Delete**; stale identity/revision cannot delete a different item.

With at least one recording, one fixed strip below the toolbar holds Play/Stop, position, In/Out and time; only the list scrolls. With no recordings the strip is absent and only the standard centered empty note fills the body. The header trash action is disabled when empty, matching Logs' disabled Clear; tooltip is exactly Delete while its accessible name identifies the selected recording. Play/Stop have visible labels, no native/custom tooltips and no substitute visible explanation. In/Out persist without raw rewrites. **Record, Play and Stop remain disabled** because no recording/recorded-input capability is advertised. No hidden start, fake Playing, capture animation or separate player supplies missing backends. Future end-at-Out behavior remains as settled, not the mock's illustrative looping counter.

### 6. Fixed Ready and quiet session lifecycle

All visible shared run controls retain Ready when idle or before real state arrives. Status width is fixed for the longest supported caption including Recording/Saving; it cannot shrink, hide or empty and shift Start/Pause/Record. The pill remains centered. Panel-only host styling preserves the audited prerequisite cascade's unchanged pins. Target-bound contribution retirement cannot restore a stale hidden flag over Ready.

The published browser facade exposes session availability and the same unavailable-request classification as core pages. Plugin reads pause quietly while the core marks the session closed/restarting, suppress transient network/503 notices and resume through core recovery/reload. Genuine library errors remain errors.

Session closed retains its title, muted icon, backdrop and status-bar opener but has no buttons and describes only the normalized panel origin URL. Native button-less modal focus is used without a custom focus trap; Escape dismisses it, the indicator reopens it, and existing background recovery still automatically reloads on the same origin or follows an answering preparer. Tests stop/restart only disposable fixtures, never the persistent review panel.

### 7. Handover without inventing backend work

A branch `feature/hand-raw-tap` is preserved from the pushed two-outcome implementation checkpoint for the coordinator's next worker. No native tap, `rawHandPublicationsV1`, native tests or capture backend were implemented in this worker's copy. Its base may contain unwired future-state UI scaffolding from the earlier wider plan; removing that scaffolding from this PR does not constitute working capture. The private task handover note identifies exact revisions and remaining questions; no machine paths or private evidence enter committed artifacts.

## Risks / Trade-offs

- [UI mistaken for functioning capture] → Disabled Record/Play/Stop with guidance; no production fixtures or simulated progress; docs explicitly name separate backend changes.
- [Private core imports] → Published Node/browser/testing entries, pinned surface and module-boundary checks.
- [Local file races or linked paths] → Containment, bounded reads, immutable raw files, revisions, checked regular files and mutation locks.
- [Design or packaged prerequisite regression] → No live owner activation in Design; separate panel-only CSS; keep existing no-request/resource pins unchanged.
- [Native fidelity/deadline/admission assumptions] → No capability advertised before its separate implementation and tests. Renderer Pause/profile ACK is not publication capture or recorded-source admission.
- [Legacy or optional-device disruption] → No migrations, hardware start or fallback; current provider selection and managed-run preset locks remain unchanged.

## Migration Plan

Use the existing dev launcher/Restart at port 5192 for source changes. The selected embedded plugin's ordinary enablement controls contributions. Opening pages creates no user state; explicit config/library mutations create only their own needed storage. Disabling removes contributions while retaining files. Rollback leaves library bytes and legacy readers untouched.

Raw tap, capture, Hands playback and app playback land through separate coordinated changes; this PR neither stacks unfinished backend patches nor implements temporary private imports. Later capture must preserve the approved duration/auto-save/red-feedback requirements; later replay must retain current processing and return only to fresh realtime.

## Targeted Verification

- API/host: pinned Node/browser exports, Node-free browser graph, public import boundaries, selected/missing/conflicting/disabled owners, scoped requests/assets, busy/restart/retirement and late-result refusal.
- Browser: Apps/Hands after-Pause placement; console opener/default sizing/fixed-strip/scroll behavior; empty/list/no-selection/singular modifier/keyboard selection; actual inline editor and named confirmation; ranges; light/dark/narrow layouts; disabled Record/Play/Stop.
- Plugin: passive default Settings, revisioned persistence and integer guidance; v2 fields/precision; storage roots; UUID/path/link/bounds refusal; concurrent/stale metadata edits; active-file protection; unrelated-byte preservation.
- Regression: unchanged Design zero-request assertions, exact audited prerequisite resources and focused real public Desktop/Source leak-gate fixtures. No native/device or backend capture acceptance is claimed by these tests.
