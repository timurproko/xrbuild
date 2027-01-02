# Shared UI components

The Design page (`/design`) is the component library. Its sidebar has three tabs: **Tokens** (the stylesheet's colours,
type, spacing, radius, shadows, sizes, motion and icons), **Components** (each design-system part with its variants and
how to use it, grouped by kind) and **Samples** (the app's own views and each distinct modal, drawn by the code the app
runs). Every page renders the same source the app is built on, never a copy, so changing a component changes both. Reuse
`/design-system/design-system.css` and `/design-system/design-system.js` rather than copying product-specific styles.

## Build UI from the design system

New UI, such as a plugin's settings, an AI tab or a headset view, is built only from the components, tokens and samples
the Design page shows: no class names, colours, sizes or copied markup of its own. The project skill
[`build-ui`](../.delivery/skills/build-ui/SKILL.md) holds the table of which component answers which need. When nothing
fits, extend or add a component and its Design page in the same change (see [Add a component](#add-a-component)).

## Labels

Every label starts with a capital letter and the rest stays lowercase unless it is a name: Output, Report, Manifest has errors, Just now. Values keep their spelling: ids, file names, units, durations, addresses and names such as adb or WebXR. Headings drawn in capitals by CSS stay, and text after a colon continues in lowercase. A state's word comes from one list, `ui/design-system/status-words.ts` (drawn on the Design page Status words); the state id stays as the server spells it. A small opener with a chevron is always the `Disclosure` component, never a bare `<details>`; only a developer overlay that cannot load the panel's stylesheet (the Voice Assistant developer view) keeps the browser's own marker. `test/label-capitals.test.ts` fails on a shown label that starts with a small letter; a value that must start small carries `label-case: value` on its line.

## Compact dropdown

The compact dropdown uses the same select enhancement, keyboard handling, disabled states and
listbox as the standard dropdown, with a 28px control and smaller text:

```html
<label>Choice
  <select data-ds-compact data-ds-fit-options data-ds-align="end">
    <option>First choice</option>
    <option>A longer choice</option>
  </select>
</label>
```

`enhanceSelects(document)` enhances these selects automatically, including dynamically added ones.
For a single select, call `enhanceSelect(select)` and retain its disposer.

- `data-ds-compact`: shared compact size; omit it for standard fields.
- `data-ds-fit-options`: stable intrinsic width sized to the longest option, without moving adjacent controls.
- `data-ds-align="end"`: align the popup's right edge with the control, clamped to the viewport.

These flags are independent. Apps' Debug profile and the Design library's sidebar reuse the compact
variant; the Select, Input and Switch pages include enabled and disabled examples. The Sidebar page also draws a **Compact rows** variant (`SidebarList compact`): plain one-line rows without item cards, which the Design sidebar uses.

## Sidebar cards and add actions

Shared workspace sidebars fit their content, capped by available viewport height with internal
scrolling for longer lists. Hands and Debug use the same content-fit behavior and shared 340px default width for their right panels, including when first opened on a narrow viewport. Sidebars clamp to the shared 270px compact minimum; saved widths remain independent. The left-side lists in Apps, Plugins, Settings and Design use the Apps card inset on every edge, including below an add action; tool sidebars retain their 16px bottom inset. See the [design system](../packages/control-panel/ui/design-system/DESIGN-SYSTEM.md#components) for the shared sidebar list parts and spacing tokens.

Hands tabs prefer text, then switch together to Setup (gear), Transform (3D axes), Display (eye), Mesh (hand) and Log (console) icons. Only if the icons also cannot fit do tabs enter the more menu; the selected tab stays visible and all tabs retain accessible names.
Shared add-action buttons retain a solid border in idle, hover and keyboard-focus states. Their hover uses the same surface, neutral border and foreground text as regular sidebar items; keyboard focus keeps the shared focus ring.

The Apps sidebar keeps its list mounted through background redraws and project updates. Unchanged rows retain their hover and focus; new project data updates in place without resetting the list's scroll position or closing a project menu.

Header Play/Stop buttons and FPS badges share `--ds-header-control-h` (34px). Run buttons stay square with unchanged accessible Start/Stop labels and keyboard focus treatment.

## Tabs and search underline

Text, compact, activity, icon and legacy tabs share the same 1px rounded accent underline, aligned to the divider and rounded to whole device pixels, so every bar draws it equally thick at a fractional display scale such as 150%. Search uses that same thickness across its field. `installTabs()` enhances every ARIA tablist and search bar; selection changes animate, while entry/resize snaps into place and reduced motion disables transitions. Hosts still own selection and panels. Selected text/icons and sidebar choice-list items use the bright theme foreground (white in dark mode), while inactive entries stay muted.

Tab clicks and keyboard selection reuse Apps' shared 220ms card-height transition for both growth and shrinkage. Rapid switches retarget from the current height, reduced motion skips animation, and completion restores natural height and scrolling. Transient overflow is hidden from native and overlay scrollbars until the transition settles; tab-strip underlines are not clipped.

Icon tabs use shared `ds-tab-icon`, `ds-tab-label`, `ds-tab-action` and `data-icon-tabs` primitives. Leading and trailing icon frames have equal optical insets, including after overflow changes which tab is first visible. The Design navigation examples show both text and icon variants.

## Delayed page loading

`ui/features/shell/page-loading.js` shares Loading across Apps, Plugins, Settings, Hands, Debug, Cameras and Design. It is suppressed for loads below 400ms and stays until critical view initialization, document resources, non-lazy images and fonts settle. During pending loads the header shows only its title and page menu; status/maintenance labels, FPS, run controls and case pickers return after readiness. The menu stays usable; layout measurements are preserved while pending content is inert and hidden. Optional background status scans do not gate Apps. Overlapping view loads share one lifecycle and page exit cancels delayed feedback.

## Controller map

`ui/features/hands/controller-map.tsx` (the `ControllerMap` component) draws both controllers from an owner-approved adaptation of public controller reference art
(`ui/shared/controller-reference-derived.svg`, loaded by `ui/shared/controller-art.js`; provenance and the source's restricted terms
are in `ui/shared/controller-reference-attribution.txt`). It is source-derived, not an independently drawn original. Each
input has one field, grouped by input colour (thumbstick axes/press, face buttons, system/menu, trigger, grip) and
ordered by drawing height within a group; there are no leader lines. `mountControllerMap(host, { slots, bindings, actions, readOnly, hand, showHeading, onChange })` in `controller-map.js` draws it into `host`; omit `hand` for both
controllers or pass `left` / `right` for one, and use `showHeading: false` when the owning Settings section supplies
its title. Each callout is a shared dropdown that
offers only the choices that fit the input and the app's own actions under **App actions**, with a warning mark for an
action the app does not declare or of the wrong kind. The component
highlights an input on hover and focus, opens its menu when the drawn input is clicked, and stacks the controllers below
720 px. The right system button is a disabled field marked Reserved by the system. It is used by App → Controllers
([controller mappings](controller-mappings.md)): the Display card's Controller section has Left and Right tabs, and
`mountControllerIsland(island, app, { hands, heading, running, saved, edit, api, report })` in
`ui/features/hands/controller-mapping.js` fills and wires one tab's island. The library's **Controller map** page draws the
same Display card through `showSettingsCard` and that call, with a sample headset app. It shows Output and Input before the
Controller section; the Running sample leaves those dropdowns available while the bindings are read-only.

`mountPresetMenu()` takes `readOnlyIds` for records that cannot be renamed, deleted or overwritten, `customValues: false`
for menus without Custom, Save preset or Reset, and `confirmText(id)` for the delete confirmation. The shared menu keeps
reordering available for protected rows. Built-in Run rows can be overwritten, and a row with a `workspaceOverride`
offers Restore shipped preset in place of Delete.

## Names, presets and portable controls

`mountPresetMenu()` opens immediately: it primes a cached read, displays cached choices (or a cold loading row) synchronously, and refreshes in the background without disabling its icon. Writes remain serialized and revision-protected; late reads cannot reopen a dismissed menu or overwrite a completed mutation. Hands legacy preset import is deduplicated and remains retryable.

`mountNameEditor()` in `ui/features/shell/name-editor.js` mounts the one `NameEditor` composite (`ui/design-system/composites/name-editor.tsx`) that the Apps sidebar also draws, so Apps, the Hands/Debug preset menus, the panel extensions and the hand-recorder plugin share it. It retains the label's font size at regular weight, uses full-width fields and common active outlines, and places Apply before Cancel. Action hover uses the neutral foreground. Apps cancellation is immediate and makes no server refresh request; preset names use normal field padding instead of reserving the drag-grip indent.

`ui/design-system/enhancers/dom-controls.js` contains dependency-free dropdown, grouped-position, number-stepper and drag-range primitives. The panel design system reuses its number controls and grouped picker, and hosted overlays load the same source in an isolated shadow root. Packaging copies it as `app-debug/dom-controls.mjs`; it has no panel, plugin or external stylesheet dependency. Its explicit pointer handling supports native mouse dragging and emulated hand pointers.

Preset rows are draggable, support Alt+Up/Down, and use the first row as the implicit default. Reordering preserves selection and revision protection. Explicit-save settings cards show a right-aligned **Not saved** label only while their values differ from saved values.

## Folders and naming

The panel's `ui/` folder has seven layers. A file may import its own layer and any layer below it, never one above;
`test/ui-layers.test.ts` fails and names the file, line and both layers when one does.

| Layer | Folder | Holds |
| --- | --- | --- |
| 0 | `shared/` | Helpers with no panel knowledge: storage, draw and mount helpers, formatting, and `shared/models/`, the pure rules the server and tests also import. |
| 1 | `design-system/` | Components, composites and the enhancers that finish plain markup. It knows no feature. |
| 2 | `services/` | Calls to the panel's server and streams: settings writer, poll, Hands routes. |
| 3 | `state/` | Stores (`store.ts`, `panel-store.ts`, `hands-page-store.ts`) and the view models they publish (`state/models/`). |
| 4 | `features/` | One folder per feature (`apps`, `plugins`, `settings`, `hands`, `console`, `shell`, `calibration`, `debug`): its components, hooks, controllers and styles. |
| 5 | `pages/` | The pages themselves (`index.html`, `hands.html`, ...) and the script that composes the features into each. |
| 6 | `gallery/` | The design gallery, which may draw anything above. |

A view reads a store through a hook of its feature (`useRowMark`) or takes props; the rules a page applies to its data (which
plugins show, how a setting groups) live in a feature module (`plugin-view.ts`) or in `shared/models/`, not in the component.
The big controllers keep their start-up and shared state in their own file (`features/apps/detail.js`) and the rest in a folder
of the same name (`features/apps/detail/`); the entry file re-exports what other modules import.

Naming rule for new files and components: a file is lower-case with hyphens and named for what it holds
(`sidebar-project-list.tsx`); a component file exports one component named after it in PascalCase (`SidebarProjectList`);
a hook file is `use-<thing>.ts` and its hook `use<Thing>`; a store is `<thing>-store.ts`; a view model is in
`state/models/<thing>.ts`; a test is `test/<name>.test.ts`; a design-system class starts with `ds-`. Existing CSS class
names stay as they are: they are the DOM contract that scripts and tests read.

## React components

The panel's browser code is plain ES modules with no build step. Files ending in `.ts` or `.tsx` under `packages/control-panel/ui/`
are turned into JavaScript by the panel server when a page asks for them (cached until the file changes), and React 19 comes from
the server's `/vendor/` route through the import map in `ui/pages/index.html`. Import another module with its extension
(`./components/index.ts`, `design-system/design-system.js`). The Apps, Plugins, Settings and Hands pages and the console draw with React (`ui/features/`, `ui/design-system/`).

How React and the existing scripts share a page:

- A React root is an element marked `data-react-root`. The design-system enhancers (icons, selects, number steppers, tabs, tooltips,
  help text) skip everything inside it, so a block draws the finished markup itself. An element marked `data-react-island` inside a
  root is plain DOM code's: the enhancers apply there (the Run presets menu's slot). The controller map is drawn by `mountControllerMap()` into its own root with the enhancers kept active, and its dropdowns are finished by `drawDropdown`.
- One enhancer still touches a React strip: `data-react-enhance` on a tab strip opts back into `installTabs`, which sets `draggable`
  on the tabs, moves them when a person reorders them and fires `ds-tabs-reordered`. A component that draws such a strip (`Tabs`)
  must redraw on that event so React's order follows the DOM's. `SearchBar` sets it too, so its search strip draws the same
  full-width line inside a React root as outside one.
- `ui/pages/app.js` starts the Apps page and `ui/features/apps/` keeps its state. Where a controller redraws a view it builds a plain model and publishes it to the view's store
  (`ui/state/store.ts`); components read the model with `useStore`. A redraw from the state remounts the form's controls (uncontrolled
  inputs use `defaultValue`), as the string rendering made them again; a publish with `remount: false` keeps them. A remount drops
  keyboard focus, so `showSettings` gives it back to the same control, with a text field's caret, when the card still shows the same
  app and platform: a redraw can land between a person's click into a field and their first key.
- Keep DOM ids, classes and data attributes. Delegated listeners in `app.js` and the design system read them.
- Tab strips, cards, folding sections, list rows and page layouts come from `ui/design-system/components/` (`Tabs`, `Card`, `Collapsible`, `Item`, `Stack`, `Flex`, `Grid`, `Panel`, `Section`, `Header`, `Sidebar`, `Toolbar`, `ScrollArea`, `SplitPane`, `ResizablePanel`); a view keeps no copy of them. A remembered fold or tab uses `useStoredFlag` or `useStoredValue` (`ui/shared/storage.ts`), and a view that draws into a host element uses `createRootMount` (`ui/shared/mount.tsx`). The Design library shows each on its page: Tabs and Sidebar in Navigation, the rest in Layout.
- Small controls come from the same folder too: `Toggle`, `Segmented`, `FilterChip`, `DragHandle` (the six-dot grip centred on a floating surface's top edge, shared by the Debug widgets and the running test dialog), `Spinner` and `BusyMark`, `StepDots` (the parts of a running test's step), `Alert`, `Disclosure`, `Stat`, `CodeBlock`, `Log` and `Media`, and `Slider hue`. A view keeps no raw markup copy of them; each has its own Design library page with every variant and state.
- A `CodeBlock` with `variant="log"` and class `ds-diff` displays one span per diff line. Use `ds-diff-del` for removed lines, `ds-diff-add` for added lines and `ds-diff-legend` for the key; the shared error and success tokens tint both themes.

### The Hands page

`hands.html` holds the head, the import map and an empty `#hands-app`; `ui/features/hands/boot.tsx` mounts `HandsPage` into it
before `hands.ts` runs. `#hands-app` is `display: contents`, so the header and workspace lay out as the body's children.

- The page is **one `data-react-root`**. Its dropdowns, number fields with sliders, swatches, switches, tabs and recovery blocks are
  the design-system primitives and composites (`Select`, `NumberSlider`, `Swatch`, `Checkbox`, `Tabs`, `Recovery`), drawn finished.
  A dropdown is a hidden input (`#hands-provider`, `#hands-object`, `#hands-animation`) beside its button; a controller reads
  `.value` and the `change` event, and the choices live in the owner's `data-options`, never in `<option>` nodes.
- The page's state is a store (`ui/state/hands-page-store.ts`: `updateHandsPage`, `currentHandsPage`, `useHandsPage`). Controllers
  publish models (provider choices, recovery, dots, overflow, fullscreen, the active tab) and receive changes through the model's
  `on` callbacks; `hands/tabs.tsx` and the other page files never query the document (`test/hands-page-components.test.ts`).
- The adjustment, post-processing and layer editors (`hands-adjustments.js`, `hands-postprocessing.js`, `hands-layers.js`) are
  state machines (drafts, autosave, conflicts) that publish their models and callbacks into their own stores
  (`ui/state/hands-adjustments-store.ts`, one per mounted editor, and `ui/state/hands-layer-store.ts`, one per layer section) and read
  edits back through those callbacks. The forms (`AdjustmentsForm`, `PostprocessingForm`, `LayersFrame`) are shared with the Apps Hands
  dialog, and the tab strip draws its own ids and roles. A controller never looks a control up in the document; the three section roots
  and the skeleton group are mount points it still finds by id. The Add layer dropdown and its empty states are published through
  `publishLayerPicker`.
  Both stores come from `createModelStore` (`ui/state/store.ts`), and their controls report edits through one `useNativeControl`
  hook (`ui/shared/native-control.ts`); the layer card draws a plugin's declared settings through `PropertyField`.
- Islands a controller owns stay plain DOM inside the root and carry `data-react-island`: the three.js canvas, the header run control
  and frame-rate dock, the view's run and frame-rate slots, and the fullscreen button. The marker lets the enhancers work
  inside them and React renders them once; `hands-presets.js` adds one more, the presets slot, to the tab strip. `hands-layout.js` still measures the header and writes `hidden` and
  `data-icon-tabs` itself.
- A script draws a React tree into a host element it owns with `mountInto(host, node)` (`ui/shared/mount.tsx`), which draws once as a root and returns what
  removes it. `drawInto` (`ui/shared/draw.tsx`) stays for the dialogs and menus that enhancers still finish; the Hands page uses neither's old contract.
- A `.js` module that a Node test imports cannot import a `.tsx` file; pass it the page's callbacks instead (`hands-live-controls.js`
  takes `page`), or import it dynamically.
