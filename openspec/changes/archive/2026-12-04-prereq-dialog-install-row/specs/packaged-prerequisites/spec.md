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
- **AND** a running cancellable panel job shows Cancel in Install's position without changing that cancellation behavior

#### Scenario: Narrow row and long filename
- **WHEN** the file-required dialog displays a very long chosen filename at a narrow supported width in either theme
- **THEN** the filename shrinks and ellipsises before the buttons, the row does not overflow, and buttons retain existing sizes/classes and centred labels

#### Scenario: No file and unaffected presentation
- **WHEN** a setup plan does not require a file
- **THEN** Install and running Cancel retain their existing bottom-right position
- **AND** all other dialog spacing, details-block dimensions, colours and fonts remain unchanged, as do Rebuild, job progress and Desktop setup dialogs

## ADDED Requirements

### Requirement: Shared declared-help presentation uses validated panel opening

The shared view SHALL render at most one declared file-label help link and delegate activation through a no-target adapter operation. The panel SHALL resolve the owner's current checked declaration and open only its HTTPS destination in the system browser, without dialog navigation or embedded popups. Packaged adapters SHALL consume the native help contract delivered separately by PR 124; this change SHALL NOT grant renderer-controlled native URL authority.

#### Scenario: Declared or absent link
- **WHEN** either adapter renders a required-file setup with a valid optional help link or without one
- **THEN** the plugin-provided label is followed by a shared-view separator dot and exactly one link with the declared plain-text caption only when declared, and other label, status and details text remains non-clickable

#### Scenario: Invalid help data
- **WHEN** either JS declaration parser receives a caption outside 1–40 plain-text characters, markup, extra link fields, multiple links, a malformed/relative URL, credentials, controls, whitespace, backslashes, a URL over 2048 characters, or a javascript, file, data or HTTP scheme
- **THEN** parsing refuses the declaration before rendering or opening anything rather than silently dropping the invalid link

#### Scenario: Shared activation and panel target resolution
- **WHEN** the person activates the declared help link by pointer or keyboard in either shared adapter
- **THEN** the shared view invokes only the adapter's no-target help operation and preserves the original dialog URL and job/file state
- **AND** the panel resolves the validated declared HTTPS destination and opens only the system browser, while packaged enforcement uses the separately supplied native bridge

#### Scenario: Forged panel target or untrusted caller
- **WHEN** app content, a foreign origin or a forged panel request supplies URL fields or lacks a valid owner-bound help declaration
- **THEN** panel opening is refused without navigation or an embedded popup; no generic renderer-controlled open-URL capability is added

#### Scenario: Integrated native compatibility
- **WHEN** the shared packaged bundle is tested after PR 124 is merged with a declaration containing valid helpLink data
- **THEN** the real native Store and Dialog consumers accept the declaration and the actual shared packaged view reaches file selection and validated installation
- **AND** native fixed-target opening and caller restrictions are verified through the native owner's real CEF fixture rather than a browser-only mock

### Requirement: Design previews the actual prerequisite view without operations

The Design gallery SHALL show the actual shared prerequisite view in first-start, file-chosen, installing, done and failed states in both themes. Fixtures SHALL perform no real install, upload or download. Only explicit declared help SHALL open externally through the validated developer-only panel path; case frames SHALL make no API connections. Approved public fixture data and local overrides SHALL remain outside product/package metadata and SHALL never supply markup or executable code.

#### Scenario: Scenario selection and local content
- **WHEN** the person selects the prerequisite case and one of its five states, with optional bounded local preview data
- **THEN** the actual shared dialog renders the selected state, retains the local content across state selection, and Done hides the entire file row

#### Scenario: Consistent unclipped Design dialog hosts
- **WHEN** either prerequisite setup or dependency dialog scenarios are shown in either theme at a normal 1280 by 800 or tall 1850 by 2000 viewport
- **THEN** both groups share the full available-height host, centred whole dialogs and visible action rows without clipping or inner scrolling
- **AND** the Design page uses its normal background without dimming or a second visible dialog, while product and packaged modal styles and backdrops remain unchanged

