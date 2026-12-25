## Context

The library's pages framed fixture documents or drew React tiles. Several drew a view with copied markup or an older helper (the Controller map used `controllerMapHtml` with both controllers and their headers; the Publisher Settings states built a destination row by hand; the Context menu page drew menu markup; the dialogs fixture kept its own `#example-dialog`). Several app views drew parts of the design system as raw class names (`action-button`, `xrb-tool-button`, `stats-dock`, `spacer`, `xrb-brand`, `xrb-tab-count`, `xrb-console-title`, the search strip), so a page could only show them by copying the class names too.

## Decisions

- **Same source, not a comparison.** A page imports what the app imports: design-system components for Components pages, and for Samples the call the app makes (`showSettingsCard` with `mountControllerIsland`, `mountSettingsPage` and `showSettingsContent`, `showWorkflowCard`, `createVersionMenu`, `mountPresetMenu`, `installFullscreenScreenMenu`, `mountTabOverflow`, `mountHandsPresets`, `askIn`, `confirmPanelAction`, `showErrorDialog`, `rebuildProgressDialog`, `showSessionClosed`, `KeyDialog`, `mountIconStudioDialog`, `openWidgetItemsDialog`, `loadingCard`). Only the data is sample data. A drift test comparing a page with the app is then unnecessary and is removed.
- **Raw markup becomes components.** Where an app view drew a design-system part by class name, the part becomes a prop or a component (`Button action`, `Button variant="tool"`, `Collapsible count`, `ItemList`, `Brand`, `Spacer`, `Toolbar title`, `StatDock`, `SearchBar`) drawing the same markup, and the view uses it. The page shows the same component.
- **Ask through the app's code.** `ask()` in `api.js` keeps its signature and calls `askIn($, options)`, which the fixture calls with its own lookup, so the Ask dialog sample runs the code Apps runs.
- **One shared loading card.** `loadingCard()` in `page-loading.js` builds the card the page loader appends; the Loading sample appends the same card.
- **Sections and groups.** `pages.ts` assigns each group to one section. The sidebar draws the chosen section's groups (a section of one group draws no heading repeating the tab), and an open search lists matches from every section under their groups. The page in view chooses its section, so a link or a search result opens on the right tab.
- **Tokens once.** `tokenPage()` assigns each declared token to one page: by name for the scales, colours by their value, and Sizes for the rest. The token table reads the declarations from the loaded stylesheets, so a new token appears without a page edit.
- **Coverage from the running library.** The browser test visits every page, reads its Usage imports and tile tokens, and compares them with the runtime exports of the two component modules (an alias counts with the name it repeats) and the custom properties `:root` rules declare.
- **Type-checked pages.** `ui/gallery/tsconfig.json` resolves the panel's absolute imports. App modules written in JavaScript get a `.d.ts` beside them; `rebuild-dialog.tsx` becomes `rebuild-dialog-view.tsx` so the `rebuild-dialog.js` import resolves to its declarations.
- **Storage stays in the frame.** Frames share the panel's origin. `memory-storage.ts`, imported first by every fixture, replaces `localStorage` in the frame with an empty in-memory store. `theme.js` runs earlier and still reads the real storage, so frames keep the panel's theme.

## Risks

- A sample whose app code needs a server or a device (Adjust hands, Debug overlay) has no page; its frame is the shared `Dialog`.
- The Icon studio sample opens the studio dialog in its upload mode by setting the text and visibility `icon-studio.js` would set; that controller imports the panel's core module and cannot run in a fixture.
