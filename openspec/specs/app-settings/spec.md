# app-settings Specification

## Purpose

Lets an app expose its own parameters in the panel and consume their values consistently in standalone, managed and delivered runs.

## Requirements

### Requirement: Apps declare typed settings without running code

An app SHALL be able to declare an ordered list of settings in its manifest. Each setting SHALL have a unique stable ID, display label, type and valid default. Supported types SHALL be an enum with labelled choices, a boolean toggle, a finite number with minimum, maximum and step, and single-line text with optional maximum length and HTTP(S) URL format. Discovery SHALL validate declarations without executing app code.

#### Scenario: Settings for different purposes

- **WHEN** an app declares a palette choice, a sound toggle and a volume range
- **THEN** discovery exposes their labels, types, defaults and valid values in declaration order

#### Scenario: Invalid manifest data

- **WHEN** a manifest contains duplicate IDs, invalid defaults, malformed constraints or saved values outside its declaration
- **THEN** the panel reports the offending fields through manifest validation and does not expose unchecked controls or values

### Requirement: One conditional App settings section

The Apps page SHALL show one Application card below compact or expanded Runtime. Only a valid non-empty declaration generates app-defined controls, in declaration order. App-owned bindings and exposed component controls stay in Application and outside Run presets. Bundled product sources remain read-only, with their settings editable through the app's managed working or live state.

#### Scenario: Switch between apps
- **WHEN** the person switches to an app with different, empty or absent settings declarations
- **THEN** Application stays available and shows only that app's applicable controls, with no inherited controls or empty feature subgroups
- **AND** if no controls apply, the card says “No app settings.”

#### Scenario: A component library named App
- **WHEN** the app declares controls and exposes parameters from a library named App
- **THEN** distinguishable groups share one Application card and the controls retain separate saved values

#### Scenario: Headset app
- **WHEN** Headset is the current Run platform and the app declares settings
- **THEN** its settings remain accessible in Application independently of the applicable Runtime tabs

#### Scenario: Read-only bundled app
- **WHEN** a person edits declared settings on an installed bundled app
- **THEN** an idle save uses a writable working copy and a live edit uses the active run's temporary settings, without changing bundled source files

### Requirement: Idle edits save only to the selected app

When the app is idle, a valid edit SHALL be saved to that app's stored values through the normal manifest validation and conflict checks. An unset value SHALL use the declared default. Edits SHALL preserve unrelated fields and SHALL NOT modify the declaration or another app.

#### Scenario: Reopen after saving

- **WHEN** the person changes an enum choice while the app is idle and reopens the panel
- **THEN** the saved choice is shown and used on the next launch, and unedited controls use their saved values or defaults

#### Scenario: Invalid or conflicting write

- **WHEN** a write supplies an undeclared setting, a wrongly typed or off-step value, or conflicts with a newer change to the manifest
- **THEN** it is refused with guidance and does not overwrite stored settings

### Requirement: Live edits affect one authorized managed run

An active managed run SHALL start with the saved effective values. An edit SHALL update only the named run's temporary values and reach its app without a restart; it SHALL NOT save to the manifest. The panel and runtime SHALL reuse the existing managed run identity and live-settings transport. Stop SHALL discard the temporary values.

#### Scenario: Edit two parameters during a run

- **WHEN** the person changes two different App settings and reloads the panel during the run
- **THEN** each value reaches the running app and both remain visible after reload without affecting Render or disk
- **AND** after Stop the panel and next run use the saved values again

#### Scenario: Retired or unrelated run

- **WHEN** an edit for an ended run arrives, or a page polls with missing, retired or unrelated run credentials
- **THEN** the request is refused without saving or exposing app settings to the wrong run

### Requirement: Runtime reads effective values and notifies on change

An opted-in app SHALL be able to synchronously read a setting by ID and subscribe to changes. Initial resolution SHALL use valid launch values, then valid deployed values, then declaration defaults. The runtime SHALL notify only for changed values, preserve the last valid values on an invalid poll, and release live subscriptions at teardown.

#### Scenario: App runs standalone

- **WHEN** an app initializes without managed launch values or a deployment stamp
- **THEN** the declared defaults are immediately readable without contacting a panel

#### Scenario: Temporary live changes

- **WHEN** an authorized run receives a different valid snapshot followed by the same snapshot again
- **THEN** subscribed app code observes the change once and an unsubscribed or disposed listener receives nothing further

#### Scenario: App with no settings

- **WHEN** an app does not declare or opt into app settings
- **THEN** it needs no source changes and the feature adds no polling or deploy metadata

### Requirement: Delivery freezes saved App values in its page

Build with embedded content and Publish SHALL stamp the saved effective values into their delivered page, not into source or shared build output. A package that opens a published page, including Headset, SHALL use that release's stamp. Build SHALL NOT display a re-publishing hint for App settings.

#### Scenario: Embedded package on another machine

- **WHEN** an embedded package is built from saved settings and later run with no panel
- **THEN** the app reads the values frozen at build time without polling

#### Scenario: Change settings after publishing

- **WHEN** the person changes a saved setting after publishing and opens the same published page or rebuilds a published-only launcher
- **THEN** the old release keeps its values until the app is re-published
- **AND** a launcher at the same address sees the new values on its next page load after re-publication

### Requirement: Text settings commit and travel as strings

The App section SHALL display a labelled single-line input for each text setting and commit changed text on blur or Enter. Text SHALL remain a string, obey the declared constraints and fit the bounded settings payload. It SHALL use the same idle save, launch, deployment and run-scoped live paths as other settings.

#### Scenario: Ordinary text

- **WHEN** text includes spaces, punctuation or non-ASCII characters and remains within the limits
- **THEN** the input displays and commits the exact text without interpreting it as markup or coercing it to another type; unformatted text can be empty