#### Scenario: Safe simulated interactions
- **WHEN** the person uses Choose file, Install, Copy or dismissal in the Design case
- **THEN** only fixture state or local clipboard changes occur, with no installation, upload or native conversion

#### Scenario: Explicit development help
- **WHEN** the person activates the approved default fixture's help link in a developer-mode Design gallery
- **THEN** the trusted serving gallery uses the same owner-bound panel opener for the validated fixed declaration URL, without a renderer URL operand or navigation
- **AND** alternate local preview data grants no external-opening target, ordinary launches refuse the fixture owner, and automated checks inject the opener

### Requirement: Non-cancellable adapters retain disabled Install while running

The shared view SHALL use adapter cancellation capability. Cancellable panel jobs SHALL retain their Cancel action. Packaged first-run setup and its Design fixture SHALL keep Install visible but disabled while running, show no Cancel, and move focus to corner X. Failures SHALL re-enable retry controls; packaged Done SHALL hide the entire file row. X and Escape SHALL hide and notify the adapter without calling Cancel; native operation and store lifetime SHALL remain host-owned.

#### Scenario: Running first-run conversion
- **WHEN** a non-cancellable packaged or Design adapter starts an installation
- **THEN** Choose file and Install are disabled, the filename and Install stay in their row positions, Cancel is hidden, and X receives focus

#### Scenario: Dismissal of owned work
- **WHEN** the person closes a running non-cancellable view with X or Escape
- **THEN** the view calls hide with its running state, does not call cancel, and does not claim to stop or publish the host-owned conversion

### Requirement: Failed setup retains the standard error-circle while retry is available

Failed jobs, refused conversion and plan/operation errors SHALL show the existing red error-circle. A retry flag SHALL NOT reset failure to idle. Retryable failure SHALL re-enable Choose file and Install. Choosing a file SHALL reset the icon to idle; starting another attempt SHALL show the spinner. Copy or other non-attempt actions SHALL preserve failure. Titles and messages SHALL remain unchanged.

#### Scenario: Retryable failure in both adapters
- **WHEN** either real adapter reports a failed install with retry allowed
- **THEN** the view retains failed status and the visible standard error-circle while its retry controls are enabled

#### Scenario: New attempt and plan error
- **WHEN** a failed view receives a newly chosen file or starts another install
- **THEN** it returns to idle or running respectively
- **AND** an unreadable plan shows the same failed icon rather than idle

### Requirement: File-label captions reuse existing dialog typography and surrounding rhythm

The file label, separator and help link SHALL use the Desktop setup error-line font size, weight and line height, without adopting its error colour. Their surrounding gaps SHALL equal the gaps above and below that reference line. The shared stack and typography rules SHALL provide these metrics without new one-off values or changes to Desktop setup or unrelated field labels.

#### Scenario: Caption reference equality
- **WHEN** the prerequisite file section and Desktop setup blocked state are rendered at the same viewport and theme
- **THEN** the two surrounding gaps and caption font metrics match, the label and link share one baseline, and only the help link uses link colour and underline

#### Scenario: Standard log presentation
- **WHEN** the prerequisite and standard job-progress logs are rendered in Design
- **THEN** both use the same log class, computed font and text properties and enrolled font faces, and the fixture details sentences occupy consecutive lines

### Requirement: Help omission and completion retain compatibility

Omitting optional help data SHALL preserve the existing focus targets and spacing. Packaged completion SHALL hide the entire file row including its separator and link.

#### Scenario: Optional link compatibility
- **WHEN** an existing plugin omits the help link or packaged setup completes
- **THEN** omission adds no separator, new focus target or spacing, and packaged Done hides the separator and link together with the entire file row
