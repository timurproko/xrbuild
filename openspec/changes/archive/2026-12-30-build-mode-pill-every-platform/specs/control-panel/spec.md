## MODIFIED Requirements

### Requirement: Shared tab-block motion and bright selection

Selected tab text/icons and sidebar choices SHALL use the theme foreground, white in dark mode. Pointer and keyboard tab changes SHALL reuse the shared 220ms card/sidebar height transition. Rapid switches SHALL retarget; reduced motion SHALL skip interpolation. Cleanup SHALL restore natural sizing and scrolling without transient scrollbar flashes or clipped underlines.

#### Scenario: Compact sidebar tab change
- **WHEN** the person switches Hands, Debug or another tabbed block between different content heights
- **THEN** its container animates to the new height without transient scrollbars or losing the selected underline

#### Scenario: Interrupted motion and cleanup
- **WHEN** tabs switch rapidly, reduced motion is enabled or an animated block is disposed
- **THEN** motion retargets from its current height or skips interpolation, and completion or disposal restores natural sizing and scrolling

#### Scenario: App card tab change
- **WHEN** the person switches an app's Run, Build or Publish tab by pointer or keyboard
- **THEN** the app card eases to the new tab's height with the same transition as the Runtime card's tabs, and ends at that tab's natural height

### Requirement: Embed stays usable during a platform save

The Build package mode dropdown (Embedded or Published) SHALL stay enabled while a platform choice for the same app is being saved. A choice made during that save SHALL be shown immediately and SHALL be written only after the platform save completes, onto the saved manifest, so neither write undoes the other.

#### Scenario: Toggling during the save

- **WHEN** a platform save is pending and the person changes the package mode
- **THEN** the dropdown shows the new mode, no second manifest write starts until the platform save completes, and both the platform and the package mode are then saved

### Requirement: The chosen platform answers hover
The chosen platform segment, a checked toggle pill such as Dev server and a pill dropdown showing its choice such as Embedded SHALL answer hover with the same lighter fill as the selected app in the list, with an accent edge.

#### Scenario: Hovering the chosen platform
- **GIVEN** Desktop is the chosen platform
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

#### Scenario: Hovering a checked toggle pill
- **GIVEN** Dev server is checked
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

#### Scenario: Hovering a chosen pill dropdown
- **GIVEN** Build shows Embedded as the package mode
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

### Requirement: Embedded answers one press at a time

While its own choice is being saved, the Build package mode dropdown SHALL show a spinner and SHALL take no further press, so each choice saves exactly once and a quick second press never changes it back.

#### Scenario: Pressing again during the save

- **GIVEN** the person chose Published and its save is still in progress
- **WHEN** they press the dropdown again
- **THEN** it keeps spinning, shows Published and opens no list, and after the save it stays Published with one manifest write made
