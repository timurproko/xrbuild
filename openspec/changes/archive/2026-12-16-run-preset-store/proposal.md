# Proposal

## Why

The shared Run resolver is in place, but the existing preset records and app settings mix portable intent with platform and machine-specific state. A separate store lets the later cutover use a clean, revisioned model without changing what the panel runs or shows today.

## What Changes

- Add an initially empty workspace library with one ordered list each for Browser, Desktop and Headset, and a separate working copy scoped by app catalog identity and Run platform so section moves and archive/restore retain the latest values without granting them to a different app that takes over the key.
- Store only applicable portable General, Mouse and Render intent, one Hands preset reference, and a set of Debug layout references. Keep platform, Dev server, local hardware bindings, app-owned settings and delivery choices outside the payload.
- Admit plugin contributions through a bounded, typed, owner-qualified and semantically versioned contract. Preserve structurally safe data from unavailable owners, including when a revision-bound copy reads it from a saved preset, without considering it runtime- or delivery-approved.
- Use revision-checked atomic writes for both stores. Report corrupt data and obstructed storage paths without overwriting them, and document safe offline recovery after a writer dies. Do not read, import, backfill, or remove old Run presets in this PR.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Specify the new portable Run preset storage, the independent app working copy, and the admission boundary for contributed values.

## Impact

Adds dormant control-panel store and codec interfaces with focused headless tests. Existing UI, resolver consumers, Run, Publish, Build, Export, app manifests, and the Hands and Debug libraries remain unchanged. Runtime adoption and legacy retirement are PR 3; menu, matching and Settings presentation are PR 4.