- Test the markup with `renderHands` (`test/helpers/hands-markup.ts`), which renders a component to static HTML. A browser test
  reads a provider's choices through `test/helpers/hands-provider.ts`. A fixture server that serves `ui/` files uses
  `serveUiFile` (`test/helpers/ui-files.ts`) so `.tsx` files and React load as in the panel.
- The prerequisite setup view (`mesh-setup-view.js`) keeps its own markup: it is bundled for the packaged setup with pinned bytes.

### Composites

`ui/design-system/composites/` builds on the primitives and may import only its own files, `../components/index.ts`, React and the shared scripts (`design-system.js`, `enhancers/menu-keyboard.js`, `shared/progress-autoclose.js`); `test/composites-boundary.test.ts` enforces it. Behaviour is in hooks (`useAutoclose`, `useFloatingMenu`, `useNameEditor`), markup in components:

- `Dialog`, `DialogHeader`, `DialogClose`: the titled header with the corner close button the ask, Hands adjust, Debug overlay, icon studio and progress dialogs share. The `<dialog>` element belongs to the page. `useFloatingDialog` shows one beside the page instead (the running test dialog): above the page's scrollbars, hiding the page behind an opaque layer between its header and the status bar or open drawer while those stay usable, kept between them, and moved by its header band or its `DragHandle`.
- `ProgressDialog` and `ProgressStatus`: the Rebuild/Update dialog and the job progress dialog, and the status header of the setup checklists and Session closed. Buttons are always Cancel, Retry, Restart, Close. Update's review draws in the same dialog: with no list (while it checks) it is the small progress dialog with only its header, its list makes it the full one, and `easeDialogSize()` (`design-system.js`) eases each change of size. Autoclose on finish is `panel.progressAutoclose`; an older `panel.rebuildAutoclose` value is carried over once. `preparation-progress.js` and `mesh-setup-view.js` keep their own header markup (the first is served without React, the second has pinned bytes).
- `PropertyField` and `FormField`: one renderer for a declared setting (`boolean`, `select`, `text`, `number`, `range`, `color`). A boolean is a switch that names On and Off. `surface="drawn"` is for plain markup that design-system.js finishes after it is drawn; only the design gallery's sample uses it now. A number with `rangeAttributes` draws a `NumberSlider`.
- `Menu`, `MenuItem`, `MenuLink`, `Popover`, `SearchField` and `SearchBar` (the search strip of Debug Tests' Cases, the Apps sidebar and the Design section), `EmptyState` and `NameEditor`.

- `Toast`: one notice (`div.ds-toast`, tone, title, message, up to two actions, Dismiss). `enhancers/toast.js` keeps the layer, the timers, de-duplication by `id` and the `toast()`, `closeToast()` and `listenForToasts()` calls the panel's scripts use, and draws each notice with `Toast`.
- `ContextMenu`: a floating `Menu` placed at a point, closed by an outside press or Escape, in the host a modal dialog or fullscreen element needs (the Hands view display menu). The Apps version menu and the preset row actions are `Menu` and `PresetActions`, placed by the same floating code.
- `PresetMenu`, `PresetList`, `PresetNotice`, `PresetActions`, `PresetSave`: the Presets button, its rows, the loading or failure notice with Retry, the row actions (Rename, Duplicate, Delete or Restore shipped preset), and the Save preset form. `mountPresetMenu()` keeps the state and draws a snapshot with them, so Run presets, Hands and Debug share one menu.
- `LoadingStatus` and `ReloadingItems`: the content of the page Loading card (shown only for a load that outlasts the shared delay) and of the status bar's Reloading label. The page HTML declares both so they paint before React loads, and React takes them over afterwards.
- `Dependencies`: the Desktop setup checklist of steps and one build-tools group with a single Install or Repair button; `desktopChecklistRows(status)` in `desktop-setup.js` turns the host's status into its rows.
- `ErrorDialog`: the body of the shared error dialog (title, message, bounded copyable details, Close, Retry, Restart); `error-dialog.js` keeps the queue and the `<dialog>`.

Scripts that Node tests import load these `.tsx` files only where a document exists or through a dynamic `import()`, because Node cannot read `.tsx`. A script that a React effect starts draws after the commit (`queueMicrotask`), because React refuses a nested `flushSync`. Each composite has its own library page (Dialog, Progress dialog, Setting field, Menu, Search, Empty, Name editor, Toast, Preset menu, Spinner, Progress dialog and Dialog name the composites they draw; Samples shows the panel's own views: Context menu, Preset save, Loading, Dependencies, Controller map, Error dialog, each opened by the code the app runs). The prerequisite setup view (`mesh-setup-view.js`, pinned bytes) and the preparation card (`preparation-progress.js`, served before React loads) stay as scripts.

### Add a component

1. Put the component in `ui/design-system/components/` if it is a building block (it may import only its own files, React and the two shared script modules; `test/design-system-boundary.test.ts` enforces it), or beside the view that owns it. A dialog, menu or field that several views repeat is a composite in `ui/design-system/composites/` (it may import only its own files, the primitives, React and the three shared scripts; `test/composites-boundary.test.ts` enforces it), with its states on its own page under `ui/gallery/pages/`.
2. Draw today's design-system markup and classes, not a variant. Read the enhancer that would have rewritten the markup
   (`design-system.js`) and write its result: a select is `.dropdown` with a hidden input and a button the design system's
   `drawDropdown` fills (call it from `useLayoutEffect`; give the button no React children), a number field is
   `.ds-number-control` with its steppers, a tooltip is `data-ds-tooltip-title`.
3. Add a library page for it: a file `ui/gallery/pages/<id>.tsx` that default-exports `definePage({ description, usedIn, variants, usage })` with one tile per variant, size and state, registered by one line in `ui/gallery/pages.ts` (name it in one or two words and place it in a Components group). Its Usage `import` names every part the page shows. `test/design-gallery-browser.test.ts` fails when an exported component has no page whose Usage imports it, or when a token the stylesheet declares is missing from the Tokens pages, and `npm run check:types` type-checks every page against the components it draws.

A Samples page shows a whole view or a distinct modal of the app. Its frame loads a fixture in `ui/gallery/fixtures/` that
draws the view with the call the app makes (`showWorkflowCard`, `showSettingsContent`, `showSettingsCard` with
`mountControllerIsland`, the Hands panel's own tab and preset mounts, the real menus, `askIn`, `showErrorDialog`,
`rebuildProgressDialog`, `KeyDialog`, `mountIconStudioDialog`) and sample data, never a copy of its markup. Each fixture
imports `memory-storage.ts` first, so the frame keeps its tabs and folds to itself instead of the panel's saved choices.
Add a sample only for UI that differs from every other sample; a modal that is the ask dialog with other words is a tile
of Ask dialog, not a page.

### The workflow card

The app's Run, Publish and Build tabs are one component, `WorkflowCard` (`ui/features/apps/workflow-card.tsx`), drawn into a `div.workflow-host`
that is the first child of `#detail`. `buildWorkflowModel` in `ui/features/apps/workflow/card.js` turns the panel's state into a `WorkflowModel`
(`ui/state/workflow-types.ts`): data and a few callbacks, never markup. `renderDetail(force, { animate })` publishes it; a forced
redraw remounts the forms' controls, any other keeps them, so a focused field and a value being typed stay. Callbacks and form
listeners read the selected app from `workflowCtx`, which `renderDetail` fills, so they are wired once per element. To add a field or
action, add it to the model type, build it in the model builder that owns its tab (`packageModel`, `publicationModel`,
`identityModels`) and draw it in the component. On the Platform row, Build aligns Embedded to the right like Dev server on Run. The Builds list has its own store (`showBuilds`), so a package arriving redraws only
that list. The **Workflow card** library page (`ui/gallery/fixtures/workflow-card.tsx`) shows each state.

### The Plugins and Settings pages

Apps, Plugins and Settings are drawn only by React. Each page's controller in `ui/features/apps/` (`ui/features/plugins/plugin-manager.ts` for the last two) loads
data, saves and keeps the selection; it builds a plain model and publishes it with `showPluginList`, `showPluginDetail`,
`showSettingsFilters` and `showSettingsContent` (`ui/features/plugins/plugins-page.tsx`, `ui/features/settings/settings-page.tsx`). The sidebars of all three
pages share `SidebarList`, `SidebarSection` and `SidebarItem` (`ui/design-system/composites/sidebar-list.tsx`). The pure rules (ordering, issues,
configuration groups, drafts, which plugins Settings lists) are in `ui/shared/models/plugin-model.ts`, which has no markup. A component asks `ui/features/plugins/plugin-view.ts` and `plugin-config-view.tsx` for what it shows and calls no rule itself.

- A plugin's settings card (`PluginSettingsCard` in `ui/features/plugins/plugin-settings.tsx`) draws the same markup on both pages. Forms carry
  `data-plugin-settings` and `data-plugin-config`; the controller reads the forms by those attributes and saves through delegated
  `change` and `input` listeners on `#plugin-detail` and `#settings-content`, so a redraw never needs new listeners.
- Typed configuration that is not saved yet lives in `pluginConfigDrafts` (`ui/features/plugins/plugin-ui.ts`). Call `notifyPluginUi()` after
  changing it or `settingsSaving`: the Not saved label and the Saving spinner follow it without a redraw.
- A choice field's options are requested by the controller when it builds the model (`prepareChoices`), never while drawing. The
  component reads what has arrived through `ctx.choice`.
- Test a component by drawing it to markup: `loadReact` (`test/helpers/react-markup.ts`) bundles a TSX entry and returns its exports, so
  a test can call `renderToStaticMarkup`. The design gallery draws the same `PublisherAccess` row; it has no string copy.

### Add a Settings section

1. Add its data to `SettingsModel` (`ui/state/types.ts`) and build it in `buildSettingsModel` in `ui/features/apps/run-params/settings-models.js` from the panel's state.
2. Write `ui/features/settings/sections/<key>.tsx` and call `registerSection({ key, title, when(features, model), Component })` in it. Add
   `Heading` for a custom heading and `className` for extra classes on the section. The tab's attention dot needs nothing
   more: it shows while the section has an error badge or a Prerequisite one. App is no section: it is the card after Settings.
3. Import the file from `ui/features/settings/sections/index.ts`; registration order is the default tab order. The saved drag order,
   the remembered tab, collapse and the panel's id (`settings-section-<key>`) follow from the entry.
4. Draw it in the settings card fixture (`ui/gallery/fixtures/settings-card.tsx`) that `react-settings-browser.test.ts` loads; it is not a library page.
