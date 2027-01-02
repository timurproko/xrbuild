# app-library-parameters Specification

## Purpose

Allows consuming applications to discover, edit and retain component-library parameters through their ordinary project settings without bespoke settings UI or another app runtime.

## Requirements

### Requirement: Libraries declare exposed parameters without starting applications

A component-library app SHALL be able to declare typed, serializable parameters with defaults and supported values, and consumers SHALL name the libraries they use. Discovery SHALL not mount apps or request devices. The kinds SHALL be a choice, a `#rrggbb` colour, a toggle (`on` or `off`), several-of (values joined by `|`) and a value-less heading. A parameter MAY depend on sibling values and MAY declare `lock: 'next-start'`.

#### Scenario: Launcher consumes UI Kit
- **WHEN** the panel discovers Launcher and its UI Kit library reference
- **THEN** it discovers a Theme choice containing UI Kit's registered themes without starting either app

#### Scenario: Additional library or choice parameter
- **WHEN** another library or another choice parameter is declared and consumed
- **THEN** discovery and settings presentation work from those declarations without library-specific panel branches

#### Scenario: Colour parameter
- **WHEN** a library declares a colour parameter and a consumer maps it to a scene prop
- **THEN** Settings edits it with the shared colour picker, saves a lowercase `#rrggbb` value, applies it live during a run, and falls back to the declared default for an invalid saved value

#### Scenario: Conditional parameter
- **WHEN** a parameter declares that it applies only while a sibling parameter has a given value
- **THEN** Settings shows it only while that sibling has that value, and a declaration naming an unknown sibling or an invalid sibling value is invalid

#### Scenario: Invalid declaration or reference
- **WHEN** a declaration is malformed or references an unavailable library
- **THEN** discovery does not execute application code or silently resolve an unrelated library, and existing unrelated project settings remain intact

#### Scenario: Toggle and several-of parameters
- **WHEN** a library declares a toggle and a several-of parameter
- **THEN** Settings shows them, saves their values as strings, and falls back to the declared default for an invalid saved value

#### Scenario: Heading groups parameters
- **WHEN** a library declares headings among its parameters
- **THEN** Settings shows each heading in declaration order above the parameters that follow it, and no value is saved for it

#### Scenario: Next-start lock
- **WHEN** a parameter declares `lock: 'next-start'` and its app is running
- **THEN** Settings shows it disabled, and a save that changes its value is refused until the app is stopped

### Requirement: Consuming project settings show one conditional library tab

The separate Application card SHALL group parameters by each library that the current project consumes and that exposes parameters, including a library app consuming itself. Each library another app provides SHALL be one section of Application, which becomes one of its tabs when Application is collapsed; a library app's own library SHALL show under App. There SHALL NOT be a library or UI Kit tab in Runtime. Controls SHALL retain their existing conditions, values and edit restrictions.

#### Scenario: Launcher settings
- **WHEN** Launcher is selected and Runtime shows General
- **THEN** Application's UI Kit group shows the existing Theme control and its applicable companion controls

#### Scenario: Library app shows its own settings
- **WHEN** UI Kit is selected
- **THEN** Application exposes the project's declared Theme under App, including its existing supported live behavior, and folded it shows the tabs App and AI

#### Scenario: Another app's library keeps its name
- **WHEN** an app that consumes UI Kit and is not UI Kit is selected
- **THEN** its UI Kit parameters show under UI Kit

#### Scenario: App with no exposed library parameters
- **WHEN** the current app exposes no library parameters
- **THEN** Application is still present but no library groups or duplicate tabs are rendered

#### Scenario: Existing surfaces remain unchanged
- **WHEN** the user switches between Run, Publish and Build
- **THEN** the same consuming project's applicable library controls are available without changing the workflow action or adding controls to an app that does not expose them

### Requirement: Library selections belong to the consuming project

Selections SHALL save through the existing per-project settings path with its validation, serialization and conflict handling. They SHALL be scoped by consuming project, library and parameter, preserve unrelated settings, survive reopening and not modify library defaults or installed product sources. Absent selections SHALL use the consumer's declared default, then the library default.

