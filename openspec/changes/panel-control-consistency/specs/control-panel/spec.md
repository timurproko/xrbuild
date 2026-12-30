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

### Requirement: Dropdown lists line up with an edge of their trigger

An open dropdown list SHALL line up with its trigger's left edge, or with its right edge where the left alignment would run past the card or panel around the trigger or the window. It SHALL NOT sit at an offset matching neither edge while either alignment fits. A dropdown that asks for end alignment SHALL try its right edge first. A list too wide for either alignment SHALL stay inside the window.

#### Scenario: A pill with room to its right

- **WHEN** the person opens a pill dropdown with room to its right inside its card
- **THEN** the list's left edge lines up with the pill's left edge

#### Scenario: Build's pill at the card's right edge

- **GIVEN** Build's Embedded pill sits at the right edge of the Build card on Desktop, Station or Headset
- **WHEN** the person opens it, in a wide or a narrow window
- **THEN** the list's right edge lines up with the pill's right edge and the list stays inside the card

### Requirement: Labeled rows share one height

A labeled field row SHALL take the same height whatever control it holds: segmented tabs in a labeled field SHALL be as tall as an input or dropdown. Controls beside the app card's Platform tabs, such as the package mode pill, SHALL stay centred on the tabs.

#### Scenario: Build and Publish with two rows

- **GIVEN** Build shows Platform and the package title and version, and Publish shows Publisher and App slug, then Live and Next version
- **WHEN** the person switches between Build and Publish on Desktop, Station or Headset
- **THEN** the Build and Publish buttons sit at the same place in the card
- **AND** the Embedded pill's centre lines up with the Platform tabs' centre

### Requirement: A waiting header run button is grey and inert

A header run button that cannot act, whether disabled or waiting while the panel reloads, SHALL show the same grey as the disabled Pause beside it, SHALL show no hover or press fill and SHALL keep the default cursor. A waiting button SHALL keep its tooltip with the reason. An enabled Play SHALL keep the interactive blue.

#### Scenario: Play while the panel reloads

- **GIVEN** the header shows Play, Pause and Ready, and the panel reloads
- **WHEN** the person points at or presses Play
- **THEN** Play stays the grey of the disabled Pause with no fill and the default cursor
- **AND** its tooltip reads Waiting for the panel to reload
- **AND** once the panel is back, Play is blue again
