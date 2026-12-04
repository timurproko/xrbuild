# Proposal

## Why

The shared Install prerequisites dialog puts Install below the file chooser and cannot show a plugin-declared help link beside the file label. Correct the action placement and add one narrowly scoped, validated external help link without restyling the dialog or giving app content a general browser-opening capability.

## What Changes

- Place Install at the right end of the required-file row, vertically centred with Choose file; let the filename shrink and ellipsise first. Running Cancel replaces Install there; no-file actions remain bottom-right.
- Allow one optional `helpLink: { text, url }` in packaged prerequisite metadata and author setup `input`; validate short plain text and a bounded absolute credential-free HTTPS URL when parsing declarations.
- Render the plugin-provided label, a shared-view separator dot and the declared link caption on the label line with the existing design-system link appearance. Only that link opens the system default browser; the dialog/host never navigates, and other text stays non-clickable.
- Preserve all unrelated spacing, details dimensions, button classes/sizes/centred labels, themes, picker, Copy, keyboard and job/dismissal/Done behavior.
- Register a Prerequisite setup case on the existing Design page, rendering the actual shared view through a network-free fixture adapter in first-start, file-chosen, installing, done and failed states. Provide the owner's exact example through local preview data, keeping tracked fixtures neutral.
- Share the working Design URL and startup command as soon as both themes render, before completing parser, adapter, route and browser regressions, before/after screenshots and CI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaged-prerequisites`: conditional action placement and the optional validated, externally opened file-label help link in the one shared view.

## Impact

Shared presentation files: `packages/control-panel/ui/mesh-setup-view.js`, setup-only selectors in `hands.css`, and a selector-only extension of the existing link rule in `design-system.css` (no shared declaration changes). The approved link addition requires small changes to both adapters, including `packaged-setup.js`; unlike the original layout-only plan, they cannot remain untouched.

Declaration/transport files: `src/user-prerequisite.ts`, `src/hand-mesh-setup.ts`, `src/panel.ts`, and a small shared data-only link validator plus an external-opener helper if needed to avoid importing server startup code. Update only affected reviewed pins in `src/prerequisite-resources.ts`, relevant tests and `docs/user-prerequisites.md`. Design changes are limited to its case registry, a case document/fixture adapter, relevant gallery tests/docs and preserving local preview data across scenario URLs. No private plugin names or real supplier URLs enter this public repository; owner-specific preview JSON stays outside the checkout.

Native dependency: coordinate with first-run-native PR 119 for its new `native/host/src/prerequisite_contract.cpp` and `prerequisite_dialog.cpp` plus native tests. Recommend that PR own the minimal native parsing and fixed `openHelp()` hook; this PR owns shared declaration/UI/adapters and panel transport. Packaged help is not complete until that hook is available and tested with the shared bundle; no fallback navigation or general open-URL API is allowed.
