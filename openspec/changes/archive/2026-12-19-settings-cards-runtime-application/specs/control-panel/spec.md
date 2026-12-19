## ADDED Requirements

### Requirement: Application folds to its own tabs

The Application card SHALL fold with its own chevron: collapsed, its sections are reorderable tabs in its header and one shows at a time; expanded, they stack under their headings. Application SHALL start expanded and SHALL remember its own tab, collapse and tab order apart from Runtime's.

#### Scenario: Fold Application
- **WHEN** the person collapses Application, selects its Sound tab and reloads
- **THEN** Application shows its sections as tabs with Sound selected, and Runtime keeps its own collapse, tab and order

#### Scenario: Reorder Application tabs
- **WHEN** the person drags an Application tab to a new place
- **THEN** Application keeps that order after a reload and Runtime's tab order is unchanged

## MODIFIED Requirements

### Requirement: Collapsed Settings shows sections as tabs

The lower card of an app's Run, Publish and Build views SHALL be titled Runtime. Collapsed Runtime SHALL show one applicable section at a time. The reorderable tabs SHALL default to GENERAL, MOUSE, HANDS, DEBUG and RENDER where applicable. Expanded Runtime SHALL stack the same visible sections in the same order. Only the chevron SHALL toggle collapse. A separate Application card SHALL follow Runtime in either view, without an Application tab or tab divider in Runtime.

#### Scenario: Reorder tabs
- **WHEN** the person reorders a visible Runtime tab and reloads
- **THEN** browser-local order is restored in both views and Application remains below Runtime outside the drag sources and drop targets
- **AND** a temporarily hidden tab retains its saved place when it becomes applicable again

#### Scenario: Publish after a Headset build
- **WHEN** the person switches from Build to Publish or Run
- **THEN** Runtime and Application remain present and use the active Run platform regardless of the Build card's package target

#### Scenario: Keyboard and focus
- **WHEN** a person navigates compact Runtime and opens the Run preset menu by keyboard
- **THEN** Left and Right navigate visible tabs, Home and End reach the first and last visible tabs, and the preset menu supports Arrow keys, Enter and Escape with visible focus and focus returned to its trigger on dismissal
- **AND** the expanded Application controls remain in the page's ordinary focus order outside Runtime's tablist

#### Scenario: Reload with an obsolete selection
- **WHEN** compact Runtime opens with App or a former library or controller tab remembered
- **THEN** the first visible Runtime tab is selected and remembered instead, and Application remains visible below it

### Requirement: Switch states

A usable switch SHALL have a white thumb whether off or on; only a disabled switch SHALL fade, uniformly, keeping its white thumb, so the four states off, on, disabled off and disabled on are distinct. A disabled switch SHALL keep the default cursor, as a disabled slider does. A switch drawn by the panel's React settings cards SHALL show the word On or Off on its right, matching its state, unless it has side labels of its own, which it keeps instead.

#### Scenario: Disabled switch
- **WHEN** a switch is disabled
- **THEN** it fades as a whole, its thumb stays white and the pointer keeps the default cursor

#### Scenario: Switch words
- **WHEN** the person turns Fullscreen, Adaptive FPS, Sound effects, Music or the debug Close button off or on
- **THEN** the word on the switch's right reads Off or On to match, before the panel saves

#### Scenario: Switch with side labels
- **WHEN** Camera Projection's switch is drawn
- **THEN** it shows Orthographic and Perspective on its sides and no On or Off word

### Requirement: Settings sections come from a registry

The app's lower Runtime card SHALL be drawn from a registry of sections, each with a stable key, a title, a rule for when the active Run platform shows it and a component. Tabs, saved drag order, attention dots, collapse and panels SHALL follow the registry, and the Application card SHALL follow the Runtime card as a card of its own. A Run declaration switch placed in `render` SHALL show in the Render section, and with General's switches where the active platform shows no Render section.

#### Scenario: Existing markup stays

- **WHEN** a section is drawn by the registry
- **THEN** its DOM ids, classes and data attributes are those it had before

#### Scenario: A section is registered

- **WHEN** a section is registered and its rule shows it for the active platform
- **THEN** its tab and its panel appear, in the saved order

#### Scenario: Tab order and selection are kept

- **WHEN** a person drags a tab or selects one and the card is drawn again
- **THEN** the saved order and the remembered tab still apply

#### Scenario: A section needs attention

- **WHEN** a section reports that it needs attention
- **THEN** its tab shows the attention dot without a redraw of the others

#### Scenario: A switch placed in Render

- **WHEN** the active platform is Desktop
- **THEN** Render shows Adaptive FPS after its dropdowns and General does not show it