#### Scenario: Independent consumers
- **WHEN** one consumer saves Accent and another retains Default
- **THEN** reopening each project's settings retains its own choice without changing the library or the other app

#### Scenario: Bundled consumer settings
- **WHEN** a bundled consumer saves a library selection
- **THEN** its existing writable effective project settings retain the choice without writing to installed bundled sources

#### Scenario: Invalid choice and stale save
- **WHEN** a save supplies an undeclared choice or a stale project revision
- **THEN** the existing settings error path rejects it without overwriting newer or unrelated settings

### Requirement: Runtime selections drive existing component props

Supported live-settings sessions SHALL apply saved parameter values without restarting the app; other launch paths SHALL apply them on next start. Theme selection SHALL drive the existing scene theme prop, retain app and interaction state, and keep the SDK as sole render owner. Missing managed settings SHALL preserve standalone defaults. Retired sessions SHALL not apply updates to unrelated apps.

#### Scenario: Launcher changes theme live
- **WHEN** Launcher is running in a supported managed live session and its Theme choice is saved
- **THEN** its existing scene changes between Default and Accent without a new mount, SDK runtime or reset of catalog, paging, capture or accepted navigation state

#### Scenario: Next start and standalone use
- **WHEN** a consumer starts after saving a choice on a path without live delivery, or starts standalone without managed settings
- **THEN** it uses the saved choice on the former path and its declared default on the latter

#### Scenario: Session retirement
- **WHEN** an app session stops or another project becomes active
- **THEN** the retired session cannot read or apply the replacement project's values and its subscriptions are released

### Requirement: Settings changed during a run are temporary

While an app runs, a change to a live-capable setting (library parameters) SHALL apply to that run only: it SHALL reach the running app without restarting it and SHALL NOT be saved. Stopping the app, or starting another run, SHALL drop temporary values so the App card and the next run show the saved values. Next-start settings SHALL be locked while the app runs. One panel mechanism SHALL hold temporary values for every live-capable kind of setting.

#### Scenario: Trying a theme while the app runs
- **WHEN** the person changes the Theme in the App card while the app runs
- **THEN** the running app switches theme in place, nothing is written to the project, and after Stop the App card shows the saved theme again

#### Scenario: Setting that needs a restart
- **WHEN** the app runs
- **THEN** Platform, Display, Input and other next-start settings are locked with a note to stop the app first

### Requirement: A library names its settings tab

A component library MAY declare `componentLibrary.label`, a non-blank text of at most 160 characters. Another app's App card SHALL title the library's section and tab with it, and with the library app's name when it is absent. The library app's own App card SHALL show the library's parameters under App. A blank label SHALL make the declaration invalid.

#### Scenario: Labelled library
- **WHEN** a library app named Voice Assistant declares the label Voice
- **THEN** its tab in a consuming app's App card reads Voice

#### Scenario: Unlabelled library
- **WHEN** a library declares no label
- **THEN** its tab reads the library app's name

#### Scenario: The library app itself
- **WHEN** the library app is selected
- **THEN** its library's parameters show under App, and no tab reads the library's label or name

### Requirement: Lines part library sub-headings

In a library's settings, a line SHALL part each sub-heading from the settings before it, and no line SHALL stand above the first sub-heading.

#### Scenario: Two sub-headings
- **WHEN** a library declares the sub-headings Understanding and Performance
- **THEN** a line stands between them and none above Understanding

### Requirement: A library can declare a device list

A library parameter of type `device` with source `audio-input` SHALL be drawn in Settings as a dropdown whose first entry is System default and whose other entries are the microphones of the computer showing Settings, each by its short name. It SHALL save `default` or `device:<name>` with the full name and refuse any other value. On Headset it SHALL show the headset's own microphone, disabled. Only the person's opening of the dropdown or its Refresh SHALL ask the browser for the microphone.

