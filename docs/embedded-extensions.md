# Embedded and user extension contracts

## Implementation status

The initial implementation supplies a shared plugin resolver, qualified project catalog records, origin-aware plugin
management, publisher/packager factories, managed-tool loading and selected native binary paths. It also standardizes
`projects/unsorted/` without migration logic. Approved source includes consolidated Publisher, the authored hand
implementation/diagnostic, the explicitly configured headset packager and seven public project groups, including archives.
No private configuration, deployment identity, credentials, model weights, prebuilt device payloads or Git history accompany those snapshots.

The panel lists embedded and ordinary projects in one normal Develop / Publish / Build workflow. Both support runs,
development, builds, icons, packaging, publication and user sections/archive; only embedded deletion is forbidden.
Mutable embedded sources/settings use durable user-owned working trees without requiring a separately listed copy.
Build preparation installs the frozen public graph outside product sources. General embedded setup/build/test commands validate the separate package
graph in retained writable snapshots. Explicit installed-service activation, adapter-neutral package staging, declared
component references, safe automatic discovery, schema-bound advanced run choices and reviewed working-cache cleanup
are implemented. Further module promotions and full distribution/device acceptance remain pending. Existing workspace
project APIs retain their IDs.
Native plugin build/freshness follow resolved origins. Managed full/core-only host rebuilds now use a user-owned cache
and immutable runtime snapshots; product-side host sources and build artifacts are not changed.

## Published plugin API

Plugin scripts use only `@xr-build/plugin-api`, never core source or test paths. Core passes `pluginApi`, the absolute
module filename, to setup hooks and service factories, and sets `XRB_PLUGIN_API` for child processes. Import it with
`await import(pathToFileURL(pluginApi ?? process.env.XRB_PLUGIN_API).href)`. When only a known core root is available,
`packages/plugin-api/index.ts` is the permanent fallback location. The sibling `testing.ts` is the test-only entry.

Loaders check `PLUGIN_API_VERSION` (currently 1) and the names they require before running: missing names report
“this plugin needs <names> from the XR Build plugin API; update XR Build”; an older version reports the required
version. Additive exports update the pinned `api-surface.json`; removals or incompatible kind changes also increment
`PLUGIN_API_VERSION` and require a plugin update. Core CI compares names and kinds, including function arity.

Path questions (`coreNativeDependencyRoot`, `pluginSdkRoot`, `pluginCmakeVariables`, `coreVersion`, `runtimeEntry`,
`panelBrowserFile`, `hostRuntimeDirectory`) follow their owning core modules. `hostRuntimeDirectory(core)` is the
standalone CLI's default host build-output directory; it does not prepare, verify or start a host. Do not reconstruct those paths in plugins. Native builds still
receive the four explicit CMake variables. The API is a local workspace package, not an npm publication.

The plugin API's testing entry supplies `createPluginSettingsHarness({ plugin, request })`: `render(scope?)` and
`renderControl(setting, value, disabled?)` use the real settings HTML, and `save(form)` uses the real autosaver with
your test request callback. Inspect `status`, and call `dispose()` to release timers. This tests plain runtime/panel
settings without starting the app; configuration destination forms are a separate contract and are refused rather
than approximated. `recordingReaderSource()` returns the absolute filename of the actual recording reader for
source-identity/dirty checks; do not infer it from the recording data folder.

## Ownership and identities

- `<core>/embedded/` belongs to core Git. It is not another repository.
- The selected user workspace is `XRB_HOME`, otherwise the existing home workspace. Repository-development launchers
  explicitly select the linked checkout's independent ignored `.xrbuild/` clone.
- A separately selected project repository still owns editable projects.
- Both origins use the same `xrb-plugin.json` and `xrb-project.json` validation. Catalog keys are `bundled:<id>` and
  `workspace:<id>`; archived project keys retain `archive/` after the origin prefix.
- Sources, package/install root, dependency root, native binary root and writable config root travel with the resolved
  plugin. Consumers must not reconstruct a workspace path from an embedded plugin's logical ID.

A duplicated plugin is unavailable until `xrb-plugins.json` in the selected user workspace chooses an origin:

```json
{
  "disabled": [],
  "settings": {},
  "panelSettings": {},
  "origins": { "example-plugin": "bundled" }
}
```

Origin keys are lowercase logical IDs; values are `bundled` or `workspace`. A missing selected source is an error, not
permission to fall back. Invalid duplicate metadata also blocks fallback. Qualified settings such as
`settings["bundled:example-plugin"]` belong to that source. Unqualified legacy settings apply only to an unambiguous
plugin. A disabled logical ID disables that integration; a qualified disabled key targets one instance.

Publisher/packager service-name collisions make the affected services unavailable rather than keeping whichever
loaded first. Tool IDs and routes must be unique across the selected plugins and workspace tool declarations.
After changing the source or routes of a running tool, restart the panel: it will not reuse the previous source's runtime.
Plugins labels sources with lowercase **embedded/custom** badges alongside build/version, not sidebar suffixes, and offers **Plugin source → Use selected source** when sources conflict
or a preference no longer resolves. The selection uses an origin/preference/declaration-bound revision, preserves unrelated
settings, and refreshes publisher/packager services as one pair without restarting the panel. Stop apps/jobs first: launch,
settings and service-action preparation also reserve their state, so a source cannot change between validation and job start.
Publisher statuses/release views, provider discovery and package setup views are invalidated; late old-source statuses cannot
repopulate the new cache. A failed new factory stays unavailable rather than reusing the prior source's implementation.

Preferences use an exclusive `xrb-plugins.json.lock` and atomic replacement. On Windows, a briefly blocked rename retries under that same lock and rechecks the saved revision before each attempt. Unknown saved fields survive; malformed,
oversized (over 64 KiB), linked or concurrently changed state is preserved and rejected. Leftover locks require verifying
the writer stopped before manual recovery. Out-of-band preferences/catalog/declaration and installed-runtime changes
are detected automatically, by page reads within 30 seconds and by the next action at once; idle refresh publishes
publisher/packager discoveries as one pair. Busy work keeps its pinned
implementations, but new consumers are blocked until refresh. New actions recheck discovery rather than trusting the UI
poll interval. Changed already-executed JS/TS/package code requires an actual restart: imports cannot safely unload its
transitive state. Tool source/route/runtime changes invalidate executing tools and require restart, never old-source fallback.
Unrelated preference refreshes retain unchanged tools. Stale tool documents redirect to non-modal recovery, which refuses
embedded-frame activation and waits
for idle runs, queued/running jobs, preparation, tool cleanup and in-flight writes; it requests an instance-bound restart
without confirmation override and returns only to the registered route in the same repository/workspace. Recovery permits
one automatic restart per tool/workspace in 60 seconds and has a bounded wait plus a Back to Apps link. Failed genuine
startup still supports ordinary retry. Shutdown stops accepting reconnects before draining owned streams/tools.
Arbitrary JSON runtime-state writes are not executable-code changes.

Project workflow tabs hide Publish when the installed publisher list is empty, including stale saved Publish selections.
Without a saved publisher, Publish selects the first listed publisher. Restoring the tab does not save that choice.
An installed but unconfigured publisher still exposes its configuration workflow. Workflow switches preserve the mounted
project identity/title while updating fields and actions. Global Settings hides the redundant All filter when Apps is the
only settings module, selecting Apps instead; All remains available when another settings-owning module exists.
Project row provenance uses **embedded** without separate embedded-only section headings or a read-only detail screen.
Installed source remains immutable; normal controls edit persistent user state. Sidebar focus outlines are inset and following section headings do not overlap preceding row borders.
Settings sidebar subtitles are lowercase **settings** (All) and **core** (Apps). A Headset app's Runtime card shows a **Pointer** section (while Hands or Controllers is on): the rays, the hit dot and a live preview, with the hand drawn at the controller's scale. **Controller** is a switch in its heading that draws a model of each controller, shown while Controllers is on. **Ray pointer** has a **Mode** of Hands and Controllers, the inputs that draw a ray to point at controls out of reach, then one unlabelled colour circle for every ray. **Dot** has its own **Mode**, an unlabelled colour circle and a round style item that shows the chosen style (Dot, Ring or Ring with dot) in the dot's colour, then **Scale**. A Mode at None disables what follows it. Each Mode offers an input only while Input has it, and keeps a hidden input's choice. A hand's dot shows with or without its ray; without it, the hand still points and pinches where its dot is. The ray and dot look applies to hands and controllers alike, and the preview shows it. These settings change while the headset Run plays. Cursor is a per-app setting: the app's Runtime card shows a **Mouse** section (after Run) when Mouse is one of its Run inputs. Its **Cursor** dropdown lists one Ring entry with a **Dot** switch beside it; Ring with Dot is stored as `ring-dot`. The value is saved as `cursor` in the app's `app.json` (a run-settings override for read-only bundled apps), reaches Run and preview through the `app-cursor` launch parameter, and is written into the packaged host config for Build and Export. Unset values and unset SDK cursor options default to Auto (the scene Arrow in 3D on a display whose window spans the panel, System elsewhere).
Rendering is per app. **Settings → Render** shows actual configured Ambient Occlusion, Anti-aliasing, Render scale and Eye width, then an **Upscaler** section with Resolution and Type, for non-Headset apps. When a value is unknown, the panel selects Off for Ambient Occlusion or Anti-aliasing and 100% for Render scale without saving an override. **Anti-aliasing** lists Off first, then Auto, then the named modes. **Quality** shows Low (Off, Auto, 75%), Medium (Half, MSAA 2x, 100%), or High (Full, MSAA 4x, 125%) when all three match and there is no conflicting active profile; otherwise it shows Custom. Selecting a named preset applies its profile as well as the three values, even if those values already match. Use **Default** in a field to follow the app or preset again without changing the others, including during a run. Picking the value a field's preset or app gives does the same, saving no choice for it; Eye width lists no Default for that reason. While no app runs, a field the app gives no value for yet, such as Anti-aliasing without `renderingDefaults`, saves the value picked.

To return all rendering fields to the app's values, stop the app and choose **Run presets → Reset to defaults** in the Runtime header. This clears the Quality preset and rendering overrides **along with the other portable Run choices for this app and platform**. It does not change saved presets. Clearing the last Desktop Debug layout also turns off the app's Debug Overlay; selecting a layout again leaves Overlay off until you turn it on.

**Eye width** (Full, Panel) draws each eye at the width the display's window shows. On a 3D display the host squeezes each 3840-pixel eye to 1920, so Panel draws half the pixels (about 41% less GPU per frame in a lab scene) and the squeeze returns them exactly at Render scale 100%; edges lose the smoothing the squeeze gave, which MSAA 2x restores. Before a run both values show; during a run on a display that shows each eye at the page's width, Eye width shows Full and cannot change. It follows the same routes (`app-eye-width`, Run presets) and is live during a run; Low and Medium set it to Panel, High to Full.

