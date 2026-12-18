## MODIFIED Requirements

### Requirement: Core publishes frame, session and camera topics

Core SHALL publish a frame topic (fps, frame time, average, 1% low, 0.1% low, render time, hand latency), a session topic (uptime, clients, hand state, tracking rate, hand count, eye size, hand latency, page rate limit and the frame-rate governor's line with its last change, or off) and a camera topic with the input provider's image streams.

#### Scenario: Frame lows
- **WHEN** an app has rendered at least 1024 frames while the frame topic is watched
- **THEN** the frame card shows average fps and the 1% and 0.1% lows of those frames, coloured by the declared thresholds

#### Scenario: No camera stream
- **WHEN** the input provider publishes no image for a stream
- **THEN** the camera card shows that stream as having no stream

#### Scenario: Governor change on the Session card
- **WHEN** the frame-rate governor lowers the page rate while the session topic is watched
- **THEN** the Session card shows the new page rate limit and the change with the tracking rate and inference time that caused it
