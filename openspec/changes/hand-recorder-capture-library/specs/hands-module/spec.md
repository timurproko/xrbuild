# Spec Delta

## MODIFIED Requirements

### Requirement: Core-owned Hands surface

Hands SHALL remain accessible without optional input/tool plugins or compiled viewers at its sole page /hands/, titled Hands, with the 3D viewer, existing side-panel tabs and Start/status from first paint. Its sidebar SHALL have no recording section. Selected compatible plugins MAY contribute global header/console controls. Old diagnostic and /hand-tracking/ routes SHALL remain not found without redirects or a second diagnostic page.

#### Scenario: Diagnostic plugin absent
- **WHEN** the user opens Hands without the optional hand tools plugin or checked tool build
- **THEN** the core layout, provider picker and available core controls still open without recording placeholders

#### Scenario: Diagnostic installed
- **WHEN** the optional legacy recording implementation is available
- **THEN** Hands still exposes no legacy recording UI or second diagnostic page, while retained recorder code and stored data remain intact
- **AND** a separately selected compatible recorder plugin may contribute only its global header and console UI

#### Scenario: Old route requested
- **WHEN** a client requests `/hands-diagnostics`, `/hands-diagnostics/`, `/hand-tracking`, `/hand-tracking/` or their children
- **THEN** the panel returns its normal not-found response with no redirect or old page startup

#### Scenario: Reload keeps the selected tab
- **WHEN** the page reloads or the panel restarts
- **THEN** the previously selected tab shows from the first paint and Start appears disabled, never hidden, until live controls load
- **AND** a remembered Log tab, which no longer exists, opens the first tab instead

### Requirement: Minimal provider picker with availability

Hands SHALL keep Start/Stop and session status in the header and the autosaving Skeleton provider in Setup, listing only workspace-installed trackers. Selection SHALL save silently, retain missing identities and offer inline retry. Acquisition SHALL keep its launch source until Stop. Diagnostics SHALL use console Logs under Hands, without viewer centre text, Save/Reload, sidebar recorder UI or generated substitutes; plugin header/console controls remain separate.

#### Scenario: Saved source unavailable
- **WHEN** the chosen provider is disabled, missing or failed
- **THEN** Hands retains and labels that option without selecting a replacement or routine availability prose

#### Scenario: Installed but not started
- **WHEN** a source is installed and enabled but no run has checked its device
- **THEN** the compact Start control does not claim hardware is connected or running, and no separate not-started sentence appears

#### Scenario: Built-in sources hidden
- **WHEN** only built-in synthetic, replay or browser sources and one installed tracker exist
- **THEN** the list offers the installed tracker, while a hidden source that is already the saved choice stays listed

#### Scenario: Standalone live session not available
- **WHEN** the standalone session runtime is missing, outdated or unsupported on this platform
- **THEN** the hand view stays idle and Start stays disabled with the concrete reason in the console's Logs under Hands, without starting a full host or fabricating provider frames

#### Scenario: Explicit live delivery replaces page-only idle
- **WHEN** the person starts the saved selected provider and valid session frames arrive
- **THEN** the viewport shows those actual hands through the shared SDK adapter
- **AND** before Start it shows no hand and no centre text or cached app history

#### Scenario: Non-live data is not provider input
- **WHEN** calibration data or retained legacy replay is available
- **THEN** it does not impersonate the selected provider's live hand

#### Scenario: Source Save independent of tools
- **WHEN** the person selects a provider while an adjustment edit is unfinished
- **THEN** only source selection is saved, without committing/discarding that edit, starting acquisition or switching a running app's source

#### Scenario: Selection save fails
- **WHEN** saving a selected provider fails
- **THEN** a short inline error and retry preserve the unsaved selection without a success claim

#### Scenario: Source draft differs from session
- **WHEN** the person edits or saves another source while a session is active
- **THEN** the active provider remains identified separately and Stop remains available for that session
- **AND** a different source cannot start until the active session has stopped and its source choice is saved

### Requirement: Existing recordings remain readable

Retained recorder implementations and compatibility readers for pose CSV, RGB, RGB-D and paired recordings SHALL remain intact but unmounted from Hands. Their original coordinates, timing and provenance SHALL remain unchanged. The new plugin's global header/console UI SHALL NOT mount those legacy tools or migrate, delete or rewrite their files.

#### Scenario: Existing CSV replay
- **WHEN** the Hands page gains compatible recorder plugin contributions
- **THEN** the existing CSV reader/replay implementation remains available in source without migration or relabelling of stored data, but Hands offers no legacy recording action

#### Scenario: Existing media replay
- **WHEN** recorder plugin contributions are added
- **THEN** RGB/depth and paired-media readers remain intact without requiring model re-inference or two-view fusion, and stored files remain untouched

### Requirement: New hand recording requires an actual session

Recording SHALL require actual session publications and a compatible versioned provenance contract, never fabricated provider frames. Hands SHALL NOT mount retained recorder UI, legacy tools or a recording-needs-session notice. A compatible new plugin MAY mount its global header/console controls with Record disabled until a separately delivered compatible capture backend and fresh valid data exist. Retained implementations and storage SHALL remain intact.

#### Scenario: No stream for recording
- **WHEN** Hands opens without a supported live recording producer
- **THEN** it shows no Record section, notice or pretend-working capture action and generates no replacement frames
- **AND** any compatible plugin's global Record control stays disabled

#### Scenario: Legacy provenance retained
- **WHEN** retained recording compatibility code reads old camera-relative or camera-metric data
- **THEN** it does not silently stamp it as canonical provider data or adjust it twice through the global profile
