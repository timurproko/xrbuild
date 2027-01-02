## MODIFIED Requirements

### Requirement: Its settings tab reads Voice

Voice Assistant SHALL name its library settings Voice Assistant in a consuming app's App card, while the app's own card titles them App. It SHALL group its settings into the small tabs General, Audio, Performance, Models and Debug, hold its voice models in Models as an item required before a run, and have no Voice switch: voice is always on. A saved Voice value SHALL be ignored, not refused.

#### Scenario: App card
- **WHEN** Voice Assistant is selected in the panel
- **THEN** its settings tab reads App and shows the small tabs General, Audio, Performance, Models and Debug

#### Scenario: Another app uses it
- **WHEN** an app that uses Voice Assistant is selected
- **THEN** its library tab reads Voice Assistant with the same five small tabs

#### Scenario: Models need attention
- **WHEN** voice models are missing or downloading
- **THEN** only the Models small tab and the tab holding it show a warning dot, and Play is disabled with the tooltip Voice models not ready: see Voice Assistant > Models
- **AND** the dots go and Play is enabled once the models are present

#### Scenario: Models shows their state
- **WHEN** a person opens Models
- **THEN** it shows the models' total size amber with Download while they are missing, their progress with Cancel while they download, and green with their sizes and the folder button once present

#### Scenario: An older app.json
- **WHEN** an app.json saves a Voice value for the library
- **THEN** it opens without an error and the value has no effect

### Requirement: Voice files are shared and verified

XR Build SHALL keep the pinned commands model, selected speech packs and their runtimes in a shared workspace store. The App card's Models small tab SHALL show their status and offer a download after acceptance of the Gemma Terms of Use, asked in one sentence with the terms linked in it. Other settings SHALL remain usable while the download runs.

#### Scenario: A file is missing or damaged
- **WHEN** a needed voice file is absent or does not match its pinned size and SHA-256
- **THEN** Play is disabled, a run started anyway opens the Models tab, and Build refuses and points to the Models tab, naming files for a partial or damaged store
- **AND** when every needed file is absent Build shows the first-download message without the file list

#### Scenario: Download asks once
- **WHEN** a person presses Download before accepting the current Gemma Terms
- **THEN** the question reads Download 725.3 MB and accept the Gemma Terms of Use., with the terms linked in the sentence, the files in a log block, and Download and Cancel
- **AND** nothing is accepted or downloaded until Download is pressed

#### Scenario: Gemma Terms have already been accepted
- **WHEN** a person has accepted the current Gemma Terms on this computer
- **THEN** later downloads from any app or workspace start without asking again
- **AND** the Models tab keeps a link to the terms where it offers Download
- **AND** a different user or a new terms version requires acceptance

#### Scenario: A download is active
- **WHEN** a person downloads the files
- **THEN** the Models tab and status bar show progress, cancellation is available and the other settings remain drawn and usable
- **AND** Runs and browser previews for other apps can start while the download continues

### Requirement: Interrupted voice downloads continue

A voice model download that loses its connection SHALL retry a bounded number of times by itself, each retry continuing from the bytes already received when the host answers the asked range exactly. Every completed file SHALL still match its pinned size and SHA-256 before use. When the retries end, the Models tab SHALL keep one short reason beside Download until the next press.

#### Scenario: The connection drops during a download
- **WHEN** the connection resets before or during a file's transfer
- **THEN** the download retries without a new press and continues from the bytes already received
- **AND** the Gemma Terms are not asked again

#### Scenario: The host answers the wrong range
- **WHEN** a retry's answer does not cover exactly the rest of the file
- **THEN** its bytes are not added to the partial file and the file starts again

#### Scenario: The retries end
- **WHEN** the last retry of a file fails
- **THEN** the Models tab shows one short reason beside Download, also after a page reload, until the next press
- **AND** the next Download continues from the bytes kept

#### Scenario: A kept partial file is damaged or outdated
- **WHEN** a kept partial file no longer matches its record or the record names another pinned file
- **THEN** that file starts again from the beginning

#### Scenario: A download is cancelled
- **WHEN** a person presses Cancel, also while a retry waits
- **THEN** the download stops at once and keeps no partial file
