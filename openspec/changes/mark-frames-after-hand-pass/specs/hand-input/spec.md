## ADDED Requirements

### Requirement: A page frame says whether a hand pass started it

The page-frame-done event SHALL carry a field that is 1 when the host started the frame because a published hand frame of the followed input was waiting, and 0 for a frame started on the clock, on the Render floor, after the wait for a hand frame ended, or by the browser's own timer. The field SHALL be appended to the event; a plugin reads it only where the event's size reaches it, and a plugin built for the earlier interface SHALL keep loading and running unchanged.

#### Scenario: A frame follows a hand pass
- **WHEN** the host starts a page frame right after a tracking pass published its hand frame
- **THEN** the event for that frame has the field set to 1

#### Scenario: A frame the Render floor starts
- **WHEN** no hand frame was published since the previous frame and the minimum page rate's interval has passed
- **THEN** the event for the frame the host starts has the field set to 0

#### Scenario: A plugin from before the field
- **WHEN** a plugin built against interface 1.4 receives the event
- **THEN** it sees a larger size than it was built with, reads its own members unchanged and ignores the appended field
