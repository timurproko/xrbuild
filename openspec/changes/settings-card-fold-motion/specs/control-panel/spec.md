## MODIFIED Requirements

### Requirement: Shared tab-block motion and bright selection

Selected tab text/icons and sidebar choices SHALL use the theme foreground, white in dark mode. Pointer and keyboard tab changes, and folding or unfolding the Runtime or App card, SHALL reuse the shared 220ms height transition on that card or sidebar. Rapid switches SHALL retarget; reduced motion SHALL skip interpolation. Cleanup SHALL restore natural sizing and scrolling without transient scrollbar flashes or clipped underlines.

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

### Requirement: Build offers Fullscreen per platform

Build SHALL show no Fullscreen toggle of its own beside the package mode dropdown. For an app that runs on the desktop display, General SHALL show Fullscreen on Build as the same saved Desktop Run value that Run and Publish show, and a Desktop package SHALL open fullscreen exactly when it is on. A package for a platform whose packager declares that its packages always run fullscreen (Station) SHALL open fullscreen whatever General shows.

#### Scenario: Choosing Fullscreen for Desktop

- **WHEN** the person turns on Fullscreen in General on Run or Build and builds for Desktop
- **THEN** Run, Build and Publish all show Fullscreen on, and the package's frozen configuration opens its window fullscreen

#### Scenario: Building for Station

- **WHEN** the person selects Station on Build
- **THEN** the Platform row shows no Fullscreen toggle, and the Station package opens fullscreen whatever General's Fullscreen shows

## ADDED Requirements

### Requirement: A saving dropdown keeps its width

While a dropdown's choice is being saved, its spinner SHALL take the chevron's place, centred where the chevron is, and the dropdown SHALL keep the width it has before and after the save; the chevron SHALL return when the save ends. The dropdown SHALL stay busy for assistive technology, and a list still loading SHALL keep showing its own label, such as Refreshing.

#### Scenario: Choosing Published on Build

- **GIVEN** the Build package mode pill shows Embedded on Desktop, Station or Headset
- **WHEN** the person chooses Published and its save is still in progress
- **THEN** the spinner shows where the chevron was and the pill is as wide as before, and after the save the chevron returns at the same width
