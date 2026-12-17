# Debug module delta

## ADDED Requirements

### Requirement: An operation resolves the selected Debug layouts together

An app's portable runtime intent SHALL carry layout references, not enablement, cards or Debug topic bindings. Admission SHALL read the separate app overlay switch and resolve the selection from one revision of the retained Debug library. Unsupported targets SHALL omit the overlay. An empty selection or Off SHALL NOT resolve a default overlay.

#### Scenario: Several layouts selected
- **WHEN** a supported hosted operation admits an enabled selection with multiple layouts
- **THEN** it uses the selected layouts in deterministic library order, preserving each layout's card order and independent card settings
- **AND** the retained library's overlay options and shortcut are kept, and an edit after admission does not change the snapshot

#### Scenario: Selected layout deleted
- **WHEN** a layout is deleted from the Debug library
- **THEN** it no longer participates in effective selections, without choosing a different layout in its place or changing an already admitted snapshot
- **AND** if none remain, the overlay is off and its switch is disabled

#### Scenario: Composed camera widgets preserve inherited choices
- **WHEN** two selected layouts use legacy camera widgets with different layout-level camera settings
- **THEN** each composed widget retains its own inherited setting, and an explicit widget setting still wins

#### Scenario: Browser and Headset
- **WHEN** a Browser or Headset operation is admitted
- **THEN** it does not load or ship native overlay configuration or assets

### Requirement: An enabled Debug overlay has a shared 64-card limit

Managed launch, authorized live update and hosted delivery SHALL enforce the same maximum of 64 card instances across the enabled, resolved layouts. An over-limit request SHALL refuse the entire overlay change, launch or applicable delivery, report the count and limit with correction guidance, and preserve the saved selection without truncation or implicit disablement.

#### Scenario: Exactly 64 cards
- **WHEN** two otherwise valid selected layouts contain 32 cards each and Debug is enabled
- **THEN** all 64 cards can be used in managed Run, a live overlay update or applicable hosted delivery, with no merging of repeated topics

#### Scenario: Over limit at launch or delivery
- **WHEN** enabled selected layouts contain more than 64 cards in aggregate
- **THEN** managed Run and applicable hosted delivery refuse before launch, staging or output replacement and report the count, the limit and how to correct it
- **AND** the app's saved layout selection and named presets stay unchanged

#### Scenario: Over limit during a run
- **WHEN** an authorized live edit would exceed the aggregate limit
- **THEN** the edit is refused and the last valid run overlay and visibility, runtime revision and saved choices stay unchanged

#### Scenario: Explicit correction
- **WHEN** the person chooses fewer layouts, removes enough cards in the library, or explicitly turns Debug off
- **THEN** the next attempt can use the corrected selection or proceed with Debug Off without erasing the selection; live corrections affect only that run

### Requirement: Debug layout identities are not reused

Debug layout identities SHALL survive rename, reorder and overwrite of an existing layout. Deleting a layout SHALL permanently retire its identity across supported library operations. Creating or recreating a layout, including an absent built-in through Reset, SHALL use a new identity and SHALL NOT reactivate a missing reference in either portable Run store.

#### Scenario: Delete and add a same-name layout
- **WHEN** a selected layout is deleted, then another layout is added with the same name and different cards
- **THEN** the new record has a different identity, an untouched app working copy and named Run preset do not resolve it, and an already admitted operation still has the old snapshot

#### Scenario: Reset existing and deleted built-ins
- **WHEN** a built-in was deleted and the library is reset
- **THEN** the restored template has a new identity, retained built-ins keep theirs, and a reference to the deleted identity still resolves to nothing after reload

#### Scenario: Stale or forged document reintroduces an identity
- **WHEN** a client attempts to reintroduce a deleted ID through a library write
- **THEN** the store refuses without replacing the committed library or returning that ID to use

## MODIFIED Requirements

### Requirement: Each app selects a debug preset

The app's existing supported Debug controls SHALL use the current platform's layout selection and enablement. New or empty selections SHALL start Off. An authorized running-app edit SHALL update the current run only without changing overlay visibility or saving the selection. Unsupported Debug SHALL stay hidden and packages SHALL remain independent.

#### Scenario: Fresh app preferences
- **WHEN** an app has no explicit Debug selection
- **THEN** the header switch is off and disabled, launch requests no overlay and the person can choose a supported layout using the existing control

#### Scenario: No duplicate app Settings controls
- **WHEN** the person opens settings or changes app Debug controls
- **THEN** the controls stay in their existing surfaces without a second layout chooser, unrelated settings remain intact and enabling uses the remembered selection

#### Scenario: App with its own preset
- **WHEN** an app selects Cameras, enables the overlay and starts
- **THEN** its Debug card shows Cameras cards with live data

#### Scenario: App set to None
- **WHEN** the Debug switch is off
- **THEN** the card shows only Debug is off., has no widgets and watches no app topics

#### Scenario: Re-enable Debug
- **WHEN** the switch is turned on after choosing a layout and turning Debug off
- **THEN** the previous remaining layout selection returns without a global-default fallback

#### Scenario: Matching profile lists
- **WHEN** the app layout choices and the Debug library list are opened
- **THEN** the named options follow the same persisted order without a separate Default or None item in the app list

#### Scenario: Stable compact profile control
- **WHEN** the person chooses layouts of different label lengths
- **THEN** the compact control retains its width and viewport constraints

#### Scenario: Switch input modality
- **WHEN** the switch is toggled by pointer or keyboard
- **THEN** pointer activation has no focus ring and keyboard activation retains focus indication

#### Scenario: Selected preset was deleted
- **WHEN** an app's chosen layout no longer exists
- **THEN** it is removed from effective layout selection without reselecting a default, with an empty result left off

#### Scenario: Debug unavailable
- **WHEN** Debug is unavailable or unsupported for the selected app
- **THEN** the entire Debug block is hidden without hiding independent run warnings or errors

#### Scenario: App stopped or another workflow tab selected
- **WHEN** supported Debug is available and the app is stopped or changes workflow tab
- **THEN** the existing card and controls remain available and widgets show their no-data state

#### Scenario: Uncluttered header
- **WHEN** the app Debug card is shown
- **THEN** its layout control keeps an accessible name without a visible Profile label or Open Debug link

#### Scenario: Widget headings
- **WHEN** widgets render in the app panel, Debug page or hosted overlay
- **THEN** titles do not repeat source-group subtitles and the Debug library retains its groups

#### Scenario: Change profile while running
- **WHEN** the person explicitly changes an authorized running app's Debug selection
- **THEN** only that run's overlay changes and keeps its visibility; Stop discards the change without affecting future launches or packages

#### Scenario: Another app is running
- **WHEN** a person selects an app other than the running app
- **THEN** its cards and controls belong to that selected app and show no other app's live data

### Requirement: Packages carry the app's debug preset

A supported hosted package SHALL freeze the admitted enabled layouts and required card library, with a shortcut that works without the panel. A disabled or empty selection SHALL ship no debug config or card library. An online host SHALL not inject local overlay code or app assets into the published page.

#### Scenario: Packaged app with a preset
- **WHEN** an app using Performance is packaged for local hosted execution
- **THEN** its shortcut shows the frozen Performance cards without the panel

#### Scenario: Packaged app set to None
- **WHEN** Debug is Off or has no layouts at Build admission
- **THEN** the package holds no debug files and the shortcut does nothing
