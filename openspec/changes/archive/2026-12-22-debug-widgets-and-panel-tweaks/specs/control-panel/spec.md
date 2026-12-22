## ADDED Requirements

### Requirement: Presets icons mark Custom values alike

Every presets icon, in the Apps Settings header, on the Hands page and on the Debug page, SHALL mark Custom values (values that match no preset) with the same dot in the theme's accent color.

#### Scenario: Custom values on each page
- **WHEN** the values in use match no preset on the Apps Settings header, the Hands page or the Debug page
- **THEN** that page's presets icon carries a dot in the accent color, the same on all three

## MODIFIED Requirements

### Requirement: Rate widgets stay in the header

On Apps and Hands, the header's frame-rate and hand-tracking widgets SHALL stay visible beside the run control when nothing runs, reading -- instead of disappearing, so the header keeps one layout. Both SHALL read in fps, the render widget with a screen icon and the tracking widget with the hand icon, in the unit's muted grey.

#### Scenario: Nothing running
- **WHEN** no app or Hands session runs
- **THEN** the header still shows the render and tracking fps widgets, each with its icon, and --

### Requirement: Run rates show once the run has started

The header render and tracking fps meters SHALL read -- while no app runs and SHALL stay -- when a run starts until the app has drawn frames steadily for one second, never showing the previous run's or warm-up values. Tracking fps SHALL also wait for hand tracking to run; failed hand states SHALL still show at once.

#### Scenario: Starting an app
- **WHEN** an app starts after a previous run and first reports warm-up rates
- **THEN** both meters read -- until it has drawn steadily for a second, then show its current rates

### Requirement: Shared idle header-rate widgets

Apps and Hands SHALL use one shared header-rate widget and shared styling. Idle render and tracking fps values SHALL read -- in the fps label's color, with identical chip dimensions, padding, gap and font properties. Live rates SHALL read in whole numbers. Hands SHALL not depend on viewer readiness to mount it. Thresholds, tooltips and rate visibility SHALL keep their semantics. Pages without header rates SHALL not gain them.

#### Scenario: Idle Apps and Hands
- **WHEN** both pages are idle under the same viewport and theme
- **THEN** their corresponding render and tracking chips, both in fps with their icons, have exactly equal computed styling and sizes, identical value markup and -- placeholders in the fps label's color

#### Scenario: Whole-number rates
- **WHEN** a running app renders at 59.94 fps while hands track at 28.2 fps
- **THEN** the header reads 60 fps and 28 fps

#### Scenario: Live rates update
- **WHEN** current rates change without changing the displayed rate set
- **THEN** values update in the existing chip nodes without resetting hover or replacing the dock

#### Scenario: Other core page headers
- **WHEN** Debug, Cameras, Plugins, Settings or Design opens
- **THEN** it retains its current header without adding an fps or Hz dock

### Requirement: Restarts are quiet

No panel restart path (manual Restart from More, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away, one status-bar label reading `Reloading...` SHALL appear beside More, and the page SHALL stay visible, scrollable and readable. A restart that would stop a running app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready and the label clears without an inline Restart badge
- **AND** the label uses the console labels’ text size, with a square spinner sized to one em

#### Scenario: Reloading takes the maintenance item's place
- **GIVEN** the status bar shows Update with its dot and label
- **WHEN** the panel restarts and the bar shows Reloading... instead
- **THEN** the spinner is centered where the dot was and the Reloading... text starts where the Update label did

### Requirement: Settings show what a run actually uses

A plugin's runtime setting MAY declare `inUse`: a pattern for its provider's hand status text and a short label containing `{1}`. An app's Hands section SHALL show that label after the preset status as a neutral chip with `{1}` from the selected value, and as a green chip with the reported value while a run reports matching status text; Settings SHALL show the reported label after the field's control during that run. Invalid declarations SHALL be rejected.

#### Scenario: Library version in use

- **GIVEN** the tracker's library setting declares what it reports when its library loads
- **WHEN** an app runs and the tracker reports the loaded library version
- **THEN** the Hands section shows that version as a green chip after the preset status, and Settings shows it after the library dropdown

#### Scenario: No run yet

- **WHEN** no app is running
- **THEN** the Hands section shows the selected library version as a neutral chip, and Settings shows no label after the field

#### Scenario: Selected value spelled as its option

- **GIVEN** a select's option label, less a trailing note in parentheses, differs from its value only in case, such as `tensorrt` labelled "TensorRT (experimental)"
- **WHEN** no app is running and that option is selected
- **THEN** the Hands section's neutral chip shows the label's spelling, "TensorRT", and a label worded otherwise leaves the value
