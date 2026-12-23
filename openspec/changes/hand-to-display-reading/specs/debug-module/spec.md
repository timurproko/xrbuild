## ADDED Requirements

### Requirement: The Performance card shows Hand to display and Hand drops

The Performance card SHALL show Hand to display after Hand latency: the median over the last second of the time from a tracked hand result's camera frame arrival to the display refresh that shows it, being Hand latency plus the time the pose waits before a page frame samples it plus the host's measured delay from the page's frame to the display refresh. It SHALL be green at 60 ms or less and red at 100 ms or more, and SHALL show -- where the host gives no measured delay. It SHALL then show Hand drops: over the last minute, the times a tracked hand went missing from the tracker's results and came back within the page's hold.

#### Scenario: Measured run
- **WHEN** an app with hands runs on a host that measures its display delay
- **THEN** the card shows Hand to display in ms after Hand latency, and Hand drops as a count

#### Scenario: Host gives no delay
- **WHEN** the host gives no measured display delay
- **THEN** Hand to display shows --

#### Scenario: A hand returns within the hold
- **WHEN** a tracked hand is missing from three tracker results and returns 144 ms after it was last seen
- **THEN** Hand drops counts one more for the next minute
