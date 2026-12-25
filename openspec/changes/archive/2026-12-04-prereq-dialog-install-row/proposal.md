# Proposal

## Why

The shared Install prerequisites dialog puts Install below the file chooser and cannot show a plugin-declared help link beside the file label. Correct the action placement and add one narrowly scoped, validated external help link without restyling the dialog or giving app content a general browser-opening capability.

## What Changes

- Place Install at the right end of the required-file row, vertically centred with Choose file; let the filename shrink and ellipsise first. Cancellable panel jobs replace Install with Cancel; non-cancellable packaged/Design adapters retain disabled Install and move focus to X. No-file actions remain bottom-right.
- Allow one optional `helpLink: { text, url }` in packaged prerequisite metadata and author setup `input`; validate short plain text and a bounded absolute credential-free HTTPS URL when parsing declarations.
- Render the plugin-provided label, a shared-view separator dot and the declared link caption on the label line with the existing design-system link appearance. Only that link opens the system default browser; the dialog/host never navigates, and other text stays non-clickable.
- Preserve all unrelated presentation and interaction. Apply the owner's explicitly approved caption correction: reuse Desktop setup's error-line typography and its equal gaps above/below, without error colouring or changes to that reference dialog. Keep failed status red while enabling retry.
- Register the actual shared view in Design with five simulated-operation states, a full-height normal-background host without duplicate modals, standard log font enrollment and consecutive details lines. The owner explicitly approved the public example as committed development-only defaults; default help opens through the validated developer-only panel path with no renderer URL operand.
- Share the working Design URL and startup command as soon as both themes render, before completing parser, adapter, route and browser regressions, before/after screenshots and CI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaged-prerequisites`: conditional action placement and the optional validated, externally opened file-label help link in the one shared view.

## Impact

Shared presentation files: `packages/control-panel/ui/features/hands/mesh-setup-view.js`, setup-only selectors in `hands.css`, and reuse of existing link/stack/caption rules in `design-system.css`; caption typography is shared with the existing error rule without changing Desktop setup metrics or other field labels. The approved link addition requires small changes to both adapters, including `packaged-setup.js`; unlike the original layout-only plan, they cannot remain untouched.

Declaration/transport files: `src/user-prerequisite.ts`, `src/hand-mesh-setup.ts`, `src/panel.ts`, and a small shared data-only link validator plus an external-opener helper if needed to avoid importing server startup code. Update only affected reviewed pins in `src/prerequisite-resources.ts`, relevant tests and `docs/user-prerequisites.md`. Design changes are limited to its case registry, a case document/fixture adapter, relevant gallery tests/docs and preserving local preview data across scenario URLs. The owner's explicitly approved public fixture data is confined to its Design fixture module, never the shared view or product contract. Additional local preview JSON stays outside the checkout. The gallery help bridge and `src/server.ts` enable only the fixed fixture owner in developer mode.

Native dependency: PR 124 (`first-run-integration`) owns native helpLink parsing, the trusted fixed-target `openHelp()` bridge and native tests on top of merged PR 119. This PR claims the shared layout/help presentation, panel opening and Design preview only, plus the generic JS declarations/adapters needed to consume that contract. Wait for PR 124 to merge, integrate main and prove a help-bearing declaration reaches the real native Store/dialog with this shared bundle before pushing the combined fix. Do not admit that declaration to an unsupported native consumer or substitute browser-only mocks for native acceptance; no native implementation, fallback navigation or general open-URL API belongs here.
