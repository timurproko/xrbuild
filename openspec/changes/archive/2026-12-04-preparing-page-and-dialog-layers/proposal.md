## Why

Two places leave the person looking at nothing. The development command copies the workspace for minutes before it starts the panel, and meanwhile the panel address shows a connection error. And the Hands dialog on the Apps page has a Mesh tab that hides the layer picker and the remove button, so an app preset without a layer shows an empty tab and a layer can only be added or removed on the Hands page.

## What Changes

- While the snapshot is being prepared, the development command answers on the panel port with a Preparing page that looks like the panel's own Loading card, names the current step and counts the files copied.
- When the panel is ready that page moves into it without a manual reload; when preparation fails it shows the failure.
- The Hands dialog's third tab becomes Layers and is the same layer editor as the Hands page: one Add layer picker for filters and hand meshes, a card per added layer with its remove button, and "No layers yet." when there is none.
- The Hands page and the dialog build that tab from one shared module instead of the page owning it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the isolated development launch gains a browser-visible preparation state.
- `hands-module`: the Apps Hands dialog edits layers like the Hands page.

## Impact

- `tools/dev-panel/` (launcher and a new preparing page), `packages/control-panel/src/dev-workspace.ts` (a progress callback), `docs/development.md`.
- `packages/control-panel/ui/`: a new shared layers module, `hands.js`, `hands.html`, `hands.css`, `app.js` (dialog) and `style.css` (the rule that hides the picker and remove button goes away).
- No server API change: the dialog uses the existing post-processing and correction endpoints with its preset, or the running copy while the app runs.
