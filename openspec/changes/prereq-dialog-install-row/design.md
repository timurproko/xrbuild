# Design

## Context

See proposal.md for motivation. `mesh-setup-view.js` is the single renderer for panel and packaged adapters. File-row CSS already supplies non-wrapping layout and an ellipsised shrinking filename, but Install/Cancel are in a later action row. `hands.css` makes every direct file-row button inline-flex, so newly moved action labels need explicit centring without resizing them. Existing browser tests compare adapter geometry and the bundle/template are exact-byte pinned.

The panel author setup input is parsed in `src/hand-mesh-setup.ts`; packaged metadata is strictly parsed in `src/user-prerequisite.ts`. Neither accepts help metadata yet. Panel startup's `server.ts::openBrowser` already invokes the Windows URL handler without a shell command string. PR 119 head `2a7da173acf292c88e3c5fea6521361a5ac5ab0a` introduces strict native declaration parsing and an isolated dialog bridge, but its bridge exposes only choose/install/cancel/hide and rejects navigation and popups. Merely adding an ordinary external anchor cannot meet the packaged-system-browser requirement.

The owner's read-only reference mock was inspected outside the checkout. Adopt its label–dot–link sequence and action placement only, using neutral public fixtures; do not copy private supplier text/URLs, illustrative details content, inline one-off styles or its ordinary target-blank behavior.

## Goals / Non-Goals

**Goals:** Conditional action placement plus exactly one optional file-label help link, with identical shared rendering and default-system-browser activation in both adapters. Preserve the existing actions and all unrelated visual and job behavior.

**Non-Goals:** No private plugin implementation/names/URLs, arbitrary open-URL capability, automatic navigation/download, clickable status/log text, new window inside the host, global restyle, new one-off values, native runner/store changes or unrelated dialogs.

## Decisions

### 1. Keep one view and the same action nodes

For file-required plans move the existing Cancel/Install buttons after the filename; otherwise leave the bottom action row unchanged. Retain all handlers/classes/sizes and relative keyboard order, avoiding duplicated buttons, absolute positioning and visual-only CSS reordering. Keep the filename as the shrinking item and buttons non-shrinking. Scope adjustments to setup file-row selectors in `hands.css`, preserving chooser icon alignment and centring action labels.

### 2. One optional data-only help link

Use `helpLink?: { text: string, url: string }` at the packaged prerequisite top level and `input.helpLink` in author setup plans. Normalize both into shared `plan.input.helpLink`. A small browser-compatible data-only validator is shared by the server declaration parsers and packaged adapter, rather than bringing server/operation code into the bundle.

Require exactly those two string fields, plain trimmed non-empty caption of at most 40 characters, and URL length at most 2048 characters. Use structured URL parsing with an explicit HTTPS scheme, non-empty hostname, no username/password and no raw controls, whitespace or backslashes; reject relative, malformed and non-HTTPS URLs instead of repairing or dropping them. Reject malformed percent escapes and encoded controls as well. Unknown fields, arrays/multiple links and overlong data fail parsing. Continue bounding the whole prerequisite declaration. Use only a neutral example such as `https://example.org/models` in documentation/tests. Native parsing must enforce equivalent bounds and rejection cases.

### 3. Render only the declared caption on the label line

Keep the plugin-provided label as text, append a shared-view separator dot (`·`) and the optional plugin-provided link caption on the same label line, and never linkify the label/message/details. Use textContent, not plugin markup. The separator is authored by the shared view, not supplied by the plugin, and is omitted with the link when absent. Without a declaration, do not add a focus target or spacing. Extend the existing design-system link rule's selector list for this setup-only link without changing any declarations; no unrelated appearance changes. Use existing row/spacing tokens for the label line and preserve the label's existing font.

Activation delegates to adapter `openHelp()` without passing a target URL. The rendered link has no navigation-capable href; supply accessible link role, tab focus and Enter handling, with pointer activation covered too. This avoids middle-click/context-menu href bypasses. Existing controls retain their relative focus order; the optional link is the sole additional focus stop. Done hides the link with the packaged file row. Opening help does not change file selection, readiness, running state or Cancel/X semantics.

### 4. Panel transport opens only declared help

Add `POST /api/hands/postprocessing/setup-help` in `src/panel.ts`, accepting only the setup owner, not a URL. Apply existing same-origin/mutation request protection, re-read/validate that owner's current setup declaration and refuse absent/invalid help. Invoke an injectable external-browser opener with only that validated declaration URL. Reuse the existing Windows URL-handler invocation pattern through a small helper if necessary to avoid importing `server.ts` from `panel.ts`; use argument arrays, never a shell command assembled from plugin data. The panel adapter sends only owner on `openHelp()`. No window.open or navigation fallback.

### 5. Smallest native hook belongs in PR 119

Recommended ownership: ask first-run-native PR 119 to add the following isolated changes, because it owns the not-yet-landed native dialog and strict contract files:

