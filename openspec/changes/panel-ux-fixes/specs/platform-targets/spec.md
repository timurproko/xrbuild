# Platform workflow UX delta

## ADDED Requirements

### Requirement: Platform order uses shared position slots

The panel SHALL use one saved slot order across Run and Build, mapping their platform identities through declaration data. Unmapped platforms SHALL follow mapped platforms in declaration order. Migration SHALL prefer the old Run order, then legacy shared order, then default, without writes on read.

#### Scenario: Drag across paired surfaces
- **WHEN** the person moves Headset before Desktop on Run
- **THEN** Build also places Headset before Desktop
- **AND** moving Station first on Build places Browser first on Run

#### Scenario: Quick drags and failed save
- **WHEN** two cross-surface drags overlap and the newest save fails
- **THEN** both surfaces restore the same last confirmed slot order
- **AND** a successful shared order survives a fresh browser

### Requirement: Platform dragging preserves the existing presentation

Platform dragging SHALL move order immediately on release anywhere using pointer position, retain native drag visuals and clear dragging state on completion or cancellation. Saving SHALL not replace fields or show Refreshing; a no-op SHALL not write.

#### Scenario: Release past the last tab
- **WHEN** the person drags a platform past the last tab and releases in empty space
- **THEN** the new order appears before its save reply without dimming or field replacement

#### Scenario: Cancel or remain in place
- **WHEN** the person cancels with Escape or drops at the unchanged position
- **THEN** drag indicators clear and no order write occurs

### Requirement: Paired labels retain main button geometry

Platform buttons SHALL retain main's direct labels, layout, font, centring, 6px vertical and 12px horizontal padding, and 36px normal height. Only differing Run/Build labels in a shared slot SHALL receive a minimum width equal to the rounded-up wider natural label measurement, after fonts are ready and when font or zoom changes.

#### Scenario: Switch between Run and Build
- **WHEN** Browser and Station occupy their shared slot at ordinary or narrow window width
- **THEN** their button widths and total Platform control widths match
- **AND** Desktop and Headset retain natural widths and no measurement spans appear in buttons

### Requirement: Project tools stays compact and aligned

The upper Project tools trigger SHALL use the existing three-dots icon without changing the lower gear. Its menu SHALL use preset-menu end alignment, gap and collision handling. Folder actions SHALL be first, with ellipsis labels, silent pending feedback and normal errors; plugin-folder feedback SHALL be unchanged.

#### Scenario: Open project tools on each surface
- **WHEN** the person opens Project tools on Run, Build or Publish
- **THEN** its right edge is flush with the trigger and it stays inside the card at ordinary and narrow widths
- **AND** Run opens the project folder, Build opens the package folder when available, and Publish omits the folder action

#### Scenario: Missing manifest or folder failure
- **WHEN** the project has no manifest or its folder endpoint fails
- **THEN** folder access remains available in a single-item menu and failures use the normal error message
- **AND** no project or package Opening pill appears

### Requirement: One declaration owns effective run settings

Built-in Browser/Desktop and declaring platform plugins SHALL use one run declaration for field labels, controls, ordered choices, defaults, visibility, preset/development flags, summaries and supported tools. The approved public API SHALL be typed, versioned and documented; absent declarations SHALL retain compatible behavior.

#### Scenario: Compare fields, modal, presets and tags
- **WHEN** any supported platform's fields are edited and its preset modal is opened
- **THEN** fields and modal match immediately, preset keys match except development-only fields, and tags equal visible normalized selections
- **AND** switching platforms does not leak another platform's raw values

### Requirement: Run presets and parameter layout stay consistent

Browser SHALL have a first RUN section and standard preset controls like other supported platforms. Dropdowns SHALL keep standard half-row widths, with switches on a following left-packed line in Run and the modal. Fullscreen and 2D SHALL be labelled switches, retaining forced-state explanations; only Dev server SHALL remain on the Platform row.

#### Scenario: Conditional headset fields
- **WHEN** Input changes among None, Hands, Controllers and both
- **THEN** Input keeps the same half-row width, Controller models appears only for Controllers with Off first, and Hand ray appears below Input only for Hands
- **AND** the modal has the same fields immediately and no completed save leaves Input busy

