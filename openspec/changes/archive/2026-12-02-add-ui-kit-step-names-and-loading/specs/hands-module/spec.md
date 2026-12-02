## MODIFIED Requirements

### Requirement: Core-owned Hands surface

Hands SHALL remain accessible without optional input/tool plugins or compiled viewers. `/hands/` SHALL be the sole Hands page, titled Hands, with the 3D viewer beside one side panel of Setup, Transform, Display and Post-process tabs, present with Start and status from the first paint, and no recording section. Old diagnostic routes and `/hand-tracking/` SHALL return normal not-found responses without redirects, and no separate diagnostic page or link SHALL remain.

#### Scenario: Diagnostic plugin absent
- **WHEN** the user opens Hands without the optional hand tools plugin or checked tool build
- **THEN** the core layout, provider picker and available core controls still open without recording placeholders

#### Scenario: Diagnostic installed
- **WHEN** the optional recording implementation is available
- **THEN** Hands still exposes no recording UI or second diagnostic page, while retained recorder code and stored data remain intact

#### Scenario: Old route requested
- **WHEN** a client requests `/hands-diagnostics`, `/hands-diagnostics/`, `/hand-tracking`, `/hand-tracking/` or their children
- **THEN** the panel returns its normal not-found response with no redirect or old page startup

#### Scenario: Reload keeps the selected tab
- **WHEN** the page reloads or the panel restarts
- **THEN** the previously selected tab shows from the first paint and Start appears disabled, never hidden, until live controls load
- **AND** a remembered Log tab, which no longer exists, opens the first tab instead

### Requirement: Minimal provider picker with availability

Hands SHALL lead the viewer toolbar with Start/Stop and show the session status in the header. The Setup tab SHALL hold the autosaving Skeleton provider, listing only workspace-installed trackers. Selection SHALL save silently, retain missing identities and offer inline retry. Acquisition SHALL keep its launch source until Stop. Diagnostics SHALL go to the console's Logs under Hands, with no viewer centre text, Save/Reload, recording UI or generated substitutes.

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
- **WHEN** calibration data or replay is available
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

### Requirement: Hands log tab

Hands SHALL have no Log tab. Session start, running provider, diagnostics, failure and stop reasons SHALL be recorded by the panel, and lines only the page knows (mesh stream, mesh layer states, another page owning acquisition) SHALL be sent by the page, all as source Hands in the panel console's Logs, time-ordered, bounded and clearable.

#### Scenario: Provider lifecycle
- **WHEN** a session starts, runs and stops
- **THEN** the console's Logs show, under Hands, one starting, one running and one stopped line for that session

### Requirement: Resizable side panel

Hands and Debug SHALL share a 340-pixel default sidebar width independent of initial stacked layout measurements and retain independent saved widths, with the shared 270-pixel compact minimum. Hands tabs SHALL use labels when they fit, then gear, 3D-axes, eye and hand icons for Setup, Transform, Display and Mesh. Only when icons cannot fit SHALL tabs overflow into the more menu, retaining the selected tab and accessible names.

#### Scenario: Narrow side panel
- **WHEN** the person drags the splitter until not every tab fits
- **THEN** labels first become icons, and only further narrowing moves tabs into the more menu; choosing one there selects it while preserving accessible names

#### Scenario: Icon identities
- **WHEN** Hands tabs switch from labels to icons
- **THEN** Setup uses a gear, Transform uses 3D axes, Display uses an eye and Mesh uses a hand

#### Scenario: Compact tabs
- **WHEN** the sidebar narrows past the space needed by text labels
- **THEN** all four icons remain available without a more button until even the icons cannot fit

### Requirement: Unified hands presets menu

Hands SHALL offer one presets menu from an outlined-sliders icon at the end of the side-panel tab bar on Setup, Transform, Display and Mesh only. Idle presets SHALL persist the skeleton provider and all Transform, Display and Mesh values in the selected workspace. Browser legacy presets SHALL import once while idle, never while an app owns the editor. During managed runs the control SHALL follow the run-bound preset contract.

#### Scenario: Where the presets menu shows
- **WHEN** side-panel tabs change while idle
- **THEN** the shared icon shows on Setup, Transform, Display and Mesh, the only side-panel tabs, and retains its Presets accessible label

#### Scenario: Older presets
- **WHEN** the idle page has legacy browser presets, including per-tab presets
- **THEN** they import once into workspace storage, use numbered suffixes for existing names and leave browser storage only after import

#### Scenario: Another browser
- **WHEN** idle Hands opens for the same workspace in another browser
- **THEN** the same stored presets and idle selected preset are available

#### Scenario: Browser import during a run
- **WHEN** legacy browser presets exist while a managed app owns Hands
- **THEN** import is deferred and no preset file is created or rewritten by opening the page
