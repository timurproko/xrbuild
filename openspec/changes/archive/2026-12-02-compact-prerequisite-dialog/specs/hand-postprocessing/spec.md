# Spec Delta

## ADDED Requirements

### Requirement: Compact prerequisite action row

The panel's Install prerequisites dialog SHALL place Install at the right of the Choose file row, replaced by Cancel while installing. Without a required file, the action SHALL keep that right-aligned position on its own row. Install and Cancel captions SHALL be centered. File picking, required-file gating, status icons, copying, keyboard/focus behavior, close semantics, cancellation/resume, refresh and Reinstall SHALL remain intact.

#### Scenario: Required archive and long file name
- **WHEN** a prerequisite plan requires a local archive and the person chooses a file with a long name
- **THEN** Choose file, the bounded file-name display and Install share one row, Install stays disabled until selection, and the full name remains available without displacing the action

#### Scenario: No file, refresh or Reinstall
- **WHEN** a setup plan needs no file, re-checks an installed runtime or offers Reinstall
- **THEN** its appropriate action remains right-aligned without an empty field label or picker
- **AND** the existing refresh or Reinstall behavior is unchanged

#### Scenario: Running and cancelled setup
- **WHEN** an install starts and the person requests Cancel
- **THEN** Cancel occupies Install's position and requests the existing cancellation, with resume available once cancellation completes
- **AND** the status icon tracks the actual state and corner X or Escape only hides a running job

#### Scenario: Setup failure and keyboard use
- **WHEN** setup fails or the person navigates its controls by keyboard
- **THEN** the failure icon and diagnostics remain available, controls retain their existing focus behavior, and copying or closing does not start installation

### Requirement: Successful prerequisites omit file controls

After prerequisite installation succeeds, the panel dialog SHALL hide its entire file/action section, including the field label, picker, file name, Install and Cancel. Only the status header with corner X and the details/copy block SHALL remain visible.

#### Scenario: Completion with or without a file
- **WHEN** an installation that did or did not require a file finishes successfully
- **THEN** the done icon and ready message accompany the details/copy block, and no file/action section or empty action-row gap remains