#### Scenario: Development option and preset comparison
- **WHEN** the person changes only Dev server
- **THEN** it is absent from modal, preset payload and summary and does not make the preset Custom

### Requirement: Boolean tags represent enabled visible values only

A visible boolean run parameter SHALL emit its label only when true; false or hidden parameters SHALL emit no tag. Enumeration tags SHALL use actual selected value labels, not inverse boolean labels.

#### Scenario: Toggle Hand ray
- **WHEN** Hands is selected and Hand ray changes from off to on
- **THEN** the summary adds Hand ray without on/off wording
- **AND** turning it off or hiding it removes the tag

### Requirement: Surface tools reflect existing runtime support

Headset Run SHALL be disabled with an unsupported-run explanation and refused before preparation or job admission. Headset Build SHALL expose RUN and conditional LEFT/RIGHT settings with one clean header icon and no loose run controls. Debug SHALL use declared existing overlay support; Publish SHALL omit the entire lower settings card.

#### Scenario: Select a workflow surface
- **WHEN** the person selects Headset Run, Headset Build, native Debug-capable settings or Publish
- **THEN** the UI respectively refuses headset launch, offers saved build run settings, exposes only supported Debug tools, or omits lower settings
- **AND** Browser/Desktop launch availability and existing Embedded controls remain intact

### Requirement: Headset Start in preserves its scalar everywhere

Headset run settings SHALL declare Start in with immersive and framed values, defaulting to immersive when absent, and always show the selected value tag. Presets, Custom and build requests SHALL preserve headset.startMode. The input-only type SHALL not acquire this run-setting scalar.

#### Scenario: Save and apply start mode
- **WHEN** the person selects Framed and saves or applies a headset run preset
- **THEN** the modal, Custom comparison, summary and run.headset.startMode agree with presets[].headset.startMode and app.json headset.startMode
- **AND** this UI contract does not add packaging or runtime behavior

### Requirement: Feature-owned tabs follow effective selections

Settings tabs SHALL exist only while their owning input or feature is selected in effective run settings, using the same declared mechanism on all platforms. Hiding an active tab SHALL select and remember RUN. Failed saves SHALL restore tab visibility with the field value.

#### Scenario: Edit headset Input while a mapping tab is active
- **WHEN** Controllers is unticked on Run while LEFT or RIGHT is active
- **THEN** both mapping tabs disappear immediately and RUN becomes selected without waiting for the save
- **AND** reload does not restore a hidden active tab and selecting Controllers restores the tabs after RUN

#### Scenario: Change the Headset Build preset
- **WHEN** the person switches between run presets with and without Controllers, including Custom with None
- **THEN** LEFT and RIGHT track the effective preset Input immediately
- **AND** a failed change restores their visibility together with Input

#### Scenario: Other platforms use the same feature rule
- **WHEN** Mouse or Hands is not selected in a platform's effective inputs
- **THEN** its MOUSE or HANDS settings tab is absent through the same declaration mechanism

### Requirement: Run and Build share the selected platform slot
Run and Build SHALL show one selected platform per project, matched by slot of the shared slot table: Desktop with Desktop, Headset with Headset, Browser on Run with Station on Build. The selection SHALL apply when switching surface without showing the old one, persist across reloads, and be stored once in place of the per-surface choices, read from the Run choice first until first set.

#### Scenario: Switch surface after choosing a platform
- **WHEN** the person selects Headset on Run, or Station on Build, and switches surface
- **THEN** the other surface shows Headset, or Browser, from its first frame, with its fields, tabs, chips and presets
- **AND** the selection is the same after a reload

#### Scenario: A surface does not offer the slot's platform
- **WHEN** the selected slot's platform is not offered on a surface for this project
- **THEN** that surface shows its first platform without changing the shared selection, and going back restores the slot's platform

#### Scenario: Saving the platform fails
- **WHEN** a platform save fails or is refused
- **THEN** both surfaces show the previous platform again
