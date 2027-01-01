## ADDED Requirements

### Requirement: Voice files are shared and verified

XR Build SHALL keep the pinned commands model, selected speech packs and their runtimes in a shared workspace store. The App card SHALL show their status and offer a download after acceptance of the Gemma Terms of Use. Other settings SHALL remain usable while the download runs.

#### Scenario: A file is missing or damaged
- **WHEN** a needed voice file is absent or does not match its pinned size and SHA-256
- **THEN** Run and Build refuse and point to the Models row, naming files for a partial or damaged store
- **AND** when every needed file is absent they show the first-download message without the file list

#### Scenario: Gemma Terms have already been accepted
- **WHEN** a person has accepted the current Gemma Terms on this computer
- **THEN** later downloads from any app or workspace start without asking again
- **AND** the Models row keeps a link to the terms where it offers Download
- **AND** a different user or a new terms version requires acceptance

#### Scenario: A download is active
- **WHEN** a person downloads the files
- **THEN** the Models row and status bar show progress, cancellation is available and the other settings remain drawn and usable
- **AND** Runs and browser previews for other apps can start while the download continues

### Requirement: Managed runs and offline packages use selected files

Managed runs SHALL read verified voice files from the workspace. Embedded packages SHALL carry the selected files and their licences and notices; apps that do not use Voice Assistant SHALL carry none. Published pages SHALL fetch from the public hosts.

#### Scenario: Languages are selected
- **WHEN** an app selects languages in more than one speech pack
- **THEN** its package carries each needed pack once and does not carry unselected packs

#### Scenario: An app runs offline
- **WHEN** an embedded voice app starts with the network blocked
- **THEN** it loads its packaged model and runtime files without a public-host request
