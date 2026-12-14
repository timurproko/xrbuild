## Context

One section per fix item, numbered as in the proposal. Later items append their own Context, Decisions and Risks.

# 1. Duplicate a project

Projects live in `projects/<section>/<folder>/` of the selected project workspace; folder names are unique across
sections and double as the project id and `package.json` name. Embedded apps live under `embedded/projects/` (or
their user-owned working copy) and appear in the same sections, merged case-insensitively. `copyBundledProject`
already copies an embedded app safely (contained paths, no links, exclusive writes, portable `@app/runtime` and
workspace libraries), but keeps only an allowlist of manifest fields and always writes to Unsorted.

## Goals / Non-Goals

**Goals:** one Duplicate action for workspace and embedded apps; a full copy of sources and settings; per-app
identities that cannot collide; no build output, caches or secrets in the copy; the same refusal rules as other
project mutations.

**Non-Goals:** duplicating archived or broken projects; copying per-user run settings, packages, releases or
publications; changing the existing `/copy` route's behaviour.

## Decisions

1. **Route.** `POST /api/projects/<id>/duplicate` with `{ folder, name }`, answering 201 with the new project's
   description. The UI derives `folder` from the name exactly like New project (lower case, spaces to dashes).
   Errors: 400 for an invalid folder or name, 409 for a taken folder (message contains "already exists"), an
   archived/broken source, or a busy source.
2. **Busy rule.** `panel.assertProjectIdle(source)` (running, active job for the project, update job, launch or
   settings preparation), like Copy and other project writes. The destination is new, so no other run conflicts.
3. **Destination.** `projects/<section>/<folder>/` of the selected project workspace, where `<section>` is the
   source's section folder name, or `unsorted` for none. Every write passes `assertWritablePath(core, projects, …)`;
   a workspace source must pass `assertEditableProject`, an embedded working copy is validated the way Copy does.
   The destination folder is reserved exclusively (an existing one is never replaced) and the manifest is written
   last, so the project appears only when complete; a failed duplicate removes the folder it reserved.
4. **What is copied.** Every authored file, using the contained, link-free traversal. Duplicate has its own skip
   rule, leaving Copy's broader portability policy unchanged: dependency and cache folders at any depth
   (`node_modules`, `.git`, `.cache`, `.vite`, `.xrb`, `.artifacts`), generated folders at the app root (`build`,
   `builds`, `coverage`, `recordings`, `logs`, and `dist` for build-backed apps), the declared output folder (`entry`) of
   an app with a build script, `.env*`, `*.log` and key/certificate files, `privateSigningPath` matches and the
   recorded-hands file. Authored `config/`, `third_party/`, archives and lock files are kept; an app without a build
   script keeps its entry content. Skipped folders are never entered, so package-manager junctions inside them do not
   matter; any other symbolic link or junction refuses the duplicate. Hard-linked files of a workspace source are read
   and written as new files. Embedded sources keep Copy's portable dependency rewriting and unlinked-only rule.
5. **Identity.** The whole manifest is kept, then: `name` = the new display name; `publication` and the
   recorded-hands file are removed. A platform identity section is the selected platform's, any section whose packager
   declares identity fields, or one with packaging history. In it `lastPackaged` and `version` are removed, `title`
   becomes the new name, and `id` and other fixed fields are re-derived with the packager's title-to-ID rule or removed
   when there is none. Without packager metadata (packager not loaded) the ID is removed, never kept. A re-derived ID
   that any app (archived included) already uses for that platform gets a numeric suffix (`_2`, `-2` for file-name IDs).
   `package.json` `name` = the folder. The manifest is validated before anything is written.
6. **UI.** `Duplicate` (exactly that label) sits after Rename in the row menu, hidden for archived projects and broken manifests. It uses
   `ask()` with title "Duplicate project", the New project field and hint, a prefilled `<name> copy`, and maps 409
   "already exists" to "A project with this name already exists." On success it selects the new project.

## Risks / Trade-offs