The **Upscaler** section, between the other Render fields and FPS, holds Upscale. **Resolution** (Off, 75%, 67%, 50%, 40%, 33%, 25% of each eye's output) draws the app's 3D scene smaller than its output, then enlarges it; scene size is the per-eye output times Render scale times Resolution. **Type** picks how it is enlarged (Linear, or FSR1, the default: AMD FidelityFX Super Resolution 1 enlarges along edges, then sharpens, with the output grain added after the sharpening) and is disabled while Resolution is Off, and a type the app cannot run is disabled. Neither is part of Low, Medium or High. They follow the same routes as the other fields (`upscale` and `upscaler` in `app.json` `rendering` and `renderingDefaults`, `app-upscale` and `app-upscaler`, Run presets) and are live during a run. Type offers only Linear and FSR1; an old saved `default` reads as FSR1.

An app can declare its managed baseline in `app.json`, for example `"renderingDefaults": { "ambientOcclusion": "off", "antialias": "auto", "renderScale": 1 }`. Declare only values the app intends to use. Undeclared fields stay app-owned; a compatible running app reports its baseline, including an authored resolution scale, only for the current run. The panel stores preset selection in `renderingPreset` and individual overrides in `rendering`, not copies of inherited values. Launch parameters and baked pages carry the resolved choices to previews, packages and publications. A bundled app shows the controls locked; duplicate it to change them.
While the app runs, Render, Cursor and the Camera Projection switch change that run only, like a play mode: the running
app applies them live, nothing is saved, and the saved values show again when the run ends. A run always starts with the
saved values; a 3D display that starts mono does not change the selected projection. Each such change names its run: one that arrives after
the run ended is refused, never saved. A panel page reloaded during the run shows the run's choices. Workspace apps carry their own runtime copy (`runtime/`): an older copy ignores the settings until it is refreshed.
Tab underlines snap to their selected position on section entry, hidden-list reveal and layout/font resizing; only
actual visible selection changes animate, so returning to Apps does not slide the Develop/Build underline from the left.

## User-owned configuration

An optional `config` field in `xrb-plugin.json` uses the existing bounded setting-field schema:

```json
{
  "title": "Example Publisher",
  "type": "publisher",
  "version": "0.1.0",
  "config": [
    { "key": "enabled", "label": "Enabled", "type": "boolean", "default": false },
    { "key": "destination", "label": "Destination", "type": "text", "default": "" }
  ]
}
```

Service and catalog discovery read `<user-workspace>/config/plugins/<id>/config.json` when present and otherwise use
validated defaults in memory without creating the workspace or configuration. Explicit configuration initialization
can publish missing defaults: a complete temporary file is published with an exclusive hard link, and an existing
file is never replaced. Filesystems without hard-link support fail rather than falling back to partial writes.
Malformed JSON, invalid known values, unsafe links and oversized files are diagnosed without echoing their contents.
Unknown fields remain on disk; new missing fields use defaults in memory without rewriting the user's file. A field with `shownWhen: <boolean runtime setting>` belongs to that setting's Settings section and opens beneath its
switch while it is on (`advanced: true` folds it); a committed change to one of its fields saves only that section's fields, with the spinner at the top right of the plugin's settings, and no Save button is drawn. Each save rewrites the file, requiring the
loaded content revision, validating declared values, keeping unknown fields and replacing it atomically while plugins
are idle. A publisher may report `configured: false` with a bounded reason; the panel then shows it as not
configured, without its origin, and refuses publication.
New workspace templates ignore `config/plugins/`; an existing workspace's `.gitignore` is not rewritten automatically.

A config field of type `choice` takes its options from the plugin at runtime: the service module exports
`configChoices(context, key, values)` returning `{ options: [{ value, label, detail? }], problem? }`, where `values` holds
the draft values of the fields named in the field's `dependsOn` (at most eight, no cycles). The panel asks for options
when the field is shown and again when a dependency changes, caps them at 200, validates every string (bounded, no
control characters, unique values) and shows `problem` as the field's hint; an invalid answer becomes a generic
problem. Settings renders the shared dropdown; a field whose dependency is empty is disabled. A saved value that is no
longer offered stays selected and is flagged, and the save refuses a changed value that is not among the options offered
for the current dependency values. The saved value is the option `value`; `choice` fields are config only, and a
choice default must be valid text (normally empty).

Plugins must not put credentials, certificates, signing identities or live deployment destinations in defaults.
Discovery does not generate keys or authorize publication. Production adapters must stay unavailable until explicitly
configured and authorized. Configuration is separate from existing runtime/panel preferences in `xrb-plugins.json`.

## Conditional runtime settings

A field in `settings` can declare `shownWhen` to appear only for a particular value of another runtime setting in
that same manifest. For example, a tracker's fallback switch can apply only to its accelerated engine:

```json
{
  "settings": [
    { "key": "engine", "label": "Model engine", "type": "select", "default": "standard", "options": [
      { "value": "standard", "label": "Standard" },
      { "value": "accelerated", "label": "Accelerated" }
    ] },
    { "key": "fallback", "label": "Use standard fallback", "type": "boolean", "default": false,
      "shownWhen": { "key": "engine", "equals": "accelerated" } }
  ]
}
```

`key` names a different runtime field; `equals` must be a value valid for that field. For a select, use the
option's `value`, not its label. The Plugins and Settings pages compare against the effective value (saved value or
manifest default) without coercion. After a successful save, the dependent field appears or disappears in its own
section. Hiding a field does not reset its preference or change what runs and builds receive. The plugin decides
when to apply that preference. The config field's string form remains separate; `panel.settings` fields do not take a condition.

To keep a manifest loadable by cores that predate `shownWhen`, put the whole dependent field in a top-level
`conditionalSettings` list instead of `settings`. Older cores ignore the list and do not offer that field. Current
core requires each entry to declare `shownWhen` on an ordinary runtime setting, inserts the field after its
controller in the existing section, and saves it like any other runtime field. An omitted `section` inherits the
controller's section; an explicit section must match it. Keys must be unique across runtime and panel fields, and
the two runtime lists together allow at most 32 fields. Do not reference the new key from a declaration the older
core needs to interpret. For an opt-in that needs different package files, keep the old graph's default and use
[`deliveryVariants`](delivery-prerequisites.md#backward-compatible-payload-variants) to select a replacement.

## Target-machine runtime settings

A plugin can annotate an existing text field in its runtime `settings` with `targetMachinePath: true`:

```json
{ "key": "calibrationPath", "label": "Calibration data path", "type": "text", "default": "", "targetMachinePath": true }
```

This remains an ordinary field in the plugin's existing **Settings** panel. It is not a Hands control or a
per-preset value. The annotation is a boolean, valid only for text runtime settings, never panel-only or service
`config` fields. Omitted or false retains the usual package path policy; empty and relative values keep their
existing behavior. Defaults should remain empty rather than contain an author's machine path.

The declaration identifies a file supplied on the target machine, such as a rig-owned calibration file. It does
not copy, read, validate or provision that file during Build. Only the selected provider's exact declared setting
can carry its absolute target path; author roots and all other package leak checks remain protected. See
[delivery prerequisites](delivery-prerequisites.md) for admission and reporting.

## Service factories and containment

Existing static `publisher` / `packager` exports remain supported for plugins without a config declaration. Without a
schema, an existing static/default service takes precedence over a same-named older helper factory; helper signatures
are not assumed to accept the new context. Configured services still require and invoke the context factory. A plugin
with config exports `createPublisher(context)` or `createPackager(context)` from its declared service module. Factories
may be asynchronous and return the existing neutral service contract. They receive:

- `core`: selected core root;
- `workspace`: selected writable user workspace, never the embedded source root;
- `plugin`: the resolved origin-qualified source record;
- `config`: `{file, created, values}`, or `null` when no schema is declared;
- `runtimeRoot`: installed public workspace when applicable, otherwise `null`. Bundled `plugin.installRoot` points there;
  a workspace consumer of a declared public component retains its own install identity.

Managed `createWorkspaceTool(context)` modules receive `plugin` and `config` for plugin-owned tools, alongside their
existing route/server/cancellation context. Their module root is the owning plugin, not the whole integration workspace.
Workspace-declared tools retain the workspace boundary.

Service declarations cannot escape their owner through absolute paths, traversal, symlinks, junctions or hard links.
Unchecked sibling imports are refused. An owner can declare `exports: { "helper": "./dist/helper.mjs" }` in its
`xrb-plugin.json`; a consumer declares `references: { "helper": { "plugin": "bundled:example", "export": "helper" } }`
and uses `#helper` as its publisher/packager/tool module. The target must be the selected enabled origin, and the named
export must be a contained owner module. This declaration is a component API, not source-export approval. Factories
retain the declaring plugin's configuration/identity. Containment is not a sandbox for arbitrary plugin code.

## Panel extension contributions (version 1)

A selected enabled plugin may declare `exports: { "panel-extension": "./server.mjs" }`. This explicit source-only
component must be self-contained like Debug; discovery never installs or builds it. `createPanelExtension(context)`
receives the normal owner/config/home/plugin API context, `version: 1`, an AbortSignal and advertised optional
capabilities. No factory may start acquisition or recording implicitly. The plugin API publishes the contract and
`PanelExtensionError` through its main entry; the Node-free `@xr-build/plugin-api/browser` entry publishes
`definePanelExtension(mount)`. The additive package version is 1.1; `PLUGIN_API_VERSION` remains 1.

The factory returns `{ version: 1, browser: { entry, files, styles? }, request(action, method, body), busy?(), close?() }`.
Browser files are an exact contained allowlist of at most 32 JS/CSS/JSON files, each at most 2 MiB. Core owns their
same-origin URLs and the JSON operation routes; it never exposes source paths. An unavailable/disabled/conflicting
owner cannot fall back to another source. Changed executed code needs an actual panel restart, not cache-busting a
transitive module graph. Configuration in the initial context is a snapshot: services read the current revision via
the published configuration API for subsequent operations. Plugin changes, unconfirmed quit/restart and automatic
idle restart respect extension-owned background busy work even after its initiating request has returned. Activation
and cleanup each have a five-second bound. Pending factories/module evaluation are cancelled immediately on
retirement; late factory results are cleaned up, never published. Failed activation requires restart rather than
accumulating a new uncooperative factory on every poll.

The browser entry exports `version: 1` and `mount(host)` (or the object from `definePanelExtension`). Its host has
`request(action, { method, body })`, `signal`, `consoleTabs.register({ id, label })` and
`runControls.register(mount)`. IDs are owner-qualified by core. Console registration returns only owned `toolbar`,
`center`, `strip`, `body`, `show()` and `dispose()` mounts: `center` sits in the drawer header between the tab's title
and its toolbar actions and takes the width between them while it has content, the strip stays below the toolbar, the
body scrolls, and core keeps
status-bar opening, focus, resize and persisted order. Run mounting receives `element`, immutable
`target: { id, generation, active }`, a target-generation `signal`, and `setStatus(value)` taking `null`, `{ text, tone }`, `{ recordingMs }` or `{ saving: true }`;
core inserts it immediately after Pause on Apps/Hands/shared app headers. While an owner has console tabs and the
person unticks every one of them under Panels in More, core hides that owner's run controls too. These identities
describe the header's lifecycle, not raw-data eligibility or recorded-input admission. Stop/error or identity replacement aborts old mounts,
clears overrides and fences delayed setters; a replacement with the same Running text still has a new generation.
Target stop/error retains priority; `tone: "recording"` supplies the shared red status treatment.
`{ recordingMs }` draws a capture's elapsed time as the red counter alone (`00:46`, `1:00:00` from an hour on, in
equal-width digits) and keeps `Recording 00:46` for screen readers and the tooltip; `{ saving: true }` draws the same
red `Saving` while a take or a photo is written. Every kind of capture uses these, so the header reads the same for each.