#### Scenario: A microphone is chosen
- **WHEN** a microphone is picked from the list
- **THEN** its full name is saved for that app as `device:<name>`, the app reads it as a setting, and the closed dropdown shows its short name

#### Scenario: Names are shown short
- **WHEN** the computer has a microphone named `Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)`
- **THEN** the list and the closed dropdown show it as Elgato Wave:3 MK.2, the name in its first brackets, and a name without brackets shows whole

#### Scenario: Two names would read the same
- **WHEN** two microphones have the same name in their first brackets
- **THEN** both are shown by their whole names

#### Scenario: A chosen microphone is unplugged
- **WHEN** the browser shows the names and the saved microphone is not in the computer's list
- **THEN** it stays listed as not connected and stays chosen

#### Scenario: A microphone chosen on this computer while the app runs on a headset
- **WHEN** the app's platform is a headset and its saved microphone is one of this computer's
- **THEN** the dropdown shows Headset microphone, the choice stays saved without reading not connected, and no small tab or library tab shows a warning dot for it

#### Scenario: The microphones change
- **WHEN** a microphone is plugged in or out
- **THEN** the list reads the microphones again and keeps its value, and an open list stays open

#### Scenario: The list is loading
- **WHEN** the computer's microphones are first being read
- **THEN** the dropdown keeps its last value and is disabled, showing Refreshing, and no other control changes

#### Scenario: Names are hidden until allowed
- **GIVEN** the browser hides microphone names and loading the page asked nothing
- **WHEN** the person opens the dropdown
- **THEN** it opens showing System default and the browser asks for the microphone at the same moment
- **AND** once the person allows it, the open list fills with the names without closing, the microphone is closed once they are read, and later openings show them without asking

#### Scenario: The question is closed
- **GIVEN** the browser asked for the microphone
- **WHEN** the person closes the question without answering
- **THEN** System default stays usable, a line under the dropdown says why no names are listed and how to allow it, and the next opening asks again

#### Scenario: The question is refused
- **GIVEN** the browser asked for the microphone
- **WHEN** the person refuses
- **THEN** System default stays usable, a line under the dropdown says to allow the microphone from the address bar, and later openings do not ask

#### Scenario: Refresh asks while names are hidden
- **GIVEN** the browser hides microphone names and the person has not refused its question, or closed it
- **WHEN** the person right-clicks the dropdown, or presses its context-menu key or Shift+F10, and chooses Refresh
- **THEN** the browser asks for the microphone while the dropdown shows Refreshing, disabled
- **AND** once the person allows it, the list holds the names and the microphone is closed once they are read

#### Scenario: Refresh once names are shown
- **GIVEN** the browser shows the microphone names
- **WHEN** the person chooses Refresh
- **THEN** the list reads the microphones again without asking, and lists one plugged in since

#### Scenario: Refresh after a refusal
- **GIVEN** the person refused the browser's question
- **WHEN** the person chooses Refresh
- **THEN** the browser is not asked, the list reads the microphones again, and the line about the address bar stays

#### Scenario: Headset uses its own microphone
- **WHEN** Headset is the chosen platform
- **THEN** the dropdown shows Headset microphone, disabled, with no line, warning or Refresh, and the browser is not asked
- **AND** the saved microphone stays, and Desktop and Browser show it again

### Requirement: A library can group its parameters into small tabs

A library heading MAY add `subtab: true`. Each such heading SHALL be one small tab of the library's section holding the parameters after it up to the next one; other headings SHALL stay sub-headings, and parameters before the first SHALL stay above the small tabs, always shown. `subtab` SHALL be allowed only on a heading, only as `true`, without `when`, at most 8 times per library.

#### Scenario: Small tabs under a pinned setting
- **WHEN** a library declares Voice control, then the headings General and Audio with `subtab: true`, and a plain heading Understanding after General's first setting
- **THEN** its section shows Voice control above the small tabs General and Audio, and General shows Understanding as a sub-heading