#### Scenario: Commit only on blur or Enter

- **WHEN** the person types in the App input, then leaves it or presses Enter
- **THEN** typing sends no change, and the commit sends only one valid changed value without submitting unrelated fields

#### Scenario: URL and length constraints

- **WHEN** a URL setting receives an absolute HTTP or HTTPS URL within both limits
- **THEN** the exact string is accepted without loading the URL
- **WHEN** a declaration or edit supplies an invalid length, an unsupported format, a relative or non-HTTP(S) URL, or exceeds the effective settings payload limit
- **THEN** it is rejected with a field error or actionable size explanation and the last valid value remains authoritative

#### Scenario: Text from saved value to live override

- **WHEN** a person saves valid text while idle, launches the app, and then changes the text during that authorized run
- **THEN** the app reads the saved text at startup and receives the changed string through its normal setting subscription without a restart; Stop restores the saved text
- **AND** the app can update its own UI from that subscription without the panel interpreting the text

#### Scenario: Text delivered for offline use

- **WHEN** an app with saved text is packaged with embedded content or published
- **THEN** its delivered page reads the saved string from the deployment stamp without treating its contents as script

### Requirement: Bounded number settings can opt into a slider

A number declaration SHALL accept optional `control: "slider"` and an optional plain-text `unit` suffix. The App section SHALL show the standard accessible slider beside the stepper when requested and the bounds define a usable range; the stepper alone SHALL show the number, and only a declared unit SHALL follow the slider. The default control SHALL remain the number input; missing bounds SHALL NOT opt a field into a slider or bypass manifest validation. Values SHALL remain numbers.

#### Scenario: Volume slider with a unit
- **WHEN** an app declares a 0–100 number setting with step 1, default 60, `control: "slider"` and `unit: "%"`
- **THEN** the panel exposes a slider named by the setting's label, shows `60` in the stepper and only `%` after the slider, and reports `60%` as the slider's accessible current value
- **AND** pointer and keyboard changes update the stepper and accessible value immediately, remain within bounds, and move in declared steps

#### Scenario: Slider without a unit
- **WHEN** an app declares a slider number setting without a `unit`
- **THEN** nothing follows the slider, and the slider takes the row's remaining width

#### Scenario: Legacy or fixed number setting
- **WHEN** a valid number declaration omits `control` or has no adjustable span
- **THEN** the panel uses the existing number input

#### Scenario: Idle save and managed live edit
- **WHEN** the person adjusts a slider while idle or during an authorized managed run
- **THEN** the committed idle value saves as a number, while a running app receives temporary updates through the existing run-scoped path and Stop restores the saved value

#### Scenario: Read-only app
- **WHEN** a read-only app declares an App slider
- **THEN** its stepper and slider display the effective value without allowing edits

### Requirement: Apps group their settings into sections

Application's sections SHALL be General, holding the app's own settings that no declared section names and then its own library's, then each section declared in `appSettingSections`, in order, then each other app's library, then Controllers. Sections marked `subtab` SHALL instead be small tabs of the first section, after General. A section with no applicable controls SHALL be omitted. The panel reads `appSettingSections`; the app's runtime never receives it.

#### Scenario: Declared sections
- **WHEN** an app that consumes UI Kit declares a Layout setting and a Sound section holding its Music and Volume settings
- **THEN** Application shows General with Layout, Sound with Music and Volume, then UI Kit, and folded it shows them as the tabs General, Sound and UI Kit

#### Scenario: No declared sections
- **WHEN** an app declares settings and no `appSettingSections`
- **THEN** Application shows all of them under General

#### Scenario: An app that is its own library
- **WHEN** a library app that consumes its own library is selected
- **THEN** its library's parameters show in the first section, after the settings it declares itself, and folded there is one App tab and no tab named for the library
- **AND** a kept pick of the library's former tab opens the first tab

### Requirement: App setting sections are validated

A manifest MAY declare at most 8 app setting sections. Each SHALL have only a plain-text label of 1 to 32 characters other than General, unique regardless of case, the IDs of one or more declared settings, each in one section only, and optionally `subtab`, which SHALL be `true` when present. Manifest validation SHALL refuse any other list.

#### Scenario: Invalid sections
- **WHEN** a manifest's `appSettingSections` names an undeclared setting, repeats a setting or a label, or uses the label General
- **THEN** manifest validation refuses it with guidance and the stored manifest is unchanged

#### Scenario: Invalid subtab
- **WHEN** a section's `subtab` is anything but `true`, or a section has a key other than `label`, `settings` and `subtab`
- **THEN** manifest validation refuses it, naming the field

### Requirement: Sections can be small tabs of the App tab

A section in `appSettingSections` MAY add `subtab: true`. With at least one, Application's first tab SHALL show small tabs at its top: General with the settings no section names, left out when empty, then each `subtab` section in its listed order. Other sections SHALL stay tabs of their own. Each small tab's settings SHALL stay drawn while another is shown, so they save, change live and return at Stop as before.

#### Scenario: General and Audio
- **WHEN** an app declares Layout and Lighting with no section and a section Audio with `subtab: true` holding Master volume and Music
- **THEN** the App tab shows the small tabs General, with Layout and Lighting, and Audio, with Master volume and Music, in both the folded and expanded card

#### Scenario: A pick is kept in this browser
- **WHEN** the person picks Audio and opens the app again in the same browser
- **THEN** Audio is shown, and before any pick, or with a kept small tab that no longer exists, the first small tab is shown without changing what is kept

#### Scenario: A setting with an error
- **WHEN** a setting in a small tab has an error
- **THEN** that small tab and the App tab show a warning dot

#### Scenario: No subtab section
- **WHEN** an app's sections have no `subtab`
- **THEN** Application shows its tabs as before, with no small tabs