- A packager without a title-to-ID rule leaves the ID empty: the copy cannot be packaged until the user sets one.
  That is deliberate; keeping the old ID would silently collide.
- Embedded apps with private plugin settings: those settings are kept in the manifest as they are for a Copy's
  source; only identity fields change.

# 2. A created project shows at once

## Context

`newProject` and `duplicateProject` set `state.selected` to the new id and then awaited `GET /api/projects`, which
describes every project (outputs, packages, publications). Any render before that answer (the `projects-changed`
event, a run update) found no selected project and drew an empty detail pane and run header.

## Decisions

1. **Root cause.** The create answer is already the new project's full description. `showCreatedProject` puts it into
   `state.projects`, into its layout section (adding the section locally when the layout does not list it yet), selects
   it and calls the list, detail and run renderers synchronously. `loadWorkspace` and `loadProjects` then run in the
   background and replace it with the server's view.
2. **Progress.** `ask()` gains `busyLabel`: while `validate` runs, the OK button shows that label with a spinner and
   `aria-busy`, and is restored afterwards. New project uses "Creating…", Duplicate "Duplicating…".

## Risks / Trade-offs

- Until the background reload finishes, the list order inside the section is the local append order; the reload then
  applies the saved layout.

# 3. The 2D/3D switch says what it does

## Decisions

1. **Component level.** `switchWithSides(inputHtml, { off, on, reversed })` in `design-system.js` wraps a switch input
   with `xrb-switch-side` labels (`aria-hidden`; the input carries an accessible description) in one
   fixed muted style (item 5). `reversed` mirrors the input with `scaleX(-1)` and puts the on label first, so the thumb
   sits beside its label without inverting the value.
