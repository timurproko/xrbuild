## REMOVED Requirements

### Requirement: Overlay Opacity covers the toolbar and keeps text readable

**Reason**: Opacity no longer fades the toolbar; the toolbar stays solid while the widgets fade.
**Migration**: The widgets' Opacity and readable text are now under Overlay Opacity covers the widgets and keeps text readable.

## MODIFIED Requirements

### Requirement: Core publishes frame, session and camera topics

Core SHALL publish a frame topic (render fps, frame time, average, 1% low, render time, hand latency), a session topic (uptime, clients, hand state, tracking fps, hand count, eye size, hand latency, page rate limit and the frame-rate governor's line with its last change, or off) and a camera topic with the input provider's image streams.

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
- **THEN** the Session card shows the new page rate limit and the change with the tracking rate and inference time that caused it

### Requirement: Idle debug widgets omit repetitive run-state notices

Debug widgets SHALL retain stable layouts, dim unknown measurements and show -- for every number they do not have, without inline startup, unavailable or source-warning notices. Source issues SHALL remain available in Library and accessible card metadata. Stopping or disconnecting a run SHALL clear plotted history rather than showing previous-session data.

#### Scenario: Idle widgets
- **WHEN** no app is running and core, app or plugin widgets are shown
- **THEN** their layouts remain, every number reads --, and no repeated no-app-running note or empty note row appears

#### Scenario: Machine card
- **WHEN** the Machine widget is shown
- **THEN** four full-width stacked meters labeled CPU, GPU, RAM and VRAM and its graph remain without the explanatory whole-machine footer

#### Scenario: Actionable source issue
- **WHEN** a widget's plugin is disabled or a running app does not publish its topic
- **THEN** its source issue remains in Library and accessible metadata without adding visible text or changing the widget layout

### Requirement: Debug widgets use consistent readouts and chart geometry

Debug widgets SHALL use stable aligned readouts and chart layouts. Machine SHALL stack four full-width meters with distinct colors matching its history traces; numeric warnings SHALL remain visible. FPS SHALL show labeled, fixed-precision Render, fps and Tracking, fps values over Session-style reading rows. Frame and Machine graphs SHALL align at the bottom. Unconstrained flat sparklines SHALL be centered, and Renderer charts SHALL share equal column widths.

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
- **WHEN** the FPS widget shows its average, 1% low, frame time, render time and hand latency
- **THEN** each reading is its own row with its label on the left and its value on the right, and labels and values use the Session widget's row text size

## ADDED Requirements

### Requirement: Overlay Opacity covers the widgets and keeps text readable

The overlay's Opacity SHALL set the widget cards' background and outline, including a Camera widget's image area with no stream, and SHALL leave the toolbar solid. Below 50 percent the overlay's text and label colors SHALL move toward white as Opacity falls, reaching white and fully shown at 0, so text stays readable over the scene. Values colored by their state, such as a good, warning or bad frame rate, SHALL keep their color.

#### Scenario: Widgets follow Opacity and the toolbar stays solid
- **WHEN** a person sets the running overlay's Opacity to 32 percent
- **THEN** the cards' background and a Camera widget's empty image area are as translucent as that, and the toolbar's background stays solid

#### Scenario: Opacity 0
- **WHEN** a person sets the running overlay's Opacity to 0
- **THEN** every card title, label, value and toolbar label is white, including a Camera widget's stream labels and no-stream note, and no widget text is dimmed, even in a widget still waiting for readings

#### Scenario: Opacity at or above half
- **WHEN** the running overlay's Opacity is 50 percent or more
- **THEN** labels keep their grey and values their light text color
