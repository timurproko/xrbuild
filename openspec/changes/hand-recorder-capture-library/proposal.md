# Proposal

## Why

People need to retain actual raw hand input and later replay it through the app or Hands session they already use, without a separate player or replacement processing settings. Deliver capture and its approved console UI first so the person can review real recordings while the harder recorded-input adapters follow in separate changes.

Approved UX reference: [portable drawer and Record button states](reference/recorder-proposal.html), with [the eleven settled decisions](reference/README.md). Mock sample data is synthetic; specification text and those settled decisions take precedence wherever they differ from the mock.

## What Changes

- Add the core-owned embedded `hand-recorder` plugin. It owns recorder UI, standard plugin settings, capture orchestration, JSON files and library operations; core owns only neutral extension hosting and publication plumbing.
- Publish selected-owner panel-extension lifecycle, browser-safe helpers, after-Pause run-control contributions, console-tab contributions and raw-publication observation through `@xr-build/plugin-api`.
- Show a round red Record icon immediately after Pause on Apps and Hands headers, grey when unavailable; show the same pressed icon and plain red Recording during capture, then plain Saving. Top-bar statuses have no timer or dots.
- Mount Recordings beside Jobs, Logs and Debug in the existing console with its status-bar opener, flat single-selection name/time-range rows, the Apps inline name editor and the standard named delete confirmation.
- Provide one fixed transport below the drawer toolbar. During capture it shows a red advancing head and elapsed/pinned-maximum time, without In/Out or available Play; saving selects the new item. Playback stays explicitly unavailable in this first PR.
- Capture validated native publications from an already running Hands session or managed Hand app before latest-wins drops, retaining original data, sequences and clocks. Use readable versioned JSON beneath the server-resolved home, not projects or product sources.
- Offer Max clip duration through normal plugin Settings: default 120 seconds, integer range 5–600. Pin it at capture start and automatically finish/save at the limit or target stop.
- Preserve all legacy recording files, readers and frozen-profile replay behavior without migration or new legacy UI.

## Capabilities

### New Capabilities

- `panel-plugin-contributions`: selected-owner extension activation, published server/browser contracts and owned header/console contributions with safe cleanup.
- `hand-recorder`: raw-publication observation, bounded local capture, readable durable files, library editing and approved recorder controls.

### Modified Capabilities

- `hands-module`: permit the new plugin's global header and console contributions while keeping the Hands sidebar free of recorder sections and legacy tools.
- `hand-provider-session`: distinguish the retained v1 recorder's frozen-profile contract from the new plugin's raw observation contract.

## Impact

- Core panel: plugin declarations/resolution/service lifecycle, plugin configuration, run headers, console/status bar, host runner and Hands session service.
- Native core: app-host publication and headless provider-session publication, with opt-in bounded observation transport; hardware provider C ABI and HANDS layout stay unchanged.
- Published plugin API: additive versioned server capabilities and a browser-safe published entry, with pinned surface and boundary tests after PR 175 lands.
- Embedded workspace: new plugin-owned server/browser code, tests and manifest; no private plugin source or new external runtime is needed.
- Update owner documentation and relevant specs in the same PR. Motion data stays local and is excluded from package/source delivery.

## Delivery boundary

This draft covers **PR 1: capture and library**, not working playback. Its outcomes are ordered as extension slots, real library/settings UI, raw taps, then durable capture with live feedback. PR 2 adds acknowledged recorded input into Hands; PR 3 adds managed-app admission and runtime transport. Each later PR gets its own OpenSpec change and draft plan before implementation. This vertical split replaces the proposal artifact's earlier infrastructure-first and UI-last splits without changing approved UX or plugin ownership.

Plan on the default-branch lineage and **wait for core PR 175 to merge before implementation**. Do not copy its API package or stack on its unfinished branch. Merge order is 175, capture/library, Hands playback, managed-app playback; the later adapters depend on the published API, not private cross-package paths. Plan approval does not authorize implementation of the later PRs or any merge.