2. **Declaration.** A switch may declare `onLabel` (its chip while on; else its label) and `sides` (`on-left` or
   `on-right`, needing both labels). Desktop and Browser's `flat` switch becomes `label: 'Camera', onLabel: '2D',
   offLabel: '3D', sides: 'on-left'`: checked still means 2D, preferences and records are unchanged, and chips still
   read 2D or 3D. The Run fields and Run dialog share `runSwitch`, which uses the component when `sides` is declared.

## Risks / Trade-offs

- With 2D on the left, the switch is mirrored: checked is 2D with the thumb on the left. Since item 5 the track colour
  follows the thumb as on a standard switch (right is the accent track), so 3D shows the accent track.

# 4. Mouse buttons are app input

## Decisions

1. **Context menu.** `Runtime` adds a `contextmenu` listener that calls `preventDefault` on its canvas's document when
   created and removes it on `dispose`. It covers every run kind, since all of them load the app page; the panel's own
   pages create no runtime and are unaffected.
2. **Targets.** `Interactor.bindMouse` presses and releases targets on the primary button only (hand-derived pointers
   always count as primary). A primary release arriving as a chord move releases the target.
3. **App API.** `MouseButtonTracker` diffs each pointer event's `buttons` mask, so chorded presses (sent as moves) are
   reported. `Runtime.onMouseButton` emits `{ type, button, buttons, u, v, ray, event }` for real-mouse events that
   Mouse input accepts; cancel releases everything held. `mouseButtonsOf` and the event types are exported.
4. **Review fixes.** The interactor tracks the real mouse's primary button in moves too, so a chorded left press takes
   a target and a chorded release ends it; hand-derived pointers still press through pointerdown only. While an app
   button is held, the runtime hears `pointerup`/`pointercancel` on the document (capture phase), so a release off the
   canvas is reported. Touch and pen pointers keep their interaction route but report no mouse buttons.

## Risks / Trade-offs

- Workspace apps carry their own `runtime/` copy; they get the new behaviour once that copy is refreshed. Embedded apps
  get it through the run's runtime mirror or rebuild.

# 5. Switch side labels stay subordinate and the switch keeps its look

## Decisions

1. **Label style.** `.xrb-switch-side` is .72rem, weight 400, muted, in one fixed style: no rule changes it with the
   switch state (on, off or disabled).
2. **Mirrored look.** The reversed switch keeps `scaleX(-1)` and the stored value, and swaps its track colours so the
   thumb's side decides the look as on a standard switch: right is the accent track, left the grey one. Hover and the
   disabled fade are the standard rules. Camera on 3D therefore looks like Fullscreen on; on 2D like Fullscreen off.

# 6. Per-app rendering quality

## Decisions

1. **One shared model.** `rendering-settings.ts` in the runtime (pure) defines the choices, validation, resolution,
   launch parameters and the page stamp; the panel imports it, so both sides agree. `auto` and scale 1 are defaults and
   are never stored.
2. **Delivery to a run.** Launch parameters `app-aa` / `app-render-scale` (browser preview, native built and dev runs);
   `__APP_RENDERING__` in packages, publications and the panel's built preview page. Priority: launch, page, the app's
   `RuntimeOptions.rendering`. An explicit scale wins over the app's own `resolutionScale`; without one it still applies.
3. **Applying it.** The renderer context's multisampling is fixed at creation, so `rendererOptions()` keeps it only for
   `auto` (unchanged behaviour). Other modes draw each eye through an EffectComposer: RenderPass into a HalfFloat target
   (`samples` 2/4/8 for MSAA, WebGL2), OutputPass (tone mapping, colour space), then FXAA or SMAA, into that eye's
   viewport; render targets keep their own scissor, so the stereo scissor only bounds the final pass. Modules load lazily.
4. **Apps' own post-processing** read `runtime.rendering` (`samples`, `filter`, `renderScale`) and pass
   `rendering: { passes: false }`. Headset sessions are untouched (WebXR framebuffer).

## Risks / Trade-offs

- Offscreen passes cost a copy per eye and memory for two targets; `auto` stays the cheapest.
- Workspace apps carry their own `runtime/` copy; until it is refreshed they ignore the settings (no error).

# 7. Rebuild brings the current runtime into workspace apps

1. **Which copies.** From the app's `package.json`: `@app/runtime` at `file:./runtime` (core `packages/runtime`, the
   files `copyAppRuntime` writes) and each `file:./libraries/<name>` whose package name matches an embedded component
   library (its `src/` plus the declaration Copy and Duplicate write). Other `file:` dependencies are the app's own.
2. **Unedited or edited.** A copy equal to what this core writes is current. Otherwise it is unedited when it matches the
   hashes in `.app-core-copies.json` (written by the last refresh), or when every file is content the core's git history
   held there (blob ids, CRLF-normalised; `package.json` compared as rewritten). Anything else, or a link, is an edit.
3. **Refresh.** Every copy that differs is refreshed (item 11 removed the refusal and Replace with core runtime).
   Each copy is written as new files in a sibling folder and swapped in by rename, so nothing is written through a hard
   link; the old folder is removed, or, for an edited copy, kept as `<copy>.backup-YYYYMMDD-HHMMSS` (a `-2`… suffix when
   taken; its `node_modules` removed) and named in the log with the edited files. Installs (package-graph walk), Copy,
   Duplicate, embedded inputs and source payloads skip `*.backup-<stamp>` folders (`core-copy-backup.ts`). The record is replaced the same way. Changed dependency declarations unfreeze the
   lockfile for that install. Rebuild already reinstalls and clears the dev server's dependency cache.
4. **Scope.** Workspace apps only; bundled apps follow the core live. Dev runs do not refresh: Rebuild is the action.

## Risks / Trade-offs (7)

- Without git history (an installed core), an older copy with no record counts as edited and is backed up once.
- A record in the first format (`{ "runtime": { source, files } }`) is read as the record; the next refresh rewrites it.
- `pendingInstall` is written before the first copy is swapped and the record after each swap, so a failure partway
  (a copy in use) still installs, unfrozen if needed, on the next Rebuild.

# 10b. Kit text in the kit font

1. **Cause.** Labels draw their canvas text once. A canvas uses the face the page has loaded at that moment, and
   Chromium (also the CEF desktop host) loads Windows system fonts such as Segoe UI on demand. An app that draws kit
   text before any page text used the family can get a fallback face for good. The showcase's page text loads the
   family first, so it never showed the problem. The device itself was not observed: a second host cannot run beside
   the person's.
2. **Fix** (`kit-font.ts`). The first text in a family adds an invisible element using it at 400, 600 and 700. A probe
   is measured at intervals up to 5 s, at `document.fonts.ready` and on `loadingdone`. When the measurement changes,
   every live Label is redrawn (held weakly) and listeners wrap again (GlassCard body, GuideBar detail).
3. **Progress.** The channel is 3 mm with a 24% blue-grey track, so an empty or partial channel reads on the light pill.

# 13. Frost

1. **Cause.** three.js blurs transmitted light by `roughness * clamp(2 * ior - 2, 0, 1)` mip levels of the scene
   texture, and the panels used ior 1.2: 40% of their 0.75 roughness, about three mip levels, so shelves stayed sharp.
2. **Fix.** The panels use ior 1.5 (full roughness) with per-level roughness and transmission (`PANEL_FROST`): light
   0.38 / 0.99, regular 0.5 / 0.97, strong 0.66 / 0.94. Transmission below 1 lets a little more of the tint read behind
   text. Above about 0.6 roughness, the tint turns the panel into a flat grey slab, so 'strong' stops there.
3. **Choosing.** `withFrost` stores the level on the authored material (`userData.frost`, kept through cloning and theme
   changes). Without one, the recipe reads the kit default (`setDefaultFrost`). Only the glass theme reads it.

# 12. Rebuild brings out-of-date apps up to date

1. **Which apps.** Live workspace apps with a valid manifest and a build script; bundled apps and embedded working
   copies follow the core and are prepared by Run and Build. Static apps are skipped with a line.
2. **Out of date** (`appRebuildReasons`): a present core copy not byte-equal to what this core writes, a pending install
   in `.app-core-copies.json` (`coreCopiesOutOfDate`, no history walk), or a build receipt that is missing or no longer
   matches the manifest time or output digest. Edited copies count: the app's Rebuild backs them up (item 11).
3. **Job.** The host-rebuild job's work runs the apps step after preparation, so plain Rebuild and Rebuild all both do
   it: the indicator says apps need it, so the action that clears it must rebuild them. Each app's lines carry its name;
   the per-app steps are the app's Rebuild (refresh copies, install unfrozen if needed, rebuild output, finish install).
   A failure is caught per app; cancellation stops the job. The result carries `apps: { rebuilt, current, failed }`.
4. **Indicator.** `GET /api/host` answers `appsNeedRebuild` from a background read at most once a minute, skipped while a
   job runs and invalidated after a Rebuild, so the 30-second status poll never waits on hashing.

## Risks / Trade-offs (12)

- A source edit without a new build is not detected (receipts track settings and output, not sources); Rebuild of the
  app itself still rebuilds it. An app whose build keeps failing keeps the indicator on until it is fixed.

# 9. Live Render settings

1. **Channel.** As for the cursor: the run polls `GET /api/app-rendering` in its launch scope (preview token or native run
   id, 404 once the run ends); `PUT /projects/<id>/app-rendering` saves `rendering` during the run (bundled apps refused).
   The GET answers only saved fields; the run resolves an absent one to the app's own defaults (its `rendering` option,
   then `resolutionScale`), so an untouched app is never changed and a reset returns to those defaults.
2. **Applying.** `runtime.setRendering()` sets the view's pixel ratio and resizes the canvas, and rebuilds each eye's
   passes when samples or filter change; a generation counter discards a slower earlier build. Listeners are told.
3. **Context multisampling** cannot change after creation: Auto chosen live on a context without it uses 4x passes
   until the next run (reported as `samples: 4`); Off chosen live on a context with it draws each eye through an
   unsampled target (RenderPass + OutputPass), so Off really has no anti-aliasing. No renderer or context is recreated.

# 8. Hands stay over the scene

1. **Cause.** The hands' pass begins with a depth clear (an empty mesh at `HANDS_RENDER_ORDER` calling `clearDepth()`).
   `gl.clear(DEPTH_BUFFER_BIT)` honours the depth write mask, and three.js leaves it as the previous material set it, so
   after an app's transparent `depthWrite: false` object the clear did nothing and the scene depth clipped the fingers.
2. **Fix.** `clearDepthForHands()` calls `state.buffers.depth.setMask(true)` before `clearDepth()`. The clear binds to
   the current target and scissor, so it is per eye in stereo and inside the Render passes' targets.
3. **Opt-out.** `RuntimeOptions.handsOverScene: false` / `handsObject.overScene = false` hides the clear mesh, so hands
   depth-test against the scene. Not a panel setting: it is the app's design choice, not a viewer's display choice.
4. **Overlay order.** Three sorts transparent groups before individual meshes. Reserve the final group for both the
   skeleton and its nested skin, so UI overlays finish before the hand's own depth clear in each eye. When a headset
   draws a separate uncropped ray or controller pass, defer the hand until that pass finishes, retaining scene lighting.

# 10. Guide bar, glass card and glass colour

1. **Bar (redrawn after review, matching the Ascendis prototype's PRESS START bar).** A 24 x 4 cm pill, lifted 2 cm,
   painted as one canvas texture: a white-to-cool-blue gradient, a bright inner highlight at the top, a 0.4 mm edge and a
   soft drop shadow on its own plane behind it. The glass is opaque where drawn and writes depth (its corners are
   discarded), so nothing behind it bleeds into the text. Eyebrow 5.8 mm, 700, tracked 0.16 em, the accent darkened for
   contrast; line 9.5 mm, 600, dark ink. The round Next button (29 mm) is a flat accent disc; colours mix in sRGB.
   Gesture icons are Lucide icons (Pointer, Hand, HandGrab, Rotate3d, Minimize2).
2. **Progress** is a 2.6 mm accent channel just inside the lower edge under the text, its fill eased from the left.
3. **Themes.** The bar keeps its bright look in every theme and takes the theme's accent. GlassCard is drawn on the
   Board's own surface (the `board` role, radius 14 mm, depth 6 mm) with a bold 15.5 mm title and a regular 9.5 mm body
   at 1.42 leading, so a card next to a Board reads as one family. The design rules live in the UI Kit README.
4. **Glass colour.** The Board and Dialog rim no longer desaturates the transmitted light (saturation 1), so the authored
   tint and the background's colours show through; blur is unchanged.
5. **Review 4 of item 7.** With a record, only the record decides whether a copy is unedited; history matching compares
   whole versions of each folder, path by path, and counts deleted files as edits. A pending install is stored in the
   record until Rebuild's install succeeds, so an interrupted install is repeated unfrozen.

# 14. Guide bar on the Board's glass

1. **One glass language.** The bar's pane is a rounded slab styled with the theme's `board` role and the kit frost, so
   in every theme it is the Board's material; text uses the theme ink and the eyebrow a light tint of the accent, which
   reads on dark or light glass. The earlier opaque pill is gone.
2. **Controls.** Next and the chevron are the kit's round Buttons (input, press feedback, theme), which also keeps the
   showcase's count of 20 controls. The base Control's hidden title and status are captured with the bar's visuals, so
   they are released exactly once.
3. **Form.** The eyebrow is optional; without it the sentence sits on the axis. The width grows with the content
   (default minimum 24 cm, growth limit 60 cm); only text beyond the available width at the limit scales down.
4. **Progress.** `guide-progress.ts` holds three meters with one contract: a soft muted track, an accent fill eased
   toward the value with a lighter top, a glowing head while it advances and a finish (a flash toward white that
   settles brighter, a check in the icon slot, the `on` sound, `complete` once). The edge capsule (3.6 mm, round ends,
   centred in the bar with equal margins, clear of the buttons) is the default: it reads at a glance and keeps the icon and text
   untouched. The ring suits short bars; the wash competes with the text, so it stays an option.

# 15. App assets

1. **One URL.** `assetUrl('models/x.glb')` is `assets/models/x.glb` against the page. The dev server serves the app at
   its root and the build is served from its `dist/`, so one relative URL holds in dev, app-host and packages.
2. **Vite.** `appAssets()` adds dev middleware ahead of Vite's own (so the SPA fallback never answers a model) and emits
   each file in `generateBundle` as `assets/<path>`, beside the hashed chunks; a clash stops the build. Notes (`.md`)
   and hidden files stay out, so a package never fails on them. It is plain `.mjs` because Vite loads configs in Node.
3. **Older apps.** Their configs are theirs, so the panel does not rewrite them; after the build it copies what is
   missing and logs a line asking for the plugin. `public/` keeps Vite's behaviour.
4. **Not covered.** Apps that live outside this repository adopt `appAssets()` in their own Vite config.

# 16. Gesture hand

1. **The model is the app's.** The repository is public and no hand model with a licence for it exists, so the kit
   ships none: an app sets `setGestureHandModel(url, { clips, loops, views })`, and tests use a primitive rig made in
   the test. Without a model, or on a failed load, the line icon stays.
2. **Look.** One `ShaderMaterial` per hand with three's skinning chunks: Fresnel rim mixed toward a light accent,
   additive, two-sided, no depth writes; the forearm fade runs along the wrist-to-forearm axis in bind space, so any rig
   fades without a gradient texture. Fragments outside the lens radius are discarded. A dark lens keeps it readable on
   light glass.
3. **Motion.** Clip time is driven by hand (`loopTime`: repeat or back and forth, a short hold at each end) so the
   crossfade and the holds are exact; the wrist is damped toward its middle-pose position, keeping the hand in the
   lens. The fit and the damping centre come from each gesture's middle pose on the skinned vertices.
4. **Cost.** GLTFLoader, the meshopt decoder and SkeletonUtils load on first use; each hand is a skeleton clone that
   shares the cached geometry; it updates once per frame and only while it shows.

# 17. Guide bar meter centred (item 17)

1. **Symmetric.** The edge capsule is centred in the bar: its half width is the room up to the controls (less a 2 mm gap),
   or to the round ends without controls, so the margins under the content are equal on both sides.

# 18. "Condensed" kit text in Ascendis captures (item 18)

1. **Finding.** An app copy built from the template in `.artifacts/` draws Segoe UI at its normal width in a browser.
   With a stereo host emulated (960 px eyes on a 16:9 panel) the frame packs each eye at half width, so every object
   (card, pill buttons, bar, logo, text) is drawn at half width; stretched back, as the 3D display shows it, the text is
   the regular face, identical to the mono render. The Ascendis captures are such raw side-by-side frames.
2. **Decision.** No change to font loading: the kit already redraws text once the face arrives (#14). Judge type from
   the stretched eye or the device, not the packed frame.

# 19. Guide bar and gesture hand polish (item 19)

1. **Light tone.** In glass themes the bar defaults to a pale frosted tint (`GUIDE_LIGHT_TONE`) with less transmission,
   so it reads light over the dark intro as the welcome card does over the lab; ink, eyebrow, track and hand follow.
   `tone: 'dark'` keeps the clear glass. Applied after each theme commit (`refreshTheme`), so theme switches keep it.
2. **Meter.** No head or glow; a tonal gradient with a faint top highlight; a gentle whole-fill brightening at 100%;
   raised to 6.4 mm from the lower edge with the text block lifted to balance. Text is a little smaller (8.8 / 5.4 mm).
3. **Silence.** Completion plays no kit sound unless `completeSound`, so the app's reveal sound stands alone.
4. **Hand.** Turned to the user's view by default (`orientation`), fitted over poses across the clip, eased loop passes
   with zero speed at every turn and an eased return for repeating clips, a low-pass on the damped wrist, an inset glass
   lens, and normal-blended tinted body on light glass (`setLightSurface`).

## Final guide layout and completion (supersedes earlier guide treatments)

- Centre one stack (optional eyebrow, smaller instruction, optional capsule) on the full bar's axis. Reserve the larger end inset on both sides and grow the bar about its centre to maintain a 6 mm gap. Size the centred capsule to half the measured instruction width on content and font changes. Use the Board surface and GlassEdge, retaining frost and tone options. Compare stereo views against the welcome panel on bright and dark scenes.
- Frame the upright hand as a close-up in a shallow glass well, clip at the rim for each eye, damp travel without overwriting the mixer's sampled pose and interpolate the framing across gesture changes. Check rendered poses as well as the loop clock, using synthetic rigs in tests and an external model for local previews only.
- Keep the glass well in place as the hand becomes a rounded relief check. Generate its shape locally, using the hand shader and accent; preserve the line-to-line fallback.
- Default the bar to a late overlay with an independent depth pass. Sample the finished eye including transparent objects for Board transmission, not a second opaque tint. `overlay: false` keeps normal depth and transmission.
- Drive completion from frame time: settle the fill, crossfade to a matching check, then count `completeHold` (1.2 seconds by default) at full opacity. Defer a requested hide while immediately releasing input. Latch dismissal before notifying the app so reentrant hides and repeated full progress cannot replay it. Reset on a drop or clear; no timers survive disposal. Apps must keep the bar mounted through exit. Clamp showcase progress instead of wrapping at 1.05.

# 20. Camera switch with one state label (item 20)

1. **Component.** `switchWithState(input, { off, on, reversed })` puts one label right of the switch naming the current
   position; both texts are in the markup and CSS (`:has(input:checked)`) hides the other, so it follows a toggle live
   with no script and no re-render. Lower case by `text-transform`; the side labels' fixed muted style, no state colour.
2. **Camera.** `sides: 'state-reversed'` with the existing `onLabel: '2D'`, `offLabel: '3D'`: the switch stays mirrored
   (on look = 3D), the label reads `3d` / `2d`, and the stored `flat` value and the 2D / 3D chips do not change.
3. **Side labels.** `switchWithSides` stays as a declared option (`on-left`, `on-right`) though no built-in uses it now.

Superseded by item 24: the state label is withdrawn (section 24).

# 21. The status bar's Rebuild clears live after a rebuild (item 21)

Three causes kept Rebuild showing until a reload after `rebuild app-host` and `rebuild: <app>` ended:
1. **Server.** The list of apps out of date was re-read at most once a minute, never while a job ran, and answered from
   the old list while it re-read. Now the end of a Rebuild, Rebuild all, an app's Rebuild (a `web-build`) or Update marks
   the list stale, and the next `GET /api/host` waits for a fresh one (as does the first read).
2. **Page.** The Apps page re-read the host only after `host-rebuild` and `update`; it now does after a `web-build` too.
3. **Status bar.** Its own re-read on job end used the same two kinds; `web-build` is added.

# 22. Optional close X for apps (item 22)

Reference (a station Unity app, read only): a top-right 88 px hit target (at 1080 p) with a white X, scale 1.07 on hover
and 0.89 on press, no confirmation, the same for mouse and hands; pressing it waits 1.5 s and kills its own process so the
station agent relaunches it.

1. **Look and input.** The runtime's launcher return X already is that control in the kit's language: a bevelled round
   cap in the top-right of the visible panel, drawn in the scene (both eyes), with poke, ray and mouse hover/press and
   the dialog-close sound. `ReturnControl` takes `onActivate`, so the close X is the same control with another action.
   Its 25 mm cap on a 336 mm panel is about 80 px at 1080 p, close to the reference.
2. **Closing.** Press fades to the cover, then calls `host.requestClose()`: the native host's existing page-scoped close
   (accepted only fullscreen) ends the host loop and the process exits, so a station agent starts it again. No
   confirmation, as in the reference.
3. **Where it shows.** Only where closing works: a fullscreen native host with `requestClose`. A browser cannot close its
   own tab (decided: hidden there) and a windowed desktop run keeps its window's close button. A launcher destination
   keeps its return X in that corner.
4. **Settings.** Debug > Close button per app, off by default, saved as the manifest's `closeButton` (a bundled app: a
   personal run-settings override). Runs pass `app-close-button=1|0`; packages stamp `__APP_SHELL__` into their page;
   the app's `RuntimeOptions.closeButton` is the fallback. No native host change is needed.

# 23. Restart is one continuous transition (item 23)

Before: Restarting over the old page, the dialog closed, the page reloaded and showed a second Loading state.
1. **Old page.** Once the fresh panel answers, the page is fetched from it once (warm), the dialog stays open, a
   session mark (`panel.restartHandoff`, used once, valid two minutes) is set and the document is replaced.
2. **Before first paint.** `theme.js` (synchronous in every page head) sees the mark and hides everything of the page
   but the handoff dialog, so nothing half-loaded is painted (and the browser keeps the old frame until there is content).
3. **Reloaded page.** `page-loading.js` takes the mark and shows the same Restarting dialog instead of the delayed
   Loading card; it drops the dialog when the page is ready by the same rule that hides Loading (content released,
   document loaded, images and fonts settled). A page without delayed loading shows at once; 20 s is the failsafe.

# 24. Perspective camera and the Jobs count (item 24)

1. **Perspective camera.** The Camera state label of item 20 is withdrawn with its component (`switchWithState`, its CSS
   and `sides: 'state'` / `'state-reversed'`); nothing else used it. The `flat` switch is now `label: 'Perspective
   camera'` with a new declaration flag `inverted: true`: the switch is checked while `flat` is false and an edit writes
   the opposite of `checked`, so it is a standard, unmirrored switch whose checked state means perspective for assistive
   technology. `onLabel: '2D'` / `offLabel: '3D'` stay, naming the stored value for the run chips only (no `sides`).
