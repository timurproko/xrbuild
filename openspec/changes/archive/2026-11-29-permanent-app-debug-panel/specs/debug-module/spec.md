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

An app's personal run settings SHALL offer the same named preset list as Debug, marking the global default, with an enable switch on the left of its header dropdown, not in Develop controls. When Debug is available, the selected app's Debug card SHALL remain visible across workflow tabs and run states. Unavailable Debug and unsupported apps SHALL hide the entire Debug block without an unavailable selector or explanation. Choices SHALL retain existing per-app persistence and launch/package semantics.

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
- **THEN** both list the same named presets and default marker without an extra Default or None item in the app list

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
- **THEN** its page immediately shows that profile and saves the choice for future launches and packages without changing the running overlay snapshot

#### Scenario: Another app is running
- **WHEN** a person selects an app other than the running app
- **THEN** the Debug header and cards belong to the selected app and do not display the other app's live data

## ADDED Requirements

### Requirement: Debug page uses a shared tabbed sidebar

The Debug page SHALL place Presets, Library and Overlay in one right-hand sidebar with design-system tabs, a selection indicator, matching tab panels and keyboard navigation. The sidebar SHALL fit active content within available desktop height with internal scrolling when needed and stack below the board on narrow screens. Lowercase lifecycle badges SHALL follow restart, rebuild and update slots; the board SHALL repeat neither the page title nor status.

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

All debug widgets SHALL keep their empty values and layouts without repeating a no-app-running message when idle. Actionable source diagnostics SHALL remain visible, and the Debug page's shared run status and library explanations SHALL remain available.

#### Scenario: Idle widgets
- **WHEN** no app is running and core, app or plugin widgets are shown
- **THEN** their layouts remain with empty values and no repeated no-app-running note or empty note row

#### Scenario: Machine card
- **WHEN** the Machine widget is shown
- **THEN** four full-width stacked meters labeled CPU, GPU, RAM and VRAM and its graph remain without the explanatory whole-machine footer

#### Scenario: Actionable source issue
- **WHEN** a widget's plugin is disabled or a running app does not publish its topic
- **THEN** the widget continues to explain that source issue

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
