## ADDED Requirements

### Requirement: Debug Test installs are Prerequisites before Play

Everything a Debug Test needs installed SHALL be listed in the page's Prerequisites, one row per item with its state. A missing item SHALL offer its license, when it has one, and Install, or Update when an older version is installed. Each test SHALL list only what it needs. Play SHALL stay disabled, with a short reason, until every item is ready. Nothing SHALL accept a license for the person.

#### Scenario: One item missing
- **WHEN** a person selects the Embedded Headset package test and Headset setup's Packaging library is missing
- **THEN** Prerequisites shows each Headset setup row and the app signing identity, with Packaging library's license checkbox and Install, and the others Ready
- **AND** Play is disabled with the tooltip Install Packaging library first, and Install stays disabled until the license is ticked

#### Scenario: A failed install
- **WHEN** an install started from Prerequisites fails
- **THEN** its row shows one short reason, such as the file that could not be removed without its folder, and Retry, and Play stays disabled

#### Scenario: Every item ready
- **WHEN** every item of the selected test is ready
- **THEN** each row reads Ready and Play starts the test

#### Scenario: Nothing needed
- **WHEN** the chosen test, platform and app need nothing, such as App launch on Browser
- **THEN** the page shows no Prerequisites block, heading included, also while its needs are read for the first time
- **AND** choosing a platform or app that needs something shows the block at once, and a selection chosen again shows its last known rows while they are read again

#### Scenario: A tool already on this PC
- **WHEN** Android platform-tools came with the Android SDK installed through Headset setup
- **THEN** their row reads Ready for every test that needs them

#### Scenario: An older version
- **WHEN** a recorded tool's version differs from the one the test needs
- **THEN** its row reads missing with Needs update and offers Update

#### Scenario: What each test lists
- **WHEN** a person selects a headset test
- **THEN** Prerequisites lists Android platform-tools, and for Headset VR and MR, Headset stereo photos and WebXR Hands recording over cable or Wi-Fi also XR Build Dev on the Quest, with the reason it cannot be checked when no Quest is connected over USB
- **AND** Desktop, Browser and camera tests list no installs

### Requirement: The Debug Test window holds only the test

A running Debug Test's window SHALL show only the test: its own steps, questions and progress for the work the app does by itself, such as building, transferring and verifying a test app. It SHALL NOT install, update or repair a tool or ask for a license or terms.

#### Scenario: A test that needed installs runs
- **WHEN** a person presses Play on the Embedded Headset package test with every item ready
- **THEN** its window shows the test's own step and substep dots, with no install, license or setup row, and its preparation lists no Headset setup step

#### Scenario: An item goes missing after Play
- **WHEN** an item was ready at Play and is no longer ready when the run uses it or when the run fails
- **THEN** the run ends with "… is no longer ready. See Prerequisites." and the item shows under Prerequisites

#### Scenario: A new Debug Test
- **WHEN** any test's window text asks for an install, an update, a license or terms
- **THEN** the control panel's tests fail and name the text

## REMOVED Requirements

### Requirement: Embedded Headset package checks Headset Setup before copying
**Reason**: Headset setup's rows are Prerequisites of the test, installed before Play, not in the test window.
**Migration**: See "Debug Test installs are Prerequisites before Play".

## MODIFIED Requirements

### Requirement: Substep dots are round

The dots of a running step's substeps SHALL each be a round dot of one size. The current substep SHALL be drawn in the interactive colour, with a thin ring of the same colour around it and a small gap between, done substeps in a quieter grey, and substeps to come in the plain dot colour. The ring SHALL take no space, so no dot moves when the current substep changes.

#### Scenario: The current substep
- **WHEN** a running step shows its substep dots
- **THEN** the current dot is as round and as large as the others, never a wider pill, and done, current and to-come dots each have their own colour
- **AND** a screen reader still reads the row as Part 2 of 4

#### Scenario: The current substep in the headset
- **WHEN** a person reads the test window in the headset
- **THEN** the current dot's ring and its gap stay clear and fit within the space between dots
