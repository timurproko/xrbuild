## MODIFIED Requirements

### Requirement: Debug page composes a board of cards

The primary menu SHALL offer Debug when the debug plugin is enabled. The page SHALL show a board for the active preset and a library grouped by source. A person SHALL be able to add, remove and reorder cards. The Library SHALL omit disabled-plugin topics and empty groups without changing saved presets; re-enabling SHALL restore their saved checked states.

#### Scenario: Add and remove
- **WHEN** a person ticks a card in the library and later removes it from the board
- **THEN** the card appears at the end of the board, then disappears, and the library reflects both states

#### Scenario: Reorder
- **WHEN** a person drags a widget by its centered grip or card body toward another widget
- **THEN** a full filled destination slot replaces the target contents without lines, outlines or grid movement, and dropping puts the widget in that slot and persists the order across reloads

#### Scenario: Keyboard reorder and cancelled drag
- **WHEN** a person uses arrow keys on a drag grip or cancels a drag
- **THEN** arrow keys move the widget one position and preserve grip focus, while cancellation removes the marker without saving

#### Scenario: No app running
- **WHEN** no app is running
- **THEN** the board keeps its cards with empty values and remains editable

#### Scenario: Unavailable source
- **WHEN** a preset lists an unpublished topic not owned by a disabled plugin
- **THEN** its card stays in place marked unavailable and the library shows the reason

#### Scenario: Library plugin disabled
- **WHEN** another plugin is disabled or re-enabled, including while its saved topic is still declared by a running app
- **THEN** its Library entries and empty heading disappear or return after the plugin event or page focus, while saved board entries remain unchanged

#### Scenario: Plugin disabled
- **WHEN** the debug plugin is absent or disabled
- **THEN** the menu has no Debug entry and the selected app's entire Debug block is hidden without an unavailable selector or explanation

### Requirement: Each app selects a debug preset

Each app SHALL expose its Debug preset and enable switch only in the permanent card's compact header, without duplicating these controls in app Settings. New preferences SHALL default Off; explicit saved choices and remembered profiles SHALL persist. Enabled apps SHALL use that preset for future launches/packages. Explicit app-header selection SHALL update only that same authenticated managed run's overlay while preserving visibility; enabling availability SHALL not display it. Packaged snapshots SHALL remain independent. Supported Debug cards SHALL remain across workflow/run states; unavailable or unsupported Debug SHALL stay hidden.

#### Scenario: Fresh app preferences
- **WHEN** an app has no explicit saved Debug choice
- **THEN** the header switch is off, its preset dropdown is disabled and launches explicitly request no Debug overlay

#### Scenario: No duplicate app Settings controls
- **WHEN** a person opens app Settings or changes its Debug card header controls
- **THEN** Settings contains no duplicate Debug controls, component edits remain intact and re-enabling restores the remembered profile

#### Scenario: App with its own preset
- **WHEN** an app selects Cameras and is started
- **THEN** its Debug card shows the Cameras preset's cards with live values

#### Scenario: App set to None
- **WHEN** an app's Debug switch is turned off, including an existing saved None choice
- **THEN** its Debug card remains visible with exactly Debug is off., its dropdown is disabled, no widgets are shown and nothing watches its topics

#### Scenario: Re-enable Debug
- **WHEN** the switch is turned back on after selecting a profile and turning Debug off
- **THEN** that app's previous profile returns, with global-default fallback if it was deleted, and the dropdown becomes enabled

#### Scenario: Matching profile lists
- **WHEN** the app profile dropdown and Debug Presets list are opened
- **THEN** both list the same named presets in persisted order, with the first implicitly default and no suffix or separate default action without an extra Default or None item in the app list

#### Scenario: Stable compact profile control
- **WHEN** a person changes between profiles of different label lengths
- **THEN** the shared compact dropdown reserves its longest option's width, centers its text and keeps the switch stable, while constraining the popup to the viewport

#### Scenario: Switch input modality
- **WHEN** a person toggles Debug with a pointer or keyboard
- **THEN** pointer activation has no focus ring and keyboard activation retains visible focus

#### Scenario: Selected preset was deleted
- **WHEN** an app's selected preset no longer exists
- **THEN** the app uses the global default and its setting shows that fallback

#### Scenario: Debug unavailable
- **WHEN** Debug cannot load for the selected app, including before required setup or rebuild, or the app is unsupported
- **THEN** the entire Debug block is hidden, without hiding independent run warnings or errors

#### Scenario: App stopped or another workflow tab selected
- **WHEN** Debug is available and the app is stopped or the person switches between Develop, Publish, Build and Settings
- **THEN** its Debug card and dropdown remain available and preset cards show their no-data states

