## ADDED Requirements

### Requirement: The headset check runs a Quest by cable and by Wi-Fi

The headset check SHALL run the app on a connected Quest over the cable, ask the person to unplug it, switch to Wi-Fi by itself, run the app again, and write both runs to one log. It SHALL stop with the reason when no Quest is ready over a connection.

#### Scenario: Both connections in one log
- **WHEN** a person runs `pc-checks.cmd headset` with a Quest on the cable and unplugs it when asked
- **THEN** one log holds the cable run, the unplug step and the Wi-Fi run

#### Scenario: No Quest
- **WHEN** no Quest is ready over the cable
- **THEN** the check stops at its first step, names the reason and starts no app
