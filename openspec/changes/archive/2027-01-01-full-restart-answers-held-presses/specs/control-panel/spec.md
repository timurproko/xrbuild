## ADDED Requirements

### Requirement: A full restart answers the presses it holds

When a full restart closes the front, each press the front still holds and never sent to a panel SHALL be answered as not started before the port closes, and neither the front nor the page SHALL send it again. Reads, event streams and upgrades SHALL close as before. The page SHALL say that the action was not started and can be tried again once XR Build is back.

#### Scenario: A press held when the front closes
- **WHEN** a page sends a press after a full restart has locked the transfer and before the front closes
- **THEN** the front answers it as not started, the action does not run on any panel, and the page shows an XR Build restarted notice saying to try it again once XR Build is back

#### Scenario: Rebuild's Restart request held
- **WHEN** the Restart request Rebuild sends is held when a full restart closes the front
- **THEN** Rebuild follows that restart and resumes on the new panel without sending Restart again

#### Scenario: A read held when the front closes
- **WHEN** a read or event stream is held or open when a full restart closes the front
- **THEN** it closes without an answer and the page reads again or reconnects once the panel is back
