## ADDED Requirements

### Requirement: Shortcut startup frees an occupied port

When the shortcut's port holds an idle XR Build panel of another core or workspace, startup SHALL close it through its clean quit and start this panel, showing "Closing the other XR Build". It SHALL ask first, with Keep it running and Stop and switch, when that panel is busy or the port holds another program. A panel still open after 30 s SHALL be closed.

#### Scenario: Idle XR Build on the port
- **WHEN** the shortcut starts and its port holds an idle XR Build panel of another core or workspace
- **THEN** startup closes it cleanly without a question, waits for the port and starts this shortcut's panel

#### Scenario: Busy XR Build on the port
- **WHEN** that panel has a running app or job
- **THEN** startup shows "The other XR Build is busy" with its reason, Keep it running and Stop and switch, and nothing closes until Stop and switch

#### Scenario: Another program on the port
- **WHEN** the port is held by a program that is not XR Build
- **THEN** startup names the program and its process, offers Keep it running and Stop and switch, and closes it only after Stop and switch

#### Scenario: Keep it running
- **WHEN** the person chooses Keep it running
- **THEN** nothing is closed and startup ends without starting a panel

#### Scenario: The other panel does not close
- **WHEN** the other XR Build is still holding the port 30 s after its clean quit
- **THEN** startup closes its process and starts this shortcut's panel

### Requirement: Panel start agrees with the shortcut about a running panel

The panel's single-instance start SHALL treat a running panel with a different core, workspace or projects as a mismatch, so it never exits as "already running" for a panel the shortcut does not accept.

#### Scenario: Different core on the port
- **WHEN** the panel starts and its port holds a panel of another core with the same workspace
- **THEN** it reports a mismatch instead of "already running"