#### Scenario: Uncluttered header
- **WHEN** the app's Debug card is shown
- **THEN** its header offers the dropdown with an accessible name but no tooltip, visible Profile label or Open Debug link

#### Scenario: Widget headings
- **WHEN** debug widgets are rendered on the app page, Debug page or hosted overlay
- **THEN** each widget header shows its title without the repeated source-group subtitle, and the Debug library retains source grouping

#### Scenario: Change profile while running
- **WHEN** a person selects another profile in the Debug header while the selected app runs
- **THEN** its page immediately shows that profile, saves the choice for future launches/packages and updates only that managed run's overlay without changing whether it is visible

#### Scenario: Another app is running
- **WHEN** a person selects an app other than the running app
- **THEN** the Debug header and cards belong to the selected app and do not display the other app's live data

## ADDED Requirements

### Requirement: Reliable portable overlay controls

The overlay SHALL isolate widgets from application styles, keep every chart within its card, and use portable shared design-system dropdown, number and drag-range primitives. Dropdown choices SHALL render in the DOM, support pointer/keyboard input, Escape and outside dismissal, and release listeners on disposal. Size SHALL scale both widgets and the toolbar. Opacity changes SHALL retain widget instances and support continuous native and emulated pointer dragging.

#### Scenario: Independent placement groups
- **WHEN** a person opens Position on Debug or the running overlay
- **THEN** the choices are vertical Top/Center/Bottom, a separator, and horizontal Left/Center/Right, with independent selection and legacy left/right/fill preferences remaining readable

#### Scenario: Runtime preset selection
- **WHEN** a managed app selects a named preset in its overlay toolbar
- **THEN** only its current run changes through authenticated bounded reads, later selection wins races, and shared defaults, packaged snapshots and unrelated runs are unchanged

#### Scenario: Availability is not visibility
- **WHEN** Debug becomes available during a managed run, including one launched with Debug off
- **THEN** the overlay remains hidden until the configured shortcut is used, without requiring Keyboard input, and disabling availability hides it

#### Scenario: Overlay labels
- **WHEN** the Overlay tab is shown
- **THEN** the labels read Position, Size, Opacity and Shortcut, with canonical saved key codes displayed in readable form

### Requirement: Debug page uses a shared tabbed sidebar

The Debug page SHALL place Widgets and Overlay in one right-hand sidebar with design-system tabs, a selection indicator, matching panels and keyboard navigation, and expose Presets through the same icon-triggered menu as Hands. The sidebar SHALL fit active content within available desktop height with internal scrolling when needed and stack below the board on narrow screens. Lowercase lifecycle badges SHALL follow restart, rebuild and update slots; the board SHALL repeat neither the page title nor status.

#### Scenario: Sidebar tabs
- **WHEN** a person selects a sidebar tab with a pointer or arrow, Home or End key
- **THEN** only its panel is visible, focus and selection agree, and edits still save to the selected preset

#### Scenario: Header lifecycle labels
- **WHEN** Apps, Hands or Debug changes lifecycle state or maintenance labels appear
- **THEN** the lowercase status remains after restart, rebuild and update, and the Debug board shows no repeated title or running-status text

#### Scenario: Remove controls
- **WHEN** a widget appears on the editable board
- **THEN** it has the same accessible icon dimensions, target and hover geometry as other shared icon buttons, aligned near the corner without a tooltip, and removing it updates the preset

#### Scenario: Desktop and narrow layout
- **WHEN** the viewport is wider than 1000px or narrowed to 1000px or less
- **THEN** the sidebar is beside the board on desktop and below it on narrow screens without horizontal overflow

### Requirement: Debug workspace supports app control and adjustable panels

Debug SHALL frame the widget grid, omit idle Library notices and offer centered Play/Stop with exact Start/Stop tooltips for its own background diagnostics. Start SHALL launch only a hidden, input-free diagnostic scene using a managed job, never the Apps selection. The scene SHALL vary real rendered work with bounded resources. Stop SHALL close only that session gracefully. The sidebar SHALL support bounded pointer/keyboard resizing, reset and independent saved width.

#### Scenario: Start and stop
- **WHEN** a person presses Play or Stop on Debug
- **THEN** the dedicated background session starts or stops, pending states disable repeated actions, failures remain visible and widgets receive real host and varied renderer metrics

#### Scenario: Visible Run controls
- **WHEN** Apps, Hands or Debug displays Start/Stop at rest, on hover or disabled
- **THEN** the shared button keeps a visible background and border at rest, retains its dimensions and disabled semantics, and has distinct hover and keyboard-focus styling

