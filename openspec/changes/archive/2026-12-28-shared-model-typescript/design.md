# Design

## Context

The shared model folder is imported by the panel server (src) and the browser UI. Its files were JavaScript with hand-written
declaration files, so the types were never checked against the code, and nothing stopped a model file from reading the page,
storage or the network. The browser loads `.ts` files through the UI module server, and Node runs them by type stripping.

## Goals / Non-Goals

Goals: type-check the model with the rest of the TypeScript code, keep it pure, and keep new UI code in TypeScript.
Non-goals: converting the five model files that other open work still edits (render-settings, portable-run-adapter,
package-embed, headset-inputs, run-declaration), and changing any behavior a person sees.

## Decisions

- Convert in place, keeping the folder: a new folder would change serving, the update revision and the dev watcher.
- Move the two helpers that read DOM elements out of the folder to the features and design-system code that uses them.
  Move the two helpers the models import from ui/shared into the folder, so the model graph stays inside it.
- Pass the retired-choice storage to the Run settings model as a parameter instead of reading the global, so the model reads no page.
- Purity is checked from each file's syntax tree, so comments and strings never count; the rule covers page, storage, network,
  process and node APIs and imports outside the folder.
- The ratchet compares the exact list of JavaScript under ui/ with a recorded list, so an added file fails and a converted file
  fails until it leaves the list.

## Risks / Trade-offs

- Many import paths change. The type check, the layer tests and the affected tests catch a missed path; a browser run of the panel is
  not part of this change.