A selected extension's service gets optional `context.capabilities.panelActivityV1` (`version: 1`,
`append(text, level?)`): it adds one line to Logs under Panel, so an owner can say why something it ran ended. Lines
stop once the owner's scope is closed.

Core remembers each owner's console tabs and the drawing of its run controls. A page that a panel restart reloads shows
them in place, disabled, until the owner mounts again, and takes them away once the new panel no longer serves the owner.

`host.session.closed` reflects shared closed/restarting state; `unreachable` records failed transport until a reachable
response. `isUnavailable(error)` shares core's network/503/preparation classification. `session.poll(read, options)`
starts an abort-owned, nonoverlapping poll: it pauses while closed/restarting, backs off unavailable reads exponentially
(up to 10 seconds by default), resumes automatically, and calls `onError` once per persistent genuine error until a
successful read resets it. `interval` defaults to 750 ms; `maxDelay` is optional. Its returned function stops polling.
Use `request()` inside `read` and let errors propagate to the helper. User actions can catch genuine reachable errors
and notify once. Scoped requests refuse closed sessions without fetching; shared `ui.notify` also suppresses notices
while closed, restarting or known unreachable, including late callbacks. Recovery retains the normal reload path.
Run status always retains Ready for an empty/idle caption, with one nonshrinking slot fitting the standard captions;
adding a control does not hide the status or move the centered pill's buttons. Caption-only status tooltips are
suppressed on Apps, Hands and active-app headers; existing app/provider detail and genuinely truncated captions retain
their useful tooltips. Extension status overrides follow the same policy and preserve the core detail.

`host.ui` supplies shared `iconSvg`, the one shared `mountNameEditor` (also drawn by the Apps sidebar), `notify({id,title,message,tone})` toasts and
standard `confirm({title,message,ok,cancel,danger})`. A retired UI cancels its pending confirmations. Live extension
hosting uses a panel-only stylesheet and is never activated on the local-only Design gallery/previews. The test-only
`@xr-build/plugin-api/testing` entry exposes `withBrowser` for isolated owner browser tests using published contracts.
Plugins must not import core UI paths or inject into unrelated DOM. UI disposal aborts its requests and removes owned
mounts without stopping a valid backend operation. Disable/owner change/shutdown aborts the service and invokes close
under a five-second cleanup allowance; no late request may publish a result for a retired instance. Raw observation
and recorded-input capabilities are independent and are not advertised by this initial hosting contract.

## Agents service (optional, version 1)

The panel calls this plugin **AI**; the plugin id and extension contract are still `agents`. **Settings** manages each store and provider, **Keys** appears for the selected store when it has saved keys, and **Devices** appears in the cloud view when a configured relay has devices. Switching the storage view does not move keys or change an app's key. Configure and the app's AI gear open the same reusable settings tab.

