## MODIFIED Requirements

### Requirement: Optional prerequisite declarations are strict data

A checked mesh package policy SHALL optionally declare one versioned user-supplied prerequisite with opaque identity, compatible store schema/version, per-user known-folder child identity, bounded plain text and file filter, optional help link, fixed validator/converter launches, typed operands and finite limits. Unknown fields/versions, executable discovery, expressions and arbitrary filesystem roots SHALL fail. Reading declarations SHALL execute no plugin code.

#### Scenario: Neutral declaration
- **WHEN** a selected CPU mesh declares a valid optional prerequisite using generic contract fields
- **THEN** discovery returns checked metadata without starting tools, selecting files or reading a user store

#### Scenario: Unsafe or excessive declaration
- **WHEN** a declaration contains an unknown field/version, traversal, rooted path, shell expression, executable search or excessive text/resource limit
- **THEN** parsing refuses it with a named bounded reason and does not normalize it into an executable request

#### Scenario: Existing plugin
- **WHEN** a plugin omits the optional declaration
- **THEN** its author setup and existing packageability behavior remain unchanged

### Requirement: Panel and packaged adapters use one existing setup view

The panel and packaged-dialog adapters SHALL use one authored prerequisite view with existing classes, styles, icons, spacing, log/Copy and keyboard/focus behavior. File-required actions SHALL sit at the right of the file row; other actions SHALL remain bottom-right. Plugins SHALL supply only text, file-filter and optional help-link data, not markup or styles. Packaged completion SHALL hide the entire file row. Other panel authoring behavior SHALL remain unchanged.

#### Scenario: Equivalent adapters
- **WHEN** panel and packaged fixture adapters render equivalent setup states with identical texts and viewport/theme
- **THEN** the dialog structure, computed layout and normal action placement match without a second template or restyled copy

#### Scenario: Packaged file selection and completion
- **WHEN** a packaged adapter requests a file and later reports validated completion
- **THEN** the existing file row first shows supplied text/filter and the selected name, then the entire row is hidden on Done

#### Scenario: Cancel and corner close
- **WHEN** the person presses Cancel during a job or uses corner X or Escape
- **THEN** Cancel requests owned-operation cancellation while X and Escape only hide the view, and adapter events distinguish those actions

#### Scenario: Neutral package presentation
- **WHEN** a packaged adapter displays progress, failure, details or recovery
- **THEN** all visible text is neutral, no authoring-menu recovery text is shipped, and no separate licence/notice prompt or banner is created

#### Scenario: Required-file action alignment
- **WHEN** either adapter displays setup requiring a file
- **THEN** Choose file, the selected filename and Install share one row, with Install right-aligned and vertically centred with Choose file
- **AND** a running job shows Cancel in Install's position without changing existing enabled/disabled rules or focus order

#### Scenario: Narrow row and long filename
- **WHEN** the file-required dialog displays a very long chosen filename at a narrow supported width in either theme
- **THEN** the filename shrinks and ellipsises before the buttons, the row does not overflow, and buttons retain existing sizes/classes and centred labels

#### Scenario: No file and unaffected presentation
- **WHEN** a setup plan does not require a file
- **THEN** Install and running Cancel retain their existing bottom-right position
- **AND** all other dialog spacing, details-block dimensions, colours and fonts remain unchanged, as do Rebuild, job progress and Desktop setup dialogs

## ADDED Requirements

### Requirement: A declared file-label help link opens only externally

Prerequisite and author setup declarations SHALL allow at most one optional help link with 1–40 characters of plain text and an absolute HTTPS URL of at most 2048 characters. Parsing SHALL reject malformed URLs, credentials, controls, whitespace, backslashes and other schemes. Only the declared link SHALL be clickable beside the file label, using existing link styling. Activation SHALL open the system default browser without navigating or opening a window inside the panel or packaged host.

#### Scenario: Declared or absent link
- **WHEN** either adapter renders a required-file setup with a valid optional help link or without one
- **THEN** the plugin-provided label is followed by a shared-view separator dot and exactly one link with the declared plain-text caption only when declared, and other label, status and details text remains non-clickable

#### Scenario: Invalid help data
- **WHEN** either declaration parser receives an empty or overlong caption, markup, extra link fields, multiple links, a malformed or relative URL, credentials, an overlong URL, or a javascript, file, data or HTTP scheme
- **THEN** parsing refuses the declaration before rendering or opening anything rather than silently dropping the invalid link

#### Scenario: External activation in both adapters
- **WHEN** the person activates the declared help link by pointer or keyboard in the panel or packaged dialog
- **THEN** the system browser receives only the validated plugin-declared HTTPS destination, the original dialog URL and job/file state remain unchanged, and no embedded popup opens

#### Scenario: Forged target or untrusted caller
- **WHEN** app content, a foreign frame, a stale dialog or a forged request attempts to open another target through the help operation
- **THEN** the request cannot open a URL, and ordinary navigation/popup prohibitions remain in force

### Requirement: Design previews the actual prerequisite view without operations

The existing Design gallery SHALL list a prerequisite setup case rendering the actual shared view with a fixture adapter in first-start, file-chosen, installing, done and failed states in both themes. The case SHALL perform no real install, upload, download, external-browser opening or API connection. Local preview data SHALL remain separate from product/package metadata and SHALL never supply markup or executable code.

#### Scenario: Scenario selection and local content
- **WHEN** the person selects the prerequisite case and one of its five states, with optional bounded local preview data
- **THEN** the actual shared dialog renders the selected state, retains the local content across state selection, and Done hides the entire file row

#### Scenario: Safe simulated interactions
- **WHEN** the person uses Choose file, Install, Cancel, Copy, help or dismissal in the Design case
- **THEN** only fixture state or local clipboard changes occur, with no network or native operation

### Requirement: Help omission and completion retain compatibility

Omitting optional help data SHALL preserve the existing focus targets and spacing. Packaged completion SHALL hide the entire file row including its separator and link.

#### Scenario: Optional link compatibility
- **WHEN** an existing plugin omits the help link or packaged setup completes
- **THEN** omission adds no separator, new focus target or spacing, and packaged Done hides the separator and link together with the entire file row
