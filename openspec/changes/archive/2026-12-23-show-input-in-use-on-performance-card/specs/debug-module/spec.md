## MODIFIED Requirements

### Requirement: Core publishes frame, session and camera topics

Core SHALL publish a frame topic (render fps, frame time, average, 1% low, render time, hand latency), a session topic (uptime, clients, hand state, tracking fps, hand count, eye size, hand latency, page rate limit, the frame-rate governor's line with its last change, or off, and a field for each value the selected inputs report they use) and a camera topic with the input provider's image streams.

#### Scenario: Frame lows
- **WHEN** an app has rendered at least 1024 frames while the frame topic is watched
- **THEN** the Performance card shows average fps and the 1% low of those frames, coloured by the declared thresholds, and no 0.1% low

#### Scenario: Tracking fps beside render fps
- **WHEN** the Performance card is shown and the session topic reports hands running at 44.96 fps
- **THEN** its headline shows Render, fps and Tracking, fps 45.0 in green, amber below 45 and -- with hands off, for an app built with any runtime version

#### Scenario: No camera stream
- **WHEN** the input provider publishes no image for a stream
- **THEN** the camera card shows that stream as having no stream

#### Scenario: Governor change on the Session card
- **WHEN** the frame-rate governor lowers the page rate while the session topic is watched
- **THEN** the Session card shows the new page rate limit and the change with the tracking rate and inference time that caused it

### Requirement: Debug widgets use consistent readouts and chart geometry

Debug widgets SHALL use stable aligned readouts and chart layouts. Machine SHALL stack four full-width meters with distinct colors matching its history traces; numeric warnings SHALL remain visible. Performance SHALL show labeled, fixed-precision Render, fps and Tracking, fps values over Session-style reading rows. Frame and Machine graphs SHALL align at the bottom. Unconstrained flat sparklines SHALL be centered, and Renderer charts SHALL share equal column widths.

#### Scenario: Frame readouts and graph spacing
- **WHEN** render or tracking fps changes between whole and fractional values
- **THEN** both have matching labels above equal-size one-decimal values in stable columns, average and low FPS retain one decimal, and graphs have balanced padding

#### Scenario: Machine series identity
- **WHEN** Machine data or the theme changes
- **THEN** its four distinct meter colors match the corresponding history traces, while CPU/GPU warning and error values retain severity coloring; normalized history fits its recorded range to the full graph height, without changing samples or absolute meter scales

#### Scenario: Bottom graphs and equal sparklines
- **WHEN** Frame, Machine and Renderer appear in a stretched grid row
- **THEN** Frame and Machine histories share bottom position and height, Renderer sparklines share start and width, and unconstrained constant histories draw at vertical center without changing samples or missing-data gaps

#### Scenario: FPS readings as rows
- **WHEN** the Performance widget shows its average, 1% low, frame time, render time and hand latency
- **THEN** each reading is its own row with its label on the left and its value on the right, and labels and values use the Session widget's row text size

## ADDED Requirements

### Requirement: The Performance card shows what the inputs use

When a selected input's plugin setting declares `inUse` with a pattern of fixed text around one group of fixed choices, the panel SHALL pass the host each status line it matches with the text it shows. The host SHALL publish the last matching line's text as a session field under the setting's label, comparing strings only, and the Performance card SHALL show that field as a row after Hand latency.

#### Scenario: Fallback to CUDA is visible
- **GIVEN** the tracker's Hand model engine setting declares `^Hand models run on (CUDA|TensorRT|TensorRT \(partly\))$` with the text `{1}`
- **WHEN** an app runs with TensorRT selected and the tracker reports Hand models run on CUDA
- **THEN** the overlay's Performance card shows Hand model engine CUDA after Hand latency, and the Session card lists it too

#### Scenario: Not reported yet
- **WHEN** the host has declared the field and the input has not reported a matching line
- **THEN** the row shows --

#### Scenario: Later statuses
- **WHEN** the input reports other statuses after its engine line
- **THEN** the row keeps the engine it reported

#### Scenario: App stops
- **WHEN** the app stops
- **THEN** the row keeps its label and shows --, and a later run whose inputs declare nothing has no row

#### Scenario: Pattern whose lines cannot be listed
- **GIVEN** a setting's `inUse` pattern matches a version number
- **WHEN** an app runs with that input
- **THEN** the panel passes no lines for it and the overlay shows no row, while the Hands section still shows its chip

#### Scenario: Packaged app
- **WHEN** a desktop package is built with that input selected
- **THEN** its host config carries the same lines for the selected inputs only
