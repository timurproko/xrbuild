## Why

Merged storage (PR 181), raw hands (180) and recorded-input foundation (179) still leave Record disabled. The approved second slice must make actual hands recording usable in Hands and hands-only managed apps, with the approved UI now rather than after other input adapters.

## What Changes

Publish scoped, passive capture-target/clock metadata bound to authoritative run/session epochs and acknowledged Pause. Implement the recorder's hand capture service using the existing raw observer, shared inputActivityV1 reservation and the sole v3 writer. Add active-time Max/manual/target-stop finalization and Recording/Saving/current-max/save-selection UI. Rename user-facing labels to Input recorder without changing hand-recorder identity/settings. Preserve launched provider version provenance.

All enabled kinds must be recordable: an app with enabled mouse/keyboard/controllers remains unavailable until those adapters arrive, rather than silently recording a subset. This slice starts no tracker automatically and implements no replay, mouse/keyboard or per-track UI. The coordinator explicitly approved publishing this plan and implementing without another approval unless a product decision arises.

## Capabilities

### New Capabilities
- `input-capture-targets`: passive current-target identity, enabled-kind policy, acknowledged Pause and original source clock mapping through published scoped contracts.

### Modified Capabilities
- `hand-recorder`: working hands capture and approved transport/header/save feedback using existing storage and shared activity exclusion.

## Impact

Core changes are neutral capture metadata and Hands Pause acknowledgement, not file codecs. Plugin owns recording lifecycle, writer coordination and UI. Native observation/acquisition and live processing remain unchanged; managed provider version follows the actual launch source. Synthetic fixtures only, no tracker startup, no persistent panel or port 5192 use. PR targets current main after merged 179/181.
