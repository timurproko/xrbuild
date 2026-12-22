## MODIFIED Requirements

### Requirement: Core publishes frame, session and camera topics

Core SHALL publish a frame topic (render fps, frame time, average, 1% low, render time, hand latency), a session topic (uptime, clients, hand state, tracking fps, hand count, eye size, hand latency, page rate limit and the frame-rate governor's line with its last change, or off) and a camera topic with the input provider's image streams.

#### Scenario: Frame lows
- **WHEN** an app has rendered at least 1024 frames while the frame topic is watched
- **THEN** the FPS card shows average fps and the 1% low of those frames, coloured by the declared thresholds, and no 0.1% low

#### Scenario: Tracking fps beside render fps
- **WHEN** the FPS card is shown and the session topic reports hands running at 44.96 fps
- **THEN** its headline shows Render, fps and Tracking, fps 45.0 in green, amber below 45 and an en dash with hands off, for an app built with any runtime version

#### Scenario: No camera stream
- **WHEN** the input provider publishes no image for a stream
- **THEN** the camera card shows that stream as having no stream

#### Scenario: Governor change on the Session card
- **WHEN** the frame-rate governor lowers the page rate while the session topic is watched
- **THEN** the Session card shows the new page rate limit and the change with the tracking rate and inference time that caused it

### Requirement: Debug widgets use consistent readouts and chart geometry

Debug widgets SHALL use stable aligned readouts and chart layouts. Machine SHALL stack four full-width meters with distinct colors matching its history traces; numeric warnings SHALL remain visible. FPS SHALL show labeled, fixed-precision Render, fps and Tracking, fps values, with frame time in its fact row. Frame and Machine graphs SHALL align at the bottom. Unconstrained flat sparklines SHALL be centered, and Renderer charts SHALL share equal column widths.

#### Scenario: Frame readouts and graph spacing
- **WHEN** render or tracking fps changes between whole and fractional values
- **THEN** both have matching labels above equal-size one-decimal values in stable columns, average and low FPS retain one decimal, and graphs have balanced padding

#### Scenario: Machine series identity
- **WHEN** Machine data or the theme changes
- **THEN** its four distinct meter colors match the corresponding history traces, while CPU/GPU warning and error values retain severity coloring; normalized history fits its recorded range to the full graph height, without changing samples or absolute meter scales

#### Scenario: Bottom graphs and equal sparklines
- **WHEN** Frame, Machine and Renderer appear in a stretched grid row
- **THEN** Frame and Machine histories share bottom position and height, Renderer sparklines share start and width, and unconstrained constant histories draw at vertical center without changing samples or missing-data gaps
