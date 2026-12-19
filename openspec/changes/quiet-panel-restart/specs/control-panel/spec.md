## MODIFIED Requirements

### Requirement: Restart is one continuous transition

A panel restart SHALL open no dialog. From the moment it starts until the page is ready again, the page SHALL stay visible and readable with one status-bar label, Reloading automatically…, and SHALL show no Loading card or partly loaded page in between.

#### Scenario: Restarting gives way to the ready page
- **WHEN** the user restarts the panel and the new page's data is still loading after the reload
- **THEN** the label stays, no dialog or Loading card shows, and the label goes once the page is ready

## ADDED Requirements

### Requirement: Restarts are quiet

No panel restart path (status-bar Restart, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away, one status-bar label reading Reloading automaticallyâ€¦ SHALL stand where Restart sits, and the page SHALL stay visible, scrollable and readable. A restart that would stop a running app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready

### Requirement: Controls wait while the panel is away

Controls that send to the panel SHALL be disabled with a tooltip while it is away and SHALL queue nothing.

#### Scenario: Paused controls
- **WHEN** the label shows
- **THEN** Run, Build, Publish, Update, Rebuild and saves are disabled with a tooltip and send nothing

### Requirement: A failed restart is readable

A restart that fails or takes over 30 seconds SHALL replace the label with a readable notice offering Restart and Close.

#### Scenario: A restart that does not return
- **WHEN** the panel does not answer for over 30 seconds
- **THEN** the label becomes a notice with Restart and Close, and controls work again

### Requirement: A restarted panel reports readiness and its files

`/api/ping` SHALL report `ready`, true once the first plugin discovery settled, and `uiRevision`, a fingerprint of the served `ui/` files. The page SHALL swap to a replacement panel only when it reports ready.

#### Scenario: Not ready yet
- **WHEN** the replacement answers with ready false
- **THEN** the page keeps waiting behind the label

### Requirement: Unchanged files keep the page

When the replacement's `uiRevision` equals the one the page loaded with, Apps, Plugins and Settings SHALL keep their document, reopen their event stream and read their data again. Otherwise, and always for Hands, Debug and Calibration, the page SHALL reload, saving its pane and sidebar scroll, focused field and typed unsaved text first and restoring them once startup reads settle.

#### Scenario: Apps with unchanged files
- **WHEN** Update restarts the panel and the served files are unchanged
- **THEN** Apps is not reloaded and its stream and data are refreshed

#### Scenario: Typed text survives a reload
- **WHEN** a page reloads for a restart while a field holds unsaved text
- **THEN** the text, focus and scroll are back after the reload