#### Scenario: Independent of Apps selection
- **WHEN** no app is selected or an arbitrary app is selected on Apps
- **THEN** Debug starts only its dedicated background app, without a visible app window, user-project creation, devices or settings changes

#### Scenario: Leaving the graph preview
- **WHEN** the person navigates away from Debug, closes it or hides its browser tab
- **THEN** a keepalive stop cancels only the diagnostic session or its pending preparation, without stopping an ordinary app

#### Scenario: Graceful hidden-host Stop
- **WHEN** the dedicated hidden renderer is stopped
- **THEN** its actual window receives graceful close, the host exits normally without waiting for the forced-stop timeout, and ordinary app runs remain untouched

#### Scenario: Varying diagnostic work
- **WHEN** the background scene runs over time
- **THEN** real visible meshes vary submitted draw calls and triangles while geometry, texture and shader resources stay bounded, with no fabricated measurements

#### Scenario: Another app is running
- **WHEN** an ordinary app or conflicting operation owns the host
- **THEN** Debug refuses to replace or stop it and requires it to be stopped explicitly

#### Scenario: Adjustable sidebar
- **WHEN** a person drags the divider, uses arrow keys or double-clicks to reset its width
- **THEN** the sidebar stays within bounds, restores its own saved width on reload and retains the narrow-screen stacking behavior

### Requirement: Debug loads independently of built application components

The self-contained Debug module and its browser assets SHALL load from checked current selected-owner sources without requiring an app, native host or shared service snapshot rebuild. This source-only resolution SHALL preserve owner selection, aliases and containment. Other components SHALL retain their installed-runtime safety checks.

#### Scenario: Unready application components
- **WHEN** the selected Debug plugin is enabled and shared service state is missing, stale, failed, malformed or locked
- **THEN** Debug, its presets and current browser assets remain available without installing or rebuilding anything

#### Scenario: Installed component still requires preparation
- **WHEN** a component using ordinary installed resolution has stale or unsafe service state
- **THEN** it remains blocked rather than falling back to unchecked source or obsolete installed output


### Requirement: Debug pages share a responsive widget grid

The app's Debug card and the dedicated Debug page SHALL arrange widgets with the same responsive grid rules, spacing and selected preset order. The grid SHALL fit the available container width without horizontal overflow and stretch each row's widgets to the tallest card. App-page widgets SHALL remain read-only while the Debug page retains its editing controls.

#### Scenario: Wide and narrow containers
- **WHEN** either page has room for multiple widget columns or is narrowed below one normal widget width
- **THEN** both pages use the same number of columns for the same available width, reducing to one fitting column in narrow space

#### Scenario: Preset order
- **WHEN** the selected preset contains Frame, Session, Machine, Renderer and System in that order
- **THEN** both page grids place widgets in that row-major order without app-page remove or drag controls

### Requirement: Idle debug widgets omit repetitive run-state notices

Debug widgets SHALL retain stable layouts, dim unknown measurements and show dashes without inline startup, unavailable or source-warning notices. Source issues SHALL remain available in Library and accessible card metadata. Stopping or disconnecting a run SHALL clear plotted history rather than showing previous-session data.

#### Scenario: Idle widgets
- **WHEN** no app is running and core, app or plugin widgets are shown
- **THEN** their layouts remain with empty values and no repeated no-app-running note or empty note row

#### Scenario: Machine card
- **WHEN** the Machine widget is shown
- **THEN** four full-width stacked meters labeled CPU, GPU, RAM and VRAM and its graph remain without the explanatory whole-machine footer

#### Scenario: Actionable source issue
- **WHEN** a widget's plugin is disabled or a running app does not publish its topic
- **THEN** its source issue remains in Library and accessible metadata without adding visible text or changing the widget layout

### Requirement: Curated Widgets categories

The Widgets tab SHALL place Performance first and Capture second, with Cameras and plugins explicitly declaring Capture topics under Capture and other sources afterward. Group headings SHALL use shared section-heading typography with spacing above Performance and Capture matching Hands in app Settings; palette grips and labels SHALL share a vertical center. Synthetic hand sample widgets SHALL be omitted without rewriting authored presets or removing unrelated source functionality.

#### Scenario: Known diagnostic groups
- **WHEN** the Library is opened
- **THEN** Performance precedes Capture, Cameras appears under Capture and Synthetic samples is not offered

### Requirement: Camera preview selection

Camera widgets SHALL use a stable black preview tile with the selected mode label and centered neutral No stream placeholder, not a yellow warning footer. Separate Camera and IR/RGB selectors SHALL use actual published stream labels and image formats, live in the Debug instance's gear dropdown immediately before close, and persist per instance. App cards and overlays SHALL show configured output only, without editing controls. Providers identifying the same camera across modes SHALL share its selector entry; ambiguous streams SHALL remain distinct instead of guessing device identity. Preview selection SHALL not activate devices or change the running app's input configuration.

