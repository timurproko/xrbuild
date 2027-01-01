// Deterministic host resources from the very same authored view and stylesheet sources as the panel.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { PANEL_DIR } from './env.ts';
import { digest, plainPath } from './package-content.ts';

// Audited core bytes, not a plugin declaration or path-prefix waiver. Marker occurrences are internal selectors/classes/events only.
// Reviewed after xrbuild-live-updates (on main 5c4b0b5): setup.mjs adds the play-circle icon and the tab-dot helper
// (design-system.js; markers unchanged). design-system.css adds tab label/icon, preset Custom/Save and chip/select height
// rules (xrb-tab*, xrb-preset-*, xrb-presets-custom, --xrb-select-h, --xrb-chip-h); style.css adds dialog header/presets,
// corner close, edge icon and the same heights (xrb-dialog-*, xrb-edge-icon-pull, xrb-icon-button). All new markers are
// internal class or custom-property names; no visible product name was added.
// Then style.css adds the Settings > Mouse row: the Cursor dropdown and the cursor preview share the first column
// (.cursor-first, .cursor-preview*: the cursor alone, no tile), on the dropdown's row by --xrb-select-h, the dropdown found
// by its .xrb-field-label class (55 -> 57 markers: that custom property and that class). design-system.css caps a toast's
// message at three lines that scroll (.xrb-toast-text; 935 -> 936 markers, that class). Nothing else changed.
// Then style.css gives the Mouse row its Scale (number field and slider, .cursor-scale-row with the panel's
// .xrb-number-control) and a next row for a cursor's own options (.cursor-options); the preview's slot is a square of
// --xrb-select-h with the cursor centred (57 -> 63 markers: those uses of that property and that class). Nothing else changed.
// Then the summary chips beside a dropdown stay on one line (.status-chips, its '…' chip): the measured first-row offset
// and its --xrb-select-h/--xrb-chip-h fallback are gone, the row centres them instead (63 -> 61 markers). Nothing else changed.
// Then the shared tooltip can show chips (data-tooltip-chips: the page's own chip elements, labels as text): setup.mjs bundles
// that tooltip code (same 61 markers), and design-system.css lays such a tooltip out (.xrb-tooltip.xrb-tooltip-chips;
// 936 -> 938 markers, that rule's two classes). Such a tooltip shrinks to its widest row of chips and stays inside its card
// (setup.mjs again, same markers; the rule's padding is 8px). Nothing else changed.
// Then style.css lets a question asked over another open dialog cover it (dialog.ask.is-stacked::backdrop, the page's own
// --bg; no marker; same 61 markers, shifted). Nothing else changed.
// Then design-system.css gives a disabled switch a white thumb on a uniformly faded control with a not-allowed cursor, so on
// and off stay plain (one new .xrb-switch rule; 940 -> 941 markers, that class). Nothing else changed.
// Re-pinned (xrbuild-live-updates, menus above scrollbars): design-system.css resets the browser's popover defaults for a
// floating menu or list raised into the top layer (one new rule pair; 941 -> 942 markers). Nothing else changed.
// Re-pinned (xrbuild-live-updates, card tags): style.css lifts an app card's tags (.proj .published, .proj .pill) so their
// text is optically level with the app name (two translate rules; no marker; same 61 markers, shifted). Nothing else changed.
// Re-pinned (xrbuild-live-updates, publish wording): style.css keeps a question's address on one line (dialog.ask
// .ask-address) and gives the header address of an inspected version a neutral dot (no marker; same 61 markers, shifted).
// Re-pinned (xrbuild-live-updates, busy actions): design-system.css adds the shared busy rule: a spinner that follows a row
// of actions (.xrb-busy-after) and a progress cursor on a busy action button (942 -> 943 markers, that class).
// Re-pinned (xrbuild-live-updates, disabled switch): a disabled .xrb-switch keeps the default cursor, as a disabled slider
// does, instead of not-allowed (same 943 markers, shifted).
// Re-pinned (control-panel-publish-polish, card tags): style.css drops the smaller card tag variant and the lifts of an
// app card's tags (.proj .published, .proj .pill), so the tag is the shared chip centred in the card (rules removed; no
// marker; same 61 markers, shifted). Nothing else changed.
// Re-pinned (control-panel-publish-polish, app list icons): style.css gives a loading app icon a soft round placeholder
// of the same size (.proj img.icon-loading; one rule, no marker; same 61 markers, shifted). Nothing else changed.
// Re-pinned (control-panel-publish-polish, busy spinner): design-system.css centres the busy spinner in its row
// (.xrb-busy-after gains align-self) and adds a busy group, a button and its spinner wrapped for a tooltip, that takes
// the row's gap (.xrb-busy-group; 943 -> 944 markers, that class). Nothing else changed.
// Re-pinned (control-panel-publish-polish, Live list): style.css drops the header's published-address link and its
// menu, and styles the Publish tab's Live list (.publication-live-section, .publication-live-link,
// .publication-live-state; no marker; same 61 markers, shifted). Nothing else changed.
// Re-pinned (control-panel-publish-polish, Live rows): a Live row is one line as a Builds row: its title is the address
// (an underlined link, cut short when long) then the version and age (.publication-live-tail); its right side holds
// only the Builds row delete button, which unpublishes and takes the danger tone on hover or focus. The served dot and
// the form's Unpublish and Delete button rules are gone (no marker; same 61 markers, shifted). Nothing else changed.
// Re-pinned (azure-publisher, publisher access and result variants): style.css adds the plugin Settings account,
// prerequisite and site rows (.settings-publisher-access, .settings-account-*, .settings-prerequisite-head; their
// help text uses the shared .xrb-help: 61 -> 63 markers, that class twice) and the warning and error outlines of the
// Publish tab result block (.publication-result.warn/.error, .publication-result-text). Nothing else changed.
// Re-pinned (panel-polish-and-station-fixes): setup.mjs bundles the shared icon set, which gains the vertical-dots More
// icon (same 61 markers). design-system.css adds the status bar More button and menu (.xrb-status-more twice,
// .xrb-status-more-menu once: 944 -> 947 markers, those classes) and an open job log's bottom spacing. style.css places
// the plugin saving spinner at the right of its settings heading (no marker; same 63 markers, shifted). Nothing else changed.
// Re-pinned (panel-session-closed): setup.mjs bundles the shared icon set, which gains the power icon (same 61 markers,
// shifted). design-system.css adds the muted status icon tone for Session closed (.xrb-progress-status-icon--muted;
// 947 -> 948 markers, that class). Nothing else changed.
// Re-pinned (controller-mapping-editor): design-system.css adds the shared controller map (948 -> 1035 markers): the
// .xrb-controller-* classes, the --xrb-input-trigger/grip/stick/face/system colour tokens and uses of the existing
// --xrb-space-* tokens and .xrb-section-label. style.css adds the Settings > Controllers layout, which names
// .xrb-controller-map and --xrb-space-stack (63 -> 65 markers). No rule was removed and no other identifier appears.
// Re-pinned (install-started-progress): setup.mjs shows progress and Cancel instead of a second Install while the plan
// is read after Install was pressed. Markers unchanged (61, same identities); no template or stylesheet change.
// Re-pinned (panel-ux-fixes, controller presets header): style.css replaces the inline schema-row/grid layout with
// header preset alignment and compact-tab spacing. Only controller/header selectors change; no visible text or new
// marker identities are added (same 65 markers, shifted). Native producer and other resource bytes are unchanged.
// Then the two controller halves become ordinary Settings sections: style.css scopes the single-hand grid and
// heading-free/lineless layout to .controller-settings-group, using three more existing .xrb-controller-* markers
// (65 -> 68). No visible text, new marker identity, native source or other setup resource changed.
// Then both controller sections use the same callouts-left/figure-right columns; only the right-hand section's grid
// areas and widths change (same 68 marker identities, shifted). The art and all other setup resources are unchanged.
// Then design-system.css makes callout lines neutral at rest and their input colour only while active. Its new
// .xrb-controller-line.is-active rule repeats two existing internal marker identities (1035 -> 1037); no visible text,
// template, native producer or other stylesheet changed.
// Superseded by the requested line-free map: remove the six line-only rules (1037 -> 1029 markers, removals only).
// style.css narrows the illustration column and starts both columns together; its same 68 markers only shift.
// No visible text, template or native producer changes.
// Then controller callouts use the shared field wrapper: remove bespoke label typography and the indented grid,
// retaining only label/marker placement and an 8px marker (1029 -> 1026 markers, removals only; existing colour token).
// The field renderer is not in this bundle's dependency closure; setup.mjs, templates and native inputs are unchanged.
// Then single-hand settings maps use the existing .settings-grid columns/gap instead of fixed widths. The gallery's
// non-settings half rules are split out (1026 -> 1027 markers, one repeat of .xrb-controller-half); style.css drops
// the custom columns (same 68 marker identities, shifted). No visible text, setup script or native input changed.
// Then the authored controller SVG gets one connected oblique silhouette; design-system.css raises its display cap
// from 250px to 360px (same 1027 markers at the same offsets). Only that numeric CSS value enters these resources;
// controller-art.js is outside the setup bundle. No imported artwork, visible text or native producer changes.
// Refined after visual review: cap the art at 288px/424px with the existing section top-spacing token, and give the
// stick cap the same 1.8px/3px normal/active strokes as its base (1027 -> 1030 markers: existing spacing/input/cap
// identities only). The restored silhouette and centred trigger are authored SVG, outside this setup bundle.
// Dropdown anchor recovery is tree-shaken out of setup. Its source changes only minifier identifier choices:
// old/new bundles with identifier minification disabled are byte-identical; all 61 markers/offsets are unchanged.
// Exact generated bytes were re-reviewed; no setup behavior, visible text, stylesheet or native input changed.
// Then design-system.css adds intrinsic equal-segment sizing with half-padding and the generic inline field-grid
// variant: 1030 -> 1039 markers (existing field-grid/segmented, new segmented-fixed/segment-measure only).
// Exact rules reviewed: hidden label measurement, flex wrapping and intrinsic switch widths; no visible text,
// template, setup script, native input or other resource changes. No integrity or publication rule is relaxed.
// Owner withdrew equal segment sizing: remove all five measurement/fixed rules, restoring the segmented block
// exactly to origin/main (normalized line endings). Only the generic inline field-grid rules remain:
// 1039 -> 1033 markers, removals only. Other resource bytes, native inputs and integrity rules are unchanged.
// Extracting the unchanged horizontal slot geometry into a shared module changes setup minifier identifiers only.
// HEAD reproduces the old pin; old/new bundles without identifier minification are byte-identical; the same
// 61 marker identities/offsets remain. Exact output re-reviewed; no setup behavior, stylesheet or native input changed.
// Final run-field layout replaces inline flex with fixed half-row grid tracks and a full-span switches group.
// design-system.css: 1033 -> 1037 markers; only existing field-grid/spacing markers and the new internal
// .xrb-field-switches selector. Exact four-rule diff reviewed; segmented rules, visible text, setup script,
// other stylesheets, native inputs and integrity/publication checks are unchanged.
// Opt-in live multiselect/authoritative refresh changes are outside setup's dependency closure. HEAD reproduces
// the old setup pin; old/new bundles without identifier minification are byte-identical. Exact generated bytes
// reviewed: only minifier names differ; all 61 internal marker identities and offsets are unchanged.
// Re-pinned (app-development-fixes, item 24): the Camera state label of item 20 is withdrawn, so design-system.js and
// setup.mjs are byte-identical to the earlier pin again; design-system.css keeps one change, the Jobs count drawn as a
// small accent number (one rule, .xrb-console-count, no badge fill); same 1050 markers, offsets shifted. Nothing else.
// Re-pinned (app-development-fixes, item 26): style.css gives the project sidebar (#projects) one gap on every side, the
// card's inline inset (four rules; 69 -> 70 markers, the one new name being the existing .xrb-add-action). Nothing else.
// Re-pinned (app-development-fixes item 32, empty project sections): style.css targets the project list's shared tab bar by
// its design-system class (#projects > .xrb-tabs, the existing class, replacing .nav-tabs; 70 -> 71 markers) and replaces
// the old inline section-name field rules (.sec-input, .add-section-edit; no markers) with two rules sizing the shared name
// editor inside a section heading. No visible product name was added. Nothing else changed.
// Re-pinned (app-development-fixes item 33): style.css restores compact project headings and fits the rename field into
// their spacing. The only new marker (71 -> 72) is the existing .xrb-name-editor class. No visible text changed.
// Re-pinned (app-development-fixes item 34): style.css aligns section rename with project cards. All 73 markers are
// internal selectors or properties; the only addition is .xrb-name-editor-actions. No visible text changed.
// Re-pinned (app-development-fixes item 37): style.css drops the section-specific .xrb-name-editor-actions override
// (73 -> 72 markers). Only internal selectors, properties and animation names remain; no visible text changed.
// Sidebar list presentation moves out of product rules into shared selectors and spacing tokens.
// design-system.css: 1050 -> 1102 markers, sidebar selectors and existing spacing references only;
// style.css: 72 -> 66, removing old sidebar selectors and using the shared stripe inset. No visible text,
// setup script or native input changes. Only these two reviewed stylesheet pins change.
// Apps' creation footer adds shared sidebar inset/spacing rules and a cap token (1102 -> 1118 markers),
// plus product-only fallback selectors and two existing scroll-margin tokens (66 -> 69). The setup bundle's
// only changed input is scrollbars.js: its track stops above the footer (61 -> 62, .xrb-sidebar-list-footer).
// Exact output reviewed against the old pins; these additions are internal selectors and tokens only.
// No setup template, visible labels, authoring transport, or native inputs changed.
// App settings sliders add three style.css rules scoped to .app-setting-range-row. The only two added
// marker occurrences are the existing --xrb-space-stack and --xrb-select-h tokens (69 -> 71).
// Exact stylesheet bytes reviewed; no visible text, setup script, template or native input changes.
// Re-pinned (run-preset-settings): setup.mjs bundles tab-reorder.js, which keeps a pinned tab (Settings' App) after the
// others and out of drags and saved orders (same 62 markers and identities). design-system.css drops the retired console
// Debug chip rule (.run-debug-controls; same 1118 markers, shifted). style.css drops the retired Run tab presets icon,
// Run adjust dialog and controller-only header rules, and adds the lower Settings header's presets icon, scrolling tabs,
// divider, Hands gear offset and APP subgroups (71 -> 79 markers: the existing .xrb-tab, .xrb-icon-button,
// .xrb-section-label, .xrb-section-divider classes and --xrb-space-stack / --xrb-edge-icon tokens). No visible text,
// template or native input changed.
// Separate App card: style.css retargets the card heading and compact sections and drops the tab divider
// (same 79 internal markers, shifted). The tab reorder change only swaps minified identifiers in setup.mjs:
// identical bytes without identifier minification, same 62 markers and offsets. No visible text changed.
// Status bar drawer: design-system.css shares tab typography with the static title, groups the status tabs
// and styles aria-selected. Three extra internal markers (title, repeated tab selector and tablist); no copy changes.
// Sharing keyboard navigation and cancelling detached drags only shift minified identifiers in setup.mjs
// (identical without identifier minification, same 62 markers and offsets).
// Apps and Plugins on the separate-card layout: setup.mjs anchors sidebar tracks to the list (62 -> 63,
// only .xrb-sidebar-list added). The form focus helper is omitted from setup; only minified identifiers
// shift. design-system.css shares four checked-item rules with .xrb-choice-menu
// (1121 -> 1125). style.css adjusts slider, divider, Dev server, sort button and tab layout (79 -> 81:
// existing selectors and spacing, icon and underline tokens). No setup text, template or native input changes.
// setup.mjs bundles design-system.js, which now skips enhancing React-owned subtrees (react-root.js) and shows a chosen
// value's own label when the option list lacks it. The setup view has neither, so no behavior or visible text changed;
// the setup view's markers are unaffected by that.
// style.css adds one `.settings-host` rule (display: contents) for the element React draws the Settings cards into;
// it adds no marker beyond main's (81 after the rebase onto the Dev server and sort-button layout).
// design-system.css adds the switch's On/Off state words (.xrb-switch-on-off, .xrb-switch-state; 1125 -> 1132).
// style.css adds the Application card's folding tabs and section spacing, reusing the existing .xrb-tab class, the tab underline,
// edge icon and stack spacing tokens (81 -> 87). The setup view draws neither, and no setup text, template or native input changed.
// hands.css (bundled for the setup view's look) re-targets the Hands header rule to a descendant selector and adds
// `#hands-app { display: contents; }` for the element React draws the Hands page into, and one loading rule for the
// header inside it; the rule's two selectors (.xrb-app-bar, .xrb-brand) are the only added markers (46 -> 48), none visible.
// setup.mjs bundles workspace-layout.js, which also finds the header inside #hands-app; the bytes change, the markers do not (63).
// setup.mjs bundles design-system.js, whose icon table adds the sidebar and sidebar-open icons; the setup view draws
// neither, so the bytes change and the markers do not (63). hands.css adds the fullscreen Hands workspace layout under
// `#hands-workspace:fullscreen`, which the setup view never has; its spacing and width tokens are the 4 added markers
// (48 -> 52), none visible. The open fullscreen panel floats over the view, so the docked column's tokens are gone.
// The quiet restart changed only the shared cascade: design-system.css drops the Restarting dialog rule and adds the status-bar
// Reloading label and paused-control styles (1132 -> 1134). The setup view has no status bar, no restart and no panel,
// so nothing it shows or does changed; setup.mjs is unchanged.
// style.css adds `flex: none` to the workflow tab strip so a height transition on the card never shrinks it; no marker is added (87),
// only the offsets of the later ones shift. The setup view has no workflow tabs.
// design-system.css aligns add-action hover with ordinary sidebar rows and preserves the keyboard-focus fill.
// The only added marker is a repeat of the internal .xrb-add-action selector (1134 -> 1135).
// design-system.css changes one rule's values: the status bar's page fade (.xrb-status-bar::before) now covers the bar's top
// border and paints that line itself. Same 1135 markers; only the offsets of later ones shift. The setup view has no
// status bar, so nothing it shows or does changed; the other resources are unchanged.
// The reviewed stylesheet delta adds no visible text, imports or URLs; other resources and admission checks are unchanged.
// hands.css also adds #hands-constraints-root to the :is() list of the Layers tab's empty-section rule: no visible text and no new
// marker (still 52), but the content hash and the offsets digest both move.
// The reload spinner's two dimensions are the only changed bytes in design-system.css. Setup has no reload notice;
// all 1135 marker identities are unchanged, with only later offsets shifting.
// hands.css fades the open fullscreen side panel with the view's idle controls: an opacity transition, opacity 0 and no pointer
// input under `#hands-workspace:fullscreen > .hands-viewport[data-idle] ~ .hands-panel`, which the setup view never has. No
// visible text and no new marker (still 52); the content hash and the offsets digest move.
// hands.css groups the Layers tab cards under layer-type headings and adds the cards' drag grip, collapse chevron and drop marks
// (.hands-layer-group, .hands-layer-grip, .hands-layer-collapse, data-collapsed/-dragging/-drop). The only added marker is the
// existing .xrb-icon-button class in the grip and chevron rule (52 -> 53). The setup view draws none of these; no text changed.
// design-system.css drops the sidebar list label's side margin, so section headings start at the cards' left edge, and renames
// the remaining card inset property to --xrb-sidebar-list-item-inset. The dropped reference is the only removed marker
// (1135 -> 1134). The setup view has no sidebar list, so nothing it shows or does changed; the other resources are unchanged.
// Centering the Hands grip removes one shared icon selector; the setup view does not draw the layer cards.
// The shared status bar uses the page inset, and Runtime owns its title offset and fold spacing. Setup has neither view.
// The Runtime preset button uses the accent for its Custom dot; the only additional style.css marker is the existing
// .xrb-presets-custom selector. Setup has no Runtime card.
// job-log.js splits its copy button's click handler into an exported helper (jobLogCopyHandler) that the bundled setup view
// shares with the console; no text, import or URL is added, the same 63 markers, shifted.
// The header rate badges gain an icon: design-system.js adds a screen icon to the shared icon table that the bundled setup
// view carries, and design-system.css adds the .stat-icon rules under .stats-dock. The setup view draws no header rates. No
// visible text, import or URL is added and no marker (still 63 in setup.mjs, 1145 in design-system.css, same identities).
// Re-pinned (design tokens): the three stylesheets now take every colour, space, type size, radius, shadow, opacity, duration and layer
// from three token tiers declared at the top of design-system.css, and the console and Settings rules that named page classes moved
// out of design-system.css (the console ones into console-layout.css, which the setup view does not load). The added markers are
// only --xrb-* custom property names and var() references (1149 -> 2616 in design-system.css, 91 -> 379 in style.css, 53 -> 164 in
// hands.css, which also gains the mesh setup link rule). The setup view draws the same text and loads the same imports and URLs; design-system.js reads its panel-height
// motion from the duration and easing tokens instead of literals, which the setup view does not call (same 63 markers).
// job-log.js keeps each log's follow controller in a WeakMap instead of an xrbFollowLog member on the element, which was the
// only short build-tool name in setup.mjs outside the joined markers. One controller per log as before; no text, import or
// URL is added, the same 63 markers, shifted. The panel's xrb. storage keys are not in this bundle and are unchanged.
// Recordings rename buttons: design-system.js adds a pencil icon to the shared icon table that the bundled setup view
// carries. The setup view draws no pencil. No visible text, import or URL is added; the same 63 markers, shifted.
// Re-pinned (design-system split): design-system.js keeps its exports and its code now sits in one file per enhancer under
// design-system/enhancers/, which the bundled setup view carries in the bundler's order. The same 63 markers, shifted by two
// bytes of module glue; no text, import or URL is added and the stylesheets are unchanged.
// Re-pinned (no page scrollbar while Loading): scrollbars.js, which the bundled setup view carries, also watches the
// data-page-shell-pending attribute and draws no page bar under it. The 53 added bytes are that attribute's name, twice;
// the setup view never sets it. No visible text, import or URL is added; still no markers.
export const AUDITED_SETUP_RESOURCES = Object.freeze({
  // Re-pinned (Output list click): choose() in dropdown.js tells the page when a click lands on a disabled or removed field. Setup
  // draws no dropdown that fires it; the bundle keeps its 34,247-byte length and empty marker inventory, and no text, import or URL changes.
  // Re-pinned (shared model in TypeScript): the setup bundle changes only minified local names (20 bytes, same length; no
  // identifier, import, URL or marker changes). Reviewed byte by byte against the bundle built from main.
  // Re-pinned (Refresh glyph): only the shared icon path changes; no identifiers, imports or URLs change.
  // Re-pinned (dropdown status names): optional spoken names for marked choices; setup draws no marked options.
  // Re-pinned (already chosen): single-choice menus can distinguish a checked, non-actionable choice from an unavailable one.
  // Re-pinned (dropdown check alignment): positions the tick from the menu edge and accounts for native scrollbar space.
  // The setup view's bottom action row uses the same class as other dialogs; wording, operations and imports are unchanged.
  // Searchable dropdowns change only the minifier's local q/N names in the setup bundle; same bytes in length, no markers.
  // Shared popup scrollports toggle a gutter; top-layer popups ignore clipping by ordinary ancestors. No branded markers added.
  // Action menu positioning changes minified locals only in setup; unminified executable bytes are unchanged.
  // Re-pinned (shared job identity model): job-log.js now imports sameJobInstance from the TypeScript model. The
  // unminified bundle's executable output matches main after esbuild source-path labels are removed; the minified
  // bundle keeps its 32,305-byte length and empty marker inventory. No runtime code or visible text changes.
  // Floating scrollports ignore page chrome without changing window clipping; no new branded markers.
  // Job identity checks changed minifier names only; the two bundles without identifier minification are byte-identical.
  // Re-pinned (dropdown scroll ordering): captures ancestor scroll offsets after focus and ignores delayed scroll reports
  // for unchanged containers. The bundled bytes change (same length); no visible text or branded markers are added.
  // Re-pinned after the tooltip redraw fix: the tooltip code is tree-shaken from setup. Only minified local names
  // change; the bundle has the same length and no marker, visible text, import or URL changes.
  // Shared copy feedback now positions pills outside copy blocks; setup's log stays inside its copy block. No new markers.
  // Re-pinned (dropdown option pictures and one-line options): the dropdown code is tree-shaken from setup. Only one
  // minified local name changes (J to U, six times); same 32,602-byte length, no marker, visible text, import or URL changes.
  // A dropdown list lines up with one edge of its trigger inside the card or panel around it before falling back to the
  // window clamp. No markers, visible text, imports or URLs change.
  // Re-pinned (floating dialog header band and kept page scrollbar layer): scrollbars.js, which the bundled setup view
  // carries, starts a floating dialog's bar below its header band and keeps the page's own bar layer from install on. The
  // setup view opens no floating dialog. 320 bytes added; no visible text, import, URL or marker (still none).
  // Re-pinned (video-camera, filled-hand and stereo glyphs): three icon paths are added to the shared icon table that setup
  // bundles. No identifiers, imports, URLs or visible text change; the marker inventory stays empty.
  // Re-pinned (Update review size easing): panel-motion.js adds a dialog size easing that setup never calls, so it is
  // tree-shaken and the minifier only swaps two local names (T and B, 19 places). Same 33,799-byte length; no marker,
  // visible text, import or URL changes.
  // Re-pinned (chevron-left and chevron-right glyphs): two icon paths are added to the shared icon table that setup bundles.
  // Built without identifier minification, the bundles differ only by those two entries; minified, local names shift.
  // No imports, URLs or visible text change; the marker inventory stays empty.
  // Re-pinned (both of the above together): the bundle holds the size easing and the two chevron paths, 34,247 bytes; no
  // marker, visible text, import or URL changes.
  // Re-pinned (Repeat glyph): one icon path is added to the shared icon table the setup view carries; no marker, visible text,
  // import or URL changes.
  // Re-pinned (circled down arrow): the shared icon table that setup bundles gains the arrow-down-circle entry, 34,573
  // bytes; it is the only difference from the earlier bundle. Setup draws no such icon. No markers (still none), visible
  // text, imports or URLs change. Together with the Output list click above, the bundle's inputs differ from each side's
  // only by the other's file (icons.js, dropdown.js); the rest of the bytes are same-length minified local names.
  // Both together (Repeat glyph and circled down arrow): the bundle's inputs differ from main's only by the arrow-down-circle
  // entry in icons.js and from the branch's only by the repeat entry, 34,864 bytes; no markers, visible text, imports or URLs.
  'setup.mjs': ['ebfa43b6c5762b6169289e7987131482ee1345826f95d4c96b7fdb588c738f48', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  // Prerequisite buttons already use explicit action or icon sizing; its footer is not a shared dialog action row.
  // The selected-tab indicator rule paints a whole-device-pixel bottom border instead of a 1px fill. Only that rule's
  // declarations changed: the same 1145 marker identities in the same order, no visible text, imports or URLs. Setup draws no tabs.
  // A presets button's Custom dot takes the accent on every page: one color in one rule. The same 1145 markers in the same
  // order, shifted; no visible text, imports or URLs. Setup has no presets button.
  // The status bar's reload spinner takes the place of an item's dot, so its label starts where the item's did: the four added
  // markers are the dot size custom property --xrb-status-dot (1145 -> 1149); no visible text, imports or URLs. Setup has no status bar.
  // An idle header rate's -- takes its unit's grey: one added rule with no markers, so the same 1149 markers in the same order,
  // shifted; no visible text, imports or URLs. Setup has no header rates.
  // Re-pinned (design-system primitives): design-system.css adds the radio, small-size, loading-spinner and separator rules and the number-slider grid
  // (2616 -> 2650 markers: --xrb-* custom properties, the new .xrb-* classes and their data attributes); style.css drops the two slider-row
  // grids that .xrb-number-slider replaces (379 -> 375). No visible text, imports or URLs; setup draws none of these controls.
  // Re-pinned (design-system layout): design-system.css gains the flex, grid, scroll-area, split-pane and resize-handle rules and takes the
  // settings grid from style.css (2650 -> 2695 and 375 -> 373 markers: --xrb-* properties and the new .xrb-* classes and data attributes);
  // hands.css keeps its 164 markers with one focus rule changed. No visible text, imports or URLs; setup draws none of these layouts.
  // Re-pinned (compact fields): design-system.css adds the .xrb-compact-fields grid and its --xrb-compact-field-min and
  // --xrb-compact-field-sides-min tokens and drops the .xrb-field-switches row it replaces (2695 -> 2704 markers: those --xrb-*
  // names, the .xrb-switch-sides class they read and the existing spacing tokens they use);
  // style.css drops the .governor-steppers grid, now .xrb-compact-fields, and adds the line General's switches start under its
  // dropdowns (still 373: one --xrb-space-stack out, one in). No visible text, imports or URLs; setup draws no settings grid.
  // The Jobs count number's weight is bold instead of semibold: one declaration, the same 2704 markers in the same order,
  // shifted by the shorter token name; no visible text, imports or URLs. Setup has no status bar.
  // Re-pinned (status bar tab checkboxes): design-system.css adds the status bar More menu's per-tab checkbox rows
  // (2704 -> 2727 markers): the new .xrb-status-show (4) and .xrb-status-show-box (5) classes, the existing
  // .xrb-status-more-menu class, and the existing --xrb-space-10, --xrb-radius-sm, --xrb-interactive (2),
  // --xrb-border-hover, --xrb-surface-subtle, --xrb-text-on-interactive, --xrb-check-width, --xrb-check-height,
  // --xrb-check-stroke (2), --xrb-check-shift-y and --xrb-check-idle-line tokens. The tick's content is empty; no visible
  // text, imports or URLs. Setup has no status bar.
  // Re-pinned (shared hover): design-system.css adds one --xrb-hover-line token to each theme block and uses it for every
  // control and menu hover border, in place of the stronger --xrb-border-hover (2727 -> 2734 markers: one --xrb-shadow-hover-ring token and the base --xrb-hover-line, which every theme reads;
  // the hover rules that now read it). No visible text, imports or URLs; setup draws no hover states from these rules.
  // Re-pinned (secondary tabs): design-system.css adds the .xrb-secondary-tabs strip and its .xrb-secondary-tab buttons, drawn
  // like the console tabs, and hides the drag grip of a preset menu row that cannot be dragged (2734 -> 2758 markers: the new
  // .xrb-secondary-tabs (2) and .xrb-secondary-tab (5) classes, the existing .xrb-tab-indicator, .xrb-preset-menu (2) and
  // .xrb-preset-grip classes, and the existing --xrb-space-4, --xrb-space-8, --xrb-radius-md, --xrb-text-secondary (2),
  // --xrb-font-size-sm, --xrb-font-weight-semibold, --xrb-surface-subtle (2), --xrb-text-primary (3) and --xrb-surface-raised
  // tokens). No visible text, imports or URLs; setup draws no secondary tabs or preset menu.
  // Re-pinned (design component library): design-system.css adds the compact sidebar list rules and drops the rules of five unused
  // patterns (on top of the secondary tabs above: 2758 -> 2733 markers, --xrb-* custom properties and .xrb-* classes only); no visible text, imports or URLs.
  // Re-pinned (compact rows at their heading's edge): design-system.css changes only the width and start margin of a compact
  // sidebar row, which setup does not draw; no markers, visible text, imports or URLs.
  // Re-pinned (toast-only background failures): remove the retired status item’s single colour rule. Setup does not draw
  // a status bar; no markers, visible text, imports or URLs changed.
  // Re-pinned (Panels group label and Headset connection pill): spacing for a labelled menu group and a Select variant
  // sharing compact Toggle geometry. Setup uses neither; no visible text, imports, URLs or identifier markers changed.
  // Re-pinned (active pill Select): shares the compact Toggle's chosen styling; setup draws no pill Select.
  // Re-pinned (regular-weight Item messages): adds only typography/wrapping; setup does not render this variant.
  // Re-pinned (warning messages): shares the existing Help color declaration with the Item warning message.
  // Re-pinned (header run status): adds an invisible caption sizer and uses the run icon size token. Setup has no run control.
  // Re-pinned (Input trailing action): the shared field can contain a small action; setup draws no such input.
  // Re-pinned (card edge actions): shares the existing toolbar end offset; setup has no card header actions.
  // Re-pinned (already chosen): the disabled check uses the usual selection color only for a choice already added elsewhere.
  // Re-pinned (dropdown check alignment): shares the chevron's inset and leaves the text column and multi-select layout alone.
  // Re-pinned (warning message height): the shared small button height and item padding set the warning row's minimum.
  // Re-pinned (hidden run caption): overrides the global hidden display rule to reserve header geometry before the first status.
  // Re-pinned (plugin availability): only the inert plugin content wrapper and dimmed card rules change. Setup has neither.
  // Re-pinned (trailing action focus): removes two outline overrides. Setup has no inputs with trailing actions.
  // Re-pinned (danger icon buttons): shares the former package hover and focus colors and excludes them from the neutral Item state.
  // Shared soft warning only: an amber tint with legible ink, leaving existing setup badges unchanged.
  // The shared Notice class compensates the existing stack gap without changing list rows or setup fields.
  // Soft warning uses only the standard warning hue; ordinary setup badges are unchanged.
  // Loadable buttons reserve their spinner space without changing the existing setup buttons.
  // Shared small-dialog frame and wrapping actions. Existing setup retains its width, header and body layout.
  // Unavailable content dims only the card's children; no prerequisite view uses the plugin status wrapper.
  // Compact counted tabs may use a settings heading as well as a workspace sidebar; setup has no such tab strip.
  // Shared select/action row adopts the existing settings-picker layout; setup does not draw this row.
  // Shared plain empty state and one inactive settings-card rule; setup draws neither variant.
  // Shared dialog corner follows the first title line. The packaged progress corner is unchanged.
  // Shared section divider supports the Settings optical inset; setup uses the unchanged default.
  // Status Jobs count reserves two tabular digits and uses tab typography; setup has no footer bar.
  // Jobs uses Plex Bold without a stroke or baseline offset; the reserved slot is unchanged.
  // Jobs only renders an active count, without a reserved slot; setup still has no footer bar.
  // Optional fixed search row and scrollable options; no existing setup control opts in.
  // Message rows of every tone reserve the small action height and use the shared muted text color.
  // Shared popup lists inset scrolling rows and keep the search inset outside the scrollport.
  // Keep the search divider the standard border color when its input is focused.
  // Action menus use the available viewport; only Select lists retain the 260px cap.
  // Shared toast uses one primary action and a permanent dismiss button; same marker inventory.
  // The smaller Jobs count and aligned Logs dot introduce no new markers.
  // Disabled number inputs and their steppers share the same opacity, with no marker changes.
  // Item stripes span the body and follow its bottom padding; Jobs-specific alignment moves out of the setup stylesheet.
  // Every preset row can reorder; remove the cursor override and hidden grip rule for read-only presets.
  // Counted tabs anchor their existing notification dot after the pill instead of beside the label. No setup tabs or markers change.
  // Console counts size to their digits instead of a two-digit slot. Setup has no console; markers unchanged.
  // Run headers reserve the widest caption with even padding. Setup has no run header; markers unchanged.
  // The dialog close glyph uses equal corner insets for ordinary and progress headers. No marker changes.
  // Neighbouring chips share one spacing token across filters, tooltips and header rates. No marker changes.
  // Update conflict dialog adds only ds-prefixed layout and scroll rules; setup draws none of them, and no marker is added.
  // Large answer buttons, dialog instructions and folded chevrons add shared rules without visible text, URLs or branded markers.
  // Setup has no stackable workspace; the responsive layout changes no setup controls or audited markers.
  // Action badges add button.state hover, focus and spinner rules; the setup view has no action badge. No markers, text, imports or URLs change.
  // Folding sidebar headings, card headers, output lists, revealed row actions, floating dialogs, option pictures and
  // one-line options add ds-prefixed and shared rules; setup draws none of them. No content, URL or marker changes.
  // Re-pinned (Update review): design-system.css adds the .ds-update-changes list area and its note and title rules. Only those
  // rules change: no markers (still none), visible text, imports or URLs. Setup draws no Update review.
  // A saving dropdown draws its spinner in the chevron's place instead of widening its button; the setup view draws no
  // dropdown. No markers, text, imports or URLs change.
  // Segmented tabs in a labeled field take the field control height, and a header run button waiting on the panel is
  // grey with no hover or press fill; the setup view draws neither. No markers, text, imports or URLs change.
  // Re-pinned (test dialog header band and lone dropdowns): design-system.css adds the shared drag handle, the floating
  // dialog's header band and backdrop inset, and a lone dropdown spanning its field-grid row. Setup draws no floating dialog,
  // drag handle or field grid. Only those rules change: no markers (still none), visible text, imports or URLs.
  // Re-pinned (rows on scaled screens): segmented tabs in a labeled field take their height from the text line, padding
  // and border, as inputs do, instead of the field height token. Setup draws no segmented field. Only that rule changes:
  // no markers (still none), visible text, imports or URLs.
  // Re-pinned (Update review fits its list): the .ds-update-changes list drops its fixed height and the unused note rule
  // goes. Setup draws no Update review. Only those rules change: no markers (still none), visible text, imports or URLs.
  // Re-pinned (media card): design-system.css adds the ds-media-card rules and lists the card beside the sidebar list item
  // in its base and hover rules. Setup draws no media card. Only those rules change: no markers (still none), visible text,
  // imports or URLs.
  // Re-pinned (timeline): design-system.css adds the ds-timeline rules and the --ds-shadow-gap token for the gap around its
  // handles. Setup draws no timeline. Only those rules change: no markers (still none), visible text, imports or URLs.
  // Re-pinned (switch answers only its track): the switch's hover border and pointer cursor move from its wrapper to its
  // track, in five existing .ds-switch rules. Setup draws no switch. No markers (still none), visible text, imports or URLs.
  // Re-pinned (output list time line, choice ending in a badge): the output list's job-time rule splits into its type,
  // its place on a summary line and its place alone in a row without output, and a choice-list row ending in a state badge
  // drops its right padding. Setup draws neither list. No markers (still none), visible text, imports or URLs.
  // Re-pinned (lone dropdown keeps one column): design-system.css drops the rule that spanned a lone dropdown across its
  // field-grid row. Setup draws no field grid. Only that rule goes: no markers (still none), visible text, imports or URLs.
  // Re-pinned (opaque floating dialog backdrop): the floating dialog's backdrop also ends above the status bar or open drawer
  // and is painted in the page surface token instead of the scrim. Setup draws no floating dialog. Only that rule changes:
  // no markers (still none), visible text, imports or URLs.
  // Re-pinned (recording cards and toggled icon buttons): the media card takes the sidebar row's selected rule and a pressed
  // icon button gets the chosen fill. Setup draws neither; no markers (still none), visible text, imports or URLs change.
  // Both together (with the backdrop, media card and pressed icon button rules): the stylesheet differs from each side's only
  // by the other side's rules; no markers (still none), visible text, imports or URLs.
  // The inlined setup stylesheet has no URLs, visible text or branding markers; its even rows apply only to Debug Tests.
  'design-system.css': ['c5cde2c001d58f2ab5b930ffbe9279c31c5ca1ddb98dcc351dd2f6db3f15d429', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  // Settings tab alignment, drag cursors and the first Application heading change only panel rules. Setup has neither card;
  // the two added markers are the existing .xrb-tab-dragging class (89 -> 91), with no visible text, imports or URLs added.
  // The App slider row uses three columns only when a unit readout follows the slider, which drops its number-width minimum.
  // No marker is added or removed (still 91, same order); setup has no App card.
  // Render's Adaptive FPS section lays its three steppers in one row (.governor-steppers, .governor-stepper). The one added
  // marker is the existing --xrb-space-stack token (91 -> 92), with no visible text, imports or URLs; setup has no Render card.
  // The Runtime card's own accent Custom dot rule goes, now that design-system.css gives every presets button that dot. Its
  // .xrb-presets-custom selector was the one removed marker (92 -> 91); no visible text, imports or URLs. Setup has no Runtime card.
  // Re-pinned (Debug overlay dialog): the Hands dialog rules also select .debug-overlay-dialog, and its body and loading spinner
  // get their own rules. The two added markers are the existing .xrb-dialog-close-corner class in the new header selector and
  // the existing --xrb-space-20 token for the body's top margin (373 -> 375). No visible text, imports or URLs; setup has no Debug dialog.
  // Re-pinned (plugin boolean settings): the rule stretching a plugin's boolean setting across the settings grid goes, so it
  // takes one column like other fields. It held no marker (still 375, same order, later offsets shift). No visible text,
  // imports or URLs; setup has no plugin settings card.
  // Re-pinned (plugin configuration saves on change): the unused .settings-config-actions rule (the removed Save row) goes.
  // It held no marker (still 375); later offsets shift. No visible text, imports or URLs; setup has no plugin settings card.
  // Re-pinned (advanced runtime settings): the settings grid also spans .settings-advanced, a section's folded Advanced
  // in a plugin's runtime settings, across both columns. No marker is added (still 375, same order, later offsets shift);
  // no visible text, imports or URLs. Setup has no plugin settings card.
  // Re-pinned (Controllers tab): style.css draws the LEFT and RIGHT headers of a controller as plain section titles, with one
  // rule that resets the band (375 -> 376 markers: the existing .xrb-section-label class in that selector). No visible text,
  // imports or URLs; setup draws no controller settings.
  // Re-pinned (one Headset preset menu): the Controllers heading row that held its own presets menu goes, with its rules.
  // Its three markers go with it (376 -> 373): the .xrb-section-label class in the heading selector and the --xrb-space-8
  // and --xrb-font-size-md tokens. No visible text, imports or URLs; setup draws no controller settings.
  // Re-pinned (Headset Run): the Quest status and connection rules add two markers (373 -> 375): the --xrb-space-field token twice. No visible text, imports or URLs; setup draws no Run tab.
  // Re-pinned (Settings > Agents): style.css adds the Agents page's card rules (.agents-*; 375 -> 395 markers: the --xrb-* tokens
  // those rules read, in no other markers). No visible text, imports or URLs; setup draws no Agents settings.
  // Re-pinned (Agents relay card): style.css adds the device list rules (.agents-devices, .agents-device; 395 -> 400 markers: the --ds-*
  // tokens they read). No visible text, imports or URLs; setup draws no Agents settings.
  // Re-pinned (dialog action labels, ds- rename): style.css lets the question dialog's buttons grow to fit their label instead of a fixed
  // 96 px width, with ds- names, so it has no markers (was 400, the --xrb-* tokens). No visible text, imports or URLs.
  // Re-pinned (Headset Run reason): style.css spaces the warning or prerequisite under the Headset line and lays the
  // prerequisite out (.headset-problem, .headset-prerequisite, with the --ds-space-8 and --ds-space-4 tokens; still no
  // markers). No visible text, imports or URLs; setup draws no Run tab.
  // Re-pinned (Agents page on the settings patterns): the Agents page is drawn with the settings card's own sections, fields
  // and list rows, so its layout rules go (.agents-section, -layer, -fields, -buttons, -devices, -device, -key-dialog,
  // -key-form); the key input's Show button row stays. No visible text, imports or URLs; setup draws no Agents settings.
  // Re-pinned (Headset Run status and WiFi, Build publish notice): the Quest status is the shared state badge, so its two
  // .headset-status rules go, and the WiFi checkbox sits right as Dev server does (#act-wifi joins that selector); the notice
  // under Build is a Builds row (.package-publication-needed). No markers, visible text, imports or URLs; setup draws no Run
  // or Build tab.
  // Re-pinned (Headset Run install notice): removes the obsolete prerequisite grid; setup does not draw the Run card.
  // Re-pinned (Build publish notice): removes local row styling now handled by the shared Item message and action.
  // Re-pinned (Apps action notice spacing): shares the card's vertical padding token between warning rows.
  // Re-pinned (Headset status spacing): matches the inline status gap of other fields; setup shows no Platform controls.
  // Re-pinned (AI key input): removes the dedicated row now handled by the shared Input.
  // Re-pinned (card edge actions): Apps now uses the shared edge utility instead of the local end margin.
  // Re-pinned (Headset warnings): the standalone alert margin is replaced by the shared Item message layout.
  // Re-pinned (danger icon buttons): removes the moved package hover and focus rule; row visibility is unchanged.
  // Sidebar run and plugin issue dots share the corner; the plugin header reserves its availability badge.
  // Removed the two feature-specific notice gap selectors in favor of the shared Notice rule.
  // Compact settings section title trims to the capital line; a lone icon does not enlarge the layout.
  // Removed the separate Ask layout rules; the shared dialog stylesheet owns the layout.
  // Removed the old whole-card opacity for switched-off settings.
  // Reserved spinner space in a plugin settings heading; prerequisites do not use that heading.
  // Shared settings card divider inset, including cap-trimmed headings and bare controls. No setup view matches it.
  // Shared section title/help spacing only; the setup view does not draw destination headings.
  // Settings divider tokens and the actual shared Notice row selector; setup has no settings card.
  // Unavailable plugins never draw a blank settings card; setup uses no plugin settings card.
  // App AI off reuses the existing empty state and no longer needs special card padding.
  // Hands and Debug use the shared dialog corner instead of a separate top margin. No marker changes.
  // Workflow, Hands and plugin groups use the chip gap; Run options wrap at the right edge. No marker changes.
  // Headset Render tab preview layout: five internal layout rules (.render-columns, .render-settings, .render-preview, canvas) and one container query. No marker or visible text changes.
  // The shared stylesheet now owns the folded chevron; removing its page rule changes no setup text or branded markers.
  // The card header and the revealed delete move to the shared stylesheet; only those page rules are removed. No marker changes.
  // The app card's toolbar beside the Platform tabs takes the field control height; setup has no app card. No marker changes.
  // Re-pinned (rows on scaled screens): that toolbar takes the tabs' height from a zero-width strut built as they are, in
  // three rules; setup has no app card. No markers, visible text, imports or URLs change.
  // Re-pinned (switch answers only its track): .settings-debug-switch keeps only its row height, now on the switch's own
  // wrapper; setup draws no Settings switch. No markers, visible text, imports or URLs change.
  'style.css': ['60d4056914a3fda21e67c5509a17110524d93dc1db3bbe17c4e5bc64e83fa070', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  // A layer card keeps its grip on the header row: only Layers tab rules change (grip position, title style and width,
  // header wrapping order), with one empty-content row break. The same 53 markers in the same order, shifted; no visible
  // text, imports or URLs. The setup view draws no layer cards.
  // Re-pinned (Hands layer sections on a store): hands.css drops the rule that hid the hidden layer section pickers, which the
  // setup view never draws. The same 164 markers (no marker sat in the removed rule), shifted;
  // no visible text, imports or URLs.
  // Re-pinned (Smoothing card readouts): hands.css adds the readout row (.hands-layer-readouts), five rules with no visible text.
  // The five added markers (164 -> 169) are the --xrb- custom properties they read; the setup view draws no layer card.
  // Use saved stays in the Hands section rather than becoming a second toast action.
  'hands.css': ['b1af3d04b6e3bc5ab8e4a87ed9e8fcbbefd8a07c3ad2576864066f43f3591237', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  'host.css': ['7c0e72e0cb59c11331f6d706dc57ff4a5b5d619dc5b8f0013dd5f7fef595a5ab', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  'index.html': ['d2e37d16a947ee837daeb42a157bafbcae67108daef51ffd826dce20d51044fd', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
} as const);
Object.values(AUDITED_SETUP_RESOURCES).forEach(Object.freeze);
const bundles = new WeakSet<object>();
const contexts = new WeakMap<object, { root: string; bundle: Awaited<ReturnType<typeof buildPrerequisiteResources>> }>();
export const SETUP_RESOURCE_PREFIX = 'runtime/prerequisites/';
export const resourceHash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export async function buildPrerequisiteResources(signal?: AbortSignal) {
  const ui = path.join(PANEL_DIR, 'ui'), inputs = new Map<string, string>();
  const read = async (file: string) => {
    signal?.throwIfAborted(); await plainPath(file);
    if (!file.startsWith(`${ui}${path.sep}`) || (await fs.stat(file)).size > 4 * 2 ** 20 || inputs.size > 512) throw new Error('Invalid core view resource input');
    const bytes = await fs.readFile(file); inputs.set(file, resourceHash(bytes)); return bytes.toString('utf8');
  };
  const bundled = await build({ entryPoints: [path.join(ui, 'features/console/packaged-setup.js')], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'chrome120',
    minify: true, legalComments: 'none', sourcemap: false, plugins: [{ name: 'checked-core-view', setup(builder) {
      builder.onLoad({ filter: /\.js$/ }, async args => ({ contents: await read(args.path), loader: 'js' }));
    } }] });
  const files: Record<string, string> = { 'setup.mjs': bundled.outputFiles![0].text };
  // These are the existing panel cascade, in its existing order. Only non-rendering comments are removed.
  const sources = { 'design-system.css': 'design-system/design-system.css', 'style.css': 'pages/style.css', 'hands.css': 'features/hands/hands.css' };
  for (const [name, source] of Object.entries(sources)) files[name] = (await read(path.join(ui, source))).replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const setupImport = '@import url("./components/setup.css");';
  if (!files['design-system.css'].includes(setupImport)) throw new Error('Core prerequisite stylesheet import changed');
  // The packaged view serves a closed resource inventory, so the shared import must be inlined and audited with its parent.
  const setupStyles = (await read(path.join(ui, 'design-system/components/setup.css'))).replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  files['design-system.css'] = files['design-system.css'].replace(setupImport, setupStyles);
  // Owner-approved package-host backdrop only. The shared card/cascade stays unchanged;
  // a separate inventoried stylesheet also preserves the native no-inline-style CSP.
  files['host.css'] = 'dialog::backdrop{background:var(--bg)}';
  files['index.html'] = '<!doctype html><meta charset="utf-8"><title>Install prerequisites</title><link rel="stylesheet" href="design-system.css"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="hands.css"><link rel="stylesheet" href="host.css">';
  const verify = async () => { for (const [file, hash] of inputs) if (await digest(file, signal) !== hash) throw new Error('Core prerequisite view changed during delivery'); };
  await verify();
  for (const [name, text] of Object.entries(files)) {
    const expected = AUDITED_SETUP_RESOURCES[name as keyof typeof AUDITED_SETUP_RESOURCES];
    const markers = [...text.matchAll(/(?:xr[ -]?build|@xr-build|xrb[-_])/gi)].map(m => [m.index, m[0]]);
    if (!expected || resourceHash(text) !== expected[0] || markers.length !== expected[1] || resourceHash(JSON.stringify(markers)) !== expected[2])
      throw new Error('Core prerequisite resource changed: review exact bytes and non-visible identifiers before delivery');
  }
  const result = Object.freeze({ files: Object.freeze(files), hashes: Object.freeze(Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, resourceHash(bytes)]))), verify });
  bundles.add(result); return result;
}

/** Internal authority: neither this token nor source paths are serialized into target options. */
export async function bindPrerequisiteResources(bundle: Awaited<ReturnType<typeof buildPrerequisiteResources>>, root: string, inventory: Readonly<Record<string, string>>) {
  if (!bundles.has(bundle)) throw new Error('Unproven core prerequisite resources');
  await bundle.verify();
  for (const [name, hash] of Object.entries(bundle.hashes)) if (inventory[SETUP_RESOURCE_PREFIX + name] !== hash) throw new Error('Prerequisite resource mapping changed');
  const context = Object.freeze({}); contexts.set(context, { root: await plainPath(root), bundle }); return context;
}
export async function checkedPrerequisiteResources(root: string, inventory: Readonly<Record<string, string>>, context?: object): Promise<ReadonlySet<string>> {
  if (!context) return new Set();
  const record = contexts.get(context);
  if (!record || record.root !== path.resolve(root)) throw new Error('Invalid core prerequisite resource authority');
  await record.bundle.verify();
  const paths = new Set<string>();
  for (const [name, hash] of Object.entries(record.bundle.hashes)) {
    const relative = SETUP_RESOURCE_PREFIX + name;
    if (inventory[relative] !== hash || await digest(path.join(root, relative)) !== hash) throw new Error('Core prerequisite resource hash or destination changed');
    paths.add(relative);
  }
  return paths;
}
