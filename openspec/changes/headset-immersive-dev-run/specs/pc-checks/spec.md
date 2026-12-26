## MODIFIED Requirements

### Requirement: The headset check runs a Quest by cable and by Wi-Fi

The headset check SHALL exercise Headset Run with Dev server over cable and then Wi-Fi, preparing Wi-Fi before asking the person to unplug. It SHALL exercise a source edit and full reload in a disposable app without editing the person's project, and record both runs in one log. It SHALL stop with the reason when the device or runtime is not ready.

#### Scenario: Both connections in one log
- **WHEN** a person runs `pc-checks.cmd headset` with a prepared headset on the cable and unplugs it when asked
- **THEN** one log records cable, the unplug step, Wi-Fi, and the startup, update, reload and Stop outcomes for both runs

#### Scenario: No Quest
- **WHEN** no headset is ready over the cable
- **THEN** the check stops at its first step, names the reason and starts no app

#### Scenario: Device starts no immersive frame
- **WHEN** a launch or full reload times out without an immersive draw
- **THEN** the log names the missing result and the check does not report that connection as passing