- `native/host/src/prerequisite_contract.cpp`: allow and validate optional top-level helpLink in `declaration()` with the same exact shape, text/URL bounds and HTTPS/credential restrictions. Keep all other unknown-field rejection.
- `native/host/src/prerequisite_dialog.cpp`: add `bridge.openHelp: () => call('open-help', null)` to the trusted dialog bootstrap. In `Client::OnProcessMessageReceived`, accept only action open-help with null value under the existing browser/frame/main-document/nonce checks. Read the immutable host-owned declaration's URL; never accept a renderer-supplied target. Open it using Windows `ShellExecuteW` with the open verb and a separately passed validated URL, reporting bounded success/failure. Keep `OnBeforeBrowse` and `OnBeforePopup` restrictions unchanged, and do not add this capability to app-page bridges.
- `native/prerequisite-tests/main.cpp` and `dialog.cpp`: parser rejection cases and an injectable/test-recorded external opener asserting the exact declared destination, no navigation/popup, absent-link refusal and rejection of forged/foreign/stale requests. Any required test seam stays within the native dialog/test boundary.

This PR changes `ui/packaged-setup.js` only to map validated metadata and invoke that fixed no-target bridge method. The native hook is a prerequisite for declaring the help outcome complete; coordinate the contract before implementation and verify the combined heads. If PR 119 cannot take it, obtain an updated ownership decision before touching its native files; do not silently broaden this PR or claim fixture-only evidence is native acceptance. No native edits are planned here.

### 6. Preserve integrity and document the new contract

Review exact changed bundle bytes and internal marker occurrences before updating only affected entries in `src/prerequisite-resources.ts` and the intentional template pin. Keep normal leak/integrity gates. Update obsolete byte-identical-template wording and document optional help metadata, bounds and native dependency in `docs/user-prerequisites.md`.

### 7. Real Design preview and early handoff

Register `prerequisite-setup` in `ui/design-system/gallery.js`, with a new case document and fixture adapter importing `openSetupView`, not copied markup. States are first-start, file-chosen, installing, done and failed. CSP blocks connections/forms and the adapter performs no install, upload or external open; interactions remain simulated. Use neutral tracked defaults. The owner's exact supplied strings, archive size/name and help destination are local fixture JSON outside the checkout, supplied as encoded URL-fragment data, preserved by gallery scenario selection and passed only to this case frame. Validate bounded plain text/HTTPS data before using textContent. This permits the exact real view without publishing private names; name-guard probing did not flag the example but the neutrality policy still applies. Never import fixture data into product contracts or package resources.

As soon as both themes render, send the coordinator the full same-origin `/design?case=prerequisite-setup&state=first-start` preview URL with its local-data fragment and one exact working-copy startup command. Continue tests afterward and stop the temporary server before final reporting; the owner can restart it with that command.

### 8. Verification and evidence

For both adapters assert row membership, equal vertical centres, right-edge placement, centred labels, button dimensions and filename ellipsis at narrow/wide light/dark widths with a very long filename. Retain disabled/selected/running/retry/Done/no-file, picker, Copy, keyboard and dismissal checks. Add absent/valid/invalid link parser and transport cases; use injected openers for automated tests, assert original URLs and dialog/job state remain unchanged, and run a real external-browser activation when the native hook is available.

Capture before/after screenshots of the actual shared dialog in the panel adapter and bundled packaged view, not gallery imitations, including optional-link and omitted-link cases. Store proof/scratch under `C:/Users/tprokopiev/.crew/tasks/prereq-dialog-install-row` and label browser-hosted packaged proof accurately. Stop every started disposable app/browser/server before reporting. Enroll the new help/file-row tests and gallery browser coverage in the existing isolated prerequisite CI lane, so they actually execute on draft heads instead of being skipped without a browser environment. Per the brief's later rules and shared delivery workflow, run only targeted tests locally; dispatch existing CI on the exact implementation head for the full control-panel suite, then report pending CI without waiting. Do not equate skipped draft checks with a full run.

## Risks / Trade-offs

- A broad selector could restyle every dialog → only setup selectors and a selector-only reuse of existing link declarations; compare unaffected spacing, details size and button geometry.
- Moving buttons may disturb hidden/retry states → retain original nodes/listeners and test focus order, Cancel, X/Escape and Done row hiding.
- URL parsers differ across JS/native → use a common rejection-case table and require combined integration evidence; never trust renderer URL operands.
- New optional schema fields are rejected by old native strict parsers → coordinate with PR 119 before shipping declared links; omitted links remain compatible.
- Native dependency is outside this PR → do not tick the final help outcome or claim packaged external opening until the owning change and combined tests exist.

## Migration Plan

No settings/data migration. The coordinator explicitly relayed approval to implement this complete scope, including the real Design preview; publish the draft plan before code edits, then proceed without another approval wait. After approval, capture baseline proof before code edits, land the layout outcome with its tests/pins, then the help-link outcome with its parser/transport/UI tests and updated documentation/pins. Coordinate PR 119's native hook before completing packaged acceptance. Revert matching view/schema/pin changes together to roll back; do not leave declared links for unsupported native consumers.