#### Scenario: Hidden small tab keeps its settings live
- **WHEN** the app runs while Audio, holding a next-start setting, is not shown
- **THEN** that setting is locked all the same, and Stop unlocks it and restores the saved values

#### Scenario: A chosen microphone is not connected
- **WHEN** the microphone chosen in a small tab is not connected
- **THEN** that small tab and the library's tab show a warning dot

#### Scenario: A pick is kept per library
- **WHEN** the person picks a library's Audio small tab
- **THEN** this browser keeps it for that library alone, and shows the first small tab while none is kept or the kept one is gone

#### Scenario: Invalid subtab declaration
- **WHEN** a library marks `subtab` on a parameter that is not a heading, as anything but `true`, on a heading with `when`, or on more than 8 headings
- **THEN** the declaration is invalid in both the runtime's check and the panel's manifest validation

### Requirement: A dropdown's own colour follows it

A colour parameter declared right after a single-choice parameter, with a condition naming only that choice, SHALL be drawn as a swatch right after that dropdown, inside its field with the gap Pointer's Mode swatch has, and with no label or column of its own. Its error SHALL show as the field's error. Any other colour parameter SHALL keep its own labelled field.

#### Scenario: UI Kit's Accent colour
- **WHEN** UI Kit or an app consuming its Theme and Color shows Theme set to Accent
- **THEN** the Color swatch sits right after the Theme dropdown, with no Color label, and a screen reader names it Choose color

#### Scenario: Another theme
- **WHEN** Theme is set to a theme other than Accent
- **THEN** no swatch shows and the Theme dropdown fills its field

### Requirement: A choice can offer what a several-of chose

A choice MAY declare `optionsFrom` naming a several-of sibling. Settings SHALL then offer only the values chosen in that sibling and the choice's options the sibling does not declare. Its default SHALL be such an option. A value the sibling no longer holds SHALL read as the default, and a change that drops it SHALL save the default with it.

#### Scenario: Two languages chosen
- **WHEN** Languages holds English and Russian and Spoken language follows it
- **THEN** Spoken language offers Detect automatically, English and Russian

#### Scenario: The chosen value is dropped
- **WHEN** Spoken language is Ukrainian and Ukrainian is removed from Languages
- **THEN** Spoken language shows and saves Detect automatically, and a running app reads Detect automatically

#### Scenario: Invalid declaration
- **WHEN** `optionsFrom` is on another kind, names itself, names a sibling that is not a several-of, or the default is an option that sibling declares
- **THEN** the library declaration is invalid

### Requirement: A library can declare items required before a run

A library MAY list at most 8 `required` items, each with a unique kebab-case `id`, a `label` and the `subtab` heading that draws it. XR Build SHALL read each as needed, in progress, ready or failed, and an id it does not check as failed. While one is not ready, Play SHALL be disabled with a tooltip naming it and its tab, that small tab and the library's tab SHALL show a warning dot, and a run or preview SHALL be refused.

#### Scenario: An item is not ready
- **WHEN** an app uses a library whose Calibration item, drawn in its Setup small tab, is not ready
- **THEN** Play is disabled with the tooltip Calibration not ready: see Scanner > Setup
- **AND** only Setup and the library's tab show a warning dot, with no Prerequisites block and no Prerequisite label

#### Scenario: The item becomes ready
- **WHEN** the item reads ready
- **THEN** the dots go and Play starts the app

#### Scenario: A run starts before the page knows
- **WHEN** a run or preview starts while an item is not ready
- **THEN** the server refuses it with 409 and the waiting items, and the page opens the item's small tab without an error window
- **AND** a real failure of the run still opens the error window

#### Scenario: An id XR Build does not check
- **WHEN** a library declares an item whose id this version of XR Build does not check
- **THEN** the item reads failed and Play stays disabled

#### Scenario: Invalid required declaration
- **WHEN** `required` is not a list, has more than 8 items, a malformed or repeated id, a blank label, or a `subtab` that names no small-tab heading
- **THEN** the declaration is invalid in both the runtime's check and the panel's manifest validation