A panel extension owned by the plugin `agents` may add `agents: { version: 1, availability(), chat(call, { signal, onText }), image(call, { signal }) }` to its instance. Core reads it through `PanelExtensions.agents()` and refuses a missing or malformed service. The shapes are `packages/control-panel/src/agents-contract.ts`; the plugin operations (`state`, `storage/*`, `provider/*`, `key/*`, `relay/*` and explicit refreshes) follow `AGENTS_ACTIONS`. Core names no provider. Per-key usable chat inventories supply a basic model when the saved choice is missing; a still-usable explicit choice stays. The selected cloud store reconciles only verified owned resources and complete inventories or definite deletion, never key contents. Inconclusive reads keep the last known state. Keys are never part of a service answer, plugin settings, a page, a log or a package, and only token counts are kept, never prompts. The service may also carry `relay: { address(), syncApp(appId, config) }`, which the package and publication builds use to tell the relay what an app may do and to stamp its address into the package (`openspec/specs/agents`). Apps reach the service through `POST /api/app-ai` under their own run scope and per-app limits ([AI runtime API](../packages/runtime/README.md#ai)). Relay setup explains the price, requires consent, and keeps relay authorization separate from storage sign-in. A warming or temporarily unreachable relay stays configured and retries; a successful read clears the warning. Tests cover these paths without using an account or paid provider.

## Platform Run declarations (optional, version 1)

A platform packager may add `run` to its metadata: one passive JSON declaration of its Run parameters, capabilities and
feature-owned settings tabs. Import the types (`PlatformRunDeclarationV1` and its parts), `RUN_DECLARATION_VERSION`,
`RUN_DECLARATION_LIMITS` and `validateRunDeclaration(value)` from `@xr-build/plugin-api`; the browser-safe
`@xr-build/plugin-api/browser` entry exports the same check, which imports nothing and reads only its argument. The
additive package version is 1.5; `PLUGIN_API_VERSION` remains 1.

```js
run: { version: 1, platform: 'visor', presets: { kind: 'visor' }, capabilities: { debugOverlay: false },
  parameters: [
    { id: 'quality', label: 'Quality', control: 'dropdown', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], default: 'high' },
    { id: 'lowPower', label: 'Low power', control: 'switch', visibleWhen: { equals: [{ param: 'quality' }, 'low'] } },
  ],
  tabs: [{ feature: 'mouse' }] }
```

- `platform` must be the packager's own `name`. Parameters are ordered; `control` is `dropdown`, `multi-select` or
  `switch`, with ordered `{ value, label }` options (or a core option source) and a default of the control's type.
  Undeclared policies default to: in presets, shown as a chip, in the Run fields. A forced value must be one the
  parameter accepts (its options, distinct); `defaultSource` is only a switch's. `tooltipWhen` replaces the tooltip
  while its condition holds; a `live` switch shows the running app's reported value while it runs. A switch whose off
  position is itself a choice declares `offLabel`, its chip while off, and may declare `onLabel`, its chip while on when
  that differs from the field label. With both, `sides: 'on-left' | 'on-right'` draws the two labels beside the switch
  (the design system's `switchWithSides`). `inverted: true` makes a switch on while its value is false. In Desktop and Browser General,
  **Display** is disabled and shows **Refreshing** while the app's saved Run settings, screen inventory or plugin-provider inventory load. A saved display that is still missing after those reads is shown as unavailable.
  **Camera Projection** sits under Input, beside Fullscreen. The switch shows **Perspective** after it when on and
  **Orthographic** when off. At idle, Camera Projection is disabled until the selected app's Run settings are available.
  It inverts the runtime `flat` flag; the portable Run setting is `general.perspective`. The tooltip explains both modes.
  There is no 2D or 3D summary chip.
  `emptyLabel` is still accepted from earlier declarations and ignored: an empty multi-select shows no chip.
- Conditions (`visibleWhen`, `disabledWhen`, `forced`, `tooltipWhen`, option `availableWhen`, tab `visibleWhen`) are data only:
  `equals`, `includes`, `all`, `any`, `not` over declared parameters, core-registered facts and declared capabilities.
  References must exist and must not form a cycle. The `surface` fact is the tab the app's settings are shown on:
  `run`, `build` or `publish`.
- A plugin's values are stored in its own namespace; bindings into other manifest paths, browser preferences or
  existing preset record shapes are reviewed compatibility data that core admits per owner (today the bundled Headset
  keeps its `headset` settings). A workspace plugin cannot claim them.
- Limits: 64 parameters, 200 options per parameter, 16 tabs, 8 condition levels and 64 KiB of JSON.

Core checks the declaration at discovery and serves only the checked copy (`platformRuns` in `GET /api/plugins`).
Discovery never starts devices, installs dependencies or writes settings. An invalid or unsupported declaration is
reported as an owner-qualified packager problem; the packager stays available with its target's behavior, as does a
packager that declares nothing. A declaration that omits `capabilities` takes the earlier top-level `capabilities`
metadata, else its target's, when it is checked: the served declaration is the platform's one capability answer.
Forced values see each other's forced values, whatever the parameter order.

Values are stored by their owner: in an app manifest a plugin parameter lives under `plugins.<platform>.run.<id>`. A
platform a plugin declares itself has no Run presets and is not a Run platform of its own: its fields show as the app's
Custom values and its Build uses them. Run presets exist for Desktop, Browser and Headset.

The `presets` section of a declaration (`kind`, `legacy`, `record`, `reservedMarkers`) is still checked, so declarations
written for earlier versions stay valid, but nothing is read or written through it: the earlier preset file
`config/run/presets.json` is not imported. The panel removes that one file at start when it is a plain file nothing else
holds, without reading it; otherwise it leaves it and says so in its log.

The page now consumes that same checked declaration for fields, feature tabs, preset lifecycle, current values,
application, defaults, selected/Custom state and summary chips. Summaries use effective values in declaration order
and name only what is selected: visible true switches show their label, false switches their `offLabel` if declared,
hidden switches nothing; choices use their selected labels and an empty multi-select shows nothing; `summary: false`
excludes a parameter (Dev server stays outside presets and chips). A plugin's owner-qualified record does not need a
separate chip renderer. Display source chips use monitor names and a provider's screen name without its default mode
(the 2D/3D chip names the mode), with cached loading fallbacks; unavailable field wording and the disabled-provider Fullscreen difference remain per-consumer
compatibility behavior. Actual launch guards and backend dispatch remain explicit; this does not add Headset Run
support or change packaging/publication policy.

### Adding a Run parameter: declaration only

Add a stable ID to the packager's ordered `run.parameters`, with a label, control, options/default and optional condition.
For example, these two entries need no renderer, preset codec, validator or chip changes:

```js
parameters: [
  { id: 'pulseStyle', label: 'Pulse style', control: 'dropdown', default: 'soft',
    options: [{ value: 'soft', label: 'Soft' }, { value: 'vivid', label: 'Vivid' }],
    visibleWhen: { equals: [{ param: 'pulseEnabled' }, true] } },
  { id: 'pulseEnabled', label: 'Pulse enabled', control: 'switch', default: false },
]
```

The platform declaration supplies both Run fields and the Run adjustment dialog. The unchanged **Save preset** dialog
chooses a name/destination for those current values. Both parameters participate in persistence, restore, Custom,
reset and chips automatically: dropdowns use selected labels; switches emit their label while visible and true, and
their `offLabel`, if declared, while visible and false.
Dropdowns occupy the existing row before the switch line; chips follow declaration order. Values use
`plugins.<platform>.run.<id>` and the owner-qualified preset format above; do not claim a core binding or another owner.
Use `preset: false` or `summary: false` only when intentionally excluding a parameter from those consumers.

`test/fixtures/run-declaration-extension.ts` is the synthetic public example. Its pure suite is included in
`pnpm --filter @xr-build/control-panel test:run-model`; the real discovery/preset/reload path runs in
`test:run-wiring` with an explicit installed `XRB_TEST_BROWSER`, in one managed test run
([browser command](development.md#fast-runpreset-model-tests)). No device, host build or packager build is started.

## Raw hand publications (optional server capability version 1)

Plugin API package 1.2 adds `RawHandPublicationsV1`, `RAW_HAND_PUBLICATIONS_VERSION`,
`RAW_HAND_PUBLICATION_LIMITS`, `RAW_HAND_PUBLICATION_FORMAT` and `validRawHandPublication`;
`PLUGIN_API_VERSION` remains 1. The selected extension receives
`context.capabilities.rawHandPublicationsV1` bound to its owner, resolved integration home and
activation signal. A missing capability/version is unavailable, never permission to import a core
implementation or attach to a browser channel. Discovery starts no hardware and writes nothing.

- `sources()` returns `{revision,sources}`. Descriptors identify the actual target/session/source/observation
  epochs, provider owner/id, label, provider version when known, last sequence, eligibility/reason, capture age
  and clock uncertainty. Unknown provider version is empty. Header target generations and run flags are not
  source eligibility. Old runtimes remain ordinary live runs but report `runtime-unsupported` for observation.
- `subscribeSources(listener)` asynchronously sends the current snapshot and coalesced revisioned changes;
  its idempotent return function removes it. Snapshots are owned copies, not raw pose callbacks.
- `observe({sourceId,sourceEpoch,observationEpoch}, {signal}?)` rechecks a current eligible source and returns
  a handle with an atomic `startAfterSequence` watermark, `read()` and idempotent `close()`. No earlier history
  is promised. One read may be pending. Each result owns its bytes/decoded objects independently of other
  listeners and future native callback reuse. Sources can become temporarily stale without retiring an
  existing handle; the raw stream preserves actual publications rather than inventing missing frames.
- `read()` returns a publication, gap or terminal event, then null after terminal delivery. Events repeat all
  bound identities. Publications include dedicated sequence, original capture/publication clocks, native
  frame size, authoritative `nativeHands` bytes and a checked convenience `frame`. Native optional fields,
  reserved bytes, all 21 joints/scores and up to 255 hands are retained. Empty and unchanged callbacks remain
  real observations. The ABI has no original provider packet counter: `frame.seq` is the separate raw-wire
  sequence, not a mixed host-channel sequence or the dedicated publication counter.
- Gaps include `sequence..throughSequence`, reason/joint and nullable original clocks for unsafe headers.
  A rejected/sanitized callback is not intact raw evidence or a genuine empty detection. Terminal events
  include reason, `lastAcceptedSequence`, `firstMissingSequence` when known and `drainComplete`. Abrupt
  transport/process loss has an unknown tail; it never certifies complete native drain. Subscriber overrun
  reports that handle's verified prefix rather than claiming delivery of unread data.

The frozen format declares provider-published panel metres, x-right/y-up/z-viewer axes, no global adjustments
and original windows-qpc-ms clocks. Current geometry, filtering, correction, rendering and mesh never enter
this tap. Checked four-timestamp mapping is eligibility metadata only: original clocks are not rewritten.
Actual capture age must be at most 250 ms with uncertainty at most 50 ms; a recent receipt of an old capture
cannot qualify. Fresh valid empty observations qualify. Debug background, Hand-off, browser-only and unmanaged
sources do not. Temporary staleness and terminal source retirement remain distinct.

Native and panel stages have separate finite bounds: 64 records/8 MiB per producer, at most 32 source slots,
128-KiB binary transport events and at most eight observation handles per home. The broker history is shared
across that producer's sources and counts native and convenience numeric payloads; terminal control has an
independent latch. A slow handle retires with `subscriber-overflow`; native contention/overflow or transport
loss explicitly retires observation without waiting for consumer capacity or affecting live acquisition.
No automatic reconnect revives a retired epoch. A source must be discovered and bound anew; missing intervals
cannot be repaired. The handle/listener limits apply even when a plugin never reads its results.

An observer with native frontier support exposes `handle.frontier()`. It seals only that handle at a
source sequence after the native transport has delivered all preceding publications and gaps in order.
The caller still drains the handle to that sequence. A missing, timed-out or retired request returns `null`;
this is not evidence that the observer drained. Other handles and live acquisition remain active.

Disable, failed/timed-out pending activation, late factory return, owner change and shutdown abort owned reads
and remove listeners through the existing five-second lifecycle. Passive observation does not claim capture
activity or keep idle restart busy forever; existing extension `busy()` still protects actual owned work.
No method starts/stops a provider, acquires/releases its device lease or admits recorded input. This capability
alone does not enable Record, write files or add capture/playback behavior. Browser contribution lifecycle,
shared polling/session helpers and the existing disabled Record tooltip remain unchanged.

## Capture-target metadata (version 1)

Selected extensions receive optional `context.capabilities.inputCaptureTargetsV1` through the published plugin API types. `snapshot()` and abort-owned `subscribe(listener)` return bounded actual run/session descriptors with target/epoch/session/header identity, an app run's app name (`appName`, which the Recorder names its takes after), enabled-kind policy, running/acknowledged Pause, monotonic transition time and matching raw-hand source descriptors. This is observation metadata, not acquisition or replay authority. An enabled input kind without an adapter must make recording unavailable, not silently select a subset.

Raw source `clockMapping` is either null or the synchronized original-QPC-to-panel monotonic offset and uncertainty. Pin it with source/observation epochs; original capture/publication clocks remain evidence. Receipt time and freshness age are not clock substitutes. Managed launch metadata retains the resolved native provider's version. Standalone Hands Pause/Resume begins as `pauseKnown:false` at the authenticated serialized control frontier. Its owning viewport applies the freeze state and sends a session/command/revision-bound application ACK before metadata becomes known. Capture holds active time/Max and excludes input until confirmation; it never backfills that interval. Unconfirmed controls have an independent five-second wall deadline and fail to a verified prefix. Another page, stale command or old consumer ACK cannot change or confirm that session's capture state. Shared `inputActivityV1` remains the only capture/playback reservation.

## Debug module and topics

The core owns the `/debug/` page, its route, the menu entry and the reserved `/debug/` and `/charts/` prefixes. The
selected enabled plugin that exports `debug-module` (the embedded Debug plugin) owns the card library, the board and
the preset store. Unlike installed `camera-calibration` services, this self-contained component resolves directly
from checked current owner sources: it must not need package installation or generated server modules. Source
resolution retains declared aliases, enabled-owner selection and containment checks, but does not consult shared
service receipts or fall back to stale installed output. Debug browser assets therefore need no rebuild; ordinary
installed service resolution remains unchanged. Its module exports `createDebugTools(context)`
returning `{ handle(req, res), status?(), close?(), resolveLayouts?(ids?), resolvePreset?(choice), overlayDirectory?() }`.
`resolveLayouts` answers from one read with the stored layouts an app names, the overlay options and the ids that name nothing;
`resolvePreset` serves the running overlay's own toolbar. `overlayDirectory` is the directory containing standalone `cards.mjs` and `client.mjs`.
These files and core's shared chart entry are checked and frozen for hosted packagers. The instance serves its
browser modules under `/debug/tools/` and the preset API under `/api/debug/presets` (`GET` → `{ revision, document, stored, problem? }`, `PUT { revision, document }`,
`POST /api/debug/presets/create { revision, action: 'add' | 'duplicate' | 'save', source?, name }` → also `createdId`,
`POST /api/debug/presets/initialize { revision }`, `POST /api/debug/presets/reset { revision }`; a stale revision is a 409).
Only `create`, `initialize` and `reset` make presets: `PUT` edits, reorders or removes existing ones and refuses an id that is not stored.
`stored: false` means the built-in presets are only shown; the first change stores them and answers with their new ids as `ids`. `GET /api/debug` reports availability and
the module URLs. With no owner, or more than one, the page, menu entry, app page card and preset API are unavailable.

Browser modules: `cards.mjs` (card library, `createCards(charts)` / `loadCards()`), `client.mjs` (topic client),
`board.mjs` (the page) and `presets.mjs` (document validation and edits). The card library and client are standalone
so another surface can load them without the board. Every card follows one read-only contract:
`mount(element, declaration)`, `update(values)`, `dispose()`; cards draw charts only through `/charts/index.js`.

Presets: `<workspace>/config/plugins/debug/presets.json` holds
`{ version: 2, allocator: { epoch, next }, templates, defaultPreset, presets: [{ id, name, cards: [topic, ...] }], overlay: { position, opacity, size } }`,
written atomically (staged file, flush, rename) under `presets.json.lock`. New ids come from `allocator`, saved with the preset, and are never
used twice; `templates` says which preset is which built-in. A version 1 file is read as it is, and its ids stay. A preset may list a topic nothing publishes; its card stays in place, marked unavailable.

Topics travel on the host channel (16-byte header, version 2):

- type `9` host → client, type `106` client → host, both a UTF-8 JSON object of at most 16 KiB;
- `{"op":"declare","topic","title","group","kind","fields":[{key,label?,unit?,good?,warn?,max?}]}` with kind
  `metrics`, `record` or `images` (when `good < warn`, lower is better);
- `{"op":"data","topic","t","values":{key: number | string | null}}`;
- `{"op":"watch","topics":[...]}` replaces a client's watch list; the host answers every change of the union with the
  retained `{"op":"watched","topics":[...]}`.

The host keeps the newest declaration and value per topic (at most 64 topics, with six slots reserved for
`core.session`, `core.cameras`, `core.machine`, `core.system`, SDK `core.frame` and SDK `core.renderer`
regardless of registration order), replays declarations and the watched
state to a client that connects later, forwards a topic's data only to clients watching it, and drops data for an
undeclared topic, an unknown kind, an oversized payload or a topic outside the sender's namespace, logging each
once. Topic names are `core.*` (core), `app.*` (the app page) and `plugin.<id>.*` (native plugins). A channel
client may watch any namespace but cannot declare or publish plugin topics. Publishers sample
only watched topics. Core topics: `core.frame` and `core.renderer` (SDK, four times a second), `core.session` and
`core.machine` (host, once a second; its values also carry `driveCUsed`, `driveCTotal`, ... in bytes for each local
drive, keys its declaration does not list), `core.system` (host, once after start and on a view change, replayed to later
watchers) and `core.cameras` (the input provider's images, which keep travelling as types 10..17; watching the topic turns the
streams on, no watcher turns them off).

### Native plugin publishers (ABI 1.1)

A native plugin of any provider role can add data-only declarations to `xrb-plugin.json`:

```json
"debugTopics": [{ "topic": "device", "title": "Device", "group": "Input", "kind": "record",
  "fields": [{ "key": "firmware", "label": "Firmware" }] }]
```

Names are local to the plugin. For a plugin whose folder id is `tracker`, `device` becomes
`plugin.tracker.device`; local names cannot escape that prefix. IDs used for debug topics are lower-case
alphanumeric/dash/underscore segments. Topics follow the channel's 64-character full-name limit, declaration
schema and 16 KiB cap. Missing/non-string local names, unknown kinds, duplicate names, invalid fields or UI/layout properties skip only the bad
entry and produce a visible plugin warning; the plugin's other features remain available.

The panel reads declarations without loading a DLL, lists cards under the plugin's title, and passes selected
providers' declarations in the host config as `debugTopics: { runtimeName: { id, topics } }`. Portable
`app.json` carries the same selected snapshot, including when a provider's runtime name differs from its
manifest id. A card distinguishes disabled, not selected and not yet publishing sources. Plugins supply no
cards, JavaScript or layouts; Debug draws `metrics`, `record` and `images` with its own generic cards.

Two callbacks are appended to `XrbHost`; older plugins still load unchanged. Rebuilt plugins must guard reads
of the new tail so that they also run on older hosts:

```c
if (host->size >= offsetof(XrbHost, debug_watched) + sizeof(host->debug_watched)
    && host->publish_debug && host->debug_watched
    && host->debug_watched(host->ctx, "device")) {
  host->publish_debug(host->ctx, "device", "{\"firmware\":\"1.0\"}");
}
```

Both callbacks accept local topic names and may run on any provider thread. `publish_debug` borrows its strings
only during the call; the host copies them before returning. Values must be a JSON object of finite numbers,
strings up to 200 characters or null. Undeclared topics are dropped and logged once. Unwatched values are
accepted and discarded. Per topic, at most 30 values per second and 16 KiB per message are accepted; excess
values are dropped, counted and logged once per topic/reason without stopping other topics. All runtime
providers of one manifest share the same scoped topic's rolling rate history and drop counter; adding another
provider or redeclaring the topic cannot reset its budget. Declarations that exhaust the non-core topic budget
are rejected and diagnosed without consuming the reserved core slots.

The embedded synthetic Hand provider (`input-hands`) demonstrates `plugin.input-hands.synthetic`, a metrics
topic with generated `sampleHz` and `scenarioStep`, published at most four times per second only while watched.
No camera, model or device is required. Apps use the public [`xrb.debug` API](../packages/sdk/README.md#app-debug-topics)
with an app-unique `app.*` prefix; declarations reconnect automatically, and the library groups live topics under
the running app's display name.

Hardware-free native checks (only nlohmann/json, MSVC and CMake are needed; no CEF):

```text
pnpm fetch-deps --only nlohmann
cmake -S native/plugin-sdk/tests -B native/plugin-sdk/tests/build -G "Visual Studio 17 2022" -A x64
cmake --build native/plugin-sdk/tests/build --config Release
ctest --test-dir native/plugin-sdk/tests/build -C Release --output-on-failure
```

For the real-DLL/channel/card end-to-end test, in Git Bash after that build:

```sh
XRB_PLUGIN_DEBUG_TEST_EXE="$PWD/native/plugin-sdk/tests/build/Release/plugin-debug-tests.exe" node --test packages/control-panel/test/debug-plugin-native.test.ts
```

The test starts and cleanly stops its own loopback host and synthetic provider. Without the explicit executable
path, that optional test is skipped; a skipped test is not native build evidence.

### Hosted overlay

Hosted overlay configuration is `debug: { shortcut, module, charts, preset }`. The host injects its JSON as
`__APP_HOST__.debugJson`; channel type `18` carries the retained one-byte visibility state (0/1), initially 0.
The SDK imports the module, its sibling `client.mjs` and the chart entry only when first shown. Packaged module
paths are `./app-debug/cards.mjs` and `./app-debug/charts/index.js`, relative to the app document, in verified pipeline
output; legacy publication staging keeps the compatible `./xrb-debug/` prefix. All three overlay files belong to the
hashed declared app closure; only generated paths are normalized and non-app leak checks stay blocking. None omits the
configuration and library inventory entirely. Plugin settings support `type: "shortcut"`: the canonical grammar
is ordered `Ctrl+`, `Alt+`, `Shift+`, then a DOM key code (letters, digits, punctuation, navigation, numpad or `F1`–`F24`); Ctrl or Alt is required
except for function keys. Escape and modifier/OS keys are not allowed. Settings captures keys and validates the same grammar on the server.

## Toasts

Panel pages and plugins show short notices the same way, as toasts in the bottom-right corner: a tone dot (`info`,
`ok`, `warn`, `err`), a title, an optional line and up to two actions. A toast with an `id` replaces the previous one
with that id. Info and success fade after a few seconds; an error with actions stays until it is acted on or closed.
A modal dialog always stays in front: a toast shown while one is open waits under it and comes forward when it closes.
`toast.js` keeps the timing and replacement; the `Toast` component draws the notice (see [UI components](ui-components.md)).

- In a page or plugin UI: `import { toast } from '/toast.js'`, then `toast({ title, message, tone, id, actions })`,
  where each action is `{ label, onClick }` or `{ label, href }`.
- In a plugin service: the factory context has `context.toast({ title?, message, tone, id, actions })`; the title
  defaults to the plugin's name, and actions can only open panel links (`{ label, href: '/hands/' }`). Every open panel
  page shows it.

## Projects: normal embedded workflows

Both origins use the same compact project card, capability-based Develop / Publish / Build tabs, settings and menus.
Embedded project route IDs remain `bundled:example` / `bundled:archive/example`; the logical `key` is `bundled:example`
independent of archive placement. Ordinary projects retain `example` / `archive/example` and `workspace:` aliases.
Unqualified references never fall back to embedded projects. URL-encode each ID segment in API/preview routes.
A separately selected project repository owns app working state and layout; integration-only projects are not scanned.

Embedded projects support normal development, native/browser runs, web builds, icons, settings/name edits, packaging,
publication/release actions and section/archive organization. Ordinary kind, target, provider, signing and tool prerequisites
still apply. **Only Delete is disabled because of embedded origin**, with server/direct-method enforcement even for archived
or uninitialized entries. Users may drag both origins into the same sections, reorder them, rename/remove sections,
archive/unarchive, and unarchive product-supplied archived entries. Source-scoped placement in `xrb-panel.json` overlays
product defaults; embedded folders never move. Layout revisions and cooperating-writer locks prevent lost updates.
`PUT /api/layout` requires the current `layout.revision` returned by `GET /api/projects`. Embedded manifest saves use
`{ "manifest": { ... }, "mtimeMs": 0, "revision": "<manifestRevision>" }` with the actual metadata values from the project
response. The revision covers complete settings, timestamps and any not-yet-imported personal choices, so equal
Windows file timestamps cannot hide a changed settings snapshot. Manifest files are replaced atomically.

Discovery remains read-only. Explicit actions needing writable files create/reuse a durable working tree under
`<project-repository>/.xrb/embedded-projects/<scope>/w-<id>/workspace/`. Scope includes canonical core, integration workspace,
selected project repository and product identity. This is not another project in the list. Open Folder/JSON addresses
these editable files; installed defaults remain unchanged. Mutable manifests, source edits, icons and deployment identity
survive restart/rebuild and live outside disposable build generations. Normal mutations reject linked/hard-linked paths.
The first materialization imports existing personal run choices once; subsequent normal manifest edits take precedence.
Existing working trees follow installed source updates automatically: after the panel starts, and when Rebuild or Update
finishes, one visible "Update embedded projects" job applies the same locked merge as Run/Build to every working tree
whose installed source changed, so the list shows the new manifest at once. When every working tree is current the job is not
started, and it never creates a working tree for a project that has none. A conflict with a personal edit, or invalid state, leaves the files unchanged, fails the job and is shown on
the project until it is resolved and Run/Build retries; a project that is running or has a job is updated once it is idle.

Valid packaged output can still run/preview without installation, scripts or finalization before working state is needed.
Missing compiled output can be built through the normal explicit Run/Build path, never in installed sources. Managed
built consumers share validated immutable finalized generations. Host launch configuration/default icons remain in
integration-workspace `build/project-state/`; effective recording paths are relative to user-owned working sources.
Project execution is trusted code, not a sandbox preventing a user-authored script or host argument from accessing files.
New project/workspace templates ignore `.xrb/`, layout locks and atomic layout scratch; existing ignore files are not
rewritten automatically. Keep durable working trees backed up separately before deleting a workspace, and never stage
local credentials/signing state or treat a working tree as an approved public source export.

`POST /api/projects/<bundled-id>/copy` takes `{ "folder": "my-example", "name": "My example" }` (`name` is optional).
It creates a new live project in the selected project repository's `projects/unsorted/`. Portable manifest fields survive;
publication routes/IDs, plugin/platform/signing configuration, host arguments/recordings and monitor selections do not.
The new package name matches its folder and is private by default. Installed packages, Git metadata, common generated
output, configuration/credential files and recorded state are excluded. Static packaged output is retained when there
is no build script; script-built output is rebuilt in the editable copy instead. Existing folders are never replaced,
including concurrent requests. The manifest is written last; an interrupted copy leaves its incomplete folder for review
rather than deleting potentially concurrent user data. Known-state filtering is not a substitute for the export audit.

Copy is optional: it creates an independent ordinary project, not a prerequisite for embedded workflows. For a prepared
project it copies current working sources through the same portable-field/identity-reset rules. HTTP and headless-browser
fixtures cover normal tabs/actions, mixed sections/archive, persistent edits, frozen builds, publication/packaging adapters,
legacy run-choice import, Copy and generation-pinned assets without native device execution.

Managed tools may declare the neutral boolean `independentView` capability. Their missing-view state retains the shared header/navigation with inline
explicit public setup/recovery; unrelated tools retain their existing failure behavior. The core Hands page loads its optional checked recording contribution without
bridge/model dependencies, and no page GET installs packages or starts capture. The `hands-recordings` component export
is mounted inside Hands; it is not a separately registered tool page. Actual executed service/runtime changes still require
restart; stale, foreign or unsafe activated output never falls back to old/source output. Shared scrollbars suppress CSS-hidden/pending content and closed
output, release retired-document capture targets, and use the same viewport-edge inset in Apps and Design Main without preview framing gutters.

### Embedded package setup, build and test

The core-owned `embedded/` registers **seven packages**: WebXR publisher under `plugins/publisher-webxr` (local/production destinations,
no external npm dependencies), the Azure publisher under `plugins/publisher-azure` (off by default, no npm dependencies; its tests use fakes only), the hand recording/calibration source package under `plugins/input-hands/samples/hand-tracking`, the headset packager under
`plugins/platform-headset/packager`, and three buildable projects. Four additional archived static diagnostics need no package installation.
Publisher production defaults disabled/unconfigured; local TLS setup is explicit. The hand plugin owns authored native
provider/recording/calibration/tests/build descriptors. Hands opens idle without a generated preview and requires no private source, cameras or model.
The exact public vision runtime and marker source have reviewed pins/notices; explicit preparation places assets in core
`.cache/native-deps/hand-tracking`. User configuration/calibration/preferences, recordings and caches remain in the selected workspace.
Unverified device SDK inputs and model weights are optional external contracts, not shipped/fetched payloads.
Seven standalone project groups retain core/archive membership, portable desktop/no-input defaults and no live deployment/device identity.
The launcher has no ambient production catalog or sibling/private workspace traversal; external catalog selection is explicit. The duplicate embedded
starter is retired; New project still uses the canonical core template with its 3D icon/theme and font license. Existing user projects and retained
working state are not removed by this product update. The former hand sample is now a recording library, not an importable laboratory app. Calibration is a separate following module; landmark/fusion algorithms remain unwired source for a future provider. Local catalog apps explicitly declare the neutral `catalog` capability: launch preparation readies
active authored icon output (including typed icon sources) through managed jobs before opening the catalog, while generated template geometry needs no
build or first destination-app run. Cards consume checked model URLs, retain image fallback and discard late loads after disposal. Ordinary settings edits
use serialized field intent with classified stale-revision retries and inline unresolved-conflict controls rather than the routine reload modal.
The headset factory discovers safely as unconfigured. Its source/provenance/version/license/file-inventory descriptor, native tools and existing
signing identities are explicitly user-provisioned. No global package lookup, PATH mutation, automatic tool/key installation or hosting exists.
Explicit builds use exclusive user-owned generations/locks/receipts, offline build options, bounded loopback icon serving, password redaction,
existing key preservation and exclusive version output. Optional licensed tools and actual installable/device/distribution acceptance remain separate.
Core pnpm globs remain `packages/*` and `tools/*`; they never enroll embedded or private packages implicitly.
The root scripts `setup:embedded`, `build:embedded` and `test:embedded` accept an explicit `--workspace=<writable-root>`;
`--core=<product-root>` is optional. Setup installs a fresh snapshot; Build installs and builds declared packages;
Test installs, builds prerequisites and then runs available package tests with an isolated writable `XRB_TEST_ROOT` outside
product source. Root lifecycle/build/test scripts are not
implicitly run. Missing build/test scripts are reported, not fabricated as passes. Zero registered packages are reported
as zero. Only explicit `--if-present` skips an absent embedded directory; partial/malformed workspaces still fail.

Registered package names must be unique. Local edges use `workspace:*`, `workspace:^` or `workspace:~`; missing targets,
implicit local resolution and dependency cycles fail before commands. Builds follow dependency order. Project manifest
build-script names override the standard package `build` script; ordinary package tests use `test`. Default scripts must
be public/credential-free and require no hardware; native/device acceptance remains a separate lane.

The bounded package contract uses canonical packages-only globs (including explicit `plugins/*/samples/*`, never `**`)
and pnpm v9-format frozen locks. Lock importers must
match the declared workspace exactly, and local lockfile links must resolve to their declared package locations, not a
surrounding repository. Filesystem resolutions, unsupported lock configuration, duplicate YAML keys and aliases are
rejected. SSH dependencies, embedded URL credentials and direct loopback/unencrypted dependency URLs are rejected;
ambient Node preload/module-path and SSH-agent settings are not inherited by build children. This is not a network sandbox
or proof of a package's public redistribution rights. The parser is the exact core dependency `yaml@2.9.1` (ISC); its distribution must retain its license notice.
Post-install checks reject dependency links leaving the working generation before any build/test script runs.

Operations use `<workspace>/build/embedded/e-<canonical-core-key>/` with an exclusive PID/time `operation.lock` and atomic
running/complete/failed `operation.json`. Each call creates a fresh working generation; it does not reuse a possibly
modified prior install. Source changes fail completion. Old working trees and failed state remain for inspection; a stale
lock requires verifying its writer stopped before manual recovery. These receipts describe validation operations, not
runtime activation. Do not publish whole working trees: the explicit service activation below is separate from ordinary
setup/build/test, and app packages use separately checked runtime inventories.

Root `test` first runs `check:types` using pinned TypeScript/type declarations and a strict no-emit production-source
configuration, then includes this lane using worktree-local `.artifacts/embedded-user`. Public Node CI selects embedded
changes and uses its own `.artifacts/embedded-ci` cache after core tests. A separately selected Windows embedded boundary
job checks frozen installation, types, isolated services/package/settings/cache contracts and both synthetic origins compiled
against the real public ABI header. Embedded manifests/source/tests/lockfiles, core contracts/SDK headers, build/dependency
helpers and compiler configuration select the required checks. Full host tests and actual selected public native rebuilds
use managed user caches on the existing nightly/manual lane, never private checkout/credentials/devices. This does not enable repository hosting/CI settings.
A fresh public-source installation with no Git/private clone, read-only source files and a separate writable cache passes
setup/build/test; generated multi-package fixtures exercise real installs and prerequisite builds. The real Publisher tests
exercise simulated destinations, source/config ownership and preserved legacy history. Hand checks include full strict
types, authored/mocked algorithm/lifecycle fixtures, user-state/link/revision isolation and actual synthetic native CTest.
Public-only, read-only-source installation validates the product graph without a private clone, model/toolchain download, cameras or
inference. Distribution and physical-device/model acceptance remain separate from local graph/module validation.

### Application components and Rebuild

After a pull changes installed application inputs, **Rebuild** refreshes their frozen public component snapshot before compiling native output. **Run** and **Build** perform the same needed preparation automatically, with visible steps and retained output in the action's job. **Update** prepares changed components through freshly loaded code before finishing its native rebuild. A failed preparation can be retried at the same Git commit; no separate service-setup action or page is needed in normal use.

An explicit full Rebuild also prepares a missing public service snapshot. Plugins may export a contained `native-rebuild` module with `rebuildNative(context, job, {cmake, generator})`; the normal host/plugin rebuild invokes it in a fresh worker from checked current sources for enabled, unambiguous owners, using the selected workspace and desktop-validated tools. Core-only builds skip these contributions; the CLI's include-disabled option includes them. The module may also export a passive `nativeCurrent(context)` returning `{ current, reason }`: when the host and plugins are current, the panel's Rebuild asks it (in a fresh worker, without tools) and runs the contributions alone only when one is not current; a contribution without it runs on every Rebuild. Contributions must keep output in owned user caches, preserve unsafe/immutable state, and never start devices. The camera contribution uses this step to rebuild/stage a missing or source-stale bridge when its reviewed device SDK is present; it never provisions that SDK.

New immutable component generations normally reload while idle without a panel restart. Changed already-executed in-place code or tool identity can still require restart; the job keeps its output and offers **Restart** there. Unsafe/foreign records, modified installed output and active or unreadable locks are preserved, not automatically reset. Resolve the concrete ownership/lock problem before retrying. An application component or embedded operation lock whose recorded process is no longer running was left by an interrupted run: readers report that Rebuild is needed, and Rebuild or Retry removes it (if unchanged) and continues. A held or unreadable lock fails with a one-line error; the job output names the lock file and what to do.

For manual recovery only, from the repository root use `node tools/embedded/embedded.ts services --workspace=<integration-workspace>` with the exact integration workspace shown in the panel header (not a separately selected projects repository). This needs Node 22+, Corepack and access to the pinned dependencies, not an administrator prompt or native compiler. The tool unavailable-view setup button remains a last-resort recovery path.

`pnpm setup:services --workspace=<writable-root>` (optional `--core=<product-root>`) or the explicit `POST /api/plugins/setup-bundled`
installs/builds the public embedded graph in a fresh writable snapshot and explicitly activates that completed generation.
Discovery never installs. This does not install user/private packages or build native/device runtimes. Bundled managed
tools do not run ordinary user-package preparation as a side effect.

`build/services/s-<core-key>/services.json` binds canonical core/source, current input content and installed-tree membership/
stamps, with an exclusive PID/time lock. Dependencies and supported internal links must remain inside that snapshot.
Missing/building/failed/stale/foreign/linked state never silently falls back after local activation exists. Old reserved or
published service generations are retained; operation locking reserves a generation before service publication can race
working-cache cleanup. The panel remains available for explicit setup/recovery if service state is invalid. Existing
consumers retain prior snapshots; new service/tool requests do not execute the previous source while refresh is pending.
Input digests and installed-output membership/stamps have different integrity semantics; neither is a sandbox or license audit.

### Normal development and builds

Embedded apps use the normal Run, Dev server, Rebuild and Build/Publish actions. The existing
`POST /api/projects/<bundled-id>/rebuild-app` and `build-web` routes use their persistent effective sources.
Already-valid packaged output does not require setup; actions needing current source/builds prepare user-owned inputs.
The product's `embedded/package.json` must have `private: true` and an exact `pnpm@<version>` package manager, alongside
`pnpm-lock.yaml` and a packages-only `pnpm-workspace.yaml` containing `projects/*/*` and optional canonical projects/plugins
globs. Package manager configuration/hooks, nested workspace declarations, inconsistent package-manager versions and
external file/link dependencies fail preparation with a corrective diagnostic rather than installing an ambient workspace. Internal dependencies use `workspace:*`, `workspace:^` or
`workspace:~`. The project's declared package script must build a dedicated relative entry directory, not its source root.
Static projects need no build script; their user-owned output can be finalized into a checked generation.

The first writable action copies validated public inputs, excluding installed/generated/Git/common credential state,
into the durable tree described above. Later builds reuse it without discarding source edits. Frozen installation disables
dependency lifecycle hooks, validates installed link ownership and builds transitive local prerequisites before the selected
script. The core supplies a checked self-contained `.app-runtime` workspace dependency inside each writable snapshot; apps use ordinary package exports without core source aliases. Workspace/package-manager/Git configuration is isolated to the working tree.
No user/private workspace packages are enrolled. Unsupported changes to package declarations/locks must be corrected
explicitly. These are cooperating-tool ownership guards, not an execution sandbox or confidentiality/export audit.

Successful output is finalized and copied into an exclusive immutable `r-<generation>/out` directory. Only that declared
output tree is served, not the working workspace or receipt. Receipts bind canonical core/project identity, embedded and
SDK/UI/build-helper/package-lock input content/membership, and output content/membership. Once local state exists,
missing/building/failed/foreign/stale/linked/changed output blocks new Run and unqualified preview without packaged
fallback. The metadata and detail view show the problem and relative recovery directory. Rebuild successfully to recover.

Cached browser URLs include `@r-<generation>/`; native launches pin the same output. Already-open cached pages keep their
assets during later rebuilds. Retained valid generation URLs remain explicitly readable even after a failed newer build;
they are never selected automatically as fallback. Product defaults and personal settings remain outside these caches.
Managed operations serialize through `<project-repository>/.xrb/embedded-locks/<scope>.lock`; active managed runs retain
the lease until idle. Legacy disposable snapshot builders retain their separate `build.lock`. Leftover locks require
verifying their writer stopped before manual recovery; they are never removed automatically. Durable working trees,
retained runtime generations and failed state are not automatically deleted.

After a pull or installation update, the next explicit project action automatically prepares current installed public
inputs in a new working generation. Browsing is read-only and shows no routine source-review banner or button. The
normal Run/preview/build/package/publication paths use refreshed sources and require current output; static apps are
finalized without inventing a compilation step. Shared SDK/build-input changes and static entry-file changes also trigger
refresh. The old `keep-working-sources` mutation returns 410: accepting a fingerprint alone cannot authorize stale code.

Version-two working state records a content/membership source baseline, separate from personal manifest overrides.
Upstream additions/changes/deletions are adopted, compatible actual local source edits survive, and name/icon/provider
choices, publication/deployment/signing identity, run defaults and recordings remain user-owned. Panel-generated static
favicon/card stamping is tracked by exact before/after hashes so it is not mistaken for a user edit. The logical project,
user section/archive placement and finalized-output namespace survive source-generation or installed-section changes.
Already pinned immutable output URLs remain readable; they are never selected as fallback for a new action.

Older state cannot prove which source files were edited. Its complete previous generation is retained and listed in
`state.json`'s `previous` recovery list; current installed sources and validated personal choices become the new working
generation. Unknown old source edits remain recoverable there, rather than being deleted or guessed to be installed
defaults. Nothing in source refresh authorizes cleanup of these generations.

A genuine conflicting source edit, ambiguous legacy source/build declaration, invalid manifest or unsafe/interrupted
state stops the attempted action with a specific recovery error. Correct conflicting working files to the intended
content (or carry your edit manually onto current installed code), then retry. The error identifies the preserved working
location when needed. Linked/hard-linked/foreign state is refused rather than reset; active project leases prevent refresh
until the consumer stops. Updates revalidate installed/working/personal inputs before atomic state replacement.

### Personal run settings

Normal project controls now own input/display/monitor/fullscreen/projection/camera choices. Provider selection still follows
ordinary enabled/available checks; saving a name does not install or enable it. Existing legacy personal settings remain
readable/validated before materialization and seed the effective manifest and run defaults exactly once. Afterward, edit
normal project settings (or Open JSON…); the old run-settings API is not a second editor for an effective manifest.
The following legacy API/storage contract remains available for unmaterialized projects and retained user records.

Settings live in `<integration-workspace>/config/projects/<core-and-project-key>/run.json`, outside product source,
the separately selected project repository and disposable build caches. Missing fields inherit current product defaults
without creating or rewriting a file. New workspace templates ignore `config/projects/`; existing ignore files are not
automatically changed. Config records are bound to the canonical core/source and qualified project identity; copying one
between unrelated installations is refused. The API metadata includes the relative settings path for manual recovery.

`GET /api/projects/<bundled-id>/run-settings` returns `defaults`, `overrides`, effective `values` and `revision`.
`PUT` to that route takes `{ "revision": "<current-revision>", "overrides": { "fullscreen": true } }`.
`DELETE` takes `{ "revision": "<current-revision>" }` and writes an empty override set. The revision covers source
defaults and saved bytes: reload after a stale-editor conflict. Only the run-setting fields above are accepted; arbitrary
plugin configuration, raw host arguments, targets, paths, scripts and publication/signing state are not overrides.
Advanced choices use `providerSettings[provider] = { owner, schema, values }` only for actual selected native providers'
declared boolean/number/select fields. The server binds binary ownership, selected origin and schema, rejects text/secret/
path/recording-like fields, and validates ranges/enums. Unselected saved choices remain inactive rather than erased.
Changed ownership/schema blocks use without reinterpreting or rewriting saved bytes.
Explicit per-run options override saved values for that launch only, without changing the settings file.

Cooperating writers use an exclusive lock and atomic replacement. Invalid/oversized (over 8 KiB)/linked/foreign records
block Run and are never automatically reset or echoed in errors. Inspect the indicated user file to recover; stop panel
writers before editing it manually. A leftover `run.lock` requires checking that its writer stopped before manual recovery.
Changes are refused while the project runs/has an active job or while a launch is preparing. Browser and native launches
consume one settings snapshot; neither writes back to the bundled manifest.

## Explicit conservative working-cache maintenance

An embedded project's normal row menu offers **Review build cache** in a shared dialog. This does not change its workflow
card or require a copy. Durable `.xrb/embedded-projects/` sources are outside cleanup roots and cannot be selected as
obsolete build working generations; unknown effective runtime generations remain conservatively retained.

Bundled project details offer **Review working cache**. The Plugins sidebar has no global setup/cache controls or maintenance-status panel.
Explicit GET `/api/projects/<bundled-id>/cache` or `/api/plugins/cache` lists candidates and protected reasons without deleting anything. DELETE requires the exact
review revision, selected `generations` and `confirm: true`; the UI also asks for confirmation and starts an exclusive job.
Only obsolete, closed, explicitly owned `w-<generation>` working directories are eligible. Builder locks, receipt/marker
scope and complete-tree membership/stamps are rechecked, then an exclusive quarantine rename is revalidated before deletion.

Published project/host/native/service runtimes, reserved service work, current work, configuration, recordings, unknown/
foreign/incomplete state and Git/private/KEEP-marked trees are preserved. KEEP ancestors are checked within the selected
workspace and its owning task core, not unrelated filesystem ancestors. This never removes a worktree/private clone,
reclaims immutable runtimes, resets failed state, removes stale locks or automatically deletes data. Old unmarked caches
are not adopted for cleanup. Another writer/source change invalidates review and requires reviewing again.

## Desktop package content boundary

All panel packagers first receive isolated checked app/runtime/selected-plugin snapshots, not source/build trees, plus
portable selected-provider configuration and bounded identity. Static app-root packaging explicitly omits only root
project/package manifests; other prohibited content fails. WebXR adapters receive app/icon/identity only. The neutral
pipeline resolves the closure, stages fresh `app/`, `runtime/`, `plugins/<name>/` and `config.json`, verifies it, then
invokes the target. The frozen in-memory inventory contains staged names/hashes, never source/dependency paths;
plugin build manifests are consumed during resolve, not copied into the neutral tree. The hosted image key is
`runtime/app-host.exe`; `config.json` is generated fresh from frozen run configuration during staging, not copied
from workspace settings. Successful verification means closure membership/hashes and delivery gates passed, not
an executable code-signing certificate or a separate verified-host file. An artifact plan that fails after looking
up unlisted inventory names reports those names and exact staged locations (bounded to eight), plus available
canonical host/config keys, retaining its original error. It does not add legacy aliases or accept unverified files.
The older publication adapter
preparation remains separate and retains its existing browser metadata; publisher migration is not a package target.

The built-in desktop packager no longer recursively copies the whole host build directory. Its fixed Windows host/CEF
runtime allowlist includes runtime files, locale packs and license/notice text; tests, debug symbols/maps, old plugins,
packaged configuration and adjacent source/state do not enter the package. Only explicitly selected provider directories
are staged. By default those contribute root DLLs and license/notice text, not arbitrary neighboring files.

Plugins with conditional/transitive prerequisites can declare an origin-qualified [delivery graph](delivery-prerequisites.md) in source-root `xrb-delivery.json`, referencing v2 payload manifests and explicit notice approvals. It selects only actual app use and rechecks declarations and payloads through staging; it does not install missing dependencies.

Native plugins provide one bounded `xrb-runtime.json` beside their binaries (install it with the DLL):

```json
{
  "version": 2,
  "files": [
    { "from": "bin", "include": ["example.dll", "LICENSE.txt"] },
    { "from": "dependency:tracker-runtime", "include": ["**/*"], "to": "." }
  ]
}
```

`from` is relative to the selected plugin source; `bin` always means its resolved binary directory, including cached
embedded builds. `dependency:<id>` selects an exact declared file, directory or archive source in that plugin's `deps.json`, with its relative
`dest` below the resolved third-party root and pins in its own `deps.lock.json`. IDs are opaque declaration keys (including dotted versions), not filesystem paths; they must match one unique declaration.
A `file` source selects only the basename of its exact `dest`, pinned at `deps.lock.json[dest]`; include patterns see this singleton, never siblings in its parent directory.
Directory files must match their per-file SHA-256 pins; archives must have the matching prepared archive marker. Every include pattern must match
at least one file; `*`, `?` and recursive `**` are supported. `to` defaults to `.` and preserves matched subpaths.
Absolute paths, variables, traversal, links, duplicate destinations and unpinned/changed directory files fail closed.
`redistributable: false` refuses delivery until the owner approves redistribution and updates the manifest; there is
no implicit licensing consent. The bundled native provider installs this manifest; JS-only service plugins have no
native payload and do not ship with host apps.

Migration: version 1 string-file inventories still work with a build warning. A missing manifest reads the literal
`set(XRB_RUNTIME_FILES "example.dll" "models/runtime.bin")` in `xrb-runtime.cmake` at the plugin root, also with a
warning; CMake is never executed and variables/commands are refused. The old implicit root-DLL/license inventory
is a final warned compatibility path. Replace these with version 2 entries and install the manifest beside the DLL.

Inventory paths must be portable, relative, unique and regular/unlinked. Source, history, generated/debug artifacts,
common credential state and escaped paths are refused even when declared. The built web tree is independently checked
for prohibited source/state/credential names and supported asset extensions. This is an operational package inventory,
**not** a confidentiality/license/export audit: reviewed content can still require separate redistribution approval.

Before a target runs, completeness checks every declared file and parses normal and delay PE imports of every plugin
DLL. Imports must resolve beside that DLL, in `runtime/`, or in the bounded Windows system-library list; compiler/device
redistributables are not assumed installed. The leak gate checks names and streamed text/UTF-16/binary strings for
build-tool markers and absolute author paths, plus exact declared membership and content hashes. Findings name the
staged path and reason; no target/output write occurs on gate failure. The host image `runtime/app-host.exe` and plugin DLLs have no
branding exception: Build applies the same marker rule as source export. Plugins are `app_*.dll` exporting
`app_plugin_query` and `app_*_create`; the host loads no other prefix or export names, and an `xrb_*` DLL or export
fails the gate. Author-path detection uses printable binary-string context,
not incidental drive-prefix bytes or bare `file://` protocol constants; named pipes are operating-system endpoints, not
machine-local source files. Generated text regex character classes containing only Unicode escapes, dashes, periods and
digits are not treated as UNC paths when the candidate lies between `[` or `-` and `]` and contains at least three
Unicode escapes; their occurrences remain in the v1 supplier-review inventory. Actual paths remain blocking.

The exact pinned public `libcef.dll` and `dxil.dll` hashes in `REVIEWED_RUNTIME_PATH_HASHES` retain reviewed upstream
filesystem/build constants. A separate built-in review covers exact upstream path-finding counts and digests in five
pinned Voice Assistant model/runtime files, only at their exact `app/voice-assets/` package destinations and with their
exact hashes. Replacement bytes, other destinations and source exports receive the ordinary checks. These reviews do not
waive branding, credential or protected-author-root checks, or permit author paths in app code, maps or other model data.
Rebuild the host after this change: deterministic source-path mapping for the host/CEF wrapper and a relative PE PDB
reference remove local checkout/cache paths without deleting field-debug symbols from the user build store. The manual/
nightly native lane packages the actual compiled host, CEF resources and bundled synthetic provider, without launching
an app or device; ordinary PR CI does not substitute synthetic fixtures for that native package check.
App-file branding under `app/` is **blocking**, including filenames, text and binary strings. Shipped apps use the
standalone `@app/runtime`; the real built Launcher packages with zero branding warnings. Authored bundles are never
scrubbed. Completeness, author paths in any file, undeclared/changed files and non-app build-tool markers remain
blocking. The native fixture accepts `XRB_TEST_PACKAGE_APP` to package a real built app and requires zero branding warnings.
Package and preview deployment stamping use neutral `__APP_HAND_*` globals. Deprecated core SDK aliases adapt legacy globals.
Only known generated favicon/card/description tags are translated to `app-icon.png`, `app-card` and `data-app-*` on the
copy; authored bundles remain checked under the explicit policy above.
Source/browser previews use neutral launch keys and generated metadata. Publishers expose `.app-publications.json` alongside the historical inventory endpoint; existing release storage and history stay unchanged.

Targets retain `name`, `target`, `validate`, `build` and optional setup hooks. New targets declare
`needs: {built:true, source?:true}` and receive `{built, source?, project, out, log, tools?}`. Both input trees contain
only frozen `{root,files,fingerprint}` snapshots, never plugin source/dependency roots. Source is prepared by the
same producer as source export. Async-local guards protect both trees, refuse original workspace reads, input writes,
linked escapes, unknown descriptors and arbitrary subprocesses, even if caught by target code. New targets write
only under `out`; the one-release previous-contract shim retains staged legacy paths and `workDir`, with a warning.
Both fingerprints are checked after preparation and on success or failure. Desktop formats only its supplied inventory;
its direct compatibility API also enters the pipeline, never using compiled-in development dependency paths.

The fixed archive capability accepts checked paths, not commands. Optional trusted `prepare` hooks can bind reviewed,
zero-argument external-tool operations with explicit read resources and exact lock-file grants. Only those operations
may start native tools; they do not grant ordinary build code subprocess or machine-file access. The bundled headset
operation embeds the shared staged source into generated assets before signing and, for Embedded, also includes the
verified built app; published packages open the published page instead. It does not read plugin folders or include files. See the [target and capability contract](packager-setup.md#pipeline-target-contract).
Preparation/tool libraries/native processes are trusted installed code, not a hostile-code or OS filesystem sandbox;
reviewed operations must bind commands, output paths and credentials, preserve user state and never activate devices
implicitly.

The generated host configuration includes only selected providers; unselected plugin configuration is omitted. Raw host
arguments, recording state, sensitive configuration keys and machine-local paths are refused. Legitimate settings that
need private/machine-local resources must stay user-owned rather than be embedded into a portable package.

Staging reserves a new generation; existing caller folders are never recursively deleted. Copies are exclusive, regular
files, with input/output digests checked before/after copying. Staging membership/bytes are checked again around archive
creation. Completed ZIPs are atomically/exclusively published through a same-filesystem link, then the builder's temporary
link is removed; existing versions are not overwritten. Unsupported filesystems fail rather than publish partially. Failed
staging generations remain for review. No automatic package-cache reclamation is performed. Operational staging is
implemented; actual promoted adapters and full product/license/distribution acceptance remain separate.

Local acceptance creates/extracts a real public-core desktop ZIP and probes the extracted host's built-in providers without
activating a device. This does not claim production app display/hardware or redistribution/license acceptance.

## Hand skeleton correction declarations

Plugins may declare a separate `handCorrection` built runtime module. The [correction contract](hand-correction-plugins.md)
covers passive owner-qualified discovery, bounded settings, checked static dependency closure and immutable capture
validation. This declaration-only foundation does not activate correction, add settings UI or change provider/mesh behavior.

## Hand skeleton provider declarations

An input plugin can declare up to eight `handProviders` in `xrb-plugin.json`:

```json
{ "handProviders": [{ "version": 1, "id": "tracker", "transport": "native", "runtimeName": "tracker", "purpose": "tracked" }] }
```

IDs and runtime names are distinct bounded lowercase names; purpose is `tracked`, `synthetic` or `replay`,
with an optional label (otherwise the plugin title). A native declaration must resolve to that selected owner's
validated input binary. It reuses the existing 21-point panel-metre `XrbInputApi`/`XrbHandFrame` contract,
including optional native gestures; no ABI or recording format changes. Undeclared validated native inputs
receive equivalent descriptors, so metadata-only updates can ship independently. Their existing native IDs are
preserved exactly (including capitals, underscores and dots, up to the native query's 128-character bound) in
profiles and package selections; new authored declaration IDs retain their stricter lowercase metadata schema. Core WebXR, simulated and
replay sources use the same registry. Source identity is owner-qualified, never a label or discovery order.
Discovery is metadata-only and never calls input creation/start. A declaration without a valid owned binary
remains unavailable rather than borrowing another plugin's provider. Availability and native-name conflicts use
only enabled selected plugins; optional all-plugin probes describe disabled rows but cannot invalidate an enabled
source. The Hands picker, Input dropdown, plugin manager and runtime settings use that same usable set.

### Global Hands selection

`<selected-workspace>/config/hands/profile.json` is Hands-owned user state, shared by all project repositories
using that integration workspace. `GET /api/hands` is read-only; `PUT /api/hands` requires the profile `revision`,
`registryRevision` and `provider: {owner,id}` (or explicit null). Writes are bounded, revision-checked, locked and atomic;
invalid/linked/foreign state is preserved and reported. Unknown fields survive. Source changes affect the next
launch, not an existing app's acquisition. With no record, exactly one installed enabled real source compatible
with the execution context is displayed as the initial selection and pinned on explicit launch/save. Zero or
several real sources require a choice; synthetic/replay sources never become automatic defaults. Once saved,
a missing/failed source stays selected and unavailable, never replaced. Installed does not mean a device is
connected: idle providers are not started, and replay still requires a configured recording. The picker is not
a live viewer; offsets, skeleton size/appearance and the live laboratory are subsequent changes. Browser preview
documents use effective personal run inputs and a token/session/project-bound policy snapshot for an active run;
later source/settings changes do not rewrite that launch decision. Local Launcher hand-offs validate native
context against this panel, retain the running host's captured policy through nested launch/return and dev
navigation, and still suppress input for destinations without Hand. A bare native query hint does not change
ordinary browser resolution. Publication always resolves in the browser
context, independently of the app's selected desktop/headset package target. New combined
workspace templates ignore `config/hands/`; existing workspace ignore files are not rewritten automatically.

Application `inputs` contain only `mouse`, `keyboard` and `hand`. Every historical concrete hand-provider
name (including unknown names or several sources) reads as one Hand and launches the global source; there
is no per-app source assignment or adoption phase. Discovery/run do not rewrite manifests. The next settings
Save canonicalizes inputs and saved platform input choices, removes singular `input`, and retains all
`plugins.<provider>` configuration. Those settings still reach that provider when it is globally selected.
Embedded personal run records and working manifests follow the same logical-input rules; installed sources
remain immutable. Reverting to an older core after a settings Save may require restoring the old manifest's
concrete input from version control; old per-app provider parity is intentionally not retained.

## Native builds and providers

### Host cache and runtime selection

Managed host rebuilds use `<workspace>/build/native/h-<canonical-core-key>/b` for CMake output and publish an exclusive
`r-<generation>/` runtime snapshot after success. Host source, headers and pinned dependencies are read from the selected
core; no generated file is written into its host source/build tree. Native runs, provider queries, icon jobs, packages and
`pnpm host --tests` consume the same resolved runtime. A full build then builds selected plugins; core-only does not inspect
optional plugin metadata. Existing source-local developer builds remain usable before a local host rebuild exists.

The host receipt binds core/source identity, source/dependency-lock membership/stamps and the published runtime's file
membership/stamps. Deleting an older source marks a successful build stale; missing, modified, linked or foreign runtime
state blocks activation. These checks are not cryptographic signatures or a sandbox for arbitrary build code. Once cache
state exists, missing/building/failed receipts do not silently fall back to product binaries. Rebuild successfully to recover.
Changing source during compilation prevents successful publication. Working trees and receipt/runtime paths reject links
and hard-linked writable files; a user cache cannot be created in core source/dependency directories.

Published snapshots are never overwritten by a later rebuild, so consumers already handed a runtime path retain stable
files even when a separate CLI rebuild starts. Old snapshots, incomplete copies and CMake reset folders remain for inspection;
automatic cache reclamation is not implemented. Exclusive cross-process builder locks live above the CMake tree, record the
writer PID/start time, survive tree resets and require verifying that the writer stopped before manual stale-lock recovery.
Panel-managed rebuilds still refuse overlapping native launches and package/icon jobs. Product-side legacy plugin folders
remain untouched; cached legacy plugin folders are preserved outside the published runtime rather than activated.

Direct developer CMake commands and the low-level `hostPaths`/`hostFreshness` helpers retain their source-local meaning.
Standalone app-icon tooling accepts `--runtime` for an explicit runtime; the panel passes the resolved path automatically.
These developer defaults are not the installed-product rebuild path. Neutral adapter staging is implemented; complete
promoted-product installation/distribution/license and device acceptance remain pending.

### Plugin outputs and provider probes

Native plans include only enabled, unambiguous plugins by default. The rebuild CLI supports `--core-only` to skip all
optional plugins, `--plugins-only` to leave the host/product tree untouched, and `--include-disabled` for an explicit
rebuild of disabled plugins. Core-only and plugins-only are mutually exclusive.

Workspace plugins retain their source-local `build/`, `runtime/build/` and `bin/` paths. Embedded plugin output uses
`<workspace>/build/native/b-<core-and-source-key>/`: `b/` and `r/` are short CMake build directories, `bin/` is runtime
output. Compact paths avoid MSBuild compiler-check path-length failures. Workspace plugin state uses a separate
`build/native/w-<source-key>/` slot so CMake cache resets cannot move its lock or build receipt.

The receipt binds output to the canonical core and plugin source. During a rebuild, or after failure, partial binaries
are unavailable. A failed/mismatched cache does not silently fall back to packaged output; rebuild successfully to
recover. Before any local rebuild exists, an embedded plugin may use its packaged `bin/`. Existing build locks are
not automatically deleted: verify that the previous process stopped before recovering a stale lock. Output trees
and their parents reject links/junctions. Source freshness and runtime/package paths use the selected artifacts.
Panel-managed native rebuilds cannot overlap package/icon jobs or a starting/running native app.

The panel probes the core and each selected native binary root independently. It rejects reserved built-in names,
duplicate role/name claims, cross-root package-name collisions, rejected DLLs and paths outside their owning root.
Only validated roots are passed to the host; invalid plugins do not silently win by scan order. Query caches include
binary tree membership, not only the newest timestamp. Legacy output next to the selected host blocks managed discovery;
a managed core rebuild publishes a clean cached runtime without deleting product-side files. The standalone host CLI's own search policy is unchanged.

`test/native-build.fixture.ts` in the control-panel package is an explicitly run Windows compiler smoke test, separate
from the fast test glob. It builds a synthetic cached host and plugins from both origins against synthetic SDK/dependency headers;
it requires no private source, runtime download, native device or production configuration.
