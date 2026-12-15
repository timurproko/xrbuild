## Why

This change collects the control panel fixes found while developing a new app on top of an existing one. Each fix
is one numbered item below and one task group in `tasks.md`; later fixes are appended as new items to this change.

### 1. Duplicate a project

Starting a new app from an existing one today means copying its folder by hand and then hunting down every field
that must differ per app: the manifest name, the package name, the station package ID, the publication route.
A missed one makes two apps collide when packaged or published. Embedded (bundled) apps can only be copied through
an internal endpoint that drops most settings and always lands in Unsorted.

### 2. A created project shows at once

After New project or Duplicate, the new project was selected while its detail pane and run header stayed blank until
the full project reload finished: the page selected an id it did not hold yet and waited for every project's
description. The dialog gave no sign of progress while the server created the copy.

### 3. The 2D/3D switch says what it does

The Run view's switch labelled 2D, next to Fullscreen, did not say what it switches or what its off position means.

### 4. Mouse buttons are app input

A right click over a running app opened the browser's context menu, and any mouse button pressed UI targets like the
left one; apps had no way to react to the right or middle button.

### 5. Switch side labels stay subordinate and the switch keeps its look

The side labels read as big and bold as the field title, and the mirrored Camera switch showed a grey track with its
thumb on the right while Fullscreen, on, showed the accent track.

### 6. Per-app rendering quality

Every app rendered with one fixed quality: the browser's multisampling in a 2D view and none side by side, at one pixel
per view pixel. Apps could not choose anti-aliasing or supersampling.

### 7. Rebuild brings the current runtime into workspace apps

A workspace app carries its own copy of the core runtime (`runtime/`) and of the component libraries it uses
(`libraries/<name>/`). Rebuild compiled that copy as it was, so runtime fixes never reached apps made by Copy or Duplicate.

### 12. Rebuild brings out-of-date apps up to date

- After the host steps, Rebuild and Rebuild all run each workspace app's own Rebuild when its core copies differ from
  this core, an install is unfinished or its build output is not current; current apps are skipped with a log line.
- One app's failure does not stop the others; the log ends with a summary and the dialog names the failed apps.
- `GET /api/host` lists `appsNeedRebuild` (read in the background, at most once a minute), shown by the Rebuild indicator.

### 8. Hands stay over the scene

Fingers were cut by app geometry: the hands' depth clear did nothing after an app object drawn with `depthWrite: false`,
because WebGL skips a depth clear while depth writes are masked off and three.js does not unmask them.

### 9. Live Render settings

The Render settings were locked during a run and applied from the next one, so their cost could not be watched in the
header's fps while the app ran.

### 10. A standard content card

Apps need a reusable content card, and the kit's glass panes desaturated the colour behind them, so an app overrode
the Board material to keep its tint.

### 15. App assets

Apps kept models and textures in `public/` or beside their sources, each loading them its own way, and a URL that
worked in the dev server could break in a package.

## What Changes

### 1. Duplicate a project

- The project row menu gains **Duplicate**. It asks for the new project's name with the same field, hint,
  validation and "already exists" feedback as **New project**, then selects the new project.
- A new `POST /api/projects/<id>/duplicate` route copies a live workspace or embedded app into the selected
  project workspace, as a new project in the source's section (Unsorted when it has none), with its own folder.
- The copy keeps the app's sources and settings but gets its own identity: manifest name, `package.json` name,
  the platform package title and ID (re-derived where the packager declares a title-to-ID rule, otherwise cleared
  for the user to fill in), and no packaging history or publication route.
- Build output, dependency folders, caches, logs, recordings, environment files and signing identities are not
  copied.
- Duplication is refused while the source app is running, has an active job or an update runs, and follows the
  existing writable-path and editable-project checks. Archived and broken projects are not offered.

### 2. A created project shows at once

- The New project and Duplicate dialog buttons show a spinner and "Creating…" / "Duplicating…" while the server works.
- The page adds the project the server's answer already describes to its list and section, selects it and draws the
  detail pane and run header at once; the full reload runs in the background.

### 3. The 2D/3D switch says what it does

- The shared design-system switch gains optional side labels (`switchWithSides`): the off position named on the left,
  the on position on the right, and a mirrored variant whose on position reads first.
  It is documented in DESIGN-SYSTEM.md and shown in the gallery's Components case.
- Run switch declarations may declare `onLabel`, `sides` and (item 24) `inverted`. Desktop and Browser label the switch
  **Perspective camera**, a plain switch on in 3D; the stored `flat` value, its preference and the 2D/3D run chips are unchanged.

### 4. Mouse buttons are app input

- The runtime keeps the context menu off the app page in browser, desktop and 3D display runs.
- Interaction targets answer the left button only. `runtime.onMouseButton` reports each button press and release by
  name (left, middle, right, back, forward), chords included, with canvas position and pick ray.

### 5. Switch side labels stay subordinate and the switch keeps its look

