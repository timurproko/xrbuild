## ADDED Requirements

### Requirement: The Performance card shows Hand to display and Hand drops

The Performance card SHALL show Hand to display and then Hand drops after Hand latency. Hand to display SHALL be the median over the last second from a tracked hand's camera frame arrival to the display refresh that shows it. Hand drops SHALL count, over the last minute, the times a tracked hand went missing from the tracker's results and came back within the page's hold.

#### Scenario: Measured run
- **WHEN** an app with hands runs on a host that measures its display delay
- **THEN** the card shows Hand to display in ms, green at 60 ms or less and red at 100 ms or more, and Hand drops as a count

#### Scenario: Hand to display adds the wait for a page frame
- **WHEN** a hand result reaches the page 32 ms after its camera frame and a page frame samples it 10 ms later
- **THEN** that sample counts as 42 ms plus the page's share and the host's measured delay

#### Scenario: Host gives no delay
- **WHEN** the host gives no measured display delay
- **THEN** Hand to display shows --

#### Scenario: A hand returns within the hold
- **WHEN** a tracked hand is missing from three tracker results and returns 144 ms after it was last seen
- **THEN** Hand drops counts one more for the next minute
