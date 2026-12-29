## MODIFIED Requirements

### Requirement: Restart is one continuous transition

A panel restart SHALL open no dialog. From the moment it starts until the page is ready again, the page SHALL stay visible and readable with one status-bar label, `Restarting`, and SHALL show no Loading card or partly loaded page in between.

#### Scenario: Restarting gives way to the ready page
- **WHEN** the user restarts the panel and the new page's data is still loading after the reload
- **THEN** the label stays, no dialog or Loading card shows, and the label goes once the page is ready

#### Scenario: Update replaces the worker before the view is ready
- **WHEN** Update starts restarting and the replacement worker answers before deferred plugin work or the active page's plugin, tab and platform reads and rendering finish
- **THEN** the existing right-hand `Restarting` label stays visible until those steps finish, whether the page resumes or reloads and whether the browser can hold the old frame or not
- **AND** plain page reloads and existing Update failure recovery retain their own feedback