- Side labels are small, regular-weight muted text in one fixed style; the switch alone shows the state.
- A mirrored switch looks exactly like the standard one in every state: thumb right shows the accent track.

### 6. Per-app rendering quality

- Settings > Render (not for Headset apps): Anti-aliasing (Auto, Off, MSAA 2x/4x/8x, FXAA, SMAA) and Render scale
  (50-200%), stored as `rendering` in `app.json` only when not the defaults.
- Runs carry them as launch parameters; packages, publications and the built preview page stamp `__APP_RENDERING__`.
- The runtime applies them per eye (multisampled target or filter pass, pixel ratio) and reports `runtime.rendering`.

### 7. Rebuild brings the current runtime into workspace apps

- Rebuild of a workspace app refreshes its unedited `runtime/` and `libraries/<name>/` copies from this core, logs
  what changed, records what it wrote in `.app-core-copies.json`, then installs and builds.
- A copy with the app's own changes is refused, naming the files; the row menu's Replace with core runtime discards them.

### 11. Rebuild always brings the latest core into the app

- The row menu's Replace with core runtime is removed. Rebuild refreshes every copy that differs from the core.
- A copy with the app's own edits is still replaced, after the old folder is moved to `<copy>.backup-YYYYMMDD-HHMMSS`
  beside it; the Rebuild log names the edited files and the backup. Builds, installs, Duplicate and packages skip it.

### 8. Hands stay over the scene

- The hands' depth clear enables depth writes first, so hands are drawn over the scene in every eye and pass.
- Apps may opt into scene occlusion with `handsOverScene: false` or `handsObject.overScene = false`.

### 9. Live Render settings

- The Render tab (renamed from Rendering) stays editable during a run; each change is saved at once and the running app
  reads it from `/api/app-rendering` within about a second, re-applying render scale and each eye's passes.

### 10. A standard content card

- The UI Kit adds `GlassCard` (title, wrapped body, actions), its React wrapper and showcase. Labels gain tracking and uppercase.
- The Board and Dialog glass keep the background's colour under their tint (no rim desaturation).
- The instruction bar, animated gesture and progress feedback move to the app, not the shared kit.

### 15. App assets

- Apps keep their files in a root `assets/` folder: `appAssets()` serves and ships it, `assetUrl()` resolves it the same
  in dev, build and packages, and the panel ships it for older Vite configs.

### 29. Dev server follows changes to shared core code

Workspace apps currently keep running old runtime, UI Kit and component library code until Rebuild refreshes their
copies. With Dev server on, the panel will serve those dependencies from its own checkout and reload the app when
an imported file changes. Turning Dev server off returns to the saved copies. No app edits or new setting are needed.

### 30. The scene mouse cursor stays on top

Draw every scene mouse style after UI and tracked hands in each eye. Use the hovered surface for stereo depth so
raised panels do not appear in front of the pointer.

### 32. Visible, editable project sections

Show new and previously saved empty sections as drop targets in Active. Reveal an existing section on a repeated
name and let people rename headings in place with the same controls as preset names.

### 33. Compact project section headings

Restore the original section typography and spacing. Fit the rename field to the heading, not the heading to the preset field.

### 34. Card-width section rename

Align the rename field with the project cards, balance the space around the name and actions, and hide the rename hint while editing.

### 35. A project dropped into a section stays there

A second drop made while the first was still being saved went back to its old section: it was sent with the layout
revision the first save had just replaced, so the server refused it. Save section changes one after another, show a
refused move as a notice that says why, and refuse to move a folder that is an active delivery live folder.

### 36. A shorter Perspective label

Shorten item 24's switch label to **Perspective** and explain the two camera projections in its tooltip.

### 37. Shared inline rename controls

Use the preset editor's check and cross spacing for section names too, keeping the section text and cards in place.

## Capabilities

### New Capabilities

### Modified Capabilities

- `control-panel`: (1) adds duplicating a project from the project row menu; (2) shows a created project at once; (3, 24, 36) names the camera switch Perspective and explains it on hover; (6) adds per-app Rendering settings; (7) Rebuild refreshes a workspace app's core copies; (9) Render settings apply live during a run; (12) Rebuild brings out-of-date workspace apps up to date; (29) workspace dev runs follow shared core sources without updating the copies.
- `app-runtime`: (4) reports mouse buttons to apps and suppresses the context menu; (6) applies per-app rendering settings; (8) keeps hands over the scene unless the app opts out; (9) re-applies them live; (15) serves and ships an app's `assets/` folder and resolves its URLs; (30) draws the mouse cursor last.
- `ui-kit-themes`: (10) adds the glass card; glass panes keep the background's colour and offer configurable frost.

## Impact

- Item 1: `packages/control-panel/src/` (new duplicate module, server route), `packages/control-panel/ui/` (menu entry and
  dialog), control-panel tests. No manifest schema, plugin API or packager contract change.