#### Scenario: Two published cameras
- **WHEN** two cameras publish labeled IR and RGB streams
- **THEN** the widget offers each camera separately, preserves that choice when another source publishes, and shows only the chosen camera and mode

#### Scenario: Missing selected mode
- **WHEN** the selected camera has no frame in the selected mode
- **THEN** the black tile shows centered muted No stream text without substituting another camera or mode or changing its size

#### Scenario: Expired or disconnected stream
- **WHEN** a stream sends no frame for two seconds or the channel disconnects
- **THEN** its previous pixels disappear and the neutral placeholder returns; channel disconnect also clears the old camera inventory

### Requirement: Independent widget instances and snapped widths

The Widgets palette SHALL offer draggable, keyboard-addable items instead of selection checkboxes. Repeated drops of any topic SHALL create independent stable instances, each with its own order, removal, configuration and width. Existing string-based presets SHALL remain readable without losing saved choices. Camera SHALL be singular in Capture. App and overlay mounts SHALL preserve configured instances and frozen running snapshots.

Each Debug widget SHALL expose a bottom-right resize handle supporting exactly One block and Two blocks, saved per instance. Pointer dragging SHALL snap between these choices, keyboard Enter/Space SHALL toggle them and cancellation SHALL restore the starting width without saving. Two blocks SHALL span two grid columns, clamped to one in a narrow single-column container. Overlay block columns SHALL be determined by the viewport, not the widget count: sparse Camera presets SHALL not expand to fill the screen, and widened System widgets SHALL occupy two blocks rather than the entire row. Resizing SHALL not remount widgets or discard chart history; read-only app cards and overlays SHALL honor width without exposing resize controls.

#### Scenario: Repeated camera instances
- **WHEN** a person drags Camera onto the board twice and configures one RGB and one IR
- **THEN** both instances persist independently across reloads and preset duplication, and the app card and overlay display their configured output

#### Scenario: Widen into spare grid space
- **WHEN** a widget is resized from One block to Two blocks
- **THEN** it spans two grid blocks without filling the viewport and saves only the binary width choice, preserving its camera settings, samples and identity

#### Scenario: Cancel resizing
- **WHEN** a person cancels a width drag or presses Escape before releasing
- **THEN** the original width returns and the stored preset revision does not change

#### Scenario: Empty boards
- **WHEN** an enabled preset has no widget instances
- **THEN** the editable Debug board shows Drag widgets here. in the shared centered empty-note style and the app Debug card shows No widgets added.

### Requirement: Debug widgets use consistent readouts and chart geometry

Debug widgets SHALL use stable aligned readouts and chart layouts. Machine SHALL stack four full-width meters with distinct colors matching its history traces; numeric warnings SHALL remain visible. Frame SHALL show labeled, fixed-precision fps and frame-time values. Frame and Machine graphs SHALL align at the bottom. Unconstrained flat sparklines SHALL be centered, and Renderer charts SHALL share equal column widths.

#### Scenario: Frame readouts and graph spacing
- **WHEN** fps or frame time changes between whole and fractional values
- **THEN** both have matching labels above equal-size one-decimal values in stable columns, average and low FPS retain one decimal, and graphs have balanced padding

#### Scenario: Machine series identity
- **WHEN** Machine data or the theme changes
- **THEN** its four distinct meter colors match the corresponding history traces, while CPU/GPU warning and error values retain severity coloring; normalized history fits its recorded range to the full graph height, without changing samples or absolute meter scales

#### Scenario: Bottom graphs and equal sparklines
- **WHEN** Frame, Machine and Renderer appear in a stretched grid row
- **THEN** Frame and Machine histories share bottom position and height, Renderer sparklines share start and width, and unconstrained constant histories draw at vertical center without changing samples or missing-data gaps

### Requirement: Stable interactive overlay dropdowns

Overlay dropdowns SHALL admit real mouse, emulated pointer and keyboard selection without closing on focus movement between their own trigger and options. Intrinsic sizing SHALL reserve the longest available label, including combined Position labels, before selection changes, and initial preset discovery SHALL provide sizing before the toolbar appears. Widths SHALL remain stable across selections and asynchronous refreshes of the same choices. Changed toolbar dimensions SHALL update widget placement.

#### Scenario: Mouse chooses an option
- **WHEN** a person presses and releases a real mouse button on a Position, Size or Preset option
- **THEN** the choice is applied before closing the menu and unrelated controls retain their widths
