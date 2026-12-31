## MODIFIED Requirements

### Requirement: Shared tab-block motion and bright selection

Selected tab text/icons and sidebar choices SHALL use the theme foreground, white in dark mode. Pointer and keyboard tab changes, and folding or unfolding the Runtime or App card or the app card's Builds or Live list, SHALL reuse the shared 220ms height transition on that card or sidebar. Rapid switches SHALL retarget; reduced motion SHALL skip interpolation. Cleanup SHALL restore natural sizing and scrolling without transient scrollbar flashes or clipped underlines.

#### Scenario: Compact sidebar tab change
- **WHEN** the person switches Hands, Debug or another tabbed block between different content heights
- **THEN** its container animates to the new height without transient scrollbars or losing the selected underline

#### Scenario: Interrupted motion and cleanup
- **WHEN** tabs switch rapidly, reduced motion is enabled or an animated block is disposed
- **THEN** motion retargets from its current height or skips interpolation, and completion or disposal restores natural sizing and scrolling

#### Scenario: App card tab change
- **WHEN** the person switches an app's Run, Build or Publish tab by pointer or keyboard
- **THEN** the app card eases to the new tab's height with the same transition as the Runtime card's tabs, and ends at that tab's natural height

#### Scenario: Runtime or App card fold
- **WHEN** the person folds or unfolds the Runtime or App card with its chevron
- **THEN** that card eases to its new height with the same transition as a tab switch, what is below it follows its edge on every frame, and it ends at its natural height

#### Scenario: Builds or Live list fold
- **WHEN** the person folds or unfolds the Builds list on Build or the Live list on Publish with its chevron
- **THEN** the app card eases to its new height with the same transition as its tab switch, the Runtime card below follows its edge on every frame, and with reduced motion the card takes its new height at once

### Requirement: Build Embedded aligns with Run Dev server

When Build offers Embedded, its package mode dropdown (Embedded or Published) SHALL align to the right edge of the Platform row, like Run’s Dev server, without changing how the dropdown works.

#### Scenario: An app offers Embedded on Build
- **WHEN** a person opens Build and there is room on the Platform row
- **THEN** the platform choices stay on the left and the package mode dropdown sits on the right, at the same edge as Dev server on Run.
