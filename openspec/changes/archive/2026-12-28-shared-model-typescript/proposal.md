# Proposal

## Why

The shared model under `packages/control-panel/ui/shared/models` is imported by the panel server and the browser UI, but
most of it was JavaScript with hand-written `.d.ts` files that nothing checked against the code. Its types could drift
from the code, and a model file could read the page or the network without any check failing.

## What Changes

- 28 uncontested model files become TypeScript in place. Their `.d.ts` files are removed and their types move into the `.ts` files.
- Two helpers that read DOM elements leave the model folder: the platform slot width helper goes to `ui/features/apps/` and
  the run-control target helper goes to `ui/design-system/`, next to the code that uses them. Two helpers the model
  imports from `ui/shared/` (hand mesh name and panel availability) move into the model folder.
- The model files that stay JavaScript for other work keep their `.js` files and `.d.ts` files.
- A purity test fails when a model file imports anything outside the model folder or reads a page, storage, network,
  process or node API.
- A ratchet test records every `.js` file under `ui/`; new UI code must be TypeScript, and the list may only shrink.

## Impact

- Affected code: `packages/control-panel/ui/shared/models`, its importers in `ui/`, `src/`, `test/` and `native/`.
- Nothing a person sees changes: the browser still loads the same modules through the UI module server.