2. **Jobs count.** `.xrb-console-count` drops the filled pill for a bare accent number at .625rem (a digit's ink about the
   red dot's 7px), centred on the label's x-height like `.xrb-console-alert`.
3. **Pins.** `design-system.js` and the setup bundle return to their earlier bytes; `design-system.css` is re-pinned for
   the one count rule.

# 29. Dev server follows shared core sources (item 29)

1. **Read through, not write through.** In the common browser and native dev launch path, supply a panel-owned Vite
   config that loads the app's original config with its own Vite and adds a serve-only resolver. Keep the project's
   script, plugins, settings and working directory. Do not edit the project or install links. A file mirror could
   overwrite local edits and change what a later package ships. Leave the existing embedded runtime mirror in place.
2. **Resolve the app's dependencies.** Reuse item 7's package and locator rules, including dependencies of declared
   component libraries. Map public runtime entries (including UI Kit), library entries and imports via their copy
   paths to the same source modules. Use the panel checkout, not paths from the copy record. Keep unrelated packages
   and non-Vite scripts on their existing path. Log which copies are bypassed, even when older or locally edited.
3. **Reload per server.** Preserve the app's shared React and three.js instances. Exclude linked packages from Vite's
   dependency prebundling so edits reach its module graph. Normalize Windows paths, limit additional file access to
   the selected source trees and watch imported files, not the checkout. Use Vite hot updates or a full reload when
   no module accepts the edit. The link and watches end with that dev server, independently of other runs.
4. **Separate status from Rebuild.** Keep item 12's full reasons for explicit Rebuild. At status read time omit only
   differences covered by an active link for that project, not stale output, pending installs or other apps. Keep
   unfiltered reasons in the cache so stopping the run restores the normal answer without another scan.
