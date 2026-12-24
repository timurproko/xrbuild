## MODIFIED Requirements

### Requirement: Core publishes frame, session and camera topics

Core SHALL publish a frame topic (render fps, frame time, average, 1% low, render time, hand latency), a session topic (uptime, clients, hand state, tracking fps, hand count, eye size, hand latency, page rate limit, the frame-rate governor's line with its last change, or off, and a field for each value the selected inputs report they use) and a camera topic with the input provider's image streams.

#### Scenario: Frame lows
- **WHEN** an app has rendered at least 1024 frames while the frame topic is watched
- **THEN** the FPS card shows average fps and the 1% low of those frames, coloured by the declared thresholds, and no 0.1% low

#### Scenario: Tracking fps beside render fps
- **WHEN** the FPS card is shown and the session topic reports hands running at 44.96 fps
- **THEN** its headline shows Render, fps and Tracking, fps 45.0 in green, amber below 45 and -- with hands off, for an app built with any runtime version

#### Scenario: No camera stream
- **WHEN** the input provider publishes no image for a stream
- **THEN** the camera card shows that stream as having no stream

#### Scenario: Governor change on the Session card
- **WHEN** the frame-rate governor lowers the page rate while the session topic is watched
- **THEN** the Session card's Frame governor line shows the change with the tracking rate and inference time that caused it, and the Session card has no page rate limit row

#### Scenario: Page rate limit on the FPS card
- **WHEN** the frame-rate governor lowers the page rate while the FPS card is shown
- **THEN** the FPS card's Page rate limit row shows the new limit
