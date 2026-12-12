# Proposal

## Why

Run controls, presets and summaries disagree between platforms, while platform dragging, project tools and controller settings have accumulated visible UX defects. This approved cumulative stream follows the numbered master checklist, including its later replacements, so the person can see delivered and outstanding work in one draft PR.

## What Changes

- Track the requested results as separate PR outcomes, grouped by the person's UI areas; a PR tick requires committed, pushed and freshly live-verified behavior.
- Keep main's direct-label platform markup and styles. Share one slot order between Run and Build, pairing their alternative platforms by declaration data, with instant native drops, background persistence and common rollback.
- Size only differing labels in a paired slot through a measured inline minimum width; no grid, hidden button spans, padding, height or alignment changes.
- Use the existing three-dots Project tools icon, move folder actions into its menu, omit their Opening status and match preset-menu placement.
- Make each platform's Run fields, modal, presets and tags agree on the same effective values; declare platform capabilities (Debug overlay) and the Run/Build slot table as data.
- The per-platform run-parameter declaration (public plugin API) and Headset Start in are delivered separately: the declaration in a follow-up change, Start in with the headset start-mode work.
- Keep development-only options out of presets and make boolean tags represent only visible enabled values. Use stable half-row dropdowns and a following left-packed switches line.
- Preserve unsupported-headset-run admission guards, and provide the Headset Build RUN section.
- Retain the shared controller preset/menu improvements, editable mappings, None-first options, grouped controls and illustration interaction. Keep restricted artwork unpublished until separate licence/publication approval.
- Omit Publish's entire lower settings section and declare Debug only where an existing overlay channel actually works.
- Reuse feature-owned tab visibility across platforms: effective inputs control MOUSE/HANDS and controller mapping tabs, with immediate updates, remembered RUN fallback and failed-save rollback.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `controller-mappings`: Shared controller presets, grouping, None-first controls and illustration interaction.
- `platform-targets`: Shared platform order, project tools, consistent run configuration and contextual settings.

## Impact

- Panel UI, layout and run-preset persistence and platform metadata. No public plugin API change.
- Existing saved values migrate lazily without read-time writes or loss of inactive preferences.
- No physical devices, tracker acquisition, app/headset runs, recordings, signing material handling or recorder-owned edits. Start in and its packaging are separately owned.
