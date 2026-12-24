## ADDED Requirements

### Requirement: Widgets choose which items their cards show

Each Widgets row SHALL offer, at its right on hover or focus, a gear that opens a dialog of shared components with a checkbox per item of that widget's card. An unticked item SHALL be left out of every card of that widget in the preset. The choice SHALL be a board edit saved with the preset by Save preset and kept by duplication. Every item SHALL be shown by default, also in presets saved before.

#### Scenario: Hide Machine's history graph
- **WHEN** a person opens the Machine row's gear and unticks History graph
- **THEN** the Machine cards on the board show their meters without the bottom graph at once

#### Scenario: Hide FPS rows
- **WHEN** a person unticks Page rate limit and Hand drops for FPS
- **THEN** the FPS cards keep their other readings and leave out those two rows

#### Scenario: Saved with the template
- **WHEN** a person changes items while a saved preset is active and then saves the preset
- **THEN** the preset keeps the choice, and choosing it again in this or another browser shows the same items

#### Scenario: Older presets
- **WHEN** a preset saved before item choices existed is shown
- **THEN** every card shows all of its items

#### Scenario: Camera has no items
- **WHEN** the Widgets list shows Camera
- **THEN** its row offers no gear

### Requirement: Apps show the items their presets choose

The app page and console Debug cards, the in-app overlay and packages SHALL leave out the items each card's preset hides. When several presets show together, each card SHALL keep its own preset's choice.

#### Scenario: Overlay leaves out hidden items
- **WHEN** an app's preset hides Machine's history graph and the overlay is shown
- **THEN** the overlay's Machine card shows no history graph

#### Scenario: Two presets together
- **WHEN** an app shows two presets that both hold Machine and only one hides its history graph
- **THEN** one Machine card shows the graph and the other does not

## MODIFIED Requirements

### Requirement: Debug page composes a board of cards

The primary menu SHALL offer Debug when the debug plugin is enabled. The page SHALL show a board for the active preset and a library grouped by source. A person SHALL be able to add, remove and reorder cards. The Library SHALL omit disabled-plugin topics and empty groups without changing saved presets; re-enabling SHALL restore their palette entries while preserving saved instances.

#### Scenario: Add and remove
- **WHEN** a person adds a card from the Widgets palette and later removes it from the board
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
- **THEN** its card stays in place marked unavailable and its accessible metadata states the reason

#### Scenario: Library plugin disabled
- **WHEN** another plugin is disabled or re-enabled, including while its saved topic is still declared by a running app
- **THEN** its Library entries and empty heading disappear or return after the plugin event or page focus, while saved board entries remain unchanged

#### Scenario: Plugin disabled
- **WHEN** the debug plugin is absent or disabled
- **THEN** the menu has no Debug entry and the selected app's entire Debug block is hidden without an unavailable selector or explanation

#### Scenario: App running
- **WHEN** an app starts or stops while the Debug page is open
- **THEN** the Widgets list keeps the same groups, rows and order, without explanation lines, and while the app runs its rows are disabled and show no drag grip

### Requirement: Plugin manifests declare debug topics

A plugin manifest SHALL declare its debug topics with title, group, kind and fields. The Debug library SHALL list them without an app running, and a card SHALL state why it is unavailable. A plugin SHALL NOT supply cards, layouts or panel code for them.

#### Scenario: Listed before a run
- **WHEN** an enabled plugin declares a topic and no app is running
- **THEN** the library lists its card under the plugin's title

#### Scenario: Plugin not used by the running app
- **WHEN** a preset holds a plugin's card and the running app does not select that plugin
- **THEN** the card is marked unavailable with that reason

#### Scenario: Invalid declaration
- **WHEN** a manifest declares a topic with an unknown kind
- **THEN** that topic is skipped with a visible plugin warning and the plugin's other features still work

### Requirement: Apps publish their own debug topics

The SDK SHALL offer a documented call for an app to declare and publish topics in the app namespace. Such topics SHALL be drawn by the Debug module's generic cards.

#### Scenario: App counter
- **WHEN** an app declares a metrics topic, publishes a counter and a preset holds its card
- **THEN** the card shows the counter, and the Widgets list lists the card under App without changing while the app runs

#### Scenario: Outside the app namespace
- **WHEN** an app tries to declare a topic outside the app namespace
- **THEN** the call is rejected with an error and nothing is published

### Requirement: Debug pages share a responsive widget grid

The app's Debug card and the dedicated Debug page SHALL arrange widgets with the same responsive grid rules, spacing and selected preset order. The grid SHALL fit the available container width without horizontal overflow, stretch each row's widgets to the tallest card, and fit two columns once each can be 260 px wide. App-page widgets SHALL remain read-only while the Debug page retains its editing controls.

#### Scenario: Wide and narrow containers
- **WHEN** either page has room for multiple widget columns or is narrowed below one normal widget width
- **THEN** both pages use the same number of columns for the same available width, reducing to one fitting column in narrow space

#### Scenario: Preset order
- **WHEN** the selected preset contains Frame, Session, Machine, Renderer and System in that order
- **THEN** both page grids place widgets in that row-major order without app-page remove or drag controls

#### Scenario: Laptop width
- **WHEN** the Debug page is about 1040 px wide with its sidebar beside the board
- **THEN** the board shows two cards side by side

### Requirement: Idle debug widgets omit repetitive run-state notices

Debug widgets SHALL retain stable layouts, dim unknown measurements and show -- for every number they do not have, without inline startup, unavailable or source-warning notices. Source issues SHALL remain available in accessible card metadata. Stopping or disconnecting a run SHALL clear plotted history rather than showing previous-session data.

#### Scenario: Idle widgets
- **WHEN** no app is running and core, app or plugin widgets are shown
- **THEN** their layouts remain, every number reads --, and no repeated no-app-running note or empty note row appears

#### Scenario: Machine card
- **WHEN** the Machine widget is shown with every item
- **THEN** four full-width stacked meters labeled CPU, GPU, RAM and VRAM and its graph remain without the explanatory whole-machine footer

#### Scenario: Actionable source issue
- **WHEN** a widget's plugin is disabled or a running app does not publish its topic
- **THEN** its source issue remains in accessible metadata without adding visible text or changing the widget layout

### Requirement: Library widget tiles

Each widget in the Widgets library SHALL be an outlined tile at rest, like the panel's add actions, highlighting on hover and focus, so it reads as something to drag onto the board. While an app runs the tiles SHALL use the shared disabled style without grips.

#### Scenario: Idle library
- **WHEN** the Debug page shows its Widgets library
- **THEN** every widget appears as an outlined tile with its grip and name

#### Scenario: Running library
- **WHEN** an app runs while the Debug page shows its Widgets library
- **THEN** every widget appears as a disabled tile with its name and no grip, and it cannot be clicked or dragged onto the board
